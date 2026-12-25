// La fenêtre du coffre : créer, ouvrir, chercher, ranger. Le document lui-même s'ouvre dans la visionneuse.

import { confirmer, message, saisir, tenter } from '../commun/dialogue.js'
import { $, $$, attendre, boutons, html, pluriel, poser } from '../commun/html.js'
import { enregistrerTout, ouvrirDocument } from './document.js'
import { demander, gardien, le, poids, visionneuse } from './liens.js'
import { securite } from './securite.js'
import { feuilleDeSecours, mots24 } from './secours.js'

const vue = $('#vue'), barre = $('#barre')
let infos = { delai: 5, motif: '' }, etat = null, docs = [], filtre = { demande: '', dossier: null, corbeille: false }

// ---------- la phrase ----------
/** Un champ de phrase, qu'on peut montrer. */
const champ = (nom, libelle, aide = '') => html`<label class="as-champ"><span class="as-champ__libelle">${libelle}</span><input class="as-champ__saisie" name="${nom}" type="password" required autocomplete="off" autocapitalize="off" spellcheck="false">${aide && html`<span class="as-champ__aide">${aide}</span>`}</label>`
const MONTRER = html`<label class="as-case" style="font-size:14.5px"><input type="checkbox" data-montrer>Montrer ce que j’écris</label>`
vue.addEventListener('change', (e) => { if (e.target.matches('[data-montrer]')) for (const c of $$('input[type=password], input[data-secret]', e.target.closest('form'))) { c.dataset.secret = ''; c.type = e.target.checked ? 'text' : 'password' } })
/** Lance une opération lente depuis un formulaire : tout s'éteint, l'état dit ce qui se passe. */
const lentement = (f, texte, action) => async (e) => {
  e.preventDefault()
  const dit = $('.co-etat', f)
  dit.className = 'co-etat'
  dit.textContent = texte
  for (const x of $$('button, input, textarea', f)) x.disabled = true
  try { await action(Object.fromEntries($$('[name]', f).map((c) => [c.name, c.type === 'checkbox' ? c.checked : c.value]))) } catch (x) {
    for (const y of $$('button, input, textarea', f)) y.disabled = false
    dit.className = 'co-etat co-etat--faux'
    dit.textContent = x.message
    $('input:not([type=checkbox]), textarea', f)?.select()
  }
}

// ---------- fermé ----------
function seuil() {
  poser(barre, '')
  poser(vue, html`<section class="co-seuil">
    <div><p class="as-surtitre as-surtitre--ecran">Verrouillé</p><h1 class="as-titre as-titre--ecran">Coffre</h1></div>
    ${infos.motif && html`<p>${infos.motif}</p>`}
    <form autocomplete="off">${champ('phrase', 'Votre phrase', 'Les quatre premières lettres de chaque mot suffisent.')}${MONTRER}
      <div class="et-actions"><button class="as-bouton" type="submit">Ouvrir</button><button class="et-lien et-lien--doux" type="button" data-faire="secours">Phrase oubliée</button></div>
      <p class="co-etat" role="status"></p></form></section>`)
  const f = $('form', vue)
  f.addEventListener('submit', lentement(f, 'Ouverture… Ces quelques secondes sont voulues : elles rendent chaque essai coûteux à qui voudrait deviner.', async ({ phrase }) => { etat = await gardien('ouvrir', phrase); await bureau() }))
  $('input', f).focus()
}

