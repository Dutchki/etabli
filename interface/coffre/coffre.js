// La fenêtre du coffre : créer, ouvrir, chercher, ranger. Le document lui-même s'ouvre dans la visionneuse.

import { confirmer, message, saisir, tenter } from '../commun/dialogue.js'
import { connu, glisser, nomsDe, parDossier, replier, sections } from '../commun/dossiers.js'
import { $, $$, attendre, boutons, html, pluriel, poser } from '../commun/html.js'
import { ouvrirDocument } from './document.js'
import { arreterRecherche, chercherChiffres, faireExemplaire, ouvrirExemplaire, registre, retrouver } from './exemplaires.js'
import { enregistrerTout } from './fiche.js'
import { GENRES, titreDuGenre } from './genres.js'
import { demander, gardien, le, poids, visionneuse } from './liens.js'
import { MONTRER, QUATRE, champ, retapee, tirage } from './phrase.js'
import { securite } from './securite.js'
import { feuilleDeSecours, mots24 } from './secours.js'

const vue = $('#vue'), barre = $('#barre')
let infos = { delai: 5, motif: '' }, etat = null, docs = []
// Ce qu'on regarde : « dossiers », « tout », « exemplaires », « corbeille », ou un genre de papier. Ce qui est replié s'oublie au verrouillage : un nom de dossier ne s'écrit pas sur le disque.
let demande = '', choix = 'dossiers'
const replies = new Set(), genreChoisi = () => (GENRES.some((g) => g.id === choix) ? choix : '')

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
    <form autocomplete="off">${champ('phrase', 'Votre phrase', QUATRE)}${MONTRER}
      <div class="et-actions"><button class="as-bouton" type="submit">Ouvrir</button><button class="et-lien et-lien--doux" type="button" data-faire="secours">Phrase oubliée</button></div>
      <p class="co-etat" role="status"></p></form></section>`)
  const f = $('form', vue)
  f.addEventListener('submit', lentement(f, 'Ouverture… Ces quelques secondes sont voulues : elles rendent chaque essai coûteux à qui voudrait deviner.', async ({ phrase }) => { etat = await gardien('ouvrir', phrase); await bureau() }))
  $('input', f).focus()
}

async function avecLaFeuille() {
  poser(vue, html`<section class="co-seuil">
    <div><p class="as-surtitre as-surtitre--ecran">Verrouillé</p><h1 class="as-titre as-titre--ecran">Feuille de secours</h1></div>
    <form autocomplete="off">
      <p>Tapez les 24 mots de la feuille, dans l’ordre. Si vous l’avez faite en deux moitiés, il faut les deux.</p>
      <label class="as-champ"><span class="as-champ__libelle">Les 24 mots</span><textarea class="as-champ__saisie" name="mots" rows="4" required autocomplete="off" spellcheck="false"></textarea></label>
      <details class="at-bloc" style="border:0"><summary class="et-lien">J’ai deux moitiés</summary><label class="as-champ" style="margin-top:var(--px-3)"><span class="as-champ__libelle">Les 24 mots de l’autre moitié</span><textarea class="as-champ__saisie" name="autre" rows="4" autocomplete="off" spellcheck="false"></textarea></label></details>
      <p>Voici votre nouvelle phrase : elle remplace celle qui est oubliée. Écrivez-la sur un papier, le temps de la retenir.</p>
      ${await tirage()}
      <div class="et-actions"><button class="as-bouton" type="submit">Ouvrir</button><button class="et-lien et-lien--doux" type="button" data-faire="seuil">Revenir</button></div>
      <p class="co-etat" role="status"></p></form></section>`)
  const f = $('form', vue)
  f.addEventListener('submit', lentement(f, 'Ouverture…', async ({ mots, autre }) => {
    const phrase = await retapee(f)
    etat = await gardien('ouvrirAvecMots', autre.trim() ? await gardien('recoller', mots, autre) : mots, phrase)
    await bureau()
    message('Le coffre est ouvert, et votre phrase est changée')
  }))
  $('[name=mots]', f).focus()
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
async function choisirPhrase() {
  poser(vue, html`<section class="co-seuil">
    <div><p class="as-surtitre as-surtitre--ecran">Étape 1 sur 2</p><h1 class="as-titre as-titre--ecran">Votre phrase</h1></div>
    <p>Huit mots tirés au hasard : même un très gros ordinateur ne les devinera pas. Écrivez-les sur un papier, le temps de les retenir.</p>
    <form autocomplete="off">${await tirage()}
      <div class="et-actions"><button class="as-bouton" type="submit">Continuer</button></div><p class="co-etat" role="status"></p></form></section>`)
  const f = $('form', vue)
  f.addEventListener('submit', lentement(f, 'Création du coffre…', async () => { const { mots } = await gardien('creer', await retapee(f)); await secourir(mots) }))
  $('[name=phrase]', f).focus()
}
/** La feuille de secours, tout de suite : sans elle, une phrase oubliée est un coffre perdu. */
async function secourir(mots) {
  const liste = mots.split('-'), rangs = [3, 11, 19].map((n) => n + Math.floor(Math.random() * 5))
  poser(vue, html`<section class="co-seuil">
    <div><p class="as-surtitre as-surtitre--ecran">Étape 2 sur 2</p><h1 class="as-titre as-titre--ecran">Feuille de secours</h1></div>
    <p><b>Ces 24 mots ouvrent le coffre si vous oubliez votre phrase.</b> Imprimez-les, ou recopiez-les à la main, ce qui ne laisse rien dans l’imprimante. Gardez la feuille loin de l’ordinateur, là où vous gardez vos papiers importants. Pas de photo : elle partirait dans un nuage.</p>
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
    <div class="co-outils"><label class="as-masque" for="cq">Chercher dans le coffre</label><input class="as-champ__saisie" id="cq" type="search" autocomplete="off" placeholder="Un nom, un mot du document…" value="${demande}"><div class="et-choix" id="choix" role="group" aria-label="Montrer"></div></div>
    <div id="liste"></div><div class="co-pied" id="pied"></div>`)
  $('#cq').addEventListener('input', attendre(() => { demande = $('#cq').value; rafraichir() }, 120))
  replier($('#liste'), replies)
  glisser($('#liste'), tenter((id, nom) => classer([{ id, dossier: nom }], nom ? `Rangé dans « ${nom} »` : 'Sorti de son dossier')))
  await rafraichir()
  lireLesTextes()
  await proposition()
}
/**
 * Les documents dont le reste d'Établi propose de faire un exemplaire : ils attendent que le coffre soit ouvert, puis la fin de
 * ce qui y est ouvert. Chacun n'est oublié qu'une fois sa fenêtre fermée, exemplaire fait ou non.
 */
const proposition = tenter(async () => {
  if (!etat || $('dialog[open]')) return
  const p = await demander('proposition')
  if (p) await faireExemplaire({ ...p, type: 'application/pdf' }, { rafraichir, fini: () => demander('propositionVue', p.id).catch(() => {}) })
})
export async function rafraichir() {
  if (!$('#liste')) return
  const corbeille = choix === 'corbeille', [tous, vus] = await Promise.all([gardien('lister', {}), gardien('lister', { demande, corbeille })])
  etat = await gardien('etat')
  docs = tous
  const noms = nomsDe(tous), combien = (g) => tous.filter((d) => d.genre === g).length
  const vues = [['dossiers', 'Dossiers', noms.length], ['tout', 'Tout', tous.length], ...GENRES.map((g) => [g.id, g.titre, combien(g.id)]).filter(([, , n]) => n), ...(combien('') && combien('') < tous.length ? [['autres', 'Autres', combien('')]] : []), ['exemplaires', 'Exemplaires', etat.exemplaires], ...(etat.corbeille ? [['corbeille', 'Corbeille', etat.corbeille]] : [])]
  if (!vues.some(([id]) => id === choix)) { choix = 'dossiers'; return rafraichir() } // le dernier de son genre vient de partir
  poser($('#choix'), html`${vues.map(([id, nom, n]) => html`<button type="button" data-faire="montrer" data-id="${id}" aria-pressed="${String(choix === id)}">${nom}<small>${n}</small></button>`)}`)
  if (choix === 'exemplaires') { await registre($('#liste'), demande); return finir() }
  const l = vus.filter((d) => ['dossiers', 'tout', 'corbeille'].includes(choix) || d.genre === (choix === 'autres' ? '' : choix))
  if (!l.length) poser($('#liste'), tous.length || demande || corbeille ? html`<p class="et-vide">Rien ne correspond.</p>` : html`<div class="co-vide"><h2 class="et-rubrique" style="justify-content:center">Déposez ici vos papiers</h2><p>PDF, photos, scans, textes : tout type de fichier. L’original reste où il est, jusqu’à ce que vous décidiez.</p></div>`)
  else if (choix === 'dossiers') poser($('#liste'), html`${!noms.length && html`<p class="et-vide">Pas encore de dossier. Donnez-en un à un document en l’ouvrant, ou déposez ici un dossier entier : il garde son nom.</p>`}
    ${sections(parDossier(l), { ligne, fermes: demande.trim() ? new Set() : replies, actions: () => html`<button class="et-lien" type="button" data-faire="ajouter-ici">Ajouter</button><button class="et-lien et-lien--doux" type="button" data-faire="renommer">Renommer</button>` })}`)
  else poser($('#liste'), html`<ul class="et-liste">${l.map(ligne)}</ul>${corbeille && html`<p class="et-actions" style="margin-top:var(--px-4)"><button class="et-lien" type="button" data-faire="vider">Vider la corbeille</button><span class="co-etat">Un document y reste trente jours.</span></p>`}`)
  finir()
}
function finir() {
  poser($('#pied'), html`<span>${pluriel(etat.documents, 'document')}${etat.documents > 0 && `, ${poids(etat.taille)}`}${etat.verifie && ` · vérifié ${le(etat.verifie.date)}`}</span><span>Se verrouille après ${infos.delai} minutes sans activité</span>`)
  alertes()
}
function ligne(d) {
  const reste = d.expire ? Math.round((Date.parse(d.expire) - Date.now()) / 864e5) : null, corbeille = choix === 'corbeille', parDossiers = choix === 'dossiers'
  const genre = d.exemplaire ? `Exemplaire pour ${d.exemplaire.pour}` : !genreChoisi() && titreDuGenre(d.genre), dossier = !parDossiers && d.dossier && d.dossier !== genre && d.dossier
  return html`<li class="et-ligne" data-id="${d.id}" ${parDossiers && html`draggable="true" data-glisse="${d.id}"`}><button class="et-ligne__texte" type="button" data-faire="${corbeille ? 'reprendre' : 'ouvrir'}"><b>${d.nom}</b><span>${genre && html`<span class="et-genre" style="display:inline">${genre}</span> · `}${poids(d.taille)}${dossier && ` · dans ${dossier}`}${d.note && ` · ${d.note.split('\n')[0].slice(0, 80)}`}${d.manque && html` · <span class="co-proche">fichier manquant</span>`}</span></button>
    <div class="et-ligne__actions"><span class="et-ligne__date">${reste !== null && reste < 90 ? html`<span class="co-proche">${reste < 0 ? 'expiré' : reste === 0 ? 'expire aujourd’hui' : `expire dans ${reste} j`}</span>` : le(corbeille ? d.supprime : d.modifie)}</span>${corbeille && html`<button class="et-lien" type="button" data-faire="reprendre">Remettre</button><button class="et-lien et-lien--doux" type="button" data-faire="effacer">Effacer</button>`}</div></li>`
}
/** Ce coffre n'est pas tout à fait celui qu'Établi avait vu ici : pourquoi, et quoi en penser. */
const DOUTES = {
  cle: () => html`<b>Ce coffre n’a pas la clé de celui d’avant.</b> C’est normal si vous l’avez changée ailleurs, ou si vous reprenez un vieux coffre. Sinon, quelqu’un a pu le remplacer\u00a0: n’y rangez rien, et reprenez le vôtre dans une sauvegarde.`,
  version: (d) => html`<b>Ce coffre est plus ancien que celui d’avant.</b> Celui qu’Établi avait vu ici était plus récent (${le(d.vu, { heure: true })}). C’est normal si vous venez de reprendre une sauvegarde. Sinon, quelqu’un a remis une vieille copie : vérifiez ce qui manque.`,
  nombre: (d) => html`<b>Il manque ${pluriel(Math.max(d.manquent, d.avait - d.a), 'document')}.</b> Ce qu’Établi avait vu ici ${le(d.vu, { heure: true })} n’est plus là en entier, et la liste non plus. Reprenez ce qui manque dans une sauvegarde\u00a0: Sécurité, « Un coffre d’avant ».`,
}
function alertes() {
  const a = etat.alertes, bientot = docs.filter((d) => d.expire && Date.parse(d.expire) - Date.now() < 60 * 864e5).sort((x, y) => (x.expire < y.expire ? -1 : 1))
  poser($('#alertes'), html`
    ${!etat.feuille && html`<div class="et-note et-note--appui"><p><b>La feuille de secours n’est pas faite.</b> Sans elle, une phrase oubliée est un coffre perdu. <button class="et-lien" type="button" data-faire="securite">La faire maintenant</button></p></div>`}
    ${bientot.length > 0 && html`<div class="et-note"><p><b>À renouveler :</b> ${bientot.slice(0, 5).map((d, i) => html`${i > 0 && ', '}${d.nom} (${Date.parse(d.expire) < Date.now() ? 'expiré' : 'expire'} ${le(d.expire)})`)}${bientot.length > 5 && ` et ${bientot.length - 5} de plus`}.</p></div>`}
    ${a.ecriture && html`<div class="et-note et-note--appui"><p><b>${a.ecriture}</b> Vos documents se lisent et peuvent sortir, mais rien de nouveau ne se range.</p></div>`}
    ${a.doute && html`<div class="et-note et-note--appui"><p>${DOUTES[a.doute.quoi](a.doute)}</p><button class="et-lien" type="button" data-faire="admettre">C’est voulu</button></div>`}
    ${a.index && html`<div class="et-note"><p>${a.index}</p></div>`}
    ${a.retrouves && html`<div class="et-note"><p>${pluriel(a.retrouves, 'document retrouvé', 'documents retrouvés')} : ils n’étaient plus dans la liste.</p></div>`}
    ${a.manquent && html`<div class="et-note et-note--appui"><p><b>Il manque ${pluriel(a.manquent.length, 'fichier')} dans le dossier du coffre.</b> Ressortez « Le coffre, en entier » d’une sauvegarde, puis choisissez ce dossier dans « Un coffre d’avant ». <button class="et-lien" type="button" data-faire="securite">Sécurité</button></p></div>`}
    ${a.poses && html`<div class="et-note et-note--appui"><p><b>${a.poses.length > 1 ? 'Des fichiers posés' : 'Un fichier posé'} à la main dans le dossier du coffre ${a.poses.length > 1 ? 'n’y sont pas chiffrés' : 'n’y est pas chiffré'} :</b> ${a.poses.slice(0, 4).join(', ')}${a.poses.length > 4 && ` et ${a.poses.length - 4} de plus`}. Déposez-${a.poses.length > 1 ? 'les' : 'le'} dans cette fenêtre, puis supprimez-${a.poses.length > 1 ? 'les' : 'le'} de ce dossier.</p></div>`}
    ${a.illisibles && html`<div class="et-note"><p>${pluriel(a.illisibles.length, 'fichier')} du dossier ne s’${a.illisibles.length > 1 ? 'ouvrent' : 'ouvre'} pas avec cette clé : abîmé, ou venu d’ailleurs. Rien n’y a été touché.</p></div>`}`)
}

/** Range des documents d'un coup, le dit, et permet d'y revenir. */
async function classer(liste, dit) {
  const avant = await gardien('classer', liste)
  await rafraichir()
  message(dit, ['Annuler', tenter(async () => { await gardien('classer', avant); await rafraichir() })])
}

/** Ajoute des fichiers, puis propose de ne pas laisser les originaux en clair. `ici` : le dossier où ils vont, s'il est dit ; sinon, celui dont ils viennent. */
const ajouter = tenter(async (liste, ici = null) => {
  if (!liste.length) return
  const faits = [], rates = []
  for (const [i, { chemin: c, dossier }] of liste.entries()) {
    message(liste.length > 1 ? `Chiffrement ${i + 1} sur ${liste.length}…` : 'Chiffrement…')
    try { faits.push({ chemin: c, ...await gardien('ajouter', c, { dossier: ici ?? dossier ?? '', genre: genreChoisi() }) }) } catch (e) { rates.push(`${c.split('/').at(-1)} : ${e.message}`) }
  }
  if (choix === 'corbeille' || choix === 'autres') choix = 'dossiers'
  await rafraichir()
  if (rates.length) message(rates.length > 1 ? `${rates[0]} (et ${rates.length - 1} de plus)` : rates[0])
  else {
    const combien = (x) => faits.filter((y) => y[x]).length, deja = combien('deja'), repares = combien('repare'), neufs = faits.length - deja - repares
    const quoi = [neufs && pluriel(neufs, 'document ajouté', 'documents ajoutés'), repares && pluriel(repares, 'fichier abîmé remplacé', 'fichiers abîmés remplacés'), deja && (deja === faits.length ? 'Déjà dans le coffre' : `${deja} déjà là`)].filter(Boolean).join(', ')
    message(`${quoi}. ${faits.length > 1 ? 'Les originaux sont' : 'L’original est'} encore en clair sur le disque.`, [faits.length > 1 ? 'Les mettre à la corbeille' : 'Le mettre à la corbeille', tenter(() => jeterOriginaux(faits.map((x) => x.chemin)))])
  }
  lireLesTextes()
})
async function jeterOriginaux(chemins) {
  const { jetes, restent } = await demander('jeterOriginaux', chemins)
  message([jetes && `${pluriel(jetes, 'original', 'originaux')} à la corbeille du bureau. Videz-la pour ${jetes > 1 ? 'les ' : 'l’'}effacer.`, restent && `${restent > 1 ? `${restent} originaux n’ont` : 'L’original n’a'} pas pu y aller, et ${restent > 1 ? 'sont restés où ils étaient : supprimez-les' : 'est resté où il était : supprimez-le'} vous-même.`].filter(Boolean).join(' '))
}

/** Les mots des PDF, pour la recherche : lus un par un, chacun dans son propre cadre, et gardés dans la liste chiffrée. */
let lecture = false
const passes = new Set() // abîmés : la vérification les dira, la lecture passe
async function lireLesTextes() {
  if (lecture) return
  lecture = true
  try {
    for (;;) {
      const d = docs.find((x) => !x.lu && !x.manque && !passes.has(x.id) && x.type === 'application/pdf' && x.taille < 40 * 1024 * 1024)
      if (!d || !$('#liste')) break
      let lu
      try { lu = await gardien('lire', d.id) } catch (e) { if (e.code !== 'abime' && e.code !== 'manque') throw e; passes.add(d.id); continue }
      const v = visionneuse(document.body, { cache: true }), rien = { texte: '' }
      let r = rien
      // Un PDF qui n'en finit pas est laissé au bout d'une minute : il ne retarde pas les autres.
      try { r = await Promise.race([v.demander({ sorte: 'lire', id: d.id, ...lu }, 'lu'), new Promise((ok) => { setTimeout(ok, 60000, rien) })]) } finally { v.retirer() }
      await gardien('modifier', d.id, { texte: r.texte })
      d.lu = true
      if (demande || !d.genre) await rafraichir() // une recherche déjà tapée trouve ce qui vient d'être lu, et un scan sans nom, son genre
    }
  } catch { /* verrouillé entre-temps : la prochaine ouverture reprendra */ } finally { lecture = false }
}

const idDe = (b) => b.closest('[data-id]').dataset.id
boutons(document.body, {
  commencer: tenter(choisirPhrase),
  seuil, secours: tenter(avecLaFeuille),
  admettre: tenter(async () => { await gardien('admettre'); await rafraichir() }),
  imprimer: () => actionsSecours.imprimer(),
  'plus-tard': tenter(bureau),
  ajouter: tenter(async () => ajouter(await demander('choisir'))),
  note: tenter(async () => {
    const nom = await saisir({ titre: 'Écrire une note', libelle: 'Son nom', valeur: '', aide: 'Des codes de secours, un numéro de contrat, ce qu’il faut retrouver un jour.', oui: 'Écrire' })
    if (!nom) return
    const { id } = await gardien('ecrire', /\.[a-z]{2,4}$/i.test(nom) ? nom : `${nom}.txt`, new TextEncoder().encode(`${nom}\n`), { type: 'text/plain', genre: genreChoisi() })
    await rafraichir()
    await ouvrirDocument(id, { docs, rafraichir })
  }),
  verrouiller: () => demander('verrouiller'),
  securite: tenter(() => securite({ infos, etat, rafraichir })),
  montrer: (b) => { choix = b.dataset.id; tenter(rafraichir)() },
  'ouvrir-exemplaire': tenter((b) => ouvrirExemplaire(idDe(b), { rafraichir })),
  'exemplaire-dehors': tenter(async () => { const c = await demander('choisirUn', 'Le document dont faire un exemplaire'); if (c) await faireExemplaire({ ...await gardien('lireDehors', c), chemin: c }, { rafraichir }) }),
  retrouver: tenter(async () => { const c = await demander('choisirUn', 'Le document retrouvé'); if (c) await retrouver($('#liste'), [c]) }),
  'arreter-recherche': arreterRecherche,
  'ajouter-ici': tenter(async (b) => { const ici = b.closest('.et-dossier').dataset.dossier; await ajouter(await demander('choisir'), ici) }),
  renommer: tenter(async (b) => {
    const avant = b.closest('.et-dossier').dataset.dossier, noms = nomsDe(docs).filter((n) => n !== avant)
    const tape = await saisir({ titre: `Renommer « ${avant} »`, libelle: 'Nom du dossier', valeur: avant, oui: 'Renommer' })
    if (!tape || tape === avant) return
    const nom = connu(tape, noms)
    await classer(docs.filter((d) => d.dossier === avant).map(({ id }) => ({ id, dossier: nom })), noms.includes(nom) ? `« ${avant} » et « ${nom} » sont réunis` : `Le dossier s’appelle « ${nom} »`)
  }),
  ouvrir: tenter((b) => ouvrirDocument(idDe(b), { docs, rafraichir })),
  reprendre: tenter(async (b) => { await gardien('reprendre', idDe(b)); await rafraichir(); message('Remis dans le coffre') }),
  effacer: tenter(async (b) => { if (await confirmer({ titre: 'Effacer ce document', texte: 'Il quitte le coffre pour de bon. Vos sauvegardes d’avant le gardent encore.', oui: 'Effacer', danger: true })) { await gardien('effacer', idDe(b)); await rafraichir() } }),
  vider: tenter(async () => { if (await confirmer({ titre: 'Vider la corbeille du coffre', texte: 'Ces documents quittent le coffre pour de bon. Vos sauvegardes d’avant les gardent encore.', oui: 'Vider', danger: true })) { await gardien('effacer', null); choix = 'dossiers'; await rafraichir() } }),
})

const bientotChiffres = attendre(() => { if ($('#co-tape')) chercherChiffres($('#liste')) }, 150)

// ---------- le reste ----------
let vu = 0
for (const quoi of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(quoi, () => { if (Date.now() - vu > 5000) { vu = Date.now(); demander('activite').catch(() => {}) } }, { passive: true })
// Des fichiers du bureau : sur un dossier, ils y vont ; ailleurs, chacun garde celui dont il vient.
const vise = (e) => (etat && !$('dialog[open]') && e.dataTransfer.types.includes('Files') ? e.target.closest?.('.et-dossier') : null)
const survol = (oui, sur = null) => { document.body.classList.toggle('co-survol', oui && !sur); for (const x of $$('.et-dossier--ici')) if (x !== sur) x.classList.remove('et-dossier--ici'); sur?.classList.add('et-dossier--ici') }
addEventListener('dragover', (e) => { e.preventDefault(); if (etat && e.dataTransfer.types.includes('Files')) survol(true, vise(e)) })
addEventListener('dragleave', (e) => { if (!e.relatedTarget && e.dataTransfer.types.includes('Files')) survol(false) })
addEventListener('drop', tenter(async (e) => {
  e.preventDefault()
  const sur = vise(e), chemins = window.coffre.chemins(e.dataTransfer.files)
  survol(false)
  if (!etat || !$('#liste') || $('dialog[open]') || !chemins.length) return
  // Dans le registre, un fichier déposé est un exemplaire retrouvé : il n'entre pas au coffre.
  if (choix === 'exemplaires') await retrouver($('#liste'), chemins)
  else await ajouter(await demander('deposes', chemins), sur ? sur.dataset.dossier : null)
}))
window.coffre.surMessage((t) => message(t))
window.coffre.surEvenement((quoi) => { if (quoi === 'preuves' && etat) tenter(rafraichir)() })
window.coffre.surProposition(() => proposition())
document.addEventListener('close', () => setTimeout(proposition), true)
addEventListener('input', (e) => { if (e.target.id === 'co-tape') bientotChiffres() })
window.coffre.avant(() => enregistrerTout().catch((e) => message(e.message)))

infos = await window.coffre.pret()
if (await gardien('existe')) seuil()
else accueillir()
document.body.dataset.pret = 'oui'
