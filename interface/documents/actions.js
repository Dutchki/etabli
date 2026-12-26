// Ce qu'on peut faire d'un document ou d'un fichier, partout où il apparaît : accueil, recherche, Documents, fiche d'une candidature.

import { appeler, quand, taille } from '../commun/api.js'
import { confirmer, message, saisir, tenter } from '../commun/dialogue.js'
import { choisirDossier, nomsDe } from '../commun/dossiers.js'
import { lisible } from '../commun/chemins.js'
import { $, boutons, html, pluriel, poser } from '../commun/html.js'
import { enBoutons, volet } from '../commun/menu.js'
import { sansAccents } from '../commun/texte.js'
import { creer, dossierDuDocument, dossierDuFichier } from './rangement.js'

export const GENRES = { textes: 'Texte', courriers: 'Courrier', cv: 'CV', pdf: 'PDF' }
/** Ce que l'atelier PDF ouvre. */
export const pourPdf = (nom) => /\.(pdf|jpe?g|png|webp)$/i.test(nom)

export const ouvrir = tenter((d) => appeler('documents.ouvrir', d.outil, { id: d.id }))
export const nouveau = tenter((outil, params = {}) => appeler('documents.ouvrir', outil, { nouveau: 1, ...params }))
/** Une autre sortie que le PDF ordinaire se fait dans l'atelier du document : lui seul sait le dessiner. */
const dansSonAtelier = (faire) => (d) => appeler('documents.ouvrir', d.outil, { id: d.id, faire })

export async function nouveauCV(params = {}) {
  const { choisirModele } = await import('../outils/cv/choisir.js')
  const base = await choisirModele()
  if (base) nouveau('cv', { base, ...params })
}

// ---------- ce qu'on peut en faire : [action, nom, détail, impossible], ou null pour un trait ----------
const actionsDocument = (d) => [
  ['ouvrir', 'Modifier'],
  d.pdf && ['pdf', 'Ouvrir le PDF', `Fait ${quand(d.pdf.date)}`],
  d.outil !== 'pdf' && ['signer', 'Signer ou compléter', 'Son PDF, dans l’atelier PDF'],
  ['imprimer', 'Imprimer'],
  ['enregistrer-sous', 'Enregistrer le PDF ailleurs', 'Un autre dossier, l’ordinateur, le coffre'],
  null,
  ['ranger', 'Ranger dans un dossier'],
  d.outil === 'courriers' ? ['repartir', 'Repartir de ce courrier', 'Le même texte, pour quelqu’un d’autre'] : ['dupliquer', 'Dupliquer', { cv: 'Pour une autre version de ce CV', pdf: 'Le même dossier, pour quelqu’un d’autre' }[d.outil] ?? ''],
  ['exemplaire', 'En faire un exemplaire suivi', d.pdf ? 'Avec sa référence : le coffre retient à qui il est' : 'Faites d’abord son PDF', !d.pdf],
  ['versions', 'Versions gardées', [d.exports && `${d.exports} PDF`, d.copies && pluriel(d.copies, 'autre version', 'autres versions')].filter(Boolean).join(', ') || 'Une à chaque PDF', !(d.exports || d.copies)],
  ['montrer', 'Montrer le fichier', 'Là où il est, sur l’ordinateur'],
  null,
  ['supprimer', 'Supprimer', d.outil === 'pdf' ? 'Le PDF et les copies de ses pages vont à la corbeille' : 'Le document et ses PDF vont à la corbeille'],
]
const actionsFichier = (f) => [
  pourPdf(f.nom) && ['modifier-fichier', 'Modifier', 'Écrire dessus, signer, réunir'],
  ['ouvrir-fichier', pourPdf(f.nom) ? 'Ouvrir dans une autre application' : 'Ouvrir', 'Celle que l’ordinateur choisit'],
  pourPdf(f.nom) && ['imprimer-fichier', 'Imprimer'],
  null,
  ['ranger-fichier', 'Ranger dans un dossier'],
  ['coffre-fichier', 'Mettre au coffre', 'Chiffré ; celui-ci part ensuite à la corbeille, si vous le dites'],
  ['montrer-fichier', 'Montrer le fichier', 'Là où il est, sur l’ordinateur'],
  null,
  ['supprimer-fichier', 'Supprimer', 'Le fichier va à la corbeille'],
]
const actionsDe = (x) => (x.doc ? actionsDocument(x.doc) : actionsFichier(x.fichier))
/** Le menu « Plus » d'un élément de Documents ; et les mêmes actions en toutes lettres, à droite des colonnes. */
export const menuDe = (x) => volet(actionsDe(x))
export const fichesDe = (x) => enBoutons(actionsDe(x))
export const attributsDe = (x) => (x.doc ? html`data-doc="${x.doc.id}"` : html`data-relatif="${x.fichier.relatif}"`)
export const ouvreDe = (x) => (x.doc ? 'ouvrir' : pourPdf(x.nom) ? 'modifier-fichier' : 'ouvrir-fichier')
export const sousDe = (x) => html`<span class="et-genre">${x.doc ? GENRES[x.doc.outil] : 'Fichier'}</span> · ${x.doc?.par === 'claude' ? 'par Claude, à relire' : quand(x.date, { heure: false })}`

