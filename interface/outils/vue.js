// Les outils d'Établi : ce que chacun sait faire, de quoi commencer, et les derniers documents.

import { appeler } from '../commun/api.js'
import { tenter } from '../commun/dialogue.js'
import { $, boutons, html, pluriel, poser } from '../commun/html.js'
import { brancher, ligne, nouveau, nouveauCV } from '../documents/actions.js'
import { COFFRE, OUTILS } from '../accueil/elements.js'

export async function monter(vue) {
  let [docs, coffre] = await Promise.all([appeler('documents.lister'), appeler('coffre.etat')])
  poser(vue, html`
    <div class="et-tete"><div><p class="as-surtitre as-surtitre--ecran">Ce qu’Établi sait faire</p><h1 class="as-titre as-titre--ecran">Outils</h1></div></div>
    <div class="ou-outils" id="outils"></div>`)
  const zone = $('#outils', vue)
  const rendre = () => poser(zone, html`${OUTILS.map((o) => {
    const l = docs.filter((d) => d.outil === o.id)
    return html`<section class="ou-outil"><h2 class="et-rubrique">${o.titre} ${l.length > 0 && html`<small>${pluriel(l.length, o.un, o.plusieurs)}</small>`}${l.length > 3 && html`<a class="et-lien" href="#documents/${o.id}">Tout voir</a>`}</h2>
      <p class="ou-outil__dit">${o.dit}</p>
      <p class="ou-outil__neuf"><button class="as-bouton as-bouton--ouvert as-bouton--petit" type="button" data-faire="${o.faire}">${o.neuf}</button></p>
      ${l.length > 0 && html`<ul class="et-liste">${l.slice(0, 3).map((d) => ligne(d))}</ul>`}</section>`
  })}
    <section class="ou-outil"><h2 class="et-rubrique">${COFFRE.titre} ${coffre.existe && html`<small>${coffre.ouvert ? 'ouvert' : 'verrouillé'}</small>`}</h2>
      <p class="ou-outil__dit">${COFFRE.dit}</p>
      <p class="ou-outil__neuf et-actions"><button class="as-bouton as-bouton--ouvert as-bouton--petit" type="button" data-faire="coffre">${coffre.existe ? 'Ouvrir le coffre' : 'Créer le coffre'}</button>${coffre.ouvert && html`<button class="et-lien" type="button" data-faire="verrouiller-coffre">Verrouiller</button>`}</p></section>`)
  rendre()
  brancher(zone, (id) => docs.find((d) => d.id === id))
  boutons(zone, {
    'nouveau-courrier': () => nouveau('courriers'),
    'nouveau-cv': tenter(nouveauCV),
    'nouveau-pdf': () => nouveau('pdf'),
    coffre: tenter(() => appeler('coffre.ouvrir')),
    'verrouiller-coffre': tenter(() => appeler('coffre.verrouiller')),
    aller: (b) => { location.hash = b.dataset.ou },
  })
  return { actualiser: async (quoi) => { if (!['documents', 'coffre'].includes(quoi)) return; [docs, coffre] = await Promise.all([appeler('documents.lister'), appeler('coffre.etat')]); if (!zone.querySelector('details[open]')) rendre() } }
}
