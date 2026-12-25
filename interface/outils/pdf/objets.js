// Ce qu'on fait aux objets d'un PDF une fois ses pages réunies : figer les réponses, poser une couche,
// remettre les calques, mesurer les images. Sans écran : l'ouvrier (travail.js) et les essais s'en servent.

import {
  PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFOperator, PDFRawStream, PDFRef, PDFStream, PDFString,
  concatTransformationMatrix, decodePDFRawStream, degrees, drawObject, popGraphicsState, pushGraphicsState,
} from '../../moteur-pdf/pdf-lib.min.mjs'

const N = (nom) => PDFName.of(nom)
const n = (o) => (o instanceof PDFNumber ? o.asNumber() : 0)
const nombres = (a) => (a instanceof PDFArray ? Array.from({ length: a.size() }, (_, i) => n(a.lookup(i))) : null)
const textePdf = (o) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '')
const est = (o, nom) => o instanceof PDFName && o === N(nom)
export const A4 = [595.28, 841.89]

/**
 * Un PDF, prêt à changer. Deux choses que pdf-lib laisse de travers se redressent ici :
 *   - un objet remplacé depuis garde parfois son ancien état, sous le même numéro : les deux ensemble fausseraient l'index ;
 *   - un flux qui finit par un retour chariot ou un saut de ligne le perd, pris pour une fin de ligne. Sa longueur annoncée le dit.
 */
export async function ouvrirPdf(octets) {
  const doc = await PDFDocument.load(octets, { updateMetadata: false, throwOnInvalidObject: false }), { context } = doc, connus = new Map(), courts = new Map()
  for (const [ref, o] of context.enumerateIndirectObjects()) {
    const autre = connus.get(ref.objectNumber), [garde, part] = autre?.generationNumber > ref.generationNumber ? [autre, ref] : [ref, autre]
    if (part && part !== context.trailerInfo.Root) context.delete(part)
    connus.set(ref.objectNumber, garde)
    const manque = o instanceof PDFRawStream ? n(o.dict.lookup(N('Length'))) - o.contents.length : 0
    if (manque === 1 || manque === 2) courts.set(`${ref.objectNumber} ${ref.generationNumber}`, { flux: o, long: o.contents.length + manque })
  }
  if (courts.size) finirFlux(octets, courts)
  return doc
}
/** Rend à ces flux (« 12 0 » → { flux, long }) la fin qu'ils ont dans le fichier. */
function finirFlux(o, courts) {
  const vide = (c) => c === 32 || (c > 8 && c < 14), nombre = (i) => { while (vide(o[i])) i--; const fin = i; while (o[i] > 47 && o[i] < 58) i--; return [String.fromCharCode(...o.subarray(i + 1, fin + 1)), i] }
  const mot = (i, m) => [...m].every((c, k) => o[i + k] === c.charCodeAt(0))
  for (let i = o.indexOf(98); i >= 0 && courts.size; i = o.indexOf(98, i + 1)) {
    if (!mot(i - 1, 'obj')) continue
    const [generation, la] = nombre(i - 2), cle = `${nombre(la)[0]} ${generation}`, court = courts.get(cle)
    // Le même numéro sert parfois à plusieurs états d'un objet : le bon est celui qui commence comme ce qu'on a lu.
    for (let j = o.indexOf(115, i), essais = 0; court && j >= 0 && essais < 9; j = o.indexOf(115, j + 1)) {
      if (!mot(j, 'stream')) continue
      essais++
      let debut = j + 6
      if (mot(debut, ' \r\n')) debut++
      debut += mot(debut, '\r\n') ? 2 : o[debut] === 13 || o[debut] === 10 ? 1 : 0
      const entier = o.slice(debut, debut + court.long), { contents } = court.flux
      if (!entier.every((x, k) => (k < contents.length ? x === contents[k] : x === 10 || x === 13))) continue
      court.flux.contents = entier
      courts.delete(cle)
      break
    }
  }
}
export const enregistrerPdf = (doc) => doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false, objectsPerTick: 500 })

/** Une page blanche minuscule : réunie avec les autres, elle oblige PDF.js à rendre un fichier neuf, sans mot de passe. */
export async function pageVide() {
  const doc = await PDFDocument.create({ updateMetadata: false })
  doc.addPage([10, 10])
  return doc.save()
}

export function retirerDernierePage(doc) {
  const i = doc.getPageCount() - 1, { ref } = doc.getPage(i)
  doc.removePage(i)
  doc.context.delete(ref)
}

export function tournerPage(page, degres) { if (degres) page.setRotation(degrees((((page.getRotation().angle + degres) % 360) + 360) % 360)) }

