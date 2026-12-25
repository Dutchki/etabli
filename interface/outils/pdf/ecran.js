// L'atelier PDF : réunir, mettre dans l'ordre, remplir, signer, alléger.

import { appeler, sur, taille } from '../../commun/api.js'
import { Atelier } from '../../commun/atelier.js'
import { confirmer, message, saisir, tenter } from '../../commun/dialogue.js'
import { $, $$, attendre, boutons, html, pluriel, poser } from '../../commun/html.js'
import { versions } from '../../documents/actions.js'
import { choisir as choisirDansEtabli } from './choisir.js'
import { ENCRES, LIMITES, ajouterSource, extraire, idNeuf, normaliser, partout, quart, remplacerSource, retirer, tourner, vide } from './donnees.js'
import { enOctets, fabriquer } from './fabrique.js'
import { Feuilles } from './feuilles.js'
import { grille, poses } from './gestes.js'
import { ouvrir, preparer, remettre, reponses, travailler } from './moteur.js'
import { resume, sansExtension } from './resume.js'
import { demanderSignature } from './signature.js'

const demande = Object.fromEntries(new URLSearchParams(location.search))
let S = normaliser()
let candidature = null // la fiche liée : { id, org }
let signature = null // celle de la fiche, ou celle de cette fois
const fichiers = new Map() // source → { octets, doc } ; ce qui a servi une fois reste là, pour « Annuler »
const choisies = new Set()
let outil = null
let enCours = false

const etat = $('#etat')
const dire = (t) => { etat.textContent = [candidature && `Candidature : ${candidature.org}`, t].filter(Boolean).join(' · ') }
const atelier = new Atelier('pdf', () => ({ ...resume(S), donnees: S, candidature: candidature?.id ?? '' }), {
  id: demande.id ?? null,
  surEtat: (t) => { if (!enCours) dire(t) },
  avant: garder,
  recevoir: (d) => { S = normaliser(d); ouvrirSources().then(tout) },
})

let rangees = new Set() // les sources du dernier enregistrement
/**
 * Les fichiers apportés vont dans le dossier Établi au premier enregistrement, pas avant : regarder un PDF ne laisse rien.
 * Une page retirée puis reprise par « Annuler » y remet aussi le sien : sa copie a pu être rangée entre-temps.
 */
async function garder() {
  for (const s of S.sources) {
    const octets = fichiers.get(s.id)?.octets
    if (octets && !(s.cle && rangees.has(s.id))) s.cle = (await appeler('pdf.garder', octets)).cle
  }
  rangees = new Set(S.sources.map((s) => s.id))
}

// ---------- à l'écran ----------
const feuilles = new Feuilles({
  lire: () => S, fichiers, grille: $('#grille'), liste: $('#feuilles'), scene: $('#scene'), zoom: $('#zoom'),
  surReponse: (id) => { if (!caseEnCours) { memoriser(); caseEnCours = true } S.champs[id] = reponses(fichiers.get(id).doc); atelier.touche(); resumer(); vignettesBientot(id) },
})
let caseEnCours = false // une case remplie s'annule d'un coup, pas lettre par lettre
$('#feuilles').addEventListener('focusin', () => { caseEnCours = false })
const vignettesBientot = attendre((id) => feuilles.refaire(id), 700)

const tout = tenter(async () => {
  for (const id of choisies) if (!S.pages.some((p) => p.id === id)) choisies.delete(id)
  if (feuilles.prise && !S.poses.some((p) => p.id === feuilles.prise)) feuilles.prise = null
  resumer()
  remplir()
  await feuilles.synchroniser()
  feuilles.choisir(choisies)
  reglages()
})
const change = () => { tout(); atelier.touche() }

