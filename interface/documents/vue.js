// Documents : tous les courriers, tous les CV, tous les PDF assemblés, et les fichiers produits par les pages ou importés.

import { appeler, quand, taille } from '../commun/api.js'
import { confirmer, message, tenter } from '../commun/dialogue.js'
import { $, boutons, html, poser } from '../commun/html.js'
import { cherche, sansAccents } from '../outils/candidatures/modele.js'
import { brancher, ligne, nouveau, nouveauCV } from './actions.js'

export async function monter(vue, parametre) {
  let docs = [], fichiers = []
  let filtre = ['courriers', 'cv', 'pdf', 'fichiers'].includes(parametre) ? parametre : 'tout'
  let tri = 'date'
  const lire = async () => { [docs, fichiers] = await Promise.all([appeler('documents.lister'), appeler('fichiers.lister')]) }
  await lire()

  poser(vue, html`
    <div class="et-tete"><div><p class="as-surtitre as-surtitre--ecran">Tout ce que vous avez fait</p><h1 class="as-titre as-titre--ecran">Documents</h1></div>
      <div class="et-actions"><button class="as-bouton" type="button" data-faire="courrier">Nouveau courrier</button><button class="as-bouton as-bouton--ouvert" type="button" data-faire="cv">Nouveau CV</button><button class="as-bouton as-bouton--ouvert" type="button" data-faire="pdf-neuf">Nouveau PDF</button></div></div>
    <div class="et-actions" style="margin-bottom:var(--px-5)">
      <div class="et-choix" id="choix" role="group" aria-label="Montrer"></div>
      <label class="as-masque" for="dq">Filtrer</label><input id="dq" class="as-champ__saisie" type="search" placeholder="Filtrer par mot" style="width:240px;margin-left:auto">
      <label class="as-masque" for="tri">Trier</label><select id="tri" class="as-champ__saisie" style="width:auto"><option value="date">Les plus récents</option><option value="nom">Par nom</option></select>
    </div>
    <div id="liste"></div>`)
  const q = $('#dq', vue), liste = $('#liste', vue)

  function rendre() {
    const compte = { tout: docs.length, courriers: docs.filter((d) => d.outil === 'courriers').length, cv: docs.filter((d) => d.outil === 'cv').length, pdf: docs.filter((d) => d.outil === 'pdf').length, fichiers: fichiers.length }
    poser($('#choix', vue), html`${[['tout', 'Tout'], ['courriers', 'Courriers'], ['cv', 'CV'], ['pdf', 'PDF'], ['fichiers', 'Fichiers']].map(([id, nom]) => html`<button type="button" data-faire="filtre" data-id="${id}" aria-pressed="${String(filtre === id)}">${nom}<small>${compte[id]}</small></button>`)}`)
    const parNom = (a, b) => (a.titre ?? a.nom).localeCompare(b.titre ?? b.nom, 'fr')
    if (filtre === 'fichiers') {
      const l = fichiers.filter((f) => cherche(sansAccents(`${f.nom} ${f.groupe}`), q.value))
      if (tri === 'nom') l.sort(parNom)
      return poser(liste, l.length ? html`<ul class="et-liste">${l.map(ligneFichier)}</ul>` : html`<p class="et-vide">${fichiers.length ? 'Aucun fichier ne correspond.' : 'Les fichiers produits par vos pages et les PDF importés apparaîtront ici.'}</p>`)
    }
    const l = docs.filter((d) => (filtre === 'tout' || d.outil === filtre) && cherche(d.recherche, q.value))
    if (tri === 'nom') l.sort(parNom)
    poser(liste, l.length ? html`<ul class="et-liste">${l.map((d) => ligne(d))}</ul>` : html`<p class="et-vide">${docs.length ? 'Aucun document ne correspond.' : 'Rien pour l’instant. Commencez un courrier, un CV ou un PDF, ou importez ceux que vous avez.'}</p>`)
  }

  const ligneFichier = (f) => html`
    <li class="et-ligne" data-relatif="${f.relatif}"><button class="et-ligne__texte" type="button" data-faire="ouvrir-fichier"><b>${f.nom}</b><span>${f.groupe} · ${taille(f.taille)}</span></button>
      <div class="et-ligne__actions"><span class="et-ligne__date">${quand(f.date, { heure: false })}</span>
        <button class="et-lien et-lien--doux" type="button" data-faire="montrer-fichier">Montrer dans le dossier</button>
        <button class="et-lien et-lien--doux" type="button" data-faire="supprimer-fichier">Supprimer</button></div></li>`
  const relatif = (b) => b.closest('[data-relatif]').dataset.relatif

  q.addEventListener('input', rendre)
  $('#tri', vue).addEventListener('change', (e) => { tri = e.target.value; rendre() })
  brancher(liste, (id) => docs.find((d) => d.id === id))
  boutons(vue, {
    courrier: () => nouveau('courriers'),
    cv: tenter(nouveauCV),
    'pdf-neuf': () => nouveau('pdf'),
    filtre: (b) => { filtre = b.dataset.id; history.replaceState(null, '', `#documents${filtre === 'tout' ? '' : `/${filtre}`}`); rendre() },
    'ouvrir-fichier': tenter((b) => appeler('fichiers.ouvrir', relatif(b))),
    'montrer-fichier': tenter((b) => appeler('fichiers.montrer', relatif(b))),
    'supprimer-fichier': tenter(async (b) => {
      if (!await confirmer({ titre: 'Supprimer ce fichier', texte: `« ${relatif(b).split('/').at(-1)} » va à la corbeille.`, oui: 'Supprimer', danger: true })) return
      await appeler('fichiers.supprimer', relatif(b))
      message('Le fichier est à la corbeille')
    }),
  })
  rendre()
  return { actualiser: async (quoi) => { if (quoi === 'documents' || quoi === 'fichiers') { await lire(); rendre() } } }
}
