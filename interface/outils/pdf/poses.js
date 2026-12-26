// Ce qu'on pose sur une page : un texte, une signature, un filigrane. Le même dessin sert à l'écran et dans le PDF :
// Chromium imprime ces couches, et l'ouvrier les pose sur les pages. Tout est en points ; `--k` donne l'échelle. Dans le coffre,
// c'est sa fenêtre qui les dessine pour l'atelier : ce fichier et poses.css ne dépendent donc de rien d'autre que de donnees.js.

import { html, poser } from '../../commun/html.js'
import { ENCRES, POLICES, aFiligrane, posesDe, quart } from './donnees.js'

const dim = (v) => `calc(${Math.round(v * 1000) / 1000}px * var(--k))`

/** Un dessin de signature : un tracé au stylet, ou l'encre d'une photo. */
export const dessinSignature = (d, encre = 'noire') => (d.trait
  ? html`<svg viewBox="0 0 ${d.l} ${d.h}" aria-hidden="true"><path d="${d.trait}" fill="none" stroke="${ENCRES[encre]}" stroke-width="${d.e ?? 2.4}" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  : html`<img src="${d.src}" alt="" draggable="false">`)

const place = (p) => `left:${dim(p.x)};top:${dim(p.y)};${p.angle ? `rotate:${p.angle}deg;` : ''}`
export const styleTexte = (p) => `font:${p.gras ? 700 : 400} ${dim(p.taille)}/1.2 ${POLICES[p.police]};letter-spacing:${dim(p.ecart)};color:${ENCRES[p.encre]}`
export const stylePose = (p) => place(p) + (p.type === 'texte' ? styleTexte(p) : `width:${dim(p.largeur)};aspect-ratio:${p.dessin.l || 3} / ${p.dessin.h || 1}`)

const contenu = (p) => (p.type === 'texte' ? p.texte : dessinSignature(p.dessin, p.encre))

/** Un mot répété en biais sur toute la page, comme sur une copie de pièce d'identité. */
export function filigrane(texte, l, h) {
  const ligne = `${texte.trim()}   ·   `.repeat(Math.ceil((l + h) / Math.max(40, texte.trim().length * 6)) + 1)
  const pas = 46, cote = Math.hypot(l, h), n = Math.ceil(cote / pas) + 1
  return html`<div class="pd-filigrane" style="width:${dim(cote)};height:${dim(cote)};left:${dim((l - cote) / 2)};top:${dim((h - cote) / 2)};font-size:${dim(13)};line-height:${dim(pas)}">${Array.from({ length: n }, (_, i) => html`<p style="text-indent:${dim(-(i % 3) * 60)}">${ligne}</p>`)}</div>`
}

/** Tout ce qui est posé sur une page, prêt à dessiner. */
export const couche = (S, page, { l, h }) => html`${aFiligrane(S, page) && filigrane(S.filigrane.texte, l, h)}${posesDe(S, page).map((p) => html`<div class="pd-pose pd-pose--${p.type}" style="${stylePose(p)}">${contenu(p)}</div>`)}`

const largeurDe = (() => { let d; return (texte, taille) => { d ??= new OffscreenCanvas(1, 1).getContext('2d'); d.font = `100px ${POLICES.sans}`; return (d.measureText(texte).width * taille) / 100 } })()

/**
 * Une réponse de formulaire que le fichier ne sait pas dessiner (objets.js, reponsesADessiner), écrite dans sa case.
 * Trop longue pour elle, elle est écrite plus petit : rien n'est coupé.
 */
export function reponse({ rect: [x0, y0, x1, y1], texte, taille, encre, align, multi, cases, croix, angle }, [a, b, c, d, e, f]) {
  const coins = [[x0, y0], [x1, y1]].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f])
  const [gauche, haut] = [Math.min(coins[0][0], coins[1][0]), Math.min(coins[0][1], coins[1][1])], [l, h] = [Math.abs(coins[1][0] - coins[0][0]), Math.abs(coins[1][1] - coins[0][1])]
  const [large, haute] = quart(angle) % 180 ? [h, l] : [l, h], place = Math.max(1, large - 4)
  let t = croix ? Math.min(large, haute) : taille || Math.min(12, haute / 1.3)
  const lignes = texte.replace(/\r\n?/g, '\n').split('\n')
  if (multi) while (t > 4 && lignes.reduce((n, x) => n + Math.max(1, Math.ceil((largeurDe(x, t) * 1.04) / place)), 0) * t * 1.2 > haute - 2) t -= 0.5
  else if (cases) t = Math.min(t, (large / cases) * 1.5)
  else if (!croix) t = Math.min(t, (t * place) / Math.max(1, largeurDe(lignes.join(' '), t)))
  const style = `left:${dim(gauche + (l - large) / 2)};top:${dim(haut + (h - haute) / 2)};width:${dim(large)};height:${dim(haute)};rotate:${quart(angle)}deg;font-size:${dim(t)};color:rgb(${encre.join(' ')});text-align:${['left', 'center', 'right'][align] ?? 'left'}`
  const dedans = cases ? [...lignes.join('')].map((x, i) => html`<b style="left:${dim((large / cases) * i)};width:${dim(large / cases)}">${x}</b>`) : multi ? texte : lignes.join(' ')
  return html`<div class="pd-reponse ${multi ? 'pd-reponse--lignes' : ''}" dir="auto" style="${style}"><span>${dedans}</span></div>`
}

/**
 * Les couches des pages qui en ont une, une par feuille à imprimer. `zone` les reçoit ; le navigateur les imprime ensuite.
 * @param {{ pages: object[], poses: object[], filigrane: object }} S
 * @param {{ l: number, h: number, vue: number[] }[]} mesures  une par page de l'assemblage
 * @param {object[]} reponses  les réponses à dessiner, chacune avec le rang de sa `page`
 * @returns {Promise<object[]>}  où va chaque couche ; vide s'il n'y a rien à poser
 */
export async function dessinerCouches(zone, S, mesures, reponses = []) {
  const garnies = S.pages.map((p, i) => ({ p, i, r: reponses.filter((x) => x.page === i) })).filter(({ p, r }) => r.length || aFiligrane(S, p) || posesDe(S, p).some((x) => x.type !== 'texte' || x.texte.trim()))
  if (!garnies.length) return []
  const L = Math.ceil(Math.max(...garnies.map(({ i }) => mesures[i].l))), H = Math.ceil(Math.max(...garnies.map(({ i }) => mesures[i].h)))
  // Une page d'écran fait 96 points par pouce, une page de papier 72.
  poser(zone, html`<style>@page { size: ${L}pt ${H}pt; margin: 0 }</style>${garnies.map(({ p, i, r }) => html`<div class="pd-couche" style="--k:1.3333333;width:${mesures[i].l}pt;height:${mesures[i].h}pt">${r.map((x) => reponse(x, mesures[i].vue))}${couche(S, p, mesures[i])}</div>`)}`)
  await document.fonts.ready
  await Promise.all([...zone.querySelectorAll('img')].map((x) => x.decode().catch(() => {})))
  return garnies.map(({ i }, rang) => ({ page: i, couche: rang, ...mesures[i] }))
}
