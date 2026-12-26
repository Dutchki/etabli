// La fenêtre du coffre. Fermé, elle n'a que son seuil (seuil.js). Ouvert : trois onglets, les papiers, les contacts, les mots de passe ;
// ce qui se fait depuis chacun, « Nouveau », « Sécurité » ; et ce que le reste d'Établi propose, qui attend ici qu'on l'accepte.

import { confirmer, message, tenter } from '../commun/dialogue.js'
import { $, $$, boutons, html, pluriel, poser } from '../commun/html.js'
import { refermer } from '../commun/menu.js'
import { valeursDe } from '../commun/valeurs.js'
import { direAtelier, fermerAtelier, garderAtelier, ouvrirAtelier as ouvrirPdf } from './atelier.js'
import { nomContact, pourCandidature, pourCourrier } from './carnet.js'
import { choisirContact, editerContact } from './contacts.js'
import { faireExemplaire } from './exemplaires.js'
import { enregistrerTout } from './fiche.js'
import { actif, demander, exigerReconnu, gardien, le, poids } from './liens.js'
import { garderNumerisation } from './numeriser.js'
import { rangerPropose } from './papiers.js'
import { securite } from './securite.js'
import { seuils } from './seuil.js'

const ONGLETS = { papiers: ['Documents', () => import('./papiers.js')], contacts: ['Contacts', () => import('./contacts.js')], secrets: ['Mots de passe', () => import('./secrets.js')] }
/** « Nouveau » : [ce que c'est, l'onglet où il va, son nom, ce qu'on en dit]. */
const NEUFS = [['fichiers', 'papiers', 'Fichiers de l’ordinateur', 'Chiffrés ; l’original part ensuite à la corbeille, si vous le dites'], ['note', 'papiers', 'Note', 'Un texte, écrit ici'], ['numerisation', 'papiers', 'Numériser', 'Du scanner au coffre, sans rien laisser sur le disque'], ['pdf', 'papiers', 'PDF', 'Réunir des papiers, remplir, signer'], ['dossier', 'papiers', 'Dossier'], null, ['contact', 'contacts', 'Contact'], ['secret', 'secrets', 'Mot de passe']]

const vue = $('#vue'), barre = $('#barre'), onglets = $('#onglets')
let infos = { delai: 5, motif: '' }, etat = null, disposition = 'grille', onglet = 'papiers', ecran = null, enAtelier = false

// ---------- ouvert ----------
const ctx = {
  etat: () => etat, rafraichir,
  get vue() { return disposition },
  surVue: (v) => { disposition = v; demander('vue', v).catch(() => {}) },
  ouvrirAtelier: (depart) => ouvrirPdf(depart, ctx),
  /** L'atelier PDF prend toute la fenêtre ; ce qui est derrière ne se voit ni ne se prend plus. */
  surOuverture: (oui) => { enAtelier = oui; vue.hidden = oui; commandes(); if (!oui) setTimeout(proposition) },
}
async function bureau() {
  [etat, disposition] = await Promise.all([gardien('etat'), demander('vue')])
  poser(vue, html`<div class="co-alertes" id="alertes"></div><div id="ecran"></div><div class="co-pied" id="pied"></div>`)
  await aller(onglet)
  await proposition()
}
/** Les onglets et les boutons du haut : ceux de l'atelier, quand il est ouvert. */
function commandes() {
  poser(onglets, enAtelier ? '' : html`${Object.entries(ONGLETS).map(([id, [nom]]) => html`<button type="button" data-faire="onglet" data-id="${id}" ${id === onglet && 'aria-current="page"'}>${nom}</button>`)}`)
  poser(barre, enAtelier ? html`<button class="et-lien" type="button" data-faire="fermer-atelier">Revenir au coffre</button><button class="et-lien" type="button" data-faire="verrouiller">Verrouiller</button>`
    : html`<details class="et-menu et-menu--neuf"><summary class="as-bouton as-bouton--petit">Nouveau</summary><div class="et-menu__volet">${NEUFS.map((n) => (n === null ? html`<hr>` : html`<button type="button" data-faire="neuf" data-quoi="${n[0]}">${n[2]}${n[3] && html`<small>${n[3]}</small>`}</button>`))}</div></details><button class="et-lien" type="button" data-faire="securite">Sécurité</button><button class="et-lien" type="button" data-faire="verrouiller">Verrouiller</button>`)
}
let tour = 0
async function aller(ou) {
  const moi = ++tour, { monter } = await ONGLETS[ou][1](), racine = document.createElement('div')
  if (moi !== tour) return
  ecran?.quitter?.()
  onglet = ou
  commandes()
  $('#ecran').replaceChildren(racine)
  const e = await monter(racine, ctx)
  if (moi !== tour) return
  ecran = e
  entourer()
}
/** Quelque chose a changé : l'état du coffre d'abord, puis ce qu'on regarde. */
async function rafraichir() {
  if (!etat) return
  etat = await gardien('etat')
  await ecran?.rafraichir()
  entourer()
}

