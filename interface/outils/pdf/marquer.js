// Ce qui distingue un exemplaire d'un autre, dans le fichier même : la petite marque sur chaque page, une référence cachée,
// la place d'une signature. Sans écran : l'ouvrier (travail.js) et les essais s'en servent.
//
// La référence cachée est à trois endroits, parce que chaque outil en efface un autre :
//   - l'identité du fichier (« ID », à la fin), que tout PDF peut avoir, et que personne ne regarde ;
//   - ses métadonnées (XMP), dans le champ prévu pour distinguer deux versions d'un document ; le reste de ce qu'elles disent ne change pas ;
//   - chaque page : cinq points sans longueur, blancs sur blanc. Ils suivent la page si on la réunit à d'autres, et ce qui
//     refait son dessin (Ghostscript, pour alléger) les garde avec le reste.

import { BLANC, HAUTEUR, LARGEUR, dessin, lireDessin, lirePoints, points } from '../../coffre/marque.js'
import {
  PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFOperator, PDFRawStream, PDFRef, PDFStream, PDFString,
  appendBezierCurve, concatTransformationMatrix, decodePDFRawStream, endPath, fill, lineTo, moveTo, popGraphicsState, pushGraphicsState,
  rectangle, setFillingGrayscaleColor, setLineCap, setLineJoin, setLineWidth, setStrokingGrayscaleColor, stroke,
} from '../../moteur-pdf/pdf-lib.min.mjs'
import { contenu, contenuPage, inverser, ordres } from './objets.js'

const N = (nom) => PDFName.of(nom)

/** Ce qu'une page laisse ouvert derrière elle, et ce qu'elle ferme de trop : un état (q, Q), un calque (BDC, EMC), un texte (BT, ET), une remarque (%). */
function reste(page) {
  const r = { q: 0, trop: 0, calques: 0, texte: false, remarque: false }
  // Un contenu illisible ne dessine rien non plus.
  try {
    const contenu = contenuPage(page), sien = contenu.subarray(0, -1) // sans la fin de ligne que contenuPage y met
    r.remarque = sien.subarray(Math.max(sien.lastIndexOf(10), sien.lastIndexOf(13)) + 1).includes(37)
    for (const [o] of ordres(contenu)) {
      if (o === 'q') r.q++
      else if (o === 'Q') r.q ? r.q-- : r.trop++
      else if (o === 'BMC' || o === 'BDC') r.calques++
      else if (o === 'EMC' && r.calques) r.calques--
      else if (o === 'BT' || o === 'ET') r.texte = o === 'BT'
    }
  } catch { return { q: 0, trop: 0, calques: 0, texte: false, remarque: false } }
  return r
}
const fermees = new WeakSet()
/**
 * Ajoute des ordres à la fin d'une page, dans l'état où elle a commencé. Certaines en laissent un autre derrière elles, tournées,
 * rognées ou cachées : ce qu'on y ajouterait tomberait ailleurs, ou ne se verrait pas. Tout se referme donc d'abord, une fois.
 */
function ajouter(page, ...plus) {
  if (!fermees.has(page.node)) {
    fermees.add(page.node)
    const { node, doc: { context } } = page, { q, trop, calques, texte, remarque } = reste(page), ordre = (nom, n) => Array.from({ length: n }, () => PDFOperator.of(nom)), flux = (o) => context.register(context.contentStream(o))
    // Deux pages peuvent partager la même liste de contenus : ce qu'on ajoute à l'une irait sur l'autre. Chacune a d'abord la sienne.
    // Et rien que des flux : un lecteur qui y trouve autre chose abandonne toute la page.
    const la = node.lookup(N('Contents'))
    if (la) node.set(N('Contents'), context.obj((la instanceof PDFArray ? la.asArray() : [node.get(N('Contents'))]).filter((x) => context.lookup(x) instanceof PDFStream)))
    if (remarque) node.lookup(N('Contents')).push(flux(ordre('', 1))) // une fin de ligne : sinon la suite en ferait partie
    if (trop) { node.normalize(); node.Contents().insert(0, flux(ordre('q', trop))) }
    plus.unshift(...ordre('ET', texte ? 1 : 0), ...ordre('EMC', calques), ...ordre('Q', q))
  }
  page.pushOperators(...plus)
}

