// Les pages : n'importe quel fichier HTML devient un outil avec sa tuile, ses données et ses fichiers.
//   Pages/<id>/page.html       la version en service
//   Pages/<id>/page.json       son titre, ses dates, ses versions
//   Pages/<id>/versions/       celles d'avant
//   Pages/<id>/donnees.json    ce que la page a gardé (son localStorage), pour le retrouver ailleurs
//   Fichiers/<titre>/          les fichiers qu'elle a produits

import { mkdir, readFile, readdir, rename, stat } from 'node:fs/promises'
import { existsSync, mkdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { ecrireFichier, ecrireJSON, existe, horodatage, lireJSON, nomSur } from './dossier.js'
import { cleTexte, empreinte, titrePage } from './import.js'

const maintenant = () => new Date().toISOString()
export const idValide = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,60}$/.test(id)

export class Pages {
  constructor(dossier, jeter) {
    this.dossier = dossier
    this.jeter = jeter
  }

  base(id, ...reste) {
    if (!idValide(id)) throw new Error('Cette page n’existe pas.')
    return this.dossier.chemin('Pages', id, ...reste)
  }

  async lire(id) {
    const p = await lireJSON(this.base(id, 'page.json'))
    if (!p) throw new Error('Cette page n’est plus dans le dossier.')
    return { versions: [], ...p, id }
  }

  async lister() {
    let noms = []
    try { noms = await readdir(this.dossier.chemin('Pages')) } catch { return [] }
    const liste = []
    for (const id of noms.filter(idValide)) {
      try {
        const p = await this.lire(id)
        liste.push({ ...p, fichiers: (await this.fichiers(p.titre)).length })
      } catch { /* un dossier sans page : on l'ignore */ }
    }
    return liste.sort((a, b) => a.titre.localeCompare(b.titre, 'fr'))
  }

  /** La page qui porte déjà ce titre : un fichier du même titre est sa nouvelle version. */
  async jumelle(titre) {
    return (await this.lister()).find((p) => cleTexte(p.titre) === cleTexte(titre)) ?? null
  }

  async ajouter(octets, { nom, titre, date } = {}) {
    const t = (titre || titrePage(octets.toString('utf8')) || basename(nom ?? 'Page', '.html')).trim()
    const racine = (cleTexte(t).replace(/ /g, '-').slice(0, 40).replace(/-+$/, '')) || 'page'
    let id = racine
    for (let i = 2; await existe(this.dossier.chemin('Pages', id)); i++) id = `${racine}-${i}`
    await mkdir(this.base(id, 'versions'), { recursive: true })
    await ecrireFichier(this.base(id, 'page.html'), octets)
    await this.poser(id, { titre: t, ajoutee: maintenant(), modifiee: (date ?? new Date()).toISOString(), nom: nom ?? '', empreinte: empreinte(octets), versions: [] })
    return this.lire(id)
  }

  poser(id, p) {
    const { id: _, fichiers: __, ...reste } = p
    return ecrireJSON(this.base(id, 'page.json'), { etabli: 1, ...reste })
  }

  /** Une nouvelle version prend la place ; la précédente reste dans versions/. */
  async remplacer(id, octets, { nom, date } = {}) {
    const p = await this.lire(id)
    const e = empreinte(octets)
    if (e === p.empreinte) return { ...p, identique: true }
    await this.archiver(id, p)
    await ecrireFichier(this.base(id, 'page.html'), octets)
    Object.assign(p, { modifiee: (date ?? new Date()).toISOString(), nom: nom ?? p.nom, empreinte: e })
    await this.poser(id, p)
    return p
  }

  async archiver(id, p) {
    const fichier = `${horodatage()}.html`
    await ecrireFichier(this.base(id, 'versions', fichier), await readFile(this.base(id, 'page.html')))
    p.versions = [...p.versions, { fichier, date: p.modifiee, nom: p.nom, empreinte: p.empreinte }]
  }

  /** Une version plus ancienne trouvée à l'import : elle rejoint l'historique, sans prendre la place. */
  async ajouterAncienne(id, octets, { nom, date }) {
    const p = await this.lire(id)
    const e = empreinte(octets)
    if (p.empreinte === e || p.versions.some((v) => v.empreinte === e)) return
    const fichier = `${horodatage(date)}-${e.slice(0, 6)}.html`
    await ecrireFichier(this.base(id, 'versions', fichier), octets)
    p.versions = [...p.versions, { fichier, date: date.toISOString(), nom, empreinte: e }].sort((a, b) => (a.date < b.date ? -1 : 1))
    await this.poser(id, p)
  }

  async reprendre(id, fichier) {
    const p = await this.lire(id)
    const v = p.versions.find((x) => x.fichier === fichier)
    if (!v) throw new Error('Cette version n’est plus dans le dossier.')
    const octets = await readFile(this.base(id, 'versions', v.fichier))
    await this.archiver(id, p)
    p.versions = p.versions.filter((x) => x.fichier !== fichier)
    await ecrireFichier(this.base(id, 'page.html'), octets)
    Object.assign(p, { modifiee: v.date, nom: v.nom, empreinte: v.empreinte })
    await this.poser(id, p)
    await this.jeter(this.base(id, 'versions', v.fichier))
    return p
  }

  async renommer(id, titre) {
    const p = await this.lire(id)
    const t = String(titre ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
    if (!t || t === p.titre) return p
    const avant = this.dossier.chemin('Fichiers', nomSur(p.titre)), apres = this.dossier.chemin('Fichiers', nomSur(t))
    if (await existe(avant) && !(await existe(apres))) await rename(avant, apres)
    p.titre = t
    await this.poser(id, p)
    return p
  }

  /** La page va à la corbeille. Les fichiers qu'elle a produits restent. */
  async supprimer(id) { await this.jeter(this.base(id)) }

  html(id) { return readFile(this.base(id, 'page.html')) }

  async donnees(id) { return lireJSON(this.base(id, 'donnees.json')).catch(() => null) }

  async garder(id, texte) {
    if (typeof texte !== 'string' || texte.length > 30e6 || !(await existe(this.base(id, 'page.json')))) return
    const objet = JSON.parse(texte)
    const chemin = this.base(id, 'donnees.json')
    if (!Object.keys(objet).length && !(await existe(chemin))) return
    await this.dossier.garderCopie(chemin, `page-${id}`, { garder: 10 })
    await ecrireJSON(chemin, objet)
  }

  // ---------- les fichiers produits ----------
  dossierFichiers(titre) { return this.dossier.chemin('Fichiers', nomSur(titre)) }

  async fichiers(titre) {
    const dossier = this.dossierFichiers(titre)
    let noms = []
    try { noms = await readdir(dossier) } catch { return [] }
    const liste = []
    for (const nom of noms) {
      const s = await stat(join(dossier, nom)).catch(() => null)
      if (s?.isFile() && !nom.startsWith('.')) liste.push({ nom, date: s.mtime.toISOString(), taille: s.size })
    }
    return liste.sort((a, b) => (a.date < b.date ? 1 : -1))
  }

  /** Un chemin libre dans Fichiers/<titre>/, donné tout de suite : un téléchargement n'attend pas. */
  placePourFichier(titre, nom, ext) {
    const dossier = this.dossierFichiers(titre)
    mkdirSync(dossier, { recursive: true })
    for (let i = 1; ; i++) {
      const chemin = join(dossier, `${nomSur(nom)}${i > 1 ? ` (${i})` : ''}${ext}`)
      if (!existsSync(chemin)) return chemin
    }
  }
}
