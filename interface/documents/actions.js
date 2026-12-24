// Ce qu'on peut faire d'un document, partout où il apparaît : accueil, recherche, liste, fiche d'une candidature.

import { appeler, quand } from '../commun/api.js'
import { confirmer, message, saisir, tenter } from '../commun/dialogue.js'
import { $, boutons, html, poser } from '../commun/html.js'

export const GENRES = { courriers: 'Courrier', cv: 'CV' }

export const ouvrir = tenter((d) => appeler('documents.ouvrir', d.outil, { id: d.id }))
export const nouveau = tenter((outil, params = {}) => appeler('documents.ouvrir', outil, { nouveau: 1, ...params }))

export async function nouveauCV() {
  const { choisirModele } = await import('../outils/cv/choisir.js')
  const base = await choisirModele()
  if (base) nouveau('cv', { base })
}

export const ligne = (d, { date = true } = {}) => html`
  <li class="et-ligne" data-doc="${d.id}">
    <button class="et-ligne__texte" type="button" data-faire="ouvrir"><b>${d.titre}</b><span><span class="et-genre" style="display:inline">${GENRES[d.outil]}</span>${d.sousTitre && ` · ${d.sousTitre}`}</span></button>
    <div class="et-ligne__actions">
      ${date && html`<span class="et-ligne__date">${quand(d.modifie, { heure: false })}</span>`}
      <button class="et-lien" type="button" data-faire="pdf" ${d.pdf ? html`title="Ouvrir le PDF, fait ${quand(d.pdf.date)}"` : html`style="visibility:hidden"`}>PDF</button>
      <details class="et-menu"><summary class="et-lien et-lien--doux">Plus</summary><div class="et-menu__volet">
        <button type="button" data-faire="montrer">Montrer dans le dossier</button>
        ${d.outil === 'courriers' && html`<button type="button" data-faire="repartir">Repartir de ce courrier<small>Le même texte, pour quelqu’un d’autre</small></button>`}
        ${d.outil === 'cv' && html`<button type="button" data-faire="dupliquer">Dupliquer<small>Pour une autre version de ce CV</small></button>`}
        <button type="button" data-faire="versions" ${d.exports ? '' : 'disabled'}>PDF déjà faits<small>${d.exports ? `${d.exports} gardé${d.exports > 1 ? 's' : ''}, avec leur contenu` : 'Aucun pour l’instant'}</small></button>
        <hr>
        <button type="button" data-faire="supprimer">Supprimer<small>Le document et ses PDF vont à la corbeille</small></button>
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
    repartir: pour((d) => nouveau('courriers', { modele: d.id })),
    dupliquer: pour(dupliquer),
    versions: pour(versions),
    supprimer: pour(supprimer),
  })
}

async function dupliquer(d) {
  const titre = await saisir({ titre: 'Dupliquer ce CV', libelle: 'Nom du nouveau CV', valeur: `${d.titre} (copie)`, oui: 'Dupliquer' })
  if (!titre) return
  const n = await appeler('documents.dupliquer', d.id, titre)
  await ouvrir({ id: n.id, outil: 'cv' })
}

async function supprimer(d) {
  const oui = await confirmer({ titre: `Supprimer « ${d.titre} »`, texte: d.exports ? 'Le document et son PDF vont à la corbeille. Ils peuvent encore en être ressortis.' : 'Le document va à la corbeille. Il peut encore en être ressorti.', oui: 'Supprimer', danger: true })
  if (!oui) return
  await appeler('documents.supprimer', d.id)
  message(`« ${d.titre} » est à la corbeille`)
}

/** Les PDF déjà faits : les revoir, ou reprendre leur contenu. */
export async function versions(d, { apres } = {}) {
  const liste = await appeler('documents.versions', d.id)
  const f = document.createElement('dialog')
  f.className = 'as-fenetre'
  poser(f, html`
    <div class="as-fenetre__barre"><p class="as-fenetre__chemin">${d.titre}</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <div class="as-fenetre__corps">
      <h2 class="as-titre as-titre--section-ecran">PDF déjà faits</h2>
      <p>Chaque PDF est gardé tel qu’il a été envoyé, avec le contenu qui a servi à le faire.</p>
      <ul class="et-liste">${liste.map((v) => html`
        <li class="et-ligne"><div><b>${quand(v.date)}</b><br><small>${v.nom}</small></div>
          <div class="et-ligne__actions"><button class="et-lien" type="button" data-faire="voir" data-rang="${v.rang}">Voir le PDF</button><button class="et-lien et-lien--doux" type="button" data-faire="reprendre" data-rang="${v.rang}">Reprendre ce contenu</button></div></li>`)}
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
      if (!await confirmer({ titre: 'Reprendre ce contenu', texte: 'Le document revient à ce qu’il était quand ce PDF a été fait. Son contenu actuel reste dans l’historique du dossier.', oui: 'Reprendre' })) return
      const donnees = await appeler('documents.reprendre', d.id, +b.dataset.rang)
      message('Contenu repris')
      apres?.(donnees)
    }),
  })
  f.showModal()
  $('.as-fenetre__fermer', f).focus()
}
