// La vue par dossier, la même pour les Documents et pour le coffre : chaque dossier se replie, se renomme, et reçoit ce
// qu'on y glisse. Un dossier n'est qu'un nom porté par ses documents : il apparaît avec le premier, et part avec le dernier.

import { saisir } from './dialogue.js'
import { $$, html } from './html.js'

export const SANS = 'Sans dossier'
const simple = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/** Chaque dossier et ce qu'il contient, par ordre alphabétique ; ce qui n'en a pas, à la fin. Dedans, l'ordre de la liste est gardé. */
export function parDossier(liste, nomDe = (x) => x.dossier) {
  const par = new Map()
  for (const x of liste) { const n = nomDe(x) || ''; if (!par.has(n)) par.set(n, []); par.get(n).push(x) }
  return [...par].map(([nom, contenu]) => ({ nom, contenu })).sort((a, b) => !a.nom - !b.nom || a.nom.localeCompare(b.nom, 'fr', { numeric: true }))
}
export const nomsDe = (liste, nomDe = (x) => x.dossier) => parDossier(liste, nomDe).map((g) => g.nom).filter(Boolean)
/** « canada » est le dossier « Canada » : un nom tapé rejoint celui qui existe. */
export const connu = (nom, noms) => noms.find((n) => simple(n) === simple(nom)) ?? nom

/** `ligne` rend un <li> avec `data-glisse` et draggable ; `fermes` : les noms des dossiers repliés ; `actions` : ce qu'on peut faire d'un dossier. */
export const sections = (groupes, { ligne, fermes, actions = () => '' }) => html`${groupes.map(({ nom, contenu }) => html`
  <details class="et-dossier" data-dossier="${nom}" ${fermes.has(nom) ? '' : 'open'}><summary><b>${nom || SANS}</b><small>${contenu.length}</small><span class="et-dossier__actions">${nom && actions(nom)}</span></summary>
    <ul class="et-liste">${contenu.map(ligne)}</ul></details>`)}`

/** Retient ce qui est replié. `change` est appelé après. */
export function replier(racine, fermes, change = () => {}) {
  racine.addEventListener('toggle', (e) => {
    const d = e.target
    if (!d.matches?.('.et-dossier') || d.open === !fermes.has(d.dataset.dossier)) return
    if (d.open) fermes.delete(d.dataset.dossier)
    else fermes.add(d.dataset.dossier)
    change()
  }, true)
}

/** Glisser une ligne sur un dossier : `deposer` reçoit son `data-glisse` et le nom du dossier. */
export function glisser(racine, deposer) {
  let pris = null
  const effacer = () => { for (const x of $$('.et-dossier--ici', racine)) x.classList.remove('et-dossier--ici') }
  racine.addEventListener('dragstart', (e) => {
    pris = e.target.closest?.('[data-glisse]') ?? null
    if (!pris) return
    e.dataTransfer.setData('application/x-etabli', pris.dataset.glisse)
    e.dataTransfer.effectAllowed = 'move'
    pris.classList.add('et-ligne--prise')
  })
  racine.addEventListener('dragover', (e) => {
    if (!pris) return
    effacer()
    const d = e.target.closest?.('.et-dossier')
    if (!d || d.contains(pris)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    d.classList.add('et-dossier--ici')
  })
  racine.addEventListener('drop', (e) => {
    const d = pris && e.target.closest?.('.et-dossier')
    if (!d || d.contains(pris)) return
    e.preventDefault()
    e.stopPropagation()
    deposer(pris.dataset.glisse, d.dataset.dossier)
  })
  racine.addEventListener('dragend', () => { pris?.classList.remove('et-ligne--prise'); pris = null; effacer() })
}

/** Dans quel dossier ? Un clic sur l'un de ceux qui existent, ou le nom d'un nouveau. Rend '' pour aucun, null si on renonce. */
export async function choisirDossier({ titre, actuel = '', noms }) {
  const r = await saisir({
    titre, libelle: noms.length ? 'Ou un nouveau dossier' : 'Nom du dossier', valeur: '', facultatif: true, oui: 'Ranger',
    choix: [...noms.map((n) => ({ nom: n, valeur: n, ici: n === actuel })), ...(actuel ? [{ nom: SANS, valeur: '' }] : [])],
  })
  return r === null || (!r.texte && !r.choisi) ? null : connu(r.texte, noms)
}