// ---------- les matrices : [a, b, c, d, e, f] ----------
/** `m` d'abord, puis `p`. */
export const multiplier = (m, p) => [m[0] * p[0] + m[1] * p[2], m[0] * p[1] + m[1] * p[3], m[2] * p[0] + m[3] * p[2], m[2] * p[1] + m[3] * p[3], m[4] * p[0] + m[5] * p[2] + p[4], m[4] * p[1] + m[5] * p[3] + p[5]]
export function inverser([a, b, c, d, e, f]) {
  const k = a * d - b * c
  return [d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k]
}

// ---------- figer les réponses ----------
function herite(dict, cle) {
  for (let d = dict, i = 0; d && i < 20; d = d.lookupMaybe(N('Parent'), PDFDict), i++) { const v = d.lookup(N(cle)); if (v !== undefined) return v }
  return undefined
}

/** L'apparence d'un champ : son dessin, dans l'état où il est (une case cochée ou non). */
function apparence(annot) {
  const ap = annot.lookup(N('AP'))
  if (!(ap instanceof PDFDict)) return null
  let ref = ap.get(N('N')), forme = ap.lookup(N('N'))
  if (forme instanceof PDFDict) {
    const etat = annot.lookup(N('AS'))
    if (!(etat instanceof PDFName)) return null
    ref = forme.get(etat)
    forme = forme.lookup(etat)
  }
  return ref instanceof PDFRef && forme instanceof PDFStream ? { ref, forme } : null
}

const estChamp = (a) => a instanceof PDFDict && est(a.lookup(N('Subtype')), 'Widget')
/** Caché, ou un bouton qui ne s'imprime pas. */
function invisible(a) {
  const drapeaux = n(a.lookup(N('F')))
  return !!(drapeaux & 2 || drapeaux & 32 || (est(herite(a, 'FT'), 'Btn') && n(herite(a, 'Ff')) & 65536 && !(drapeaux & 4)))
}

/**
 * Les réponses que personne n'a dessinées. PDF.js laisse ce soin au lecteur quand la police du formulaire n'a pas une
 * des lettres (« Łukasz »), ou quand le formulaire le demande : beaucoup de lecteurs montrent alors une case vide.
 * Établi les dessine lui-même, avec ce qui est posé sur les pages (poses.js).
 */
