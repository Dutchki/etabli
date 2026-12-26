// Ouvrir, dessiner et remplir un PDF, avec PDF.js, le moteur de Firefox.
// Les programmes qu'un PDF peut contenir ne sont jamais lancés, et ses liens ne mènent nulle part d'ici.

import * as pdfjs from '../../moteur-pdf/pdf.min.mjs'
import { idNeuf } from './donnees.js'

const BASE = new URL('../../moteur-pdf/', import.meta.url).href
pdfjs.GlobalWorkerOptions.workerSrc = `${BASE}pdf.worker.min.mjs`
const OPTIONS = { cMapUrl: `${BASE}cmaps/`, cMapPacked: true, standardFontDataUrl: `${BASE}standard_fonts/`, wasmUrl: `${BASE}wasm/`, iccUrl: `${BASE}iccs/`, useWorkerFetch: true, enableXfa: false, verbosity: 0 }

// ---------- l'ouvrier ----------
let ouvrier = null, numero = 0
const attente = new Map()
/** Demande quelque chose à l'ouvrier (travail.js). `dire` reçoit où il en est. */
export function travailler(action, donnees = {}, dire = () => {}) {
  if (!ouvrier) {
    ouvrier = new Worker(new URL('travail.js', import.meta.url), { type: 'module' })
    ouvrier.addEventListener('message', ({ data }) => {
      const a = attente.get(data.id)
      if (data.etape) return a?.dire(data.etape)
      attente.delete(data.id)
      data.erreur ? a?.refuser(new Error(data.erreur)) : a?.repondre(data.valeur)
    })
    ouvrier.addEventListener('error', (e) => { for (const a of attente.values()) a.refuser(new Error(e.message || 'L’assemblage s’est arrêté.')); attente.clear(); ouvrier = null })
  }
  return new Promise((repondre, refuser) => { attente.set(++numero, { repondre, refuser, dire }); ouvrier.postMessage({ id: numero, action, donnees }) })
}

// ---------- ouvrir ----------
/**
 * Le moteur, dans son propre fil. Un fichier abîmé, ou piégé, peut l'occuper sans fin : `couper` l'arrête, et ce qui l'attendait le
 * sait. Ce qui y était ouvert est à rouvrir dans un autre.
 */
export class Moteur {
  constructor() {
    this.fil = new pdfjs.PDFWorker({ verbosity: 0 })
    this.arret = new Promise((_ok, ko) => { this.dire = ko })
    for (const p of [this.arret, this.fil.promise]) p.catch(() => {}) // coupé avant d'avoir servi : personne n'attendait
  }
  ouvrir(octets, password) { return pdfjs.getDocument({ ...OPTIONS, data: octets.slice(), password, worker: this.fil }).promise }
  couper(code = 'muet') {
    if (commun === this) commun = null
    this.dire(Object.assign(new Error('Ce document ne répond plus : il est peut-être abîmé.'), { code }))
    this.fil.destroy()
  }
  /** Ce que rend `action`, ou une erreur, de code « muet », si le moteur est coupé avant : passé `ms`, s'il y en a, elle le coupe elle-même. */
  async borner(action, ms = 0) {
    const minuteur = ms && setTimeout(() => this.couper(), ms)
    try { return await Promise.race([action(this), this.arret]) } finally { clearTimeout(minuteur) }
  }
}
let commun = null
/** Celui de cette page, où sont les fichiers qu'elle montre. */
export const moteur = () => (commun ??= new Moteur())
export const ouvrir = (octets, password) => moteur().ouvrir(octets, password)
export const fermer = (doc) => doc?.loadingTask.destroy().catch(() => {})

let vide = null
const pageVide = async () => (vide ??= await travailler('vide'))

/** Réunit des pages de plusieurs fichiers, dans l'ordre demandé. Une page blanche reste à la fin : l'ouvrier la retire. */
export async function assembler(groupes, total, m = moteur()) {
  const socle = await m.ouvrir(await pageVide())
  try {
    const r = await socle.extractPages([...groupes, { document: null, ...(total === undefined ? {} : { pageIndices: [total] }) }])
    if (!r) throw new Error('Ces pages n’ont pas pu être réunies.')
    return r
  } finally { fermer(socle) }
}

/**
 * Regarde un fichier qu'on apporte, et le prépare : protégé, abîmé, photo… À la fin, un PDF qui se réunit aux autres. Tout se fait
 * dans un moteur à lui : s'il n'en finit pas, ceux qui sont déjà là n'y perdent rien.
 * @param {{ motDePasse?: (essai: number) => Promise<string | null>, dire?: (texte: string) => void, abandon?: Promise<void> }} o
 *   `motDePasse` : demandé si le fichier est protégé ; `abandon` : on y renonce
 * @returns {Promise<{ source: object, octets: Uint8Array, doc: object } | null>}  null si on renonce
 */
