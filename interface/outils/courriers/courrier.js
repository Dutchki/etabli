// L'atelier d'un courrier.

import { depuisCourrier } from '../../coffre/carnet.js'
import { appeler, sur } from '../../commun/api.js'
import { Atelier, Feuille } from '../../commun/atelier.js'
import { confirmer, message, tenter } from '../../commun/dialogue.js'
import { $, $$, boutons, html, pluriel, poser } from '../../commun/html.js'
import { versions } from '../../documents/actions.js'
import { cherche, sansAccents } from '../../commun/texte.js'
import { aujourdhui } from '../candidatures/modele.js'
import { DESTINATAIRE, POSTE, PX_PAR_MM, aCompleter, appelSelon, cssImpression, depuisFiche, estCandidature, lieuEtDate, nombreMots, normaliser, nouveauCourrier, pourCandidature, rendre, sansCivilite, styleFeuille, texteBrut } from './lettre.js'
import { dateFR, nomAuto, nomPdf, phrasesCoupees, recoller, resume } from './resume.js'
import { APPELS, MENTIONS, MODELES, POLITESSES } from './textes.js'

const demande = Object.fromEntries(new URLSearchParams(location.search))

let S = normaliser()
let candidature = null // la fiche liée : { id, org }
let lignesAdresse = 0
let depart = 'Pas encore enregistré' // ce que dit la barre à l'ouverture

const etat = $('#etat')
const atelier = new Atelier('courriers', () => ({ ...resume(S), donnees: S, candidature: candidature?.id ?? '' }), {
  id: demande.id ?? null,
  surEtat: (t) => { etat.textContent = [candidature && `Candidature : ${candidature.org}`, t].filter(Boolean).join(' · ') },
  recevoir: (donnees) => { S = normaliser(donnees); remplir(); redessiner() },
  dossier: demande.dossier,
  sorties: {
    quoi: 'Le courrier', nom: () => nomPdf(S), renommer: (nom) => { S.pdf_nom = nom; remplir(); change() }, pages: () => mesurer().pages,
    pret: async () => {
      const reste = aCompleter(S)
      return !reste.length || confirmer({ titre: 'Des passages sont à compléter', texte: [`${pluriel(reste.length, 'passage')} entre crochets : ${reste.slice(0, 3).map((t) => `${t.slice(0, 60)}${t.length > 60 ? '…]' : ''}`).join(' ')}`, 'Continuer quand même ?'], oui: 'Continuer' })
    },
    suite: () => (candidature ? [['Noter l’envoi', tenter(async () => {
      const r = await appeler('candidatures.noterEnvoi', candidature.id, `Courrier envoyé (${nomPdf(S)}.pdf)`)
      message(`Envoi noté dans la candidature ${r.org}`)
    })]] : []),
  },
})
const feuille = new Feuille({ scene: $('#scene'), boite: $('#boite'), echelle: $('#echelle'), feuille: $('#sheet'), zoom: $('#zoom') })

// ---------- au départ ----------
async function charger() {
  if (demande.id) {
    const doc = await appeler('documents.lire', demande.id)
    S = normaliser(doc.donnees)
    atelier.connaitre(doc)
    depart = doc.par === 'claude' ? 'Écrit par Claude, à relire' : ''
    if (doc.candidature) candidature = await fiche(doc.candidature)
    return
  }
  const [identite, docs] = await Promise.all([appeler('fiche.lire'), appeler('documents.lister')])
  const dernier = docs.find((d) => d.outil === 'courriers')
  S = nouveauCourrier({ fiche: identite, dernier: dernier && (await appeler('documents.lire', dernier.id)).donnees, date: aujourdhui() })
  if (demande.modele) {
    const { donnees } = await appeler('documents.lire', demande.modele)
    S = normaliser({ ...donnees, date: S.date })
    for (const k of [...DESTINATAIRE, 'pdf_nom']) S[k] = ''
  }
  if (demande.candidature) await lier(demande.candidature)
  if (demande.contact) for (const [k, v] of Object.entries(JSON.parse(demande.contact))) if (DESTINATAIRE.includes(k)) S[k] = String(v)
}
async function fiche(id) {
  const c = (await appeler('candidatures.lire')).candidatures.find((x) => x.id === id)
  return c ? { id: c.id, org: c.org, complete: c } : null
}
async function lier(id) {
  candidature = await fiche(id)
  if (candidature) pourCandidature(S, candidature.complete)
}

