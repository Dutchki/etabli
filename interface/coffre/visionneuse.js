// La visionneuse : elle ouvre un document, qui vient de n'importe où. Elle est à une autre adresse que le coffre, et que
// les autres documents, dans un autre programme, sans pont ni réseau : un PDF piégé n'y trouverait que lui-même.
// Elle ne parle qu'à la fenêtre du coffre, par messages.

import { dessiner, estPdf, fermer, mesure, ouvrir, preparer, travailler } from '../outils/pdf/moteur.js'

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

/** Une copie pour quelqu'un : chaque page devient une image, le texte du filigrane fondu dedans. Rien d'autre ne sort. */
async function marquer({ octets, type, nom, texte, titre }) {
  const r = await preparer({ nom, octets, type })
  if (!r) throw new Error('Ce PDF a son propre mot de passe : ouvrez-le d’abord dans l’atelier PDF, qui en fait une copie sans.')
  const { doc } = r, images = []
  for (let n = 0; n < doc.numPages; n++) {
    dire('avance', { texte: `Page ${n + 1} sur ${doc.numPages}` })
    const { page, l, h } = await mesure(doc, n), toile = new OffscreenCanvas(1, 1), k = 180 / 72
    await dessiner(page, toile, l * k, { reponses: true, intent: 'print' }).promise
    filigrane(toile.getContext('2d'), toile.width, toile.height, texte, k)
    images.push({ octets: new Uint8Array(await (await toile.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer()), l, h })
  }
  fermer(doc)
  return travailler('titrer', { octets: await travailler('pagesImages', { images }), titre })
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
    if (data.sorte === 'marquer') { const o = await marquer(data); dire('copie', { octets: o }, [o.buffer]) }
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
