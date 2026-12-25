// Un passage : une image du dossier, puis chaque endroit l'un après l'autre. La minuterie en fait un par heure,
// et l'application quand on le demande. Un endroit absent n'arrête pas les autres.

import { mkdir, mkdtemp, readdir, rm, stat, statfs } from 'node:fs/promises'
import { join } from 'node:path'
import { Depot } from './restic.js'
import { empreinteDe, nomCopie, Proton } from './proton.js'
import { instantane } from './instantane.js'
import { nomDepot } from './reglages.js'
import { acces } from './serveur.js'

const JOUR = 24 * 3600 * 1000
/** Relire la structure chaque semaine, et refaire une vraie restauration chaque mois. */
const VERIFIER = 7 * JOUR, ESSAYER = 30 * JOUR
/** Au-delà de ce retard, l'accueil le dit. Un disque n'est pas branché tous les jours. */
export const RETARD = { ici: 2 * JOUR, disque: 30 * JOUR, serveur: 7 * JOUR, proton: 7 * JOUR }
export const DOSSIER_DISQUE = 'Sauvegardes Etabli'
// Ces ennuis-là passent souvent tout seuls : on n'en parle qu'après le délai.
const PATIENCE = new Set(['absent', 'trousseau', 'occupe', 'place', 'dossier'])

const dire = (message, code) => Object.assign(new Error(message), { code })
const maintenant = () => new Date().toISOString()
const vieux = (date, delai) => !date || Date.now() - Date.parse(date) > delai

export class Sauvegardes {
  /** @param {{ reglages: import('./reglages.js').Reglages, dossier: import('../dossier.js').Dossier }} o */
  constructor({ reglages, dossier }) { Object.assign(this, { reglages, dossier }) }
  get cache() { return this.reglages.lieux.cache }
  get ici() { return join(this.reglages.lieux.depot, 'depot') }

  /** Le dépôt d'un endroit. Proton n'en a pas à lui : il recopie celui de cet ordinateur. */
  async depot(r, endroit) {
    const o = { cle: r.cle, cache: this.cache }
    if (endroit.genre === 'ici') return new Depot({ ...o, adresse: this.ici })
    if (endroit.genre === 'disque') return new Depot({ ...o, adresse: join(endroit.chemin, nomDepot(r.cle)) })
    if (endroit.genre === 'serveur') return new Depot({ ...o, ...await acces(this.reglages.lieux.config, endroit) })
    throw new Error('Cet endroit n’a pas de dépôt.')
  }
  /** La copie sur Proton du dépôt de cet ordinateur. `identite` : celle du dépôt ; elle est relue s'il le faut. */
  async proton(r, identite = null) {
    const id = identite ?? await new Depot({ adresse: this.ici, cle: r.cle, cache: this.cache }).identite().catch(() => null)
    return new Proton({ dossier: join(this.reglages.lieux.config, 'sauvegardes'), outils: join(this.reglages.lieux.depot, 'outils'), depot: this.ici, nom: id ? nomCopie(r.cle, id) : '' })
  }

  /**
   * Sauvegarde partout, ou aux endroits demandés.
   * @param {{ seulement?: string[] | null, essayer?: boolean, avance?: (e: { endroit: string, etape: string, part?: number }) => void }} o
   *   `essayer` : refaire tout de suite la vérification et la restauration d'essai
   * @returns {Promise<{ [endroit: string]: { fait?: string, erreur?: string } } | null>}  null : un autre passage est en cours
   */
  async passer({ seulement = null, essayer = false, avance = () => {} } = {}) {
    const r = await this.reglages.lire()
    if (!r) return {}
    const rendre = await this.reglages.verrou()
    if (!rendre) return null
    const bilan = {}
    let image = null
    try {
      avance({ endroit: '', etape: 'Lecture du dossier' })
      await this.balayer()
      try { image = await instantane(this.dossier) } catch (e) {
        const x = r.endroits.find((y) => y.genre === 'ici'), avant = (await this.reglages.etat()).endroits[x.id] ?? {}
        await this.reglages.noter((s) => { s.endroits[x.id] = { ...avant, erreur: { code: 'dossier', dit: `Votre dossier n’a pas pu être lu : ${e.message}`, date: maintenant(), depuis: avant.erreur?.depuis ?? maintenant() } } })
        throw e
      }
      // Proton après cet ordinateur, dont il recopie le dépôt.
      for (const endroit of [...r.endroits].sort((a, b) => ordre(a) - ordre(b))) {
        if (seulement && !seulement.includes(endroit.id) && !(endroit.genre === 'ici' && seulement.some((x) => r.endroits.find((y) => y.id === x)?.genre === 'proton'))) continue
        bilan[endroit.id] = await this.un(r, endroit, image, essayer, (etape, part) => avance({ endroit: endroit.id, etape, part }))
      }
      await this.reglages.noter((e) => { e.passage = maintenant(); e.octets = image.octets; e.empreinte = image.empreinte })
      return bilan
    } finally {
      await image?.retirer()
      await rendre()
    }
  }

