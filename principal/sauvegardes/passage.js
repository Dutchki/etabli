// Un passage : une image du dossier, puis chaque endroit l'un après l'autre. La minuterie en fait un par heure,
// et l'application quand on le demande. Un endroit absent n'arrête pas les autres.
//
// « À jour » veut dire : cet endroit a reçu l'image du dossier tel qu'il est. Ce qui n'est pas vérifié n'est pas dit.

import { access, mkdir, mkdtemp, readdir, rename, rm, stat, statfs } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { horodatage } from '../dossier.js'
import { dans, enOctets, instantane } from './instantane.js'
import { empreinteDe, nomCopie, Proton } from './proton.js'
import { nomDepot } from './reglages.js'
import { Depot } from './restic.js'
import { acces } from './serveur.js'

const HEURE = 3600 * 1000, JOUR = 24 * HEURE
/** Relire la structure et un quart des données chaque semaine ; refaire une vraie restauration chaque mois. */
const VERIFIER = 7 * JOUR, ESSAYER = 30 * JOUR
/** Au-delà de ce retard, l'accueil le dit. Un disque n'est pas branché tous les jours. */
export const RETARD = { ici: 2 * JOUR, disque: 30 * JOUR, serveur: 7 * JOUR, proton: 7 * JOUR }
/** Un envoi vers Proton ne retient pas les autres endroits plus longtemps : le passage suivant le continue. */
const ENVOI = 45 * 60 * 1000
export const DOSSIER_DISQUE = 'Sauvegardes Etabli'
// Ces ennuis-là passent souvent tout seuls : on n'en parle qu'après le délai.
const PATIENCE = new Set(['absent', 'trousseau', 'occupe', 'place', 'ici', 'envoi'])
// Ceux-ci ne disent rien de l'état d'une sauvegarde : l'endroit n'a pas pu être joint, ou lu jusqu'au bout.
const SANS_VERDICT = new Set([...PATIENCE, 'plein', 'lecture', 'connexion', 'refuse', 'identite', 'outil', 'restic', 'arret'])
/** La sauvegarde de cet endroit ne marchera plus d'elle-même : « Recommencer ici ». Le reste vient d'ailleurs, ou du dossier. */
const PERDUE = (code) => !SANS_VERDICT.has(code) && code !== 'incomplet'

