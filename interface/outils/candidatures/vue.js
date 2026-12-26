// Le suivi des candidatures : les chiffres, ce qu'il y a à faire, la liste, une fiche par structure.

import { depuisCourrier } from '../../coffre/carnet.js'
import { appeler, quand, sur } from '../../commun/api.js'
import { confirmer, erreur, message, saisir, tenter } from '../../commun/dialogue.js'
import { fusionner } from '../../commun/fusion.js'
import { $, attendre, boutons, html, pluriel, poser } from '../../commun/html.js'
import { cherche } from '../../commun/texte.js'
import { nouveau, ouvrir as ouvrirDocument } from '../../documents/actions.js'
import * as m from './modele.js'

const FAMILLE = { echange: 'vif', entretien: 'vif', acceptee: 'vif', envoyee: 'parti', relancee: 'parti', refusee: 'clos', ecartee: 'clos' }
const statut = (s) => html`<span class="ca-statut ca-statut--${FAMILLE[s] ?? 'reste'}">${m.STATUTS[s]}</span>`
const rien = html`<span class="ca-doux">—</span>`
const tel = (n) => `tel:${String(n).replace(/[^\d+]/g, '')}`
const lien = (url, texte, titre = '') => html`<a href="${url}" data-dehors title="${titre}">${texte}</a>`
const nomCite = (t) => /^(.+?\.pdf)\b/i.exec(String(t).trim())?.[1] ?? null

