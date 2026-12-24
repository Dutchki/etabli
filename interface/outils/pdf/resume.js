// Le nom d'un PDF assemblé : dans la bibliothèque, et pour son fichier. N'affiche rien.

import { pluriel } from '../../commun/html.js'

export const SANS_NOM = 'PDF sans nom'

/** @param {object} d  les données d'un assemblage (voir donnees.js) */
export function resume(d) {
  const nom = String(d?.nom ?? '').trim() || nomPropose(d)
  const n = d?.pages?.length ?? 0
  return { titre: nom, sousTitre: n ? [pluriel(n, 'page'), ...origines(d)].join(' · ') : '', nomFichier: nom }
}

/** Sans nom donné : celui du premier fichier apporté. */
export function nomPropose(d) {
  const premier = d?.sources?.find((s) => s.id === d.pages?.[0]?.s)
  return premier ? sansExtension(premier.nom) : SANS_NOM
}

export const sansExtension = (nom) => String(nom ?? '').replace(/\.(pdf|jpe?g|png|webp)$/i, '').trim() || SANS_NOM

/** D'où viennent les pages, dans l'ordre : « Lettre, CV et 2 autres ». */
function origines(d) {
  const noms = [...new Set((d.pages ?? []).map((p) => p.s))].map((id) => d.sources?.find((s) => s.id === id)).filter(Boolean).map((s) => sansExtension(s.nom))
  if (noms.length < 2) return []
  return [noms.length > 3 ? `${noms.slice(0, 2).join(', ')} et ${noms.length - 2} autres` : noms.join(', ')]
}
