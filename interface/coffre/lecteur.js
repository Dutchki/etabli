// Retrouver la petite marque (marque.js) dans une page numérisée, photocopiée ou photographiée. N'affiche rien : une image en
// gris entre, les endroits qui lui ressemblent sortent, avec la noirceur de chaque case. Dire à qui elle est se fait ailleurs.
//
//   1. l'encre se sépare du papier, selon la lumière de l'endroit ;
//   2. chaque tache à peu près carrée est une piste, une fois réunis les morceaux que le blanc de la marque sépare ;
//   3. on y cale la marque : ses bords sont connus d'avance (deux pleins, deux une case sur deux, du blanc autour) ;
//   4. on lit les cent cases du dedans.

import { COTE } from './marque.js'

const N = COTE, D = COTE - 2

/** 1 : de l'encre, plus sombre que ce qui l'entoure à `r` points. Une image intégrale : le temps ne dépend pas de `r`. */
function separer(g, l, h, r) {
  const s = new Float64Array((l + 1) * (h + 1)), b = new Uint8Array(l * h)
  for (let y = 0; y < h; y++) { let t = 0; for (let x = 0; x < l; x++) { t += g[y * l + x]; s[(y + 1) * (l + 1) + x + 1] = s[y * (l + 1) + x + 1] + t } }
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1)
    for (let x = 0; x < l; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(l, x + r + 1), somme = s[y1 * (l + 1) + x1] - s[y0 * (l + 1) + x1] - s[y1 * (l + 1) + x0] + s[y0 * (l + 1) + x0]
      b[y * l + x] = g[y * l + x] * (y1 - y0) * (x1 - x0) < somme * 0.88 ? 1 : 0
    }
  }
  return b
}

/** Élargit l'encre de `r` points de chaque côté : des morceaux voisins se touchent. */
function epaissir(b, l, h, r) {
  const passe = (de, n, pas, lignes, saut) => { const vers = new Uint8Array(l * h); for (let i = 0; i < lignes; i++) { let loin = -1; const o = i * saut; for (let j = 0; j < n + r; j++) { if (j < n && de[o + j * pas]) loin = j + r; if (j >= r && loin >= j - r) vers[o + (j - r) * pas] = 1 } } return vers }
  return passe(passe(b, l, 1, h, l), h, l, l, 1)
}

/** Les taches d'un seul tenant : { n, x0, x1, y0, y1 }. Efface l'image à mesure. */
function* taches(b, l, h) {
  const pile = new Int32Array(l * h)
  for (let i = 0; i < b.length; i++) {
    if (!b[i]) continue
    let n = 0, x0 = l, x1 = 0, y0 = h, y1 = 0, p = 0
    pile[p++] = i
    b[i] = 0
    while (p) {
      const j = pile[--p], x = j % l, y = (j - x) / l
      n++
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(l - 1, x + 1); u++) { const q = v * l + u; if (b[q]) { b[q] = 0; pile[p++] = q } }
    }
    yield { n, x0, x1, y0, y1 }
  }
}

/** Un morceau de l'image, agrandi `k` fois en douceur (Catmull-Rom) : une marque de vingt points de côté se cale mieux. */
function agrandir(g, l, h, x0, y0, L, H, k) {
  const t = new Float32Array(L * k * H), r = new Float32Array(L * k * H * k), borne = (v, max) => (v < 0 ? 0 : v > max ? max : v)
  const poids = Array.from({ length: k }, (_, i) => { const u = (i + 0.5) / k - 0.5, d = Math.floor(u), f = u - d; return [d, ((-0.5 * f + 1) * f - 0.5) * f, (1.5 * f - 2.5) * f * f + 1, ((-1.5 * f + 2) * f + 0.5) * f, (0.5 * f - 0.5) * f * f] })
  for (let y = 0; y < H; y++) {
    const la = borne(y0 + y, h - 1) * l
    for (let x = 0; x < L; x++) for (let i = 0; i < k; i++) { const [d, a, b, c, e] = poids[i], u = x0 + x + d; t[(y * L + x) * k + i] = a * g[la + borne(u - 1, l - 1)] + b * g[la + borne(u, l - 1)] + c * g[la + borne(u + 1, l - 1)] + e * g[la + borne(u + 2, l - 1)] }
  }
  for (let y = 0; y < H; y++) for (let i = 0; i < k; i++) {
    const [d, a, b, c, e] = poids[i], [p, q, s, v] = [-1, 0, 1, 2].map((z) => borne(y + d + z, H - 1) * L * k), vers = (y * k + i) * L * k
    for (let x = 0; x < L * k; x++) r[vers + x] = a * t[p + x] + b * t[q + x] + c * t[s + x] + e * t[v + x]
  }
  return { g: r, l: L * k, h: H * k }
}