/** Ce coffre n'est pas tout à fait celui qu'Établi avait vu ici : pourquoi, et quoi en penser. */
const DOUTES = {
  cle: () => html`<b>Ce coffre n’a pas la clé de celui d’avant.</b> C’est normal si vous l’avez changée ailleurs, ou si vous reprenez un vieux coffre. Sinon, quelqu’un a pu le remplacer\u00a0: n’y rangez rien, et reprenez le vôtre dans une sauvegarde.`,
  version: (d) => html`<b>Ce coffre est plus ancien que celui d’avant.</b> Celui qu’Établi avait vu ici était plus récent (${le(d.vu, { heure: true })}). C’est normal si vous venez de reprendre une sauvegarde. Sinon, quelqu’un a remis une vieille copie : vérifiez ce qui manque.`,
  nombre: (d) => html`<b>Il manque ${pluriel(Math.max(d.manquent, d.avait - d.a), 'document')}.</b> Ce qu’Établi avait vu ici ${le(d.vu, { heure: true })} n’est plus là en entier, et la liste non plus. Reprenez ce qui manque dans une sauvegarde\u00a0: Sécurité, « Un coffre d’avant ».`,
}
/** Au-dessus et en dessous de l'écran : ce qu'il faut savoir du coffre. */
async function entourer() {
  if (!$('#pied')) return
  const a = etat.alertes, bientot = (await gardien('lister', {})).filter((d) => d.expire && Date.parse(d.expire) - Date.now() < 60 * 864e5).sort((x, y) => (x.expire < y.expire ? -1 : 1))
  if (!$('#pied')) return // verrouillé entre-temps
  poser($('#pied'), html`<span>${[pluriel(etat.documents, 'document'), etat.contacts > 0 && pluriel(etat.contacts, 'contact'), etat.secrets > 0 && pluriel(etat.secrets, 'mot de passe', 'mots de passe'), etat.taille > 0 && poids(etat.taille), etat.verifie && `vérifié ${le(etat.verifie.date)}`].filter(Boolean).join(', ')}</span><span>Se verrouille après ${infos.delai} minutes sans activité</span>`)
  poser($('#alertes'), html`
    ${!etat.feuille && html`<div class="et-note et-note--appui"><p><b>La feuille de secours n’est pas faite.</b> Sans elle, une phrase oubliée est un coffre perdu. <button class="et-lien" type="button" data-faire="securite">La faire maintenant</button></p></div>`}
    ${bientot.length > 0 && onglet === 'papiers' && html`<div class="et-note"><p><b>À renouveler :</b> ${bientot.slice(0, 5).map((d, i) => html`${i > 0 && ', '}${d.nom} (${Date.parse(d.expire) < Date.now() ? 'expiré' : 'expire'} ${le(d.expire)})`)}${bientot.length > 5 && ` et ${bientot.length - 5} de plus`}.</p></div>`}
    ${a.ecriture && html`<div class="et-note et-note--appui"><p><b>${a.ecriture}</b> Vos documents se lisent et peuvent sortir, mais rien de nouveau ne se range.</p></div>`}
    ${a.doute && html`<div class="et-note et-note--appui"><p>${DOUTES[a.doute.quoi](a.doute)}</p><button class="et-lien" type="button" data-faire="admettre">C’est voulu</button></div>`}
    ${a.index && html`<div class="et-note"><p>${a.index}</p></div>`}
    ${a.retrouves && html`<div class="et-note"><p>${pluriel(a.retrouves, 'document retrouvé', 'documents retrouvés')} : ils n’étaient plus dans la liste.</p></div>`}
    ${a.manquent && html`<div class="et-note et-note--appui"><p><b>Il manque ${pluriel(a.manquent.length, 'fichier')} dans le dossier du coffre.</b> Ressortez « Le coffre, en entier » d’une sauvegarde, puis choisissez ce dossier dans « Un coffre d’avant ». <button class="et-lien" type="button" data-faire="securite">Sécurité</button></p></div>`}
    ${a.poses && html`<div class="et-note et-note--appui"><p><b>${a.poses.length > 1 ? 'Des fichiers posés' : 'Un fichier posé'} à la main dans le dossier du coffre ${a.poses.length > 1 ? 'n’y sont pas chiffrés' : 'n’y est pas chiffré'} :</b> ${a.poses.slice(0, 4).join(', ')}${a.poses.length > 4 && ` et ${a.poses.length - 4} de plus`}. Déposez-${a.poses.length > 1 ? 'les' : 'le'} dans cette fenêtre, puis supprimez-${a.poses.length > 1 ? 'les' : 'le'} de ce dossier.</p></div>`}
    ${a.illisibles && html`<div class="et-note"><p>${pluriel(a.illisibles.length, 'fichier')} du dossier ne s’${a.illisibles.length > 1 ? 'ouvrent' : 'ouvre'} pas avec cette clé : abîmé, ou venu d’ailleurs. Rien n’y a été touché.</p></div>`}`)
}