/** `dossier` : son chemin, s'il faut le dire ; `glisse` : de quoi le reconnaître quand on le glisse sur un dossier. */
export const ligne = (d, { date = true, dossier = '', glisse = null } = {}) => html`
  <li class="et-ligne" data-doc="${d.id}" ${glisse && html`draggable="true" data-glisse="${glisse}"`}>
    <button class="et-ligne__texte" type="button" data-faire="ouvrir"><b>${d.titre}</b><span><span class="et-genre" style="display:inline">${GENRES[d.outil]}</span>${d.par === 'claude' && ' · par Claude, à relire'}${d.sousTitre && ` · ${d.sousTitre}`}${dossier && ` · dans ${lisible(dossier)}`}</span></button>
    <div class="et-ligne__actions">
      ${date && html`<span class="et-ligne__date">${quand(d.modifie, { heure: false })}</span>`}
      <button class="et-lien" type="button" data-faire="pdf" ${d.pdf ? html`title="Ouvrir le PDF, fait ${quand(d.pdf.date)}"` : html`style="visibility:hidden"`}>PDF</button>
      ${volet(actionsDocument(d))}
    </div>
  </li>`
export const ligneFichier = ({ fichier: f, cle, dossier }, { dedans = false } = {}) => html`
  <li class="et-ligne" data-relatif="${f.relatif}" ${dedans && html`draggable="true" data-glisse="${cle}"`}><button class="et-ligne__texte" type="button" data-faire="${ouvreDe({ nom: f.nom })}"><b>${f.nom}</b><span><span class="et-genre" style="display:inline">Fichier</span>${(!dedans || dossier !== f.groupe) && ` · ${f.groupe}`} · ${taille(f.taille)}${!dedans && dossier && dossier !== f.groupe && ` · dans ${lisible(dossier)}`}</span></button>
    <div class="et-ligne__actions"><span class="et-ligne__date">${quand(f.date, { heure: false })}</span>${volet(actionsFichier(f))}</div></li>`