function resumer() {
  const r = resume(S), n = S.pages.length, champs = S.sources.filter((s) => s.formulaire)
  $('#nom').textContent = n || S.nom ? r.titre : 'Nouveau PDF'
  document.title = r.titre
  $('#nom-pdf').placeholder = n ? resume({ ...S, nom: '' }).titre : ''
  $('#depot').hidden = n > 0
  $('#r-pages').textContent = n ? [pluriel(n, 'page'), S.sources.length > 1 && pluriel(S.sources.length, 'fichier')].filter(Boolean).join(', ') : ''
  $('#b-formulaire').hidden = !champs.length
  $('#r-formulaire').textContent = champs.length ? `${pluriel(champs.reduce((t, s) => t + s.formulaire, 0), 'case')} à remplir sur la page` : ''
  $('#r-filigrane').textContent = S.filigrane.texte.trim() || 'aucun'
  $('#r-taille').textContent = (LIMITES.find(([v]) => v === S.limite)?.[1] ?? '').toLowerCase()
  $('#b-pdf').disabled = !n || enCours
  for (const b of $$('.pd-outils button')) b.disabled = !n
  choix()
  avis()
}
function remplir() {
  const poserSi = (el, v) => { if (document.activeElement !== el) el.value = v }
  poserSi($('#nom-pdf'), S.nom)
  poserSi($('#f-texte'), S.filigrane.texte)
  $('#f-fondre').checked = S.filigrane.fondre
  $('#figer').checked = S.figer
  $('#limite').value = String(S.limite)
}
function choix() {
  const n = choisies.size, l = S.pages.filter((p) => choisies.has(p.id))
  poser($('#choix'), !S.pages.length ? '' : !n ? html`<span>Glissez une page pour la déplacer, cliquez pour la choisir.</span>` : html`<b>${pluriel(n, 'page choisie', 'pages choisies')}</b>
    <button class="et-lien" type="button" data-faire="gauche">Tourner à gauche</button><button class="et-lien" type="button" data-faire="droite">Tourner à droite</button>
    ${n < S.pages.length && html`<button class="et-lien" type="button" data-faire="extraire" title="Un autre PDF, avec ces pages seulement">Extraire</button>`}
    ${l.length > 1 && l.length < 5 && html`<button class="et-lien" type="button" data-faire="planche" title="Le recto et le verso d’une carte, par exemple">Mettre sur une même feuille</button>`}
    <button class="et-lien et-lien--doux" type="button" data-faire="retirer">Retirer</button>`)
  for (const [b, vrai] of [['filigrane-toutes', !S.filigrane.pages], ['filigrane-choisies', !!S.filigrane.pages]]) $(`[data-faire=${b}]`).setAttribute('aria-pressed', String(vrai))
}
const MOIS = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' })
const plusRecents = new Map() // source → { date, titre } : le document d'Établi a un PDF plus récent
const filigranePropose = () => `Copie réservée à ${candidature.org}, ${MOIS.format(new Date())}`
function avis() {
  const de = (cle) => S.sources.filter((s) => s[cle]).map((s) => `« ${sansExtension(s.nom)} »`).join(', ')
  const manquent = S.sources.filter((s) => s.cle && fichiers.has(s.id) && !fichiers.get(s.id).doc)
  const propose = candidature && !S.filigrane.texte.trim() ? filigranePropose() : ''
  poser($('#propose'), propose ? html`<button class="et-lien" type="button" data-faire="filigrane-propose">Écrire « ${propose} »</button>` : '')
  poser($('#avis'), html`
    ${S.sources.filter((s) => plusRecents.has(s.id)).map((s) => html`<div class="et-note et-note--appui"><p><b>« ${plusRecents.get(s.id).titre} » a un PDF plus récent.</b> <button class="et-lien" type="button" data-faire="mettre-a-jour" data-source="${s.id}">Prendre le nouveau</button></p></div>`)}
    ${manquent.length > 0 && html`<div class="et-note et-note--appui"><p><b>Il manque ${pluriel(manquent.length, 'fichier')} :</b> ${manquent.map((s) => s.nom).join(', ')}. S’il est à la corbeille, remettez-le à sa place ; sinon, retirez ces pages.</p></div>`}
    ${de('signe') && html`<div class="et-note"><p>${de('signe')} porte une signature électronique. Elle ne vaut que pour le fichier d’origine : si elle compte, envoyez-le aussi, tel quel.</p></div>`}
    ${de('calcule') && html`<div class="et-note"><p>${de('calcule')} calcule des cases tout seul dans Adobe Reader. Ici, écrivez les totaux vous-même.</p></div>`}
    ${de('enImages') && html`<div class="et-note"><p>${de('enImages')} est abîmé : ses pages sont reprises en images.</p></div>`}`)
}

