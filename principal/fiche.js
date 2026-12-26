// La fiche : l'identité, saisie une fois. Un nouveau courrier et un nouveau CV la reprennent.
// Les documents déjà faits ne changent pas quand elle change.

import { dessinPropre } from '../interface/outils/pdf/donnees.js'
import { ecrireJSON, lireJSON } from './dossier.js'

export const CHAMPS = ['prenom', 'nom', 'qualite', 'adresse', 'cp', 'ville', 'tel', 'mail', 'site', 'linkedin', 'github']

export class Fiche {
  constructor(dossier) {
    this.dossier = dossier
    this.chemin = dossier.chemin('fiche.json')
  }

  async lire() {
    const f = (await lireJSON(this.chemin)) ?? {}
    return { ...Object.fromEntries(CHAMPS.map((k) => [k, String(f[k] ?? '')])), photo: f.photo?.src ? f.photo : null, signature: dessinPropre(f.signature) }
  }

  async ecrire(f) {
    const propre = Object.fromEntries(CHAMPS.map((k) => [k, String(f[k] ?? '').trim()]))
    propre.photo = typeof f.photo?.src === 'string' && f.photo.src.startsWith('data:image/') ? f.photo : null
    propre.signature = dessinPropre(f.signature)
    await this.dossier.garderCopie(this.chemin, 'fiche')
    await ecrireJSON(this.chemin, propre)
    return this.lire()
  }

  /** Remplit les cases vides, sans toucher aux autres. Renvoie le nom des cases remplies. */
  async completer(champs) {
    const f = await this.lire()
    const remplies = []
    for (const k of [...CHAMPS, 'photo']) {
      if (!f[k] && champs[k]) { f[k] = champs[k]; remplies.push(k) }
    }
    if (remplies.length) await this.ecrire(f)
    return remplies
  }
}
