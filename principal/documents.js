// La bibliothèque : chaque courrier et chaque CV est un fichier JSON à son nom, avec le PDF à côté.
//   Courriers/Lettre de motivation - Prénom NOM - Entreprise.json   ce qu'on rouvre et modifie
//   Courriers/Lettre de motivation - Prénom NOM - Entreprise.pdf    ce qu'on envoie
//   .historique/<id>/pdf-….pdf et .json                             chaque PDF fait, avec son contenu

import { mkdir, readdir, rename, stat } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { basename, join, relative } from 'node:path'
import { resume as resumeCV } from '../interface/outils/cv/resume.js'
import { HISTORIQUE, cheminLibre, ecrireFichier, ecrireJSON, existe, horodatage, lireJSON, nomSur } from './dossier.js'

export const OUTILS = {
  courriers: { dossier: 'Courriers', nom: 'Courrier' },
  cv: { dossier: 'CV', nom: 'CV' },
}

const maintenant = () => new Date().toISOString()
const champs = (o, liste) => Object.fromEntries(liste.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]))

export class Bibliotheque {
  /** @param {import('./dossier.js').Dossier} dossier  @param {(chemin: string) => Promise<void>} jeter */
  constructor(dossier, jeter) {
    this.dossier = dossier
    this.jeter = jeter
    this.index = new Map() // id → { chemin, mtime, doc sans ses données }
    this.abimes = []
  }

  /** Relit le dossier : seuls les fichiers nouveaux ou changés sont rouverts. */
  async actualiser() {
    const vus = new Set()
    const connus = new Map([...this.index.values()].map((x) => [x.chemin, x]))
    const aLire = []
    this.abimes = []
    for (const [outil, { dossier }] of Object.entries(OUTILS)) {
      let noms = []
      try { noms = await readdir(this.dossier.chemin(dossier)) } catch { continue }
      for (const nom of noms) {
        if (!nom.endsWith('.json') || nom.startsWith('.')) continue
        const chemin = this.dossier.chemin(dossier, nom)
        const { mtimeMs } = await stat(chemin)
        const connu = connus.get(chemin)
        if (connu?.mtime === mtimeMs) vus.add(connu.doc.id)
        else aLire.push({ outil, nom, chemin, mtimeMs })
      }
    }
    // Les fichiers inchangés d'abord : une copie faite à la main ne prend pas la place de son modèle.
    for (const { outil, nom, chemin, mtimeMs } of aLire) {
      try {
        const doc = await lireJSON(chemin)
        if (!doc?.etabli || !doc.id || doc.outil !== outil) continue
        if (vus.has(doc.id)) doc.id = randomUUID()
        vus.add(doc.id)
        this.retenir(chemin, doc, mtimeMs)
      } catch (e) {
        this.abimes.push({ nom, message: e.message })
      }
    }
    for (const id of this.index.keys()) if (!vus.has(id)) this.index.delete(id)
  }

  retenir(chemin, doc, mtime) {
    const { donnees, ...reste } = doc
    this.index.set(doc.id, { chemin, mtime, doc: { ...reste, recherche: recherche(doc) } })
  }

  resume({ chemin, doc }) {
    const dernier = doc.exports?.at(-1) ?? null
    return {
      ...champs(doc, ['id', 'outil', 'titre', 'sousTitre', 'cree', 'modifie', 'candidature', 'source', 'recherche']),
      fichier: basename(chemin),
      pdf: dernier && { date: dernier.date, nom: basename(dernier.fichier) },
      exports: doc.exports?.length ?? 0,
    }
  }

  async lister() {
    await this.actualiser()
    return [...this.index.values()].map((x) => this.resume(x)).sort((a, b) => (a.modifie < b.modifie ? 1 : -1))
  }

  async trouver(id) {
    if (!this.index.has(id)) await this.actualiser()
    const x = this.index.get(id)
    if (!x) throw new Error('Ce document n’est plus dans le dossier.')
    return x
  }

  async lire(id) {
    const { chemin } = await this.trouver(id)
    return { ...(await lireJSON(chemin)), id }
  }

  async creer(outil, { titre, sousTitre = '', nomFichier, donnees, candidature, source, cree, modifie } = {}) {
    if (!OUTILS[outil]) throw new Error(`Outil inconnu : ${outil}`)
    const doc = {
      etabli: 1, outil, id: randomUUID(), titre: titre || 'Sans titre', sousTitre,
      cree: cree ?? maintenant(), modifie: modifie ?? cree ?? maintenant(),
      ...champs({ candidature, source }, ['candidature', 'source']), exports: [], donnees: donnees ?? {},
    }
    const dossier = this.dossier.chemin(OUTILS[outil].dossier)
    await mkdir(dossier, { recursive: true })
    const chemin = await cheminLibre(dossier, nomSur(nomFichier || doc.titre), '.json')
    await this.poser(chemin, doc)
    return doc
  }

  async poser(chemin, doc) {
    await ecrireJSON(chemin, doc)
    this.retenir(chemin, doc, (await stat(chemin)).mtimeMs)
  }

