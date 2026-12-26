// L'atelier d'un texte : une feuille blanche où l'on écrit. Ce qui est à l'écran est ce qui s'imprime.

import { appeler } from '../../commun/api.js'
import { Atelier, Feuille } from '../../commun/atelier.js'
import { message, saisir, tenter } from '../../commun/dialogue.js'
import { $, $$, attendre, boutons, html, pluriel, poser } from '../../commun/html.js'
import { versions } from '../../documents/actions.js'
import { dateFR } from '../courriers/resume.js'
import { ALIGNE, HABITUDES, POLICES, SANS_TITRE, blocs, cssImpression, depuisTexte, lienPropre, nomDe, nombreMots, normaliser, rendre, resume, styleFeuille, texteBrut } from './modele.js'

const demande = Object.fromEntries(new URLSearchParams(location.search)), PX_PAR_MM = 96 / 25.4
let S = normaliser(), depart = 'Pas encore enregistré'
const tx = $('#tx'), etat = $('#etat')

const atelier = new Atelier('textes', () => ({ ...resume(S), donnees: S }), {
  id: demande.id ?? null, dossier: demande.dossier,
  surEtat: (t) => { etat.textContent = t },
  recevoir: (d) => { S = normaliser(d); remplir(); ecrireFeuille() },
  sorties: { quoi: 'Le texte', renommer: (nom) => { S.pdf_nom = nom; atelier.touche() }, pages: () => pages },
})
const feuille = new Feuille({ scene: $('#scene'), boite: $('#boite'), echelle: $('#echelle'), feuille: $('#sheet'), zoom: $('#zoom') })