export function reponsesADessiner(doc) {
  const form = doc.catalog.lookup(N('AcroForm')), liste = []
  doc.getPages().forEach((p, page) => {
    const annots = p.node.Annots()
    for (let i = 0; i < (annots?.size() ?? 0); i++) {
      const a = annots.lookup(i), r = estChamp(a) && !invisible(a) && !apparence(a) && reponse(a, form instanceof PDFDict ? form : null)
      if (r) liste.push({ page, angle: quart(p.getRotation().angle - n(a.lookupMaybe(N('MK'), PDFDict)?.lookup(N('R')))), ...r })
    }
  })
  return liste
}
const quart = (d) => ((Math.round(d / 90) * 90) % 360 + 360) % 360
/** Ce qui est répondu, et comment l'écrire. null : rien. */
function reponse(a, form) {
  const rect = nombres(a.lookup(N('Rect'))), genre = herite(a, 'FT'), sorte = n(herite(a, 'Ff')), v = herite(a, 'V')
  if (rect?.length !== 4) return null
  const r = { rect, texte: '', align: n(herite(a, 'Q') ?? form?.lookup(N('Q'))), multi: false, cases: 0 }
  if (est(genre, 'Tx') && !(sorte & 8192)) Object.assign(r, { texte: textePdf(v), multi: !!(sorte & 4096), cases: sorte & 16777216 ? n(herite(a, 'MaxLen')) : 0 })
  else if (est(genre, 'Ch')) {
    const options = herite(a, 'Opt'), noms = new Map()
    if (options instanceof PDFArray) for (let i = 0; i < options.size(); i++) { const o = options.lookup(i); if (o instanceof PDFArray) noms.set(textePdf(o.lookup(0)), textePdf(o.lookup(1))) }
    const choix = (v instanceof PDFArray ? Array.from({ length: v.size() }, (_, i) => v.lookup(i)) : [v]).map(textePdf)
    Object.assign(r, { texte: choix.map((x) => noms.get(x) ?? x).join('\n'), multi: !(sorte & 131072) })
  } else if (est(genre, 'Btn') && !(sorte & 65536)) {
    const etat = a.lookup(N('AS'))
    if (etat instanceof PDFName && !est(etat, 'Off')) Object.assign(r, { texte: '×', align: 1, croix: true })
  }
  if (!r.texte.trim()) return null
  const da = textePdf(herite(a, 'DA') ?? form?.lookup(N('DA')))
  const encre = /([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+rg/.exec(da)?.slice(1, 4) ?? Array(3).fill(/([\d.]+)\s+g(?![a-z])/.exec(da)?.[1] ?? 0)
  return { ...r, taille: +(/([\d.]+)\s+Tf/.exec(da)?.[1] ?? 0), encre: encre.map((x) => Math.round(Math.min(1, +x || 0) * 255)) }
}

/** Dessine chaque champ de formulaire dans sa page, puis retire le formulaire : plus rien ne s'y modifie. */
export function aplatir(doc) {
  const { context, catalog } = doc
  for (const page of doc.getPages()) {
    const annots = page.node.Annots()
    if (!annots) continue
    const gardees = [], dessins = []
    for (let i = 0; i < annots.size(); i++) {
      const ref = annots.get(i), a = annots.lookup(i)
      if (!estChamp(a)) { gardees.push(ref); continue }
      const vue = !invisible(a) && apparence(a), rect = nombres(a.lookup(N('Rect')))
      if (!vue) continue // rien à voir, ou une réponse déjà dessinée : reponsesADessiner
      const { forme } = vue, boite = nombres(forme.dict.lookup(N('BBox'))), m = nombres(forme.dict.lookup(N('Matrix'))) ?? [1, 0, 0, 1, 0, 0]
      if (!boite || !rect) continue
      const coins = [[0, 1], [2, 1], [0, 3], [2, 3]].map(([x, y]) => [m[0] * boite[x] + m[2] * boite[y] + m[4], m[1] * boite[x] + m[3] * boite[y] + m[5]])
      const [x0, x1] = [Math.min(...coins.map((c) => c[0])), Math.max(...coins.map((c) => c[0]))], [y0, y1] = [Math.min(...coins.map((c) => c[1])), Math.max(...coins.map((c) => c[1]))]
      const [rx, ry] = [Math.min(rect[0], rect[2]), Math.min(rect[1], rect[3])], l = Math.abs(rect[2] - rect[0]), h = Math.abs(rect[3] - rect[1])
      if (!(x1 > x0) || !(y1 > y0) || !l || !h) continue
      const sx = l / (x1 - x0), sy = h / (y1 - y0)
      forme.dict.set(N('Type'), N('XObject'))
      forme.dict.set(N('Subtype'), N('Form'))
      dessins.push({ ref: vue.ref, m: [sx, 0, 0, sy, rx - x0 * sx, ry - y0 * sy] })
    }
    for (const { ref, m } of dessins) dessinerForme(page, ref, m)
    if (gardees.length) page.node.set(N('Annots'), context.obj(gardees))
    else page.node.delete(N('Annots'))
  }
  catalog.delete(N('AcroForm'))
}

/** Un formulaire qui reste à remplir : le lecteur doit dessiner lui-même les réponses qui n'ont pas de dessin. */
export function demanderDessins(doc) {
  const form = doc.catalog.lookup(N('AcroForm'))
  if (form instanceof PDFDict && reponsesADessiner(doc).length) form.set(N('NeedAppearances'), doc.context.obj(true))
}

function dessinerForme(page, ref, m) {
  const nom = page.node.newXObject('Etabli', ref)
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...m), drawObject(nom), popGraphicsState())
}

// ---------- une couche par-dessus une page ----------
/**
 * Pose sur chaque page ce qui a été écrit dessus : une page d'un autre PDF, faite par Chromium.
 * @param {{ page: number, couche: number, l: number, h: number, vue: number[] }[]} places
 *   `l`, `h` : la page à l'écran, en points ; `vue` : la matrice de PDF.js, de la page vers l'écran
 */
export async function poserCouches(doc, octets, places) {
  if (!places.length) return
  const couches = await ouvrirPdf(octets)
  const feuilles = couches.getPages(), haut = feuilles[0].getHeight()
  const formes = await doc.embedPages(places.map((p) => feuilles[p.couche]), places.map((p) => ({ left: 0, right: p.l, bottom: haut - p.h, top: haut })), places.map(() => [1, 0, 0, 1, 0, 0]))
  for (const [i, { page, vue }] of places.entries()) {
    const [a, b, c, d, e, f] = inverser(vue)
    dessinerForme(doc.getPage(page), formes[i].ref, [a, b, -c, -d, c * haut + e, d * haut + f])
  }
  for (const f of formes) await f.embed()
}

