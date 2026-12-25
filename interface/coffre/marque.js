// La petite marque imprimée sur un exemplaire : un carré de cinq millimètres (Data Matrix ECC 200, norme ISO/IEC 16022) et ses
// dix chiffres. N'affiche rien : l'ouvrier la pose dans un PDF, la visionneuse la dessine, le gardien la reconnaît.
//
// Le carré seul ne dit rien : dix chiffres au hasard. À qui ils ont été donnés n'est écrit que dans le coffre. Comme le
// coffre connaît tous ceux qu'il a donnés, il lui suffit de dire auquel une marque abîmée ressemble : elle se retrouve
// après des photocopies où un lecteur de codes ordinaire ne voit plus rien (docs/exemplaires.md).

export const REFERENCE = /^\d{10}$/
/** « 48217 73509 » : deux fois cinq chiffres, comme ils sont imprimés. */
export const enClair = (ref) => `${ref.slice(0, 5)} ${ref.slice(5)}`

// ---------- le code : cinq octets, et sept pour les corriger ----------
export const COTE = 12
const D = COTE - 2, DONNEES = 5, CORRECTION = 7
const { exp: EXP, log: LOG } = (() => { const exp = new Uint8Array(512), log = new Uint8Array(256); for (let i = 0, x = 1; i < 255; i++) { exp[i] = exp[i + 255] = x; log[x] = i; x = (x << 1) ^ (x & 128 ? 0x12d : 0) } return { exp, log } })()
const fois = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0), inverse = (a) => EXP[255 - LOG[a]]

function corrections(donnees) {
  let g = [1]
  for (let i = 1; i <= CORRECTION; i++) { const s = [...g, 0]; g.forEach((x, j) => { s[j + 1] ^= fois(x, EXP[i]) }); g = s }
  const r = new Array(CORRECTION).fill(0)
  for (const d of donnees) { const t = d ^ r.shift(); r.push(0); for (let j = 0; j < CORRECTION; j++) r[j] ^= fois(g[j + 1], t) }
  return r
}

/** Où va chaque bit : 10 × l'octet (à partir de 1) + le bit (1 le plus fort) ; 1 : toujours noire ; 0 : toujours blanche. */
const PLACE = (() => {
  const a = new Int32Array(D * D)
  const poser = (l, c, v) => { if (l < 0) { l += D; c += 4 - ((D + 4) % 8) } if (c < 0) { c += D; l += 4 - ((D + 4) % 8) } a[l * D + c] = v }
  const octet = (l, c, k) => [[-2, -2], [-2, -1], [-1, -2], [-1, -1], [-1, 0], [0, -2], [0, -1], [0, 0]].forEach(([y, x], i) => poser(l + y, c + x, k * 10 + i + 1))
  const coin = (l, k) => l.forEach(([y, x], i) => { a[((y + D) % D) * D + ((x + D) % D)] = k * 10 + i + 1 })
  let k = 1, l = 4, c = 0
  do {
    if (l === D && c === 0) coin([[-1, 0], [-1, 1], [-1, 2], [0, -2], [0, -1], [1, -1], [2, -1], [3, -1]], k++)
    if (l === D - 2 && c === 0 && D % 4) coin([[-3, 0], [-2, 0], [-1, 0], [0, -4], [0, -3], [0, -2], [0, -1], [1, -1]], k++)
    if (l === D - 2 && c === 0 && D % 8 === 4) coin([[-3, 0], [-2, 0], [-1, 0], [0, -2], [0, -1], [1, -1], [2, -1], [3, -1]], k++)
    if (l === D + 4 && c === 2 && !(D % 8)) coin([[-1, 0], [-1, -1], [0, -3], [0, -2], [0, -1], [1, -3], [1, -2], [1, -1]], k++)
    do { if (l < D && c >= 0 && !a[l * D + c]) octet(l, c, k++); l -= 2; c += 2 } while (l >= 0 && c < D)
    l += 1; c += 3
    do { if (l >= 0 && c < D && !a[l * D + c]) octet(l, c, k++); l += 2; c -= 2 } while (l < D && c >= 0)
    l += 3; c += 1
  } while (l < D || c < D)
  if (!a[D * D - 1]) a[D * D - 1] = a[D * D - D - 2] = 1
  return a
})()

