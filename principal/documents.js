// La bibliothèque : chaque courrier, chaque CV et chaque assemblage PDF est un fichier JSON à son nom, avec le PDF à côté.
//   Courriers/Lettre de motivation - Prénom NOM - Entreprise.json   ce qu'on rouvre et modifie
//   Courriers/Lettre de motivation - Prénom NOM - Entreprise.pdf    ce qu'on envoie
//   .historique/<id>/pdf-….pdf et .json                             chaque PDF fait, avec son contenu
//   .historique/<id>/avant-claude-….json                            le document avant chaque changement fait par Claude

import { mkdir, readdir, rename, stat } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { basename, join, relative } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { sansAccents } from '../interface/commun/texte.js'
import { resume as resumeCV } from '../interface/outils/cv/resume.js'
import { resume as resumePdf } from '../interface/outils/pdf/resume.js'
import { normaliser as normaliserTexte, resume as resumeTexte } from '../interface/outils/textes/modele.js'
import { HISTORIQUE, cheminLibre, dateApres, ecrireFichier, ecrireJSON, existe, horodatage, lireJSON, nomSur } from './dossier.js'
import { Sources } from './sources.js'

export const OUTILS = {
  textes: { dossier: 'Textes', nom: 'Texte' },
  courriers: { dossier: 'Courriers', nom: 'Courrier' },
  cv: { dossier: 'CV', nom: 'CV' },
  pdf: { dossier: 'PDF', nom: 'PDF' },
}

const maintenant = () => new Date().toISOString()
const champs = (o, liste) => Object.fromEntries(liste.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]))

export class Bibliotheque {
  /** @param {import('./dossier.js').Dossier} dossier  @param {(chemin: string) => Promise<void>} jeter */
  constructor(dossier, jeter) {
    this.dossier = dossier
    this.jeter = jeter
    this.sources = new Sources(dossier)
    this.index = new Map() // id → { chemin, mtime, doc sans ses données }
    this.partis = new Map() // ceux dont le fichier a été enlevé sans nous : un document ouvert le remettra
    this.abimes = []
    this.dehors = false // quelque chose a changé sans passer par nous : la veille le signale aux écrans
  }

  /** Relit le dossier : seuls les fichiers nouveaux ou changés sont rouverts. */
  async actualiser() {
    const vus = new Set()
    const avant = new Map(this.index) // une écriture peut arriver pendant qu'on lit : elle garde sa place
    const connus = new Map([...avant.values()].map((x) => [x.chemin, x]))
    const aLire = []
    this.abimes = []
    for (const [outil, { dossier }] of Object.entries(OUTILS)) {
      let noms = []
      try { noms = await readdir(this.dossier.chemin(dossier)) } catch { continue }
      for (const nom of noms) {
        if (!nom.endsWith('.json') || nom.startsWith('.')) continue
        const chemin = this.dossier.chemin(dossier, nom)
        const mtimeMs = await stat(chemin).then((s) => s.mtimeMs, () => null)
        if (mtimeMs === null) continue // renommé ou enlevé à l'instant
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
        this.dehors = true
      } catch (e) {
        this.abimes.push({ nom, message: e.message })
      }
    }
    for (const [id, x] of avant) {
      if (vus.has(id) || this.index.get(id) !== x) continue
      this.partis.set(id, x)
      this.index.delete(id)
      this.dehors = true
    }
  }

  retenir(chemin, doc, mtime) {
    const { donnees, ...reste } = doc
    this.index.set(doc.id, { chemin, mtime, doc: { ...reste, recherche: recherche(doc) } })
  }

  resume({ chemin, doc }) {
    const dernier = doc.exports?.at(-1) ?? null
    return {
      ...champs(doc, ['id', 'outil', 'titre', 'sousTitre', 'cree', 'modifie', 'candidature', 'source', 'depuis', 'par', 'recherche']),
      fichier: basename(chemin),
      pdf: dernier && { date: dernier.date, nom: basename(dernier.fichier), ...champs(dernier, ['taille']) },
      exports: doc.exports?.length ?? 0,
      copies: doc.copies ?? 0,
    }
  }

  async lister() {
    await this.actualiser()
    return [...this.index.values()].map((x) => this.resume(x)).sort((a, b) => (a.modifie < b.modifie ? 1 : -1))
  }

  async trouver(id) {
    // Le fichier suit le nom du document : le connecteur, ou l'application, a pu le renommer entre-temps.
    if (!this.index.has(id) || !(await existe(this.index.get(id).chemin))) await this.actualiser()
    const x = this.index.get(id)
    if (!x) throw new Error('Ce document n’est plus dans le dossier.')
    return x
  }

  async lire(id) {
    const { chemin } = await this.trouver(id)
    return { ...(await lireJSON(chemin)), id }
  }