// ---------- les calques ----------
/** Les calques qu'une page emploie : dans ses ressources, dans les dessins qu'elle contient, dans ses annotations. */
function calquesDe(page) {
  const { context } = page.doc, trouves = new Map(), vus = new Set()
  const noter = (ref) => {
    const o = context.lookup(ref)
    if (!(o instanceof PDFDict)) return
    if (est(o.lookup(N('Type')), 'OCG') && ref instanceof PDFRef) trouves.set(ref.toString(), ref)
    const plus = o.get(N('OCGs'))
    if (plus instanceof PDFRef) noter(plus)
    const liste = o.lookup(N('OCGs'))
    if (liste instanceof PDFArray) for (let i = 0; i < liste.size(); i++) noter(liste.get(i))
  }
  const ressources = (r) => {
    if (!(r instanceof PDFDict) || vus.has(r)) return
    vus.add(r)
    const p = r.lookup(N('Properties')), x = r.lookup(N('XObject'))
    if (p instanceof PDFDict) for (const cle of p.keys()) noter(p.get(cle))
    if (x instanceof PDFDict) for (const cle of x.keys()) {
      const o = x.lookup(cle)
      if (!(o instanceof PDFStream)) continue
      if (o.dict.has(N('OC'))) noter(o.dict.get(N('OC')))
      ressources(o.dict.lookup(N('Resources')))
    }
  }
  ressources(page.node.Resources())
  const annots = page.node.Annots()
  for (let i = 0; i < (annots?.size() ?? 0); i++) { const a = annots.lookup(i); if (a instanceof PDFDict && a.has(N('OC'))) noter(a.get(N('OC'))) }
  return [...trouves.values()]
}

/** Un calque masqué dans le fichier d'origine doit le rester : réunir des pages oublie lesquels l'étaient. */
export function poserCalques(doc, parPage) {
  const tous = new Map()
  doc.getPages().forEach((page, i) => {
    if (!parPage[i]?.length) return
    for (const ref of calquesDe(page)) {
      const nom = textePdf(doc.context.lookup(ref).lookup(N('Name'))), memes = parPage[i].filter((g) => g.nom === nom)
      tous.set(ref.toString(), { ref, cache: memes.length > 0 && memes.every((g) => !g.visible) })
    }
  })
  if (!tous.size) return
  const l = [...tous.values()]
  doc.catalog.set(N('OCProperties'), doc.context.obj({ OCGs: l.map((x) => x.ref), D: { Order: l.map((x) => x.ref), OFF: l.filter((x) => x.cache).map((x) => x.ref) } }))
}

// ---------- lire ce que dessine une page ----------
const BLANC = new Set([0, 9, 10, 12, 13, 32]), COUPE = new Set([...BLANC, 40, 41, 60, 62, 91, 93, 123, 125, 47, 37])

/** Les ordres d'un contenu de page : [nom, nombres et noms donnés]. Les textes sont passés, et les points des images écrites sur place (EI). */
export function* ordres(o) {
  let i = 0, donnes = [], surPlace = false
  const chaine = () => { for (let p = 1; ++i < o.length && p;) { if (o[i] === 92) i++; else if (o[i] === 40) p++; else if (o[i] === 41) p-- } i++ }
  while (i < o.length) {
    const c = o[i]
    if (BLANC.has(c) || c === 91 || c === 93 || c === 123 || c === 125 || c === 62) { i++; continue }
    if (c === 37) { while (i < o.length && o[i] !== 10 && o[i] !== 13) i++; continue }
    if (c === 40) { chaine(); continue }
    if (c === 60) { if (o[i + 1] === 60) { i += 2; continue } while (i < o.length && o[i] !== 62) i++; i++; continue }
    const debut = i++
    while (i < o.length && !COUPE.has(o[i])) i++
    let mot = ''
    for (let k = debut; k < i; k++) mot += String.fromCharCode(o[k])
    if (c === 47) { donnes.push(mot.slice(1).replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))); continue }
    if (/^[-+.\d]/.test(mot)) { donnes.push(parseFloat(mot) || 0); continue }
    if (mot === 'true' || mot === 'false' || mot === 'null') { donnes.push(mot); continue }
    if (mot === 'BI') { donnes = []; surPlace = true; continue }
    if (mot === 'ID' && surPlace) {
      // Une image dans le texte même de la page : on passe ses points, jusqu'à sa fin. Ce qu'elle a dit d'elle (W, 12, H, 8…) reste.
      while (i < o.length && !(o[i] === 69 && o[i + 1] === 73 && BLANC.has(o[i - 1]) && (i + 2 >= o.length || BLANC.has(o[i + 2])))) i++
      i += 2
      mot = 'EI'
      surPlace = false
    }
    yield [mot, donnes]
    donnes = []
  }
}

