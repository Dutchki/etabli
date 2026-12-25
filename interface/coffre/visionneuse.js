// La visionneuse : elle ouvre un document, qui vient de n'importe où. Elle est à une autre adresse que le coffre, et que
// les autres documents, dans un autre programme, sans pont ni réseau : un PDF piégé n'y trouverait que lui-même.
// Elle ne parle qu'à la fenêtre du coffre, par messages.

import { dessiner, estPdf, fermer, mesure, ouvrir, preparer, travailler } from '../outils/pdf/moteur.js'
import { trouver } from './lecteur.js'
import { enClair, lire, peindre as peindreMarque, placer, placesLibres } from './marque.js'

const COFFRE = 'etabli://coffre'
const $ = (id) => document.getElementById(id)
const dire = (sorte, plus = {}, transferts = []) => parent.postMessage({ sorte, ...plus }, COFFRE, transferts)
const voir = (id) => { for (const x of ['pages', 'image', 'dit']) $(x).hidden = x !== id }

let actuel = null
async function montrer({ octets, type, nom }) {
  if (actuel) fermer(actuel)
  actuel = null
  $('pages').replaceChildren()
  $('image').replaceChildren()
  if (type.startsWith('image/')) {
    const i = new Image()
    i.alt = nom
    i.src = URL.createObjectURL(new Blob([octets], { type }))
    await i.decode().catch(() => { throw new Error('Cette image ne s’affiche pas.') })
    $('image').append(i)
    return voir('image')
  }
  let doc, secret
  while (!doc) {
    try { doc = await ouvrir(octets, secret) } catch (e) {
      if (e.name !== 'PasswordException') throw new Error('Ce PDF ne s’ouvre pas : le fichier est abîmé.')
      secret = await demander(secret === undefined ? 'Ce PDF a son propre mot de passe.' : 'Ce n’est pas le bon.')
    }
  }
  actuel = doc
  voir('pages')
  const guet = new IntersectionObserver((l) => { for (const { target, isIntersecting } of l) if (isIntersecting && !target.faite) { target.faite = true; peindre(target) } }, { rootMargin: '800px 0px' })
  for (let n = 0; n < doc.numPages; n++) {
    const m = await mesure(doc, n), d = document.createElement('div')
    if (actuel !== doc) return
    d.page = m
    d.append(document.createElement('canvas'))
    $('pages').append(d)
    caler(d)
    guet.observe(d)
  }
}
const caler = (d) => { const place = document.documentElement.clientWidth - 32, l = Math.min(place, (d.page.l * 1.6)); d.style.width = `${l}px`; d.style.height = `${(l * d.page.h) / d.page.l}px` }
function peindre(d) { const t = document.createElement('canvas'); dessiner(d.page.page, t, d.clientWidth * (devicePixelRatio || 1), { reponses: true }).promise.then(() => d.firstChild.replaceWith(t)).catch(() => {}) }
let bientot
addEventListener('resize', () => { for (const d of $('pages').children) caler(d); clearTimeout(bientot); bientot = setTimeout(() => { for (const d of $('pages').children) if (d.faite) peindre(d) }, 200) })

/** Le mot de passe du PDF lui-même : il reste ici. */
function demander(texte) {
  voir('dit')
  const p = Object.assign(document.createElement('p'), { textContent: texte }), f = document.createElement('form'), c = Object.assign(document.createElement('input'), { type: 'password', ariaLabel: 'Mot de passe du PDF' })
  f.append(c, ' ', Object.assign(document.createElement('button'), { textContent: 'Ouvrir' }))
  $('dit').replaceChildren(p, f)
  c.focus()
  return new Promise((ok) => { f.addEventListener('submit', (e) => { e.preventDefault(); ok(c.value) }) })
}

