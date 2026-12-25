// Retrouver des fichiers dans une sauvegarde. Rien n'est jamais remplacé : ce qui ressort va dans un dossier neuf.
// Sur un nouvel ordinateur, où Établi est encore vide, tout peut reprendre sa place.

import { cp, mkdir, mkdtemp, readdir, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { HISTORIQUE, cheminLibre, horodatage } from '../dossier.js'
import { nomCopie } from './proton.js'
import { Depot } from './restic.js'

const COFFRE = 'Coffre', REMPLIS = ['Courriers', 'CV', 'PDF', 'Candidatures', 'Pages', 'Fichiers', COFFRE]

export class Retrouver {
  constructor(sauvegardes) { this.s = sauvegardes; this.copie = null }

  /** Où lire. La copie de Proton descend une fois sur cet ordinateur, puis sert tant que l'écran est ouvert. */
  async source(id, avance = () => {}) {
    const r = await this.s.reglages.lire(), endroit = r?.endroits.find((e) => e.id === id)
    if (!endroit) throw new Error('Cet endroit n’est plus réglé.')
    if (endroit.genre !== 'proton') return this.s.depot(r, endroit)
    if (!this.copie) {
      const p = await this.s.proton(r)
      avance('Recherche sur Proton Drive')
      const [derniere] = await p.copies(r.cle)
      if (!derniere) throw new Error('Il n’y a pas de sauvegarde sur Proton Drive pour cette clé.')
      avance('Téléchargement depuis Proton Drive')
      await mkdir(this.s.cache, { recursive: true, mode: 0o700 })
      const place = await mkdtemp(join(this.s.cache, 'proton-'))
      try { this.copie = { place, nom: derniere.nom, chemin: await p.telecharger(place, derniere.nom) } } catch (e) { await rm(place, { recursive: true, force: true }); throw e }
    }
    return new Depot({ adresse: this.copie.chemin, cle: r.cle, cache: this.s.cache })
  }
  /** Ce qui a été descendu de Proton ne reste pas. */
  async oublier() { const c = this.copie; this.copie = null; if (c) await rm(c.place, { recursive: true, force: true }) }

  async versions(id, avance) { return (await this.source(id, avance)).versions() }

  /** Les fichiers d'une version. Le coffre compte pour un : ses fichiers n'ont de sens qu'ensemble. */
  async fichiers(id, version) {
    const tous = await (await this.source(id)).fichiers(version), coffre = tous.filter((f) => f.chemin.startsWith(`${COFFRE}/`))
    return [...(coffre.length ? [{ chemin: COFFRE, taille: coffre.reduce((t, f) => t + f.taille, 0), date: coffre.map((f) => f.date).sort().at(-1), coffre: true }] : []), ...tous.filter((f) => !f.chemin.startsWith(`${COFFRE}/`))]
  }

  /** Ressort des fichiers, ou tout (`chemins` : null), dans un dossier neuf de `ou`. Rend son chemin. */
  async ressortir(id, version, chemins, ou, avance) {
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
  async remettreEnPlace(id, version, avance) {
    if (!(await this.vide())) throw new Error('Établi a déjà des documents ici : ressortez plutôt la sauvegarde dans un dossier à côté.')
    const racine = this.s.dossier.racine, retour = await this.ressortir(id, version, null, dirname(racine), avance)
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
    await rm(retour, { recursive: true, force: true })
    await this.adopter()
    return basename(racine)
  }
  /** Venue de Proton, la copie devient le dépôt de cet ordinateur : la suite s'y ajoute, au lieu d'en commencer une autre à côté. */
  async adopter() {
    if (!this.copie || await stat(join(this.s.ici, 'config')).catch(() => null)) return
    const r = await this.s.reglages.lire(), d = new Depot({ adresse: this.copie.chemin, cle: r.cle, cache: this.s.cache })
    if (nomCopie(r.cle, await d.identite()) !== this.copie.nom) return
    await mkdir(dirname(this.s.ici), { recursive: true, mode: 0o700 })
    await cp(this.copie.chemin, this.s.ici, { recursive: true })
    await mkdir(join(this.s.ici, 'locks'), { recursive: true })
  }
}