export async function preparer(fichier, { abandon = null, ...o } = {}) {
  const m = new Moteur()
  abandon?.then(() => m.couper('renonce'))
  try {
    const r = await m.borner(() => regarder(m, fichier, o))
    return r && { ...r, doc: await ouvrir(r.octets) }
  } catch (e) { if (e.code === 'renonce') return null; throw e } finally { m.fil.destroy() }
}
async function regarder(m, { nom, octets, type = '', de }, { motDePasse = async () => null, dire = () => {} }) {
  if (!estPdf(octets)) octets = await photo(octets, type, nom)
  let doc = null, secret, essai = 0
  while (!doc) {
    try { doc = await m.ouvrir(octets, secret) } catch (e) {
      if (e.name !== 'PasswordException') throw new Error(`« ${nom} » ne s’ouvre pas : le fichier est abîmé, ou ce n’est pas un PDF.`)
      secret = await motDePasse(essai++)
      if (secret === null) return null
    }
  }
  if (await formulaireAdobe(doc)) throw new Error(`« ${nom} » est un formulaire Adobe (XFA) : seul Adobe Reader sait le remplir. Imprimez-le en PDF depuis Adobe Reader, puis apportez le résultat.`)

  const infos = { protege: secret !== undefined }
  // On essaie tout de suite de le réunir : mieux vaut le savoir maintenant qu'au moment d'envoyer.
  const seul = await assembler([{ document: octets.slice(), password: secret }], undefined, m).then((o) => entier(m, o, doc.numPages + 1)).catch(() => null)
  if (!seul) {
    dire('Ce PDF est abîmé : ses pages sont reprises en images…')
    octets = await enImages(doc).catch(() => { throw new Error(`« ${nom} » est trop abîmé : ses pages ne se lisent pas.`) })
    infos.enImages = true
    doc = await m.ouvrir(octets)
  } else if (infos.protege) {
    octets = await travailler('sansLaDerniere', { octets: seul, calques: await calques(doc) })
    doc = await m.ouvrir(octets)
  }
  const [champs, calculs, signatures, texte] = await Promise.all([doc.getFieldObjects().catch(() => null), doc.getCalculationOrderIds().catch(() => null), signeur(doc), lireTexte(doc)])
  const modifiables = [...champs?.values() ?? []].flat().filter((c) => ['text', 'checkbox', 'radiobutton', 'combobox', 'listbox'].includes(c.type))
  const source = {
    id: idNeuf(), nom, pages: doc.numPages, taille: octets.length, texte,
    ...(de ? { de } : {}), ...(modifiables.length ? { formulaire: modifiables.length } : {}), ...(calculs?.length ? { calcule: true } : {}),
    ...(signatures ? { signe: true } : {}), ...(infos.enImages ? { enImages: true } : {}), ...(infos.protege ? { protege: true } : {}),
  }
  return { source, octets }
}

export const estPdf = (o) => { for (let i = 0; i < Math.min(1024, o.length - 4); i++) if (o[i] === 0x25 && o[i + 1] === 0x50 && o[i + 2] === 0x44 && o[i + 3] === 0x46) return true; return false }
const estJpeg = (o) => o[0] === 0xff && o[1] === 0xd8, estPng = (o) => o[0] === 0x89 && o[1] === 0x50

/** Une photo ou un scan : une page A4. Le lieu et l'heure de la prise de vue n'y entrent pas. */
async function photo(octets, type, nom) {
  if (!estJpeg(octets) && !estPng(octets)) {
    let image
    try { image = await createImageBitmap(new Blob([octets], { type })) } catch { throw new Error(`« ${nom} » n’est ni un PDF, ni une image JPG, PNG ou WebP.`) }
    octets = await enJpeg(image, 0.92)
  }
  try { return await travailler('image', { octets, type: estPng(octets) ? 'image/png' : 'image/jpeg' }) } catch {
    // Un JPEG ou un PNG d'une sorte rare : on le redessine.
    const image = await createImageBitmap(new Blob([octets])).catch(() => { throw new Error(`« ${nom} » est une image abîmée.`) })
    return travailler('image', { octets: await enJpeg(image, 0.92), type: 'image/jpeg' })
  }
}
async function enJpeg(image, q) {
  const toile = new OffscreenCanvas(image.width, image.height), d = toile.getContext('2d', { alpha: false })
  d.fillStyle = '#fff'
  d.fillRect(0, 0, toile.width, toile.height)
  d.drawImage(image, 0, 0)
  return new Uint8Array(await (await toile.convertToBlob({ type: 'image/jpeg', quality: q })).arrayBuffer())
}

/** Le fichier s'il a bien toutes ses pages, sinon null : une page que le moteur n'a pas su prendre ne disparaît pas en silence. */
async function entier(m, octets, pages) {
  const doc = await m.ouvrir(octets), oui = doc.numPages === pages
  fermer(doc)
  return oui ? octets : null
}

/**
 * Un formulaire XFA n'a de champs que pour Adobe Reader : ailleurs, il affiche « Please wait… » ou une page vide.
 * S'il a aussi des champs ordinaires, comme beaucoup de Cerfa, il se remplit ici comme un autre.
 */