// ---------- un exemplaire pour quelqu'un ----------
const MOT_DE_PASSE = 'Ce PDF a son propre mot de passe : ouvrez-le d’abord dans l’atelier PDF, qui en fait une copie sans.'
/** Ce qu'il faut savoir d'un document avant d'en faire un exemplaire. */
async function examiner({ octets, type, nom }) {
  const r = await preparer({ nom, octets, type })
  if (!r) throw new Error(MOT_DE_PASSE)
  fermer(r.doc)
  return { pages: r.source.pages, signe: !!r.source.signe, formulaire: !!r.source.formulaire }
}
/**
 * `marques` : { imprimee, cachee, filigrane } ; `texte` : celui du filigrane ; `signature` : { nom, octets }, la place à laisser.
 * Avec un filigrane, chaque page devient une image, où tout est fondu : rien d'autre n'en sort. Sinon, le document reste ce qu'il est.
 */
async function exemplaire({ octets, type, nom, titre, ref, numero, marques, texte, signature }) {
  const r = await preparer({ nom, octets, type })
  if (!r) throw new Error(MOT_DE_PASSE)
  const { doc } = r, pages = [], images = []
  try {
    for (let n = 0; n < doc.numPages; n++) {
      dire('avance', { texte: `Page ${n + 1} sur ${doc.numPages}` })
      const { page, l, h, vue } = await mesure(doc, n)
      pages.push({ page, l, h, vue, libres: marques.imprimee ? placesLibres(await enGris(page, l, 1.5), 1.5) : [] })
    }
    const places = marques.imprimee ? placer(pages) : []
    if (!marques.filigrane) return await travailler('exemplaire', { octets: r.octets, pages: pages.length, ref, numero, places: places.map((p, page) => ({ page, ...p, vue: pages[page].vue })), cachee: marques.cachee, signature, titre: r.octets === octets ? null : titre })
    for (const [n, { page, l, h }] of pages.entries()) {
      dire('avance', { texte: `Filigrane, page ${n + 1} sur ${pages.length}` })
      const toile = new OffscreenCanvas(1, 1), k = 180 / 72
      await dessiner(page, toile, l * k, { reponses: true, intent: 'print' }).promise
      const d = toile.getContext('2d')
      filigrane(d, toile.width, toile.height, `${texte}   ·   ${enClair(ref)}`, k)
      // Fondue dans l'image aussi : retirer celle de dessus ne l'enlève pas.
      if (places[n]) peindreMarque(d, ref, places[n].x, places[n].y, k, true)
      images.push({ octets: new Uint8Array(await (await toile.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer()), l, h })
    }
    return await travailler('exemplaire', { octets: await travailler('pagesImages', { images }), pages: images.length, ref, numero, places: places.map((p, page) => ({ page, ...p, fond: true, vue: [1, 0, 0, -1, 0, images[page].h] })), cachee: marques.cachee, signature, titre })
  } finally { fermer(doc) }
}
/** Une page en gris, à `k` points d'image par point de page. */
async function enGris(page, l, k) {
  const toile = new OffscreenCanvas(1, 1)
  await dessiner(page, toile, l * k, { reponses: true, intent: 'print' }).promise
  return gris(toile)
}
function gris(toile) {
  const { data } = toile.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, toile.width, toile.height), g = new Uint8Array(toile.width * toile.height)
  for (let i = 0, j = 0; i < g.length; i++, j += 4) { const a = data[j + 3] / 255; g[i] = (0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2]) * a + 255 * (1 - a) }
  return { g, l: toile.width, h: toile.height }
}