// ---------- la feuille ----------
function rendreFeuille() {
  const f = $('#sheet'), g = $('#guides')
  Object.assign(f.style, styleFeuille(S))
  g.style.display = S.guides ? 'block' : 'none'
  $('.gl', g).style.left = `${S.mx}mm`
  $('.gr', g).style.right = `${S.mx}mm`
  $('.gt', g).style.top = `${S.mt}mm`
  $('.gb', g).style.bottom = `${S.mb}mm`
  const r = rendre(S)
  lignesAdresse = r.lignesAdresse
  $('#ltr').innerHTML = r.html // `rendre` a protégé tout ce qui est tapé
  $('#impression').textContent = cssImpression(S)
  caler()
  verifierAdresse()
}
/** La hauteur du texte, sans dépendre du zoom : combien de pages, et de combien il déborde. */
function mesurer() {
  const dernier = $('#ltr').lastElementChild
  const hauteur = dernier ? dernier.offsetTop + dernier.offsetHeight : 0
  const page = (297 - S.mt - S.mb) * PX_PAR_MM
  const sure = page - 2 // mieux vaut annoncer une page de trop que l'inverse
  const pages = Math.max(1, Math.ceil(hauteur / sure))
  return { page, pages, reste: hauteur - sure * (pages - 1), sure }
}
function caler() {
  const f = $('#sheet'), m = mesurer()
  f.style.minHeight = `${m.pages * 297}mm`
  for (const x of $$('.brk', f)) x.remove()
  for (let i = 1; i < m.pages; i++) {
    const saut = document.createElement('div')
    saut.className = 'brk'
    saut.style.top = `${S.mt * PX_PAR_MM + m.page * i}px`
    saut.innerHTML = `<b>page ${i + 1}</b>`
    f.append(saut)
  }
  $('#pages').textContent = pluriel(m.pages, 'page')
  const peu = m.pages > 1 && m.reste < m.sure * 0.18
  $('#deborde').hidden = !peu
  if (peu) {
    $('#deborde-texte').textContent = `Le courrier déborde de ${Math.max(1, Math.round(m.reste / PX_PAR_MM))} mm sur une page presque vide.`
    $('#ajuster').textContent = `Faire tenir sur ${pluriel(m.pages - 1, 'page')}`
  }
  feuille.caler()
}
/** L'adresse doit rester visible dans la fenêtre, où que la lettre glisse dans l'enveloppe. */
function verifierAdresse() {
  const dit = []
  if (S.envoi === 'fenetre') {
    const el = $('.dest.win', $('#ltr')), z = POSTE.zone
    if (!el) dit.push('Saisissez l’adresse du destinataire : elle apparaîtra dans la fenêtre de l’enveloppe.')
    else {
      if (S.win_y + el.offsetHeight / PX_PAR_MM > z.y2 + 0.3) dit.push(`L’adresse dépasse sous la fenêtre (${lignesAdresse} lignes) : gardez-en 5, ou remontez-la dans « Envoi ».`)
      if (S.win_x + el.offsetWidth / PX_PAR_MM > z.x2) dit.push('Une ligne de l’adresse est trop longue pour la fenêtre : 38 caractères au plus.')
    }
  }
  $('#adresse').hidden = !dit.length
  $('#adresse-texte').textContent = dit.join(' ')
}
/** Serre l'interligne, puis le texte, puis la marge basse, jusqu'à gagner une page. */
function ajuster() {
  const cible = mesurer().pages - 1
  if (cible < 1) return
  const trop = () => mesurer().pages > cible
  while (trop() && S.lh > 1.1) { S.lh = Math.round((S.lh - 0.01) * 100) / 100; rendreFeuille() }
  while (trop() && S.fs > 9.5) { S.fs = Math.round((S.fs - 0.5) * 10) / 10; rendreFeuille() }
  while (trop() && S.mb > 12) { S.mb -= 1; rendreFeuille() }
  remplir()
  atelier.touche()
  message(trop() ? 'Le texte est trop long : raccourcissez un paragraphe' : `Ajusté : interligne ${S.lh.toFixed(2).replace('.', ',')}, texte ${String(S.fs).replace('.', ',')} pt`)
}