function avecLaFeuille() {
  poser(vue, html`<section class="co-seuil">
    <div><p class="as-surtitre as-surtitre--ecran">Verrouillé</p><h1 class="as-titre as-titre--ecran">Feuille de secours</h1></div>
    <p>Tapez les 24 mots de la feuille, dans l’ordre, puis choisissez une nouvelle phrase. Si vous l’avez faite en deux moitiés, il faut les deux.</p>
    <form autocomplete="off">
      <label class="as-champ"><span class="as-champ__libelle">Les 24 mots</span><textarea class="as-champ__saisie" name="mots" rows="4" required spellcheck="false"></textarea></label>
      <details class="at-bloc" style="border:0"><summary class="et-lien">J’ai deux moitiés</summary><label class="as-champ" style="margin-top:var(--px-3)"><span class="as-champ__libelle">Les 24 mots de l’autre moitié</span><textarea class="as-champ__saisie" name="autre" rows="4" spellcheck="false"></textarea></label></details>
      ${champ('phrase', 'Nouvelle phrase')}${champ('encore', 'La même, une seconde fois')}${MONTRER}
      <p><button class="et-lien" type="button" data-faire="proposer">En proposer une</button> <code id="proposee"></code></p>
      <div class="et-actions"><button class="as-bouton" type="submit">Ouvrir</button><button class="et-lien et-lien--doux" type="button" data-faire="seuil">Revenir</button></div>
      <p class="co-etat" role="status"></p></form></section>`)
  const f = $('form', vue)
  f.addEventListener('submit', lentement(f, 'Ouverture…', async ({ mots, autre, phrase, encore }) => {
    if (phrase !== encore) throw new Error('Les deux phrases ne sont pas les mêmes.')
    etat = await gardien('ouvrirAvecMots', autre.trim() ? await gardien('recoller', mots, autre) : mots, phrase)
    await bureau()
    message('Le coffre est ouvert, et votre phrase est changée')
  }))
}