// ---------- ce que le reste d'Établi propose ----------
/** Quelqu'un attend un contact ; selon qui, il n'en reçoit que ce qui lui sert. */
const ATTENDENT = {
  courrier: ['Le courrier', 'reçoit son nom et son adresse, rien d’autre.', true, (c) => pourCourrier(c.contact, c.adresse)],
  valeurs: ['L’atelier PDF', 'reçoit de quoi remplir des cases : son nom, ses adresses, ses numéros, ses e-mails. Pas votre note.', false, (c) => ({ titre: c.titre, valeurs: valeursDe(c.contact) })],
  candidature: ['La candidature', 'reçoit son nom, sa fonction, son adresse, ses numéros et ses e-mails. Pas votre note.', true, (c) => pourCandidature(c.contact, c.adresse)],
}
/** Chacune se termine quand sa fenêtre est fermée, qu'on ait dit oui ou non. */
const PROPOSITIONS = {
  exemplaire: async (p) => { let fini; const fermee = new Promise((ok) => { fini = ok }); await faireExemplaire({ ...p, type: 'application/pdf' }, { rafraichir, fini }); await fermee },
  ranger: (p) => rangerPropose(p, ctx),
  /** Un PDF commencé dans Établi : rien n'en est rangé ici avant qu'on ne le dise. */
  atelier: async ({ travail }) => {
    if (travail.fichiers.length && !await confirmer({ chemin: 'coffre', titre: 'Continuer ce PDF ici', texte: [`Un papier du coffre n’en sort pas. C’est donc ${travail.nom ? `« ${travail.nom} »` : 'le PDF que vous faisiez'} qui vient ici, avec ses pages et tout ce que vous y avez posé : vous le finissez dans le coffre.`, 'S’il était enregistré, l’autre reste dans Documents, tel qu’il est.'], oui: 'Continuer ici', prudent: true })) return
    await ctx.ouvrirAtelier({ transmis: travail, choisir: true })
  },
  contact: async ({ contact }) => {
    const nom = nomContact(contact), la = (await gardien('contacts')).filter((x) => x.titre.toLowerCase() === nom.toLowerCase())
    if (onglet !== 'contacts') await aller('contacts')
    await editerContact(null, ctx, { depart: contact, dit: la.length ? `Il y a déjà un contact à ce nom${la[0].contact.org ? `, chez ${la[0].contact.org}` : ''}. Celui-ci s’y ajouterait.` : 'Relisez-le, complétez-le si vous voulez, puis gardez-le.' })
  },
  'choisir-contact': async ({ id, pour, titre }) => {
    const [qui, dit, adresses, garder] = ATTENDENT[pour] ?? ATTENDENT.courrier, c = await choisirContact({ dit: `${titre && titre !== 'Établi' ? `${qui} « ${titre} »` : qui} ${dit}`, adresses })
    if (c) await demander('donner', id, garder(c))
  },
}
/** Devant l'atelier PDF, seul le carnet s'ouvre : le reste changerait ce qu'on est en train de faire. */
const ATTENTE = { exemplaire: 'Un document attend que vous en fassiez un exemplaire', ranger: 'Un document attend d’être rangé dans le coffre', atelier: 'Un autre PDF attend d’être ouvert ici', contact: 'Un contact attend d’être gardé dans le carnet' }
/** Elles attendent que le coffre soit ouvert, puis la fin de ce qui y est ouvert ; une à la fois. */
let enCours = false
const proposition = tenter(async () => {
  if (!etat || enCours || $('dialog[open]')) return
  enCours = true
  let p = null
  try {
    p = await demander('proposition')
    if (p && enAtelier && ATTENTE[p.sorte]) { message(`${ATTENTE[p.sorte]}.`, ['Revenir au coffre', tenter(() => fermerAtelier())]); p = null }
    if (p) await PROPOSITIONS[p.sorte](p)
  } finally {
    // Oubliée une fois sa fenêtre fermée, même si elle a échoué : la suivante a son tour.
    if (p) { await demander('propositionVue', p.id).catch(() => {}); setTimeout(proposition) }
    enCours = false
  }
})

