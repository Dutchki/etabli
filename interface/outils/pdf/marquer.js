// Ce qui distingue un exemplaire d'un autre, dans le fichier même : la petite marque sur chaque page, une référence cachée,
// la place d'une signature. Sans écran : l'ouvrier (travail.js) et les essais s'en servent.
//
// La référence cachée est à trois endroits, parce que chaque outil en efface un autre :
//   - l'identité du fichier (« ID », à la fin), que tout PDF peut avoir, et que personne ne regarde ;
//   - ses métadonnées (XMP), dans le champ prévu pour distinguer deux versions d'un document ; le reste de ce qu'elles disent ne change pas ;
//   - chaque page : cinq points sans longueur, blancs sur blanc. Ils suivent la page si on la réunit à d'autres, et ce qui
//     refait son dessin (Ghostscript, pour alléger) les garde avec le reste.

import { BLANC, HAUTEUR, LARGEUR, REPERE, dessin } from '../../coffre/marque.js'
import {
  PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFOperator, PDFRawStream, PDFRef, PDFStream, PDFString,
  appendBezierCurve, concatTransformationMatrix, decodePDFRawStream, endPath, fill, lineTo, moveTo, popGraphicsState, pushGraphicsState,
  rectangle, setFillingGrayscaleColor, setLineCap, setLineJoin, setLineWidth, setStrokingGrayscaleColor, stroke,
} from '../../moteur-pdf/pdf-lib.min.mjs'
import { contenuPage, inverser, ordres } from './objets.js'

const N = (nom) => PDFName.of(nom)

/** Ce qu'une page laisse ouvert derrière elle, et ce qu'elle ferme de trop : un état (q, Q), un calque (BDC, EMC), un texte (BT, ET). */
function reste(page) {
  const r = { q: 0, trop: 0, calques: 0, texte: false }
  // Un contenu illisible ne dessine rien non plus.
  try {
    for (const [o] of ordres(contenuPage(page))) {
      if (o === 'q') r.q++
      else if (o === 'Q') r.q ? r.q-- : r.trop++
      else if (o === 'BMC' || o === 'BDC') r.calques++
      else if (o === 'EMC' && r.calques) r.calques--
      else if (o === 'BT' || o === 'ET') r.texte = o === 'BT'
    }
  } catch { return { q: 0, trop: 0, calques: 0, texte: false } }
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
    const { q, trop, calques, texte } = reste(page), ordre = (nom, n) => Array.from({ length: n }, () => PDFOperator.of(nom))
    if (trop) { page.node.normalize(); page.node.Contents().insert(0, page.doc.context.register(page.doc.context.contentStream(ordre('q', trop)))) }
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
/** Les métadonnées que le fichier avait déjà, avec le numéro en plus ; null si elles ne se lisent pas. */
function completer(doc, numero) {
  const flux = doc.catalog.lookup(N('Metadata'))
  let t
  try { t = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(flux instanceof PDFRawStream ? decodePDFRawStream(flux).decode() : flux.getContents()) } catch { return null }
  const fin = t.lastIndexOf('</rdf:RDF>'), pour = /\brdf:about\s*=\s*("[^"]*"|'[^']*')/.exec(t)?.[1] ?? '""'
  if (fin < 0) return null
  for (const [motif, neuf] of [[/<xmpMM:InstanceID>[^<]*<\/xmpMM:InstanceID>/, `<xmpMM:InstanceID>uuid:${numero}</xmpMM:InstanceID>`], [/\bxmpMM:InstanceID\s*=\s*("[^"]*"|'[^']*')/, `xmpMM:InstanceID="uuid:${numero}"`]]) if (motif.test(t)) return t.replace(motif, neuf)
  return `${t.slice(0, fin)}<rdf:Description rdf:about=${pour} xmlns:xmpMM="${MM}"><xmpMM:InstanceID>uuid:${numero}</xmpMM:InstanceID></rdf:Description>\n${t.slice(fin)}`
}
/**
 * Les dix chiffres et deux de contrôle, quatre fois trois, en cinq points : l'origine d'un repère, le bout de ses deux axes, puis
 * deux points dont la place entre eux dit les chiffres. Une page déplacée, tournée, retournée ou agrandie ne les change pas.
 */
const controle = (ref) => String(+ref % 97).padStart(2, '0'), PAS = REPERE / 1200
const points = (ref) => { const [a, b, c, d] = `${ref}${controle(ref)}`.match(/\d{3}/g).map((n) => +((100 + +n) * PAS).toFixed(5)); return [[0, 0], [REPERE, 0], [0, REPERE], [a, b], [c, d]] }
/**
 * `numero` : un UUID au hasard, gardé dans le coffre avec la référence.
 * `places` : pour chaque page, { vue, x, y }, un endroit tout blanc de la page telle qu'on la voit. Un lecteur dessine parfois un
 * point même sans longueur : sans `x`, il n'y en a pas, et rien n'est tracé.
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
  const traits = points(ref).flatMap(([x, y]) => [moveTo(x, y), lineTo(x, y)])
  for (const [n, page] of doc.getPages().entries()) {
    const { vue, x, y } = places[n] ?? {}
    ajouter(page, pushGraphicsState(), ...(x === undefined ? [...traits, endPath()] : [concatTransformationMatrix(...inverser(vue)), concatTransformationMatrix(1, 0, 0, 1, x, y), setStrokingGrayscaleColor(1), setLineWidth(0.01), setLineCap(0), ...traits, stroke()]), popGraphicsState())
  }
}

const latin = (o) => { let t = ''; for (let i = 0; i < o.length; i += 32768) t += String.fromCharCode(...o.subarray(i, i + 32768)); return t }
/** Cinq points sans longueur de suite : « x y m x y l ». Bornés de partout : un contenu de plusieurs mégaoctets se lit d'un trait. */
const POINTS = (() => { const n = String.raw`(-?(?:\d{1,6}(?:\.\d{0,8})?|\.\d{1,8}))`, b = String.raw`\s{1,4}`; return new RegExp(String.raw`(?<![\d.\-])${[1, 3, 5, 7, 9].map((i) => `${n}${b}${n}${b}m${b}\\${i}${b}\\${i + 1}${b}l${b}(?:S${b})?`).join('')}`, 'g') })()
/** Les dix chiffres que disent ces cinq points, lus dans leur propre repère ; null si ce n'est pas nous qui les avons mis. */
function lirePoints(v) {
  const [x0, y0, x1, y1, x2, y2] = v, [a, b, c, d] = [x1 - x0, y1 - y0, x2 - x0, y2 - y0], aire = a * d - b * c
  const n = [6, 8].flatMap((i) => { const x = v[i] - x0, y = v[i + 1] - y0; return [(x * d - y * c) / aire, (a * y - b * x) / aire] }).map((u) => u * 1200 - 100)
  if (!n.every((u) => Math.abs(u - Math.round(u)) < 0.35 && u > -0.5 && u < 999.5)) return null
  const t = n.map((u) => String(Math.round(u)).padStart(3, '0')).join(''), ref = t.slice(0, 10)
  return t.slice(10) === controle(ref) ? ref : null
}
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
