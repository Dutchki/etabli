// Les dossiers à l'écran, les mêmes pour les Documents et pour le coffre : chacun se replie, se renomme, et reçoit ce qu'on y
// glisse. Un dossier n'est qu'un chemin porté par ses documents, ou retenu à part tant qu'il est vide.

import { comparer, connu, dedans, joindre, lignee, lisible, parent } from './chemins.js'
import { saisir } from './dialogue.js'
import { $$, html } from './html.js'

export { connu }
export const SANS = 'Sans dossier'

/** Chaque dossier et ce qu'il contient, dans l'ordre ; ce qui n'en a pas, à la fin. Dedans, l'ordre de la liste est gardé. */
export function parDossier(liste, crees = []) {
  const par = new Map(crees.map((c) => [c, []]))
  for (const x of liste) { const n = x.dossier || ''; if (!par.has(n)) par.set(n, []); par.get(n).push(x) }
  return [...par].map(([nom, contenu]) => ({ nom, contenu })).sort((a, b) => !a.nom - !b.nom || comparer(a.nom, b.nom))
}
/** Tous les dossiers, et ceux où ils sont. */
export const nomsDe = (liste, crees = []) => [...new Set([...liste.map((x) => x.dossier || ''), ...crees].flatMap(lignee))].sort(comparer)

/** `ligne` rend un <li> avec `data-glisse` et draggable ; `fermes` : les chemins des dossiers repliés ; `actions` : ce qu'on peut faire d'un dossier. */
export const sections = (groupes, { ligne, fermes, actions = () => '' }) => html`${groupes.map(({ nom, contenu }) => html`
  <details class="et-dossier" data-dossier="${nom}" data-depot="${nom}" ${fermes.has(nom) ? '' : 'open'}><summary><b>${nom ? lisible(nom) : SANS}</b><small>${contenu.length}</small><span class="et-dossier__actions">${nom && actions(nom)}</span></summary>
    <ul class="et-liste">${contenu.length ? contenu.map(ligne) : html`<li class="et-vide">Ce dossier est vide.</li>`}</ul></details>`)}`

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

/** Ce qu'on glisse : un document par sa clé, un dossier par son chemin. */
export const PRIS = { dossier: 'dossier:', cheminDe: (glisse) => (glisse.startsWith(PRIS.dossier) ? glisse.slice(PRIS.dossier.length) : null) }

/**
 * Glisser un document ou un dossier sur un dossier : `deposer` reçoit le `data-glisse` de l'un et le `data-depot` de l'autre.
 * Un dossier ne va ni dans lui-même, ni là où il est déjà.
 */
export function glisser(racine, deposer) {
  let pris = null
  const effacer = () => { for (const x of $$('.et-dossier--ici', racine)) x.classList.remove('et-dossier--ici') }
  /** Le dossier sous la main, s'il peut recevoir ce qu'on tient. */
  const ou = (e) => {
    const d = pris && e.target.closest?.('[data-depot]')
    if (!d || pris.contains(d) || d.dataset.depot === pris.dataset.dans) return null
    const dossier = PRIS.cheminDe(pris.dataset.glisse)
    return dossier !== null && dedans(d.dataset.depot, dossier) ? null : d
  }
  racine.addEventListener('dragstart', (e) => {
    pris = e.target.closest?.('[data-glisse]') ?? null
    if (!pris) return
    // Où il est déjà : le dossier où on le voit, ou celui au-dessus d'un dossier.
    const dossier = PRIS.cheminDe(pris.dataset.glisse)
    pris.dataset.dans ??= dossier !== null ? parent(dossier) : pris.closest('[data-depot]')?.dataset.depot ?? ''
    e.dataTransfer.setData('application/x-etabli', pris.dataset.glisse)
    e.dataTransfer.effectAllowed = 'move'
    pris.classList.add('et-ligne--prise')
  })
  racine.addEventListener('dragover', (e) => {
    if (!pris) return
    effacer()
    const d = ou(e)
    if (!d) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    d.classList.add('et-dossier--ici')
  })
  racine.addEventListener('drop', (e) => {
    const d = ou(e)
    if (!d) return
    e.preventDefault()
    e.stopPropagation()
    deposer(pris.dataset.glisse, d.dataset.depot)
  })
  racine.addEventListener('dragend', () => { pris?.classList.remove('et-ligne--prise'); pris = null; effacer() })
}

/** Dans quel dossier ? Un clic sur l'un de ceux qui existent, ou le nom d'un nouveau. Rend '' pour aucun, null si on renonce. */
export async function choisirDossier({ titre, actuel = '', noms, oui = 'Ranger', aide = 'Une barre fait un dossier dans un autre : Maison/Factures.' }) {
  const r = await saisir({
    titre, libelle: noms.length ? 'Ou un nouveau dossier' : 'Nom du dossier', valeur: '', facultatif: true, oui, aide,
    choix: [...noms.map((n) => ({ nom: lisible(n), valeur: n, ici: n === actuel })), ...(actuel ? [{ nom: SANS, valeur: '' }] : [])],
  })
  return r === null || (!r.texte && !r.choisi) ? null : connu(r.texte, noms)
}

/** Le nom d'un dossier de plus, dans `ici`. Rend son chemin, ou null si on renonce. */
export async function nouveauDossier(ici, noms) {
  const nom = await saisir({ titre: ici ? `Nouveau dossier dans « ${lisible(ici)} »` : 'Nouveau dossier', libelle: 'Nom du dossier', valeur: '', oui: 'Créer' })
  return nom ? connu(joindre(ici, nom), noms) : null
}