// ---------- annuler, rétablir ----------
const pile = [], futur = []
const memoriser = () => { pile.push(JSON.stringify(S)); if (pile.length > 80) pile.shift(); futur.length = 0 }
/** Un changement qui s'annule. `action` rend false si rien n'a bougé. */
function faire(action) {
  const avant = JSON.stringify(S)
  if (action() === false) return false
  pile.push(avant)
  futur.length = 0
  change()
  return true
}
const remonter = (de, vers) => tenter(async () => {
  const avant = de.pop()
  if (!avant) return
  vers.push(JSON.stringify(S))
  // Le nom, le texte du filigrane et la limite se tapent dans leurs cases : revenir sur une page n'y touche pas.
  const { nom, limite, figer, filigrane: { texte, fondre } } = S
  S = JSON.parse(avant)
  if (S.nom) Object.assign(S, { nom })
  Object.assign(S, { limite, figer, filigrane: { ...S.filigrane, texte, fondre } })
  caseEnCours = false
  for (const s of S.sources) if (fichiers.get(s.id)?.doc) remplacerReponses(s.id)
  await ouvrirSources()
  change()
})
const annuler = remonter(pile, futur), retablir = remonter(futur, pile)
/** Le formulaire à l'écran reprend les réponses de l'assemblage. */
function remplacerReponses(id) {
  const { doc } = fichiers.get(id), la = reponses(doc), voulues = S.champs[id] ?? {}
  if (JSON.stringify(la) === JSON.stringify(voulues)) return
  for (const k of Object.keys(la)) doc.annotationStorage.remove(k)
  remettre(doc, voulues)
  feuilles.refaire(id, { grandes: true })
}

// ---------- les fichiers ----------
async function ouvrirSources() {
  for (const s of S.sources) {
    if (fichiers.get(s.id)?.doc) continue
    try {
      const octets = await appeler('pdf.source', s.cle), doc = await ouvrir(octets)
      remettre(doc, S.champs[s.id])
      fichiers.set(s.id, { octets, doc })
    } catch (e) { console.error(e); fichiers.set(s.id, { octets: null, doc: null }) }
  }
}

const occuper = (texte) => { enCours = !!texte; if (texte) dire(texte); $('#b-pdf').disabled = enCours || vide(S) }

/** Apporte des fichiers : { nom, octets, type, de }. Rend les pages ajoutées. */
async function apporter(liste, avant = null, { souvenir = true } = {}) {
  const neuves = [], rates = []
  const depart = JSON.stringify(S)
  try {
    for (const [i, f] of liste.entries()) {
      occuper(liste.length > 1 ? `Lecture de ${f.nom} (${i + 1} sur ${liste.length})…` : `Lecture de ${f.nom}…`)
      try {
        const r = await preparer(f, {
          dire: occuper,
          motDePasse: (essai) => saisir({ titre: 'Ce PDF est protégé', libelle: `Mot de passe de « ${f.nom} »`, aide: `${essai ? 'Ce n’est pas le bon. ' : ''}Il s’ouvre ici, sur cet ordinateur. La copie gardée par Établi n’aura plus de mot de passe.`, oui: 'Ouvrir', secret: true }),
        })
        if (!r) continue
        fichiers.set(r.source.id, { octets: r.octets, doc: r.doc })
        neuves.push(...ajouterSource(S, r.source, avant))
      } catch (e) { console.error(e); rates.push(e.message) }
    }
  } finally { occuper('') }
  // Le nom du premier fichier, une fois pour toutes : il ne change pas quand les pages bougent.
  if (neuves.length && !S.nom.trim()) S.nom = resume(S).titre
  if (neuves.length) { if (souvenir) { pile.push(depart); futur.length = 0; change() } else await tout() }
  dire('')
  if (rates.length) message(rates.length > 1 ? `${rates[0]} (et ${rates.length - 1} de plus)` : rates[0])
  return neuves
}
const deFichiers = (l) => Promise.all([...l].map(async (f) => ({ nom: f.name, type: f.type, octets: new Uint8Array(await f.arrayBuffer()) })))
const deposer = tenter(async (l, avant = null) => { const n = await apporter(await deFichiers(l), avant); if (n.length) { choisies.clear(); feuilles.montrer(n[0].id) } })

