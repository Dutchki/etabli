// Les pages : le suivi des candidatures, livré avec Établi, et une tuile par page HTML ajoutée.
// Une page du même titre remplace la précédente, qui reste gardée.

import { appeler, quand, taille } from '../commun/api.js'
import { confirmer, message, prevenir, saisir, tenter } from '../commun/dialogue.js'
import { $, boutons, html, pluriel, poser } from '../commun/html.js'
import { elements, lireTout } from '../accueil/elements.js'

/** Ajoute des pages : choisies dans une fenêtre, ou déjà connues par leur chemin. */
export async function ajouter(chemins) {
  const pris = await appeler('pages.examiner', chemins)
  for (const f of pris) {
    if (f.type !== 'page') {
      const oui = await confirmer({ titre: 'Un ancien outil', texte: `« ${f.nom} » vient d’un outil qu’Établi remplace. Importez-le : ses données seront reprises.`, oui: 'Importer' })
      if (oui) { window.etabliDepose = [f.chemin]; location.hash = 'importer' }
      return
    }
    let remplace = null
    if (f.jumelle?.identique) { message(`« ${f.titre} » est déjà dans Établi, dans cette version`); continue }
    if (f.jumelle) {
      const oui = await confirmer({ titre: `Remplacer « ${f.jumelle.titre} »`, texte: ['Une page porte déjà ce titre. La nouvelle version prend sa place et retrouve ses données.', 'La version actuelle reste gardée : vous pourrez y revenir.'], oui: 'Remplacer', non: 'Ajouter à part' })
      if (oui) remplace = f.jumelle.id
    }
    const p = await appeler('pages.ajouter', f.chemin, remplace)
    // Un accueil rangé à la main ne change pas tout seul : on propose.
    const choix = remplace ? null : await appeler('accueil.lire')
    message(remplace ? `« ${p.titre} » est à jour` : `« ${p.titre} » est dans Établi`, ['Ouvrir', () => appeler('pages.ouvrir', p.id)],
      ...(choix ? [['Mettre sur l’accueil', tenter(async () => { await appeler('accueil.ecrire', [...choix, { id: `page:${p.id}`, large: 1 }]); message('Sa tuile est sur l’accueil') })]] : []))
  }
  return pris.length
}

export async function monter(vue) {
  let pages = [], suivi = null
  const lire = async () => { [pages, suivi] = await Promise.all([appeler('pages.lister'), lireTout().then((d) => elements(d).find((x) => x.id === 'candidatures'))]) }
  await lire()
  poser(vue, html`
    <div class="et-tete"><div><p class="as-surtitre as-surtitre--ecran">Le suivi, et vos pages HTML</p><h1 class="as-titre as-titre--ecran">Pages</h1>
      <p>Une page HTML garde ses données entre deux ouvertures. Ce qu’elle télécharge ou imprime est rangé dans <code>Fichiers</code>, à son nom.</p></div>
      <div class="et-actions"><button class="as-bouton" type="button" data-faire="ajouter">Ajouter une page</button></div></div>
    <div id="pages"></div>`)
  const zone = $('#pages', vue)
  const rendre = () => poser(zone, html`<div class="et-tuiles">${suivi.rendre()}${pages.map((p) => html`
      <article class="et-tuile" data-id="${p.id}"><p class="et-genre">Version du ${new Date(p.modifiee).toLocaleDateString('fr-FR')}</p>
        <h3><button type="button" data-faire="ouvrir">${p.titre}</button></h3>
        <p>${[p.fichiers && pluriel(p.fichiers, 'fichier produit', 'fichiers produits'), p.versions.length && pluriel(p.versions.length, 'version gardée', 'versions gardées')].filter(Boolean).join(' · ') || `Ajoutée ${quand(p.ajoutee, { heure: false })}`}</p>
        <div class="et-tuile__pied"><button class="et-lien" type="button" data-faire="ouvrir">Ouvrir</button><button class="et-lien et-lien--doux" type="button" data-faire="details">Fichiers et versions</button>
          <details class="et-menu"><summary class="et-lien et-lien--doux">Plus</summary><div class="et-menu__volet"><button type="button" data-faire="version">Nouvelle version…<small>Un fichier qui prend la place de celui-ci</small></button><button type="button" data-faire="renommer">Renommer</button><hr><button type="button" data-faire="supprimer">Supprimer<small>La page va à la corbeille ; ses fichiers restent</small></button></div></details></div></article>`)}</div>
    ${!pages.length && html`<div class="et-note"><p><b>Aucune page HTML pour l’instant.</b></p><p>Déposez ici un fichier <code>.html</code> : un outil fait par Claude, un quiz, une fiche de révision. Il aura sa tuile, et vous ne chercherez plus la bonne version.</p></div>`}`)
  rendre()

  const de = (b) => pages.find((p) => p.id === b.closest('[data-id]').dataset.id)
  boutons(vue, {
    ajouter: tenter(() => ajouter()),
    'nouvelle-candidature': () => { location.hash = 'candidatures/nouvelle' },
    aller: (b) => { location.hash = b.dataset.ou },
    ouvrir: tenter((b) => appeler('pages.ouvrir', de(b).id)),
    details: tenter((b) => details(de(b))),
    version: tenter(async (b) => {
      const p = de(b), [f] = await appeler('pages.examiner')
      if (!f) return
      if (f.type !== 'page') return prevenir({ titre: 'Ce fichier n’est pas une page', texte: 'Il vient d’un ancien outil : passez par « Importer ».' })
      if (f.jumelle?.id !== p.id && !await confirmer({ titre: `Remplacer « ${p.titre} »`, texte: `Ce fichier s’appelle « ${f.titre} ». Il prendra quand même la place de « ${p.titre} » ?`, oui: 'Remplacer' })) return
      const r = await appeler('pages.ajouter', f.chemin, p.id)
      message(r.identique ? 'C’est déjà cette version' : `« ${p.titre} » est à jour. La version d’avant reste gardée.`)
    }),
    renommer: tenter(async (b) => {
      const p = de(b), titre = await saisir({ titre: 'Renommer la page', libelle: 'Titre', valeur: p.titre, oui: 'Renommer' })
      if (titre) await appeler('pages.renommer', p.id, titre)
    }),
    supprimer: tenter(async (b) => {
      const p = de(b)
      if (!await confirmer({ titre: `Supprimer « ${p.titre} »`, texte: 'La page, ses données et ses versions vont à la corbeille. Les fichiers qu’elle a produits restent dans Fichiers.', oui: 'Supprimer', danger: true })) return
      await appeler('pages.supprimer', p.id)
      message(`« ${p.titre} » est à la corbeille`)
    }),
  })

  return {
    actualiser: async (quoi) => { if (['pages', 'fichiers', 'candidatures'].includes(quoi)) { await lire(); if (!zone.querySelector('details[open]')) rendre() } },
    deposer: async (chemins) => {
      const html_ = chemins.filter((c) => /\.html?$/i.test(c))
      if (html_.length) await ajouter(html_)
      else message('Une page est un fichier .html')
    },
  }
}