// ---------- de la feuille aux blocs ----------
const ALIGNEMENT = Object.fromEntries(Object.entries(ALIGNE).map(([k, v]) => [v, k]))
const GENRES = { P: 'p', DIV: 'p', H1: 'h1', H2: 'h2', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', BLOCKQUOTE: 'citation', PRE: 'p', ADDRESS: 'p', DT: 'p', DD: 'p', FIGCAPTION: 'p', CAPTION: 'p' }
/** Ce que dit une balise de son texte : gras, italique… Une page collée le dit parfois par son style. */
function marques(e, m) {
  const s = e.style, r = { ...m }, n = e.tagName
  if (/^(B|STRONG)$/.test(n) || +s?.fontWeight >= 600 || s?.fontWeight === 'bold') r.g = 1
  if (/^(B|STRONG)$/.test(n) && (s?.fontWeight === 'normal' || (+s?.fontWeight && +s.fontWeight < 600))) delete r.g // Google Docs entoure tout d'un faux gras
  if (/^(I|EM|CITE)$/.test(n) || s?.fontStyle === 'italic') r.i = 1
  if (n === 'U' || /underline/.test(s?.textDecorationLine || s?.textDecoration || '')) r.s = 1
  if (/^(S|STRIKE|DEL)$/.test(n) || /line-through/.test(s?.textDecorationLine || s?.textDecoration || '')) r.b = 1
  if (n === 'A' && lienPropre(e.getAttribute('href'))) r.h = e.getAttribute('href')
  return r
}
const NE_SE_LIT_PAS = /^(SCRIPT|STYLE|TEMPLATE|HEAD|TITLE|META|LINK|NOSCRIPT|IFRAME|OBJECT|SVG|BUTTON|SELECT|INPUT|TEXTAREA)$/i
/** Des blocs, à partir de ce qui est écrit ou collé. Tout ce qu'on ne connaît pas donne son texte, et rien d'autre. */
export function lire(racine) {
  const l = []
  let suite = null // le paragraphe où se rangent les morceaux qui n'en ont pas
  // Dans du code, les lignes et leurs retraits comptent ; ailleurs, le HTML n'en tient pas compte.
  const texteDe = (n) => (n.parentElement?.closest('pre') ? n.data.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/ {2,}/g, (e) => `${'\u00a0'.repeat(e.length - 1)} `) : n.data.replace(/[\t\n\r ]+/g, ' '))
  const ajouter = (m) => { if (!suite) l.push(suite = { t: 'p', x: [] }); suite.x.push(m) }
  const liste = (e) => {
    const b = { t: e.tagName === 'OL' ? 'ol' : 'ul', l: [] }
    for (const li of e.children) {
      if (/^(UL|OL)$/.test(li.tagName)) { const der = b.l.at(-1) ?? (b.l.push({ x: [] }), b.l.at(-1)); der.l = der.l ? { ...der.l, l: [...der.l.l, ...liste(li).l] } : liste(li); continue }
      const item = { x: [] }
      const voir = (n, m) => {
        if (n.nodeType === 3) return void item.x.push({ x: texteDe(n), ...m })
        if (n.nodeType !== 1 || NE_SE_LIT_PAS.test(n.tagName)) return
        if (n.tagName === 'BR') return void item.x.push({ x: '\n' })
        if (/^(UL|OL)$/.test(n.tagName)) { item.l = item.l ? { ...item.l, l: [...item.l.l, ...liste(n).l] } : liste(n); return }
        if (GENRES[n.tagName] && item.x.length) item.x.push({ x: '\n' })
        for (const c of n.childNodes) voir(c, marques(n, m))
      }
      for (const c of li.childNodes) voir(c, {})
      item.x = finir(item.x)
      b.l.push(item)
    }
    return b
  }
  const voir = (n, m) => {
    if (n.nodeType === 3) { const t = texteDe(n); if (suite || t.trim()) ajouter({ x: t, ...m }); return }
    if (n.nodeType !== 1 || NE_SE_LIT_PAS.test(n.tagName)) return
    if (n.classList.contains('saut')) { suite = null; l.push({ t: 'saut' }); return }
    if (n.tagName === 'BR') return ajouter({ x: '\n' })
    if (n.tagName === 'HR') { suite = null; l.push({ t: 'trait' }); return }
    if (/^(UL|OL)$/.test(n.tagName)) { suite = null; l.push(liste(n)); return }
    if (/^(TD|TH)$/.test(n.tagName)) { if (suite?.x.length) ajouter({ x: '   ' }); for (const c of n.childNodes) voir(c, marques(n, m)); return }
    const genre = GENRES[n.tagName] ?? (n.tagName === 'TR' ? 'p' : null)
    // Chromium met une liste dans le paragraphe où elle commence : ce sont deux blocs, l'un après l'autre.
    if (!genre || (genre === 'p' && [...n.children].some((c) => GENRES[c.tagName] || /^(UL|OL|HR|TABLE)$/.test(c.tagName)))) {
      const bloc = /^(P|DIV|SECTION|ARTICLE|MAIN|TABLE|TBODY|THEAD|FIGURE|DL|PRE|ADDRESS|DD)$/.test(n.tagName)
      if (bloc) suite = null
      for (const c of n.childNodes) voir(c, bloc ? m : marques(n, m))
      if (bloc) suite = null
      return
    }
    if (genre === 'citation' && [...n.children].some((c) => GENRES[c.tagName])) { for (const c of n.childNodes) { const avant = l.length; voir(c, m); for (const b of l.slice(avant)) if (b.x) b.t = 'citation' } suite = null; return }
    suite = { t: genre, al: ALIGNEMENT[n.style.textAlign] ?? '', x: [] }
    l.push(suite)
    for (const c of n.childNodes) voir(c, m)
    suite = null
  }
  for (const c of racine.childNodes) voir(c, {})
  for (const b of l) if (b.x) b.x = finir(b.x)
  return blocs(l)
}
/** Une fin de ligne qui ne sert qu'à tenir la ligne ouverte n'est pas du texte ; une espace au bord, non plus. */
function finir(x) {
  const r = x.map((m) => ({ ...m }))
  if (r.at(-1)?.x === '\n') r.pop()
  if (r[0]) r[0].x = r[0].x.replace(/^ +/, '')
  return r.map((m, i) => (i && /\n$/.test(r[i - 1].x) ? { ...m, x: m.x.replace(/^ +/, '') } : m))
}

