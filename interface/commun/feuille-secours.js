// Une feuille de secours : les 24 mots d'une clé, son QR code, et comment s'en servir. Rien n'en est enregistré.

import { brut, html, poser } from './html.js'
import { dessiner } from '../outils/cv/qr.js'

/** Les mots, à lire et à recopier : <ol class="co-mots">. */
export const listeMots = (mots) => html`<ol class="co-mots">${mots.split('-').map((m, i) => html`<li data-n="${i + 1}">${m}</li>`)}</ol>`

/** Une page : un titre, une phrase, la clé, puis des rubriques [titre, contenu]. */
export const page = ({ titre, dit, mots, rubriques, pied }) => html`<section class="fe-page" data-theme="jour">
  <h1>${titre}</h1><p>${dit}</p>
  <div class="fe-cle"><ol>${mots.split('-').map((m, i) => html`<li data-n="${i + 1}">${m}</li>`)}</ol>${brut(dessiner(mots))}</div>
  ${rubriques.map(([t, c]) => html`<div><h2>${t}</h2>${c}</div>`)}
  <p class="fe-pied">${pied}</p></section>`

export const aujourdhui = () => new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

/** Imprime ces pages, et elles seules ; `lancer` ouvre la fenêtre d'impression et dit si c'est parti. */
export async function imprimer(pages, lancer) {
  const style = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./feuille-secours.css', import.meta.url).href })
  const zone = document.createElement('div')
  zone.id = 'feuille'
  zone.setAttribute('aria-hidden', 'true')
  try {
    await new Promise((ok, ko) => { style.addEventListener('load', ok); style.addEventListener('error', () => ko(new Error('La feuille ne s’est pas préparée.'))); document.head.append(style) })
    poser(zone, html`${pages}`)
    document.body.append(zone)
    await document.fonts.ready
    return await lancer()
  } finally { zone.remove(); style.remove() }
}