export async function monter(vue, parametre) {
  let etat = await appeler('candidatures.lire')
  let vu = structuredClone(etat) // le suivi tel qu'il était dans le dossier la dernière fois
  let docs = [], fiche = await appeler('fiche.lire')
  const lireDocs = async () => { docs = (await appeler('documents.lister')).filter((d) => d.candidature) }
  await lireDocs()
  const filtre = { groupe: 'tout', q: '', categorie: '', tri: 'suivi' }
  let toutVoir = false
  let ouverte = null, edition = false, tiroir = null
  let depart = null // la fiche quand son formulaire s'est ouvert
  let formulaires = 0 // combien se sont ouverts : un contact choisi dans le coffre va à celui qui l'a demandé

  // ---------- l'état : chaque changement s'enregistre tout de suite, et peut s'annuler ----------
  const pile = []
  let enCours = Promise.resolve(), enAttente = false
  let souci = '' // pourquoi le dernier enregistrement n'a pas marché
  const enregistrer = () => { enAttente = false; enCours = enCours.then(ecrire).then(() => { souci = '' }, (e) => { souci = e.message; erreur(e) }); return enCours }
  async function ecrire() {
    for (;;) {
      const r = await appeler('candidatures.ecrire', etat, vu.savedAt ?? null)
      if (!r.conflit) { vu = r; return }
      reunir(r.conflit)
    }
  }
  /** Le dossier a changé (Claude a noté un appel) : on garde ce qui est à l'écran, et on y ajoute ce qui vient d'arriver. */
  function reunir(dossier) {
    etat = m.normaliser(fusionner(vu, etat, dossier))
    vu = dossier
    pile.length = 0 // « Annuler » reviendrait aussi sur ce que Claude vient d'écrire
    rendre()
    rafraichirFiche()
  }
  /** Redessine la fiche ouverte, sauf si on est en train d'y écrire. */
  const rafraichirFiche = () => { if (ouverte && !edition && !tiroir.contains(document.activeElement?.closest('input, textarea'))) rendreFiche() }
  const dansUnInstant = attendre(enregistrer, 500)
  const enregistrerBientot = () => { enAttente = true; dansUnInstant() }
  const trouver = (id) => etat.candidatures.find((c) => c.id === id)
  const memoriser = () => { pile.push(JSON.stringify(etat)); if (pile.length > 40) pile.shift() }
  function modifier(action, texte) {
    memoriser()
    const retour = action()
    enregistrer()
    rendre()
    if (ouverte) rendreFiche()
    if (texte) message(texte, ['Annuler', annuler])
    return retour
  }
  function annuler() {
    const avant = pile.pop()
    if (!avant) return message('Le suivi a changé depuis : modifiez la fiche à la main.')
    etat = m.normaliser(JSON.parse(avant))
    enregistrer()
    rendre()
    if (ouverte) trouver(ouverte) ? rendreFiche() : fermer()
    message('Modification annulée')
  }

  vue.classList.add('ca-vue')
  poser(vue, html`
    <div class="et-tete"><div><p class="as-surtitre as-surtitre--ecran" id="precision"></p><h1 class="as-titre as-titre--ecran" id="titre"></h1></div>
      <div class="et-actions"><button class="as-bouton" type="button" data-faire="nouvelle">Nouvelle fiche</button>
        <details class="et-menu"><summary class="as-bouton as-bouton--ouvert">Plus</summary><div class="et-menu__volet">
          <button type="button" data-faire="intitule">Modifier l’intitulé<small>Le titre, les dates, la formation</small></button><hr>
          <button type="button" data-faire="pdf">Enregistrer en PDF<small>Les chiffres, l’état des lieux et la liste</small></button>
          <button type="button" data-faire="csv">Exporter en CSV<small>Pour Excel, LibreOffice ou un tableau de suivi</small></button>
          <button type="button" data-faire="json">Exporter en JSON<small>Une copie des données</small></button>
        </div></details></div></div>
    <dl class="ca-chiffres" id="chiffres"></dl>
    <div class="et-colonnes" style="margin-bottom:var(--px-10)"><section id="afaire"></section><section id="pistes"></section></div>
    <section style="margin-bottom:var(--px-10)"><h2 class="et-rubrique">Liste <small id="compte"></small></h2>
      <div class="et-choix" id="groupes" role="group" aria-label="Filtrer par statut"></div>
      <div class="ca-filtres"><label class="as-masque" for="cq">Rechercher</label><input class="as-champ__saisie" id="cq" type="search" placeholder="Structure, personne, ville, note…">
        <label class="as-masque" for="cat">Catégorie</label><select class="as-champ__saisie" id="cat"></select>
        <label class="as-masque" for="ctri">Trier</label><select class="as-champ__saisie" id="ctri"><option value="suivi">À suivre en premier</option><option value="prochaine">Par prochaine action</option><option value="envoi">Par date d’envoi</option><option value="nom">Par nom</option></select></div>
      <table class="ca-table"><thead><tr><th scope="col">Structure</th><th scope="col">Destinataire</th><th scope="col">Envoyée</th><th scope="col">Statut</th><th scope="col">Prochaine action</th><th scope="col" class="ca-col-tel">Téléphone</th></tr></thead><tbody id="lignes"></tbody></table></section>
    <section><h2 class="et-rubrique">État des lieux <button class="et-lien" type="button" data-faire="copier">Copier le texte</button></h2>
      <div class="ca-bilan"><pre id="bilan"></pre><div class="ca-bilan__champs">
        <label class="as-champ"><span class="as-champ__libelle">Principales difficultés</span><textarea class="as-champ__saisie" id="difficultes" rows="4" placeholder="Peu de réponses, refus sans motif, structures qui ne prennent pas de stage de cette durée…"></textarea></label>
        <label class="as-champ"><span class="as-champ__libelle">Besoins d’accompagnement</span><textarea class="as-champ__saisie" id="besoins" rows="4" placeholder="Mises en relation, préparation aux entretiens…"></textarea><span class="as-champ__aide">Ces deux textes s’ajoutent au texte copié et au PDF.</span></label></div></div></section>`)

  // ---------- l'écran ----------
  const signature = () => [fiche.prenom, fiche.nom].filter(Boolean).join(' ')
  function rendre() {
    const c = etat.candidatures, auj = m.aujourdhui(), s = m.chiffres(c, auj)
    $('#titre', vue).textContent = etat.recherche.titre
    $('#precision', vue).textContent = etat.recherche.precision || 'Ce que vous avez envoyé, et la suite'
    const dernier = s.entretiens[0]
    const chiffre = (nom, n, detail, alerte) => html`<div class="${alerte ? 'ca-alerte' : ''}"><dt>${nom}</dt><dd><b>${n}</b>${detail}</dd></div>`
    poser($('#chiffres', vue), html`
      ${chiffre('Contactées', s.contactees, `${s.recentes} ces 30 derniers jours`)}
      ${chiffre('Relances faites', s.relances, `${pluriel(s.relancees, 'structure relancée', 'structures relancées')}`)}
      ${chiffre('Réponses', s.reponses, `${s.discussion.length} en discussion, ${s.refus} refus`)}
      ${chiffre('Entretiens', s.entretiens.length, dernier ? `${dernier.c.org}, ${m.dateCourte(dernier.e.date)}` : 'aucun pour l’instant')}
      ${chiffre('Sans réponse', s.sansReponse, `${s.vieilles} depuis plus de 30 jours`)}
      ${chiffre('En retard', s.retard, s.retard ? 'à faire ou à reporter' : 'rien en retard', s.retard > 0)}`)
    rendreAFaire(auj)
    rendrePistes()
    rendreFiltres()
    rendreListe()
    $('#bilan', vue).textContent = m.texteBilan(etat, { signature: signature() })
    for (const k of ['difficultes', 'besoins']) { const t = $(`#${k}`, vue); if (document.activeElement !== t) t.value = etat.bilan[k] }
  }

  const ligneAction = ({ c, k }) => html`<li class="et-ligne"><button class="et-ligne__texte" type="button" data-faire="ouvrir" data-id="${c.id}"><b>${c.org}</b><span title="${c.prochaine.texte}">${c.prochaine.texte || 'Action à préciser'}</span></button><span class="et-ligne__date ${k < 0 ? 'ca-retard' : k === 0 ? 'ca-jour' : ''}" title="${m.dateChiffres(c.prochaine.date)}">${k === null ? '' : k < 0 ? `retard de ${-k} j` : k === 0 ? 'aujourd’hui' : m.dateCourte(c.prochaine.date)}</span></li>`
  function rendreAFaire(auj) {
    const g = m.aFaire(etat.candidatures, auj)
    const urgent = g.jour.length || g.retard.length
    const groupe = (titre, liste, max) => liste.length > 0 && html`<p class="ca-groupe">${titre} (${liste.length})</p><ul class="et-liste">${(toutVoir ? liste : liste.slice(0, max)).map(ligneAction)}</ul>`
    const max = { jour: 99, retard: 5, venir: urgent ? 3 : 6, sans: 2 }
    const caches = toutVoir ? 0 : Object.entries(max).reduce((n, [k, x]) => n + Math.max(0, g[k].length - x), 0)
    poser($('#afaire', vue), html`<h2 class="et-rubrique">À faire <small>${g.total ? pluriel(g.total, 'action prévue', 'actions prévues') : ''}</small></h2>
      ${g.retard.length > 0 && html`<div class="ca-reporter"><label for="report">Reporter ${g.retard.length > 1 ? `les ${g.retard.length} actions en retard` : 'l’action en retard'} au</label><input class="as-champ__saisie" type="date" id="report" value="${m.prochainJourOuvre(auj)}"><button class="et-lien" type="button" data-faire="reporter">Reporter</button></div>`}
      ${groupe('Aujourd’hui', g.jour, max.jour)}${groupe('En retard', g.retard, max.retard)}${groupe('À venir', g.venir, max.venir)}${groupe('Sans date', g.sans, max.sans)}
      ${!g.total && html`<p class="et-vide">Rien de prévu. Ajoutez une prochaine action dans une fiche.</p>`}
      ${(caches > 0 || toutVoir) && html`<p style="margin-top:var(--px-2)"><button class="et-lien" type="button" data-faire="tout">${toutVoir ? 'Réduire' : `Afficher les ${g.total} actions`}</button></p>`}`)
  }
  function rendrePistes() {
    const l = m.trier(etat.candidatures.filter(m.enDiscussion), 'suivi')
    poser($('#pistes', vue), html`<h2 class="et-rubrique">En discussion</h2>
      ${l.length ? html`<ul class="et-liste">${l.map((c) => {
        const e = m.dernierEvenement(c, ['reponse', 'entretien', 'appel', 'relance', 'refus']) ?? m.dernierEvenement(c)
        return html`<li class="et-ligne ca-piste"><button class="et-ligne__texte" type="button" data-faire="ouvrir" data-id="${c.id}"><b>${c.org}</b><span>${c.destinataire.nom ? m.nomPropre(c.destinataire.nom) : c.entite}</span></button>${statut(c.statut)}
          <div style="grid-column:1/-1">${e && html`<p><span class="ca-doux">${e.quand || m.dateCourte(e.date)} ·</span> ${e.texte}</p>`}${c.prochaine.texte && html`<p class="ca-doux">Ensuite${c.prochaine.date && ` (${m.dateCourte(c.prochaine.date)})`} : ${c.prochaine.texte}</p>`}</div></li>`
      })}</ul>` : html`<p class="et-vide">Aucune piste en discussion pour l’instant.</p>`}`)
  }
  function rendreFiltres() {
    poser($('#groupes', vue), html`${m.GROUPES.map((g) => {
      const n = etat.candidatures.filter(g.test).length
      return (n || g.id === 'tout' || g.id === filtre.groupe) && html`<button type="button" data-faire="groupe" data-id="${g.id}" aria-pressed="${String(filtre.groupe === g.id)}">${g.nom}<small>${n}</small></button>`
    })}`)
    const cats = new Map()
    for (const c of etat.candidatures) if (c.categorie) cats.set(c.categorie, (cats.get(c.categorie) ?? 0) + 1)
    if (filtre.categorie && !cats.has(filtre.categorie)) filtre.categorie = ''
    poser($('#cat', vue), html`<option value="">Toutes les catégories</option>${[...cats.keys()].sort((a, b) => a.localeCompare(b, 'fr')).map((n) => html`<option value="${n}" ${n === filtre.categorie ? 'selected' : ''}>${n} (${cats.get(n)})</option>`)}`)
  }
  function rendreListe() {
    const g = m.GROUPES.find((x) => x.id === filtre.groupe)
    const l = m.trier(etat.candidatures.filter((c) => g.test(c) && (!filtre.categorie || c.categorie === filtre.categorie) && cherche(m.texteRecherche(c), filtre.q)), filtre.tri)
    $('#compte', vue).textContent = l.length === etat.candidatures.length ? pluriel(l.length, 'fiche') : `${l.length} sur ${etat.candidatures.length}`
    poser($('#lignes', vue), l.length ? l.map(ligneListe) : html`<tr><td colspan="6" class="et-vide">${etat.candidatures.length ? 'Aucune fiche ne correspond à ces filtres.' : 'Aucune fiche pour l’instant. Créez-en une, ou importez votre ancien suivi.'}</td></tr>`)
  }
  function ligneListe(c) {
    const p = c.prochaine, k = m.estFermee(c) ? null : m.ecart(p.date), envoi = m.dernierEnvoi(c), t = c.tels[0]
    const refus = c.statut === 'refusee' && m.dernierEvenement(c, ['refus'])
    return html`<tr tabindex="0" data-faire="ouvrir" data-id="${c.id}">
      <td><b class="ca-org">${c.org}</b>${c.code && html`<small class="ca-code">${c.code}</small>`}${c.entite && html`<small>${c.entite}</small>`}${c.categorie && html`<small>${c.categorie}${c.priorite && ` · ${c.priorite}`}</small>`}</td>
      <td>${c.destinataire.nom ? m.nomPropre(c.destinataire.nom) : !c.destinataire.fonction && rien}${c.destinataire.fonction && html`<small>${c.destinataire.fonction}</small>`}</td>
      <td style="white-space:nowrap">${envoi ? html`${c.envoiApprox && envoi === c.envoi && '≈ '}${m.dateCourte(envoi)}<small>${m.relatif(envoi)}</small>` : rien}${c.canal && html`<small style="white-space:normal">${c.canal}</small>`}</td>
      <td>${statut(c.statut)}</td>
      <td>${!m.estFermee(c) && (p.texte || p.date) ? html`<span class="${k < 0 ? 'ca-retard' : k === 0 ? 'ca-jour' : ''}">${p.date ? `${k === 0 ? 'Aujourd’hui' : m.dateCourte(p.date)}${k < 0 ? ` · retard de ${-k} j` : ''}` : 'Sans date'}</span><small>${p.texte}</small>` : refus ? html`<small>Refus ${refus.quand ? refus.quand.toLowerCase() : `le ${m.dateCourte(refus.date)}`}</small>` : rien}</td>
      <td class="ca-col-tel">${t ? lien(tel(t.num), t.num, t.label) : rien}</td></tr>`
  }

  // ---------- la fiche ----------
  function ouvrir(id, enEdition = false) {
    if (!trouver(id)) return
    ouverte = id
    edition = enEdition
    if (!tiroir) {
      tiroir = document.createElement('dialog')
      tiroir.className = 'as-fenetre ca-fiche'
      tiroir.setAttribute('aria-labelledby', 'fiche-titre')
      document.body.append(tiroir)
      tiroir.addEventListener('click', (e) => { if (e.target === tiroir) fermer() })
      tiroir.addEventListener('cancel', (e) => { e.preventDefault(); if (edition) { edition = false; rendreFiche() } else fermer() })
      brancherFiche()
    }
    rendreFiche()
    if (!tiroir.open) tiroir.showModal()
    tiroir.querySelector('.as-fenetre__corps').scrollTop = 0
    if (edition) { const o = $('[name=org]', tiroir); o.focus(); o.select() }
    history.replaceState(null, '', `#candidatures/${id}`)
  }
  function fermer() {
    ouverte = null
    edition = false
    if (tiroir?.open) tiroir.close()
    if (location.hash.startsWith('#candidatures')) history.replaceState(null, '', '#candidatures')
  }
  function rendreFiche() {
    const c = trouver(ouverte)
    if (!c) return fermer()
    if (edition) depart = structuredClone(c)
    const defile = $('.as-fenetre__corps', tiroir)?.scrollTop ?? 0
    poser(tiroir, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">${[c.code, c.categorie, c.priorite && `priorité ${c.priorite}`].filter(Boolean).join(' · ') || 'candidature'}</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
      <div class="as-fenetre__corps"><h2 id="fiche-titre">${c.org || 'Sans nom'}</h2>${c.entite && html`<p class="ca-doux" style="margin-top:var(--px-1)">${c.entite}</p>`}${edition ? formulaire(c) : lecture(c)}</div>`)
    $('.as-fenetre__corps', tiroir).scrollTop = defile
  }

  function lecture(c) {
    const p = c.prochaine, k = m.ecart(p.date), retard = m.enRetard(c), d = c.destinataire, envoi = m.dernierEnvoi(c)
    const contacts = (liste, rendu) => (liste.length ? html`<ul>${liste.map((x) => html`<li>${rendu(x)}${x.label && html`<small>${x.label}</small>`}</li>`)}</ul>` : rien)
    const type = ['piste', 'preparee'].includes(c.statut) ? 'envoi' : m.enDiscussion(c) ? 'reponse' : 'relance'
    const courriers = docs.filter((x) => x.candidature === c.id)
    const cites = new Set(c.fichiers.map((f) => f.nom))
    const autres = c.documents.filter((t) => !cites.has(nomCite(t)))
    return html`
      <div class="ca-fiche__haut"><label class="as-masque" for="fs">Statut</label><select class="as-champ__saisie" id="fs">${m.PARCOURS.map((s) => html`<option value="${s}" ${s === c.statut ? 'selected' : ''}>${m.STATUTS[s]}</option>`)}</select>
        <button class="as-bouton as-bouton--petit" type="button" data-faire="ecrire">Écrire un courrier</button>
        ${c.emails[0] && html`<button class="et-lien" type="button" data-faire="dehors" data-url="mailto:${c.emails[0].addr}">E-mail</button>`}
        ${c.tels[0] && html`<button class="et-lien" type="button" data-faire="dehors" data-url="${tel(c.tels[0].num)}">Appeler</button>`}
        <button class="et-lien et-lien--doux" type="button" data-faire="modifier">Modifier</button></div>

      <section><h3>Prochaine action</h3><div class="ca-action ${retard ? 'ca-action--retard' : ''}">
        <div class="ca-action__champs"><label class="as-masque" for="pd">Date</label><input class="as-champ__saisie" type="date" id="pd" data-prochaine="date" value="${p.date}"><label class="as-masque" for="pt">Action</label><textarea class="as-champ__saisie" id="pt" data-prochaine="texte" rows="2" placeholder="Relancer par téléphone…">${p.texte}</textarea></div>
        <div class="et-actions"><button class="as-bouton as-bouton--ouvert as-bouton--petit" type="button" data-faire="fait" ${p.texte || p.date ? '' : 'disabled'}>Fait</button><button class="et-lien" type="button" data-faire="semaine" ${p.date ? '' : 'disabled'}>Reporter de 7 jours</button><button class="et-lien et-lien--doux" type="button" data-faire="effacer" ${p.texte || p.date ? '' : 'disabled'}>Effacer</button><span class="${retard ? 'ca-retard' : ''}">${retard ? `en retard de ${-k} j` : m.relatif(p.date)}</span></div></div></section>

      <section><h3>Contact</h3><dl class="ca-paires">
        <dt>Destinataire</dt><dd>${d.nom && html`<b>${d.nom}</b>`}${d.fonction && html`<small>${d.fonction}</small>`}${!d.nom && !d.fonction && rien}</dd>
        <dt>Adresse</dt><dd class="ca-lignes">${c.adresse || rien}</dd>
        <dt>Téléphone</dt><dd>${contacts(c.tels, (t) => lien(tel(t.num), t.num))}</dd>
        <dt>E-mail</dt><dd>${contacts(c.emails, (e) => lien(`mailto:${e.addr}`, e.addr))}</dd>
        ${c.web && html`<dt>Site</dt><dd>${lien(/^https?:/i.test(c.web) ? c.web : `https://${c.web}`, c.web.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</dd>`}</dl>
        ${(d.nom || c.adresse || c.tels.length > 0 || c.emails.length > 0) && html`<button class="et-lien et-lien--doux" type="button" data-faire="au-carnet" title="Dans le coffre, avec vos autres contacts">Garder ce contact dans le carnet</button>`}</section>

      <section class="ca-joints"><h3>Documents</h3>
        ${courriers.length > 0 && html`<ul class="et-liste">${courriers.map((x) => html`<li class="et-ligne"><button class="et-ligne__texte" type="button" data-faire="document" data-id="${x.id}"><b>${x.outil === 'pdf' ? x.titre : x.sousTitre || x.titre}</b><span>${x.par === 'claude' ? 'Écrit par Claude, à relire' : x.outil === 'pdf' ? `PDF : ${x.sousTitre}` : 'Courrier à modifier dans Établi'} · ${quand(x.modifie, { heure: false })}</span></button>
          <div class="et-ligne__actions">${x.pdf && html`<button class="et-lien" type="button" data-faire="pdf-document" data-id="${x.id}">PDF</button>`}<button class="et-lien et-lien--doux" type="button" data-faire="envoye" data-id="${x.id}">Noter l’envoi</button></div></li>`)}</ul>`}
        ${c.fichiers.length > 0 && html`<ul class="et-liste" style="border-top:0">${c.fichiers.map((f) => html`<li class="et-ligne"><button class="et-ligne__texte" type="button" data-faire="fichier" data-chemin="${f.chemin}"><b>${c.documents.find((t) => nomCite(t) === f.nom) ?? f.nom}</b></button>
          <div class="et-ligne__actions"><button class="et-lien et-lien--doux" type="button" data-faire="montrer" data-chemin="${f.chemin}">Montrer</button><button class="et-lien et-lien--doux" type="button" data-faire="retirer" data-chemin="${f.chemin}">Retirer</button></div></li>`)}</ul>`}
        ${autres.length > 0 && html`<ul style="margin-top:var(--px-2)">${autres.map((t) => html`<li class="ca-doux">${t}</li>`)}</ul>`}
        ${!courriers.length && !c.fichiers.length && !autres.length && html`<p class="ca-doux">Aucun document pour l’instant.</p>`}
        <div class="et-actions" style="margin-top:var(--px-2)"><button class="et-lien" type="button" data-faire="reunir" title="La lettre, le CV et le reste, dans un seul fichier à envoyer">Réunir en un seul PDF</button><button class="et-lien" type="button" data-faire="joindre">Joindre un fichier</button></div></section>

      <section><h3>Historique</h3>
        <form class="ca-evenement" id="evenement" autocomplete="off"><label class="as-masque" for="ed">Date</label><input class="as-champ__saisie" type="date" id="ed" name="date" value="${m.aujourdhui()}" required>
          <label class="as-masque" for="et">Type</label><select class="as-champ__saisie" id="et" name="type">${Object.entries(m.TYPES).map(([id, nom]) => html`<option value="${id}" ${id === type ? 'selected' : ''}>${nom}</option>`)}</select>
          <label class="as-masque" for="ex">Ce qui s’est passé</label><input class="as-champ__saisie" type="text" id="ex" name="texte" placeholder="Ce qui s’est passé" required>
          <div class="et-actions"><button class="as-bouton as-bouton--ouvert as-bouton--petit" type="submit">Ajouter</button><label class="as-case" style="font-size:14px"><input type="checkbox" name="suivre" checked>Mettre le statut à jour</label></div></form>
        ${c.historique.length ? html`<ul class="ca-histoire">${m.evenements(c).map(({ e, i }) => html`<li><time>${e.quand || `${e.approx ? '≈ ' : ''}${m.dateCourte(e.date)}`}</time><span><b>${m.TYPES[e.type] ?? e.type}</b>${e.texte}</span><button class="et-lien et-lien--doux" type="button" data-faire="oublier" data-i="${i}" aria-label="Supprimer cet événement">Retirer</button></li>`)}</ul>` : html`<p class="ca-doux">Aucun événement.</p>`}</section>

      ${(c.canal || envoi || c.notes) && html`<section><h3>Candidature</h3><dl class="ca-paires"><dt>Envoyée</dt><dd>${envoi ? html`${c.envoiApprox && envoi === c.envoi && '≈ '}${m.dateLongue(envoi)} <span class="ca-doux">(${m.relatif(envoi)})</span>` : rien}</dd>${c.canal && html`<dt>Canal</dt><dd>${c.canal}</dd>`}${c.notes && html`<dt>Notes</dt><dd class="ca-lignes">${c.notes}</dd>`}</dl></section>`}
      ${c.verifier.length > 0 && html`<section><h3>À vérifier</h3><div class="et-note et-note--appui">${c.verifier.map((v) => html`<p>${v}</p>`)}</div></section>`}
      ${c.sources.length > 0 && html`<section><h3>Sources</h3><ul>${c.sources.map((s) => html`<li>${lien(s.url, s.titre || s.url)}</li>`)}</ul></section>`}`
  }

  const enLignes = { tels: (c) => c.tels.map((t) => t.num + (t.label ? ` — ${t.label}` : '')), emails: (c) => c.emails.map((e) => e.addr + (e.label ? ` — ${e.label}` : '')), sources: (c) => c.sources.map((s) => (s.titre ? `${s.titre} | ` : '') + s.url) }
  function formulaire(c) {
    const cats = [...new Set(etat.candidatures.map((x) => x.categorie).filter(Boolean))].sort()
    const champ = (nom, titre, valeur, { classe = 'et-3', type = 'text', lignes = 0, aide = '', liste = '' } = {}) => html`<label class="as-champ ${classe}"><span class="as-champ__libelle">${titre}</span>${lignes ? html`<textarea class="as-champ__saisie" style="min-height:0" name="${nom}" rows="${lignes}">${valeur}</textarea>` : html`<input class="as-champ__saisie" name="${nom}" type="${type}" value="${valeur}" ${liste && html`list="${liste}"`}>`}${aide && html`<span class="as-champ__aide">${aide}</span>`}</label>`
    return html`<form id="edition" data-numero="${++formulaires}" autocomplete="off" style="margin-top:var(--px-5)"><datalist id="cats">${cats.map((x) => html`<option value="${x}">`)}</datalist><div class="et-grille">
      ${champ('org', 'Structure', c.org, { classe: '' })}${champ('entite', 'Service ou précision', c.entite, { classe: '' })}
      ${champ('categorie', 'Catégorie', c.categorie, { liste: 'cats' })}<label class="as-champ et-3"><span class="as-champ__libelle">Statut</span><select class="as-champ__saisie" name="statut">${m.PARCOURS.map((s) => html`<option value="${s}" ${s === c.statut ? 'selected' : ''}>${m.STATUTS[s]}</option>`)}</select></label>
      <p class="et-actions"><button class="et-lien" type="button" data-faire="contact" title="Le coffre s’ouvre : vous y choisissez un contact">Prendre un contact dans le carnet</button></p>
      ${champ('nom', 'Destinataire', c.destinataire.nom)}${champ('fonction', 'Fonction', c.destinataire.fonction)}
      ${champ('adresse', 'Adresse', c.adresse, { classe: '', lignes: 3, aide: 'Le code postal et la ville sur la dernière ligne : un courrier les reprend.' })}
      ${champ('tels', 'Téléphones', enLignes.tels(c).join('\n'), { classe: '', lignes: 2, aide: 'Un par ligne : numéro — précision' })}
      ${champ('emails', 'E-mails', enLignes.emails(c).join('\n'), { classe: '', lignes: 2, aide: 'Un par ligne : adresse — précision' })}
      ${champ('web', 'Site', c.web, { classe: '' })}
      ${champ('canal', 'Canal', c.canal, { aide: 'Courrier, e-mail, site…' })}${champ('envoi', 'Date d’envoi', c.envoi, { type: 'date' })}
      <label class="as-case"><input type="checkbox" name="envoiApprox" ${c.envoiApprox ? 'checked' : ''}>Date d’envoi approximative</label>
      ${champ('code', 'Code', c.code)}${champ('priorite', 'Priorité', c.priorite, { aide: 'P1, P2…' })}
      ${champ('notes', 'Notes', c.notes, { classe: '', lignes: 5 })}
      ${champ('documents', 'Documents cités', c.documents.join('\n'), { classe: '', lignes: 2, aide: 'Un par ligne. Pour un fichier à ouvrir, utilisez plutôt « Joindre un fichier ».' })}
      ${champ('verifier', 'À vérifier', c.verifier.join('\n'), { classe: '', lignes: 2, aide: 'Un point par ligne ; videz la case quand c’est vérifié.' })}
      ${champ('resumeBilan', 'Résumé pour l’état des lieux', c.resumeBilan, { classe: '', aide: 'Affiché pour les pistes en discussion.' })}
      ${champ('sources', 'Sources', enLignes.sources(c).join('\n'), { classe: '', lignes: 2, aide: 'Une par ligne : titre | adresse' })}
      </div><div class="et-actions"><button class="as-bouton" type="submit">Enregistrer</button><button class="et-lien et-lien--doux" type="button" data-faire="annuler-edition">Annuler</button><button class="et-lien" type="button" data-faire="supprimer" style="margin-left:auto">Supprimer la fiche</button></div></form>`
  }
  const lignes = (t) => String(t).split('\n').map((x) => x.trim()).filter(Boolean)
  const avecPrecision = (t, cle) => lignes(t).map((l) => { const [, a, , b] = /^(.*?)(\s+[—–-]\s+(.*))?$/.exec(l); return { [cle]: a.trim(), label: (b ?? '').trim() } })

  function brancherFiche() {
    const c = () => trouver(ouverte)
    boutons(tiroir, {
      fermer,
      modifier: () => { edition = true; rendreFiche(); $('[name=org]', tiroir).focus() },
      'annuler-edition': () => { edition = false; rendreFiche() },
      dehors: (b) => appeler('app.lien', b.dataset.url),
      ecrire: () => nouveau('courriers', { candidature: ouverte }),
      contact: tenter(() => appeler('documents.contact', 'candidature', $('#edition', tiroir).dataset.numero)),
      'au-carnet': tenter(async () => { const x = c(); await appeler('documents.auCarnet', { ...depuisCourrier(m.versCourrier(x)), tels: x.tels.map((t) => ({ num: t.num })), mails: x.emails.map((e) => ({ adr: e.addr })), site: x.web }); message('Le coffre s’ouvre : gardez-y ce contact.') }),
      document: (b) => ouvrirDocument({ outil: docs.find((x) => x.id === b.dataset.id)?.outil ?? 'courriers', id: b.dataset.id }),
      reunir: () => nouveau('pdf', { candidature: ouverte }),
      'pdf-document': tenter((b) => appeler('documents.ouvrirPdf', b.dataset.id)),
      envoye: (b) => {
        const d = docs.find((x) => x.id === b.dataset.id)
        const nouveauStatut = modifier(() => m.ajouterEvenement(c(), { date: m.aujourdhui(), type: 'envoi', texte: `${d?.outil === 'pdf' ? 'Dossier' : 'Courrier'} envoyé${d?.pdf ? ` (${d.pdf.nom})` : ''}` }))
        message(`Envoi noté${nouveauStatut ? ` · statut : ${m.STATUTS[nouveauStatut]}` : ''}`, ['Annuler', annuler])
      },
      fichier: tenter((b) => appeler('candidatures.ouvrirFichier', ouverte, b.dataset.chemin)),
      montrer: tenter((b) => appeler('candidatures.montrerFichier', ouverte, b.dataset.chemin)),
      retirer: (b) => modifier(() => { c().fichiers = c().fichiers.filter((f) => f.chemin !== b.dataset.chemin) }, 'Fichier retiré de la fiche ; il reste dans le dossier'),
      joindre: tenter(async () => {
        await enCours
        const fichiers = await appeler('candidatures.joindre', ouverte)
        if (!fichiers) return
        c().fichiers = fichiers
        rendreFiche()
        message('Fichier joint')
      }),
      fait: () => {
        const f = c(), texte = f.prochaine.texte || 'Action faite'
        const nouveauStatut = modifier(() => { const s = m.ajouterEvenement(f, { date: m.aujourdhui(), type: m.typeAction(texte), texte }); f.prochaine = { date: '', texte: '' }; return s })
        message(`Noté dans l’historique${nouveauStatut ? ` · statut : ${m.STATUTS[nouveauStatut]}` : ''}. Indiquez la suite.`, ['Annuler', annuler])
        $('#pt', tiroir).focus()
      },
      semaine: () => modifier(() => { const p = c().prochaine, auj = m.aujourdhui(); p.date = m.plusJours(p.date < auj ? auj : p.date, 7) }, 'Reportée de 7 jours'),
      effacer: () => modifier(() => { c().prochaine = { date: '', texte: '' } }, 'Prochaine action effacée'),
      oublier: (b) => modifier(() => { c().historique.splice(+b.dataset.i, 1) }, 'Événement retiré'),
      supprimer: tenter(async () => {
        const f = c()
        if (!await confirmer({ titre: `Supprimer la fiche « ${f.org} »`, texte: 'Ses courriers et ses fichiers restent dans le dossier.', oui: 'Supprimer', danger: true })) return
        fermer()
        modifier(() => { etat.candidatures = etat.candidatures.filter((x) => x.id !== f.id) }, 'Fiche supprimée')
      }),
    })
    tiroir.addEventListener('click', (e) => { const a = e.target.closest('a[data-dehors]'); if (a) { e.preventDefault(); appeler('app.lien', a.href) } })
    tiroir.addEventListener('change', (e) => {
      const t = e.target
      if (t.id === 'fs') return void modifier(() => { c().statut = t.value }, `Statut : ${m.STATUTS[t.value]}`)
      const cle = t.dataset.prochaine
      if (!cle || c().prochaine[cle] === t.value.trim()) return
      // Sans redessiner la fiche : un clic en cours sur « Fait » ne doit pas se perdre.
      memoriser()
      c().prochaine[cle] = t.value.trim()
      enregistrer()
      rendre()
      const p = c().prochaine, retard = m.enRetard(c()), boite = $('.ca-action', tiroir), dit = $('.ca-action .et-actions span', tiroir)
      boite.classList.toggle('ca-action--retard', retard)
      dit.className = retard ? 'ca-retard' : ''
      dit.textContent = retard ? `en retard de ${-m.ecart(p.date)} j` : m.relatif(p.date)
      for (const [f, oui] of [['fait', p.texte || p.date], ['effacer', p.texte || p.date], ['semaine', p.date]]) $(`[data-faire=${f}]`, tiroir).disabled = !oui
    })
    tiroir.addEventListener('submit', (e) => {
      e.preventDefault()
      const f = e.target.elements
      if (e.target.id === 'evenement') {
        const nouveauStatut = modifier(() => m.ajouterEvenement(c(), { date: f.date.value, type: f.type.value, texte: f.texte.value.trim() }, f.suivre.checked))
        message(`Ajouté à l’historique${nouveauStatut ? ` · statut : ${m.STATUTS[nouveauStatut]}` : ''}`, ['Annuler', annuler])
      } else if (e.target.id === 'edition') {
        edition = false
        const saisie = {
          org: f.org.value.trim() || 'Sans nom', destinataire: { nom: f.nom.value.trim(), fonction: f.fonction.value.trim() }, statut: f.statut.value,
          ...Object.fromEntries(['entite', 'categorie', 'code', 'priorite', 'adresse', 'web', 'canal', 'notes', 'resumeBilan'].map((k) => [k, f[k].value.trim()])),
          tels: avecPrecision(f.tels.value, 'num'), emails: avecPrecision(f.emails.value, 'addr'), envoi: f.envoi.value, envoiApprox: f.envoiApprox.checked && !!f.envoi.value,
          documents: lignes(f.documents.value), verifier: lignes(f.verifier.value),
          sources: lignes(f.sources.value).map((l) => { const i = l.lastIndexOf(' | '); return i < 0 ? { titre: '', url: l } : { titre: l.slice(0, i).trim(), url: l.slice(i + 3).trim() } }),
        }
        // Seulement ce qui a été changé dans le formulaire : la fiche a pu bouger pendant qu'il était ouvert.
        modifier(() => Object.assign(c(), fusionner(depart, { ...depart, ...saisie }, c())), 'Fiche enregistrée')
      }
    })
  }

  // ---------- les commandes ----------
  const exporter = (format) => tenter(async () => { await enCours; const f = await appeler('candidatures.exporter', format); message(`${f.nom} est dans Fichiers`, ['Ouvrir', () => appeler('fichiers.ouvrir', f.relatif)], ['Montrer', () => appeler('fichiers.montrer', f.relatif)]) })
  const pdf = tenter(async () => {
    const avant = toutVoir
    toutVoir = true
    rendre()
    $('#bilan', vue).textContent = m.texteBilan(etat, { signature: signature(), champs: true })
    try {
      const f = await appeler('candidatures.pdf')
      message(`${f.nom} est dans Fichiers`, ['Ouvrir', () => appeler('fichiers.ouvrir', f.relatif)])
    } finally { toutVoir = avant; rendre() }
  })
  function nouvelle() {
    const c = m.ficheVide()
    modifier(() => { etat.candidatures.push(c) })
    ouvrir(c.id, true)
  }
  boutons(vue, {
    nouvelle,
    ouvrir: (b, e) => { if (!e.target.closest('a')) ouvrir(b.dataset.id) },
    groupe: (b) => { filtre.groupe = b.dataset.id; rendreFiltres(); rendreListe() },
    tout: () => { toutVoir = !toutVoir; rendreAFaire(m.aujourdhui()) },
    reporter: () => {
      const date = $('#report', vue).value
      if (m.numero(date) === null) return message('Choisissez une date.')
      const l = etat.candidatures.filter((c) => m.enRetard(c))
      modifier(() => { for (const c of l) c.prochaine.date = date }, `${pluriel(l.length, 'action reportée', 'actions reportées')} au ${m.dateCourte(date)}`)
    },
    copier: tenter(async () => { await appeler('app.copier', m.texteBilan(etat, { signature: signature(), champs: true })); message('Texte copié') }),
    csv: exporter('csv'),
    json: exporter('json'),
    pdf,
    intitule: tenter(async () => {
      const titre = await saisir({ titre: 'Intitulé du suivi', libelle: 'Titre', valeur: etat.recherche.titre, oui: 'Continuer' })
      if (titre === null) return
      const precision = await saisir({ titre: 'Intitulé du suivi', libelle: 'Précision', valeur: etat.recherche.precision || 'Formation, dates, durée', aide: 'Affichée au-dessus du titre, et dans l’état des lieux.', oui: 'Enregistrer' })
      modifier(() => { etat.recherche = { titre, precision: precision ?? etat.recherche.precision } }, 'Intitulé enregistré')
    }),
  })
  vue.addEventListener('click', (e) => { const a = e.target.closest('a[data-dehors]'); if (a) { e.preventDefault(); appeler('app.lien', a.href) } })
  vue.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-id]')) { e.preventDefault(); ouvrir(e.target.dataset.id) } })
  $('#cq', vue).addEventListener('input', (e) => { filtre.q = e.target.value; rendreListe() })
  $('#cat', vue).addEventListener('change', (e) => { filtre.categorie = e.target.value; rendreListe() })
  $('#ctri', vue).addEventListener('change', (e) => { filtre.tri = e.target.value; rendreListe() })
  for (const k of ['difficultes', 'besoins']) $(`#${k}`, vue).addEventListener('input', (e) => { etat.bilan[k] = e.target.value; enregistrerBientot() })

  /** Un contact du carnet, choisi dans la fenêtre du coffre : il remplit le formulaire ouvert. Rien n'est enregistré tant qu'on ne le dit pas. */
  const plusDeContact = sur('contact', (x) => {
    const form = $('#edition', tiroir ?? document), f = form?.elements
    if (!f || +form.dataset.numero !== x.numero) return message('Le formulaire qui attendait ce contact est fermé : rouvrez-le, puis recommencez.')
    for (const k of ['nom', 'fonction', 'adresse', 'web']) if (x[k]) f[k].value = x[k]
    if (x.org && (!f.org.value.trim() || f.org.value === 'Sans nom')) f.org.value = x.org
    for (const k of ['tels', 'emails']) { const la = lignes(f[k].value); f[k].value = [...la, ...x[k].filter((v) => !la.some((l) => l.startsWith(v)))].join('\n') }
    message('Le contact est repris : relisez, puis enregistrez')
  })

  rendre()
  if (parametre === 'nouvelle') nouvelle()
  else if (parametre) ouvrir(parametre)

  return {
    pdf,
    actualiser: async (quoi) => {
      if (quoi === 'candidatures') { await enCours; const dossier = await appeler('candidatures.lire'); if (dossier.savedAt !== vu.savedAt) reunir(dossier) }
      if (quoi === 'documents') await lireDocs()
      if (quoi === 'fiche') { fiche = await appeler('fiche.lire'); rendre() }
      rafraichirFiche()
    },
    /** Tout est rangé, ou c'est une erreur : la fenêtre ne se ferme pas sans qu'on le sache. */
    finir: async () => { document.activeElement?.blur?.(); dansUnInstant.annuler(); await (enAttente || souci ? enregistrer() : enCours); if (souci) throw new Error(souci) },
    quitter: () => { plusDeContact(); tiroir?.remove() },
  }
}