async function formulaireAdobe(doc) {
  const { info } = await doc.getMetadata().catch(() => ({})) ?? {}
  if (!info?.IsXFAPresent) return false
  return !info.IsAcroFormPresent || (doc.numPages === 1 && /please wait|veuillez patienter|requires adobe reader/i.test(await lireTexte(doc)))
}
const signeur = async (doc) => (await doc.getSignatures?.().catch(() => null))?.length > 0

/** De quoi retrouver ce document par ses mots. */
async function lireTexte(doc, maximum = 5500) {
  let t = ''
  for (let i = 1; i <= Math.min(doc.numPages, 12) && t.length < maximum; i++) {
    try { t += `${(await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ')} ` } catch { /* une page illisible : les autres suffisent */ }
  }
  return t.replace(/\s+/g, ' ').trim().slice(0, maximum)
}

// ---------- dessiner ----------
/** La page à l'échelle 1 : sa taille en points, et la matrice qui mène de la page à l'écran. */
export async function mesure(doc, n) {
  const page = await doc.getPage(n + 1), v = page.getViewport({ scale: 1 })
  return { page, l: v.width, h: v.height, vue: v.transform }
}

/** Dessine une page dans une toile de `largeur` points d'écran. Rend de quoi l'arrêter. */
export function dessiner(page, toile, largeur, { reponses = false, ...plus } = {}) {
  const base = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: largeur / base.width })
  toile.width = Math.max(1, Math.round(viewport.width))
  toile.height = Math.max(1, Math.round(viewport.height))
  return page.render({ canvas: toile, viewport, annotationMode: reponses ? pdfjs.AnnotationMode.ENABLE_STORAGE : pdfjs.AnnotationMode.ENABLE_FORMS, ...plus })
}

/** Un morceau de page seulement, à `k` points d'image par point de page. `x`, `y`, `l`, `h` : où, sur la page telle qu'on la voit. */
export function dessinerZone(page, toile, k, { x, y, l, h }) {
  toile.width = Math.max(1, Math.round(l * k))
  toile.height = Math.max(1, Math.round(h * k))
  return page.render({ canvas: toile, viewport: page.getViewport({ scale: k, offsetX: -x * k, offsetY: -y * k }), annotationMode: pdfjs.AnnotationMode.ENABLE_STORAGE, intent: 'print' })
}

const LIENS = { externalLinkEnabled: false, addLinkAttributes() {}, getDestinationHash: () => '#', getAnchorUrl: () => '#', executeNamedAction() {}, executeSetOCGState() {}, goToDestination() {}, eventBus: null }

/** Les champs du formulaire, à remplir sur la page même. `div` reçoit la couche ; rend le nombre de champs. */
export async function poserChamps(doc, page, div, annotationCanvasMap) {
  const annotations = (await page.getAnnotations({ intent: 'display' })).filter((a) => a.subtype === 'Widget')
  if (!annotations.length) return 0
  div.className = 'annotationLayer'
  const couche = new pdfjs.AnnotationLayer({ div, page, viewport: page.getViewport({ scale: 1, dontFlip: true }), annotationStorage: doc.annotationStorage, annotationCanvasMap, linkService: LIENS })
  await couche.render({ annotations, renderForms: true, enableScripting: false, enableAnnotationEditing: false, fieldObjects: await doc.getFieldObjects() })
  // Un champ que son auteur n'a pas décrit porte au moins son nom, pour qui l'entend au lieu de le voir.
  for (const x of div.querySelectorAll('input, textarea, select')) if (!x.title && !x.ariaLabel) x.ariaLabel = x.name || 'Champ'
  return annotations.length
}

/** Les réponses tapées dans un formulaire, prêtes à être enregistrées. */
export function reponses(doc) {
  const { map } = doc.annotationStorage.serializable
  return map ? JSON.parse(JSON.stringify(Object.fromEntries(map))) : {}
}
export function remettre(doc, champs) { for (const [id, v] of Object.entries(champs ?? {})) doc.annotationStorage.setValue(id, structuredClone(v)) }

/** Les calques du fichier, visibles ou non. */
export async function calques(doc) {
  const c = await doc.getOptionalContentConfig().catch(() => null)
  return c ? [...c].map(([, g]) => ({ nom: g.name ?? '', visible: g.visible })) : []
}

/** Les pages d'un document, ou seulement `pages`, en images. */
export async function enImages(doc, { ppp = 170, q = 0.85, pages = Array.from({ length: doc.numPages }, (_, i) => i), dire = () => {} } = {}) {
  const images = []
  for (const [i, n] of pages.entries()) {
    dire(`Page ${i + 1} sur ${pages.length}`)
    const page = await doc.getPage(n + 1), v = page.getViewport({ scale: 1 }), toile = new OffscreenCanvas(1, 1)
    await dessiner(page, toile, (v.width * ppp) / 72, { reponses: true, intent: 'print' }).promise
    images.push({ octets: new Uint8Array(await (await toile.convertToBlob({ type: 'image/jpeg', quality: q })).arrayBuffer()), l: v.width, h: v.height })
  }
  return travailler('pagesImages', { images })
}
