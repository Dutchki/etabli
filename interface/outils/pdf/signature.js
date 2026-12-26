// La signature : dessinée ici, ou reprise d'une photo de signature sur papier. Elle peut rester dans la fiche.

import { tenter } from '../../commun/dialogue.js'
import { $, boutons, html, poser } from '../../commun/html.js'
import { dessinSignature } from './poses.js'

/**
 * @param {{ ou?: 'atelier' | 'fiche' | 'coffre' }} options  `fiche` : on y est déjà, la question de l'y garder ne se pose pas ;
 *   `coffre` : l'atelier du coffre n'écrit rien dans Établi, la signature ne sert que cette fois
 * @returns {Promise<{ signature: object | null, garder: boolean } | null>}  null : on a renoncé
 */
export function demanderSignature(actuelle, { ou = 'atelier' } = {}) {
  const fiche = ou === 'fiche', garder = ou === 'atelier'
  return new Promise((repondre) => {
    let traits = [], enCours = null, faite = actuelle ?? null, reponse = null
    const d = document.createElement('dialog')
    d.className = 'as-fenetre et-fenetre-large'
    d.setAttribute('aria-labelledby', 'pd-signer-titre')
    poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">signature</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
      <div class="as-fenetre__corps"><h2 id="pd-signer-titre" class="as-titre as-titre--section-ecran">Votre signature</h2><p id="pd-signer-aide"></p>
        <div class="pd-signer" data-theme="jour" id="pd-signer"></div>
        <div class="et-actions"><button class="et-lien" type="button" data-faire="effacer">Recommencer</button><button class="et-lien" type="button" data-faire="photo">Prendre sur une photo</button></div>
        <label class="as-case" style="font-size:14.5px" ${!garder && 'hidden'}><input type="checkbox" id="pd-garder" ${garder && 'checked'}>La garder dans votre fiche, pour les prochaines fois</label>
        <div class="et-question__choix"><button class="as-bouton" type="button" data-faire="prendre" id="pd-prendre-signature">${fiche ? 'Garder cette signature' : 'Utiliser cette signature'}</button>${actuelle && ou !== 'coffre' && html`<button class="et-lien et-lien--doux" type="button" data-faire="oublier">L’enlever de ma fiche</button>`}</div></div>`)
    document.body.append(d)
    const zone = $('#pd-signer', d)
    let toile = null, dessin = null

    function rendre() {
      zone.classList.toggle('pd-signer--faite', !!faite)
      $('#pd-signer-aide', d).textContent = faite ? 'Vérifiez-la. Pour la refaire : « Recommencer ».' : 'Signez dans le cadre : à la souris, au pavé tactile, au stylet ou au doigt. Ou signez une feuille blanche, et prenez-la en photo.'
      if (faite) { poser(zone, html`<div class="pd-signer__apercu">${dessinSignature(faite)}</div>`); for (const x of zone.querySelectorAll('svg')) Object.assign(x.style, { width: `${Math.min(420, faite.l * 1.6)}px` }) }
      else {
        poser(zone, html`<canvas aria-label="Cadre où signer"></canvas>`)
        toile = $('canvas', zone)
        const k = window.devicePixelRatio || 1, r = toile.getBoundingClientRect()
        toile.width = Math.round(r.width * k)
        toile.height = Math.round(r.height * k)
        dessin = toile.getContext('2d')
        dessin.setTransform(k, 0, 0, k, 0, 0)
        Object.assign(dessin, { lineWidth: 2.4, lineCap: 'round', lineJoin: 'round', strokeStyle: '#101010' })
        toile.addEventListener('pointerdown', (e) => { e.preventDefault(); toile.setPointerCapture(e.pointerId); traits.push(enCours = [point(e)]); actualiser() })
        toile.addEventListener('pointermove', (e) => {
          if (!enCours) return
          for (const x of e.getCoalescedEvents?.() ?? [e]) enCours.push(point(x))
          redessiner()
        })
        for (const fin of ['pointerup', 'pointercancel']) toile.addEventListener(fin, () => { enCours = null; redessiner(); actualiser() })
      }
      actualiser()
    }
    const point = (e) => { const r = toile.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
    const redessiner = () => { dessin.clearRect(0, 0, toile.width, toile.height); for (const t of traits) dessin.stroke(new Path2D(chemin(t))) }
    const actualiser = () => { $('#pd-prendre-signature', d).disabled = !faite && !traits.some((t) => t.length > 1) }

    boutons(d, {
      fermer: () => d.close(),
      effacer: () => { faite = null; traits = []; rendre() },
      photo: tenter(async () => { const f = await choisirImage(); if (f) { faite = await encreDePhoto(f); rendre() } }),
      oublier: () => { reponse = { signature: null, garder: true }; d.close() },
      prendre: () => { reponse = { signature: faite ?? assembler(traits), garder: $('#pd-garder', d).checked }; d.close() },
    })
    d.addEventListener('click', (e) => { if (e.target === d) d.close() })
    d.addEventListener('close', () => { d.remove(); repondre(reponse) })
    d.showModal()
    rendre()
  })
}

const r1 = (v) => Math.round(v * 10) / 10
/** Une suite de points, en courbe souple : chaque point tire le trait, et les milieux s'enchaînent. */
export function chemin(points, dx = 0, dy = 0) {
  // Des points trop serrés font trembler le trait.
  const p = points.filter((q, i) => !i || i === points.length - 1 || Math.hypot(q[0] - points[i - 1][0], q[1] - points[i - 1][1]) > 0.8).map(([x, y]) => [r1(x + dx), r1(y + dy)])
  if (p.length === 1) return `M${p[0][0]} ${p[0][1]}L${r1(p[0][0] + 0.1)} ${p[0][1]}`
  let d = `M${p[0][0]} ${p[0][1]}`
  for (let i = 1; i < p.length - 1; i++) d += `Q${p[i][0]} ${p[i][1]} ${r1((p[i][0] + p[i + 1][0]) / 2)} ${r1((p[i][1] + p[i + 1][1]) / 2)}`
  return `${d}L${p.at(-1)[0]} ${p.at(-1)[1]}`
}

/** Les traits, recadrés au plus près. */
export function assembler(traits, e = 2.4) {
  const tous = traits.flat(), m = e + 1
  const [x0, y0] = [Math.min(...tous.map((p) => p[0])), Math.min(...tous.map((p) => p[1]))], [x1, y1] = [Math.max(...tous.map((p) => p[0])), Math.max(...tous.map((p) => p[1]))]
  return { trait: traits.map((t) => chemin(t, m - x0, m - y0)).join(''), l: r1(Math.max(8, x1 - x0) + 2 * m), h: r1(Math.max(8, y1 - y0) + 2 * m), e }
}

function choisirImage() {
  return new Promise((repondre) => {
    const c = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/jpeg,image/png,image/webp' })
    c.addEventListener('cancel', () => repondre(null))
    c.addEventListener('change', () => repondre(c.files[0] ?? null))
    c.click()
  })
}

/** Garde l'encre et enlève le papier, même s'il est gris ou éclairé de travers. */
export async function encreDePhoto(fichier) {
  let image
  try { image = await createImageBitmap(fichier, { imageOrientation: 'from-image' }) } catch { throw new Error('Cette image ne s’ouvre pas : choisissez un JPG ou un PNG.') }
  const k = Math.min(1, 1400 / Math.max(image.width, image.height)), l = Math.round(image.width * k), h = Math.round(image.height * k)
  const toile = new OffscreenCanvas(l, h), c = toile.getContext('2d', { willReadFrequently: true })
  c.fillStyle = '#fff'
  c.fillRect(0, 0, l, h)
  c.drawImage(image, 0, 0, l, h)
  const p = c.getImageData(0, 0, l, h), gris = new Float32Array(l * h)
  for (let i = 0; i < gris.length; i++) gris[i] = 0.3 * p.data[i * 4] + 0.59 * p.data[i * 4 + 1] + 0.11 * p.data[i * 4 + 2]
  // Le papier autour de chaque point : le plus clair d'un petit carré, adouci. Une ombre y est, l'encre non.
  const papier = fond(gris, l, h), force = new Float32Array(l * h)
  for (let i = 0; i < gris.length; i++) force[i] = Math.min(1, Math.max(0, ((papier[i] - gris[i]) / papier[i] - 0.14) / 0.26))
  const cadre = encadrer(force, l, h)
  if (!cadre) throw new Error('Aucune signature trouvée sur cette photo : prenez-la de plus près, à l’encre foncée, sur une feuille blanche.')
  const [x0, y0, x1, y1] = cadre, L = x1 - x0, H = y1 - y0, sortie = new ImageData(L, H)
  for (let y = 0; y < H; y++) for (let x = 0; x < L; x++) {
    const de = (y + y0) * l + x + x0, vers = (y * L + x) * 4
    // L'encre garde sa couleur, un peu assombrie : du bleu reste bleu.
    for (let j = 0; j < 3; j++) sortie.data[vers + j] = p.data[de * 4 + j] * 0.75
    sortie.data[vers + 3] = Math.round(255 * force[de])
  }
  const petite = new OffscreenCanvas(L, H)
  petite.getContext('2d').putImageData(sortie, 0, 0)
  const octets = new Uint8Array(await (await petite.convertToBlob({ type: 'image/png' })).arrayBuffer())
  return { src: `data:image/png;base64,${octets.toBase64()}`, l: L, h: H }
}
function fond(gris, l, h) {
  const pas = Math.max(6, Math.round(Math.max(l, h) / 48)), cl = Math.ceil(l / pas), ch = Math.ceil(h / pas), grille = new Float32Array(cl * ch)
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) { const k = Math.floor(y / pas) * cl + Math.floor(x / pas); if (gris[y * l + x] > grille[k]) grille[k] = gris[y * l + x] }
  const r = new Float32Array(l * h)
  const lire = (x, y) => grille[Math.min(ch - 1, Math.max(0, y)) * cl + Math.min(cl - 1, Math.max(0, x))]
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
    const fx = x / pas - 0.5, fy = y / pas - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), a = fx - ix, b = fy - iy
    r[y * l + x] = Math.max(40, (lire(ix, iy) * (1 - a) + lire(ix + 1, iy) * a) * (1 - b) + (lire(ix, iy + 1) * (1 - a) + lire(ix + 1, iy + 1) * a) * b)
  }
  return r
}
/** Le cadre de l'encre, sans les poussières : une ligne compte si elle a assez d'encre. */
function encadrer(force, l, h) {
  const lignes = new Float32Array(h), colonnes = new Float32Array(l)
  let total = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) { const f = force[y * l + x] > 0.5 ? 1 : 0; lignes[y] += f; colonnes[x] += f; total += f }
  if (total < 60 || total > l * h * 0.4) return null
  const bornes = (t, seuil) => { let a = 0, b = t.length - 1; while (a < b && t[a] < seuil) a++; while (b > a && t[b] < seuil) b--; return [a, b] }
  const [y0, y1] = bornes(lignes, 2), [x0, x1] = bornes(colonnes, 2), m = Math.round(Math.max(l, h) / 150)
  if (x1 - x0 < 12 || y1 - y0 < 6) return null
  return [Math.max(0, x0 - m), Math.max(0, y0 - m), Math.min(l, x1 + m), Math.min(h, y1 + m)]
}