// ---------- la feuille ----------
let pages = 1
function habiller() {
  Object.assign($('#sheet').style, styleFeuille(S))
  caler()
}
function ecrireFeuille() {
  poser(tx, '')
  tx.innerHTML = rendre(S.blocs) || '<p><br></p>' // `rendre` a protégé tout ce qui est tapé
  habiller()
  dire()
}
/** Où commence chaque page. Un saut de page s'étire jusqu'à la suivante ; ailleurs, c'est la hauteur du texte qui le dit. */
function caler() {
  const f = $('#sheet'), page = (297 - S.mt - S.mb) * PX_PAR_MM
  for (const x of $$('.brk', f)) x.remove()
  for (const s of $$('.saut', tx)) {
    s.style.height = '0'
    const reste = page - (s.offsetTop % page)
    s.style.height = `${reste < 2 ? 0 : reste}px`
  }
  const der = tx.lastElementChild, bas = der ? der.offsetTop + der.offsetHeight + (der.lastElementChild?.matches?.('.saut') || der.matches('.saut') ? 4 : 0) : 0
  pages = Math.max(1, Math.ceil((bas - 1) / page))
  f.style.minHeight = `${pages * 297}mm`
  for (let i = 1; i < pages; i++) {
    const t = document.createElement('div')
    t.className = 'brk'
    t.style.top = `${S.mt * PX_PAR_MM + page * i}px`
    t.innerHTML = `<b>page ${i + 1}</b>`
    f.append(t)
  }
  $('#impression').textContent = cssImpression(S, pages)
  feuille.caler()
}
function dire() {
  const n = nombreMots(S), r = resume(S)
  $('#mots').textContent = [pluriel(n, 'mot'), pluriel(pages, 'page')].join(', ')
  $('#nom').placeholder = nomDe({ ...S, nom: '' })
  $('#titre').textContent = document.title = r.nomFichier
  tx.classList.toggle('tx--vide', !n && S.blocs.length <= 1 && !tx.querySelector('li, hr, .saut'))
}
const bientot = attendre(() => { caler(); dire() }, 120)
/** Quelque chose a été écrit. */
function change() {
  S.blocs = lire(tx)
  if (!S.blocs.length) S.blocs = [{ t: 'p', x: [] }]
  atelier.touche()
  bientot()
}
tx.dataset.aide = 'Écrivez ici.'
document.execCommand('defaultParagraphSeparator', false, 'p')
tx.addEventListener('input', () => { if (!tx.firstElementChild) tx.innerHTML = '<p><br></p>'; change() })
tx.addEventListener('paste', (e) => { e.preventDefault(); inserer(e.clipboardData) })
/** Ce qu'on colle, ou qu'on lâche : là où est le curseur. */
function inserer(donnees) {
  const riche = donnees.getData('text/html'), simple = donnees.getData('text/plain')
  // Chromium retire d'abord tout ce qui est vivant (programmes, cadres) ; puis `lire` n'en garde que des mots et leur forme.
  const l = riche ? lire(Document.parseHTML(riche, { sanitizer: new Sanitizer({ removeElements: ['img', 'video', 'audio', 'picture', 'svg'], removeAttributes: [] }) }).body) : depuisTexte(simple)
  // Un seul paragraphe continue la ligne où l'on est ; plusieurs font les leurs.
  if (!l.length) { if (simple) document.execCommand('insertText', false, simple); else if (donnees.files.length) message('Une image ne se colle pas dans un texte. Pour réunir texte et images, passez par l’atelier PDF.'); return }
  document.execCommand('insertHTML', false, l.length === 1 && l[0].t === 'p' ? rendre(l).replace(/^<p[^>]*>|<\/p>$/g, '') : rendre(l))
}
// Un bout de ce texte se déplace ; ce qui vient d'ailleurs entre comme si on le collait, là où on le lâche.
let deplace = false
tx.addEventListener('dragstart', () => { deplace = true })
document.addEventListener('dragend', () => { deplace = false })
tx.addEventListener('drop', (e) => {
  if (deplace) return
  e.preventDefault()
  const ici = document.caretPositionFromPoint(e.clientX, e.clientY)
  tx.focus()
  if (ici && tx.contains(ici.offsetNode)) getSelection().setPosition(ici.offsetNode, ici.offset)
  inserer(e.dataTransfer)
})
tx.addEventListener('keydown', (e) => {
  if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) { const dans = document.queryCommandState('insertUnorderedList') || document.queryCommandState('insertOrderedList'); if (dans) { e.preventDefault(); ordre(e.shiftKey ? 'outdent' : 'indent') } }
  if (e.ctrlKey && e.altKey && /^[0-3]$/.test(e.key)) { e.preventDefault(); styler(e.key === '0' ? 'p' : `h${e.key}`) }
})

// ---------- la mise en forme ----------
function ordre(nom, valeur = null) { tx.focus(); document.execCommand(nom, false, valeur); change(); regarder() }
function styler(balise) {
  tx.focus()
  // Un titre dans une citation n'a pas de sens : on en sort d'abord.
  if (balise !== 'blockquote' && document.queryCommandValue('formatBlock') === 'blockquote') document.execCommand('formatBlock', false, 'p')
  document.execCommand('formatBlock', false, balise)
  change()
  regarder()
}
/** Les boutons disent où l'on est. */
function regarder() {
  if (!tx.contains(getSelection().anchorNode)) return
  for (const b of $$('[data-ordre]')) b.setAttribute('aria-pressed', String(document.queryCommandState(b.dataset.ordre)))
  const g = getSelection().anchorNode, bloc = (g.nodeType === 1 ? g : g.parentElement)?.closest('p, h1, h2, h3, blockquote')
  $('#genre').value = bloc && tx.contains(bloc) ? bloc.tagName.toLowerCase() : 'p'
}
document.addEventListener('selectionchange', attendre(regarder, 60))
// Un bouton de la barre ne prend pas la main : la sélection reste dans la feuille.
$('#outils').addEventListener('mousedown', (e) => { if (e.target.closest('.tx-groupe button')) e.preventDefault() })
$('#outils').addEventListener('click', (e) => { const b = e.target.closest('[data-ordre]'); if (b) ordre(b.dataset.ordre) })
$('#genre').addEventListener('change', (e) => styler(e.target.value))