// ---------- la marque imprimée ----------
/**
 * @param {{ page: number, x: number, y: number, vue: number[], fond: boolean }[]} places
 *   `x`, `y` : son coin haut gauche sur la page telle qu'on la voit, en points ; `vue` : la matrice de PDF.js, de la page vers l'écran
 */
export function poserMarques(doc, ref, places) {
  const { carres, traits, trait } = dessin(ref)
  for (const { page, x, y, vue, fond } of places) {
    const trace = [pushGraphicsState(), concatTransformationMatrix(...inverser(vue)), concatTransformationMatrix(1, 0, 0, 1, x, y)]
    if (fond) trace.push(setFillingGrayscaleColor(1), rectangle(-BLANC, -BLANC, LARGEUR + 2 * BLANC, HAUTEUR + 2 * BLANC), fill())
    // Tout le carré d'un seul trait de remplissage : aucun fil blanc entre deux cases.
    trace.push(setFillingGrayscaleColor(0), ...carres.map((r) => rectangle(...r)), fill(), setStrokingGrayscaleColor(0), setLineWidth(trait), setLineCap(1), setLineJoin(1))
    for (const [o, v] of traits) trace.push({ M: moveTo, L: lineTo, C: appendBezierCurve }[o](...v))
    ajouter(doc.getPage(page), ...trace, stroke(), popGraphicsState())
  }
}