// ---------- le formulaire ----------
const unite = { fs: 'pt', lh: '', dx: '%' }
const valeurDe = (k, v) => `${k === 'lh' ? Number(v).toFixed(2).replace('.', ',') : String(v).replace('.', ',')} ${unite[k] ?? 'mm'}`.trim()

function remplir() {
  for (const el of $$('[data-k]')) {
    const v = S[el.dataset.k]
    if (el.type === 'checkbox') el.checked = !!v
    else el.value = v ?? ''
    if (el.type === 'range') el.parentElement.querySelector('output').textContent = valeurDe(el.dataset.k, v)
  }
  poser($('#appel'), html`${APPELS.map((a, i) => html`<option value="${i}">${a}</option>`)}<option value="custom">Personnalisée…</option>`).value = String(S.appel_idx)
  rendrePolitesses()
  rendrePj()
}
function rendrePolitesses() {
  const appel = (S.appel_idx === 'custom' ? S.appel_custom : APPELS[S.appel_idx] ?? '').replace(/[,\s]+$/, '')
  poser($('#politesse'), html`${POLITESSES.map((p, i) => html`<option value="${i}">${p.replace('{appel}', appel || '…')}</option>`)}<option value="custom">Personnalisée…</option>`).value = String(S.pol_idx)
  $('#appel-libre').hidden = S.appel_idx !== 'custom'
  $('#politesse-libre').hidden = S.pol_idx !== 'custom'
}
function rendrePj() {
  poser($('#pj'), html`${S.pj.map((p, i) => html`<div class="et-actions" style="flex-wrap:nowrap;margin-bottom:var(--px-2)"><input class="as-champ__saisie" data-pj="${i}" value="${p}" aria-label="Pièce jointe ${i + 1}" placeholder="Curriculum vitae"><button class="et-lien et-lien--doux" type="button" data-faire="retirer-pj" data-i="${i}">Retirer</button></div>`)}`)
}
const CONSEILS = {
  fenetre: html`<p><b>Pliez en Z.</b> Rabattez le bas de la feuille sur le texte, au repère du bas ; puis repliez le haut vers l’arrière, au repère du haut : l’adresse reste à l’extérieur, face à la fenêtre.</p><p><b>Le timbre</b> se colle entier sur l’enveloppe, en haut à droite. <b>Votre adresse</b> va au dos.</p><p><b>À l’imprimante</b>, choisissez l’échelle « 100 % » ou « Taille réelle ».</p>`,
  classique: html`<p><b>Pliez en trois</b> sur les deux repères, et écrivez l’adresse sur l’enveloppe.</p>`,
  pdf: html`<p>Aucun repère imprimé : pour un e-mail, un formulaire en ligne ou une grande enveloppe.</p>`,
}
function resumer() {
  const r = resume(S), n = nombreMots(S.corps)
  $('#nom').textContent = S.dst_org || S.dst_attn || S.objet ? [r.titre, S.objet].filter((x, i, l) => x && l.indexOf(x) === i).join(' · ') : 'Nouveau courrier'
  document.title = nomPdf(S)
  $('#r-expediteur').textContent = [S.exp_nom, S.exp_ville].filter(Boolean).join(', ')
  $('#r-destinataire').textContent = [S.dst_attn, S.dst_org].filter(Boolean).join(', ')
  $('#r-objet').textContent = dateFR(S.date) && lieuEtDate(S)
  $('#r-texte').textContent = n ? pluriel(n, 'mot') : ''
  $('#mots').textContent = `${pluriel(n, 'mot')}${estCandidature(S) ? '. Une lettre de motivation tient sur une page : 250 à 350 mots.' : ''}`
  const coupees = phrasesCoupees(S.corps)
  $('#coupures').hidden = !coupees
  $('#coupures span').textContent = `${pluriel(coupees, 'phrase coupée', 'phrases coupées')} par un retour à la ligne.`
  $('#r-envoi').textContent = { fenetre: 'Enveloppe à fenêtre', classique: 'Enveloppe sans fenêtre', pdf: 'Sans pliage' }[S.envoi]
  $('#r-page').textContent = `${valeurDe('fs', S.fs)}, interligne ${valeurDe('lh', S.lh)}`
  poser($('#conseils'), CONSEILS[S.envoi] ?? '')
  $('#pdf-nom').placeholder = nomAuto(S)
  $('#civilite').textContent = sansCivilite(S) ? 'Ajoutez « Madame » ou « Monsieur » devant le nom.' : ''
  for (const el of $$('[data-si]')) el.hidden = S.envoi !== el.dataset.si
  for (const el of $$('[data-sauf]')) el.hidden = S.envoi === el.dataset.sauf
}
const redessiner = () => { rendreFeuille(); resumer() }
const change = () => { redessiner(); atelier.touche() }