const valeurDe = (k, v) => (k === 'fs' ? `${String(v).replace('.', ',')} pt` : k === 'lh' ? Number(v).toFixed(2).replace('.', ',') : `${v} mm`)
function remplir() {
  $('#nom').value = S.nom
  for (const el of $$('[data-k]')) {
    if (el.type === 'checkbox') el.checked = !!S[el.dataset.k]
    else el.value = S[el.dataset.k]
    if (el.type === 'range') el.nextElementSibling.textContent = valeurDe(el.dataset.k, S[el.dataset.k])
  }
}
$('#page').addEventListener('input', (e) => {
  const el = e.target, k = el.dataset.k
  if (!k) return
  S[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value
  if (el.type === 'range') el.nextElementSibling.textContent = valeurDe(k, S[k])
  habiller()
  dire()
  atelier.touche()
})
$('#page').addEventListener('submit', (e) => e.preventDefault())
$('#nom').addEventListener('input', (e) => { S.nom = e.target.value; S.pdf_nom = ''; dire(); atelier.touche() })
$('#nom').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); tx.focus() } })

// ---------- les commandes ----------
const aujourdhui = () => { const d = new Date(); return dateFR(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) }
const enregistre = (action) => tenter(async () => { await atelier.enregistrer(); if (atelier.id) await action(atelier.id); else message('Ce texte est encore vide') })
boutons(document.body, {
  accueil: () => appeler('app.accueil'),
  saut: () => { tx.focus(); document.execCommand('insertHTML', false, '<div class="saut" contenteditable="false"></div><p><br></p>'); change() },
  trait: () => ordre('insertHorizontalRule'),
  date: () => ordre('insertText', aujourdhui()),
  lien: tenter(async () => {
    const s = getSelection(), place = s.rangeCount && tx.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null, dessus = (s.anchorNode?.nodeType === 1 ? s.anchorNode : s.anchorNode?.parentElement)?.closest?.('a')
    const u = await saisir({ titre: 'Un lien', libelle: 'Adresse', valeur: dessus?.getAttribute('href') ?? 'https://', aide: 'Celle d’un site, ou mailto: suivi d’une adresse e-mail.', oui: 'Mettre le lien' })
    if (!u) return
    const h = lienPropre(/^[a-z]+:/i.test(u) ? u : /@/.test(u) ? `mailto:${u}` : `https://${u}`)
    if (!h) return message('Ce lien ne peut pas être mis : il doit commencer par https:// ou mailto:')
    tx.focus()
    if (place) { s.removeAllRanges(); s.addRange(place) }
    if (s.isCollapsed) document.execCommand('insertHTML', false, rendre(blocs([{ t: 'p', x: [{ x: h.replace(/^(https?:\/\/|mailto:|tel:)/, ''), h }] }])).replace(/^<p>|<\/p>$/g, ''))
    else document.execCommand('createLink', false, h)
    change()
  }),
  copier: tenter(async () => { await appeler('app.copier', texteBrut(S)); message('Texte copié') }),
  dupliquer: enregistre(async (id) => {
    const titre = await saisir({ titre: 'Dupliquer ce texte', libelle: 'Nom du nouveau texte', valeur: `${nomDe(S)} (copie)`, oui: 'Dupliquer' })
    if (titre) { const n = await appeler('documents.dupliquer', id, titre); await appeler('documents.ouvrir', 'textes', { id: n.id }) }
  }),
  versions: enregistre(async (id) => {
    if (!(await appeler('documents.versions', id)).length) return message('Pas encore de version gardée : il y en a une à chaque PDF')
    await versions({ id, titre: nomDe(S) })
  }),
  montrer: enregistre((id) => appeler('documents.montrer', id)),
  agrandir: () => feuille.changer(0.1),
  reduire: () => feuille.changer(-0.1),
})

// ---------- au départ ----------
poser($('#police'), html`${POLICES.map(([v, n]) => html`<option value="${v}">${n}</option>`)}`)
await tenter(async () => {
  if (demande.id) {
    const doc = await appeler('documents.lire', demande.id)
    S = normaliser(doc.donnees)
    atelier.connaitre(doc)
    depart = doc.par === 'claude' ? 'Écrit par Claude, à relire' : ''
    return
  }
  const der = (await appeler('documents.lister')).find((d) => d.outil === 'textes')
  if (der) { const { donnees } = await appeler('documents.lire', der.id); for (const k of HABITUDES) if (donnees[k] !== undefined) S[k] = donnees[k]; S = normaliser(S) }
})()
remplir()
ecrireFeuille()
atelier.surEtat(depart)
document.fonts.ready.then(() => { caler(); atelier.faire(demande.faire) })
document.fonts.addEventListener('loadingdone', caler)
tx.focus()
document.body.dataset.pret = 'oui'
export { SANS_TITRE }