// ---------- la référence cachée ----------
const xml = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[\u0000-\u0008\u000b-\u001f]/g, '')
const heure = (d) => `${d.toISOString().slice(0, 19)}Z`
const MM = 'http://ns.adobe.com/xap/1.0/mm/'
/** Chaque balise d'un texte XML, avec ses attributs ; les remarques et le reste se passent. */
const BALISES = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g
/** Les métadonnées que le fichier avait déjà, avec le numéro en plus ; null si elles ne se lisent pas. */
function completer(doc, numero) {
  const flux = doc.catalog.lookup(N('Metadata'))
  let t
  try { t = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(flux instanceof PDFRawStream ? decodePDFRawStream(flux).decode() : flux.getContents()) } catch { return null }
  // Le champ y est peut-être déjà, sous un préfixe ou un autre, écrit de trois façons : le premier prend le numéro, les autres s'en vont.
  // Seulement celui du document, tout en haut : InDesign y range aussi ceux des images qu'on y a placées.
  const champs = new Set([...t.matchAll(/\bxmlns:([\w-]+)\s*=\s*["']http:\/\/ns\.adobe\.com\/xap\/1\.0\/mm\/["']/g)].map(([, p]) => `${p}:InstanceID`)), pile = [], autres = []
  const est = (i, nom) => pile.at(i)?.split(':').at(-1) === nom
  for (const { index, 0: tout, 1: ferme, 2: nom, 3: attributs, 4: vide } of t.matchAll(BALISES)) {
    if (!nom) continue
    if (ferme) { pile.pop(); continue }
    if (champs.has(nom) && est(-1, 'Description') && est(-2, 'RDF')) { const fin = vide ? index + tout.length : t.indexOf('>', t.indexOf(`</${nom}`, index)) + 1; if (fin > index) autres.push([index, fin, `<${nom}>uuid:${numero}</${nom}>`]) }
    if (nom.split(':').at(-1) === 'Description' && est(-1, 'RDF')) for (const a of attributs.matchAll(/\s+([\w:.-]+)\s*=\s*(?:"[^"]*"|'[^']*')/g)) if (champs.has(a[1])) { const la = index + 1 + nom.length + a.index; autres.push([la, la + a[0].length, ` ${a[1]}="uuid:${numero}"`]) }
    if (!vide) pile.push(nom)
  }
  if (autres.length) return autres.reduceRight((x, [de, a, quoi], i) => x.slice(0, de) + (i ? '' : quoi) + x.slice(a), t)
  const fin = t.lastIndexOf('</rdf:RDF>'), pour = /\brdf:about\s*=\s*("[^"]*"|'[^']*')/.exec(t)?.[1] ?? '""'
  if (fin < 0) return null
  return `${t.slice(0, fin)}<rdf:Description rdf:about=${pour} xmlns:xmpMM="${MM}"><xmpMM:InstanceID>uuid:${numero}</xmpMM:InstanceID></rdf:Description>\n${t.slice(fin)}`
}
/**
 * `numero` : un UUID au hasard, gardé dans le coffre avec la référence.
 * `places` : pour chaque page, { vue, x, y, cote }, où ses cinq points tombent sur du blanc, sur la page telle qu'on la voit
 * (placeBlanche, dans marque.js). Un lecteur dessine parfois un point même sans longueur : sans `x`, rien n'est tracé.
 */
export function cacher(doc, { ref, numero, places = [], quand = new Date() }) {
  const id = PDFHexString.of(numero.replaceAll('-', '').toUpperCase()), titre = doc.getTitle() ?? ''
  doc.context.trailerInfo.ID = doc.context.obj([id, id])
  const texte = completer(doc, numero) ?? `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmpMM="${MM}">
<dc:format>application/pdf</dc:format>${titre ? `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xml(titre)}</rdf:li></rdf:Alt></dc:title>` : ''}
<xmp:ModifyDate>${heure(quand)}</xmp:ModifyDate><pdf:Producer>${xml(doc.getProducer() ?? '')}</pdf:Producer>
<xmpMM:DocumentID>uuid:${numero}</xmpMM:DocumentID><xmpMM:InstanceID>uuid:${numero}</xmpMM:InstanceID>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`
  const octets = new TextEncoder().encode(texte), avant = doc.catalog.get(N('Metadata'))
  if (avant instanceof PDFRef) doc.context.delete(avant) // sinon elles resteraient dans le fichier, sans que rien n'y mène
  doc.catalog.set(N('Metadata'), doc.context.register(PDFRawStream.of(doc.context.obj({ Type: 'Metadata', Subtype: 'XML', Length: octets.length }), octets)))
  for (const [n, page] of doc.getPages().entries()) {
    const { vue, x, y, cote = 8 } = places[n] ?? {}, traits = points(ref).flatMap((p) => { const [a, b] = p.map((v) => +(v * cote).toFixed(5)); return [moveTo(a, b), lineTo(a, b)] })
    ajouter(page, pushGraphicsState(), ...(x === undefined ? [...traits, endPath()] : [concatTransformationMatrix(...inverser(vue)), concatTransformationMatrix(1, 0, 0, 1, x, y), setStrokingGrayscaleColor(1), setLineWidth(0.01), setLineCap(0), ...traits, stroke()]), popGraphicsState())
  }
}

const latin = (o) => { let t = ''; for (let i = 0; i < o.length; i += 32768) t += String.fromCharCode(...o.subarray(i, i + 32768)); return t }
/** Cinq points sans longueur de suite : « x y m x y l ». Bornés de partout : un contenu de plusieurs mégaoctets se lit d'un trait. */
const POINTS = (() => { const n = String.raw`(-?(?:\d{1,6}(?:\.\d{0,8})?|\.\d{1,8}))`, b = String.raw`\s{1,4}`; return new RegExp(String.raw`(?<![\d.\-])${[1, 3, 5, 7, 9].map((i) => `${n}${b}${n}${b}m${b}\\${i}${b}\\${i + 1}${b}l${b}(?:S${b})?`).join('')}`, 'g') })()
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const enUuid = (h) => h.toLowerCase().replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
/** Ce qu'un fichier porte de caché : { numeros, refs }. Rien n'est vérifié ici : c'est le coffre qui sait lesquels sont à lui. */
export function lireCaches(doc) {
  const numeros = new Set(), refs = new Set(), id = doc.context.lookup(doc.context.trailerInfo.ID)
  if (id instanceof PDFArray) for (let i = 0; i < id.size(); i++) { const v = id.lookup(i), h = v instanceof PDFHexString || v instanceof PDFString ? latinHexa(v.asBytes()) : ''; if (h.length === 32) numeros.add(enUuid(h)) }
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    if (!(o instanceof PDFStream) || o.dict.lookup(N('Subtype')) === N('Image') || (o instanceof PDFRawStream && o.contents.length > 2e7)) continue
    let t
    try { t = latin(o instanceof PDFRawStream ? decodePDFRawStream(o).decode() : o.getUnencodedContents?.() ?? o.getContents()) } catch { continue }
    if (o.dict.lookup(N('Subtype')) === N('XML')) for (const m of t.match(UUID) ?? []) numeros.add(m.toLowerCase())
    else for (const [, ...v] of t.matchAll(POINTS)) { const ref = lirePoints(v.map(Number)); if (ref) refs.add(ref) }
  }
  return { numeros: [...numeros].slice(0, 200), refs: [...refs].slice(0, 200) }
}
/** Ce qui finit un tracé. */
const PEINT = new Set(['f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'S', 's', 'n'])
/** Quatre côtés droits, le long des axes : en refaisant une page, beaucoup de programmes écrivent ainsi un rectangle. null si ce n'en est pas un. */
function enRectangle(p) {
  if (p.length !== 4 && p.length !== 5) return null
  const [x, y] = [0, 1].map((i) => p.map((q) => q[i])), [x0, x1, y0, y1] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)], [l, h] = [x1 - x0, y1 - y0], peu = Math.min(l, h) / 20
  if (!(peu > 0)) return null
  const coins = p.map(([a, b]) => { const [u, v] = [Math.round((a - x0) / l), Math.round((b - y0) / h)]; return Math.abs(a - x0 - u * l) < peu && Math.abs(b - y0 - v * h) < peu ? u + 2 * v : NaN })
  return new Set(coins.slice(0, 4)).size === 4 && coins.every((c, i) => c >= 0 && c === (i === 4 ? coins[0] : c) && (i > 2 || [1, 2].includes(c ^ coins[i + 1]))) ? [x0, y0, l, h] : null
}
/** Assez de points d'image, en tout, pour qu'une marque photographiée ou numérisée s'y lise. */
const ASSEZ = 20000
/**
 * Ce que montrent les pages, sans les dessiner : les marques imprimées, telles qu'on les a tracées ou qu'un autre programme les a
 * réécrites ; et les pages faites d'images, d'un seul morceau ou de plusieurs, où une marque photographiée ou numérisée peut se trouver.
 * @returns {{ dessinees: string[], images: number[] }}
 */
export function parcourirPages(doc) {
  const dit = (x, nom) => x.dict.lookup(N(nom)), nombre = (x) => (x instanceof PDFNumber ? x.asNumber() : 0), dessinees = new Set(), images = [], connus = new Map()
  const lire = (octets, ressources, profondeur) => {
    const marques = new Set()
    // Le tracé en cours : ses rectangles, et les points de son dernier morceau.
    let combien = 0, rectangles = [], points = []
    const morceau = () => { const r = enRectangle(points); if (r && rectangles.length < 100) rectangles.push(r); points = [] }
    for (const [ordre, donnes] of ordres(octets)) {
      if (ordre === 're') { morceau(); if (rectangles.length < 100) rectangles.push(donnes.slice(-4)) }
      else if (ordre === 'm') { morceau(); points = [donnes.slice(-2)] }
      else if (ordre === 'l' || ordre === 'c' || ordre === 'v' || ordre === 'y') { if (points.length < 6) points.push(ordre === 'l' ? donnes.slice(-2) : [NaN, NaN]) }
      else if (ordre === 'h') morceau()
      else if (PEINT.has(ordre)) {
        morceau()
        const ref = rectangles.length > 11 && rectangles.length < 73 ? lireDessin(rectangles) : null
        if (ref) marques.add(ref)
        rectangles = []
      } else if (ordre === 'EI') combien += [['W', 'Width'], ['H', 'Height']].map((noms) => +donnes[donnes.findIndex((x) => noms.includes(x)) + 1] || 0).reduce((a, b) => a * b)
      else if (ordre === 'Do') {
        const x = ressources?.lookup(N('XObject'))?.lookup?.(N(String(donnes.at(-1))))
        if (!(x instanceof PDFStream)) continue
        if (dit(x, 'Subtype') === N('Image')) { combien += nombre(dit(x, 'Width')) * nombre(dit(x, 'Height')); continue }
        const y = lireForme(x, ressources, profondeur + 1)
        combien += y.combien
        for (const ref of y.marques) marques.add(ref)
      }
    }
    return { marques, combien }
  }
  /** Un même dessin sert souvent à toutes les pages, un papier à en-tête par exemple : il ne se lit qu'une fois. */
  const lireForme = (x, ressources, profondeur) => {
    const r = dit(x, 'Resources') instanceof PDFDict ? dit(x, 'Resources') : ressources, la = connus.get(x) ?? connus.set(x, new Map()).get(x)
    if (!la.has(r)) {
      la.set(r, { marques: [], combien: 0 }) // s'il se contient lui-même
      la.set(r, profondeur > 20 ? ILLISIBLE : essayer(() => lire(contenu(x), r, profondeur)))
    }
    return la.get(r)
  }
  // Ce qui ne se lit pas ici se lit peut-être à l'écran.
  const ILLISIBLE = { marques: [], combien: Infinity }, essayer = (faire) => { try { return faire() } catch { return ILLISIBLE } }
  for (const [n, page] of doc.getPages().entries()) {
    const { marques, combien } = essayer(() => lire(contenuPage(page), page.node.Resources(), 0))
    for (const ref of marques) dessinees.add(ref)
    if (combien > ASSEZ) images.push(n)
  }
  return { dessinees: [...dessinees].slice(0, 200), images }
}
const latinHexa = (o) => [...o].map((x) => x.toString(16).padStart(2, '0')).join('')

// ---------- la place d'une signature ----------
/** Quatre nombres et des zéros, que le gardien remplira (principal/coffre/signature.js) : il a la clé, et ne lit pas les PDF. */
export function placerSignature(doc, { nom, octets, quand = new Date() }) {
  const { context, catalog } = doc, page = doc.getPage(0)
  const s = context.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'ETSI.CAdES.detached' })
  s.set(N('ByteRange'), context.obj([0, 9999999999, 9999999999, 9999999999].map((x) => PDFNumber.of(x))))
  s.set(N('Contents'), PDFHexString.of('0'.repeat(octets * 2)))
  s.set(N('M'), PDFString.of(`D:${heure(quand).replace(/[-:TZ]/g, '')}Z`))
  s.set(N('Name'), PDFHexString.fromText(nom))
  let form = catalog.lookup(N('AcroForm'))
  if (!(form instanceof PDFDict)) { form = context.obj({ Fields: [] }); catalog.set(N('AcroForm'), form) }
  let champs = form.lookup(N('Fields'))
  if (!(champs instanceof PDFArray)) { champs = context.obj([]); form.set(N('Fields'), champs) }
  const champ = context.register(context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', Rect: [0, 0, 0, 0], F: 132, P: page.ref, V: context.register(s), T: PDFHexString.fromText(`Signature ${quand.getTime()}`) }))
  champs.push(champ)
  form.set(N('SigFlags'), PDFNumber.of(3))
  const annots = page.node.Annots()
  if (annots) annots.push(champ)
  else page.node.set(N('Annots'), context.obj([champ]))
}
/** La signature porte sur des octets : le fichier est écrit sans rien compresser autour d'elle. */
export const enregistrerPourSigner = (doc) => doc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false, objectsPerTick: 500 })
