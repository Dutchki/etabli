// Une fiche ouverte, celle d'un document ou celle d'un exemplaire : une seule à la fois, et ce qu'on y tape s'enregistre à
// mesure. Rien n'en est perdu sans le dire, même si le coffre se verrouille à cet instant.

import { confirmer, message, tenter } from '../commun/dialogue.js'
import { attendre } from '../commun/html.js'
import { demander } from './liens.js'

let tenue = null, enOuverture = false
/** Avant un verrouillage : ce qui est tapé et pas encore rangé, texte ou fiche, l'est. */
export const enregistrerTout = async () => tenue?.()
/** Un double clic n'ouvre pas deux fiches, dont l'une remettrait ce que l'autre vient de changer. */
export const uneSeule = (ouvrir) => async (...a) => {
  if (enOuverture || tenue) return
  enOuverture = true
  try { await ouvrir(...a) } finally { enOuverture = false }
}

/**
 * Tient la fiche `d`, une fenêtre pas encore montrée, jusqu'à ce qu'elle se ferme.
 * @param {{ dit: HTMLElement, enregistrer: (quoi: Set<string>) => Promise<void>, partie?: () => void }} options
 *   `dit` : où dire ce qu'il en est ; `enregistrer` : range ce qui a changé, désigné par les noms donnés à `change` ;
 *   `partie` : elle est fermée pour de bon
 * @returns {{ change: (quoi: string) => void, bientot: () => void, garder: () => Promise<void>, fermer: () => Promise<void> }}
 */
export function tenir(d, { dit, enregistrer, partie = () => {} }) {
  const reste = new Map() // ce qui a changé, et combien de fois : ce qui change pendant un enregistrement reste à ranger
  let suite = Promise.resolve(), dernier = false
  /** Le reste d'Établi sait s'il reste quelque chose à ranger, sans savoir quoi : il le dira si un verrouillage l'a perdu. */
  const signaler = () => { const oui = reste.size > 0; if (oui !== dernier) demander('reste', dernier = oui).catch(() => {}) }
  // Un enregistrement à la fois. Ce qui est tapé pendant l'un part dans le suivant ; ce qui a échoué reste à ranger.
  const garder = () => (suite = suite.catch(() => {}).then(async () => {
    if (!reste.size) return
    const vus = new Map(reste)
    await enregistrer(new Set(vus.keys()))
    for (const [quoi, n] of vus) if (reste.get(quoi) === n) reste.delete(quoi)
    signaler()
    dit.textContent = reste.size ? 'Pas encore enregistré' : 'Enregistré'
  }))
  const bientot = attendre(tenter(garder), 700)
  /** Tout est rangé d'abord : si le disque refuse, la fenêtre reste, avec ce qu'on y a tapé. */
  let ferme = false
  const fermer = async () => {
    if (ferme) return
    ferme = true
    bientot.annuler()
    try { await garder() } catch (e) {
      if (!await confirmer({ titre: 'Fermer sans enregistrer', texte: [e.message, 'Ce que vous venez de taper serait perdu.'], oui: 'Fermer quand même', danger: true })) return
      reste.clear()
      signaler()
    } finally { ferme = false }
    d.close()
  }
  tenue = garder
  d.addEventListener('click', (e) => { if (e.target === d) fermer() })
  // Chromium ferme d'office au deuxième Échap, sans rien demander : ici, c'est la fiche qui décide.
  d.setAttribute('closedby', 'none')
  const echap = (e) => { if (e.key === 'Escape' && !e.repeat && !e.defaultPrevented && [...document.querySelectorAll('dialog[open]')].at(-1) === d) { e.preventDefault(); fermer() } }
  addEventListener('keydown', echap)
  // Fermée après une action (mise à la corbeille…) : ce qui restait à ranger l'est encore. Si le disque refuse, elle se rouvre avec ce qu'on y a tapé.
  d.addEventListener('close', async () => {
    bientot.annuler()
    try { await garder() } catch (e) { d.showModal(); return message(e.message) }
    tenue = null
    removeEventListener('keydown', echap)
    d.remove()
    partie()
  })
  return { change: (quoi) => { reste.set(quoi, (reste.get(quoi) ?? 0) + 1); signaler() }, bientot, garder, fermer }
}
