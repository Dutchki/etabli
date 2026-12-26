// Un dossier est un chemin : « Maison/Factures » est le dossier Factures, dans Maison. N'affiche rien : l'interface, le
// processus principal et le gardien du coffre s'en servent.

import { sansAccents } from './texte.js'

const PROFONDEUR = 12
export const nomPropre = (v) => String(v ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim()
/** Un chemin tapé ou venu du disque : ses noms propres, sans vide, douze l'un dans l'autre au plus. */
export const cheminPropre = (v) => String(v ?? '').split('/').map(nomPropre).filter(Boolean).slice(0, PROFONDEUR).join('/')
/** Un nom qui n'a pas été tapé comme un chemin, celui d'une entreprise ou d'une page : « A/B Conseil » est un seul dossier. */
export const enUnNom = (v) => nomPropre(String(v ?? '').replace(/\s*\/\s*/g, '-'))

export const parent = (c) => c.slice(0, Math.max(0, c.lastIndexOf('/')))
export const court = (c) => c.slice(c.lastIndexOf('/') + 1)
export const joindre = (dossier, nom) => (dossier ? `${dossier}/${nom}` : nom)
export const lisible = (c) => c.replaceAll('/', ' / ')
/** `c` est-il le dossier `d`, ou dedans ? */
export const dedans = (c, d) => c === d || c.startsWith(`${d}/`)
/** Le dossier `avant` devient `apres`, avec tout ce qu'il contient. `apres` vide : ce qu'il contenait remonte à la racine. */
export const suivre = (c, avant, apres) => (c === avant ? apres : apres ? apres + c.slice(avant.length) : c.slice(avant.length + 1))
/** Un dossier et tous ceux où il est : « Maison », puis « Maison/Factures ». */
export const lignee = (c) => c.split('/').map((_, i, l) => l.slice(0, i + 1).join('/')).filter(Boolean)

const simple = (t) => sansAccents(t).trim()
/** « maison/factures » est le dossier « Maison/Factures » : chaque nom tapé rejoint celui qui existe à cet endroit. */
export function connu(tape, chemins) {
  const la = new Set(chemins.flatMap(lignee))
  return cheminPropre(tape).split('/').reduce((ou, nom) => { const voulu = joindre(ou, nom); return [...la].find((c) => parent(c) === ou && simple(court(c)) === simple(nom)) ?? voulu }, '')
}
const parNom = (a, b) => a.localeCompare(b, 'fr', { numeric: true })
/** Par ordre alphabétique, chaque dossier suivi de ceux qu'il contient. */
export const comparer = (a, b) => { const x = a.split('/'), y = b.split('/'); for (let i = 0; i < Math.min(x.length, y.length); i++) { const n = parNom(x[i], y[i]); if (n) return n } return x.length - y.length }

/**
 * Les dossiers, l'un dans l'autre, et ce que chacun contient. `crees` : ceux qui existent même vides.
 * @returns {Map<string, { chemin: string, nom: string, dossiers: object[], contenu: object[], total: number }>}  par chemin ; la racine est ''
 */
export function arbre(liste, crees = [], cheminDe = (x) => x.dossier) {
  const par = new Map([['', { chemin: '', nom: '', dossiers: [], contenu: [], total: 0 }]])
  const noeud = (chemin) => {
    if (!par.has(chemin)) { const n = { chemin, nom: court(chemin), dossiers: [], contenu: [], total: 0 }; par.set(chemin, n); noeud(parent(chemin)).dossiers.push(n) }
    return par.get(chemin)
  }
  for (const c of crees) noeud(c)
  for (const x of liste) {
    const c = cheminDe(x) || ''
    noeud(c).contenu.push(x)
    for (const p of ['', ...lignee(c)]) par.get(p).total++
  }
  for (const n of par.values()) n.dossiers.sort((a, b) => parNom(a.nom, b.nom))
  return par
}