/** Le carré, ligne par ligne : vrai, noir. */
export function matrice(ref) {
  if (!REFERENCE.test(ref)) throw new Error('Une référence a dix chiffres.')
  const donnees = ref.match(/\d\d/g).map((x) => 130 + +x), mots = [...donnees, ...corrections(donnees)]
  return Array.from({ length: COTE }, (_, y) => Array.from({ length: COTE }, (_, x) => {
    if (x === 0 || y === COTE - 1) return true
    if (y === 0) return x % 2 === 0
    if (x === COTE - 1) return y % 2 === 1
    const v = PLACE[(y - 1) * D + x - 1]
    return v === 1 || (v > 1 && !!((mots[Math.floor(v / 10) - 1] >> (8 - (v % 10))) & 1))
  }))
}

// ---------- la relire ----------
/** Corrige jusqu'à trois octets faux sur douze. Rend les cinq premiers, ou null. */
export function decorriger(lus) {
  const n = lus.length, c = [...lus], valeur = (p, x) => p.reduce((r, a) => fois(r, x) ^ a, 0), restes = () => Array.from({ length: CORRECTION }, (_, i) => valeur(c, EXP[i + 1]))
  const S = restes()
  if (S.every((x) => !x)) return c.slice(0, DONNEES)
  // Berlekamp-Massey : le plus petit polynôme qui annonce les restes ; ses racines disent où sont les fautes.
  let L = 0, C = [1], B = [1], m = 1, b = 1
  for (let k = 0; k < CORRECTION; k++) {
    let d = S[k]
    for (let i = 1; i <= L; i++) d ^= fois(C[i] ?? 0, S[k - i])
    if (!d) { m++; continue }
    const avant = [...C], q = fois(d, inverse(b))
    while (C.length < B.length + m) C.push(0)
    B.forEach((x, i) => { C[i + m] ^= fois(q, x) })
    if (2 * L <= k) { L = k + 1 - L; B = avant; b = d; m = 1 } else m++
  }
  if (L > CORRECTION >> 1) return null
  const O = S.map((_, i) => { let t = 0; for (let j = 0; j <= Math.min(i, L); j++) t ^= fois(C[j] ?? 0, S[i - j]); return t })
  let vues = 0
  for (let i = 0; i < n; i++) {
    const x = inverse(EXP[n - 1 - i])
    if ([...C].reverse().reduce((r, a) => fois(r, x) ^ a, 0)) continue
    const haut = [...O].reverse().reduce((r, a) => fois(r, x) ^ a, 0)
    let bas = 0
    for (let j = 1; j < C.length; j += 2) { let t = C[j]; for (let q = 1; q < j; q++) t = fois(t, x); bas ^= t }
    if (!bas) return null
    c[i] ^= fois(haut, inverse(bas))
    vues++
  }
  return vues === L && restes().every((x) => !x) ? c.slice(0, DONNEES) : null
}
/** Les dix chiffres, si assez de cases se lisent. `cases` : les cent du dedans, de -1 (papier) à 1 (encre). */
export function dechiffrer(cases) {
  const mots = new Array(DONNEES + CORRECTION).fill(0)
  PLACE.forEach((v, i) => { if (v > 1 && cases[i] > 0) mots[Math.floor(v / 10) - 1] |= 1 << (8 - (v % 10)) })
  const d = decorriger(mots)
  return d?.every((x) => x >= 130 && x <= 229) ? d.map((x) => String(x - 130).padStart(2, '0')).join('') : null
}

/** Rend à chaque case ce que ses voisines y ont versé dans une image floue. Les bords sont connus d'avance. */
export function affiner(cases, a) {
  if (!a) return cases
  const v = new Float32Array(D * D)
  const la = (y, x) => (x < 0 || y >= D ? 1 : y < 0 ? (x % 2 ? 1 : -1) : x >= D ? (y % 2 ? -1 : 1) : cases[y * D + x])
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) v[y * D + x] = la(y, x) - a * (la(y - 1, x) + la(y + 1, x) + la(y, x - 1) + la(y, x + 1)) - a * a * (la(y - 1, x - 1) + la(y + 1, x - 1) + la(y - 1, x + 1) + la(y + 1, x + 1))
  return v
}
const NETTETES = [0, 0.1, 0.2]
/** Les cases d'une référence : 1 noire, -1 blanche. */
export const motif = (ref) => { const m = matrice(ref); return Float32Array.from({ length: D * D }, (_, i) => (m[Math.floor(i / D) + 1][(i % D) + 1] ? 1 : -1)) }