// ---------- créer ----------
function accueillir() {
  poser(barre, '')
  poser(vue, html`<section class="co-seuil">
    <div><p class="as-surtitre as-surtitre--ecran">Pas encore de coffre</p><h1 class="as-titre as-titre--ecran">Coffre</h1></div>
    <p>Un endroit chiffré pour vos papiers : pièces d’identité, contrats, diplômes, bulletins de paie, ordonnances, codes de secours.</p>
    <ul class="co-points"><li>Vos documents, leurs noms et leur taille sont illisibles sans votre phrase.</li>
      <li>Il se verrouille seul, et la clé disparaît de la mémoire de l’ordinateur.</li>
      <li>Claude n’y a pas accès, ni le reste d’Établi.</li>
      <li>Personne ne peut le rouvrir à votre place. Vous aurez une feuille de secours à garder en lieu sûr.</li></ul>
    <p><button class="as-bouton" type="button" data-faire="commencer">Créer le coffre</button></p></section>`)
}
const AIDE = 'Une douzaine de mots au moins, qui ne se suivent nulle part ailleurs : ni citation, ni chanson, ni proverbe.'
async function choisirPhrase() {
  const proposee = await gardien('proposer')
  poser(vue, html`<section class="co-seuil">
    <div><p class="as-surtitre as-surtitre--ecran">Étape 1 sur 2</p><h1 class="as-titre as-titre--ecran">Votre phrase</h1></div>
    <p>Huit mots tirés au hasard : même un très gros ordinateur ne les devinera pas. Écrivez-les sur un papier, le temps de les retenir.</p>
    ${mots24(proposee)}
    <p class="et-actions"><button class="et-lien" type="button" data-faire="commencer">D’autres mots</button><button class="et-lien et-lien--doux" type="button" data-faire="la-mienne">Écrire la mienne</button></p>
    <form autocomplete="off"><div id="mienne" hidden><label class="as-champ"><span class="as-champ__libelle">Votre propre phrase</span><input class="as-champ__saisie" name="mienne" type="text" autocomplete="off" spellcheck="false"><span class="as-champ__aide co-jauge" id="jauge">${AIDE}</span></label></div>
      ${champ('phrase', 'Retapez-la, pour vérifier que vous l’avez', 'Les quatre premières lettres de chaque mot suffisent.')}${MONTRER}
      <div class="et-actions"><button class="as-bouton" type="submit">Continuer</button></div><p class="co-etat" role="status"></p></form></section>`)
  const f = $('form', vue), mienne = $('[name=mienne]', f)
  mienne.addEventListener('input', attendre(async () => { const b = await gardien('solidite', mienne.value), jauge = $('#jauge'); if (jauge) jauge.textContent = !mienne.value.trim() ? AIDE : b >= 80 ? `Assez solide (environ ${b} bits).` : `Pas encore assez solide : environ ${b} bits, il en faut 80.` }, 250))
  f.addEventListener('submit', lentement(f, 'Création du coffre…', async ({ phrase }) => {
    const voulue = mienne.closest('[hidden]') ? proposee : mienne.value
    if (!await gardien('memePhrase', phrase, voulue)) throw new Error('Ce n’est pas la même phrase.')
    const { mots } = await gardien('creer', voulue)
    await secourir(mots)
  }))
  $('[name=phrase]', f).focus()
}
/** La feuille de secours, tout de suite : sans elle, une phrase oubliée est un coffre perdu. */
async function secourir(mots) {
  const liste = mots.split('-'), rangs = [3, 11, 19].map((n) => n + Math.floor(Math.random() * 5))
  poser(vue, html`<section class="co-seuil">
    <div><p class="as-surtitre as-surtitre--ecran">Étape 2 sur 2</p><h1 class="as-titre as-titre--ecran">Feuille de secours</h1></div>
    <p><b>Ces 24 mots ouvrent le coffre si vous oubliez votre phrase.</b> Imprimez-les, ou recopiez-les à la main. Gardez la feuille loin de l’ordinateur, là où vous gardez vos papiers importants. Pas de photo : elle partirait dans un nuage.</p>
    ${mots24(mots)}
    <p class="et-actions"><button class="as-bouton as-bouton--ouvert" type="button" data-faire="imprimer">Imprimer la feuille</button></p>
    <form autocomplete="off"><p>Pour vérifier la feuille, tapez trois de ses mots.</p>
      <div class="et-grille">${rangs.map((r, i) => html`<label class="as-champ et-2"><span class="as-champ__libelle">Mot ${r + 1}</span><input class="as-champ__saisie" name="m${i}" required autocomplete="off" spellcheck="false"></label>`)}</div>
      <div class="et-actions" style="margin-top:var(--px-4)"><button class="as-bouton" type="submit">C’est fait</button><button class="et-lien et-lien--doux" type="button" data-faire="plus-tard">Plus tard</button></div><p class="co-etat" role="status"></p></form></section>`)
  const f = $('form', vue), debut = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().slice(0, 4)
  f.addEventListener('submit', lentement(f, '', async (r) => {
    const faux = rangs.find((x, i) => debut(r[`m${i}`]) !== liste[x].slice(0, 4))
    if (faux !== undefined) throw new Error(`Le mot ${faux + 1} n’est pas celui-là. Vérifiez la feuille.`)
    await gardien('feuilleFaite')
    await bureau()
  }))
  actionsSecours.imprimer = () => tenter(async () => { await feuilleDeSecours([mots]) })()
}
const actionsSecours = { imprimer: () => {} }