export const contenu = (flux) => (flux instanceof PDFRawStream ? decodePDFRawStream(flux).decode() : flux.getUnencodedContents?.() ?? flux.getContents())
export function contenuPage(page) {
  const c = page.node.Contents()
  if (!c) return new Uint8Array()
  const flux = c instanceof PDFArray ? Array.from({ length: c.size() }, (_, i) => c.lookup(i)).filter((x) => x instanceof PDFStream) : [c]
  const morceaux = flux.map(contenu), total = new Uint8Array(morceaux.reduce((t, m) => t + m.length + 1, 0))
  let place = 0
  for (const m of morceaux) { total.set(m, place); place += m.length; total[place++] = 10 }
  return total
}

/** Chaque image, avec la plus grande taille à laquelle elle est dessinée, en points : Map « 12 0 R » → { ref, l, h }. */
export function mesurerImages(doc) {
  const { context } = doc, images = new Map()
  let dessins = 1e5 // des dessins dans des dessins, à l'infini : on n'en ouvre pas plus
  const noter = (ref, l, h) => { const cle = ref.toString(), x = images.get(cle) ?? { ref, l: 0, h: 0 }; x.l = Math.max(x.l, l); x.h = Math.max(x.h, h); images.set(cle, x) }
  const parcourir = (octets, ressources, m, profondeur) => {
    const pile = [], objets = ressources?.lookup(N('XObject'))
    for (const [ordre, donnes] of ordres(octets)) {
      if (ordre === 'q') pile.push(m)
      else if (ordre === 'Q') m = pile.pop() ?? m
      else if (ordre === 'cm' && donnes.length >= 6) m = multiplier(donnes.slice(-6), m)
      else if (ordre === 'Do' && objets instanceof PDFDict) {
        const cle = N(String(donnes.at(-1))), ref = objets.get(cle), x = objets.lookup(cle)
        if (!(ref instanceof PDFRef) || !(x instanceof PDFStream)) continue
        if (est(x.dict.lookup(N('Subtype')), 'Image')) noter(ref, Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3]))
        else if (profondeur < 10 && dessins-- > 0) { const r = x.dict.lookup(N('Resources')); parcourir(contenu(x), r instanceof PDFDict ? r : ressources, multiplier(nombres(x.dict.lookup(N('Matrix'))) ?? [1, 0, 0, 1, 0, 0], m), profondeur + 1) }
      }
    }
  }
  for (const page of doc.getPages()) try { parcourir(contenuPage(page), page.node.Resources(), [1, 0, 0, 1, 0, 0], 0) } catch { /* un contenu illisible : ses images seront comptées à la taille d'une page */ }
  for (const [ref, o] of context.enumerateIndirectObjects()) if (o instanceof PDFRawStream && est(o.dict.lookup(N('Subtype')), 'Image') && !images.has(ref.toString())) images.set(ref.toString(), { ref, l: A4[0], h: A4[1], jamais: true })
  return images
}

// ---------- les images ----------
/** L'espace de couleurs : combien de composantes, et la palette s'il y en a une. null : trop particulier pour y toucher. */
function espace(o, c) {
  const nom = c instanceof PDFName ? c.asString().slice(1) : ''
  if (/^(DeviceRGB|RGB|CalRGB)$/.test(nom)) return { n: 3 }
  if (/^(DeviceGray|G|CalGray)$/.test(nom)) return { n: 1 }
  if (!(c instanceof PDFArray)) return null
  const sorte = c.lookup(0)
  if (est(sorte, 'CalRGB')) return { n: 3 }
  if (est(sorte, 'CalGray')) return { n: 1 }
  if (est(sorte, 'ICCBased')) { const k = c.lookup(1); const comp = k instanceof PDFStream ? n(k.dict.lookup(N('N'))) : 0; return comp === 1 || comp === 3 ? { n: comp } : null }
  if (est(sorte, 'Indexed') || est(sorte, 'I')) {
    const base = espace(o, c.lookup(1)), t = c.lookup(3)
    if (!base || base.palette) return null
    return { n: 1, palette: { n: base.n, octets: t instanceof PDFStream ? contenu(t) : t?.asBytes?.() ?? new Uint8Array() } }
  }
  return null
}