async function details({ id }) {
  const p = await appeler('pages.lire', id)
  const f = document.createElement('dialog')
  f.className = 'as-fenetre et-fenetre-large'
  const fichier = (x) => `${p.groupe}/${x.nom}`
  poser(f, html`
    <div class="as-fenetre__barre"><p class="as-fenetre__chemin">Pages/${id}</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <div class="as-fenetre__corps"><h2 class="as-titre as-titre--section-ecran">${p.titre}</h2>
      <h3 class="et-genre" style="font-family:var(--font-texte);margin-top:var(--px-4)">Fichiers produits</h3>
      ${p.fichiers.length ? html`<ul class="et-liste">${p.fichiers.map((x) => html`<li class="et-ligne"><button class="et-ligne__texte" type="button" data-faire="fichier" data-relatif="${fichier(x)}"><b>${x.nom}</b><span>${quand(x.date)} · ${taille(x.taille)}</span></button><button class="et-lien et-lien--doux" type="button" data-faire="montrer" data-relatif="${fichier(x)}">Montrer dans le dossier</button></li>`)}</ul>` : html`<p class="ca-doux">Aucun pour l’instant.</p>`}
      <h3 class="et-genre" style="font-family:var(--font-texte);margin-top:var(--px-5)">Versions</h3>
      <ul class="et-liste"><li class="et-ligne"><div><b>En service</b><br><small>${p.nom || 'page.html'} · ${quand(p.modifiee)}</small></div></li>
        ${[...p.versions].reverse().map((v) => html`<li class="et-ligne"><div><b>${quand(v.date)}</b><br><small>${v.nom || v.fichier}</small></div><button class="et-lien" type="button" data-faire="reprendre" data-fichier="${v.fichier}">Remettre en service</button></li>`)}</ul></div>`)
  document.body.append(f)
  f.addEventListener('close', () => f.remove())
  f.addEventListener('click', (e) => { if (e.target === f) f.close() })
  boutons(f, {
    fermer: () => f.close(),
    fichier: tenter((b) => appeler('fichiers.ouvrir', b.dataset.relatif)),
    montrer: tenter((b) => appeler('fichiers.montrer', b.dataset.relatif)),
    reprendre: tenter(async (b) => { await appeler('pages.reprendre', id, b.dataset.fichier); f.close(); message('Version remise en service. L’autre reste gardée.') }),
  })
  f.showModal()
}
