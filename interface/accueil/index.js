// L'accueil d'Établi : quelle rubrique montrer, et la rafraîchir quand quelque chose change ailleurs.

import { appeler, sur } from '../commun/api.js'
import { confirmer, erreur, tenter } from '../commun/dialogue.js'
import { $, $$ } from '../commun/html.js'
import { refermer } from '../commun/menu.js'

const RUBRIQUES = {
  accueil: () => import('./accueil.js'),
  outils: () => import('../outils/vue.js'),
  candidatures: () => import('../outils/candidatures/vue.js'),
  documents: () => import('../documents/vue.js'),
  pages: () => import('../page/vue.js'),
  importer: () => import('../importer/vue.js'),
  reglages: () => import('../reglages/vue.js'),
  sauvegardes: () => import('../sauvegardes/vue.js'),
  scanner: () => import('../scanner/vue.js'),
}

/** Ce qui n'a pas sa place dans la barre se range sous une rubrique. */
const SOUS = { candidatures: 'pages', sauvegardes: 'outils', scanner: 'outils' }

let actuelle = null // { nom, vue } : `vue` peut avoir actualiser(quoi), finir(), quitter()
let tour = 0

async function aller() {
  const ou = location.hash.slice(1), [nom, ...reste] = decodeURIComponent(ou).split('/')
  const rubrique = RUBRIQUES[nom] ? nom : 'accueil'
  const parametre = nom === 'recherche' ? 'recherche' : reste.join('/')
  const moi = ++tour, la = actuelle
  try { await la?.vue?.finir?.() } catch (e) {
    // Ce qui est tapé n'est que dans cette page : la quitter le perdrait.
    if (!await confirmer({ titre: 'Quitter sans enregistrer', texte: [e.message, 'Ce que vous venez de changer ici serait perdu.'], oui: 'Quitter quand même', non: 'Rester ici', danger: true })) { history.replaceState(null, '', `#${la.ou}`); return }
  }
  la?.vue?.quitter?.()
  actuelle = null
  try {
    const { monter } = await RUBRIQUES[rubrique]()
    if (moi !== tour) return
    // Un conteneur neuf à chaque fois : les écouteurs de la rubrique d'avant partent avec elle.
    const ancien = $('#vue'), neuf = ancien.cloneNode(false)
    neuf.dataset.rubrique = rubrique
    ancien.replaceWith(neuf)
    for (const a of $$('.as-barre__liens a')) a.toggleAttribute('aria-current', false)
    $(`.as-barre__liens a[href="#${SOUS[rubrique] ?? rubrique}"]`)?.setAttribute('aria-current', 'page')
    window.scrollTo(0, 0)
    const vue = await monter(neuf, parametre)
    if (moi === tour) actuelle = { nom: rubrique, vue, ou }
  } catch (e) { erreur(e) }
}

window.addEventListener('hashchange', aller)
sur('aller', (ou) => { if (location.hash === `#${ou}`) aller(); else location.hash = ou })
sur('recevoir', () => { if (location.hash === '#importer') aller(); else location.hash = 'importer' })
for (const quoi of ['pdf', 'imprimer']) sur(quoi, () => actuelle?.vue?.pdf?.())
for (const quoi of ['documents', 'candidatures', 'pages', 'fichiers', 'dossiers', 'fiche', 'coffre', 'sauvegardes']) sur(quoi, () => tenter(async () => actuelle?.vue?.actualiser?.(quoi))())
sur('avant-fermeture', async () => {
  let souci = ''
  try { await actuelle?.vue?.finir?.() } catch (e) { souci = e.message } finally { appeler('fenetre.prete', souci) }
})

// Un menu ouvert se ferme au clic ailleurs, et avec Échap.
refermer()

// Un fichier lâché n'importe où : la rubrique ouverte s'en charge ; sinon, un PDF ou une photo ouvre un assemblage, et le reste va à l'import.
document.addEventListener('dragover', (e) => e.preventDefault())
document.addEventListener('drop', tenter(async (e) => {
  e.preventDefault()
  const chemins = window.etabli.chemins(e.dataTransfer.files)
  if (!chemins.length) return
  if (actuelle?.vue?.deposer) return actuelle.vue.deposer(chemins)
  if (chemins.every((c) => /\.(pdf|jpe?g|png|webp)$/i.test(c))) return appeler('pdf.ouvrir', chemins)
  window.etabliDepose = chemins
  location.hash = 'importer'
}))

aller()
