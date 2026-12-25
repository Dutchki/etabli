// Retrouver des fichiers dans une sauvegarde. Rien n'est jamais remplacé : ce qui ressort va dans un dossier neuf.
// Sur un nouvel ordinateur, où Établi est encore vide, tout peut reprendre sa place.

import { cp, mkdir, mkdtemp, readdir, realpath, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { HISTORIQUE, cheminLibre, horodatage } from '../dossier.js'
import { REMPLIS } from './instantane.js'
import { nomCopie } from './proton.js'
import { Depot } from './restic.js'

const COFFRE = 'Coffre'

export class Retrouver {
  constructor(sauvegardes) { Object.assign(this, { s: sauvegardes, copie: null, travaux: new Set(), ecran: 0 }) }
  /** Ce qui a été descendu de Proton sert encore : on ne l'efface qu'après. */
  async pendant(action) { const p = action(); this.travaux.add(p); try { return await p } finally { this.travaux.delete(p) } }

  /** Les copies que Proton Drive a pour cette clé, la meilleure d'abord. Il y en a plusieurs si l'on a changé d'ordinateur, ou recommencé. */
  async copies() { const r = await this.s.reglages.lire(); return (await this.s.proton(r, '0')).copies(r.cle) }

  /** Où lire. Une copie de Proton (`nom`, ou celle qui est déjà là) descend une fois sur cet ordinateur, puis sert tant que l'écran est ouvert. */
  async source(id, avance = () => {}, nom = null) {
    const r = await this.s.reglages.lire(), endroit = r?.endroits.find((e) => e.id === id)
    if (!endroit) throw new Error('Cet endroit n’est plus réglé.')
    if (endroit.genre !== 'proton') return this.s.depot(r, endroit)
    if (!this.copie || (nom && nom !== this.copie.nom)) {
      await this.oublier()
      const p = await this.s.proton(r, '0')
      avance('Recherche sur Proton Drive')
      const l = await p.copies(r.cle), voulue = nom ? l.find((x) => x.nom === nom) : l[0]
      if (!voulue) throw new Error('Il n’y a pas de sauvegarde sur Proton Drive pour cette clé.')
      avance('Téléchargement depuis Proton Drive')
      await mkdir(this.s.cache, { recursive: true, mode: 0o700 })
      const place = await mkdtemp(join(this.s.cache, 'proton-'))
      try {
        // S'il manque des morceaux, on fait avec le reste, et on le dit.
        const { copie, rates } = await p.telecharger(place, voulue.nom)
        this.copie = { place, nom: voulue.nom, chemin: copie, rates }
      } catch (e) { await rm(place, { recursive: true, force: true }); throw e }
    }
    return new Depot({ adresse: this.copie.chemin, cle: r.cle, cache: this.s.cache })
  }
  /** L'écran se ferme : ce qui a été descendu de Proton ne reste pas, une fois fini ce qui s'en sert, et si on ne l'a pas rouvert. */
  async fini() { const n = this.ecran; while (this.travaux.size) await Promise.allSettled(this.travaux); if (this.ecran === n) await this.oublier() }
  async oublier() { const c = this.copie; this.copie = null; if (c) await rm(c.place, { recursive: true, force: true }) }

  /**
   * Les versions qu'on y trouve. `souci` : ce qui manque à la copie de Proton. Sans `nom`, la première copie de Proton qui
   * s'ouvre et a une version : la dernière commencée n'est peut-être pas arrivée au bout, ou s'est abîmée.
   */
  versions(id, nom = null, avance) {
    this.ecran++
    return this.pendant(async () => {
      const r = await this.s.reglages.lire(), proton = r?.endroits.find((e) => e.id === id)?.genre === 'proton'
      let rate = null, vide = null
      for (const x of proton && !nom ? (await this.copies()).map((c) => c.nom) : [nom]) {
        try {
          const versions = await (await this.source(id, avance, x)).versions(), n = proton && this.copie.rates
          const dit = { versions, copie: proton ? this.copie.nom : null, souci: n ? `Proton Drive n’a pas rendu ${n > 1 ? `${n} morceaux` : 'un morceau'} de cette sauvegarde : certains fichiers ne reviendront peut-être pas.` : null }
          if (versions.length || !proton || nom) return dit
          vide ??= dit
        } catch (e) { if (!proton || nom || ['absent', 'connexion', 'trousseau', 'outil', 'ENOSPC'].includes(e.code)) throw e; rate ??= e }
      }
      if (rate) throw rate
      return vide ?? { versions: [], copie: null, souci: null }
    })
  }

  /** Les fichiers d'une version. Le coffre compte pour un : ses fichiers n'ont de sens qu'ensemble. */
  async fichiers(id, version) {
    const tous = await this.pendant(async () => (await this.source(id)).fichiers(version)), coffre = tous.filter((f) => f.chemin.startsWith(`${COFFRE}/`))
    return [...(coffre.length ? [{ chemin: COFFRE, taille: coffre.reduce((t, f) => t + f.taille, 0), date: coffre.map((f) => f.date).sort().at(-1), coffre: true }] : []), ...tous.filter((f) => !f.chemin.startsWith(`${COFFRE}/`))]
  }

  /** Ressort des fichiers, ou tout (`chemins` : null), dans un dossier neuf de `ou`. Rend son chemin. */
  ressortir(...demande) { return this.pendant(() => this.sortir(...demande)) }
  async sortir(id, version, chemins, ou, avance) {
    const depot = await this.source(id, avance), date = new Date((await depot.versions()).find((v) => v.id === version)?.date ?? Date.now())
    const place = await mkdtemp(join(ou, '.etabli-retour-'))
    try {
      await depot.restaurer(version, place, { seulement: chemins, avance: (x) => avance?.('Restauration', x.percent_done) })
      const [racine] = await readdir(place)
      if (!racine) throw new Error('Rien n’est revenu : ces fichiers ne sont pas dans cette version.')
      const vers = await cheminLibre(ou, `Établi du ${date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} à ${String(date.getHours()).padStart(2, '0')}h${String(date.getMinutes()).padStart(2, '0')}`, '')
      await rename(join(place, racine), vers)
      return vers
    } finally { await rm(place, { recursive: true, force: true }) }
  }

  /** Établi est-il encore vide, comme sur un ordinateur neuf ? */
  async vide() {
    for (const n of REMPLIS) if ((await readdir(this.s.dossier.chemin(n)).catch(() => [])).length) return false
    return true
  }
  /** Tout remettre à sa place, dans un Établi encore vide. Ce qui s'y trouvait déjà part dans l'historique. */
  remettreEnPlace(...demande) { return this.pendant(() => this.remettre(...demande)) }
  async remettre(id, version, avance) {
    if (!(await this.vide())) throw new Error('Établi a déjà des documents ici : ressortez plutôt la sauvegarde dans un dossier à côté.')
    // À côté du vrai dossier, même si « Etabli » est un lien vers un autre disque : ce qui revient change alors de place d'un coup.
    const racine = await realpath(this.s.dossier.racine), retour = await this.sortir(id, version, null, dirname(racine), avance)
    const avant = join(racine, HISTORIQUE, `avant-retour-${horodatage()}`)
    await this.s.dossier.seul(async () => {
      for (const n of await readdir(retour)) {
        const la = join(racine, n)
        // L'historique se réunit : celui d'ici contient au moins le verrou qu'on tient.
        if (n === HISTORIQUE) { for (const x of await readdir(join(retour, n))) await rename(join(retour, n, x), join(racine, n, x)).catch(async () => { await cp(join(retour, n, x), join(racine, n, x), { recursive: true, force: false }) }); continue }
        if (await stat(la).catch(() => null)) { await mkdir(avant, { recursive: true }); await rename(la, join(avant, n)) }
        await rename(join(retour, n), la)
      }
    })
    // Tout est revenu : ce qui suit peut échouer sans rien y changer. Cet ordinateur commencerait seulement son propre dépôt.
    await rm(retour, { recursive: true, force: true }).catch(() => {})
    await this.adopter().catch(() => {})
    return basename(this.s.dossier.racine)
  }
  /** Venue de Proton, la copie devient le dépôt de cet ordinateur : la suite s'y ajoute, au lieu d'en commencer une autre à côté. */
  async adopter() {
    if (!this.copie || await stat(join(this.s.ici, 'config')).catch(() => null)) return
    const r = await this.s.reglages.lire(), d = new Depot({ adresse: this.copie.chemin, cle: r.cle, cache: this.s.cache }), nom = nomCopie(r.cle, await d.identite())
    const [, rang] = new RegExp(`^${nom}(?:-(\\d+))?$`).exec(this.copie.nom) ?? []
    if (this.copie.rates || (rang === undefined && this.copie.nom !== nom)) return // incomplète, ou d'un autre dépôt : cet ordinateur commence le sien
    if (rang) await this.s.reglages.noter((e) => { e.endroits.proton = { ...e.endroits.proton, copie: +rang } })
    await mkdir(dirname(this.s.ici), { recursive: true, mode: 0o700 })
    const place = await mkdtemp(join(dirname(this.s.ici), '.retour-'))
    try {
      await cp(this.copie.chemin, place, { recursive: true })
      await mkdir(join(place, 'locks'), { recursive: true })
      await rename(place, this.s.ici) // d'un coup : jamais un dépôt à moitié
    } catch (e) { await rm(place, { recursive: true, force: true }); throw e }
  }
}