function choisirFichiers() {
  const c = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: '.pdf,application/pdf,.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp', id: 'choisir-fichiers', hidden: true })
  $('#choisir-fichiers')?.remove()
  document.body.append(c)
  c.addEventListener('change', () => { deposer(c.files); c.remove() })
  c.click()
}
const prendre = tenter(async () => {
  const l = await choisirDansEtabli({ moi: atelier.id ?? '', candidature, dernierCv: await dernierCv() })
  if (l === null) return choisirFichiers()
  if (!l.length) return
  await apporter(await Promise.all(l.map((x) => appeler('pdf.prendre', { quoi: x.quoi, id: x.id, candidature: x.candidature }))))
})
/** Le CV du dernier dossier fait pour une candidature : sans doute celui qu'on veut encore. */
async function dernierCv() {
  if (!candidature) return null
  const docs = await appeler('documents.lister'), cvs = new Set(docs.filter((d) => d.outil === 'cv').map((d) => d.id))
  for (const d of docs.filter((x) => x.outil === 'pdf' && x.candidature && x.id !== atelier.id).slice(0, 5)) {
    const s = (await appeler('documents.lire', d.id)).donnees.sources?.find((x) => cvs.has(x.de?.document))
    if (s) return s.de.document
  }
  return null
}

/** Un courrier ou un CV refait depuis : le PDF pris ici n'est plus le dernier. */
const comparer = tenter(async () => {
  const docs = new Map((await appeler('documents.lister')).map((d) => [d.id, d]))
  plusRecents.clear()
  for (const s of S.sources) { const d = docs.get(s.de?.document); if (d?.pdf && d.pdf.date > s.de.date) plusRecents.set(s.id, { titre: d.titre }) }
  avis()
})
sur('documents', comparer)

async function mettreAJour(id) {
  const s = S.sources.find((x) => x.id === id), { titre } = plusRecents.get(id), f = await appeler('pdf.prendre', { quoi: 'document', id: s.de.document })
  const r = await preparer(f)
  fichiers.set(r.source.id, { octets: r.octets, doc: r.doc })
  plusRecents.delete(id)
  faire(() => remplacerSource(S, id, r.source))
  message(`« ${titre} » est à jour`, ['Annuler', annuler])
}

// ---------- les pages ----------
const mains = grille({
  lire: () => S, grille: $('#grille'), choisies,
  changer: (action) => { faire(action); feuilles.choisir(choisies) },
  surChoix: (id) => { feuilles.choisir(choisies); choix(); if (id) feuilles.montrer(id) },
  retirer: () => retirerPages([...choisies]),
  deposer,
})
function retirerPages(ids) {
  if (!ids.length) return
  const i = S.pages.findIndex((p) => p.id === ids[0])
  faire(() => retirer(S, ids))
  const suivante = S.pages[Math.min(i, S.pages.length - 1)]?.id
  if (suivante && document.activeElement === document.body) mains.viser(suivante)
  message(pluriel(ids.length, 'page retirée', 'pages retirées'), ['Annuler', annuler])
}
const pageDe = (b) => b.closest('[data-page]').dataset.page