  /** Un endroit : sauvegarder si quelque chose a changé, puis vérifier et essayer quand c'est l'heure. */
  async un(r, endroit, image, essayer, avance) {
    const avant = (await this.reglages.etat()).endroits[endroit.id] ?? {}, suite = {}
    try {
      const change = avant.empreinte !== image.empreinte
      if (endroit.genre === 'proton') {
        // L'envoi reprend toujours ce qui manquerait, même si rien n'a changé depuis.
        const p = await this.proton(r)
        if (!p.nom) throw dire('La sauvegarde de cet ordinateur, que Proton recopie, n’est pas encore faite.', 'absent')
        const { octets } = await p.envoyer(({ fait, total }) => avance('Envoi', fait / total))
        if (change) Object.assign(suite, { dernier: maintenant(), empreinte: image.empreinte, ajoute: octets })
        if (essayer || vieux(avant.essai?.date, ESSAYER)) { avance('Restauration d’essai'); suite.essai = await this.essayerProton(p, r, image) }
        return this.reussi(endroit, avant, suite, change ? 'sauvegardé' : 'rien de nouveau')
      }
      if (!change && !essayer && !vieux(avant.verifie, VERIFIER) && !vieux(avant.essai?.date, ESSAYER)) return { fait: 'rien de nouveau' }
      if (endroit.genre === 'disque' && !(await stat(endroit.chemin).catch(() => null))) throw dire('Ce disque n’est pas branché.', 'absent')
      const d = await this.depot(r, endroit)
      if (!(await d.identite())) {
        // Un disque débranché laisse parfois un dossier vide : on n'y commence rien, sauf la première fois.
        if (avant.dernier) throw dire(endroit.genre === 'disque' ? 'Ce disque n’est pas branché, ou ses sauvegardes n’y sont plus.' : 'Les sauvegardes qui étaient à cet endroit n’y sont plus.', endroit.genre === 'disque' ? 'absent' : 'vide')
        avance('Préparation')
        if (d.local) await mkdir(d.adresse, { recursive: true, mode: 0o700 })
        await d.creer()
      }
      await d.liberer()
      if (change) {
        avance('Sauvegarde', 0)
        const s = await d.sauvegarder(join(image.base, '..'), 'Etabli', (x) => avance('Sauvegarde', x.percent_done))
        if (s.incomplet) throw dire('Des fichiers n’ont pas pu être lus : la sauvegarde n’est pas complète.', 'incomplet')
        Object.assign(suite, { dernier: maintenant(), empreinte: image.empreinte, ajoute: s.ajoute, version: s.version, versions: (await d.versions()).length })
      }
      if (essayer || vieux(avant.verifie, VERIFIER)) { avance('Vérification'); await d.verifier({ tout: essayer && d.local }); suite.verifie = maintenant() }
      if (essayer || vieux(avant.essai?.date, ESSAYER)) { avance('Restauration d’essai'); suite.essai = await this.essayer(d, image, suite.version ?? avant.version) }
      return this.reussi(endroit, avant, suite, change ? 'sauvegardé' : 'vérifié')
    } catch (e) {
      const erreur = { code: e.code ?? 'autre', dit: e.message, date: maintenant(), depuis: avant.erreur?.depuis ?? maintenant() }
      await this.reglages.noter((x) => { x.endroits[endroit.id] = { ...avant, ...suite, erreur } })
      return { erreur: e.message, code: erreur.code }
    }
  }
  async reussi(endroit, avant, suite, fait) { await this.reglages.noter((x) => { x.endroits[endroit.id] = { ...avant, ...suite, erreur: null } }); return { fait } }