  /** `par` : « claude » si c'est lui qui l'écrit. `depuis` : le document dont ce PDF est parti. `origine` : le fichier de l'ordinateur d'où il vient. */
  creer(outil, { titre, sousTitre = '', nomFichier, donnees, candidature, source, depuis, origine, par, cree, modifie } = {}) {
    return this.dossier.seul(async () => {
      if (!OUTILS[outil]) throw new Error(`Outil inconnu : ${outil}`)
      const doc = {
        etabli: 1, outil, id: randomUUID(), titre: titre || 'Sans titre', sousTitre,
        cree: cree ?? maintenant(), modifie: modifie ?? cree ?? maintenant(),
        ...champs({ candidature, source, depuis, origine, par }, ['candidature', 'source', 'depuis', 'origine', 'par']), exports: [], donnees: donnees ?? {},
      }
      const dossier = this.dossier.chemin(OUTILS[outil].dossier)
      await mkdir(dossier, { recursive: true })
      const chemin = await cheminLibre(dossier, nomSur(nomFichier || doc.titre), '.json')
      await this.poser(chemin, doc)
      return doc
    })
  }

  async poser(chemin, doc) {
    await ecrireJSON(chemin, doc)
    this.retenir(chemin, doc, (await stat(chemin)).mtimeMs)
  }

  /**
   * Enregistre. Le fichier suit le nom du document ; les PDF déjà faits gardent le leur.
   * `vu` : la date du document tel qu'on l'avait lu. S'il a changé depuis (Claude y a écrit), rien n'est enregistré :
   * sa version est gardée, et renvoyée dans `conflit`, pour que l'écran réunisse les deux.
   */
  ecrire(id, { titre, sousTitre, nomFichier, donnees, candidature }, { vu } = {}) {
    return this.dossier.seul(async () => {
      const avant = this.index.get(id)
      const { chemin, doc: { recherche: _, ...connu } } = await this.trouver(id).catch((e) => { const x = avant ?? this.partis.get(id); if (x) return x; throw e })
      const lu = await lireJSON(chemin)
      // Le fichier a été enlevé pendant qu'on écrivait : on le remet, plutôt que de perdre le texte.
      const doc = { ...(lu ?? connu), id }
      if (lu && vu && doc.modifie !== vu) {
        await this.copier(chemin, doc, doc.par === 'claude' ? 'de-claude' : 'ailleurs')
        await this.poser(chemin, doc)
        return { conflit: champs(doc, ['modifie', 'donnees', 'par']) }
      }
      await this.dossier.garderCopie(chemin, id)
      Object.assign(doc, champs({ titre, sousTitre, donnees, candidature }, ['titre', 'sousTitre', 'donnees', 'candidature']), { modifie: dateApres(doc.modifie) })
      delete doc.par // relu et changé par la personne
      await this.ranger(chemin, doc, nomFichier, !!lu)
      return this.resume(this.index.get(id))
    })
  }

  /** Un changement fait par Claude : le document d'avant est toujours gardé. `action` reçoit le document et le change. */
  modifierPourClaude(id, action) {
    return this.dossier.seul(async () => {
      const { chemin } = await this.trouver(id)
      const doc = { ...(await lireJSON(chemin)), id }
      const { nomFichier } = await action(doc)
      await this.copier(chemin, doc, 'avant-claude')
      Object.assign(doc, { modifie: dateApres(doc.modifie), par: 'claude' })
      await this.ranger(chemin, doc, nomFichier, true)
      return doc
    })
  }

  async copier(chemin, doc, motif) {
    if (await this.dossier.garderCopie(chemin, doc.id, { toujours: true, motif, garder: 50 })) doc.copies = (doc.copies ?? 0) + 1
  }

  /** Écrit le document, sous un fichier à son nom. */
  async ranger(chemin, doc, nomFichier, present) {
    let cible = chemin
    const voulu = nomSur(nomFichier || doc.titre)
    if (sansNumero(basename(chemin, '.json')) !== voulu) {
      cible = await cheminLibre(this.dossier.chemin(OUTILS[doc.outil].dossier), voulu, '.json', chemin)
      if (present && cible !== chemin) await rename(chemin, cible)
    }
    this.partis.delete(doc.id)
    await this.poser(cible, doc)
  }

  /** Un CV ou un assemblage de plus, à partir de celui-ci, sous un autre nom. */
  async dupliquer(id, titre) {
    const { outil, donnees, titre: avant } = await this.lire(id)
    if (outil === 'courriers') throw new Error('Un courrier ne se duplique pas : repartez de lui pour quelqu’un d’autre.')
    const nom = titre || `${avant} (copie)`, neuves = { ...donnees, nom, ...(outil === 'textes' ? { pdf_nom: '' } : {}) }
    const r = { cv: () => resumeCV(nom, donnees.cv), pdf: () => resumePdf(neuves), textes: () => resumeTexte(normaliserTexte(neuves)) }[outil]()
    return this.creer(outil, { ...r, donnees: neuves })
  }