// ---------- à qui est cet exemplaire ? ----------
/** Au-delà, une page par page n'en finirait pas : la marque est sur chacune, les premières suffisent. */
const PAGES_LUES = 8
/** Ce qu'un document trouvé porte : ses références cachées, et ce qui ressemble à la marque dans ses pages. Le coffre dira si c'en est une. */
async function reconnaitre({ octets, type, nom }) {
  if (!estPdf(octets)) return { numeros: [], refs: [], pages: 1, ...regarder([await image(octets, type, nom)]) }
  const { numeros, refs } = await travailler('caches', { octets: octets.slice() }).catch(() => ({ numeros: [], refs: [] }))
  const doc = await ouvrir(octets).catch((e) => { throw new Error(e.name === 'PasswordException' ? MOT_DE_PASSE : 'Ce PDF ne s’ouvre pas : le fichier est abîmé.') })
  try {
    const vues = []
    // Deux cents points par pouce : ce qu'un scan en garde, et ce que la marque demande.
    for (let n = 0; n < Math.min(doc.numPages, PAGES_LUES); n++) {
      dire('avance', { texte: `Page ${n + 1} sur ${Math.min(doc.numPages, PAGES_LUES)}` })
      const { page, l } = await mesure(doc, n), r = regarder([await enGris(page, l, 200 / 72)])
      vues.push(r)
      if (r.lues.length && !numeros.length && !refs.length && lire(r.lues).length) break
    }
    return { numeros, refs, pages: doc.numPages, lues: vues.flatMap((x) => x.lues) }
  } finally { fermer(doc) }
}
const regarder = (images) => ({ lues: images.flatMap((x) => trouver(x).slice(0, 24).map((y) => y.cases)) })
/** Une photo, redressée comme elle a été prise. Très grande, elle est réduite : la marque y tient encore cinquante points. */
async function image(octets, type, nom) {
  let i
  try { i = await createImageBitmap(new Blob([octets], { type })) } catch { throw new Error(`« ${nom} » ne se lit pas comme une image. Une photo d’iPhone (HEIC) doit d’abord être enregistrée en JPG.`) }
  const k = Math.min(1, 4200 / Math.max(i.width, i.height)), toile = new OffscreenCanvas(Math.max(1, Math.round(i.width * k)), Math.max(1, Math.round(i.height * k))), d = toile.getContext('2d', { willReadFrequently: true })
  d.imageSmoothingQuality = 'high'
  d.drawImage(i, 0, 0, toile.width, toile.height)
  i.close()
  return gris(toile)
}
function filigrane(d, l, h, texte, k) {
  const taille = 13 * k, pas = 46 * k, cote = Math.hypot(l, h)
  d.save()
  d.translate(l / 2, h / 2)
  d.rotate((-32 * Math.PI) / 180)
  Object.assign(d, { font: `700 ${taille}px Arial, 'Liberation Sans', sans-serif`, fillStyle: 'rgb(16 16 16 / 0.22)', textBaseline: 'middle' })
  const mot = `${texte.trim()}   ·   `, large = Math.max(40, d.measureText(mot).width)
  for (let y = -cote / 2, i = 0; y < cote / 2; y += pas, i++) for (let x = -cote / 2 - (i % 3) * 60 * k; x < cote / 2; x += large) d.fillText(mot, x, y)
  d.restore()
}

addEventListener('message', async ({ origin, source, data }) => {
  if (origin !== COFFRE || source !== parent) return
  try {
    if (data.sorte === 'montrer') { await montrer(data); dire('montre', { pages: actuel?.numPages ?? 1 }) }
    if (data.sorte === 'lire') { const r = estPdf(data.octets) ? await preparer(data) : null; if (r) fermer(r.doc); dire('lu', { id: data.id, texte: r?.source.texte ?? '' }) }
    if (data.sorte === 'examiner') dire('examine', await examiner(data))
    if (data.sorte === 'exemplaire') { const o = await exemplaire(data); dire('fait', { octets: o }, [o.buffer]) }
    if (data.sorte === 'reconnaitre') dire('reconnu', await reconnaitre(data))
    if (data.sorte === 'theme') document.documentElement.style.colorScheme = data.nuit ? 'dark' : 'light'
  } catch (e) {
    if (data.sorte === 'lire') dire('lu', { id: data.id, texte: '' })
    else dire('erreur', { texte: e?.message ?? String(e) })
  }
})
// Lire, c'est être là : le coffre ne se verrouille pas sous les yeux de qui fait défiler un long contrat.
let vu = 0
for (const quoi of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(quoi, (e) => { if (e.key === 'Escape') dire('echap'); if (Date.now() - vu > 5000) { vu = Date.now(); dire('activite') } }, { passive: true })
dire('pret')
