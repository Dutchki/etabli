// Documents : tout ce qui a été fait ici, et les fichiers produits par les pages ou apportés. D'abord par dossier, en grille, en
// arbre, en colonnes ou en liste ; « Tout » et chaque genre les montrent ensemble, tous dossiers confondus.

import { appeler } from '../commun/api.js'
import { lisible } from '../commun/chemins.js'
import { message, tenter } from '../commun/dialogue.js'
import { glisser, nomsDe } from '../commun/dossiers.js'
import { Explorateur, boutonsDossier, choixVue, menuDossier } from '../commun/explorateur.js'
import { gestesDossiers } from '../commun/gestes-dossiers.js'
import { $, boutons, html, pluriel, poser } from '../commun/html.js'
import { cherche, sansAccents } from '../commun/texte.js'
import { attributsDe, brancher, deplacer, entreeDe, fichesDe, ligne, ligneFichier, lireRanges, menuDe, menuNouveau, neuf, ouvreDe, sousDe } from './actions.js'
import { apercus } from './apercus.js'
import { renommer } from './rangement.js'

const GENRES = [['dossiers', 'Dossiers'], ['tout', 'Tout'], ['textes', 'Textes'], ['courriers', 'Courriers'], ['cv', 'CV'], ['pdf', 'PDF'], ['fichiers', 'Fichiers']]
const MEMOIRE = 'documents.vue'
let ici = '' // le dossier où l'on était : on y revient en repassant par Documents