  // ---------- la restauration d'essai ----------
  /** Ressort vraiment la dernière version, et la compare fichier par fichier avec ce qui vient d'être sauvegardé. */
  async essayer(depot, image, version = 'latest') {
    const place = await this.placePour(image.octets)
    try {
      await depot.restaurer(version, place)
      let octets = 0
      for (const [rel, taille] of image.fichiers) {
        const c = join(place, 'Etabli', rel), s = await stat(c).catch(() => null)
        if (!s) throw dire(`La restauration d’essai a échoué : un fichier manque (${rel.split('/')[0]}).`, 'essai')
        if (s.size !== taille || await empreinteDe(c) !== await empreinteDe(join(image.base, rel))) throw dire(`La restauration d’essai a échoué : un fichier revient différent (${rel.split('/')[0]}).`, 'essai')
        octets += taille
      }
      return { date: maintenant(), fichiers: image.fichiers.size, octets }
    } finally { await rm(place, { recursive: true, force: true }) }
  }
  /** Pour Proton : tout redescendre, vérifier chaque empreinte, puis restaurer depuis cette copie, comme sur un ordinateur neuf. */
  async essayerProton(proton, r, image) {
    const depot = await tailleDe(this.ici), place = await this.placePour(depot)
    try {
      const copie = await proton.telecharger(place), souci = await proton.verifier(copie)
      if (souci) { await proton.oublier(); throw dire(`La copie sur Proton n’est pas complète (${souci}) : elle sera renvoyée au prochain passage.`, 'essai') }
      const d = new Depot({ adresse: copie, cle: r.cle, cache: this.cache })
      return await this.essayer(d, image, (await this.reglages.etat()).endroits.ici?.version)
    } finally { await rm(place, { recursive: true, force: true }) }
  }
  /** Ce qu'un essai coupé net a laissé : des documents en clair, qui n'ont rien à faire là. Un seul passage à la fois : ils ne servent à personne. */
  async balayer() {
    for (const n of await readdir(this.cache).catch(() => [])) if (n.startsWith('essai-') || (n.startsWith('proton-') && vieux((await stat(join(this.cache, n)).catch(() => null))?.mtime?.toISOString(), JOUR))) await rm(join(this.cache, n), { recursive: true, force: true })
  }
  async placePour(octets) {
    await mkdir(this.cache, { recursive: true, mode: 0o700 })
    const { bavail, bsize } = await statfs(this.cache)
    if (bavail * bsize < octets * 1.2 + 200 * 1024 * 1024) throw dire('Il n’y a pas assez de place sur cet ordinateur pour la restauration d’essai.', 'place')
    return mkdtemp(join(this.cache, 'essai-'))
  }
}
const ordre = (e) => ({ ici: 0, disque: 1, serveur: 2, proton: 3 })[e.genre]
export async function tailleDe(dossier) {
  let t = 0
  for (const e of await readdir(dossier, { withFileTypes: true }).catch(() => [])) { const c = join(dossier, e.name); t += e.isDirectory() ? await tailleDe(c) : (await stat(c).catch(() => ({ size: 0 }))).size }
  return t
}

/** Ce que l'écran et l'accueil en disent, sans rien lire d'autre que les réglages et l'état. */
export function resumer(r, etat, maintenantMs = Date.now()) {
  if (!r) return { reglees: false, endroits: [], retard: [] }
  const endroits = r.endroits.map((e) => {
    const x = etat.endroits[e.id] ?? {}, depuis = x.erreur ? maintenantMs - Date.parse(x.erreur.depuis) : 0
    return { ...e, identite: undefined, ...x, empreinte: undefined, version: undefined, aJour: !!x.empreinte && x.empreinte === etat.empreinte && !x.erreur, enRetard: !!x.erreur && (depuis > RETARD[e.genre] || !PATIENCE.has(x.erreur.code)) }
  })
  return { reglees: true, feuille: r.feuille, passage: etat.passage ?? null, octets: etat.octets ?? 0, endroits, retard: endroits.filter((e) => e.enRetard).map((e) => ({ id: e.id, nom: e.nom, dit: e.erreur.dit, depuis: e.erreur.depuis })) }
}
