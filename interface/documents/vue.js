// Documents : tous les courriers, tous les CV, tous les PDF assemblés, et les fichiers produits par les pages ou importés.
// D'abord par dossier ; « Tout » et chaque genre en font une seule liste, tous dossiers confondus.

import { appeler, quand, taille } from '../commun/api.js'
import { confirmer, message, saisir, tenter } from '../commun/dialogue.js'
import { connu, glisser, nomsDe, parDossier, replier, sections } from '../commun/dossiers.js'
import { $, boutons, html, poser } from '../commun/html.js'
import { cherche, sansAccents } from '../outils/candidatures/modele.js'
import { brancher, deplacer, ligne, lireRanges, nouveau, nouveauCV, rangerFichier } from './actions.js'
import { renommer } from './rangement.js'

const VUES = [['dossiers', 'Dossiers'], ['tout', 'Tout'], ['courriers', 'Courriers'], ['cv', 'CV'], ['pdf', 'PDF'], ['fichiers', 'Fichiers']]
const REPLIES = 'documents.replies'

export async function monter(vue, parametre) {
  let tous = [], rangement = null, choix = VUES.some(([id]) => id === parametre) ? parametre : 'dossiers', tri = 'date'
  const lire = async () => { ({ tous, rangement } = await lireRanges()) }
  await lire()
  const fermes = new Set((() => { try { return JSON.parse(localStorage.getItem(REPLIES)) ?? [] } catch { return [] } })())

  poser(vue, html`
    <div class="et-tete"><div><p class="as-surtitre as-surtitre--ecran">Tout ce que vous avez fait</p><h1 class="as-titre as-titre--ecran">Documents</h1></div>
      <div class="et-actions"><button class="as-bouton" type="button" data-faire="courrier">Nouveau courrier</button><button class="as-bouton as-bouton--ouvert" type="button" data-faire="cv">Nouveau CV</button><button class="as-bouton as-bouton--ouvert" type="button" data-faire="pdf-neuf">Nouveau PDF</button></div></div>
    <div class="et-actions" style="margin-bottom:var(--px-5)">
      <div class="et-choix" id="choix" role="group" aria-label="Montrer"></div>
      <label class="as-masque" for="dq">Filtrer</label><input id="dq" class="as-champ__saisie" type="search" placeholder="Filtrer par mot" style="width:240px;margin-left:auto">
      <label class="as-masque" for="tri">Trier</label><select id="tri" class="as-champ__saisie" style="width:auto"><option value="date">Les plus récents</option><option value="nom">Par nom</option></select>
    </div>
    <div id="liste"></div>`)
  const q = $('#dq', vue), liste = $('#liste', vue)

  function rendre() {
    const noms = nomsDe(tous), combien = (id) => (id === 'dossiers' ? noms.length : id === 'tout' ? tous.length : tous.filter((x) => x.genre === id).length)
    poser($('#choix', vue), html`${VUES.map(([id, nom]) => html`<button type="button" data-faire="montrer-vue" data-id="${id}" aria-pressed="${String(choix === id)}">${nom}<small>${combien(id)}</small></button>`)}`)
    const l = tous.filter((x) => (choix === 'dossiers' || choix === 'tout' || x.genre === choix) && cherche(`${x.recherche} ${sansAccents(x.dossier)}`, q.value))
    if (tri === 'nom') l.sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true }))
    if (!l.length) return poser(liste, html`<p class="et-vide">${rien()}</p>`)
    if (choix !== 'dossiers') return poser(liste, html`<ul class="et-liste">${l.map((x) => uneLigne(x))}</ul>`)
    poser(liste, html`${!noms.length && html`<p class="et-vide">Pas encore de dossier. Le menu « Plus » d’un document le range ; ceux d’une candidature se rangent seuls, sous le nom de l’entreprise.</p>`}
      ${sections(parDossier(l), { ligne: (x) => uneLigne(x, true), fermes: q.value.trim() ? new Set() : fermes, actions: () => html`<button class="et-lien et-lien--doux" type="button" data-faire="renommer-dossier">Renommer</button>` })}`)
  }
  function rien() {
    if (q.value.trim() && tous.length) return 'Rien ne correspond.'
    if (choix === 'fichiers') return 'Les fichiers produits par vos pages et les PDF importés apparaîtront ici.'
    return 'Rien pour l’instant. Commencez un courrier, un CV ou un PDF, ou importez ceux que vous avez.'
  }
  const uneLigne = (x, dedans = false) => (x.doc ? ligne(x.doc, { dossier: dedans || x.dossier === x.nom ? '' : x.dossier, glisse: dedans && x.cle }) : ligneFichier(x, dedans))
  const ligneFichier = ({ fichier: f, cle, dossier }, dedans) => html`
    <li class="et-ligne" data-relatif="${f.relatif}" ${dedans && html`draggable="true" data-glisse="${cle}"`}><button class="et-ligne__texte" type="button" data-faire="ouvrir-fichier"><b>${f.nom}</b><span><span class="et-genre" style="display:inline">Fichier</span>${(!dedans || dossier !== f.groupe) && ` · ${f.groupe}`} · ${taille(f.taille)}${!dedans && dossier && dossier !== f.groupe && ` · dans ${dossier}`}</span></button>
      <div class="et-ligne__actions"><span class="et-ligne__date">${quand(f.date, { heure: false })}</span>
        <details class="et-menu"><summary class="et-lien et-lien--doux">Plus</summary><div class="et-menu__volet">
          <button type="button" data-faire="montrer-fichier">Montrer le fichier<small>Là où il est, sur l’ordinateur</small></button>
          <button type="button" data-faire="ranger-fichier">Ranger dans un dossier</button><hr>
          <button type="button" data-faire="supprimer-fichier">Supprimer<small>Le fichier va à la corbeille</small></button></div></details></div></li>`
  const relatif = (b) => b.closest('[data-relatif]').dataset.relatif

  q.addEventListener('input', rendre)
  $('#tri', vue).addEventListener('change', (e) => { tri = e.target.value; rendre() })
  replier(liste, fermes, () => { if (!q.value.trim()) try { localStorage.setItem(REPLIES, JSON.stringify([...fermes])) } catch { /* le navigateur n'en garde rien : tout sera déplié */ } })
  glisser(liste, tenter((cle, nom) => { const x = tous.find((y) => y.cle === cle); if (x) return deplacer([{ ...entree(x), nom }], nom) }))
  const entree = (x) => (x.doc ? { sorte: 'documents', id: x.doc.id } : { sorte: 'fichiers', id: x.fichier.relatif })
  brancher(liste, (id) => tous.find((x) => x.doc?.id === id)?.doc)
  boutons(vue, {
    courrier: () => nouveau('courriers'),
    cv: tenter(nouveauCV),
    'pdf-neuf': () => nouveau('pdf'),
    'montrer-vue': (b) => { choix = b.dataset.id; history.replaceState(null, '', `#documents${choix === 'dossiers' ? '' : `/${choix}`}`); rendre() },
    'renommer-dossier': tenter(async (b) => {
      const avant = b.closest('.et-dossier').dataset.dossier, contenu = tous.filter((x) => x.dossier === avant), noms = nomsDe(tous).filter((n) => n !== avant)
      const tape = await saisir({ titre: `Renommer « ${avant} »`, libelle: 'Nom du dossier', valeur: avant, oui: 'Renommer' })
      if (!tape || tape === avant) return
      const nom = connu(tape, noms)
      await deplacer(renommer(contenu, nom, rangement), nom, noms.includes(nom) ? `« ${avant} » et « ${nom} » sont réunis` : `Le dossier s’appelle « ${nom} »`)
    }),
    'ouvrir-fichier': tenter((b) => appeler('fichiers.ouvrir', relatif(b))),
    'montrer-fichier': tenter((b) => appeler('fichiers.montrer', relatif(b))),
    'ranger-fichier': tenter((b) => rangerFichier(relatif(b))),
    'supprimer-fichier': tenter(async (b) => {
      if (!await confirmer({ titre: 'Supprimer ce fichier', texte: `« ${relatif(b).split('/').at(-1)} » va à la corbeille.`, oui: 'Supprimer', danger: true })) return
      await appeler('fichiers.supprimer', relatif(b))
      message('Le fichier est à la corbeille')
    }),
  })
  rendre()
  return { actualiser: async (quoi) => { if (['documents', 'fichiers', 'dossiers', 'candidatures'].includes(quoi)) { await lire(); rendre() } } }
}