export async function monter(vue, parametre) {
  let tous = [], crees = [], rangement = null, choix = GENRES.some(([id]) => id === parametre) ? parametre : 'dossiers', tri = 'date'
  const lire = async () => { ({ tous, crees, rangement } = await lireRanges()) }
  await lire()
  const retenu = (() => { try { return JSON.parse(localStorage.getItem(MEMOIRE)) ?? {} } catch { return {} } })()

  poser(vue, html`
    <div class="et-tete"><div><p class="as-surtitre as-surtitre--ecran">Tout ce que vous avez fait</p><h1 class="as-titre as-titre--ecran">Documents</h1></div>
      <div class="et-actions" id="tete"><span id="vues"></span>${menuNouveau({ dossiers: true })}</div></div>
    <div class="et-actions" style="margin-bottom:var(--px-5)">
      <div class="et-choix" id="choix" role="group" aria-label="Montrer"></div>
      <label class="as-masque" for="dq">Filtrer</label><input id="dq" class="as-champ__saisie" type="search" placeholder="Filtrer par mot" style="width:220px;margin-left:auto">
      <label class="as-masque" for="tri">Trier</label><select id="tri" class="as-champ__saisie" style="width:auto"><option value="date">Les plus récents</option><option value="nom">Par nom</option></select>
    </div>
    <div id="liste"></div>`)
  const q = $('#dq', vue), liste = $('#liste', vue)
  const vignettes = apercus((cle) => tous.find((x) => x.cle === cle))
  const ex = new Explorateur(liste, {
    titre: 'Documents', attributs: attributsDe, ouvre: ouvreDe, sous: sousDe, menu: menuDe, fiche: fichesDe, actions: boutonsDossier, menuDossier, vignettes, rien,
    ligne: (x, dansLui) => (x.doc ? ligne(x.doc, { dossier: dansLui || x.dossier === x.nom ? '' : x.dossier, glisse: dansLui && x.cle }) : ligneFichier(x, { dedans: dansLui })),
    surEtat: () => { ici = ex.ici; try { localStorage.setItem(MEMOIRE, JSON.stringify({ vue: ex.vue, fermes: [...ex.fermes] })) } catch { /* le navigateur n'en garde rien : tout sera déplié, en grille */ } },
  }, { vue: retenu.vue, ici, fermes: new Set(retenu.fermes) })

  function rendre() {
    const noms = nomsDe(tous, crees), combien = (id) => (id === 'dossiers' ? noms.length : id === 'tout' ? tous.length : tous.filter((x) => x.genre === id).length)
    poser($('#choix', vue), html`${GENRES.filter(([id]) => combien(id) || ['dossiers', 'tout', choix].includes(id)).map(([id, nom]) => html`<button type="button" data-faire="montrer-genre" data-id="${id}" aria-pressed="${String(choix === id)}">${nom}<small>${combien(id)}</small></button>`)}`)
    poser($('#vues', vue), choixVue(ex.vue))
    const l = tous.filter((x) => (choix === 'dossiers' || choix === 'tout' || x.genre === choix) && cherche(`${x.recherche} ${sansAccents(x.dossier)}`, q.value))
    if (tri === 'nom') l.sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true }))
    ex.montrer({ liste: l, crees, plat: choix !== 'dossiers', recherche: !!q.value.trim() })
  }
  function rien() {
    return html`<p class="et-vide">${q.value.trim() && tous.length ? 'Rien ne correspond.' : choix === 'fichiers' ? 'Les fichiers produits par vos pages, et ceux que vous apportez, apparaîtront ici.' : 'Rien pour l’instant. « Nouveau » commence un texte, un courrier, un CV ou un PDF ; déposer un fichier ici le range.'}</p>`
  }

  // ---------- les dossiers ----------
  const noms = () => nomsDe(tous, crees)
  const { deposer: poserSur, actions: desDossiers } = gestesDossiers({
    ex, tous: () => tous, noms, creer: (chemin, dit) => deplacer([], chemin, dit),
    porter: (avant, apres, dit) => deplacer(renommer(tous, avant, apres, rangement), apres, dit),
    defaire: async (avant, haut, dit) => {
      const defait = await appeler('dossiers.ranger', renommer(tous, avant, haut, rangement).filter((x) => !(x.sorte === 'crees' && x.id === avant && x.nom)))
      message(dit, ['Annuler', tenter(() => appeler('dossiers.ranger', defait.toReversed()))])
    },
    mettre: (x, la) => deplacer([{ ...entreeDe(x), nom: la }], la),
  })
  q.addEventListener('input', rendre)
  $('#tri', vue).addEventListener('change', (e) => { tri = e.target.value; rendre() })
  glisser(liste, poserSur)
  brancher(liste, (id) => tous.find((x) => x.doc?.id === id)?.doc)
  boutons(vue, {
    neuf: (b) => neuf(b.dataset.outil, ex.ou),
    apporter: tenter(async () => { await ajouter(await appeler('fichiers.choisir'), ex.ou) }),
    'montrer-genre': (b) => { choix = b.dataset.id; history.replaceState(null, '', `#documents${choix === 'dossiers' ? '' : `/${choix}`}`); rendre() },
    vue: (b) => { ex.changerVue(b.dataset.vue); poser($('#vues', vue), choixVue(ex.vue)) },
    ...desDossiers,
  })

  // ---------- des fichiers du bureau ----------
  /** Une copie de chacun entre dans Documents, rangée là où on l'a lâché. */
  async function ajouter(chemins, dossier) {
    if (!chemins?.length) return
    const { ajoutes, rates } = await appeler('fichiers.ajouter', chemins, dossier)
    if (rates.length) return message(`${rates[0]}${rates.length > 1 ? ` (et ${rates.length - 1} de plus)` : ''}`)
    const seul = ajoutes.length === 1 && ajoutes[0]
    message(`${seul ? `« ${seul.nom} » est rangé` : `${pluriel(ajoutes.length, 'fichier rangé', 'fichiers rangés')}`}${dossier ? ` dans « ${lisible(dossier)} »` : ''}. L’original n’a pas bougé.`, ...(seul && ouvreDe(seul) === 'modifier-fichier' ? [['Modifier', tenter(() => appeler('fichiers.modifier', seul.relatif))]] : []))
  }
  let vise = null
  const effacer = () => { vise?.classList.remove('et-dossier--ici'); vise = null }
  liste.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes('Files')) return
    effacer()
    vise = e.target.closest?.('[data-depot]')
    vise?.classList.add('et-dossier--ici')
  })
  liste.addEventListener('dragleave', (e) => { if (!liste.contains(e.relatedTarget)) effacer() })

  rendre()
  return {
    actualiser: async (quoi) => { if (['documents', 'fichiers', 'dossiers', 'candidatures'].includes(quoi)) { await lire(); rendre() } },
    deposer: async (chemins) => { const la = vise ? vise.dataset.depot : ex.ou; effacer(); await ajouter(chemins, la) },
    quitter: () => vignettes.oublier(),
  }
}
