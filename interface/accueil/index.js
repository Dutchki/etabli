// L'accueil d'Établi : quelle rubrique montrer, et la rafraîchir quand quelque chose change ailleurs.

import { appeler, sur } from '../commun/api.js'
import { erreur, tenter } from '../commun/dialogue.js'
import { $, $$ } from '../commun/html.js'

const RUBRIQUES = {
  accueil: () => import('./accueil.js'),
  outils: () => import('../outils/vue.js'),
  candidatures: () => import('../outils/candidatures/vue.js'),
  documents: () => import('../documents/vue.js'),
  pages: () => import('../page/vue.js'),
  importer: () => import('../importer/vue.js'),
  reglages: () => import('../reglages/vue.js'),
  sauvegardes: () => import('../sauvegardes/vue.js'),
}

/** Ce qui n'a pas sa place dans la barre se range sous une rubrique. */
const SOUS = { candidatures: 'pages', sauvegardes: 'outils' }

let actuelle = null // { nom, vue } : `vue` peut avoir actualiser(quoi), finir(), quitter()
let tour = 0

async function aller() {
  const [nom, ...reste] = decodeURIComponent(location.hash.slice(1)).split('/')
  const rubrique = RUBRIQUES[nom] ? nom : 'accueil'
  const parametre = nom === 'recherche' ? 'recherche' : reste.join('/')
  const moi = ++tour
  await actuelle?.vue?.finir?.()
  actuelle?.vue?.quitter?.()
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
    if (moi === tour) actuelle = { nom: rubrique, vue }
  } catch (e) { erreur(e) }
}

window.addEventListener('hashchange', aller)
sur('aller', (ou) => { if (location.hash === `#${ou}`) aller(); else location.hash = ou })
sur('recevoir', () => { if (location.hash === '#importer') aller(); else location.hash = 'importer' })
sur('pdf', () => actuelle?.vue?.pdf?.())
for (const quoi of ['documents', 'candidatures', 'pages', 'fichiers', 'dossiers', 'fiche', 'coffre', 'sauvegardes']) sur(quoi, () => tenter(async () => actuelle?.vue?.actualiser?.(quoi))())
sur('avant-fermeture', async () => {
  try { await actuelle?.vue?.finir?.() } finally { appeler('fenetre.prete') }
})

// Un menu ouvert se ferme au clic ailleurs, et avec Échap.
document.addEventListener('click', (e) => { for (const m of $$('details.et-menu[open]')) if (!m.contains(e.target) || e.target.closest('.et-menu__volet button')) m.open = false })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const m of $$('details.et-menu[open]')) m.open = false })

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