$('form').addEventListener('submit', (e) => e.preventDefault())
$('form').addEventListener('input', (e) => {
  const el = e.target, k = el.dataset.k
  if (el.dataset.pj !== undefined) { S.pj[el.dataset.pj] = el.value; return change() }
  if (el.id === 'appel') {
    S.appel_idx = el.value === 'custom' ? 'custom' : +el.value
    rendrePolitesses()
    return change()
  }
  if (el.id === 'politesse') { S.pol_idx = el.value === 'custom' ? 'custom' : +el.value; rendrePolitesses(); return change() }
  if (!k) return
  S[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value
  if (el.type === 'range') el.parentElement.querySelector('output').textContent = valeurDe(k, S[k])
  if (k === 'appel_custom') rendrePolitesses()
  // Le nom commence par une civilité : la formule d'appel suit, si elle est encore celle du départ.
  if (k === 'dst_attn') accorder()
  change()
})
function accorder() {
  const suit = [0, 1, 2].includes(S.appel_idx) ? appelSelon(S.dst_attn) : null
  if (suit !== null && suit !== S.appel_idx) { S.appel_idx = suit; $('#appel').value = String(suit); rendrePolitesses() }
}

/** Un contact du carnet, choisi dans la fenêtre du coffre : il remplit le destinataire, et rien d'autre. */
function recevoirContact(c) {
  const avant = structuredClone(S)
  for (const k of DESTINATAIRE) S[k] = String(c[k] ?? '')
  accorder()
  remplir()
  change()
  message('Le destinataire est rempli', ['Annuler', () => { S = avant; remplir(); change() }])
}
sur('contact', recevoirContact)

// ---------- les commandes ----------
async function choisirAdresse() {
  const carnet = await appeler('documents.carnet')
  const d = document.createElement('dialog')
  d.className = 'as-fenetre et-fenetre-large'
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">adresses</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <div class="as-fenetre__corps"><h2 class="as-titre as-titre--section-ecran">Choisir une adresse</h2><p>Celles de vos candidatures, et de vos courriers déjà faits. Choisir une candidature y rattache le courrier.</p>
    <label class="as-masque" for="chercher">Chercher</label><input class="as-champ__saisie" id="chercher" type="search" placeholder="Structure, personne…"><ul class="et-liste" id="carnet"></ul></div>`)
  document.body.append(d)
  const rendreCarnet = () => {
    const l = carnet.filter((x) => cherche(sansAccents(`${x.nom} ${x.detail}`), $('#chercher', d).value))
    poser($('#carnet', d), l.length ? html`${l.map((x) => html`<li class="et-ligne"><button class="et-ligne__texte" type="button" data-faire="prendre" data-source="${x.source}" data-id="${x.id}"><b>${x.nom}</b><span>${[x.source === 'candidature' ? 'Candidature' : 'Courrier', x.detail].filter(Boolean).join(' · ')}</span></button></li>`)}` : html`<li class="et-vide">${carnet.length ? 'Aucune adresse ne correspond.' : 'Aucune adresse pour l’instant.'}</li>`)
  }
  rendreCarnet()
  $('#chercher', d).addEventListener('input', rendreCarnet)
  d.addEventListener('close', () => d.remove())
  d.addEventListener('click', (e) => { if (e.target === d) d.close() })
  boutons(d, {
    fermer: () => d.close(),
    prendre: tenter(async (b) => {
      if (b.dataset.source === 'candidature') await lier(b.dataset.id)
      else { const { donnees } = await appeler('documents.lire', b.dataset.id); for (const k of [...DESTINATAIRE, 'dst_attn_first']) if (donnees[k] !== undefined) S[k] = donnees[k] }
      d.close()
      remplir()
      change()
    }),
  })
  d.showModal()
}

async function appliquer(modele) {
  if (S.corps.trim() && !await confirmer({ titre: `Appliquer « ${modele.nom} »`, texte: 'Le texte actuel sera remplacé.', oui: 'Remplacer' })) return
  Object.assign(S, { objet: modele.objet, corps: modele.corps, pol_idx: modele.politesse, kind: modele.kind ?? 'courrier' })
  if (modele.mention !== undefined) S.mention = modele.mention
  if (modele.ref !== undefined) S.ref = modele.ref
  if (modele.pj && !S.pj.some((x) => x?.trim())) S.pj = [...modele.pj]
  if (candidature) S.corps = S.corps.replaceAll('[nom de l’entreprise]', S.dst_org || '[nom de l’entreprise]')
  remplir()
  change()
  message('Modèle appliqué : remplacez ce qui est entre crochets')
}

const enregistre = (action) => tenter(async () => { await atelier.enregistrer(); if (atelier.id) await action(atelier.id); else message('Ce courrier est encore vide') })
boutons(document.body, {
  accueil: () => appeler('app.accueil'),
  modele: tenter((b) => appliquer(MODELES[b.dataset.i])),
  carnet: tenter(choisirAdresse),
  contact: tenter(() => appeler('documents.contact', 'courrier')),
  'au-carnet': tenter(async () => { if (!DESTINATAIRE.some((k) => S[k]?.trim())) return message('Remplissez d’abord le destinataire.'); await appeler('documents.auCarnet', depuisCourrier(S)); message('Le coffre s’ouvre : gardez-y ce contact.') }),
  fiche: tenter(async () => { Object.assign(S, depuisFiche(await appeler('fiche.lire'))); remplir(); change(); message('Votre fiche est reprise') }),
  recoller: () => { S.corps = recoller(S.corps); remplir(); change(); message('Phrases recollées') },
  copier: tenter(async () => { await appeler('app.copier', texteBrut(S)); message('Texte copié') }),
  repartir: enregistre((id) => appeler('documents.ouvrir', 'courriers', { nouveau: 1, modele: id })),
  montrer: enregistre((id) => appeler('documents.montrer', id)),
  versions: enregistre(async (id) => {
    if (!(await appeler('documents.versions', id)).length) return message('Pas encore de version gardée : il y en a une à chaque PDF')
    await versions({ id, titre: resume(S).titre })
  }),
  'ajouter-pj': () => { S.pj.push(''); rendrePj(); $$('[data-pj]').at(-1).focus(); atelier.touche() },
  'retirer-pj': (b) => { S.pj.splice(+b.dataset.i, 1); rendrePj(); change() },
  ajuster,
  agrandir: () => feuille.changer(0.1),
  reduire: () => feuille.changer(-0.1),
})

poser($('#mention'), html`${MENTIONS.map(([v, nom]) => html`<option value="${v}">${nom}</option>`)}`)
poser($('#modeles'), html`${[...new Set(MODELES.map((x) => x.groupe))].map((g, i) => html`${i > 0 && html`<hr>`}<p class="et-genre" style="padding:6px 16px">${g}</p>${MODELES.map((x, j) => x.groupe === g && html`<button type="button" data-faire="modele" data-i="${j}">${x.nom}</button>`)}`)}`)

await tenter(charger)()
remplir()
redessiner()
if (!S.exp_nom) $('#b-expediteur').open = true
atelier.surEtat(depart)
if (demande.contact) accorder()
if (demande.candidature || demande.modele || demande.contact) atelier.touche()
document.fonts.ready.then(() => { redessiner(); atelier.faire(demande.faire) })
document.fonts.addEventListener('loadingdone', () => rendreFeuille())
