// La visionneuse : elle ouvre un document, qui vient de n'importe où. Elle est à une autre adresse que le coffre, et que
// les autres documents, dans un autre programme, sans pont ni réseau : un PDF piégé n'y trouverait que lui-même.
// Elle ne parle qu'à la fenêtre du coffre, par messages.

import { assembler, calques, dessiner, dessinerZone, estPdf, fermer, mesure, ouvrir, preparer, travailler } from '../outils/pdf/moteur.js'
import { trouver } from './lecteur.js'
import { BLANC, HAUTEUR, LARGEUR, enClair, motif, peindre as peindreMarque, placeBlanche, placer, placesLibres, ressembler } from './marque.js'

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

/** La première page, en petit, pour la liste : des points, et non un fichier, que la fenêtre du coffre n'a pas à ouvrir. */
async function vignette({ octets, type }, large = 380) {
  if (type.startsWith('image/')) {
    const i = await createImageBitmap(new Blob([octets], { type })), k = Math.min(1, large / Math.max(i.width, i.height))
    return createImageBitmap(i, { resizeWidth: Math.max(1, Math.round(i.width * k)), resizeHeight: Math.max(1, Math.round(i.height * k)), resizeQuality: 'high' })
  }
  const doc = await ouvrir(octets), toile = new OffscreenCanvas(1, 1)
  // « print » : dans un cadre caché, le dessin d'écran attendrait une image qui ne vient jamais.
  try { await dessiner((await mesure(doc, 0)).page, toile, large, { reponses: true, intent: 'print' }).promise } finally { fermer(doc) }
  return toile.transferToImageBitmap()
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
 * Rend { octets, couvertes } : les pages où la marque n'a pas trouvé de place vide.
 */
async function exemplaire({ octets, type, nom, titre, ref, numero, marques, texte, signature }) {
  const r = await preparer({ nom, octets, type })
  if (!r) throw new Error(MOT_DE_PASSE)
  const { doc } = r, pages = [], images = []
  try {
    for (let n = 0; n < doc.numPages; n++) {
      dire('avance', { texte: `Page ${n + 1} sur ${doc.numPages}` })
      const { page, l, h, vue } = await mesure(doc, n), k = echelle(1.5, l, h), image = marques.imprimee || marques.cachee ? await enGris(page, l, k) : null
      pages.push({ page, l, h, vue, libres: marques.imprimee ? placesLibres(image, k) : [], blanche: marques.cachee ? placeBlanche(image, k, ref) : null })
    }
    const places = marques.imprimee ? placer(pages) : [], petite = places.findIndex(({ x, y }, n) => x + LARGEUR > pages[n].l || y + HAUTEUR > pages[n].h)
    if (petite >= 0) throw new Error(`La page ${petite + 1} est trop petite pour porter la marque : décochez-la.`)
    /** Fait l'exemplaire, puis le relit : ses pages, la marque sur chacune, la référence cachée. Il n'est dit fait qu'après. */
    const faire = async (de, vues, leTitre, fond = false) => {
      const o = await travailler('exemplaire', { octets: de, pages: pages.length, ref, numero, places: places.map((p, page) => ({ page, ...p, fond: fond || p.fond, vue: vues[page] })), cachees: marques.cachee ? pages.map(({ blanche }, n) => ({ ...blanche, vue: vues[n] })) : null, signature, titre: leTitre }, (texte) => dire('avance', { texte }))
      await relire(o, { pages: pages.length, ref, numero, places, cachee: marques.cachee })
      return { octets: o, couvertes: places.flatMap((p, n) => (p.couvre ? [n + 1] : [])) }
    }
    if (!marques.filigrane) {
      const vuesDe = async (o) => { if (o === r.octets) return pages.map((p) => p.vue); const d = await ouvrir(o), l = []; try { for (let n = 0; n < d.numPages; n++) l.push((await mesure(d, n)).vue) } finally { fermer(d) } return l }
      const essais = [
        // Le fichier tel qu'il est venu, s'il s'y prête : tout ce qu'il contient reste.
        ...(estPdf(octets) ? [async () => [octets, null]] : []),
        // Tel que l'atelier le prépare : une photo mise en page, un fichier abîmé repris en images.
        ...(r.octets === octets ? [] : [async () => [r.octets, titre]]),
        // Protégé contre les changements, ou écrit d'une façon rare : ses pages, une à une, dans un fichier propre.
        async () => [await travailler('sansLaDerniere', { octets: await assembler([{ document: r.octets.slice() }]), calques: await calques(doc) }), titre],
      ]
      let faute = null
      for (const essai of essais) try { const [de, leTitre] = await essai(); return await faire(de, await vuesDe(de), leTitre) } catch (e) { if (!faute?.dite) faute = e }
      throw faute.dite ? faute : new Error('Ce PDF est écrit d’une façon qu’Établi ne sait pas modifier. Cochez le filigrane, qui refait chaque page en image.')
    }
    for (const [n, { page, l, h }] of pages.entries()) {
      dire('avance', { texte: `Filigrane, page ${n + 1} sur ${pages.length}` })
      const toile = new OffscreenCanvas(1, 1), k = echelle(180 / 72, l, h, 9000)
      await dessiner(page, toile, l * k, { reponses: true, intent: 'print' }).promise
      const d = toile.getContext('2d')
      filigrane(d, toile.width, toile.height, `${texte}   ·   ${enClair(ref)}`, k)
      // Fondue dans l'image aussi : retirer celle de dessus ne l'enlève pas.
      if (places[n]) peindreMarque(d, ref, places[n].x, places[n].y, k, true)
      images.push({ octets: new Uint8Array(await (await toile.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer()), l, h })
    }
    return await faire(await travailler('pagesImages', { images }), images.map(({ h }) => [1, 0, 0, -1, 0, h]), titre, true)
  } finally { fermer(doc) }
}
/** Une erreur qui se montre telle quelle : elle dit quoi faire. */
const dite = (texte) => Object.assign(new Error(texte), { dite: true })
async function relire(octets, { pages, ref, numero, places, cachee }) {
  const doc = await ouvrir(octets), k = 200 / 72, autour = 4 * BLANC, connue = new Map([[ref, motif(ref)]])
  try {
    if (doc.numPages !== pages) throw dite('Une page n’a pas pu être reprise : rien n’a été enregistré.')
    for (const [n, { x, y }] of places.entries()) {
      dire('avance', { texte: `Relecture, page ${n + 1} sur ${pages}` })
      const toile = new OffscreenCanvas(1, 1)
      await dessinerZone((await mesure(doc, n)).page, toile, k, { x: x - autour, y: y - autour, l: LARGEUR + 2 * autour, h: HAUTEUR + 2 * autour }).promise
      if (!(ressembler(trouver(gris(toile)).map((z) => z.cases), connue)?.accord > 0.85)) throw dite(`La marque ne se relit pas sur la page ${n + 1} : quelque chose la recouvre. Cochez le filigrane, qui refait chaque page en image, ou décochez la marque.`)
    }
  } finally { fermer(doc) }
  if (!cachee) return
  dire('avance', { texte: 'Relecture de la référence cachée…' })
  const c = await travailler('caches', { octets: octets.slice() })
  if (!c.numeros.includes(numero) || !c.refs.includes(ref)) throw dite('La référence cachée ne se relit pas dans ce fichier : décochez-la.')
}
/** À quelle échelle dessiner une page : `k`, ou moins si elle est immense, un plan ou une affiche. Son image ne tiendrait pas en mémoire. */
const echelle = (k, l, h, max = 5600) => Math.min(k, max / Math.max(l, h))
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
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
/** Deux cents points par pouce : ce qu'un scan garde de la marque, et ce qu'elle demande. Cent cinquante, pour aller vite. */
const FINESSE = 200 / 72, VITE = 150 / 72
let trouvee = null
/** Ouvre un document trouvé, et dit ce qu'il porte de caché. Ses pages se lisent ensuite une à une ; le coffre dira si c'est l'un des siens. */
async function ouvrirTrouve({ octets, type, nom }) {
  if (!estPdf(octets)) { trouvee = { image: await image(octets, type, nom) }; return { pages: 1, numeros: [], refs: [], dessinees: [], images: [0] } }
  const doc = await ouvrir(octets).catch((e) => { throw new Error(e.name === 'PasswordException' ? MOT_DE_PASSE : 'Ce PDF ne s’ouvre pas : le fichier est abîmé.') })
  trouvee = { doc }
  // Son identité et ses métadonnées, par le moteur, qui sait ouvrir ce qui est protégé ; ses pages, par l'ouvrier, quitte à les remettre au propre d'abord.
  const { metadata } = await doc.getMetadata().catch(() => ({})) ?? {}, lire = (o) => travailler('caches', { octets: o, pages: true })
  const c = await lire(octets.slice()).catch(async () => lire(await assembler([{ document: octets.slice() }]))).catch(() => ({ numeros: [], refs: [], dessinees: [], images: Array.from({ length: doc.numPages }, (_, n) => n) }))
  const identite = (doc.fingerprints ?? []).filter((h) => /^[0-9a-f]{32}$/i.test(h ?? '')).map((h) => h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'))
  return { pages: doc.numPages, refs: c.refs, dessinees: c.dessinees, images: c.images.filter((n) => n < doc.numPages), numeros: [...new Set([...c.numeros, ...identite, ...(metadata?.getRaw?.() ?? '').match(UUID) ?? []].map((x) => x.toLowerCase()))] }
}
/**
 * Ce qui ressemble à la marque sur une page, les plus vraisemblables d'abord : { lues, partielle }. `vite` : on cherche surtout près
 * des bords, là où elle est sur une page entière. `partielle` : la page était trop chargée pour être regardée partout.
 */
async function lirePage(n, vite) {
  if (trouvee.image) return regarder(trouvee.image, vite)
  const { page, l, h } = await mesure(trouvee.doc, n)
  return regarder(await enGris(page, l, echelle(vite ? VITE : FINESSE, l, h)), vite)
}
function regarder(i, vite) { let partielle = false; return { lues: trouver(i, { ...(vite ? { assez: 600 } : {}), incomplet: () => { partielle = true } }).slice(0, 24).map((y) => y.cases), partielle } }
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
    if (data.sorte === 'vignette') { const image = await vignette(data); dire('vignette', { image }, [image]) }
    // Une photo, mise en page pour l'imprimante.
    if (data.sorte === 'enPdf') { const r = await preparer(data); if (!r) throw new Error(MOT_DE_PASSE); fermer(r.doc); dire('enPdf', { octets: r.octets, pages: r.source.pages }) }
    if (data.sorte === 'examiner') dire('examine', await examiner(data))
    if (data.sorte === 'exemplaire') { const r = await exemplaire(data); dire('fait', r, [r.octets.buffer]) }
    if (data.sorte === 'trouve') dire('trouve', await ouvrirTrouve(data))
    if (data.sorte === 'page') dire('page', await lirePage(data.n, data.vite))
    if (data.sorte === 'theme') document.documentElement.style.colorScheme = data.nuit ? 'dark' : 'light'
  } catch (e) {
    if (data.sorte === 'lire') dire('lu', { id: data.id, texte: '' })
    // Nos erreurs sont des phrases ; celles du moteur, des mots pour qui l'écrit.
    else dire('erreur', { texte: e?.name === 'Error' ? e.message : 'Ce document est abîmé : il ne s’ouvre pas en entier.' })
  }
})
// Lire, c'est être là : le coffre ne se verrouille pas sous les yeux de qui fait défiler un long contrat.
let vu = 0
for (const quoi of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(quoi, (e) => { if (e.key === 'Escape') dire('echap'); if (Date.now() - vu > 5000) { vu = Date.now(); dire('activite') } }, { passive: true })
dire('pret')
