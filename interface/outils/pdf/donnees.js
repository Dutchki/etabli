// Un assemblage : des fichiers apportés, leurs pages dans l'ordre voulu, et ce qu'on pose dessus.
// N'affiche rien : l'écran, les essais et le processus principal s'en servent.
//
//   sources    [{ id, cle, nom, pages, taille, texte, de, … }]   les fichiers ; `cle` est leur empreinte dans PDF/.sources
//   pages      [{ id, s, n, tour }]                              la page n de la source s, tournée de `tour` degrés
//   champs     { [source]: { [champ]: { value … } } }            les réponses aux formulaires
//   poses      [{ id, page, type, x, y, … }]                     textes et signatures, en points depuis le haut à gauche de la page
//   filigrane  { texte, fondre, pages }                          pages : null pour toutes, sinon leurs identifiants
//   figer      les réponses deviennent du texte                  limite : la taille maximale du PDF en Mo, 0 pour aucune

export const LIMITES = [[0, 'Qualité d’origine'], [10, 'Moins de 10 Mo'], [5, 'Moins de 5 Mo'], [2, 'Moins de 2 Mo'], [1, 'Moins de 1 Mo'], [0.5, 'Moins de 500 Ko']]
export const ENCRES = { noire: '#101010', bleue: '#1B3A93' }
export const POLICES = { sans: "Arial, 'Liberation Sans', sans-serif", serif: "'Times New Roman', 'Liberation Serif', serif", chasse: "'Courier New', 'Liberation Mono', monospace" }

export const idNeuf = () => globalThis.crypto.randomUUID().slice(0, 8)
const nombre = (v, defaut, min = -Infinity, max = Infinity) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(max, Math.max(min, +v)) : defaut)
const texte = (v, max = 6000) => String(v ?? '').slice(0, max)
const objet = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
export const quart = (d) => (((Math.round(nombre(d, 0) / 90) * 90) % 360) + 360) % 360

export function normaliser(d) {
  const { nom, sources = [], pages = [], champs, poses = [], filigrane, figer, limite, ...reste } = objet(d)
  const S = { ...reste, nom: texte(nom, 200) }
  S.sources = sources.filter((s) => s?.id && s.cle).map((s) => ({ ...s, nom: texte(s.nom, 200) || 'Fichier', pages: nombre(s.pages, 1, 1), taille: nombre(s.taille, 0, 0) }))
  const connues = new Map(S.sources.map((s) => [s.id, s])), vus = new Set()
  S.pages = pages.filter((p) => connues.has(p?.s) && p.n >= 0 && p.n < connues.get(p.s).pages).map((p) => {
    const id = p.id && !vus.has(p.id) ? p.id : idNeuf()
    vus.add(id)
    return { id, s: p.s, n: Math.trunc(p.n), tour: quart(p.tour) }
  })
  S.champs = Object.fromEntries(Object.entries(objet(champs)).filter(([s]) => connues.has(s)))
  S.poses = poses.filter((p) => vus.has(p?.page) && (p.type === 'texte' || p.type === 'signature')).map(normPose).filter((p) => p.type === 'texte' || p.dessin)
  const f = objet(filigrane)
  S.filigrane = { texte: texte(f.texte, 200), fondre: f.fondre !== false, pages: Array.isArray(f.pages) ? f.pages.filter((id) => vus.has(id)) : null }
  S.figer = figer !== false
  S.limite = nombre(limite, 0, 0, 1000)
  return S
}

/**
 * Ce que l'atelier du coffre demande de dessiner à la fenêtre qui l'entoure. Il a pu être trompé par un document piégé : il n'en
 * passe que des nombres bornés, des textes, un tracé ou une image PNG. { pages, poses, filigrane, mesures, reponses }
 */
