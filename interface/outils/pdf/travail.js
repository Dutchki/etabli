// L'ouvrier : il assemble et allège les PDF à côté de l'écran, qui reste vif pendant ce temps.
// Il reçoit { id, action, donnees } et répond { id, valeur } ou { id, erreur } ; entre les deux, { id, etape }.

import { cacher, enregistrerPourSigner, lireCaches, parcourirPages, placerSignature, poserMarques } from './marquer.js'
import { ajouterImage, aplatir, decrireImage, demanderDessins, enregistrerPdf, lireJpeg, mesurerImages, octetsJpeg, ouvrirPdf, pageVide, pagesImages, planche, points, poserCalques, poserCouches, remplacerParJpeg, reponsesADessiner, retirerDernierePage, tournerPage, PDFDocument, PDFName } from './objets.js'

const actions = {
  vide: () => pageVide(),
  /** Une page A4 sans rien, à écrire. */
  async blanche() { const doc = await PDFDocument.create({ updateMetadata: false }); doc.addPage([595.28, 841.89]); return enregistrerPdf(doc) },
  pagesImages: ({ images }) => pagesImages(images),
  planche: ({ octets }) => planche(octets),

  /** Des pages réunies, sans la page blanche de la fin. `calques` : ceux du fichier d'origine, que réunir fait oublier : un calque masqué se verrait. */
  async sansLaDerniere({ octets, calques }) {
    const doc = await ouvrirPdf(octets)
    retirerDernierePage(doc)
    poserCalques(doc, doc.getPages().map(() => calques))
    return enregistrerPdf(doc)
  },

  async image({ octets, type }) {
    const doc = await PDFDocument.create({ updateMetadata: false })
    await ajouterImage(doc, octets, type)
    return enregistrerPdf(doc)
  },

  reponses: async ({ octets }) => reponsesADessiner(await ouvrirPdf(octets)),

  /** Les pages sont réunies : on les tourne, on fige, on pose ce qui a été écrit dessus, on signe le fichier de son titre. */
  async finir({ octets, tours, couches, places, figer, calques, titre }) {
    const doc = await ouvrirPdf(octets)
    if (doc.getPageCount() !== tours.length + 1) throw new Error('Une page n’a pas pu être reprise : rien n’a été enregistré.')
    retirerDernierePage(doc)
    poserCalques(doc, calques)
    if (figer) aplatir(doc)
    else demanderDessins(doc)
    if (couches) await poserCouches(doc, couches, places)
    doc.getPages().forEach((p, i) => tournerPage(p, tours[i]))
    return titrer(doc, titre)
  },

  titrer: async ({ octets, titre }) => titrer(await ouvrirPdf(octets), titre),

  alleger: ({ octets, limite }, dire) => alleger(octets, limite, dire),

  /** Un exemplaire : la marque sur chaque page (`places`), la référence cachée (`cachees`, où, sur chaque page ; ou null), la place d'une signature. `titre` : seulement s'il en faut un autre. */
  async exemplaire({ octets, pages, ref, numero, places, cachees, signature, titre }, dire) {
    const doc = await ouvrirPdf(octets)
    if (doc.getPageCount() !== pages) throw new Error('Une page n’a pas pu être reprise : rien n’a été enregistré.')
    if (titre) poserTitre(doc, titre)
    dire('Pose des marques…')
    if (places.length) poserMarques(doc, ref, places)
    if (cachees) cacher(doc, { ref, numero, places: cachees })
    dire('Écriture du fichier…')
    if (!signature) return enregistrerPdf(doc)
    placerSignature(doc, signature)
    return enregistrerPourSigner(doc)
  },
  /** Ce qu'un fichier trouvé porte de caché ; avec `pages`, ce que ses pages montrent aussi. */
  caches: async ({ octets, pages = false }) => { const doc = await ouvrirPdf(octets); return { ...lireCaches(doc), ...(pages ? parcourirPages(doc) : {}) } },
}

function poserTitre(doc, titre) {
  doc.setTitle(titre, { showInWindowTitleBar: true })
  doc.setCreator('Établi')
  doc.setProducer('Établi (PDF.js, pdf-lib)')
  doc.setCreationDate(new Date())
  doc.setModificationDate(new Date())
}
function titrer(doc, titre) { poserTitre(doc, titre); return enregistrerPdf(doc) }

// ---------- alléger ----------
// Du plus fin au plus léger. À 150 points par pouce, un texte photographié se lit et s'imprime encore bien.
const NIVEAUX = [{ ppp: 220, q: 0.82 }, { ppp: 180, q: 0.76 }, { ppp: 150, q: 0.7 }, { ppp: 125, q: 0.62 }, { ppp: 100, q: 0.55 }, { ppp: 80, q: 0.45 }, { ppp: 60, q: 0.35 }]

