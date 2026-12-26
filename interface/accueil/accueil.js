// L'accueil : une recherche, puis ce que chacun a choisi d'y mettre, dans l'ordre et à la taille qu'il veut.

import { appeler, quand } from '../commun/api.js'
import { confirmer, message, tenter } from '../commun/dialogue.js'
import { $, $$, boutons, html, poser } from '../commun/html.js'
import { brancher, ligne, nouveau, nouveauCV, ouvreDe } from '../documents/actions.js'
import { sauvegarder } from '../sauvegardes/actions.js'
import { cherche, sansAccents } from '../commun/texte.js'
import { STATUTS, texteRecherche } from '../outils/candidatures/modele.js'
import { LARGEURS, deplacer, disposer, enChoix } from './disposition.js'
import { elements, lireTout } from './elements.js'

export async function monter(vue, parametre) {
  let donnees = await lireTout(), choix = await appeler('accueil.lire'), maj = null, edition = parametre === 'modifier'

  poser(vue, html`
    <h1 class="as-masque">Établi</h1>
    <div class="et-recherche"><label class="as-masque" for="q">Rechercher partout</label>
      <input id="q" class="as-champ__saisie" type="search" placeholder="Chercher un courrier, un CV, une entreprise, une page…" autocomplete="off" spellcheck="false"><kbd>Ctrl K</kbd></div>
    <div id="contenu"></div>`)
  const q = $('#q', vue), contenu = $('#contenu', vue)

  const rendre = () => poser(contenu, q.value.trim() ? resultats(q.value) : bureau())
  q.addEventListener('input', rendre)
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { q.value = ''; rendre() }
    if (e.key === 'Enter' && q.value.trim()) $('[data-faire]', contenu)?.click()
  })
  brancher(contenu, (id) => donnees.docs.find((d) => d.id === id))
  boutons(contenu, {
    'nouveau-texte': () => nouveau('textes'),
    'nouveau-courrier': () => nouveau('courriers'),
    'nouveau-cv': tenter(() => nouveauCV()),
    'nouveau-pdf': () => nouveau('pdf'),
    numeriser: () => nouveau('pdf', { numeriser: 1 }),
    'nouvelle-candidature': () => { location.hash = 'candidatures/nouvelle' },
    aller: (b) => { location.hash = b.dataset.ou },
    page: tenter((b) => appeler('pages.ouvrir', b.dataset.id)),
    coffre: tenter(() => appeler('coffre.ouvrir')),
    'verrouiller-coffre': tenter(() => appeler('coffre.verrouiller')),
    sauvegarder,
    copier: tenter(async (b) => { await appeler('app.copier', b.dataset.texte); message('Copié') }),
    modifier: () => { edition = true; rendre(); $('[data-case]', contenu)?.focus() },
    terminer: () => { edition = false; rendre(); $('[data-faire=modifier]', contenu)?.focus() },
    origine: tenter(async () => {
      if (!await confirmer({ titre: 'Remettre l’accueil d’origine', texte: 'Tout reviendra sur l’accueil, à sa place de départ. Vos documents et vos pages ne changent pas.', oui: 'Remettre' })) return
      await garder(null)
    }),
    largeur: (b) => garder(enChoix(places().map((x) => (x.id === caseDe(b) ? { ...x, large: +b.dataset.large } : x))), caseDe(b)),
    retirer: (b) => { const l = places(), i = l.findIndex((x) => x.id === caseDe(b)); garder(enChoix(l.toSpliced(i, 1)), l[i + 1]?.id ?? l[i - 1]?.id) },
    mettre: (b) => garder([...enChoix(places()), { id: b.dataset.element, large: elements(donnees).find((x) => x.id === b.dataset.element).large }], b.dataset.element),
    avant: (b) => pousser(caseDe(b), -1),
    apres: (b) => pousser(caseDe(b), 1),
  })

  // ---------- le bureau ----------
  const places = () => disposer(elements(donnees), choix)
  function bureau() {
    const { docs, suivi, pages, sauvegardes } = donnees, l = places()
    return html`
      ${maj && html`<div class="et-note" style="margin-bottom:var(--px-6)"><p><b>Une nouvelle version d’Établi est disponible.</b> Dans un terminal : <code>${maj.commande}</code> <button class="et-lien" type="button" data-faire="copier" data-texte="${maj.commande}">Copier</button></p></div>`}
      ${!edition && sauvegardes.suspendues && !sauvegardes.vide && html`<div class="et-note" style="margin-bottom:var(--px-6)"><p><b>Les sauvegardes sont suspendues.</b> Rien n’est sauvegardé tant qu’elles ne reprennent pas. <a class="et-lien" href="#sauvegardes">Voir</a></p></div>`}
      ${!edition && !sauvegardes.suspendues && sauvegardes.retard.length > 0 && html`<div class="et-note et-note--appui" style="margin-bottom:var(--px-6)"><p><b>${sauvegardes.retard[0].id === null ? 'Les sauvegardes ne se font plus.' : sauvegardes.retard.length > 1 ? `${sauvegardes.retard.length} sauvegardes à regarder.` : `Une sauvegarde à regarder : ${sauvegardes.retard[0].nom}.`}</b> ${sauvegardes.retard[0].dit} <a class="et-lien" href="#sauvegardes">Voir</a></p></div>`}
      ${!edition && !docs.length && !suivi.candidatures.length && !pages.length && html`<div class="et-note et-note--appui" style="margin-bottom:var(--px-8)">
        <h2 class="et-rubrique" style="margin:0">Commencez par reprendre ce que vous avez</h2>
        <p>Établi cherche vos anciens outils HTML, leurs exports et vos PDF dans Téléchargements, Documents et Bureau. Il vous montre ce qu’il a trouvé, et ne touche pas aux fichiers d’origine.</p>
        <p><a class="as-bouton" href="#importer">Importer</a></p></div>`}
      ${edition ? atelier(l) : html`
        <div class="et-bureau">${l.map((x, i) => html`<div class="et-case et-case--${x.genre} ${!choix && x.genre === 'bloc' && l[i - 1]?.genre !== 'bloc' ? 'et-case--ligne' : ''}" style="--large:${x.large}" data-element="${x.id}">${x.rendre()}</div>`)}</div>
        ${!l.length && html`<p class="et-vide">L’accueil est vide.</p>`}
        <p class="et-bureau__pied"><button class="et-lien et-lien--doux" type="button" data-faire="modifier">Modifier l’accueil</button></p>`}`
  }

  // ---------- le modifier ----------
  function atelier(l) {
    const la = new Set(l.map((x) => x.id)), reste = elements(donnees).filter((x) => !la.has(x.id))
    return html`
      <div class="et-note et-bureau__aide"><p><b>Glissez pour déplacer.</b> Au clavier : Alt et les flèches, Suppr pour retirer. Tout est enregistré à mesure.</p>
        <div class="et-actions"><button class="as-bouton as-bouton--petit" type="button" data-faire="terminer">Terminer</button>${choix && html`<button class="et-lien" type="button" data-faire="origine">Remettre l’accueil d’origine</button>`}</div></div>
      <div class="et-bureau et-bureau--edition" role="list">${l.map((x, i) => html`
        <div class="et-case et-case--${x.genre}" style="--large:${x.large}" data-case="${x.id}" role="listitem" tabindex="0" draggable="true" aria-label="${x.titre}, place ${i + 1} sur ${l.length}">
          <div class="et-case__outils"><b>${x.titre}</b><span class="et-choix" role="group" aria-label="Largeur de ${x.titre}">${LARGEURS.map(([v, nom]) => html`<button type="button" data-faire="largeur" data-large="${v}" aria-pressed="${String(v === x.large)}">${nom}</button>`)}</span>
            <span class="et-case__ordre"><button class="et-lien" type="button" data-faire="avant" ${i ? '' : 'disabled'}>Avant</button><button class="et-lien" type="button" data-faire="apres" ${i < l.length - 1 ? '' : 'disabled'}>Après</button><button class="et-lien et-lien--doux" type="button" data-faire="retirer">Retirer</button></span></div>
          <div class="et-case__apercu" inert>${x.rendre()}</div></div>`)}</div>
      <section class="et-bureau__reste"><h2 class="et-rubrique">À ajouter</h2>
        ${reste.length ? html`<div class="et-choix">${reste.map((x) => html`<button type="button" data-faire="mettre" data-element="${x.id}">${x.titre}<small>${{ outil: 'outil', page: 'page', bloc: 'liste' }[x.genre]}</small></button>`)}</div>` : html`<p class="et-vide">Tout est déjà sur l’accueil. Une page HTML ajoutée dans <a class="et-lien" href="#pages">Pages</a> apparaîtra ici.</p>`}</section>`
  }
  const caseDe = (b) => b.closest('[data-case]').dataset.case
  /** Enregistre la disposition, la montre, et garde la main sur l'élément touché. */
  const garder = tenter(async (neuf, puis = null) => {
    choix = await appeler('accueil.ecrire', neuf)
    rendre()
    if (puis) $(`[data-case="${CSS.escape(puis)}"]`, contenu)?.focus()
  })
  function pousser(id, pas) {
    const l = places(), i = l.findIndex((x) => x.id === id), j = i + pas
    if (j < 0 || j >= l.length) return
    garder(enChoix(deplacer(l, id, pas < 0 ? l[j].id : l[j + 1]?.id ?? null)), id)
  }
  contenu.addEventListener('keydown', (e) => {
    const x = e.target.closest?.('[data-case]')
    if (!x || e.target !== x) return
    const pas = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]
    if (pas && e.altKey) pousser(x.dataset.case, pas)
    else if (pas) $$('[data-case]', contenu)[$$('[data-case]', contenu).indexOf(x) + pas]?.focus()
    else if (e.key === 'Delete') $('[data-faire=retirer]', x).click()
    else return
    e.preventDefault()
  })
  let partie = null
  const effacer = () => { for (const x of $$('.et-case--avant, .et-case--apres', contenu)) x.classList.remove('et-case--avant', 'et-case--apres') }
  const ou = (e) => { const x = e.target.closest?.('[data-case]'); if (!x) return null; const r = x.getBoundingClientRect(); return { x, apres: e.clientX > r.left + r.width / 2 } }
  contenu.addEventListener('dragstart', (e) => {
    const x = e.target.closest?.('[data-case]')
    if (!x) return
    partie = x.dataset.case
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', x.getAttribute('aria-label'))
    requestAnimationFrame(() => x.classList.add('et-case--partie'))
  })
  contenu.addEventListener('dragover', (e) => {
    if (!partie) return
    e.preventDefault()
    const l = ou(e)
    effacer()
    if (l && l.x.dataset.case !== partie) l.x.classList.add(l.apres ? 'et-case--apres' : 'et-case--avant')
  })
  contenu.addEventListener('drop', (e) => {
    if (!partie) return
    e.preventDefault()
    e.stopPropagation()
    const l = ou(e), id = partie, tout = places()
    effacer()
    partie = null
    if (!l || l.x.dataset.case === id) return rendre()
    const i = tout.findIndex((x) => x.id === l.x.dataset.case)
    garder(enChoix(deplacer(tout, id, l.apres ? tout[i + 1]?.id ?? null : tout[i].id)), id)
  })
  contenu.addEventListener('dragend', () => { partie = null; effacer(); for (const x of $$('.et-case--partie', contenu)) x.classList.remove('et-case--partie') })

  // ---------- la recherche ----------
  function resultats(demande) {
    const { docs, suivi, pages, fichiers } = donnees
    const trouves = docs.filter((d) => cherche(d.recherche, demande))
    const fiches = suivi.candidatures.filter((c) => cherche(texteRecherche(c), demande))
    const p = pages.filter((x) => cherche(sansAccents(x.titre), demande))
    const f = fichiers.filter((x) => cherche(sansAccents(`${x.nom} ${x.groupe}`), demande))
    const n = trouves.length + fiches.length + p.length + f.length
    const bloc = (titre, liste, rendu, max = 12) => liste.length > 0 && html`<section style="margin-bottom:var(--px-8)"><h2 class="et-rubrique">${titre} <small>${liste.length}</small></h2><ul class="et-liste">${liste.slice(0, max).map(rendu)}</ul>${liste.length > max && html`<p class="et-vide">${liste.length - max} de plus : précisez la recherche.</p>`}</section>`
    if (!n) return html`<p class="et-vide">Rien ne correspond à « ${demande.trim()} ». La recherche regarde le texte des courriers et des CV, les fiches, les pages et les noms de fichiers.</p>`
    return html`
      ${bloc('Pages', p, (x) => html`<li class="et-ligne"><button class="et-ligne__texte" type="button" data-faire="page" data-id="${x.id}"><b>${x.titre}</b><span>Page</span></button></li>`)}
      ${bloc('Documents', trouves, (d) => ligne(d), 20)}
      ${bloc('Candidatures', fiches, (c) => html`<li class="et-ligne"><button class="et-ligne__texte" type="button" data-faire="aller" data-ou="candidatures/${c.id}"><b>${c.org}</b><span>${[STATUTS[c.statut], c.destinataire.nom, c.entite].filter(Boolean).join(' · ')}</span></button></li>`)}
      ${bloc('Fichiers', f, (x) => html`<li class="et-ligne" data-relatif="${x.relatif}"><button class="et-ligne__texte" type="button" data-faire="${ouvreDe(x)}"><b>${x.nom}</b><span>${x.groupe}</span></button><span class="et-ligne__date">${quand(x.date, { heure: false })}</span></li>`)}`
  }

  rendre()
  if (parametre === 'recherche') q.focus()
  appeler('app.maj').then((m) => { if (m.nouvelle) { maj = m; if (!q.value.trim()) rendre() } }).catch(() => {})

  return {
    actualiser: async () => { donnees = await lireTout(); if (!edition && !contenu.querySelector('details[open]')) rendre() },
    deposer: null,
  }
}
