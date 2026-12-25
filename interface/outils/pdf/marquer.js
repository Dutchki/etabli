// Ce qui distingue un exemplaire d'un autre, dans le fichier même : la petite marque sur chaque page, une référence cachée,
// la place d'une signature. Sans écran : l'ouvrier (travail.js) et les essais s'en servent.
//
// La référence cachée est à trois endroits, parce que chaque outil en efface un autre :
//   - l'identité du fichier (« ID », à la fin), que tout PDF peut avoir, et que personne ne regarde ;
//   - ses métadonnées (XMP), dans les champs prévus pour distinguer deux versions d'un document ;
//   - chaque page : un trait de longueur nulle, sans encre. Il suit la page si on la réunit à d'autres.

import { BLANC, HAUTEUR, LARGEUR, dessin } from '../../coffre/marque.js'
import {
  PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFStream, PDFString,
  appendBezierCurve, concatTransformationMatrix, decodePDFRawStream, endPath, fill, lineTo, moveTo, popGraphicsState, pushGraphicsState,
  rectangle, setFillingGrayscaleColor, setLineCap, setLineJoin, setLineWidth, setStrokingGrayscaleColor, stroke,
} from '../../moteur-pdf/pdf-lib.min.mjs'
import { inverser } from './objets.js'

const N = (nom) => PDFName.of(nom)

// ---------- la marque imprimée ----------
/**
 * @param {{ page: number, x: number, y: number, vue: number[], fond: boolean }[]} places
 *   `x`, `y` : son coin haut gauche sur la page telle qu'on la voit, en points ; `vue` : la matrice de PDF.js, de la page vers l'écran
 */
export function poserMarques(doc, ref, places) {
  const { carres, traits, trait } = dessin(ref)
  for (const { page, x, y, vue, fond } of places) {
    const ordres = [pushGraphicsState(), concatTransformationMatrix(...inverser(vue)), concatTransformationMatrix(1, 0, 0, 1, x, y)]
    if (fond) ordres.push(setFillingGrayscaleColor(1), rectangle(-BLANC, -BLANC, LARGEUR + 2 * BLANC, HAUTEUR + 2 * BLANC), fill())
    // Tout le carré d'un seul trait de remplissage : aucun fil blanc entre deux cases.
    ordres.push(setFillingGrayscaleColor(0), ...carres.map((r) => rectangle(...r)), fill(), setStrokingGrayscaleColor(0), setLineWidth(trait), setLineCap(1), setLineJoin(1))
    for (const [o, v] of traits) ordres.push({ M: moveTo, L: lineTo, C: appendBezierCurve }[o](...v))
    doc.getPage(page).pushOperators(...ordres, stroke(), popGraphicsState())
  }
}

// ---------- la référence cachée ----------
const xml = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[\u0000-\u0008\u000b-\u001f]/g, '')
const heure = (d) => `${d.toISOString().slice(0, 19)}Z`
/** `numero` : un UUID au hasard, gardé dans le coffre avec la référence. */
export function cacher(doc, { ref, numero, quand = new Date() }) {
  const id = PDFHexString.of(numero.replaceAll('-', '').toUpperCase()), titre = doc.getTitle() ?? ''
  doc.context.trailerInfo.ID = doc.context.obj([id, id])
  const texte = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/">
<dc:format>application/pdf</dc:format>${titre ? `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xml(titre)}</rdf:li></rdf:Alt></dc:title>` : ''}
<xmp:ModifyDate>${heure(quand)}</xmp:ModifyDate><pdf:Producer>${xml(doc.getProducer() ?? '')}</pdf:Producer>
<xmpMM:DocumentID>uuid:${numero}</xmpMM:DocumentID><xmpMM:InstanceID>uuid:${numero}</xmpMM:InstanceID>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`
  const octets = new TextEncoder().encode(texte)
  doc.catalog.set(N('Metadata'), doc.context.register(PDFRawStream.of(doc.context.obj({ Type: 'Metadata', Subtype: 'XML', Length: octets.length }), octets)))
  const [x, y] = [ref.slice(0, 5), ref.slice(5)].map((t) => +`0.${t}`)
  for (const page of doc.getPages()) page.pushOperators(pushGraphicsState(), moveTo(x, y), lineTo(x, y), endPath(), popGraphicsState())
}

const latin = (o) => { let t = ''; for (let i = 0; i < o.length; i += 32768) t += String.fromCharCode(...o.subarray(i, i + 32768)); return t }
const TRAIT = /(?<![\d.])0?(\.\d{1,5})0*\s+0?(\.\d{1,5})0*\s+m\s+0?(\.\d{1,5})0*\s+0?(\.\d{1,5})0*\s+l\s+n(?![\w*])/g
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
    else for (const [, a, b, c, d] of t.matchAll(TRAIT)) if (a === c && b === d) refs.add([a, b].map((v) => v.slice(1).padEnd(5, '0')).join(''))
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