/**
 * Parmi des références connues, celle à qui ressemblent ces cases.
 * @param {Float32Array[]} lues  les marques vraisemblables d'une page  @param {Map<string, Float32Array>} motifs  par référence
 * @returns {{ ref: string, accord: number, avance: number } | null}  `accord` : 1, identique ; au hasard, moins de 0,45. `avance` : sur la suivante
 */
export function ressembler(lues, motifs) {
  let mieux = null
  for (const cases of lues) for (const a of NETTETES) {
    const v = affiner(cases, a)
    let norme = 0, un = -2, qui = null, deux = -2
    for (const x of v) norme += x * x
    norme = Math.sqrt(norme * v.length) || 1
    for (const [ref, m] of motifs) { let t = 0; for (let i = 0; i < v.length; i++) t += v[i] * m[i]; t /= norme; if (t > un) { deux = un; un = t; qui = ref } else if (t > deux) deux = t }
    if (qui && (!mieux || un > mieux.accord)) mieux = { ref: qui, accord: un, avance: un - Math.max(deux, 0) }
  }
  return mieux
}
/** Les références qu'on lit sans rien connaître d'avance : celles d'un autre coffre, par exemple. */
export const lire = (lues) => [...new Set(lues.flatMap((c) => NETTETES.map((a) => dechiffrer(affiner(c, a)))).filter(Boolean))]

// ---------- la dessiner ----------
const MM = 72 / 25.4
/** En points : le carré, l'écart, un chiffre (1,8 mm de haut). Le tout fait 13 mm sur 5. */
const CARRE = 5 * MM, ECART = 1.25 * MM, HAUT = 1.8 * MM, PAS = 1.42 * MM, TRAIT = 0.21 * MM
export const LARGEUR = CARRE + ECART + 4 * PAS + HAUT * 0.6 + TRAIT, HAUTEUR = CARRE
// Des chiffres dessinés pour survivre à une photocopie : ouverts, sans détail, le 7 barré, le 4 ouvert, le 3 à tête plate. Une case de 6 sur 10, le bas à zéro.
const CHIFFRES = [
  'M3 0C.6 0 0 2.2 0 5C0 7.8 .6 10 3 10C5.4 10 6 7.8 6 5C6 2.2 5.4 0 3 0',
  'M.9 7.7L3.5 10L3.5 0',
  'M.2 7.3C.4 9.1 1.5 10 3 10C4.7 10 5.7 8.9 5.7 7.3C5.7 5.9 4.9 4.9 3.6 3.6L0 0L6 0',
  'M.4 10L5.6 10L2.6 6C4.7 6 6 4.9 6 3C6 1.1 4.7 0 2.9 0C1.6 0 .6 .5 0 1.5',
  'M2.4 10L0 3L6 3M4.4 6.4L4.4 0',
  'M5.5 10L1 10L.6 5.7C1.3 6.2 2.1 6.4 3 6.4C4.8 6.4 6 5.1 6 3.2C6 1.2 4.7 0 2.9 0C1.6 0 .6 .5 0 1.4',
  'M4.6 10C2 8.4 0 6 0 3.2C0 1.2 1.2 0 3 0C4.8 0 6 1.2 6 3.1C6 5 4.8 6.1 3.1 6.1C1.8 6.1 .7 5.4 .2 4.3',
  'M0 10L6 10L2 0M1.5 5.2L5.6 5.2',
  'M3 5.4C1.3 5.4 .4 6.3 .4 7.7C.4 9.1 1.4 10 3 10C4.6 10 5.6 9.1 5.6 7.7C5.6 6.3 4.7 5.4 3 5.4C1.2 5.4 0 4.4 0 2.7C0 1 1.2 0 3 0C4.8 0 6 1 6 2.7C6 4.4 4.8 5.4 3 5.4',
  'M1.4 0C4 1.6 6 4 6 6.8C6 8.8 4.8 10 3 10C1.2 10 0 8.8 0 6.9C0 5 1.2 3.9 2.9 3.9C4.2 3.9 5.3 4.6 5.8 5.7',
].map((t) => [...t.matchAll(/([MLC])([^MLC]+)/g)].map(([, ordre, n]) => [ordre, n.match(/\d*\.?\d+/g).map(Number)]))
/**
 * De quoi la dessiner n'importe où, en points depuis son coin haut gauche, y vers le bas.
 * @returns {{ carres: number[][], traits: [string, number[]][], trait: number }}  des rectangles pleins ; des ordres M, L, C à tracer
 */