/** Ce qu'il faut savoir d'une image pour la refaire plus légère ; null si on n'y touche pas. */
export function decrireImage(flux) {
  const d = flux.dict, l = n(d.lookup(N('Width'))), h = n(d.lookup(N('Height')))
  if (!l || !h || d.has(N('Mask')) && d.lookup(N('Mask')) instanceof PDFArray) return null
  if (String(d.lookup(N('ImageMask'))) === 'true') return null
  const f = d.lookup(N('Filter')), filtres = (f instanceof PDFArray ? Array.from({ length: f.size() }, (_, i) => f.lookup(i)) : f ? [f] : []).map((x) => x.asString().slice(1))
  const decode = nombres(d.lookup(N('Decode')))
  if (decode && decode.some((v, i) => v !== i % 2)) return null
  const e = espace(flux, d.lookup(N('ColorSpace')))
  const commun = { l, h, poids: flux.contents.length, avecMasque: d.has(N('SMask')) }
  if (filtres.at(-1) === 'DCTDecode' || filtres.at(-1) === 'DCT') return e && !e.palette ? { ...commun, jpeg: true, avant: filtres.length > 1, n: e.n } : null
  if (!e || n(d.lookup(N('BitsPerComponent'))) !== 8 || filtres.some((x) => !/^(FlateDecode|Fl|LZWDecode|LZW|ASCII85Decode|A85|ASCIIHexDecode|AHx|RunLengthDecode|RL)$/.test(x))) return null
  return { ...commun, jpeg: false, ...e }
}

/** Les octets d'une image JPEG, même rangée dans une autre compression. */
export function octetsJpeg(flux) {
  const f = flux.dict.lookup(N('Filter'))
  if (!(f instanceof PDFArray) || f.size() < 2) return flux.contents
  const d = flux.dict.clone()
  d.set(N('Filter'), d.context.obj(Array.from({ length: f.size() - 1 }, (_, i) => f.lookup(i))))
  d.delete(N('DecodeParms'))
  return decodePDFRawStream(PDFRawStream.of(d, flux.contents)).decode()
}

/** Les points d'une image sans perte, en RVBA. */
export function points(flux, { l, h, n: comp, palette }) {
  let p = flux.dict.lookup(N('DecodeParms')) ?? flux.dict.lookup(N('DP'))
  if (p instanceof PDFArray) p = p.lookup(p.size() - 1)
  const lire = (cle, defaut) => (p instanceof PDFDict && p.has(N(cle)) ? n(p.lookup(N(cle))) : defaut)
  const brut = sansPredicteur(decodePDFRawStream(flux).decode(), { predicteur: lire('Predictor', 1), composantes: lire('Colors', 1), bits: lire('BitsPerComponent', 8), colonnes: lire('Columns', 1) })
  if (brut.length < l * h * comp) return null
  const r = new Uint8ClampedArray(l * h * 4)
  for (let i = 0, j = 0; i < l * h; i++, j += 4) {
    let a, b, c
    if (palette) { const k = brut[i] * palette.n; a = palette.octets[k] ?? 0; b = palette.n === 3 ? palette.octets[k + 1] ?? 0 : a; c = palette.n === 3 ? palette.octets[k + 2] ?? 0 : a }
    else if (comp === 3) { a = brut[i * 3]; b = brut[i * 3 + 1]; c = brut[i * 3 + 2] }
    else a = b = c = brut[i]
    r[j] = a; r[j + 1] = b; r[j + 2] = c; r[j + 3] = 255
  }
  return r
}

/** Défait la préparation d'une image avant sa compression (norme PDF, 7.4.4.4). */
export function sansPredicteur(o, { predicteur = 1, composantes = 1, bits = 8, colonnes = 1 }) {
  if (predicteur < 2 || bits !== 8) return o
  const pas = composantes, ligne = colonnes * composantes
  if (predicteur === 2) {
    const r = o.slice()
    for (let i = 0; i < r.length; i++) if (i % ligne >= pas) r[i] = (r[i] + r[i - pas]) & 255
    return r
  }
  const lignes = Math.floor((o.length + ligne) / (ligne + 1)), r = new Uint8Array(lignes * ligne)
  for (let y = 0; y < lignes; y++) {
    const sorte = o[y * (ligne + 1)], de = y * (ligne + 1) + 1, vers = y * ligne
    for (let x = 0; x < ligne; x++) {
      const a = x >= pas ? r[vers + x - pas] : 0, b = y ? r[vers + x - ligne] : 0, c = x >= pas && y ? r[vers + x - ligne - pas] : 0
      let plus = 0
      if (sorte === 1) plus = a
      else if (sorte === 2) plus = b
      else if (sorte === 3) plus = (a + b) >> 1
      else if (sorte === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); plus = pa <= pb && pa <= pc ? a : pb <= pc ? b : c }
      r[vers + x] = ((o[de + x] ?? 0) + plus) & 255
    }
  }
  return r
}

