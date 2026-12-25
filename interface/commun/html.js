// Écrire du HTML sans se soucier des caractères spéciaux : tout ce qui est inséré est protégé.
//   html`<p>${texte}</p>`      `texte` est protégé
//   html`<ul>${liste.map((x) => html`<li>${x}</li>`)}</ul>`

class Html {
  constructor(texte) { this.texte = texte }
  toString() { return this.texte }
}

const REMPLACE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const proteger = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => REMPLACE[c])
export const brut = (t) => new Html(String(t))

function valeur(v) {
  if (v instanceof Html) return v.texte
  if (Array.isArray(v)) return v.map(valeur).join('')
  return v === null || v === undefined || v === false ? '' : proteger(v)
}
export const html = (morceaux, ...valeurs) => new Html(morceaux.reduce((t, m, i) => t + valeur(valeurs[i - 1]) + m))

export const $ = (selecteur, racine = document) => racine.querySelector(selecteur)
export const $$ = (selecteur, racine = document) => [...racine.querySelectorAll(selecteur)]
export const poser = (element, contenu) => { element.innerHTML = valeur(contenu); return element }

/** Un seul écouteur pour tous les boutons `data-faire="…"` d'une zone. */
export function boutons(racine, actions) {
  racine.addEventListener('click', (e) => {
    const b = e.target.closest('[data-faire]')
    if (!b || !racine.contains(b) || b.disabled) return
    const action = actions[b.dataset.faire]
    if (action) { e.preventDefault(); action(b, e) }
  })
}

export const attendre = (action, ms) => {
  let minuteur
  const f = (...a) => { clearTimeout(minuteur); minuteur = setTimeout(() => action(...a), ms) }
  f.annuler = () => clearTimeout(minuteur)
  return f
}
export const pluriel = (n, mot, plusieurs = `${mot}s`) => `${n} ${n > 1 ? plusieurs : mot}`
/** Une phrase finit par un seul point, même après « déc. ». */
export const fin = (phrase) => (phrase.endsWith('.') ? phrase : `${phrase}.`)