// ---------- les commandes ----------
const seuil = seuils({ vue, barre, motif: () => infos.motif, ouvrir: bureau })
boutons(vue, {
  ...seuil.actions,
  securite: tenter(() => securite({ infos, etat, rafraichir })),
  admettre: tenter(async () => { await gardien('admettre'); await rafraichir() }),
})
boutons($('.et-barre'), {
  onglet: tenter((b) => aller(b.dataset.id)),
  neuf: tenter(async (b) => { exigerReconnu(etat); const [quoi, ou] = NEUFS.find((n) => n?.[0] === b.dataset.quoi); if (onglet !== ou) await aller(ou); await ecran.neuf[quoi]() }),
  securite: tenter(() => securite({ infos, etat, rafraichir })),
  verrouiller: () => demander('verrouiller'),
  'fermer-atelier': tenter(() => fermerAtelier()),
})
refermer()

// ---------- le reste ----------
let vu = 0
for (const quoi of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(quoi, () => { if (Date.now() - vu > 5000) { vu = Date.now(); actif() } }, { passive: true })
// Des fichiers du bureau : sur un dossier, ils y vont ; ailleurs, là où l'on est.
const recoit = (e) => etat && ecran?.deposer && !enAtelier && !$('dialog[open]') && e.dataTransfer.types.includes('Files')
const survol = (oui, sur = null) => { document.body.classList.toggle('co-survol', oui && !sur); for (const x of $$('.et-dossier--ici')) if (x !== sur) x.classList.remove('et-dossier--ici'); sur?.classList.add('et-dossier--ici') }
addEventListener('dragover', (e) => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); if (recoit(e)) survol(true, ecran.cible?.(e) ?? null) })
addEventListener('dragleave', (e) => { if (!e.relatedTarget && e.dataTransfer.types.includes('Files')) survol(false) })
addEventListener('drop', tenter(async (e) => {
  if (!e.dataTransfer.types.includes('Files')) return
  e.preventDefault()
  const oui = recoit(e), sur = oui ? ecran.cible?.(e) ?? null : null, chemins = window.coffre.chemins(e.dataTransfer.files)
  survol(false)
  if (oui && chemins.length) await ecran.deposer(chemins, sur)
}))
window.coffre.surMessage((t) => message(t))
window.coffre.surEvenement((quoi) => { if (quoi === 'preuves' && etat) tenter(rafraichir)(); if (quoi === 'cles' && !etat) seuil.changees() })
window.coffre.surProposition(() => { if (etat && $('dialog[open]')) message('Ce que vous venez de demander viendra juste après cette fenêtre.'); else proposition() })
for (const quoi of ['pdf', 'imprimer', 'enregistrer-sous', 'theme']) window.etabli.sur(quoi, (donnees) => direAtelier(quoi, donnees))
document.addEventListener('close', () => setTimeout(proposition), true)
// Ce que l'atelier vient de recevoir du scanner, il le range lui-même s'il en a le temps ; sinon, c'est cette fenêtre.
window.coffre.avant(async () => (await Promise.all([Promise.resolve(garderAtelier()).then(garderNumerisation).catch((e) => { message(e.message) }), enregistrerTout().catch((e) => message(e.message))]))[0])

infos = await window.coffre.pret()
if (await gardien('existe')) await seuil.seuil()
else seuil.accueillir()
document.body.dataset.pret = 'oui'