/** Refait les images juste ce qu'il faut pour passer sous la limite, en octets. Le texte et les dessins ne bougent pas. */
async function alleger(octets, limite, dire) {
  if (octets.length <= limite) return { octets, atteint: true, images: 0 }
  const doc = await ouvrirPdf(octets), masques = new Set(), images = []
  const mesures = [...mesurerImages(doc).values()]
  for (const { ref } of mesures) for (const cle of ['SMask', 'Mask']) { const m = doc.context.lookup(ref).dict.get(PDFName.of(cle)); if (m) masques.add(m.toString()) }
  for (const x of mesures) {
    const flux = doc.context.lookup(x.ref), d = !masques.has(x.ref.toString()) && decrireImage(flux)
    if (!d || d.poids < 12000) continue
    const masque = flux.dict.lookup(PDFName.of('SMask'))
    if (masque?.dict?.has(PDFName.of('Matte'))) continue
    images.push({ ...x, ...d, dessin: { l: x.l, h: x.h }, largeur: d.l, hauteur: d.h, flux })
  }
  const fixe = octets.length - images.reduce((t, x) => t + x.poids, 0)
  if (!images.length) return { octets, atteint: false, images: 0 }

  const faits = new Map()
  const essayer = async (rang) => {
    if (faits.has(rang)) return faits.get(rang)
    let taille = fixe
    const liste = []
    for (const [i, x] of images.entries()) {
      dire(`Images : ${i + 1} sur ${images.length}`)
      const neuve = await refaire(x, NIVEAUX[rang])
      const mieux = neuve && neuve.octets.length < x.poids * 0.92 ? neuve : null
      liste.push(mieux)
      taille += mieux ? mieux.octets.length : x.poids
    }
    const r = { rang, taille, liste }
    faits.set(rang, r)
    return r
  }
  // Le niveau le plus fin qui passe, en trois essais au plus.
  let bas = 0, haut = NIVEAUX.length - 1, choix = null
  while (bas <= haut) {
    const milieu = (bas + haut) >> 1, r = await essayer(milieu)
    if (r.taille <= limite) { choix = r; haut = milieu - 1 } else bas = milieu + 1
  }
  for (choix ??= await essayer(NIVEAUX.length - 1); ; choix = await essayer(choix.rang + 1)) {
    const neuf = await ouvrirPdf(octets)
    choix.liste.forEach((r, i) => { if (r) remplacerParJpeg(neuf, images[i].ref, r.octets, r.l, r.h) })
    const sortie = await enregistrerPdf(neuf), faites = choix.liste.filter(Boolean).length
    // Le poids annoncé est une estimation : on vérifie sur le vrai fichier.
    if (sortie.length <= limite || choix.rang === NIVEAUX.length - 1) return sortie.length < octets.length ? { octets: sortie, atteint: sortie.length <= limite, images: faites, ppp: NIVEAUX[choix.rang].ppp } : { octets, atteint: false, images: 0 }
  }
}

/** Une image à la bonne finesse pour la taille où elle est dessinée, en JPEG. */
async function refaire(x, { ppp, q }) {
  const k = Math.min(1, Math.max(((x.dessin.l / 72) * ppp) / x.largeur, ((x.dessin.h / 72) * ppp) / x.hauteur))
  const l = Math.max(1, Math.round(x.largeur * (k > 0.92 ? 1 : k))), h = Math.max(1, Math.round(x.hauteur * (k > 0.92 ? 1 : k)))
  let image
  try {
    // Les nombres tels quels : ni profil de couleurs, ni sens de prise de vue, que le PDF ignore.
    if (x.jpeg) image = await createImageBitmap(new Blob([lireJpeg(octetsJpeg(x.flux)).octets], { type: 'image/jpeg' }), { colorSpaceConversion: 'none', resizeWidth: l, resizeHeight: h, resizeQuality: 'high' })
    else {
      const p = points(x.flux, { l: x.largeur, h: x.hauteur, n: x.n, palette: x.palette })
      if (!p || (x.poids < 300000 && peuDeCouleurs(p))) return null
      image = await createImageBitmap(new ImageData(p, x.largeur, x.hauteur), { resizeWidth: l, resizeHeight: h, resizeQuality: 'high' })
    }
  } catch { return null }
  const toile = new OffscreenCanvas(l, h), dessin = toile.getContext('2d', { alpha: false })
  dessin.fillStyle = '#fff'
  dessin.fillRect(0, 0, l, h)
  dessin.drawImage(image, 0, 0)
  image.close()
  const blob = await toile.convertToBlob({ type: 'image/jpeg', quality: q })
  return { octets: new Uint8Array(await blob.arrayBuffer()), l, h }
}

/** Un schéma, une capture : quelques couleurs franches, que le JPEG salirait pour rien. */
function peuDeCouleurs(p) {
  const vues = new Set()
  for (let i = 0; i < p.length; i += 4 * Math.max(1, Math.floor(p.length / 4 / 20000))) { vues.add((p[i] << 16) | (p[i + 1] << 8) | p[i + 2]); if (vues.size > 64) return false }
  return true
}

self.addEventListener('message', async ({ data: { id, action, donnees } }) => {
  try {
    const valeur = await actions[action](donnees ?? {}, (etape) => self.postMessage({ id, etape }))
    const o = valeur instanceof Uint8Array ? valeur : valeur?.octets
    self.postMessage({ id, valeur }, o ? [o.buffer] : [])
  } catch (e) { self.postMessage({ id, erreur: e?.message ?? String(e) }) }
})