/** Met une image JPEG à la place d'une autre, sous la même référence. Une image refaite est toujours en trois couleurs. */
export function remplacerParJpeg(doc, ref, octets, l, h) {
  const d = doc.context.lookup(ref).dict.clone()
  for (const cle of ['DecodeParms', 'DP', 'F', 'FFilter', 'Decode', 'Metadata', 'Intent']) d.delete(N(cle))
  // En couleurs, l'espace d'origine reste : les nombres n'ont pas changé de sens.
  const e = espace(null, d.lookup(N('ColorSpace')))
  if (!e || e.n !== 3 || e.palette) d.set(N('ColorSpace'), N('DeviceRGB'))
  d.set(N('Width'), PDFNumber.of(l))
  d.set(N('Height'), PDFNumber.of(h))
  d.set(N('BitsPerComponent'), PDFNumber.of(8))
  d.set(N('Filter'), N('DCTDecode'))
  d.set(N('Length'), PDFNumber.of(octets.length))
  doc.context.assign(ref, PDFRawStream.of(d, octets))
}

// ---------- une photo devient une page ----------
/** Ce que dit l'en-tête d'un JPEG : le sens dans lequel la photo a été prise, et le profil de ses couleurs. */
export function lireJpeg(o) {
  const vue = new DataView(o.buffer, o.byteOffset, o.byteLength), morceaux = [o.subarray(0, 2)], icc = []
  let sens = 1, i = 2
  while (i + 4 <= o.length && o[i] === 0xff && o[i + 1] !== 0xda) {
    if (o[i + 1] === 0xff) { i++; continue }
    const marque = o[i + 1], fin = i + 2 + vue.getUint16(i + 2), corps = o.subarray(i + 4, fin)
    const debut = String.fromCharCode(...corps.subarray(0, 12))
    if (marque === 0xe1 && debut.startsWith('Exif\0\0')) sens = sensExif(corps.subarray(6)) || sens
    if (marque === 0xe2 && debut.startsWith('ICC_PROFILE\0')) icc.push([corps[12], corps.subarray(14)])
    // Le lieu, l'heure et l'appareil restent chez vous : seuls les réglages utiles au dessin sont gardés.
    if (!(marque >= 0xe1 && marque <= 0xef && marque !== 0xee) && marque !== 0xfe) morceaux.push(o.subarray(i, fin))
    i = fin
  }
  morceaux.push(o.subarray(i))
  return { sens, octets: reunir(morceaux), profil: icc.length ? reunir(icc.sort((a, b) => a[0] - b[0]).map((x) => x[1])) : null }
}
function sensExif(t) {
  const v = new DataView(t.buffer, t.byteOffset, t.byteLength), petit = t[0] === 0x49
  try {
    const d = v.getUint32(4, petit), nb = v.getUint16(d, petit)
    for (let k = 0; k < nb; k++) { const e = d + 2 + k * 12; if (v.getUint16(e, petit) === 0x112) { const s = v.getUint16(e + 8, petit); return s >= 1 && s <= 8 ? s : 1 } }
  } catch { /* en-tête abîmé : la photo telle quelle */ }
  return 1
}
export function reunir(morceaux) {
  const r = new Uint8Array(morceaux.reduce((t, m) => t + m.length, 0))
  let p = 0
  for (const m of morceaux) { r.set(m, p); p += m.length }
  return r
}

/** Une image seule sur une page A4, droite ou couchée selon elle. À fond perdu si c'est déjà la forme d'une feuille. */
export async function ajouterImage(doc, octets, type) {
  const jpeg = type === 'image/jpeg', lu = jpeg ? lireJpeg(octets) : { sens: 1, octets }
  const image = jpeg ? await doc.embedJpg(lu.octets) : await doc.embedPng(octets)
  await image.embed()
  if (lu.profil) {
    const flux = doc.context.lookup(image.ref), profil = doc.context.stream(lu.profil, { N: 3 })
    if (est(flux.dict.lookup(N('ColorSpace')), 'DeviceRGB')) flux.dict.set(N('ColorSpace'), doc.context.obj([N('ICCBased'), doc.context.register(profil)]))
  }
  const couche = lu.sens >= 5, [li, hi] = couche ? [image.height, image.width] : [image.width, image.height]
  const format = li > hi ? [A4[1], A4[0]] : A4, page = doc.addPage(format)
  const pleine = Math.abs(li / hi / (format[0] / format[1]) - 1) < 0.04, marge = pleine ? 0 : 28
  // Une petite image n'est pas étirée jusqu'à devenir floue.
  const k = Math.min((format[0] - 2 * marge) / li, (format[1] - 2 * marge) / hi, pleine ? Infinity : 0.75), w = li * k, h = hi * k
  const x = (format[0] - w) / 2, y = (format[1] - h) / 2
  const m = { 1: [w, 0, 0, h, x, y], 2: [-w, 0, 0, h, x + w, y], 3: [-w, 0, 0, -h, x + w, y + h], 4: [w, 0, 0, -h, x, y + h], 5: [0, -h, -w, 0, x + w, y + h], 6: [0, -h, w, 0, x, y + h], 7: [0, h, w, 0, x, y], 8: [0, h, -w, 0, x + w, y] }[lu.sens]
  dessinerForme(page, image.ref, m)
  return page
}

