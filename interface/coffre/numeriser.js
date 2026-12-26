// Numériser dans le coffre : les pages vont du scanner à cette fenêtre, puis au gardien, qui les chiffre. Rien n'en est écrit en clair.

import { nomDuJour, numeriser } from '../commun/numeriser.js'
import { demander, gardien, reste } from './liens.js'


const VOIE = {
  connus: () => demander('scanners'), chercher: () => demander('chercherScanners'), page: (o) => demander('numeriser', o), arreter: () => demander('arreterNumerisation'),
  relier: () => demander('relierScanner'), sur: (f) => window.coffre.surNumerisation(f),
}
let enCours = null, dedans = 0 // la fenêtre du scanner : ses pages, leur dossier ; et combien
const remises = new Set() // ce qu'elle a donné à l'atelier, et qu'il n'a pas encore rangé : { nom, octets, dossier, recue }
const dire = () => reste('scanner', dedans > 0 || remises.size > 0)
/** L'atelier les a, à l'écran : c'est à lui de les ranger. */
export function recues() { for (const x of remises) x.recue = true }
/** À appeler quand il commence à tout ranger ; ce que cela rend, quand il a fini : ce qu'il avait est à l'abri, ou en a été retiré exprès. */
export function rangement() { const l = [...remises].filter((x) => x.recue); return () => { for (const x of l) remises.delete(x); dire() } }
/** Ce qu'il n'a pas rangé, parce qu'il était occupé ou n'y est pas arrivé, va dans le coffre, sous le nom du jour. Rend ces noms. */
export async function garderRemises() {
  const noms = []
  for (const x of remises) { await gardien('ecrire', x.nom, x.octets, { type: 'application/pdf', dossier: x.dossier }); remises.delete(x); noms.push(x.nom) }
  dire()
  return noms
}
export function oublierRemises() { remises.clear(); dire() }
/** Avant un verrouillage, ou de fermer : les pages déjà faites se rangent de même. On les retrouve à la prochaine ouverture. Rend combien de documents. */
export async function garderNumerisation() {
  const { length } = await garderRemises(), octets = enCours?.elles.pdf()
  if (!octets) return length
  await gardien('ecrire', `${nomDuJour()}.pdf`, octets, { type: 'application/pdf', dossier: enCours.dossier })
  enCours?.elles.clore()
  dedans = 0 // sans attendre qu'elle se ferme : le processus principal va lire ce qu'il en reste
  dire()
  return length + 1
}
/**
 * Rend un PDF, ou null si on y renonce. `dossier` : où il irait si le coffre se verrouillait avant la fin ; `prudent` : demandé par l'atelier ;
 * `garder` : voir `numeriser`. Sans lui, le document est remis à l'atelier, et reste aussi ici jusqu'à ce qu'il l'ait rangé.
 */
export async function numeriserIci({ dossier = '', prudent = false, garder = null } = {}) {
  const remettre = async (r) => { remises.add({ ...r, dossier, recue: false }) }
  try {
    return await numeriser({ voie: VOIE, chemin: 'coffre', prudent, ranger: !!garder, garder: garder ?? remettre, surPages: (elles) => { enCours = { elles, dossier } }, surReste: (n) => { dedans = n; dire() } })
  } finally { enCours = null }
}