const enregistre = (action) => tenter(async () => { atelier.change ||= !atelier.id && !vide(S); await atelier.enregistrer(); if (atelier.id) await action(atelier.id); else message('Ce PDF est encore vide') })

const extrairePages = enregistre(async () => {
  const ids = S.pages.filter((p) => choisies.has(p.id)).map((p) => p.id)
  const nom = await saisir({ titre: 'Un autre PDF, avec ces pages', libelle: 'Nom du nouveau PDF', valeur: `${resume(S).titre}, ${ids.length > 1 ? `${ids.length} pages` : `page ${S.pages.findIndex((p) => p.id === ids[0]) + 1}`}`, oui: 'Extraire' })
  if (!nom) return
  const E = extraire(S, ids, nom), { id } = await appeler('pdf.creer', { ...resume(E), donnees: E })
  await appeler('documents.ouvrir', 'pdf', { id })
})

/** Deux, trois ou quatre pages sur une seule feuille : ce qui y est écrit y reste, mais ne se modifie plus. */
const mettreSurUneFeuille = tenter(async () => {
  const ids = S.pages.filter((p) => choisies.has(p.id)).map((p) => p.id), E = extraire(S, ids, 'planche')
  E.filigrane = { texte: '', fondre: false, pages: null }
  occuper('Mise en page…')
  try {
    const { octets } = await fabriquer(E, fichiers, { dire: occuper, limite: 0 })
    const feuille = await travailler('planche', { octets }), noms = [...new Set(E.sources.map((s) => sansExtension(s.nom)))]
    const r = await preparer({ nom: `${noms.slice(0, 2).join(' et ')}.pdf`, octets: feuille })
    fichiers.set(r.source.id, { octets: r.octets, doc: r.doc })
    faire(() => { const [neuve] = ajouterSource(S, r.source, ids[0]); retirer(S, ids); choisies.clear(); choisies.add(neuve.id) })
  } finally { occuper('') }
  dire('')
  message('Les pages sont sur une même feuille', ['Annuler', annuler])
})

// ---------- écrire, cocher, dater, signer ----------
const ASTUCES = { texte: 'Cliquez à l’endroit où écrire.', croix: 'Cliquez dans chaque case à cocher.', date: 'Cliquez à l’endroit où mettre la date.', signature: 'Cliquez à l’endroit où signer.' }
function prendreOutil(o) {
  outil = o
  $('#scene').classList.toggle('pd-scene--pose', !!o)
  $('#astuce').hidden = !o
  if (o) $('#astuce-texte').textContent = ASTUCES[o]
  for (const b of $$('[data-outil]')) b.setAttribute('aria-pressed', String(b.dataset.outil === o))
}
const deux = (n) => String(n).padStart(2, '0')
const aujourdhui = () => { const d = new Date(); return `${deux(d.getDate())}/${deux(d.getMonth() + 1)}/${d.getFullYear()}` }
let dernierTexte = { taille: 11, encre: 'noire', police: 'sans', gras: false, ecart: 0 } // un texte reprend le style du précédent
let largeurSignature = 150

function placer(o, page, { x, y }) {
  const commun = { id: idNeuf(), page: page.id, angle: quart(-page.tour) }
  // Le point cliqué est le milieu d'une croix ou d'une signature, et le début de la ligne pour un texte.
  const decale = (dx, dy) => { const [u, v] = { 0: [dx, dy], 90: [-dy, dx], 180: [-dx, -dy], 270: [dy, -dx] }[commun.angle]; return { x: x + u, y: y + v } }
  let p
  if (o === 'signature') { const l = largeurSignature, h = (l * signature.h) / signature.l; p = { ...commun, type: 'signature', ...decale(-l / 2, -h / 2), largeur: l, encre: 'noire', dessin: signature } }
  else if (o === 'croix') p = { ...commun, type: 'texte', texte: '×', ...dernierTexte, taille: 18, gras: false, ecart: 0, ...decale(-5.3, -11) }
  else p = { ...commun, type: 'texte', texte: o === 'date' ? aujourdhui() : '', ...dernierTexte, ...(o === 'date' ? { ecart: 0 } : {}), ...decale(0, -dernierTexte.taille * 0.6) }
  if (p.type === 'texte' && !p.texte) { memoriser(); S.poses.push(p) } else faire(() => { S.poses.push(p) })
  feuilles.prise = o === 'croix' ? null : p.id
  feuilles.poserPage(page.id)
  if (o !== 'croix') prendreOutil(null)
  if (o === 'texte') stylo.ecrire(p.id)
  else if (o !== 'croix') $(`.pd-page [data-pose="${p.id}"]`)?.focus({ preventScroll: true })
  reglages()
}

