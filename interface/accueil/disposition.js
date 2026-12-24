// La disposition de l'accueil : quels éléments, dans quel ordre, sur combien de colonnes. N'affiche rien.
// Elle est dans accueil.json, avec les documents : elle suit le dossier d'un ordinateur à l'autre.

export const LARGEURS = [[1, 'Petite'], [2, 'Moyenne'], [4, 'Pleine']]

/** Les éléments à montrer, dans l'ordre. Sans choix : tous. Un élément qui n'existe plus est passé. */
export function disposer(tous, choix) {
  if (!choix) return tous.map((x) => ({ ...x }))
  const par = new Map(tous.map((x) => [x.id, x]))
  return choix.flatMap(({ id, large }) => { const x = par.get(id); par.delete(id); return x ? [{ ...x, large: LARGEURS.some(([v]) => v === large) ? large : x.large }] : [] })
}
/** Une disposition venue du disque ou de l'écran, propre ; null : aucune, donc tout. */
export const valider = (l) => (Array.isArray(l) ? l.slice(0, 200).map((x) => ({ id: String(x?.id ?? '').slice(0, 120), large: LARGEURS.some(([v]) => v === x?.large) ? x.large : 1 })).filter((x, i, tous) => x.id && tous.findIndex((y) => y.id === x.id) === i) : null)
export const enChoix = (liste) => liste.map(({ id, large }) => ({ id, large }))

/** Déplace un élément juste avant un autre (null : à la fin). Rend la nouvelle liste. */
export function deplacer(liste, id, avant) {
  if (id === avant) return liste
  const x = liste.find((e) => e.id === id), reste = liste.filter((e) => e.id !== id)
  const i = avant === null ? reste.length : reste.findIndex((e) => e.id === avant)
  return x ? reste.toSpliced(i < 0 ? reste.length : i, 0, x) : liste
}