function point({ g, l, h }, x, y) {
  const u = Math.max(0, Math.min(l - 1.001, x)), v = Math.max(0, Math.min(h - 1.001, y)), i = u | 0, j = v | 0, a = u - i, b = v - j, p = j * l + i
  return (g[p] * (1 - a) + g[p + 1] * a) * (1 - b) + (g[p + l] * (1 - a) + g[p + l + 1] * a) * b
}
/** Du carré de côté 1 à quatre coins quelconques (haut gauche, haut droit, bas droit, bas gauche) : les huit nombres qui y mènent. */
function versCoins([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, d = dx1 * dy2 - dx2 * dy1
  const g = d ? (sx * dy2 - dx2 * sy) / d : 0, k = d ? (dx1 * sy - sx * dy1) / d : 0
  return [x1 - x0 + g * x1, x3 - x0 + k * x3, x0, y1 - y0 + g * y1, y3 - y0 + k * y3, y0, g, k]
}
const passage = (coins) => { const [a, b, x0, c, e, y0, g, k] = versCoins(coins); return (u, v) => { const w = g * u + k * v + 1; return [(a * u + b * v + x0) / w, (c * u + e * v + y0) / w] } }

// Ce qu'on sait d'avance, [ligne, colonne, encre] : deux bords pleins, deux bords une case sur deux ; et le blanc autour.
const BORDS = [], AUTOUR = []
for (let i = 0; i < N; i++) {
  BORDS.push([i, 0, true])
  if (i) BORDS.push([N - 1, i, true], [0, i, i % 2 === 0])
  if (i && i < N - 1) BORDS.push([i, N - 1, i % 2 === 1])
}
for (let i = -1; i <= N; i++) AUTOUR.push([-1, i], [N, i], [i, -1], [i, N])
/** Le milieu de chacune de ces cases, à la suite : l'encre, le papier du bord, puis le blanc autour. */
const MILIEUX = Float64Array.from([...BORDS.filter(([, , encre]) => encre), ...BORDS.filter(([, , encre]) => !encre), ...AUTOUR].flatMap(([y, x]) => [(x + 0.5) / N, (y + 0.5) / N]))
const ENCRE = BORDS.filter(([, , encre]) => encre).length, PAPIER = BORDS.length - ENCRE

/**
 * À quel point ces quatre coins sont les siens : l'écart entre l'encre et le papier là où l'on sait, au regard de ce qui y varie.
 * Une page chargée le demande un demi-million de fois : tout est écrit ici, sans rien créer en chemin.
 */
function juger({ g, l, h }, coins) {
  const [a, b, x0, c, e, y0, p, q] = versCoins(coins), droite = l - 1.001, bas = h - 1.001
  let s1 = 0, q1 = 0, s0 = 0, q0 = 0
  for (let n = 0, m = 0; m < MILIEUX.length; n++) {
    const u = MILIEUX[m++], v = MILIEUX[m++], w = p * u + q * v + 1, x = Math.max(0, Math.min(droite, (a * u + b * v + x0) / w)), y = Math.max(0, Math.min(bas, (c * u + e * v + y0) / w))
    const i = x | 0, j = y | 0, dx = x - i, dy = y - j, o = j * l + i, t = (g[o] * (1 - dx) + g[o + 1] * dx) * (1 - dy) + (g[o + l] * (1 - dx) + g[o + l + 1] * dx) * dy
    if (n < ENCRE) { s1 += t; q1 += t * t } else if (n < BORDS.length) { s0 += t; q0 += t * t } else { s0 += t * 0.5; q0 += t * t * 0.5 }
  }
  const n0 = PAPIER + AUTOUR.length / 2, m1 = s1 / ENCRE, m0 = s0 / n0
  return (m0 - m1) / (Math.sqrt(Math.max(0, q1 / ENCRE - m1 * m1) + Math.max(0, q0 / n0 - m0 * m0)) + 6)
}

/** D'où partir pour la caler sur une tache : quatre sens, toute inclinaison, un peu plus grand ou plus petit. Les meilleurs d'abord. */
function departs(image, { x0, x1, y0, y1 }) {
  const cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2, L = (x1 + 1 - x0) / 2, H = (y1 + 1 - y0) / 2, r = []
  for (let a = -0.75; a < 0.76; a += 0.09375) for (const e of [1, 0.93, 1.07]) {
    const c = Math.cos(a), s = Math.sin(a), k = e / (c + Math.abs(s)) // la boîte d'un carré penché est plus grande que lui
    const boite = [[-L, -H], [L, -H], [L, H], [-L, H]].map(([x, y]) => [cx + (x * c - y * s) * k, cy + (x * s + y * c) * k])
    for (let sens = 0; sens < 4; sens++) { const coins = boite.map((_, i) => boite[(i + sens) % 4]); r.push({ coins, note: juger(image, coins) }) }
  }
  return r.sort((a, b) => b.note - a.note)
}
/** Ajuste les coins : tous ensemble, un côté, un seul ; par pas de plus en plus fins. */
function caler(image, coins, pas) {
  let mieux = coins, note = juger(image, coins)
  const essayer = (quels, axe, de) => { const c = mieux.map((p, i) => (quels.includes(i) ? (axe ? [p[0], p[1] + de] : [p[0] + de, p[1]]) : p)), n = juger(image, c); if (n <= note) return false; mieux = c; note = n; return true }
  for (let d = pas; d > pas / 12; d /= 2) for (let tour = 0; tour < 4; tour++) {
    let change = false
    for (const quels of [[0, 1, 2, 3], [0, 1], [1, 2], [2, 3], [3, 0], [0], [1], [2], [3]]) for (const axe of [0, 1]) for (const de of [-d, d]) change = essayer(quels, axe, de) || change
    if (!change) break
  }
  return { coins: mieux, note }
}

/** La noirceur des cent cases, de -1 (papier) à 1 (encre), au regard des bords. */
function lireCases(image, coins) {
  const p = passage(coins), noirceur = (y, x) => { let t = 0; for (const a of [0.3, 0.5, 0.7]) for (const b of [0.3, 0.5, 0.7]) t += point(image, ...p((x + a) / N, (y + b) / N)); return t / 9 }
  let n1 = 0, s1 = 0, n0 = 0, s0 = 0
  for (const [y, x, encre] of BORDS) { const t = noirceur(y, x); if (encre) { n1++; s1 += t } else { n0++; s0 += t } }
  const milieu = (s1 / n1 + s0 / n0) / 2, demi = Math.max(4, (s0 / n0 - s1 / n1) / 2)
  return Float32Array.from({ length: D * D }, (_, i) => Math.max(-1.6, Math.min(1.6, (milieu - noirceur(Math.floor(i / D) + 1, (i % D) + 1)) / demi)))
}

const PISTES = 16, CALAGES = 4
/**
 * Une page chargée a des milliers de lettres à peu près carrées : les regarder toutes demanderait vingt secondes, et une image faite
 * pour cela n'en finirait pas. Sur une page entière, la marque est près d'un bord, et de sa taille : ces taches-là passent d'abord,
 * et toutes. Les autres (un gros plan, une marque posée ailleurs) ont ce temps-ci, en millisecondes, les plus plausibles d'abord.
 */
const ASSEZ = 3000, TROP = 20000
/**
 * @param {{ g: Uint8Array | Uint8ClampedArray, l: number, h: number }} image  un octet par point, 0 noir, 255 blanc
 * @param {{ assez?: number, incomplet?: () => void }} options  `incomplet` : appelé si le temps a manqué pour tout regarder
 * @returns {{ note: number, coins: number[][], cases: Float32Array }[]}  les plus vraisemblables d'abord ; plusieurs calages d'un même endroit
 */
export function trouver(image, { assez = ASSEZ, incomplet = () => {} } = {}) {
  const { g, l, h } = image, vues = new Map(), pistes = [], petit = Math.min(l, h), une = (Math.max(l, h) * 5) / 297 / N // une case, si l'image est une page entière
  let encre = null
  for (const [rayon, plus] of [[Math.max(6, Math.round(petit / 60)), 0], [Math.max(12, Math.round(petit / 25)), 0], [0, une * 0.6], [0, une * 1.6]]) {
    if (rayon) encre = separer(g, l, h, rayon) // sinon, la même que juste avant
    const r = Math.round(plus)
    for (const b of taches(r ? epaissir(encre, l, h, r) : encre.slice(), l, h)) {
      const t = { x0: b.x0 + r, x1: b.x1 - r, y0: b.y0 + r, y1: b.y1 - r }, L = t.x1 - t.x0 + 1, H = t.y1 - t.y0 + 1, cote = Math.max(L, H), plein = b.n / ((L + 2 * r) * (H + 2 * r))
      if (Math.min(L, H) < 12 || cote > 600 || Math.min(L, H) < cote * 0.7 || plein < 0.2 || (plein > 0.95 && !r)) continue
      // La même tache, vue d'un passage à l'autre, ne compte qu'une fois : ses voisines sont dans la même case d'une grille, ou à côté.
      const u = Math.round(t.x0 / 16), v = Math.round(t.y0 / 16)
      if ([-1, 0, 1].some((a) => [-1, 0, 1].some((c) => vues.get((v + a) * 65536 + u + c)?.some((w) => Math.abs(w.x0 - t.x0) + Math.abs(w.x1 - t.x1) + Math.abs(w.y0 - t.y0) + Math.abs(w.y1 - t.y1) < Math.max(2, cote * 0.06))))) continue
      const cle = v * 65536 + u
      if (!vues.has(cle)) vues.set(cle, [])
      vues.get(cle).push(t)
      const bord = Math.min(t.x0, l - 1 - t.x1, t.y0, h - 1 - t.y1) / petit, taille = Math.abs(Math.log2(cote / (une * N)))
      pistes.push({ t, cote, note: 0, sure: bord < 0.16 && taille < 0.85, rang: bord + 0.15 * taille })
    }
  }
  pistes.sort((a, b) => a.rang - b.rang)
  for (const [l, temps] of [[pistes.filter((p) => p.sure), TROP], [pistes.filter((p) => !p.sure), assez]]) {
    const debut = performance.now()
    for (const p of l) { if (performance.now() - debut > temps) { incomplet(); break } p.note = departs(image, p.t)[0].note }
  }
  const bonnes = pistes.filter((p) => p.note > 0.3)
  const r = []
  for (const { t, cote } of bonnes.sort((a, b) => b.note - a.note).slice(0, PISTES)) {
    const marge = Math.ceil(cote * 0.3), x0 = t.x0 - marge, y0 = t.y0 - marge, k = cote < 40 ? 4 : cote < 90 ? 2 : 1, vus = []
    const pres = agrandir(g, l, h, x0, y0, t.x1 - t.x0 + 1 + 2 * marge, t.y1 - t.y0 + 1 + 2 * marge, k), la = { x0: (t.x0 - x0) * k, x1: (t.x1 + 1 - x0) * k - 1, y0: (t.y0 - y0) * k, y1: (t.y1 + 1 - y0) * k - 1 }
    for (const { coins } of departs(pres, la).slice(0, 6)) {
      const c = caler(pres, coins, (cote * k) / N)
      if (!vus.some((v) => v.coins.every((p, i) => Math.hypot(p[0] - c.coins[i][0], p[1] - c.coins[i][1]) < (cote * k) / N / 2))) vus.push(c)
    }
    for (const c of vus.sort((a, b) => b.note - a.note).slice(0, CALAGES)) r.push({ note: c.note, coins: c.coins.map(([x, y]) => [x / k + x0, y / k + y0]), cases: lireCases(pres, c.coins) })
  }
  return r.sort((a, b) => b.note - a.note)
}
