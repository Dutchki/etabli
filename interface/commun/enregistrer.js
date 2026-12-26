// « Enregistrer sous » : sous quel nom, et où. Dans un dossier d'Établi, ailleurs sur l'ordinateur, ou dans le coffre.

import { appeler } from './api.js'
import { cheminPropre, connu, lisible } from './chemins.js'
import { nomsDe } from './dossiers.js'
import { $, html, poser } from './html.js'
import { lireRanges } from '../documents/actions.js'

const HABITUDE = 'enregistrer.ou'

/**
 * @param {{ nom: string, id: string | null, original?: string, quoi?: string }} o
 *   `id` : le document, pour savoir où il se range ; `original` : le nom du fichier d'où il vient, s'il peut le remplacer ; `quoi` : « Le courrier », « Le CV »
 * @returns {Promise<{ nom: string, ou: 'etabli' | 'ordinateur' | 'coffre' | 'original', dossier: string } | null>}
 */
export async function enregistrerSous({ nom, id, dossier = '', original = '', quoi = 'Le document' }) {
  const { tous, crees } = await lireRanges(), noms = nomsDe(tous, crees), actuel = (id && tous.find((x) => x.doc?.id === id)?.dossier) ?? dossier
  const coffre = await appeler('documents.coffre')
  let avant = 'etabli'
  try { avant = localStorage.getItem(HABITUDE) ?? avant } catch { /* rien n'en est gardé */ }
  if ((avant === 'coffre' && !coffre) || (avant === 'original' && !original)) avant = 'etabli'
  const choix = (valeur, titre, dit, plus = '') => html`<label class="as-case en-choix"><input type="radio" name="ou" value="${valeur}" ${avant === valeur ? 'checked' : ''}><span><b>${titre}</b><small>${dit}</small>${plus}</span></label>`
  return new Promise((repondre) => {
    let reponse = null
    const d = document.createElement('dialog')
    d.className = 'as-fenetre et-question en-fenetre'
    d.setAttribute('aria-labelledby', 'en-titre')
    poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">enregistrer</p><button class="as-fenetre__fermer" type="button" data-non>Fermer (Échap)</button></div>
      <form class="as-fenetre__corps" autocomplete="off"><h2 id="en-titre" class="as-titre as-titre--section-ecran">Enregistrer le PDF</h2>
        <label class="as-champ"><span class="as-champ__libelle">Nom du fichier</span><input class="as-champ__saisie" name="nom" value="${nom}" required maxlength="110"></label>
        <fieldset class="en-ou"><legend class="as-champ__libelle">Où</legend>
          ${choix('etabli', 'Dans Établi', 'À côté du document, dans vos dossiers.', html`<input class="as-champ__saisie" name="dossier" list="en-dossiers" value="${lisible(actuel)}" placeholder="Sans dossier" aria-label="Dossier"><datalist id="en-dossiers">${noms.map((n) => html`<option value="${lisible(n)}"></option>`)}</datalist>`)}
          ${choix('ordinateur', 'Ailleurs sur l’ordinateur', 'Vous choisissez l’endroit juste après. Établi garde aussi sa copie.')}
          ${coffre && choix('coffre', 'Dans le coffre', `Chiffré, et pas dans Documents. ${quoi}, lui, y reste tant que vous ne le supprimez pas.`)}
          ${original && choix('original', `À la place de « ${original} »`, 'Celui d’avant va à la corbeille.')}</fieldset>
        <div class="et-question__choix"><button class="as-bouton" type="submit">Enregistrer</button><button class="as-bouton as-bouton--ouvert" type="button" data-non>Annuler</button></div></form>`)
    document.body.append(d)
    const f = $('form', d)
    f.dossier.addEventListener('focus', () => { f.querySelector('[value=etabli]').checked = true })
    f.addEventListener('submit', (e) => {
      e.preventDefault()
      const ou = new FormData(f).get('ou')
      try { localStorage.setItem(HABITUDE, ou) } catch { /* de même */ }
      reponse = { nom: f.nom.value.trim() || nom, ou, dossier: ou === 'etabli' ? connu(cheminPropre(f.dossier.value), noms) : actuel, deplace: ou === 'etabli' && connu(cheminPropre(f.dossier.value), noms) !== actuel }
      d.close()
    })
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-non]')) d.close() })
    d.addEventListener('close', () => { d.remove(); repondre(reponse) })
    d.showModal()
    f.nom.select()
  })
}