export function couchesPropres({ pages = [], poses = [], filigrane, mesures = [], reponses = [] }) {
  const n = Math.min(pages.length, mesures.length, 3000), liste = pages.slice(0, n).map((p) => ({ id: texte(p?.id, 40) })), la = new Set(liste.map((p) => p.id)), f = objet(filigrane)
  return {
    S: {
      pages: liste, poses: poses.slice(0, 20000).filter((p) => la.has(p?.page) && (p.type === 'texte' || p.type === 'signature')).map(normPose).filter((p) => p.type === 'texte' || p.dessin),
      filigrane: { texte: texte(f.texte, 200), pages: Array.isArray(f.pages) ? f.pages.map((x) => texte(x, 40)) : null },
    },
    mesures: mesures.slice(0, n).map((m) => ({ l: nombre(m?.l, 595, 1, 20000), h: nombre(m?.h, 842, 1, 20000), vue: Array.from({ length: 6 }, (_, i) => nombre(m?.vue?.[i], 0)) })),
    reponses: reponses.slice(0, 20000).filter((r) => r?.page >= 0 && r.page < n).map((r) => ({
      page: Math.trunc(r.page), rect: Array.from({ length: 4 }, (_, i) => nombre(r.rect?.[i], 0)), texte: texte(r.texte), taille: nombre(r.taille, 0, 0, 300), encre: Array.from({ length: 3 }, (_, i) => Math.round(nombre(r.encre?.[i], 0, 0, 255))),
      align: Math.trunc(nombre(r.align, 0, 0, 2)), multi: !!r.multi, cases: Math.trunc(nombre(r.cases, 0, 0, 500)), croix: !!r.croix, angle: quart(r.angle),
    })),
  }
}
/** Un dessin de signature : un tracé (« M1 2L3 4 ») ou l'image d'une photo, avec sa taille. Rien d'autre ; sinon, null. */
export function dessinPropre(d) {
  const l = nombre(d?.l, 0, 0, 20000), h = nombre(d?.h, 0, 0, 20000)
  if (!l || !h) return null
  if (typeof d.trait === 'string' && /^[MLQCZ\d\s.,-]+$/i.test(d.trait)) return { trait: d.trait, l, h, e: nombre(d.e, 2.4, 0.1, 40) }
  return typeof d.src === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(d.src) ? { src: d.src, l, h } : null
}

function normPose(p) {
  const commun = { id: p.id || idNeuf(), page: p.page, type: p.type, x: nombre(p.x, 40), y: nombre(p.y, 40), angle: quart(p.angle), encre: ENCRES[p.encre] ? p.encre : 'noire' }
  if (p.type === 'texte') return { ...commun, texte: texte(p.texte, 4000), taille: nombre(p.taille, 11, 4, 96), ecart: nombre(p.ecart, 0, -2, 40), police: POLICES[p.police] ? p.police : 'sans', gras: !!p.gras }
  return { ...commun, largeur: nombre(p.largeur, 140, 10, 1200), dessin: dessinPropre(p.dessin) }
}

export const vide = (S) => !S.pages.length
export const sourceDe = (S, page) => S.sources.find((s) => s.id === page.s)
export const posesDe = (S, page) => S.poses.filter((p) => p.page === page.id)
export const aFiligrane = (S, page) => !!S.filigrane.texte.trim() && (!S.filigrane.pages || S.filigrane.pages.includes(page.id))
/** Le formulaire de cette source a-t-il des réponses ? */
export const rempli = (S, id) => Object.values(objet(S.champs[id])).some((v) => v && typeof v === 'object' && 'value' in v && v.value !== '' && v.value !== false && v.value !== null && !(Array.isArray(v.value) && !v.value.length))

// ---------- les pages ----------
/** Ajoute un fichier et toutes ses pages, avant la page `avant` (ou à la fin). Rend les pages ajoutées. */
export function ajouterSource(S, source, avant = null) {
  S.sources.push(source)
  const neuves = Array.from({ length: source.pages }, (_, n) => ({ id: idNeuf(), s: source.id, n, tour: 0 }))
  const i = avant ? S.pages.findIndex((p) => p.id === avant) : -1
  S.pages.splice(i < 0 ? S.pages.length : i, 0, ...neuves)
  return neuves
}

/** Déplace des pages juste avant `avant` (null : à la fin). Elles gardent leur ordre entre elles. */
export function deplacer(S, ids, avant) {
  const choisies = new Set(ids)
  // La page visée part avec les autres : on prend la suivante qui reste.
  let i = avant === null ? S.pages.length : S.pages.findIndex((p) => p.id === avant)
  while (i < S.pages.length && choisies.has(S.pages[i].id)) i++
  const repere = S.pages[i]?.id ?? null
  const parties = S.pages.filter((p) => choisies.has(p.id)), restent = S.pages.filter((p) => !choisies.has(p.id))
  const j = repere === null ? restent.length : restent.findIndex((p) => p.id === repere)
  restent.splice(j, 0, ...parties)
  const change = restent.some((p, k) => p !== S.pages[k])
  S.pages = restent
  return change
}

/** Avance ou recule d'un rang : pour le clavier. */
export function decaler(S, ids, pas) {
  const rangs = S.pages.map((p, i) => [p.id, i]).filter(([id]) => ids.includes(id)).map(([, i]) => i)
  if (!rangs.length || (pas < 0 ? rangs[0] === 0 : rangs.at(-1) === S.pages.length - 1)) return false
  return deplacer(S, ids, pas < 0 ? S.pages[rangs[0] - 1].id : S.pages[rangs.at(-1) + 2]?.id ?? null)
}

