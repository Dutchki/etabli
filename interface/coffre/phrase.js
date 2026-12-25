// La phrase du coffre se tire au hasard, elle ne s'invente pas : ici, la montrer, en tirer une autre, la faire retaper.

import { listeMots } from '../commun/feuille-secours.js'
import { $, $$, html, poser } from '../commun/html.js'
import { gardien } from './liens.js'

/** Un champ de phrase, qu'on peut montrer. */
export const champ = (nom, libelle, aide = '') => html`<label class="as-champ"><span class="as-champ__libelle">${libelle}</span><input class="as-champ__saisie" name="${nom}" type="password" required autocomplete="off" autocapitalize="off" spellcheck="false">${aide && html`<span class="as-champ__aide">${aide}</span>`}</label>`
export const MONTRER = html`<label class="as-case" style="font-size:14.5px"><input type="checkbox" data-montrer>Montrer ce que j’écris</label>`
export const QUATRE = 'Les quatre premières lettres de chaque mot suffisent.'

/** Huit mots tirés, de quoi en tirer d'autres, et un champ pour les retaper. À mettre dans un formulaire. */
export const tirage = async () => html`<div class="co-tirage">${listeMots(await gardien('proposer'))}<p class="et-actions"><button class="et-lien" type="button" data-tirer>D’autres mots</button></p></div>
  ${champ('phrase', 'Retapez-la, pour vérifier que vous l’avez', QUATRE)}${MONTRER}`
/** La phrase tirée, si celle qu'on a retapée est bien la même. */
export async function retapee(f) {
  const tiree = $$('.co-tirage li', f).map((x) => x.textContent).join('-')
  if (!await gardien('memePhrase', $('[name=phrase]', f).value, tiree)) throw new Error('Ce n’est pas la même phrase.')
  return tiree
}

document.addEventListener('change', (e) => { if (e.target.matches('[data-montrer]')) for (const c of $$('input[type=password], input[data-secret]', e.target.closest('form'))) { c.dataset.secret = ''; c.type = e.target.checked ? 'text' : 'password' } })
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-tirer]')
  if (!b) return
  $('.co-mots', b.closest('.co-tirage')).outerHTML = String(listeMots(await gardien('proposer')))
  const c = $('[name=phrase]', b.closest('form'))
  c.value = ''
  c.focus()
})

export const GARDER = Symbol('garder la phrase d’aujourd’hui')
/** Une nouvelle phrase, dans une petite fenêtre. Rend ses huit mots ; null si on renonce ; GARDER si `garder` est proposé et choisi. */
export async function nouvellePhrase({ titre, dit, oui, garder = null }) {
  const mots = await tirage(), d = document.createElement('dialog')
  d.className = 'as-fenetre et-question'
  d.setAttribute('aria-labelledby', 'co-nouvelle')
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre</p><button class="as-fenetre__fermer" type="button" data-non>Fermer (Échap)</button></div>
    <form class="as-fenetre__corps" autocomplete="off"><h2 id="co-nouvelle" class="as-titre as-titre--section-ecran">${titre}</h2>${[dit].flat().map((t) => html`<p>${t}</p>`)}${mots}
      <div class="et-question__choix"><button class="as-bouton" type="submit">${oui}</button>${garder && html`<button class="as-bouton as-bouton--ouvert" type="button" data-garder>${garder}</button>`}</div><p class="co-etat" role="status"></p></form>`)
  document.body.append(d)
  return new Promise((repondre) => {
    let reponse = null
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-non]')) d.close(); if (e.target.closest('[data-garder]')) { reponse = GARDER; d.close() } })
    $('form', d).addEventListener('submit', async (e) => {
      e.preventDefault()
      try { reponse = await retapee(e.target); d.close() } catch (x) { Object.assign($('.co-etat', d), { className: 'co-etat co-etat--faux', textContent: x.message }) }
    })
    d.addEventListener('close', () => { d.remove(); repondre(reponse) })
    d.showModal()
    $('[name=phrase]', d).focus()
  })
}
