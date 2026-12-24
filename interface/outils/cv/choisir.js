// Un nouveau CV : d'un modèle, ou d'un CV déjà fait.

import { appeler, quand } from '../../commun/api.js'
import { boutons, html, poser } from '../../commun/html.js'
import { MODELES } from './donnees.js'

/** @returns {Promise<string | null>} la sorte de CV choisie ; un CV dupliqué s'ouvre tout seul */
export async function choisirModele() {
  const cvs = (await appeler('documents.lister')).filter((d) => d.outil === 'cv')
  return new Promise((repondre) => {
    let choix = null
    const d = document.createElement('dialog')
    d.className = 'as-fenetre'
    poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">nouveau CV</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
      <div class="as-fenetre__corps"><h2 class="as-titre as-titre--section-ecran">Un nouveau CV</h2>
        <ul class="et-liste">${MODELES.map((m) => html`<li class="et-ligne"><button class="et-ligne__texte" type="button" data-faire="modele" data-base="${m.base}"><b>${m.nom}</b><span style="white-space:normal">${m.detail}</span></button></li>`)}</ul>
        ${cvs.length > 0 && html`<h3 class="et-genre" style="font-family:var(--font-texte);margin-top:var(--px-4)">Ou à partir d’un CV déjà fait</h3>
          <ul class="et-liste">${cvs.map((c) => html`<li class="et-ligne"><button class="et-ligne__texte" type="button" data-faire="copie" data-id="${c.id}" data-titre="${c.titre}"><b>${c.titre}</b><span>${[c.sousTitre, quand(c.modifie, { heure: false })].filter(Boolean).join(' · ')}</span></button></li>`)}</ul>`}</div>`)
    document.body.append(d)
    boutons(d, {
      fermer: () => d.close(),
      modele: (b) => { choix = b.dataset.base; d.close() },
      copie: async (b) => { d.close(); const n = await appeler('documents.dupliquer', b.dataset.id, `${b.dataset.titre} (copie)`); appeler('documents.ouvrir', 'cv', { id: n.id }) },
    })
    d.addEventListener('click', (e) => { if (e.target === d) d.close() })
    d.addEventListener('close', () => { d.remove(); repondre(choix) })
    d.showModal()
  })
}