export function tourner(S, ids, degres) { for (const p of S.pages) if (ids.includes(p.id)) p.tour = quart(p.tour + degres) }

export function retirer(S, ids) {
  S.pages = S.pages.filter((p) => !ids.includes(p.id))
  elaguer(S)
}

/** Oublie ce qui n'est plus sur aucune page. */
export function elaguer(S) {
  const pages = new Set(S.pages.map((p) => p.id)), sources = new Set(S.pages.map((p) => p.s))
  S.sources = S.sources.filter((s) => sources.has(s.id))
  S.poses = S.poses.filter((p) => pages.has(p.page))
  for (const id of Object.keys(S.champs)) if (!sources.has(id)) delete S.champs[id]
  if (S.filigrane.pages) S.filigrane.pages = S.filigrane.pages.filter((id) => pages.has(id))
}

/** Un autre assemblage, avec seulement ces pages. */
export function extraire(S, ids, nom) {
  const E = structuredClone(S)
  retirer(E, E.pages.filter((p) => !ids.includes(p.id)).map((p) => p.id))
  return Object.assign(E, { nom })
}

/**
 * Le même fichier, dans une version plus récente : ses pages prennent la place des anciennes, une à une. S'il en a moins, ce qui était
 * posé sur celles qui s'en vont (une signature) passe sur la dernière : rien ne se perd sans qu'on l'ait dit.
 * @returns {number}  combien de poses ont ainsi changé de page
 */
export function remplacerSource(S, id, neuve) {
  const i = S.sources.findIndex((s) => s.id === id)
  const avant = S.pages.filter((p) => p.s === id)
  const entiere = new Set(avant.map((p) => p.n)).size === S.sources[i].pages
  // Un nouvel identifiant : l'ancien fichier reste reconnaissable, « Annuler » le retrouve.
  S.sources[i] = neuve
  for (const p of avant) p.s = neuve.id
  delete S.champs[id] // d'autres champs, d'autres réponses
  // Aucune de ses pages n'existe plus ? La dernière du nouveau prend la place de la première.
  if (avant.every((p) => p.n >= neuve.pages)) avant[0].n = neuve.pages - 1
  const trop = avant.filter((p) => p.n >= neuve.pages).map((p) => p.id), derniere = avant.filter((p) => p.n < neuve.pages).sort((a, b) => b.n - a.n)[0], passent = S.poses.filter((p) => trop.includes(p.page))
  for (const p of passent) p.page = derniere.id
  // Des pages de plus se rangent à la suite, si le fichier était là en entier.
  if (entiere) for (let n = Math.max(...avant.map((p) => p.n)) + 1, j = S.pages.findLastIndex((p) => p.s === neuve.id) + 1; n < neuve.pages; n++, j++) S.pages.splice(j, 0, { id: idNeuf(), s: neuve.id, n, tour: 0 })
  retirer(S, trop)
  return passent.length
}

/**
 * Pour réunir : chaque source une fois (deux si une de ses pages sert deux fois), avec ses pages et leur place finale.
 * @returns {{ s: string, includePages: number[], pageIndices: number[] }[]}
 */
export function groupes(S) {
  const liste = []
  S.pages.forEach((p, place) => {
    let g = liste.find((x) => x.s === p.s && !x.places.has(p.n))
    if (!g) liste.push(g = { s: p.s, places: new Map() })
    g.places.set(p.n, place)
  })
  return liste.map(({ s, places }) => {
    const pages = [...places.keys()].sort((a, b) => a - b)
    return { s, includePages: pages, pageIndices: pages.map((n) => places.get(n)) }
  })
}

// ---------- les poses ----------
/** Un déplacement vu à l'écran, ramené au sens de la page sur le papier. */
export function versPage(dx, dy, tour) {
  return { 0: [dx, dy], 90: [dy, -dx], 180: [-dx, -dy], 270: [-dy, dx] }[quart(tour)]
}

/** Où tombe un clic (en points, dans la page telle qu'elle est affichée, de `l` sur `h` une fois droite). */
export function pointDansPage(x, y, l, h, tour) {
  return { 0: [x, y], 90: [y, h - x], 180: [l - x, h - y], 270: [l - y, x] }[quart(tour)]
}

/** La même pose sur toutes les autres pages, à la même place. */
export function partout(S, id) {
  const p = S.poses.find((x) => x.id === id)
  const neuves = S.pages.filter((q) => q.id !== p.page).map((q) => ({ ...structuredClone(p), id: idNeuf(), page: q.id }))
  S.poses.push(...neuves)
  return neuves.length
}