export function dessin(ref) {
  const m = matrice(ref), c = CARRE / COTE, carres = []
  m.forEach((ligne, y) => { for (let x = 0; x < COTE; x++) if (ligne[x]) { let n = 1; while (ligne[x + n]) n++; carres.push([x * c, y * c, n * c, c]); x += n } })
  const k = (HAUT - TRAIT) / 10
  const traits = [...ref].flatMap((n, i) => { const x0 = CARRE + ECART + (i % 5) * PAS + TRAIT / 2, bas = (i < 5 ? HAUT : HAUTEUR) - TRAIT / 2; return CHIFFRES[n].map(([o, v]) => [o, v.map((a, j) => (j % 2 ? bas - a * k : x0 + a * k))]) })
  return { carres, traits, trait: TRAIT }
}
/**
 * Les dix chiffres d'un carré dessiné, tel que ses rectangles [x, y, largeur, hauteur] sont dans un fichier, même agrandi, tourné
 * ou retourné ; null si ce n'est pas le nôtre. Là où rien ne l'a encore changé en image, il se lit sans rien dessiner.
 */
export function lireDessin(rectangles) {
  const r = rectangles.map(([x, y, l, h]) => [Math.min(x, x + l), Math.min(y, y + h), Math.abs(l), Math.abs(h)])
  const x0 = Math.min(...r.map(([x]) => x)), y0 = Math.min(...r.map(([, y]) => y)), c = (Math.max(...r.map(([x, , l]) => x + l)) - x0) / COTE, d = (Math.max(...r.map(([, y, , h]) => y + h)) - y0) / COTE
  if (!(c > 0) || !(Math.abs(c / d - 1) < 0.02)) return null
  const m = Array.from({ length: COTE }, () => new Array(COTE).fill(false)), entier = (v) => (Math.abs(v - Math.round(v)) < 0.15 ? Math.round(v) : NaN)
  for (const [x, y, l, h] of r) {
    const [a, b, n, k] = [entier((x - x0) / c), entier((y - y0) / d), entier(l / c), entier(h / d)]
    if (!(n > 0 && k > 0 && a + n <= COTE && b + k <= COTE)) return null
    for (let j = b; j < b + k; j++) m[j].fill(true, a, a + n)
  }
  const F = COTE - 1
  for (const la of [(y, x) => m[y][x], (y, x) => m[F - y][x], (y, x) => m[y][F - x], (y, x) => m[F - y][F - x], (y, x) => m[x][y], (y, x) => m[F - x][y], (y, x) => m[x][F - y], (y, x) => m[F - x][F - y]]) {
    // Ses quatre bords sont connus d'avance (matrice).
    if (!m.every((_, i) => la(i, 0) && la(F, i) && la(0, i) === (i % 2 === 0) && la(i, F) === (i % 2 === 1 || i === F))) continue
    const ref = dechiffrer(Float32Array.from({ length: D * D }, (_, i) => (la(Math.floor(i / D) + 1, (i % D) + 1) ? 1 : -1)))
    if (ref) return ref
  }
  return null
}
/** Sur une toile, à l'échelle `k` ; `fond` : un rectangle blanc dessous, où la page n'est pas vide. */
export function peindre(d, ref, x, y, k = 1, fond = false) {
  const { carres, traits, trait } = dessin(ref)
  d.save()
  d.setTransform(k, 0, 0, k, x * k, y * k)
  if (fond) { d.fillStyle = '#fff'; d.fillRect(-BLANC, -BLANC, LARGEUR + 2 * BLANC, HAUTEUR + 2 * BLANC) }
  d.fillStyle = d.strokeStyle = '#000'
  d.beginPath()
  for (const r of carres) d.rect(...r)
  d.fill()
  d.beginPath()
  for (const [o, v] of traits) d[{ M: 'moveTo', L: 'lineTo', C: 'bezierCurveTo' }[o]](...v)
  Object.assign(d, { lineWidth: trait, lineCap: 'round', lineJoin: 'round' })
  d.stroke()
  d.restore()
}
/** Ce qu'elle veut de blanc autour d'elle, en points. */
export const BLANC = 0.9 * MM

