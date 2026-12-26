// Les petites fenêtres (confirmer, saisir) et le message en bas de l'écran.

import { $, html, poser } from './html.js'

function fenetre({ chemin = 'etabli', titre, corps, oui = 'Continuer', non = 'Annuler', danger = false, jusque = null, prudent = false }) {
  return new Promise((repondre) => {
    const d = document.createElement('dialog')
    d.className = 'as-fenetre et-question'
    d.setAttribute('aria-labelledby', 'et-question-titre')
    poser(d, html`
      <div class="as-fenetre__barre"><p class="as-fenetre__chemin">${chemin}</p><button class="as-fenetre__fermer" type="button" data-non>Fermer (Échap)</button></div>
      <form class="as-fenetre__corps" method="dialog">
        <h2 id="et-question-titre" class="as-titre as-titre--section-ecran">${titre}</h2>
        ${corps}
        <div class="et-question__choix">
          <button class="as-bouton ${danger ? 'as-bouton--encre' : ''}" type="submit">${oui}</button>
          ${non && html`<button class="as-bouton as-bouton--ouvert" type="button" data-non>${non}</button>`}
        </div>
      </form>`)
    document.body.append(d)
    let reponse = null
    d.addEventListener('click', (e) => {
      if (e.target === d || e.target.closest('[data-non]')) d.close()
      const b = e.target.closest('[data-valeur]')
      if (b) { reponse = { choisi: true, texte: b.dataset.valeur }; d.close() }
    })
    $('form', d).addEventListener('submit', () => { const c = $('[name=valeur]', d); reponse = c ? c.value : true })
    d.addEventListener('close', () => { d.remove(); repondre(reponse) })
    jusque?.then(() => d.close())
    const c = $('[name=valeur]', d)
    montrer(d, c ?? $('[type=submit]', d), prudent)
    if (!prudent) c?.select()
  })
}

/** @returns {Promise<boolean>} */
export const confirmer = async ({ titre, texte = '', ...reste }) => (await fenetre({ titre, corps: html`${[texte].flat().filter(Boolean).map((t) => html`<p>${t}</p>`)}`, ...reste })) === true

/**
 * Un texte. Avec `choix`, des réponses toutes faites, prises d'un clic : [{ nom, valeur, ici }]. Il rend alors { texte, choisi }.
 * @returns {Promise<string | { texte: string, choisi: boolean } | null>}
 */
export async function saisir({ titre, libelle, valeur = '', aide = '', secret = false, choix = null, facultatif = false, ...reste }) {
  const r = await fenetre({ titre, corps: html`${choix?.length > 0 && html`<div class="et-choix" role="group" aria-label="${titre}">${choix.map((c) => html`<button type="button" data-valeur="${c.valeur}" ${c.ici ? 'disabled aria-pressed="true"' : ''}>${c.nom}</button>`)}</div>`}
    <label class="as-champ"><span class="as-champ__libelle">${libelle}</span><input class="as-champ__saisie" name="valeur" type="${secret ? 'password' : 'text'}" value="${valeur}" ${facultatif ? '' : 'required'} autocomplete="off">${aide && html`<span class="as-champ__aide">${aide}</span>`}</label>`, ...reste })
  if (choix) return r && (typeof r === 'string' ? { texte: r.trim(), choisi: false } : r)
  return typeof r === 'string' && r.trim() ? r.trim() : null
}

export const prevenir = ({ titre, texte, chemin }) => fenetre({ chemin, titre, corps: html`${[texte].flat().map((t) => html`<p>${t}</p>`)}`, oui: 'Fermer', non: null })

/**
 * Un travail qui dure : passé `apres` millisecondes, une fenêtre propose d'y renoncer. Elle se ferme d'elle-même s'il finit.
 * @template T
 * @param {(abandon: Promise<void>) => Promise<T>} travail  `abandon` lui dit qu'on y renonce
 * @returns {Promise<T>}
 */
