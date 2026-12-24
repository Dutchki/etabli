// L'accueil : une recherche, une tuile par outil, ce qu'il y a à faire, les derniers documents.

import { appeler, quand } from '../commun/api.js'
import { tenter } from '../commun/dialogue.js'
import { $, boutons, html, pluriel, poser } from '../commun/html.js'
import { brancher, ligne, nouveau, nouveauCV } from '../documents/actions.js'
import { aFaire, aujourdhui, cherche, dateCourte, enDiscussion, enRetard, relatif, sansAccents, STATUTS, texteRecherche } from '../outils/candidatures/modele.js'

export async function monter(vue, parametre) {
  let docs = [], suivi = { candidatures: [] }, pages = [], fichiers = [], maj = null
  const lire = async () => { [docs, suivi, pages, fichiers] = await Promise.all(['documents.lister', 'candidatures.lire', 'pages.lister', 'fichiers.lister'].map((a) => appeler(a))) }
  await lire()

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
    if (e.key === 'Enter') $('[data-faire]', contenu)?.click()
  })
  brancher(contenu, (id) => docs.find((d) => d.id === id))
  boutons(contenu, {
    'nouveau-courrier': () => nouveau('courriers'),
    'nouveau-cv': tenter(nouveauCV),
    'nouveau-pdf': () => nouveau('pdf'),
    'nouvelle-candidature': () => { location.hash = 'candidatures/nouvelle' },
    aller: (b) => { location.hash = b.dataset.ou },
    page: tenter((b) => appeler('pages.ouvrir', b.dataset.id)),
    'ajouter-page': tenter(async () => (await import('../page/vue.js')).ajouter()),
    fichier: tenter((b) => appeler('fichiers.ouvrir', b.dataset.relatif)),
    copier: tenter(async (b) => { await appeler('app.copier', b.dataset.texte); (await import('../commun/dialogue.js')).message('Commande copiée : collez-la dans un terminal') }),
  })
  rendre()
  if (parametre === 'recherche') q.focus()
  appeler('app.maj').then((m) => { if (m.nouvelle) { maj = m; if (!q.value.trim()) rendre() } }).catch(() => {})

  // ---------- sans recherche ----------
  function bureau() {
    const rien = !docs.length && !suivi.candidatures.length && !pages.length
    const parOutil = (o) => docs.filter((d) => d.outil === o)
    const etat = (l, nom, noms) => (l.length ? `${pluriel(l.length, nom, noms)} · le dernier ${quand(l[0].modifie, { heure: false })}` : 'Aucun pour l’instant')
    const c = suivi.candidatures, retard = c.filter((x) => enRetard(x)).length, discussion = c.filter(enDiscussion).length
    return html`
      ${maj && html`<div class="et-note" style="margin-bottom:var(--px-6)"><p><b>Une nouvelle version d’Établi est disponible.</b> Dans un terminal : <code>${maj.commande}</code> <button class="et-lien" type="button" data-faire="copier" data-texte="${maj.commande}">Copier</button></p></div>`}
      ${rien && html`<div class="et-note et-note--appui" style="margin-bottom:var(--px-8)">
        <h2 class="et-rubrique" style="margin:0">Commencez par reprendre ce que vous avez</h2>
        <p>Établi cherche vos anciens outils HTML, leurs exports et vos PDF dans Téléchargements, Documents et Bureau. Il vous montre ce qu’il a trouvé, et ne touche pas aux fichiers d’origine.</p>
        <p><a class="as-bouton" href="#importer">Importer</a></p></div>`}
      <section class="et-tuiles" aria-label="Vos outils">
        ${tuile('Outil', 'Courriers', etat(parOutil('courriers'), 'courrier'), html`<button class="et-lien" type="button" data-faire="nouveau-courrier">Nouveau courrier</button><a class="et-lien et-lien--doux" href="#documents/courriers">Tout voir</a>`, html`data-faire="aller" data-ou="documents/courriers"`)}
        ${tuile('Outil', 'CV', etat(parOutil('cv'), 'CV', 'CV'), html`<button class="et-lien" type="button" data-faire="nouveau-cv">Nouveau CV</button><a class="et-lien et-lien--doux" href="#documents/cv">Tout voir</a>`, html`data-faire="aller" data-ou="documents/cv"`)}
        ${tuile('Outil', 'PDF', parOutil('pdf').length ? etat(parOutil('pdf'), 'PDF', 'PDF') : 'Réunir, remplir, signer, alléger', html`<button class="et-lien" type="button" data-faire="nouveau-pdf">Nouveau PDF</button><a class="et-lien et-lien--doux" href="#documents/pdf">Tout voir</a>`, parOutil('pdf').length ? html`data-faire="aller" data-ou="documents/pdf"` : html`data-faire="nouveau-pdf"`)}
        ${tuile('Outil', 'Candidatures', c.length ? [pluriel(c.length, 'fiche'), discussion && `${discussion} en discussion`, retard && `${pluriel(retard, 'relance')} en retard`].filter(Boolean).join(' · ') : 'Aucune pour l’instant', html`<button class="et-lien" type="button" data-faire="nouvelle-candidature">Nouvelle fiche</button><a class="et-lien et-lien--doux" href="#candidatures">Tout voir</a>`, html`data-faire="aller" data-ou="candidatures"`)}
        ${pages.map((p) => tuile('Page', p.titre, p.fichiers ? pluriel(p.fichiers, 'fichier produit', 'fichiers produits') : `Version du ${dateCourte(p.modifiee.slice(0, 10))}`, html`<button class="et-lien" type="button" data-faire="page" data-id="${p.id}">Ouvrir</button>`, html`data-faire="page" data-id="${p.id}"`))}
        <button class="et-tuile et-tuile--ajout" type="button" data-faire="ajouter-page"><span><b>Ajouter une page HTML</b> Elle aura sa tuile, et ses fichiers seront rangés.</span></button>
      </section>
      <div class="et-colonnes">
        <section><h2 class="et-rubrique">À faire ${c.length ? html`<a class="et-lien" href="#candidatures">Candidatures</a>` : ''}</h2>${actions(c)}</section>
        <section><h2 class="et-rubrique">Derniers documents ${docs.length > 8 ? html`<a class="et-lien" href="#documents">Tout voir</a>` : ''}</h2>
          ${docs.length ? html`<ul class="et-liste">${docs.slice(0, 8).map((d) => ligne(d))}</ul>` : html`<p class="et-vide">Vos courriers et vos CV apparaîtront ici.</p>`}</section>
      </div>`
  }

  function tuile(genre, titre, detail, pied, ouvre) {
    return html`<article class="et-tuile"><p class="et-genre">${genre}</p><h3><button type="button" ${ouvre}>${titre}</button></h3><p>${detail}</p><div class="et-tuile__pied">${pied}</div></article>`
  }

  function actions(liste) {
    const g = aFaire(liste)
    const prevues = [...g.jour, ...g.retard, ...g.venir].slice(0, 8)
    if (!prevues.length) return html`<p class="et-vide">${liste.length ? 'Rien de prévu. Ajoutez une prochaine action dans une fiche.' : 'Les prochaines actions de vos candidatures apparaîtront ici.'}</p>`
    return html`<ul class="et-liste">${prevues.map(({ c, k }) => html`
      <li class="et-ligne"><button class="et-ligne__texte" type="button" data-faire="aller" data-ou="candidatures/${c.id}"><b>${c.org}</b><span title="${c.prochaine.texte}">${c.prochaine.texte || 'Action à préciser'}</span></button>
        <span class="et-ligne__date ${k < 0 ? 'ca-retard' : ''}">${k < 0 ? `retard de ${-k} j` : relatif(c.prochaine.date, aujourdhui())}</span></li>`)}</ul>`
  }

  // ---------- la recherche ----------
  function resultats(demande) {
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
      ${bloc('Fichiers', f, (x) => html`<li class="et-ligne"><button class="et-ligne__texte" type="button" data-faire="fichier" data-relatif="${x.relatif}"><b>${x.nom}</b><span>${x.groupe}</span></button><span class="et-ligne__date">${quand(x.date, { heure: false })}</span></li>`)}`
  }

  return {
    actualiser: async () => { await lire(); if (!contenu.querySelector('details[open]')) rendre() },
    deposer: null,
  }
}