/** Des pages qui sont chacune une image, à leur taille exacte. */
export async function pagesImages(images) {
  const doc = await PDFDocument.create({ updateMetadata: false })
  for (const { octets, l, h } of images) { const i = await doc.embedJpg(octets); doc.addPage([l, h]).drawImage(i, { x: 0, y: 0, width: l, height: h }) }
  return enregistrerPdf(doc)
}

/** Plusieurs pages sur une seule feuille A4, l'une sous l'autre : le recto et le verso d'une carte. */
export async function planche(octets) {
  const source = await ouvrirPdf(octets), doc = await PDFDocument.create({ updateMetadata: false }), page = doc.addPage(A4)
  const pages = source.getPages(), marge = 28, entre = 14, place = (A4[1] - 2 * marge - entre * (pages.length - 1)) / pages.length
  // Ce qui est dessiné, sans les marges blanches d'une photo posée au milieu de sa page.
  const cadres = pages.map((p) => cadreUtile(source, p)), formes = await doc.embedPages(pages, cadres.map((c) => ({ left: c[0], bottom: c[1], right: c[2], top: c[3] })), cadres.map(() => [1, 0, 0, 1, 0, 0]))
  pages.forEach((p, i) => {
    const [x0, y0, x1, y1] = cadres[i], angle = ((p.getRotation().angle % 360) + 360) % 360, droite = angle % 180 === 0
    const l = droite ? x1 - x0 : y1 - y0, h = droite ? y1 - y0 : x1 - x0, k = Math.min((A4[0] - 2 * marge) / l, place / h, 1)
    const cx = A4[0] / 2, cy = A4[1] - marge - place * (i + 0.5) - entre * i, a = (-angle * Math.PI) / 180, [cos, sin] = [Math.round(Math.cos(a)), Math.round(Math.sin(a))]
    const m = multiplier([1, 0, 0, 1, -(x0 + x1) / 2, -(y0 + y1) / 2], [k * cos, k * sin, -k * sin, k * cos, cx, cy])
    dessinerForme(page, formes[i].ref, m)
  })
  for (const f of formes) await f.embed()
  return enregistrerPdf(doc)
}
function cadreUtile(doc, page) {
  const { x, y, width, height } = page.getCropBox(), entier = [x, y, x + width, y + height]
  // Une page faite d'une seule image : son cadre est celui de l'image.
  try {
    let m = [1, 0, 0, 1, 0, 0], images = 0, autre = false, cadre = null
    const pile = [], objets = page.node.Resources()?.lookup(N('XObject'))
    for (const [ordre, d] of ordres(contenuPage(page))) {
      if (ordre === 'q') pile.push(m)
      else if (ordre === 'Q') m = pile.pop() ?? m
      else if (ordre === 'cm') m = multiplier(d.slice(-6), m)
      else if (ordre === 'Do' && est(objets?.lookup(N(String(d.at(-1))))?.dict.lookup(N('Subtype')), 'Image')) {
        const xs = [m[4], m[4] + m[0], m[4] + m[2], m[4] + m[0] + m[2]], ys = [m[5], m[5] + m[1], m[5] + m[3], m[5] + m[1] + m[3]]
        cadre = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
        images++
      } else if (!['gs', 'w', 'J', 'j', 'M', 'd', 'ri', 'i', 'cs', 'CS'].includes(ordre)) autre = true
    }
    if (images === 1 && !autre) return [Math.max(cadre[0], x), Math.max(cadre[1], y), Math.min(cadre[2], x + width), Math.min(cadre[3], y + height)]
  } catch { /* la page entière */ }
  return entier
}

export { PDFDocument, PDFName, PDFOperator, PDFRawStream, PDFRef }