  /** À la corbeille du bureau, avec ses PDF : on peut toujours les en ressortir. */
  async supprimer(id) {
    const { chemin } = await this.trouver(id)
    const doc = await this.lire(id)
    for (const f of new Set((doc.exports ?? []).map((e) => this.dossier.chemin(e.fichier)))) if (await existe(f)) await this.jeter(f)
    await this.jeter(chemin)
    this.index.delete(id)
    this.partis.delete(id)
    if (doc.outil === 'pdf') await this.oublierPages(id)
  }

  /** Une pièce d'identité ne doit pas rester dans un coin : les copies des pages et les versions gardées partent aussi. */
  async oublierPages(id) {
    const garde = this.dossier.chemin(HISTORIQUE, id)
    if (await existe(garde)) await this.jeter(garde)
    await this.rangerSources()
  }

  /** Les copies de fichiers qu'aucun assemblage n'emploie plus vont à la corbeille. */
  async rangerSources(options) {
    const ids = [...this.index.values()].filter((x) => x.doc.outil === 'pdf').map((x) => x.doc.id)
    for (const cle of await this.sources.inutiles(ids, options)) await this.jeter(this.sources.chemin(cle))
  }

  /** Range un PDF : le dernier, à son nom, à côté du document ; et une copie datée, avec le contenu exact (`donnees`). */
  ajouterPdf(id, octets, nom, donnees) {
    return this.dossier.seul(async () => {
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
      await ecrireJSON(this.dossier.chemin(`${copie}.json`), donnees ?? doc.donnees)
      doc.exports = [...(doc.exports ?? []), { date: maintenant(), fichier, copie, taille: octets.length }]
      delete doc.par // relu : le PDF est fait
      await this.poser(chemin, doc)
      return { chemin: this.dossier.chemin(fichier), nom: basename(fichier), taille: octets.length }
    })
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

  /** Le dernier PDF dit-il encore ce que dit le document ? Rien n'a changé depuis ; ou ce qui a changé est revenu, et le contenu gardé avec lui est le même. */
  async pdfAJour(id) {
    const doc = await this.lire(id), e = doc.exports?.at(-1)
    return !!e && (doc.modifie <= e.date || isDeepStrictEqual(await lireJSON(this.dossier.chemin(`${e.copie}.json`)).catch(() => null), doc.donnees))
  }

  /** Ce qu'on peut reprendre, du plus récent au plus ancien : chaque PDF fait (`rang`), et autour de Claude (`copie`). */
  async versions(id) {
    const { exports = [] } = await this.lire(id)
    const noms = await readdir(this.dossier.chemin(HISTORIQUE, id)).catch(() => [])
    return [
      ...exports.map((e, rang) => ({ rang, date: e.date, nom: basename(e.fichier) })),
      ...noms.filter((n) => COPIE.test(n)).map((copie) => ({ copie, date: dateDe(copie), nom: NOMS_COPIES[COPIE.exec(copie)[1]] })),
    ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.rang ?? 0) - (a.rang ?? 0)))
  }

  /** Reprend un contenu gardé : le rang d'un PDF, ou le nom d'une copie. Ce qui est là maintenant est gardé dans l'historique. */
  reprendre(id, quoi) {
    return this.dossier.seul(async () => {
      const { chemin } = await this.trouver(id)
      const doc = { ...(await lireJSON(chemin)), id }
      const copie = COPIE.test(String(quoi)) && await lireJSON(this.dossier.chemin(HISTORIQUE, id, quoi))
      const e = !copie && doc.exports?.[quoi]
      const donnees = copie ? copie.donnees : e && await lireJSON(this.dossier.chemin(`${e.copie}.json`))
      if (!donnees) throw new Error('Le contenu de cette version n’est plus dans l’historique.')
      await this.dossier.garderCopie(chemin, id, { toujours: true, motif: 'avant-reprise' })
      const r = { ...doc, ...(copie ? champs(copie, ['titre', 'sousTitre']) : {}), donnees, modifie: dateApres(doc.modifie) }
      delete r.par
      await this.poser(chemin, r)
      return donnees
    })
  }

  async chemin(id) { return (await this.trouver(id)).chemin }
}

const sansNumero = (nom) => nom.replace(/ \(\d+\)$/, '')

// « avant-claude-2026-12-24T18-05-09-123.json » : une copie, d'où elle vient, et sa date.
const COPIE = /^(avant-claude|de-claude|ailleurs)-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})(?: \(\d+\))?\.json$/
const NOMS_COPIES = { 'avant-claude': 'Avant une modification de Claude', 'de-claude': 'Écrite par Claude pendant que vous écriviez', ailleurs: 'Changée ailleurs pendant que vous écriviez' }
const dateDe = (nom) => { const [, , jour, h, m, s, ms] = COPIE.exec(nom); return new Date(`${jour}T${h}:${m}:${s}.${ms}`).toISOString() }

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