const stylo = poses({
  lire: () => S, feuilles, outil: () => outil, placer,
  prendre: (id) => {
    const avant = S.poses.find((p) => p.id === feuilles.prise)
    feuilles.prise = id
    if (avant && avant.id !== id) feuilles.poserPage(avant.page)
    const p = S.poses.find((x) => x.id === id)
    if (p) feuilles.poserPage(p.page)
    reglages()
  },
  avant: memoriser,
  change: (page) => { atelier.touche(); feuilles.poserPage(page) },
  retirer: (id) => retirerPose(id),
})
function retirerPose(id) {
  const p = S.poses.find((x) => x.id === id)
  if (!p) return
  const pleine = p.type !== 'texte' || p.texte.trim()
  if (pleine) memoriser()
  S.poses = S.poses.filter((x) => x.id !== id)
  if (feuilles.prise === id) feuilles.prise = null
  feuilles.poserPage(p.page)
  reglages()
  atelier.touche()
  if (pleine) message(p.type === 'texte' ? 'Texte retiré' : 'Signature retirée', ['Annuler', annuler])
}

const fr = (n) => String(Math.round(n * 10) / 10).replace('.', ',')
/** Les réglages de ce qui est choisi sur la page. */
function reglages() {
  const p = S.poses.find((x) => x.id === feuilles.prise), z = $('#reglages')
  z.hidden = !p
  if (!p) return
  const plusMoins = (nom, cle, dit) => html`<span>${nom} <button type="button" data-faire="regler" data-cle="${cle}" data-sens="-1" aria-label="${nom} : moins">−</button>${dit}<button type="button" data-faire="regler" data-cle="${cle}" data-sens="1" aria-label="${nom} : plus">+</button></span>`
  const encres = html`<span class="et-choix" role="group" aria-label="Encre">${Object.keys(ENCRES).map((e) => html`<button type="button" data-faire="encre" data-encre="${e}" aria-pressed="${String(p.encre === e)}">${e === 'noire' ? 'Noir' : 'Bleu'}</button>`)}</span>`
  poser(z, html`${p.type === 'texte'
    ? html`${plusMoins('Taille', 'taille', fr(p.taille))}${plusMoins('Écart des lettres', 'ecart', fr(p.ecart))}${encres}
      <span class="et-choix" role="group" aria-label="Police">${[['sans', 'Droite'], ['serif', 'Classique'], ['chasse', 'Machine']].map(([id, n]) => html`<button type="button" data-faire="police" data-police="${id}" aria-pressed="${String(p.police === id)}">${n}</button>`)}<button type="button" data-faire="gras" aria-pressed="${String(p.gras)}">Gras</button></span>`
    : html`${plusMoins('Taille', 'largeur', `${Math.round((p.largeur / 72) * 25.4)} mm`)}${p.dessin.trait && encres}`}
    ${S.pages.length > 1 && html`<button class="et-lien" type="button" data-faire="partout">Mettre sur chaque page</button>`}
    <button class="et-lien et-lien--doux" type="button" data-faire="retirer-pose">Retirer</button>`)
}
const surPose = (action) => (b) => {
  const p = S.poses.find((x) => x.id === feuilles.prise)
  if (!p) return
  memoriser()
  action(p, b)
  if (p.type === 'texte' && p.texte !== '×') dernierTexte = { taille: p.taille, encre: p.encre, police: p.police, gras: p.gras, ecart: p.ecart }
  if (p.type === 'signature') largeurSignature = p.largeur
  feuilles.poserPage(p.page)
  reglages()
  atelier.touche()
}
const borner = (v, a, b) => Math.min(b, Math.max(a, v))

