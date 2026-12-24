// La fiche : l'identité, saisie une fois. Un nouveau courrier et un nouveau CV la reprennent.
// Les documents déjà faits ne changent pas quand elle change.

import { ecrireJSON, lireJSON } from './dossier.js'

export const CHAMPS = ['prenom', 'nom', 'qualite', 'adresse', 'cp', 'ville', 'tel', 'mail', 'site', 'linkedin', 'github']

/** Une signature : un tracé (« M1 2L3 4 ») ou l'image d'une photo, avec sa taille. */
function signature(s) {
  const l = +s?.l, h = +s?.h
  if (!(l > 0) || !(h > 0)) return null
  if (typeof s.trait === 'string' && /^[MLQCZ\d\s.,-]+$/i.test(s.trait)) return { trait: s.trait, l, h, e: +s.e || 2.4 }
  return typeof s.src === 'string' && s.src.startsWith('data:image/png;base64,') ? { src: s.src, l, h } : null
}

export class Fiche {
  constructor(dossier) {
    this.dossier = dossier
    this.chemin = dossier.chemin('fiche.json')
  }

  async lire() {
    const f = (await lireJSON(this.chemin)) ?? {}
    return { ...Object.fromEntries(CHAMPS.map((k) => [k, String(f[k] ?? '')])), photo: f.photo?.src ? f.photo : null, signature: signature(f.signature) }
  }

  async ecrire(f) {
    const propre = Object.fromEntries(CHAMPS.map((k) => [k, String(f[k] ?? '').trim()]))
    propre.photo = typeof f.photo?.src === 'string' && f.photo.src.startsWith('data:image/') ? f.photo : null
    propre.signature = signature(f.signature)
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