  /** Enregistre. Le fichier suit le nom du document ; les PDF déjà faits gardent le leur. */
  async ecrire(id, { titre, sousTitre, nomFichier, donnees, candidature }) {
    const { chemin, doc: { recherche: _, ...connu } } = await this.trouver(id)
    const lu = await lireJSON(chemin)
    // Le fichier a été enlevé pendant qu'on écrivait : on le remet, plutôt que de perdre le texte.
    const doc = { ...(lu ?? connu), id }
    await this.dossier.garderCopie(chemin, id)
    Object.assign(doc, champs({ titre, sousTitre, donnees, candidature }, ['titre', 'sousTitre', 'donnees', 'candidature']), { modifie: maintenant() })
    let cible = chemin
    const voulu = nomSur(nomFichier || doc.titre)
    if (sansNumero(basename(chemin, '.json')) !== voulu) {
      cible = await cheminLibre(this.dossier.chemin(OUTILS[doc.outil].dossier), voulu, '.json', chemin)
      if (lu && cible !== chemin) await rename(chemin, cible)
    }
    await this.poser(cible, doc)
    return this.resume(this.index.get(id))
  }

  /** Un CV de plus, à partir de celui-ci, sous un autre nom. */
  async dupliquer(id, titre) {
    const { outil, donnees, titre: avant } = await this.lire(id)
    if (outil !== 'cv') throw new Error('Un courrier ne se duplique pas : repartez de lui pour quelqu’un d’autre.')
    const nom = titre || `${avant} (copie)`
    return this.creer('cv', { ...resumeCV(nom, donnees.cv), donnees: { ...donnees, nom } })
  }

  /** À la corbeille du bureau, avec ses PDF : on peut toujours les en ressortir. */
  async supprimer(id) {
    const { chemin } = await this.trouver(id)
    const doc = await this.lire(id)
    for (const f of new Set((doc.exports ?? []).map((e) => this.dossier.chemin(e.fichier)))) if (await existe(f)) await this.jeter(f)
    await this.jeter(chemin)
    this.index.delete(id)
  }

  /** Range un PDF : le dernier, à son nom, à côté du document ; et une copie datée, avec le contenu exact. */
  async ajouterPdf(id, octets, nom) {
    const { chemin } = await this.trouver(id)
    const doc = { ...(await lireJSON(chemin)), id }
    const dossier = OUTILS[doc.outil].dossier
    const miens = new Set((doc.exports ?? []).map((e) => e.fichier))
    const base = nomSur(nom || doc.titre)
    let fichier = join(dossier, `${base}.pdf`)
    if (!miens.has(fichier)) fichier = relative(this.dossier.racine, await cheminLibre(this.dossier.chemin(dossier), base, '.pdf'))
    const quand = horodatage()
    const copie = join(HISTORIQUE, id, `pdf-${quand}`)
    await ecrireFichier(this.dossier.chemin(fichier), octets)
    await ecrireFichier(this.dossier.chemin(`${copie}.pdf`), octets)
    await ecrireJSON(this.dossier.chemin(`${copie}.json`), doc.donnees)
    doc.exports = [...(doc.exports ?? []), { date: maintenant(), fichier, copie }]
    await this.poser(chemin, doc)
    return { chemin: this.dossier.chemin(fichier), nom: basename(fichier) }
  }

  async pdf(id, rang = -1) {
    const e = (await this.lire(id)).exports?.at(rang)
    if (!e) throw new Error('Ce document n’a pas encore de PDF.')
    const actuel = this.dossier.chemin(e.fichier), copie = this.dossier.chemin(`${e.copie}.pdf`)
    if (rang === -1 && await existe(actuel)) return actuel
    if (await existe(copie)) return copie
    if (await existe(actuel)) return actuel
    throw new Error('Ce PDF n’est plus dans le dossier.')
  }

  /** Les PDF faits, du plus récent au plus ancien. */
  async versions(id) {
    const { exports = [] } = await this.lire(id)
    return exports.map((e, rang) => ({ rang, date: e.date, nom: basename(e.fichier) })).reverse()
  }

  /** Reprend le contenu d'un PDF déjà fait. Ce qui est affiché maintenant est gardé dans l'historique. */
  async reprendre(id, rang) {
    const { chemin } = await this.trouver(id)
    const doc = { ...(await lireJSON(chemin)), id }
    const e = doc.exports?.[rang]
    const donnees = e && await lireJSON(this.dossier.chemin(`${e.copie}.json`))
    if (!donnees) throw new Error('Le contenu de cette version n’est plus dans l’historique.')
    await this.dossier.garderCopie(chemin, id, { toujours: true, motif: 'avant-reprise' })
    await this.poser(chemin, { ...doc, donnees, modifie: maintenant() })
    return donnees
  }

  async chemin(id) { return (await this.trouver(id)).chemin }
}

const sansNumero = (nom) => nom.replace(/ \(\d+\)$/, '')

/** Ce que la recherche regarde : les textes du document, sans les images ni les réglages. */
export function recherche({ titre, sousTitre, donnees }) {
  const mots = [titre, sousTitre]
  const suivre = (v, p) => {
    if (p > 5) return
    if (typeof v === 'string') { if (v.length < 6000 && !v.startsWith('data:')) mots.push(v) }
    else if (Array.isArray(v)) v.forEach((x) => suivre(x, p + 1))
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'photo') suivre(x, p + 1)
  }
  suivre(donnees, 0)
  return sansAccents(mots.filter(Boolean).join(' ')).slice(0, 20000)
}

export const sansAccents = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
