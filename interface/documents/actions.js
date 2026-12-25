// Ce qu'on peut faire d'un document, partout où il apparaît : accueil, recherche, liste, fiche d'une candidature.

import { appeler, quand } from '../commun/api.js'
import { confirmer, message, saisir, tenter } from '../commun/dialogue.js'
import { choisirDossier, nomsDe } from '../commun/dossiers.js'
import { $, boutons, html, pluriel, poser } from '../commun/html.js'
import { sansAccents } from '../outils/candidatures/modele.js'
import { dossierDuDocument, dossierDuFichier } from './rangement.js'

export const GENRES = { courriers: 'Courrier', cv: 'CV', pdf: 'PDF' }

export const ouvrir = tenter((d) => appeler('documents.ouvrir', d.outil, { id: d.id }))
export const nouveau = tenter((outil, params = {}) => appeler('documents.ouvrir', outil, { nouveau: 1, ...params }))

export async function nouveauCV() {
  const { choisirModele } = await import('../outils/cv/choisir.js')
  const base = await choisirModele()
  if (base) nouveau('cv', { base })
}

/** `dossier` : son nom, s'il faut le dire ; `glisse` : de quoi le reconnaître quand on le glisse sur un dossier. */
export const ligne = (d, { date = true, dossier = '', glisse = null } = {}) => html`
  <li class="et-ligne" data-doc="${d.id}" ${glisse && html`draggable="true" data-glisse="${glisse}"`}>
    <button class="et-ligne__texte" type="button" data-faire="ouvrir"><b>${d.titre}</b><span><span class="et-genre" style="display:inline">${GENRES[d.outil]}</span>${d.par === 'claude' && ' · par Claude, à relire'}${d.sousTitre && ` · ${d.sousTitre}`}${dossier && ` · dans ${dossier}`}</span></button>
    <div class="et-ligne__actions">
      ${date && html`<span class="et-ligne__date">${quand(d.modifie, { heure: false })}</span>`}
      <button class="et-lien" type="button" data-faire="pdf" ${d.pdf ? html`title="Ouvrir le PDF, fait ${quand(d.pdf.date)}"` : html`style="visibility:hidden"`}>PDF</button>
      <details class="et-menu"><summary class="et-lien et-lien--doux">Plus</summary><div class="et-menu__volet">
        <button type="button" data-faire="montrer">Montrer le fichier<small>Là où il est, sur l’ordinateur</small></button>
        <button type="button" data-faire="ranger">Ranger dans un dossier</button>
        ${d.outil === 'courriers' && html`<button type="button" data-faire="repartir">Repartir de ce courrier<small>Le même texte, pour quelqu’un d’autre</small></button>`}
        ${d.outil === 'cv' && html`<button type="button" data-faire="dupliquer">Dupliquer<small>Pour une autre version de ce CV</small></button>`}
        ${d.outil === 'pdf' && html`<button type="button" data-faire="dupliquer">Dupliquer<small>Le même dossier, pour quelqu’un d’autre</small></button>`}
        <button type="button" data-faire="exemplaire" ${d.pdf ? '' : 'disabled'}>En faire un exemplaire suivi<small>${d.pdf ? 'Avec sa référence : le coffre retient à qui il est' : 'Faites d’abord son PDF'}</small></button>
        <button type="button" data-faire="versions" ${d.exports || d.copies ? '' : 'disabled'}>Versions gardées<small>${[d.exports && `${d.exports} PDF`, d.copies && pluriel(d.copies, 'autre version', 'autres versions')].filter(Boolean).join(', ') || 'Une à chaque PDF'}</small></button>
        <hr>
        <button type="button" data-faire="supprimer">Supprimer<small>${d.outil === 'pdf' ? 'Le PDF et les copies de ses pages vont à la corbeille' : 'Le document et ses PDF vont à la corbeille'}</small></button>
      </div></details>
    </div>
  </li>`

/** Branche les boutons d'une zone qui contient des lignes. `trouver` rend le document d'un identifiant. */
export function brancher(racine, trouver) {
  const pour = (action) => tenter(async (b) => { const d = trouver(b.closest('[data-doc]').dataset.doc); if (d) await action(d) })
  boutons(racine, {
    ouvrir: pour(ouvrir),
    pdf: pour((d) => appeler('documents.ouvrirPdf', d.id)),
    montrer: pour((d) => appeler('documents.montrer', d.id)),
    ranger: pour((d) => ranger({ sorte: 'documents', id: d.id }, d.titre, (x) => x.doc?.id === d.id)),
    repartir: pour((d) => nouveau('courriers', { modele: d.id })),
    exemplaire: pour((d) => appeler('coffre.exemplaire', d.id)),
    dupliquer: pour(dupliquer),
    versions: pour(versions),
    supprimer: pour(supprimer),
  })
}

// ---------- les dossiers ----------
/** Tout ce qui se range, chacun avec son dossier, le plus récent d'abord : { tous: [{ cle, genre, nom, date, dossier, recherche, doc | fichier }], rangement }. */
export async function lireRanges() {
  const [docs, fichiers, rangement, suivi] = await Promise.all(['documents.lister', 'fichiers.lister', 'dossiers.lire', 'candidatures.lire'].map((a) => appeler(a)))
  const orgs = new Map(suivi.candidatures.map((c) => [c.id, c.org]))
  const tous = [
    ...docs.map((d) => ({ cle: `document/${d.id}`, genre: d.outil, nom: d.titre, date: d.modifie, dossier: dossierDuDocument(d, rangement, orgs), recherche: d.recherche, doc: d })),
    ...fichiers.map((f) => ({ cle: `fichier/${f.relatif}`, genre: 'fichiers', nom: f.nom, date: f.date, dossier: dossierDuFichier(f, rangement), recherche: sansAccents(`${f.nom} ${f.groupe}`), fichier: f })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  return { tous, rangement }
}
/** Écrit un rangement, le dit, et permet d'y revenir. */
export async function deplacer(entrees, nom, dit = nom ? `Rangé dans « ${nom} »` : 'Sorti de son dossier') {
  const avant = await appeler('dossiers.ranger', entrees)
  message(dit, ['Annuler', tenter(() => appeler('dossiers.ranger', avant))])
}
async function ranger(entree, titre, celui) {
  const { tous } = await lireRanges(), actuel = tous.find(celui)?.dossier ?? ''
  const nom = await choisirDossier({ titre: `Ranger « ${titre} »`, actuel, noms: nomsDe(tous) })
  if (nom !== null && nom !== actuel) await deplacer([{ ...entree, nom }], nom)
}
export const rangerFichier = (relatif) => ranger({ sorte: 'fichiers', id: relatif }, relatif.split('/').at(-1), (x) => x.fichier?.relatif === relatif)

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