// ---------- la référence cachée : cinq points ----------
/**
 * Les dix chiffres et deux de contrôle, quatre fois trois, en cinq points : l'origine d'un repère, le bout de ses deux axes, puis
 * deux points dont la place entre eux dit les chiffres. Une page déplacée, tournée, retournée ou agrandie ne les change pas.
 * @returns {number[][]}  dans un carré de côté 1
 */
export function points(ref) {
  const [a, b, c, d] = `${ref}${controle(ref)}`.match(/\d{3}/g).map((n) => (100 + +n) / 1200)
  return [[0, 0], [1, 0], [0, 1], [a, b], [c, d]]
}
const controle = (ref) => String(+ref % 97).padStart(2, '0')
/** Les dix chiffres que disent cinq points, dix nombres de suite ; null si ce n'est pas nous qui les avons mis. */
export function lirePoints(v) {
  const [x0, y0, x1, y1, x2, y2] = v, [a, b, c, d] = [x1 - x0, y1 - y0, x2 - x0, y2 - y0], aire = a * d - b * c
  const n = [6, 8].flatMap((i) => { const x = v[i] - x0, y = v[i + 1] - y0; return [(x * d - y * c) / aire, (a * y - b * x) / aire] }).map((u) => u * 1200 - 100)
  if (!n.every((u) => Math.abs(u - Math.round(u)) < 0.35 && u > -0.5 && u < 999.5)) return null
  const t = n.map((u) => String(Math.round(u)).padStart(3, '0')).join(''), ref = t.slice(0, 10)
  return t.slice(10) === controle(ref) ? ref : null
}

// ---------- où la mettre ----------
/**
 * À partir d'où un point est de l'encre. Le papier d'un scan n'est jamais tout à fait blanc, ni uni : on prend sa clarté la plus
 * répandue, et ce dont elle varie d'elle-même. @returns {{ encre: number, sombre: boolean }}  `sombre` : la marque s'y verrait mal
 */
export function papier(g) {
  const n = new Float64Array(260)
  for (let i = 0; i < g.length; i += g.length > 3e5 ? 3 : 1) n[g[i] + 2]++
  let clair = 255, plus = -1
  for (let v = 128; v < 256; v++) { const t = n[v] + n[v + 1] + n[v + 2] + n[v + 3] + n[v + 4]; if (t >= plus) { plus = t; clair = v } }
  let s = 0, q = 0
  for (let v = Math.max(0, clair - 20); v <= Math.min(255, clair + 20); v++) { s += n[v + 2]; q += n[v + 2] * (v - clair) ** 2 }
  return { encre: clair - Math.max(11, 4 * Math.sqrt(q / (s || 1))), sombre: clair < 190 }
}
/** Compte, en une lecture, les points plus sombres que `clair`. Rend de quoi dire combien il y en a dans un rectangle de la page ; Infinity s'il en déborde. */
function compteur({ g, l, h }, k, clair) {
  const s = new Uint32Array((l + 1) * (h + 1))
  for (let y = 0; y < h; y++) { let t = 0; for (let x = 0; x < l; x++) { t += g[y * l + x] < clair ? 1 : 0; s[(y + 1) * (l + 1) + x + 1] = s[y * (l + 1) + x + 1] + t } }
  return (x0, y0, x1, y1) => {
    if (x0 < 0 || y0 < 0 || x1 > l / k || y1 > h / k) return Infinity
    const [a, b, c, d] = [Math.floor(x0 * k), Math.floor(y0 * k), Math.min(l, Math.ceil(x1 * k)), Math.min(h, Math.ceil(y1 * k))]
    return s[d * (l + 1) + c] - s[b * (l + 1) + c] - s[d * (l + 1) + a] + s[b * (l + 1) + a]
  }
}
/**
 * Où écrire la référence cachée, blanc sur blanc : là où ses cinq points tombent chacun sur du blanc, au bord de préférence, et
 * pas où la marque imprimée peut être. `cote` : le côté de son repère. Ghostscript n'écrit que six chiffres : au-delà de mille
 * points, il arrondit au centième, puis au dixième, et le repère s'agrandit d'autant.
 * @returns {{ x: number, y: number, cote: number } | null}
 */