const dire = (message, code) => Object.assign(new Error(message), { code })
const absent = ({ absents: [x] }) => dire(x.pourquoi === 'disque' ? `« ${x.nom} » est rangé sur un disque qui n’est pas branché : il manque dans cette sauvegarde.` : `« ${x.nom} » est rangé sur un autre disque, et celui-ci n’a pas la place de le recopier le temps d’une sauvegarde : il y manque.`, 'incomplet')
const maintenant = () => new Date().toISOString()
/** Jamais fait, ou il y a trop longtemps. Une date à venir compte aussi : l'horloge s'était trompée. */
const vieux = (date, delai) => { const age = Date.now() - Date.parse(date ?? ''); return !(age >= -HEURE && age <= delai) }
const existe = (c) => access(c).then(() => true, () => false)
/** Un disque est-il branché là, même si nos sauvegardes n'y sont plus ? Débranché, il ne reste qu'un dossier du système, ou rien. */
async function branche(chemin) {
  let c = dirname(chemin)
  while (!(await existe(c))) c = dirname(c)
  const dev = async (x) => (await stat(x).catch(() => null))?.dev, la = await dev(c)
  return la !== await dev('/') && la !== await dev(homedir()) && (await statfs(c)).type !== 0x01021994
}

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
    const { copie = 1 } = (await this.reglages.etat()).endroits.proton ?? {}
    return new Proton({ dossier: join(this.reglages.lieux.config, 'sauvegardes'), outils: join(this.reglages.lieux.depot, 'outils'), depot: this.ici, nom: id ? nomCopie(r.cle, id, copie) : '' })
  }

  /**
   * Sauvegarde partout, ou aux endroits demandés.
   * @param {{ seulement?: string[] | null, essayer?: boolean, avance?: (e: { endroit: string, etape: string, part?: number }) => void, presse?: () => boolean }} o
   *   `essayer` : refaire tout de suite la vérification et la restauration d'essai ; `presse` : quelqu'un attend, un long envoi laisse la place
   * @returns {Promise<{ [endroit: string]: { fait?: string, erreur?: string } } | null>}  null : un autre passage est en cours
   */
  async passer({ seulement = null, essayer = false, avance = () => {}, presse = () => false } = {}) {
    const r = await this.reglages.lire()
    if (!r) return {}
    const rendre = await this.reglages.verrou()
    if (!rendre) return null
    const bilan = {}
    let image = null
    try {
      await this.reglages.noter((e) => { e.debut = maintenant(); e.premier ??= e.debut })
      avance({ endroit: '', etape: 'Lecture du dossier' })
      await this.balayer()
      try {
        image = await instantane(this.dossier)
        if (image.vide && (await this.reglages.etat()).rempli) throw dire('Le dossier d’Établi est vide, alors qu’il ne l’était pas à la dernière sauvegarde. Rien n’a été sauvegardé.', 'vide-ici')
      } catch (e) { await this.echouer(e.code === 'vide-ici' ? e : dire(`Votre dossier n’a pas pu être lu : ${e.message}`, 'dossier')); throw e }
      // Noté tout de suite : un passage coupé en route ne laisse aucun endroit se dire à jour à tort.
      await this.reglages.noter((e) => {
        Object.assign(e, { empreinte: image.empreinte, octets: image.octets, illisibles: image.illisibles.slice(0, 20), liens: image.liens.slice(0, 20), souci: null })
        for (const x of r.endroits) { const y = e.endroits[x.id] ??= {}; if (y.empreinte === image.empreinte) y.attend = null; else y.attend ??= maintenant() }
      })
      // Proton après cet ordinateur, dont il recopie le dépôt.
      for (const endroit of [...r.endroits].sort((a, b) => ordre(a) - ordre(b))) {
        if (seulement && !seulement.includes(endroit.id) && !(endroit.genre === 'ici' && seulement.some((x) => r.endroits.find((y) => y.id === x)?.genre === 'proton'))) continue
        bilan[endroit.id] = await this.un(r, endroit, image, { tout: essayer, presse }, (etape, part) => avance({ endroit: endroit.id, etape, part }))
      }
      await this.reglages.noter((e) => { e.passage = maintenant(); e.rempli = !image.vide })
      return bilan
    } finally {
      await image?.retirer()
      await rendre()
    }
  }
  /** Rien n'a pu être sauvegardé nulle part : cela concerne tous les endroits. */
  async echouer(e) { await this.reglages.noter((s) => { s.souci = { code: e.code, dit: e.message, date: maintenant(), depuis: s.souci?.depuis ?? maintenant() } }) }

  /** Un endroit : sauvegarder si quelque chose a changé, puis vérifier et essayer quand c'est l'heure. */
  async un(r, endroit, image, { tout, presse }, avance) {
    const avant = (await this.reglages.etat()).endroits[endroit.id] ?? {}, suite = {}
    let change = avant.empreinte !== image.empreinte
    // Un dossier n'avait pas pu être recopié, faute de place : y en a-t-il maintenant ?
    if (!change && avant.incomplet) { await image.completer(); change = !image.absents.some((x) => x.pourquoi === 'place') }
    // Une vérification qui a échoué (`rate` : quand, `faute` : pourquoi) se refait chaque jour, et se dit tant qu'elle n'a pas
    // réussi. Celle qui n'a pas pu se faire (`report` : quand) attend aussi le lendemain : elle peut tout retélécharger.
    const heure = (date, delai) => tout || (vieux(avant.report, JOUR) && (avant.rate ? vieux(avant.rate, JOUR) : vieux(date, delai)))
    const o = { change, tout, presse, verifier: heure(avant.verifie, VERIFIER), essayer: heure(avant.essai?.date, ESSAYER) }
    try {
      if (endroit.genre === 'proton') await this.versProton(r, image, avant, suite, o, avance)
      else await this.versDepot(r, endroit, image, avant, suite, o, avance)
      if (suite.essai && suite.verifie) Object.assign(suite, { rate: null, faute: null })
      if (image.absents.length) throw absent(image)
      if (image.illisibles.length) throw dire(`${image.illisibles.length > 1 ? `${image.illisibles.length} fichiers n’ont pas pu être lus, et manquent` : 'Un fichier n’a pas pu être lu, et manque'} dans cette sauvegarde : ${image.illisibles.slice(0, 3).join(', ')}${image.illisibles.length > 3 ? '…' : ''}`, 'incomplet')
      if (o.verifier || o.essayer) suite.report = null
      const faute = (suite.faute === undefined ? avant.faute : null) ?? (avant.report && suite.report === undefined ? avant.erreur : null) ?? null
      await this.reglages.noter((x) => { x.endroits[endroit.id] = { ...x.endroits[endroit.id], ...suite, erreur: faute } })
      return faute ? { erreur: faute.dit, code: faute.code } : { fait: suite.dernier ? 'sauvegardé' : suite.essai ? 'vérifié' : 'rien de nouveau' }
    } catch (x) {
      // Un dossier qui manque dans la sauvegarde compte plus qu'un essai qui n'a pas pu se faire.
      const e = image.absents.length && SANS_VERDICT.has(x.code) && x.controle ? Object.assign(absent(image), { controle: true }) : x
      const verdict = e.controle && !SANS_VERDICT.has(e.code) && e.code !== 'incomplet'
      const erreur = { code: verdict && e.code !== 'rendu' ? 'controle' : e.code ?? 'autre', dit: e.message, date: maintenant(), depuis: avant.erreur?.depuis ?? maintenant() }
      if (verdict) Object.assign(suite, { verifie: null, essai: null, rate: maintenant(), faute: erreur })
      else if (e.controle) suite.report = maintenant()
      await this.reglages.noter((x) => { x.endroits[endroit.id] = { ...x.endroits[endroit.id], ...suite, erreur } })
      return { erreur: e.message, code: erreur.code }
    }
  }
  /** Ce qui suit juge une sauvegarde déjà faite : un échec veut dire qu'on ne peut pas compter sur elle. */
  async controler(action) { try { return await action() } catch (e) { throw Object.assign(e, { controle: true }) } }

  async versDepot(r, endroit, image, avant, suite, { change, tout, verifier, essayer }, avance) {
    const d = await this.depot(r, endroit)
    const parti = () => dire(endroit.genre === 'disque' ? 'Les sauvegardes qui étaient sur ce disque n’y sont plus.' : endroit.genre === 'ici' ? 'Les sauvegardes de cet ordinateur ne sont plus là.' : 'Les sauvegardes qui étaient sur ce serveur n’y sont plus.', 'vide')
    if (endroit.genre === 'disque' && !(await existe(endroit.chemin))) {
      if (avant.dernier && (endroit.memeDisque || await branche(endroit.chemin))) throw parti()
      if (!change && !verifier && !essayer) return
      throw dire('Ce disque n’est pas branché.', 'absent')
    }
    // Rien à faire ? Encore faut-il que la dernière version soit toujours là : une autre clé USB du même nom, un serveur
    // remis à son état d'hier n'ont que les précédentes.
    if (!change && !verifier && !essayer && (d.local ? await d.contient(avant.version) : !vieux(avant.vu, JOUR))) return
    const identite = await d.identite()
    suite.vu = maintenant()
    if (!identite) {
      if (avant.dernier) throw parti()
      avance('Préparation')
      if (d.local) {
        // Un dépôt commencé et jamais fini (coupé entre sa clé et le reste) ne s'ouvrira jamais : il est mis de côté.
        if ((await readdir(d.adresse).catch(() => [])).length) await rename(d.adresse, `${d.adresse}-avant-${horodatage()}`)
        await mkdir(d.adresse, { recursive: true, mode: 0o700 })
      }
      await d.creer()
    }
    const sauver = change || !(await d.contient(avant.version))
    if (!sauver && !verifier && !essayer) return
    await d.liberer()
    if (sauver) {
      avance('Sauvegarde', 0)
      await image.completer()
      const s = await d.sauvegarder(join(image.base, '..'), 'Etabli', (x) => avance('Sauvegarde', x.percent_done))
      // restic a-t-il vu chaque fichier de l'image ? Une sauvegarde à laquelle il en manque ne passe pas pour une bonne.
      if (s.incomplet || s.fichiers < image.fichiers.size) throw dire('Des fichiers n’ont pas pu être lus : la sauvegarde n’est pas complète.', 'incomplet')
      Object.assign(suite, { dernier: maintenant(), empreinte: image.empreinte, attend: null, ajoute: s.ajoute, version: s.version, versions: (await d.versions()).length, incomplet: image.absents.some((x) => x.pourquoi === 'place') })
    }
    if (verifier) { avance('Vérification'); const quart = ((avant.quart ?? 0) % 4) + 1; await this.controler(() => d.verifier({ tout, quart })); Object.assign(suite, { verifie: maintenant(), quart }) }
    if (essayer) { avance('Restauration d’essai'); suite.essai = await this.controler(() => this.essayer(d, image, suite.version ?? avant.version)) }
  }

  async versProton(r, image, avant, suite, { change, verifier, essayer, presse }, avance) {
    const fin = Date.now() + ENVOI, p = await this.proton(r), ici = (await this.reglages.etat()).endroits[r.endroits.find((e) => e.genre === 'ici').id] ?? {}
    if (!p.nom) throw dire('La sauvegarde de cet ordinateur, que Proton recopie, n’est pas faite.', 'ici')
    // Ce que nous croyons là-bas y est-il encore ? Un dossier supprimé, un autre compte : tout est à renvoyer.
    if (change || verifier || vieux(avant.vu, JOUR)) { await p.reconnaitre(); suite.vu = maintenant() }
    if (verifier && avant.dernier) { avance('Vérification'); await this.controler(() => p.controler((part) => avance('Vérification', part))) }
    // L'envoi reprend toujours ce qui manquerait, même si rien n'a changé depuis.
    const { octets, reste } = await p.envoyer(({ fait, total }) => avance('Envoi', fait / total), () => Date.now() > fin || presse())
    if (reste) throw dire(`L’envoi vers Proton Drive continue au prochain passage : il reste ${reste} fichier${reste > 1 ? 's' : ''}.`, 'envoi')
    if (verifier) suite.verifie = maintenant()
    // Proton n'a la dernière version que si cet ordinateur l'a, lui, bien sauvegardée.
    if (ici.empreinte !== image.empreinte) throw dire('Proton recopie la sauvegarde de cet ordinateur, et la dernière a échoué : il lui manque ce qui a changé depuis.', 'ici')
    if (change) Object.assign(suite, { dernier: maintenant(), empreinte: image.empreinte, attend: null, ajoute: octets, incomplet: ici.incomplet ?? false })
    if (essayer) {
      avance('Restauration d’essai')
      try { suite.essai = await this.controler(() => this.essayerProton(p, r, image)) } catch (e) {
        // Une copie dont un fichier est abîmé ne se répare pas : une neuve commence à côté, au prochain passage.
        if (e.code === 'copie') Object.assign(suite, { copie: (avant.copie ?? 1) + 1, empreinte: null, attend: maintenant() })
        throw e
      }
    }
  }

  // ---------- la restauration d'essai ----------
  /** Ressort vraiment la dernière version, et la compare fichier par fichier avec ce qui vient d'être sauvegardé. */
  async essayer(depot, image, version = 'latest') {
    await image.completer()
    const place = await this.placePour(image.octets)
    try {
      await depot.restaurer(version, place, { neuf: true })
      let octets = 0
      for (const [rel, taille] of image.fichiers) {
        const c = dans(join(place, 'Etabli'), enOctets(rel)), s = await stat(c).catch(() => null)
        if (!s) throw dire('La restauration d’essai a échoué : un fichier manque.', 'essai')
        if (s.size !== taille || await empreinteDe(c) !== await empreinteDe(dans(image.base, enOctets(rel)))) throw dire('La restauration d’essai a échoué : un fichier revient différent.', 'essai')
        octets += taille
      }
      return { date: maintenant(), fichiers: image.fichiers.size, octets }
    } finally { await rm(place, { recursive: true, force: true }) }
  }
  /** Pour Proton : tout redescendre, vérifier chaque empreinte, puis restaurer depuis cette copie, comme sur un ordinateur neuf. */
  async essayerProton(proton, r, image) {
    const place = await this.placePour(await tailleDe(this.ici))
    try {
      const { copie, ...recu } = await proton.telecharger(place), souci = await proton.verifier(copie, recu)
      if (souci) throw dire(`La copie sur Proton Drive est abîmée (${souci}). Établi en commence une neuve à côté, et ne touche pas à l’ancienne.`, 'copie')
      return await this.essayer(new Depot({ adresse: copie, cle: r.cle, cache: this.cache }), image, (await this.reglages.etat()).endroits.ici?.version)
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

  // ---------- repartir ----------
  /** Un endroit dont la sauvegarde a disparu, ou s'est abîmée, repart avec une neuve. L'ancienne, s'il en reste, est mise de côté. */
  async recommencer(id) {
    const r = await this.reglages.lire(), endroit = r?.endroits.find((e) => e.id === id)
    if (!endroit) throw new Error('Cet endroit n’est plus réglé.')
    const rendre = await this.reglages.verrou()
    if (!rendre) throw new Error('Une sauvegarde est en cours : recommencez quand elle sera finie.')
    try {
      const { copie = 1 } = (await this.reglages.etat()).endroits[id] ?? {}
      if (endroit.genre !== 'proton') {
        if (endroit.genre === 'disque' && !(await existe(endroit.chemin))) {
          if (!endroit.memeDisque && !(await branche(endroit.chemin))) throw dire('Ce disque n’est pas branché.', 'absent')
          await mkdir(endroit.chemin, { recursive: true })
        }
        const d = await this.depot(r, endroit), la = `/var/lib/etabli-sauvegardes/depots/${nomDepot(r.cle)}`
        if (d.local) { if (await existe(d.adresse)) await rename(d.adresse, `${d.adresse}-avant-${horodatage()}`) }
        else if (await d.identite().catch(() => true)) throw new Error(`Établi ne peut rien déplacer sur ce serveur. Là-bas, dans un terminal : sudo mv ${la} ${la}-avant, puis relancez la ligne de liaison.`)
      }
      await this.reglages.noter((e) => { e.endroits[id] = endroit.genre === 'proton' ? { copie: copie + 1 } : {} })
    } finally { await rendre() }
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
  // Une date à venir vient d'une horloge qui s'était trompée : on ne sait pas depuis quand, donc depuis longtemps.
  const depuis = (date) => { const age = date ? maintenantMs - Date.parse(date) : 0; return age < -HEURE ? Infinity : age }
  const endroits = r.endroits.map((e) => {
    // Une sauvegarde trouvée abîmée l'est encore quand son disque est débranché : c'est cela qu'il faut dire.
    const x = etat.endroits[e.id] ?? {}, traine = depuis(x.attend) > RETARD[e.genre], souci = x.faute ?? x.erreur ?? null
    return {
      ...e, identite: undefined, ...x, empreinte: undefined, version: undefined, erreur: souci, traine, aJour: !!x.empreinte && x.empreinte === etat.empreinte && !souci && !etat.souci,
      enRetard: traine || !!x.faute || (!!souci && (depuis(souci.depuis) > RETARD[e.genre] || !PATIENCE.has(souci.code))), aRefaire: !!souci && (e.genre === 'proton' ? souci.code === 'rendu' : PERDUE(souci.code)),
    }
  })
  // Des passages qui commencent, et aucun fini depuis trois jours : quelque chose les arrête en route.
  const bloque = !!etat.debut && !(Date.parse(etat.passage ?? '') >= Date.parse(etat.debut)) && depuis(etat.passage ?? etat.premier ?? etat.debut) > 3 * JOUR
  return {
    reglees: true, feuille: r.feuille, passage: etat.passage ?? null, octets: etat.octets ?? 0, souci: etat.souci ?? null, bloque, illisibles: etat.illisibles ?? [], liens: etat.liens ?? [], endroits,
    retard: [
      ...(etat.souci ? [{ id: null, dit: etat.souci.dit }] : []),
      ...(bloque ? [{ id: null, dit: 'Elles commencent, et ne vont pas au bout.' }] : []),
      ...endroits.filter((e) => e.enRetard).map((e) => ({ id: e.id, nom: e.nom, dit: e.erreur?.dit ?? 'Rien n’y est arrivé depuis longtemps.' })),
    ],
  }
}
