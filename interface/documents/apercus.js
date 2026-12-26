// L'aperçu d'un document : sa première page, telle qu'elle est aujourd'hui. Un courrier, un CV ou un texte se dessine avec le
// même modèle que dans son atelier ; un PDF, avec le moteur PDF ; une photo se montre ; le reste dit seulement ce qu'il est.

import { appeler } from '../commun/api.js'
import { proteger } from '../commun/html.js'
import { Vignettes, garderToile } from '../commun/vignettes.js'

const LARGEUR = 620, LOURD = 60 * 1024 * 1024
const LARGEUR_A4 = (210 * 96) / 25.4
export const extension = (nom) => /\.([a-z0-9]{1,5})$/i.exec(nom)?.[1].toLowerCase() ?? ''

const styles = new Map()
/** Une feuille de style, à part : dans une page de la grille, elle ne touche à rien d'autre. `plus` s'y ajoute. */
function style(chemin, plus = '') {
  if (!styles.has(chemin)) styles.set(chemin, fetch(new URL(chemin, import.meta.url)).then((r) => r.text()).then((t) => { const s = new CSSStyleSheet(); s.replaceSync(t + plus); return s }))
  return styles.get(chemin)
}
/** Ce qu'une feuille trouve autour d'elle dans son atelier : sans quoi une marge se compte en plus, et la page déborde. */
const AUTOUR = ':host{display:block}ul{margin:0;padding:0;list-style:none}.boite{all:initial;display:block;transform-origin:0 0;pointer-events:none;font:var(--poids-courant) 15px/1.5 var(--font-texte);color:var(--text-body)}'
/** Une feuille A4 en HTML, réduite à la largeur de son hôte. `contenu` vient des modèles : tout ce qui est tapé y est déjà protégé. */
async function feuille(contenu, css) {
  const s = await Promise.all([style('../asalas/css/asalas.css', AUTOUR), style(css, '.sheet{box-shadow:none!important;margin:0!important}')])
  return (hote) => {
    const e = document.createElement('div'), o = e.attachShadow({ mode: 'open' })
    o.adoptedStyleSheets = s
    o.innerHTML = `<div class="boite" data-theme="jour" style="width:210mm;transform:scale(${(hote.clientWidth || 120) / LARGEUR_A4})">${contenu}</div>`
    hote.append(e)
  }
}

const parOutil = {
  async textes(donnees) {
    const { feuilleDe, normaliser } = await import('../outils/textes/modele.js')
    return feuille(feuilleDe(normaliser(donnees)), '../outils/textes/feuille.css')
  },
  async courriers(donnees) {
    const { feuilleDe, normaliser } = await import('../outils/courriers/lettre.js')
    return feuille(feuilleDe({ ...normaliser(donnees), guides: false }), '../outils/courriers/feuille.css')
  },
  async cv(donnees) {
    const [{ normaliser, baseConnue }, { poserCV }, { rendre }] = await Promise.all([import('../outils/cv/donnees.js'), import('../outils/cv/etat.js'), import('../outils/cv/rendu.js')])
    const b = baseConnue(donnees.base), cv = normaliser(donnees.cv, b)
    poserCV(cv, b)
    const r = rendre(), variables = Object.entries(r.variables).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(';')
    return feuille(`<div class="sheet t-${proteger(cv.theme)}" style="${proteger(variables)};height:297mm;overflow:hidden">${r.html}</div>`, '../outils/cv/feuille.css')
  },
  /** Le dernier PDF fait ; sinon, la première page de ce qui y a été apporté. */
  async pdf(donnees, d) {
    if (d.pdf) return pdf(await appeler('documents.octets', d.id))
    const p = donnees.pages?.[0], s = p && donnees.sources?.find((x) => x.id === p.s)
    return s ? pdf(await appeler('pdf.source', s.cle), p.n, p.tour) : null
  },
}

/**
 * Une page d'un PDF, en image. Un fichier abîmé peut occuper le moteur sans fin : passé huit secondes, il est coupé, et chacun de ceux
 * qui attendaient recommence, seul dans le sien, avec plus de temps. Celui qui l'avait bloqué n'aura pas d'aperçu.
 */
export async function pdf(octets, n = 0, tour = 0) {
  const { Moteur, dessiner, fermer, moteur } = await import('../outils/pdf/moteur.js')
  const essayer = (m, ms) => m.borner(() => unePage(m, { dessiner, fermer }, octets, n, tour), ms)
  return essayer(moteur(), 8000).catch((e) => { if (e.code !== 'muet') throw e; const seul = new Moteur(); return essayer(seul, 20000).finally(() => seul.couper()) })
}
async function unePage(m, { dessiner, fermer }, octets, n, tour) {
  const doc = await m.ouvrir(octets)
  try {
    const toile = new OffscreenCanvas(1, 1)
    await dessiner(await doc.getPage(n + 1), toile, LARGEUR).promise
    if (!tour) return await garderToile(toile)
    const couchee = tour % 180 !== 0, droite = new OffscreenCanvas(couchee ? toile.height : toile.width, couchee ? toile.width : toile.height), c = droite.getContext('2d')
    c.translate(droite.width / 2, droite.height / 2)
    c.rotate((tour * Math.PI) / 180)
    c.drawImage(toile, -toile.width / 2, -toile.height / 2)
    return await garderToile(droite)
  } finally { fermer(doc) }
}
async function photo(octets, type) {
  const blob = new Blob([octets], { type }), image = await createImageBitmap(blob), k = Math.min(1, LARGEUR / Math.max(image.width, image.height)), toile = new OffscreenCanvas(Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k)))
  toile.getContext('2d').drawImage(image, 0, 0, toile.width, toile.height)
  return garderToile(toile)
}
const IMAGES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' } // pas de SVG : c'est un programme de dessin, et un seul peut occuper la fenêtre une minute

async function dessiner({ doc: d, fichier: f }) {
  if (d) return parOutil[d.outil](d.outil === 'pdf' && d.pdf ? {} : (await appeler('documents.lire', d.id)).donnees, d)
  const x = extension(f.nom)
  if (f.taille > LOURD) return null
  if (x === 'pdf') return pdf(await appeler('fichiers.octets', f.relatif))
  if (IMAGES[x]) return photo(await appeler('fichiers.octets', f.relatif), IMAGES[x])
  return null
}

/** `trouver` rend un élément de la liste (actions.js, lireRanges) à partir de sa clé. */
export const apercus = (trouver) => new Vignettes({
  trouver, dessiner,
  empreinte: (x) => `${x.cle} ${x.date} ${x.doc?.pdf?.date ?? ''}`,
  mot: (x) => (x.doc ? '' : extension(x.nom).toUpperCase() || 'Fichier'),
})