export function placeBlanche(image, k, ref) {
  const compter = compteur(image, k, 252), L = image.l / k, H = image.h / k, cote = 8 * 10 ** Math.max(0, Math.ceil(Math.log10(Math.max(L, H) / 1000))), m = 1.5 * MM, droite = L - cote - m, bas = H - cote - m, cinq = points(ref)
  const marque = (x, y) => { const u = Math.min(x, L - x), v = Math.min(y, H - y); return u > 5.5 * MM && u < 24 * MM && v > 5.5 * MM && v < 15 * MM }
  const libre = (x, y) => cinq.every(([u, v]) => { const [a, b] = [x + u * cote, y + v * cote]; return !marque(a, b) && !compter(a - 1.4, b - 1.4, a + 1.4, b + 1.4) })
  for (const [x, y] of [[m, bas], [droite, bas], [droite, m], [m, m]]) if (libre(x, y)) return { x, y, cote }
  const pas = Math.max(4, cote / 6)
  for (let y = bas; y >= m; y -= pas) for (let x = m; x <= droite; x += pas) if (libre(x, y)) return { x, y, cote }
  return null
}
/**
 * Les endroits d'une page où elle peut aller, les meilleurs d'abord : un coin du bas, un coin du haut, puis le long des bords. S'il
 * n'y en a aucun de vide, celui où elle couvre le moins de choses, et `couvre` le dit.
 * @param {{ g: Uint8Array, l: number, h: number }} image  la page en gris, à `k` points d'image par point de page
 * @returns {{ x: number, y: number, coin: string, couvre: boolean, fond: boolean }[]}  `fond` : elle apporte son papier blanc
 */
export function placesLibres(image, k) {
  const L = image.l / k, H = image.h / k, { encre, sombre } = papier(image.g), compter = compteur(image, k, encre)
  /** Combien de points d'encre elle couvrirait. */
  const dessous = (x, y) => compter(x - BLANC, y - BLANC, x + LARGEUR + BLANC, y + HAUTEUR + BLANC)
  // Sur un scan, une poussière n'est pas de l'écriture : un point sur mille.
  const poussiere = Math.floor((LARGEUR + 2 * BLANC) * (HAUTEUR + 2 * BLANC) * k * k / 1000), r = []
  let moins = null
  const essayer = (x, y, coin = '') => { const n = dessous(x, y); if (n <= poussiere) r.push({ x, y, coin, couvre: false, fond: sombre }); else if (n < (moins?.n ?? Infinity)) moins = { n, x, y, coin: '', couvre: true, fond: true } }
  // Neuf millimètres du bord : ce qu'une imprimante de bureau atteint toujours. Six, s'il le faut.
  for (const marge of [9 * MM, 6 * MM]) {
    const [bas, droite] = [H - marge - HAUTEUR, L - marge - LARGEUR], m = Math.round(marge)
    for (const [x, y, coin] of [[marge, bas, 'bg'], [droite, bas, 'bd'], [droite, marge, 'hd'], [marge, marge, 'hg']]) essayer(x, y, `${coin}${m}`)
  }
  if (r.length) return r
  const pas = 4 * MM
  for (const marge of [9 * MM, 6 * MM]) {
    for (let x = marge; x <= L - marge - LARGEUR && r.length < 1; x += pas) essayer(x, H - marge - HAUTEUR)
    for (let y = H - marge - HAUTEUR; y >= marge && r.length < 1; y -= pas) { essayer(marge, y); essayer(L - marge - LARGEUR, y) }
  }
  for (let y = H - 6 * MM - HAUTEUR; y >= 6 * MM && r.length < 1; y -= pas) for (let x = 6 * MM; x <= L - 6 * MM - LARGEUR && r.length < 1; x += pas) essayer(x, y)
  return r.length ? r : moins ? [moins] : []
}
/** Au même endroit sur chaque page s'il y en a un de libre partout ; sinon, le meilleur de chacune ; sur une page minuscule, au milieu du bas, au plus près. */
export function placer(parPage) {
  const commun = parPage[0]?.libres.find(({ coin }) => coin && parPage.every((p) => p.libres.some((x) => x.coin === coin)))?.coin
  return parPage.map(({ libres, l, h }) => {
    const p = commun ? libres.find((x) => x.coin === commun) : libres[0]
    return p ? { x: p.x, y: p.y, fond: p.fond, couvre: p.couvre } : { x: Math.max(0, (l - LARGEUR) / 2), y: Math.max(0, h - 6 * MM - HAUTEUR), fond: true, couvre: true }
  })
}
