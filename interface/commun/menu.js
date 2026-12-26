// Ce qu'on peut faire d'une chose, dit une seule fois : dans un menu « Plus », ou en toutes lettres à droite des colonnes.
//   une action : [action, nom, détail, impossible] ; null : un trait ; false ou rien : elle ne s'applique pas ici

import { html } from './html.js'

const garnir = (l) => l.filter((a) => a !== false && a !== undefined).filter((a, i, t) => a || (i > 0 && t[i - 1] && i < t.length - 1))
export const volet = (l, nom = 'Plus') => html`<details class="et-menu"><summary class="et-lien et-lien--doux">${nom}</summary><div class="et-menu__volet">${garnir(l).map((a) => (a === null ? html`<hr>` : html`<button type="button" data-faire="${a[0]}" ${a[3] ? 'disabled' : ''}>${a[1]}${a[2] && html`<small>${a[2]}</small>`}</button>`))}</div></details>`
/** La première en bouton, les autres en liens ; la dernière, d'ordinaire « Supprimer », plus discrète. */
export const enBoutons = (l) => { const [premiere, ...reste] = garnir(l).filter((a) => a && !a[3]); return html`<div class="ex-fiche__actions"><button class="as-bouton as-bouton--petit" type="button" data-faire="${premiere[0]}">${premiere[1]}</button>${reste.map(([f, nom], i) => html`<button class="et-lien ${i === reste.length - 1 ? 'et-lien--doux' : ''}" type="button" data-faire="${f}">${nom}</button>`)}</div>` }

/** Un clic ailleurs, sur une action, ou Échap referme les menus. */
export function refermer(racine = document) {
  const ouverts = () => [...racine.querySelectorAll('details.et-menu[open]')]
  racine.addEventListener('click', (e) => { for (const m of ouverts()) if (!m.contains(e.target) || e.target.closest('.et-menu__volet button')) m.open = false })
  racine.addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const m of ouverts()) m.open = false })
}