const signer = tenter(async (nouvelle = false) => {
  if (signature && !nouvelle) return prendreOutil('signature')
  const r = await demanderSignature(signature)
  if (!r) return
  signature = r.signature
  if (signature) prendreOutil('signature') // tout de suite : un clic sur la page ne doit pas se perdre pendant que la fiche s'écrit
  if (r.garder) await appeler('fiche.signer', signature)
  if (!signature) message('Votre signature n’est plus dans votre fiche')
})

// ---------- le PDF ----------
const pdf = tenter(async () => {
  if (vide(S) || enCours) return
  document.activeElement?.blur?.()
  if (S.sources.some((s) => !fichiers.get(s.id)?.octets)) return message('Un fichier de ce PDF manque : retirez ses pages, ou remettez-le dans le dossier.')
  occuper('Préparation…')
  let r
  try { r = await fabriquer(S, fichiers, { dire: occuper }) } finally { occuper('') }
  dire('')
  if (!r.atteint && !await confirmer({
    titre: 'La limite n’est pas atteinte',
    texte: [`Au plus léger, ce PDF fait ${taille(r.octets.length)}, pour une limite de ${taille(enOctets(S.limite))}.`, r.images ? 'Retirez une page, ou envoyez-le en deux fois.' : 'Il ne contient pas d’image à alléger : retirez une page, ou envoyez-le en deux fois.'],
    oui: 'L’enregistrer quand même',
  })) return
  const nom = resume(S).nomFichier
  const suite = candidature ? [['Noter l’envoi', tenter(async () => {
    const c = await appeler('candidatures.noterEnvoi', candidature.id, `Dossier envoyé (${nom}.pdf)`)
    message(`Envoi noté dans la candidature ${c.org}`)
  })]] : []
  await atelier.pdf(nom, suite, r.octets)
})
sur('pdf', pdf)

// ---------- les commandes ----------
$('#formulaire').addEventListener('submit', (e) => e.preventDefault())
$('#limite').append(...LIMITES.map(([v, n]) => new Option(n, v)))
$('#nom-pdf').addEventListener('input', (e) => { S.nom = e.target.value; resumer(); atelier.touche() })
$('#f-texte').addEventListener('input', (e) => { S.filigrane.texte = e.target.value; resumer(); feuilles.poserPartout(); atelier.touche() })
$('#f-fondre').addEventListener('change', (e) => { S.filigrane.fondre = e.target.checked; atelier.touche() })
$('#figer').addEventListener('change', (e) => { S.figer = e.target.checked; atelier.touche() })
$('#limite').addEventListener('change', (e) => { S.limite = +e.target.value; resumer(); atelier.touche() })

