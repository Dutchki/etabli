// Le suivi des candidatures, en un fichier : Candidatures/candidatures.json.
// Les fichiers joints à une fiche (le PDF envoyé, une réponse) vont dans Candidatures/Fichiers/<structure>/.

import { copyFile, mkdir, stat } from 'node:fs/promises'
import { basename, extname, relative, sep } from 'node:path'
import { ajouterEvenement, aujourdhui, normaliser } from '../interface/outils/candidatures/modele.js'
import { cheminLibre, ecrireFichier, ecrireJSON, existe, lireJSON, nomSur } from './dossier.js'

export class Candidatures {
  constructor(dossier) {
    this.dossier = dossier
    this.chemin = dossier.chemin('Candidatures', 'candidatures.json')
    this.tour = Promise.resolve()
  }

  async lire() { return normaliser(await lireJSON(this.chemin)) }

  async ecrire(etat) {
    const propre = { ...normaliser(etat), savedAt: new Date().toISOString() }
    await this.dossier.garderCopie(this.chemin, 'candidatures')
    await ecrireJSON(this.chemin, propre)
    return propre
  }

  /** Lire, changer, écrire : l'un après l'autre, jamais deux à la fois. */
  modifier(action) {
    const suite = this.tour.catch(() => {}).then(async () => {
      const etat = await this.lire()
      const retour = await action(etat)
      await this.ecrire(etat)
      return retour
    })
    this.tour = suite
    return suite
  }

  /** Un courrier envoyé à cette structure : une ligne d'historique, et le statut qui suit. */
  noterEnvoi(id, { texte, date = aujourdhui() }) {
    return this.modifier((etat) => {
      const c = etat.candidatures.find((x) => x.id === id)
      if (!c) throw new Error('Cette candidature n’est plus dans le suivi.')
      ajouterEvenement(c, { date, type: 'envoi', texte })
      return { org: c.org, statut: c.statut }
    })
  }

  async rangerFichier(org, nom, contenu) {
    const dossier = this.dossier.chemin('Candidatures', 'Fichiers', nomSur(org, 80))
    await mkdir(dossier, { recursive: true })
    const ext = extname(nom)
    const chemin = await cheminLibre(dossier, nomSur(basename(nom, ext)), ext)
    if (typeof contenu === 'string') await copyFile(contenu, chemin)
    else await ecrireFichier(chemin, contenu)
    return relative(this.dossier.racine, chemin)
  }

  /** Copie des fichiers et les attache à la fiche. `fichiers` : { nom, contenu (octets ou chemin), empreinte } */
  async joindre(id, fichiers) {
    return this.modifier(async (etat) => {
      const c = etat.candidatures.find((x) => x.id === id)
      if (!c) throw new Error('Cette candidature n’est plus dans le suivi.')
      for (const f of fichiers) {
        const chemin = await this.rangerFichier(c.org, f.nom, f.contenu)
        c.fichiers.push({ nom: f.nom, chemin, date: new Date().toISOString(), ...(f.empreinte ? { empreinte: f.empreinte } : {}) })
      }
      return c.fichiers
    })
  }

  /** Le chemin complet d'un fichier joint, seulement s'il est bien dans le dossier. */
  async fichier(id, chemin) {
    const etat = await this.lire()
    const f = etat.candidatures.find((x) => x.id === id)?.fichiers.find((x) => x.chemin === chemin)
    const complet = f && this.dossier.chemin(f.chemin)
    if (!complet || !complet.startsWith(this.dossier.racine + sep) || !(await existe(complet))) throw new Error('Ce fichier n’est plus dans le dossier.')
    return complet
  }

  /**
   * Reprend un ancien suivi. Une fiche inconnue s'ajoute ; une fiche déjà là n'est remplacée que si le fichier
   * importé est plus récent que le suivi. L'état d'avant reste dans l'historique.
   */
  async importer(donnees, { empreinte, date, recherche } = {}) {
    if (await existe(this.chemin)) await this.dossier.garderCopie(this.chemin, 'candidatures', { toujours: true, motif: 'avant-import' })
    const avant = (await existe(this.chemin)) ? (await stat(this.chemin)).mtime : null
    return this.modifier((etat) => {
      const recu = normaliser(donnees)
      const plusRecent = !avant || (date && date > avant)
      const bilan = { ajoutees: 0, remplacees: 0, gardees: 0 }
      for (const c of recu.candidatures) {
        const i = etat.candidatures.findIndex((x) => x.id === c.id)
        if (i < 0) { etat.candidatures.push(c); bilan.ajoutees++ }
        else if (plusRecent) { etat.candidatures[i] = { ...c, fichiers: etat.candidatures[i].fichiers }; bilan.remplacees++ }
        else bilan.gardees++
      }
      for (const k of ['difficultes', 'besoins']) if (recu.bilan[k] && (plusRecent || !etat.bilan[k])) etat.bilan[k] = recu.bilan[k]
      if (recu.stage && !etat.stage) etat.stage = recu.stage
      if (recherche?.titre && (plusRecent || !etat.recherche.precision)) etat.recherche = { ...etat.recherche, ...recherche }
      etat.imports = [...new Set([...(etat.imports ?? []), empreinte].filter(Boolean))]
      return bilan
    })
  }

  /** Où écrire : les adresses du suivi, puis celles des courriers déjà faits. */
  static carnet(etat, courriers) {
    const vus = new Set()
    const liste = []
    for (const c of etat.candidatures) {
      liste.push({ source: 'candidature', id: c.id, nom: c.org, detail: [c.destinataire.nom, c.destinataire.fonction].filter(Boolean).join(', '), adresse: c.adresse })
      vus.add(c.id)
    }
    for (const d of courriers) {
      if (d.candidature && vus.has(d.candidature)) continue
      liste.push({ source: 'courrier', id: d.id, nom: d.titre, detail: d.sousTitre, adresse: '' })
    }
    return liste.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
  }
}