// ---------- ouvert ----------
async function bureau() {
  etat = await gardien('etat')
  poser(barre, html`<button class="as-bouton as-bouton--petit" type="button" data-faire="ajouter">Ajouter des fichiers</button><button class="as-bouton as-bouton--ouvert as-bouton--petit" type="button" data-faire="note">Écrire une note</button><button class="et-lien" type="button" data-faire="securite">Sécurité</button><button class="et-lien" type="button" data-faire="verrouiller">Verrouiller</button>`)
  poser(vue, html`<h1 class="as-masque">Coffre</h1><div class="co-alertes" id="alertes"></div>
    <div class="co-outils"><label class="as-masque" for="cq">Chercher dans le coffre</label><input class="as-champ__saisie" id="cq" type="search" placeholder="Un nom, un mot du document…" value="${filtre.demande}"><div class="et-choix" id="dossiers" role="group" aria-label="Dossiers"></div></div>
    <div id="liste"></div><div class="co-pied" id="pied"></div>`)
  $('#cq').addEventListener('input', attendre(() => { filtre.demande = $('#cq').value; rafraichir() }, 120))
  await rafraichir()
  lireLesTextes()
}
export async function rafraichir() {
  if (!$('#liste')) return
  const [tous, vus] = await Promise.all([gardien('lister', {}), gardien('lister', { demande: filtre.demande, corbeille: filtre.corbeille })])
  etat = await gardien('etat')
  docs = tous
  const par = new Map()
  for (const d of tous) par.set(d.dossier, (par.get(d.dossier) ?? 0) + 1)
  if (filtre.dossier !== null && !par.has(filtre.dossier)) filtre.dossier = null
  const noms = [...par.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr'))
  poser($('#dossiers'), html`<button type="button" data-faire="dossier" data-tout aria-pressed="${String(filtre.dossier === null && !filtre.corbeille)}">Tout<small>${tous.length}</small></button>${noms.map((n) => html`<button type="button" data-faire="dossier" data-dossier="${n}" aria-pressed="${String(filtre.dossier === n && !filtre.corbeille)}">${n}<small>${par.get(n)}</small></button>`)}${etat.corbeille > 0 && html`<button type="button" data-faire="corbeille" aria-pressed="${String(filtre.corbeille)}">Corbeille<small>${etat.corbeille}</small></button>`}`)
  const l = vus.filter((d) => filtre.corbeille || filtre.dossier === null || d.dossier === filtre.dossier)
  poser($('#liste'), l.length ? html`<ul class="et-liste">${l.map(ligne)}</ul>${filtre.corbeille && html`<p class="et-actions" style="margin-top:var(--px-4)"><button class="et-lien" type="button" data-faire="vider">Vider la corbeille</button><span class="co-etat">Un document y reste trente jours.</span></p>`}`
    : tous.length || filtre.demande || filtre.corbeille ? html`<p class="et-vide">Rien ne correspond.</p>`
      : html`<div class="co-vide"><h2 class="et-rubrique" style="justify-content:center">Déposez ici vos papiers</h2><p>PDF, photos, scans, textes : tout type de fichier. L’original reste où il est, jusqu’à ce que vous décidiez.</p></div>`)
  poser($('#pied'), html`<span>${pluriel(etat.documents, 'document')}${etat.documents > 0 && `, ${poids(etat.taille)}`}${etat.verifie && ` · vérifié ${le(etat.verifie.date)}`}</span><span>Se verrouille après ${infos.delai} minutes sans activité</span>`)
  alertes()
}
function ligne(d) {
  const reste = d.expire ? Math.round((Date.parse(d.expire) - Date.now()) / 864e5) : null
  return html`<li class="et-ligne" data-id="${d.id}"><button class="et-ligne__texte" type="button" data-faire="${filtre.corbeille ? 'reprendre' : 'ouvrir'}"><b>${d.nom}</b><span>${d.dossier && html`<span class="et-genre" style="display:inline">${d.dossier}</span> · `}${poids(d.taille)}${d.note && ` · ${d.note.split('\n')[0].slice(0, 80)}`}${d.manque && html` · <span class="co-proche">fichier manquant</span>`}</span></button>
    <div class="et-ligne__actions"><span class="et-ligne__date">${reste !== null && reste < 90 ? html`<span class="co-proche">${reste < 0 ? 'expiré' : reste === 0 ? 'expire aujourd’hui' : `expire dans ${reste} j`}</span>` : le(filtre.corbeille ? d.supprime : d.modifie)}</span>${filtre.corbeille && html`<button class="et-lien" type="button" data-faire="reprendre">Remettre</button><button class="et-lien et-lien--doux" type="button" data-faire="effacer">Effacer</button>`}</div></li>`
}
function alertes() {
  const a = etat.alertes, bientot = docs.filter((d) => d.expire && Date.parse(d.expire) - Date.now() < 60 * 864e5).sort((x, y) => (x.expire < y.expire ? -1 : 1))
  poser($('#alertes'), html`
    ${!etat.feuille && html`<div class="et-note et-note--appui"><p><b>La feuille de secours n’est pas faite.</b> Sans elle, une phrase oubliée est un coffre perdu. <button class="et-lien" type="button" data-faire="securite">La faire maintenant</button></p></div>`}
    ${bientot.length > 0 && html`<div class="et-note"><p><b>À renouveler :</b> ${bientot.slice(0, 5).map((d, i) => html`${i > 0 && ', '}${d.nom} (${Date.parse(d.expire) < Date.now() ? 'expiré' : 'expire'} ${le(d.expire)})`)}${bientot.length > 5 && ` et ${bientot.length - 5} de plus`}.</p></div>`}
    ${a.ancien && html`<div class="et-note et-note--appui"><p><b>Ce coffre est plus ancien que celui d’avant.</b> Celui qu’Établi avait vu ici était plus récent (${le(a.ancien.vu, { heure: true })}). C’est normal si vous venez de reprendre une sauvegarde. Sinon, quelqu’un a remis une vieille copie : vérifiez ce qui manque.</p></div>`}
    ${a.index && html`<div class="et-note"><p>${a.index}</p></div>`}
    ${a.retrouves && html`<div class="et-note"><p>${pluriel(a.retrouves, 'document retrouvé', 'documents retrouvés')} : ils n’étaient plus dans la liste.</p></div>`}
    ${a.manquent && html`<div class="et-note et-note--appui"><p><b>Il manque ${pluriel(a.manquent.length, 'fichier')} dans le dossier du coffre.</b> Reprenez-les dans une sauvegarde.</p></div>`}
    ${a.illisibles && html`<div class="et-note"><p>${pluriel(a.illisibles.length, 'fichier')} du dossier ne s’${a.illisibles.length > 1 ? 'ouvrent' : 'ouvre'} pas avec cette clé : abîmé, ou venu d’ailleurs. Rien n’y a été touché.</p></div>`}`)
}

/** Ajoute des fichiers, puis propose de ne pas laisser les originaux en clair. */
const ajouter = tenter(async (liste) => {
  if (!liste.length) return
  const faits = [], rates = []
  for (const [i, { chemin: c, dossier }] of liste.entries()) {
    message(liste.length > 1 ? `Chiffrement ${i + 1} sur ${liste.length}…` : 'Chiffrement…')
    try { faits.push({ chemin: c, ...await gardien('ajouter', c, { dossier: dossier || (filtre.corbeille ? '' : filtre.dossier ?? '') }) }) } catch (e) { rates.push(`${c.split('/').at(-1)} : ${e.message}`) }
  }
  filtre.corbeille = false
  await rafraichir()
  if (rates.length) message(rates.length > 1 ? `${rates[0]} (et ${rates.length - 1} de plus)` : rates[0])
  else {
    const deja = faits.filter((x) => x.deja).length
    message(deja === faits.length ? 'Déjà dans le coffre' : `${pluriel(faits.length - deja, 'document ajouté', 'documents ajoutés')}. ${faits.length > 1 ? 'Les originaux sont' : 'L’original est'} encore en clair sur le disque.`,
      [faits.length > 1 ? 'Les mettre à la corbeille' : 'Le mettre à la corbeille', tenter(async () => { const n = await demander('jeterOriginaux', faits.map((x) => x.chemin)); message(`${pluriel(n, 'original', 'originaux')} à la corbeille du bureau. Videz-la pour ${n > 1 ? 'les' : 'l’'}effacer.`) })])
  }
  lireLesTextes()
})

/** Les mots des PDF, pour la recherche : lus un par un, dans la visionneuse, et gardés dans la liste chiffrée. */
let lecture = false
async function lireLesTextes() {
  if (lecture) return
  lecture = true
  let v = null
  try {
    for (;;) {
      const d = docs.find((x) => !x.lu && !x.manque && x.type === 'application/pdf' && x.taille < 40 * 1024 * 1024)
      if (!d || !$('#liste')) break
      v ??= visionneuse(document.body, { cache: true })
      const { octets, nom, type } = await gardien('lire', d.id)
      const { texte } = await v.demander({ sorte: 'lire', id: d.id, octets, nom, type }, 'lu')
      await gardien('modifier', d.id, { texte })
      d.lu = true
    }
  } catch { /* verrouillé entre-temps, ou un PDF qui résiste : la prochaine ouverture reprendra */ } finally { v?.retirer(); lecture = false }
}

const idDe = (b) => b.closest('[data-id]').dataset.id
boutons(document.body, {
  commencer: tenter(choisirPhrase),
  seuil, secours: avecLaFeuille,
  proposer: tenter(async () => { $('#proposee').textContent = await gardien('proposer') }),
  'la-mienne': () => { $('#mienne').hidden = false; $('[name=mienne]').focus() },
  imprimer: () => actionsSecours.imprimer(),
  'plus-tard': tenter(bureau),
  ajouter: tenter(async () => ajouter(await demander('choisir'))),
  note: tenter(async () => {
    const nom = await saisir({ titre: 'Écrire une note', libelle: 'Son nom', valeur: '', aide: 'Des codes de secours, un numéro de contrat, ce qu’il faut retrouver un jour.', oui: 'Écrire' })
    if (!nom) return
    const { id } = await gardien('ecrire', /\.[a-z]{2,4}$/i.test(nom) ? nom : `${nom}.txt`, new TextEncoder().encode(`${nom}\n`), { type: 'text/plain', dossier: filtre.dossier ?? '' })
    await rafraichir()
    await ouvrirDocument(id, { docs, rafraichir })
  }),
  verrouiller: () => demander('verrouiller'),
  securite: tenter(() => securite({ infos, etat, rafraichir })),
  dossier: (b) => { filtre = { ...filtre, corbeille: false, dossier: 'tout' in b.dataset ? null : b.dataset.dossier }; tenter(rafraichir)() },
  corbeille: () => { filtre = { ...filtre, corbeille: !filtre.corbeille, dossier: null }; tenter(rafraichir)() },
  ouvrir: tenter((b) => ouvrirDocument(idDe(b), { docs, rafraichir })),
  reprendre: tenter(async (b) => { await gardien('reprendre', idDe(b)); await rafraichir(); message('Remis dans le coffre') }),
  effacer: tenter(async (b) => { if (await confirmer({ titre: 'Effacer ce document', texte: 'Il quitte le coffre pour de bon. Vos sauvegardes d’avant le gardent encore.', oui: 'Effacer', danger: true })) { await gardien('effacer', idDe(b)); await rafraichir() } }),
  vider: tenter(async () => { if (await confirmer({ titre: 'Vider la corbeille du coffre', texte: 'Ces documents quittent le coffre pour de bon. Vos sauvegardes d’avant les gardent encore.', oui: 'Vider', danger: true })) { await gardien('effacer', null); filtre.corbeille = false; await rafraichir() } }),
})

// ---------- le reste ----------
let vu = 0
for (const quoi of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(quoi, () => { if (Date.now() - vu > 5000) { vu = Date.now(); demander('activite').catch(() => {}) } }, { passive: true })
addEventListener('dragover', (e) => { e.preventDefault(); if (etat && e.dataTransfer.types.includes('Files')) document.body.classList.add('co-survol') })
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('co-survol') })
addEventListener('drop', tenter(async (e) => {
  e.preventDefault()
  document.body.classList.remove('co-survol')
  if (etat && $('#liste')) await ajouter(await demander('deposes', window.coffre.chemins(e.dataTransfer.files)))
}))
window.coffre.surMessage((t) => message(t))
window.coffre.avant(() => enregistrerTout())

infos = await window.coffre.pret()
if (await gardien('existe')) seuil()
else accueillir()
document.body.dataset.pret = 'oui'