export function renoncable(travail, { titre, texte, apres = 10000 }) {
  let renoncer, fait = false
  const p = travail(new Promise((ok) => { renoncer = ok })), finir = () => { fait = true }, fini = p.then(finir, finir)
  const veiller = async (ms) => {
    await Promise.race([fini, new Promise((ok) => { setTimeout(ok, ms) })])
    if (fait) return
    if ($('dialog[open]')) return veiller(3000) // on lui demande déjà autre chose : un mot de passe
    const encore = await fenetre({ titre, corps: html`<p>${texte}</p>`, oui: 'Attendre encore', non: 'Y renoncer', jusque: fini })
    if (!fait) encore ? veiller(30000) : renoncer()
  }
  veiller(apres)
  return p
}

const ELAN = 500
/**
 * Ouvre une fenêtre, la main sur `champ`. `prudent` : elle s'ouvre à la demande d'une page qui lit des fichiers peut-être piégés, et
 * qui choisit donc son moment, celui où l'on tape ou celui où l'on va cliquer. Rien de ce qui arrive trop tôt ne compte alors, ni ce
 * qu'on tape encore sur sa lancée ; et aucun champ n'a la main : Entrée ne valide rien qu'on n'ait voulu.
 */
export function montrer(d, champ, prudent = false) {
  d.showModal()
  if (!prudent) return champ?.focus()
  let jusque = performance.now() + ELAN, retenu = false
  const taire = (e) => {
    if (!e.isTrusted || e.key === 'Escape') return // ce qu'Établi fait lui-même ; et fermer reste toujours possible
    const tot = performance.now() < jusque
    if (tot && (e.type === 'keydown' || e.type === 'pointerdown')) jusque = performance.now() + ELAN
    if (e.type === 'pointerdown') retenu = tot
    if (tot || (retenu && e.type === 'click')) { e.preventDefault(); e.stopImmediatePropagation() }
  }
  for (const quoi of ['keydown', 'keypress', 'keyup', 'beforeinput', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) d.addEventListener(quoi, taire, { capture: true })
  d.tabIndex = -1
  d.focus()
}

/** Devant une fenêtre ouverte, le message est dedans : derrière, il ne se verrait pas, et ses boutons ne marcheraient pas. */
function loger(m) {
  const hote = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body
  if (m.parentNode === hote) return
  hote.append(m)
  if (hote !== document.body) hote.addEventListener('close', () => { if (hote.contains(m)) document.body.append(m) }, { once: true })
}
/** Une fenêtre vient de s'ouvrir toute seule : le message qui se lit encore passe devant elle. */
export const passerDevant = () => { const m = $('.et-message--ouvert'); if (m) loger(m) }

let minuteur
/** Un message, avec au plus deux actions : message('Enregistré', ['Annuler', () => …]) */
export function message(texte, ...actions) {
  let m = $('.et-message')
  if (!m) {
    m = document.createElement('div')
    m.className = 'et-message'
    m.setAttribute('role', 'status')
  }
  loger(m)
  poser(m, html`<span>${texte}</span>${actions.map(([nom], i) => html`<button type="button" data-i="${i}">${nom}</button>`)}`)
  m.onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) { cacher(); actions[b.dataset.i][1]() } }
  requestAnimationFrame(() => m.classList.add('et-message--ouvert'))
  clearTimeout(minuteur)
  minuteur = setTimeout(cacher, actions.length ? 9000 : 4500)
}
function cacher() { clearTimeout(minuteur); $('.et-message')?.classList.remove('et-message--ouvert') }
/** Dit qu'on travaille, si cela dure ; mais pas à la place d'un message qui se lit encore. Rend de quoi l'effacer. */
export function patienter(texte = 'Un instant…') {
  const bientot = setTimeout(() => { if (!$('.et-message--ouvert')) message(texte) }, 500)
  return () => { clearTimeout(bientot); if ($('.et-message--ouvert')?.textContent === texte) cacher() }
}

/** Dire ce qui n'a pas marché, sans jargon. */
export const erreur = (e) => { console.error(e); message(e?.message || 'Une erreur est survenue.') }
/** Lancer une action et montrer son erreur s'il y en a une. */
export const tenter = (action) => async (...a) => { try { return await action(...a) } catch (e) { erreur(e) } }