boutons(document.body, {
  accueil: () => appeler('app.accueil'),
  pdf,
  ajouter: choisirFichiers,
  etabli: prendre,
  gauche: () => { faire(() => tourner(S, [...choisies], -90)); feuilles.montrer([...choisies][0]) },
  droite: () => { faire(() => tourner(S, [...choisies], 90)); feuilles.montrer([...choisies][0]) },
  retirer: () => retirerPages([...choisies]),
  extraire: extrairePages,
  planche: mettreSurUneFeuille,
  'tourner-page': (b) => faire(() => tourner(S, [pageDe(b)], 90)),
  'retirer-page': (b) => retirerPages([pageDe(b)]),
  'filigrane-propose': () => { S.filigrane.texte = filigranePropose(); remplir(); resumer(); feuilles.poserPartout(); atelier.touche() },
  'filigrane-toutes': () => faire(() => { S.filigrane.pages = null }),
  'filigrane-choisies': () => { if (!choisies.size) return message('Choisissez d’abord des pages dans la grille.'); faire(() => { S.filigrane.pages = [...choisies] }) },
  'mettre-a-jour': tenter((b) => mettreAJour(b.dataset.source)),
  outil: (b) => { const o = b.dataset.outil; if (o === outil) prendreOutil(null); else if (o === 'signature') signer(); else prendreOutil(o) },
  signature: () => signer(true),
  'ranger-outil': () => prendreOutil(null),
  regler: surPose((p, b) => {
    const s = +b.dataset.sens
    if (b.dataset.cle === 'taille') p.taille = borner(p.taille + s * (p.taille >= 16 ? 2 : 1), 4, 96)
    if (b.dataset.cle === 'ecart') p.ecart = borner(p.ecart + s * 0.5, -2, 40)
    if (b.dataset.cle === 'largeur') p.largeur = borner(p.largeur * (s > 0 ? 1.1 : 1 / 1.1), 24, 1000)
  }),
  encre: surPose((p, b) => { p.encre = b.dataset.encre }),
  police: surPose((p, b) => { p.police = b.dataset.police }),
  gras: surPose((p) => { p.gras = !p.gras }),
  partout: () => { let n = 0; faire(() => { n = partout(S, feuilles.prise) }); message(`Posé aussi sur ${pluriel(n, 'autre page', 'autres pages')}`, ['Annuler', annuler]) },
  'retirer-pose': () => retirerPose(feuilles.prise),
  agrandir: () => feuilles.agrandir(0.15),
  reduire: () => feuilles.agrandir(-0.15),
  montrer: enregistre((id) => appeler('documents.montrer', id)),
  dupliquer: enregistre(async (id) => {
    const titre = await saisir({ titre: 'Dupliquer ce PDF', libelle: 'Nom du nouveau PDF', valeur: `${resume(S).titre} (copie)`, oui: 'Dupliquer' })
    if (titre) { const n = await appeler('documents.dupliquer', id, titre); await appeler('documents.ouvrir', 'pdf', { id: n.id }) }
  }),
  versions: enregistre(async (id) => {
    if (!(await appeler('documents.versions', id)).length) return message('Pas encore de version gardée : il y en a une à chaque PDF')
    await versions({ id, titre: resume(S).titre })
  }),
})

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && outil) return prendreOutil(null)
  const la = document.activeElement
  if (la?.isContentEditable || la?.matches?.('input:not([type=checkbox], [type=radio]), textarea, select')) return
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? retablir() : annuler() }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); retablir() }
})
// Un fichier lâché ailleurs que dans la grille va à la fin.
document.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); document.body.classList.add('pd-survol') } })
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('pd-survol') })
document.addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('pd-survol'); if (e.dataTransfer.files.length) deposer(e.dataTransfer.files) })

// ---------- au départ ----------
await tenter(async () => {
  const fiche = await appeler('fiche.lire')
  signature = fiche.signature
  const lier = async (id) => { const c = (await appeler('candidatures.lire')).candidatures.find((x) => x.id === id); if (c) candidature = { id: c.id, org: c.org } }
  if (demande.id) {
    const doc = await appeler('documents.lire', demande.id)
    S = normaliser(doc.donnees)
    rangees = new Set(S.sources.map((s) => s.id))
    atelier.connaitre(doc)
    if (doc.candidature) await lier(doc.candidature)
    await ouvrirSources()
    await tout()
    dire('')
    return comparer()
  }
  if (demande.candidature) {
    await lier(demande.candidature)
    if (candidature) S.nom = ['Candidature', [fiche.prenom, fiche.nom].filter(Boolean).join(' '), candidature.org].filter(Boolean).join(' - ')
  }
  await tout()
  dire('')
  if (demande.recus) await apporter(await appeler('pdf.recus'), null, { souvenir: false })
  if (candidature) await prendre()
})()
document.body.dataset.pret = 'oui' // les essais attendent ce moment
