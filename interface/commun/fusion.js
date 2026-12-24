// Réunir deux changements faits en même temps : ce qui est tapé à l'écran, et ce que Claude vient d'écrire.
// `base` est ce que les deux avaient sous les yeux au départ.

const texte = (x) => JSON.stringify(x)
const pareil = (a, b) => texte(a) === texte(b)
const estObjet = (x) => !!x && typeof x === 'object' && !Array.isArray(x)

/** Ce qui n'a changé que d'un côté est repris. Là où les deux ont changé la même chose, `ici` l'emporte. */
export function fusionner(base, ici, la) {
  if (pareil(base, ici)) return la
  if (pareil(base, la) || pareil(ici, la)) return ici
  if (estObjet(ici) && estObjet(la)) {
    const b = estObjet(base) ? base : {}, r = {}
    for (const k of new Set([...Object.keys(ici), ...Object.keys(la)])) {
      const v = fusionner(b[k], ici[k], la[k])
      if (v !== undefined) r[k] = v
    }
    return r
  }
  if (Array.isArray(ici) && Array.isArray(la)) return listes(Array.isArray(base) ? base : [], ici, la)
  return ici
}

function listes(base, ici, la) {
  // Des fiches, avec leur identifiant : une par une.
  if ([...base, ...ici, ...la].every((x) => estObjet(x) && x.id !== undefined)) {
    const par = (l) => new Map(l.map((x) => [x.id, x]))
    const B = par(base), I = par(ici), L = par(la)
    const intacte = (x) => B.has(x.id) && pareil(B.get(x.id), x) // retirée d'un côté et inchangée de l'autre : retirée
    return [
      ...ici.filter((x) => L.has(x.id) || !intacte(x)).map((x) => (L.has(x.id) ? fusionner(B.get(x.id), x, L.get(x.id)) : x)),
      ...la.filter((x) => !I.has(x.id) && !intacte(x)),
    ]
  }
  // Des lignes, sans rien d'ajouté ni d'enlevé : chacune à sa place.
  if (base.length === ici.length && base.length === la.length) return ici.map((x, i) => fusionner(base[i], x, la[i]))
  // Un historique, une liste qui s'allonge : celle d'ici, avec ce qui a été ajouté et enlevé là-bas.
  const [b, i, l] = [base, ici, la].map((x) => new Set(x.map(texte)))
  return [...ici.filter((x) => l.has(texte(x)) || !b.has(texte(x))), ...la.filter((x) => !b.has(texte(x)) && !i.has(texte(x)))]
}