/** Branche les boutons d'une zone qui contient des documents ou des fichiers. `trouver` rend le document d'un identifiant. */
export function brancher(racine, trouver) {
  const pour = (action) => tenter(async (b) => { const d = trouver(b.closest('[data-doc]').dataset.doc); if (d) await action(d) })
  const fichier = (action) => tenter(async (b) => { const relatif = b.closest('[data-relatif]').dataset.relatif; await action(relatif, relatif.split('/').at(-1)) })
  boutons(racine, {
    ouvrir: pour(ouvrir),
    pdf: pour((d) => appeler('documents.ouvrirPdf', d.id)),
    signer: pour(dansSonAtelier('signer')),
    imprimer: pour(dansSonAtelier('imprimer')),
    'enregistrer-sous': pour(dansSonAtelier('enregistrer-sous')),
    montrer: pour((d) => appeler('documents.montrer', d.id)),
    ranger: pour((d) => ranger({ sorte: 'documents', id: d.id }, d.titre, (x) => x.doc?.id === d.id)),
    repartir: pour((d) => nouveau('courriers', { modele: d.id })),
    exemplaire: pour((d) => appeler('coffre.exemplaire', d.id)),
    dupliquer: pour(dupliquer),
    versions: pour(versions),
    supprimer: pour(supprimer),
    'modifier-fichier': fichier((r) => appeler('fichiers.modifier', r)),
    'ouvrir-fichier': fichier((r) => appeler('fichiers.ouvrir', r)),
    'imprimer-fichier': fichier(async (r, nom) => { const { imprimer } = await import('../commun/imprimer.js'); await imprimer({ nom, fichier: r }) }),
    'montrer-fichier': fichier((r) => appeler('fichiers.montrer', r)),
    'coffre-fichier': fichier((r) => appeler('coffre.ranger', { fichier: r })),
    'ranger-fichier': fichier((r, nom) => ranger({ sorte: 'fichiers', id: r }, nom, (x) => x.fichier?.relatif === r)),
    'supprimer-fichier': fichier(async (r, nom) => {
      if (!await confirmer({ titre: 'Supprimer ce fichier', texte: `« ${nom} » va à la corbeille.`, oui: 'Supprimer', danger: true })) return
      await appeler('fichiers.supprimer', r)
      message('Le fichier est à la corbeille')
    }),
  })
}

// ---------- « Nouveau » ----------
const NEUFS = [['textes', 'Texte', 'Une page blanche, à écrire'], ['courriers', 'Courrier', 'L’adresse, l’objet et les formules sont en place'], ['cv', 'CV', 'Depuis votre fiche, avec un modèle'], ['pdf', 'PDF', 'Réunir des fichiers, remplir, signer'], ['numeriser', 'Numériser', 'Une feuille ou plusieurs, du scanner à un PDF']]
/** Tout ce qu'on peut créer, au même endroit. `dossiers` : y ajouter de quoi créer un dossier et apporter un fichier. */
export const menuNouveau = ({ dossiers = false } = {}) => html`<details class="et-menu et-menu--neuf"><summary class="as-bouton">Nouveau</summary><div class="et-menu__volet">
  ${NEUFS.map(([outil, nom, dit]) => html`<button type="button" data-faire="neuf" data-outil="${outil}">${nom}<small>${dit}</small></button>`)}
  ${dossiers && html`<hr><button type="button" data-faire="dossier-neuf">Dossier</button><button type="button" data-faire="apporter">Fichier de l’ordinateur<small>Une copie, rangée ici</small></button>`}</div></details>`
/** Commence un document ; `dossier` : là où il se rangera à son premier enregistrement. */
export const neuf = (outil, dossier = '') => (outil === 'cv' ? tenter(nouveauCV)({ dossier }) : outil === 'numeriser' ? nouveau('pdf', { dossier, numeriser: 1 }) : nouveau(outil, { dossier }))

// ---------- les dossiers ----------
/** Tout ce qui se range, chacun avec son dossier, le plus récent d'abord : { tous: [{ cle, genre, nom, date, dossier, recherche, doc | fichier }], crees, rangement }. */
export async function lireRanges() {
  const [docs, fichiers, rangement, suivi] = await Promise.all(['documents.lister', 'fichiers.lister', 'dossiers.lire', 'candidatures.lire'].map((a) => appeler(a)))
  const orgs = new Map(suivi.candidatures.map((c) => [c.id, c.org]))
  const tous = [
    ...docs.map((d) => ({ cle: `document/${d.id}`, genre: d.outil, nom: d.titre, date: d.modifie, dossier: dossierDuDocument(d, rangement, orgs), recherche: d.recherche, doc: d })),
    ...fichiers.map((f) => ({ cle: `fichier/${f.relatif}`, genre: 'fichiers', nom: f.nom, date: f.date, dossier: dossierDuFichier(f, rangement), recherche: sansAccents(`${f.nom} ${f.groupe}`), fichier: f })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  return { tous, crees: Object.keys(rangement.crees), rangement }
}
export const entreeDe = (x) => (x.doc ? { sorte: 'documents', id: x.doc.id } : { sorte: 'fichiers', id: x.fichier.relatif })
/** Écrit un rangement, le dit, et permet d'y revenir. Un dossier où l'on range existe ensuite même vide. */
export async function deplacer(entrees, chemin, dit = chemin ? `Rangé dans « ${lisible(chemin)} »` : 'Sorti de son dossier') {
  const avant = await appeler('dossiers.ranger', chemin ? [...entrees, creer(chemin)] : entrees)
  message(dit, ['Annuler', tenter(() => appeler('dossiers.ranger', avant.toReversed()))])
}
async function ranger(entree, titre, celui) {
  const { tous, crees } = await lireRanges(), actuel = tous.find(celui)?.dossier ?? ''
  const nom = await choisirDossier({ titre: `Ranger « ${titre} »`, actuel, noms: nomsDe(tous, crees) })
  if (nom !== null && nom !== actuel) await deplacer([{ ...entree, nom }], nom)
}

async function dupliquer(d) {
  const titre = await saisir({ titre: `Dupliquer ce ${GENRES[d.outil]}`, libelle: `Nom du nouveau ${GENRES[d.outil]}`, valeur: `${d.titre} (copie)`, oui: 'Dupliquer' })
  if (!titre) return
  await ouvrir(await appeler('documents.dupliquer', d.id, titre))
}

async function supprimer(d) {
  const oui = await confirmer({ titre: `Supprimer « ${d.titre} »`, texte: d.outil === 'pdf' ? 'Le PDF, ses versions gardées et les copies de ses pages vont à la corbeille. Videz-la pour les effacer vraiment.' : d.exports ? 'Le document et son PDF vont à la corbeille. Ils peuvent encore en être ressortis.' : 'Le document va à la corbeille. Il peut encore en être ressorti.', oui: 'Supprimer', danger: true })
  if (!oui) return
  await appeler('documents.supprimer', d.id)
  message(`« ${d.titre} » est à la corbeille`)
}

/** Les versions gardées : chaque PDF fait, et ce qui était là avant Claude. Les revoir, ou reprendre leur contenu. */
export async function versions(d) {
  const liste = await appeler('documents.versions', d.id)
  const f = document.createElement('dialog')
  f.className = 'as-fenetre'
  poser(f, html`
    <div class="as-fenetre__barre"><p class="as-fenetre__chemin">${d.titre}</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <div class="as-fenetre__corps">
      <h2 class="as-titre as-titre--section-ecran">Versions gardées</h2>
      <p>Chaque PDF est gardé tel qu’il a été envoyé, avec le contenu qui a servi à le faire. Quand Claude modifie un document, la version d’avant est gardée aussi.</p>
      <ul class="et-liste">${liste.map((v) => html`
        <li class="et-ligne"><div><b>${quand(v.date)}</b><br><small>${v.nom}</small></div>
          <div class="et-ligne__actions">${v.rang !== undefined && html`<button class="et-lien" type="button" data-faire="voir" data-rang="${v.rang}">Voir le PDF</button>`}<button class="et-lien et-lien--doux" type="button" data-faire="reprendre" data-rang="${v.rang}" data-copie="${v.copie}">Reprendre ce contenu</button></div></li>`)}
      </ul>
    </div>`)
  document.body.append(f)
  f.addEventListener('close', () => f.remove())
  f.addEventListener('click', (e) => { if (e.target === f) f.close() })
  boutons(f, {
    fermer: () => f.close(),
    voir: tenter((b) => appeler('documents.ouvrirPdf', d.id, +b.dataset.rang)),
    reprendre: tenter(async (b) => {
      f.close()
      if (!await confirmer({ titre: 'Reprendre ce contenu', texte: 'Le document revient à ce qu’il était à cette date. Son contenu actuel reste dans l’historique du dossier.', oui: 'Reprendre' })) return
      await appeler('documents.reprendre', d.id, b.dataset.copie || +b.dataset.rang)
      message('Contenu repris')
    }),
  })
  f.showModal()
  $('.as-fenetre__fermer', f).focus()
}
