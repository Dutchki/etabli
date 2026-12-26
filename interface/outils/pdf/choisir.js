// « Prendre dans Établi » : les courriers, les CV et les fichiers qui peuvent entrer dans ce PDF.

import { appeler, quand } from '../../commun/api.js'
import { tenter } from '../../commun/dialogue.js'
import { $, $$, boutons, html, pluriel, poser } from '../../commun/html.js'
import { cherche, sansAccents } from '../../commun/texte.js'

const RANGS = { courriers: 0, cv: 1, textes: 2, joint: 3, pdf: 4, fichier: 5 }
const TITRES = { courriers: 'Courriers', cv: 'CV', textes: 'Textes', joint: 'Joints aux candidatures', pdf: 'PDF', fichier: 'Fichiers' }

/**
 * Ce qu'on coche d'avance pour une candidature : son dernier courrier, puis le CV du dernier dossier envoyé
 * (à défaut, le seul CV qui a un PDF).
 */
export function preselection(liste, candidature, dernierCv = null) {
  if (!candidature) return []
  const prets = liste.filter((x) => x.date), recent = (a, b) => (a.date < b.date ? 1 : -1)
  const courrier = prets.filter((x) => x.genre === 'courriers' && x.candidature === candidature).sort(recent)[0]
  const cvs = prets.filter((x) => x.genre === 'cv').sort(recent)
  return [courrier, cvs.find((x) => x.id === dernierCv) ?? (cvs.length === 1 ? cvs[0] : null)].filter(Boolean)
}

/** @returns {Promise<object[]>}  ce qui a été coché, dans l'ordre d'un dossier : la lettre, le CV, le reste */
export async function choisir({ moi = '', candidature = null, dernierCv = null } = {}) {
  const liste = await appeler('pdf.disponibles', moi)
  const cle = (x) => `${x.quoi} ${x.id}`, coches = new Set(preselection(liste, candidature?.id, dernierCv).map(cle))
  return new Promise((repondre) => {
    let reponse = []
    const d = document.createElement('dialog')
    d.className = 'as-fenetre et-fenetre-large et-prendre'
    d.setAttribute('aria-labelledby', 'pd-prendre-titre')
    poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">${candidature?.org ?? 'dans Établi'}</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
      <div class="as-fenetre__corps"><h2 id="pd-prendre-titre" class="as-titre as-titre--section-ecran">Que mettre dans ce PDF</h2>
        <label class="as-masque" for="pd-q">Chercher</label><input class="as-champ__saisie" id="pd-q" type="search" placeholder="Une entreprise, un CV, un fichier…">
        <div id="pd-liste"></div>
        <div class="et-question__choix"><button class="as-bouton" type="button" data-faire="prendre" id="pd-ok"></button><button class="et-lien et-lien--doux" type="button" data-faire="ailleurs">Des fichiers de l’ordinateur</button></div></div>`)
    document.body.append(d)
    const q = $('#pd-q', d)

    const ligne = (x) => html`<li><label><input type="checkbox" data-cle="${cle(x)}" ${coches.has(cle(x)) ? 'checked' : ''} ${x.date ? '' : 'disabled'}>
      <span><b>${x.nom}</b><small>${[x.detail, x.genre === 'joint' && x.org].filter(Boolean).join(' · ')}</small>
        ${!x.date ? html`<small class="pd-refaire">Pas encore de PDF. <button class="et-lien" type="button" data-faire="voir" data-id="${x.id}" data-genre="${x.genre}">Ouvrez-le</button> et enregistrez-le en PDF.</small>`
          : x.perime && html`<small class="pd-refaire">Modifié depuis son PDF. <button class="et-lien" type="button" data-faire="voir" data-id="${x.id}" data-genre="${x.genre}">Ouvrez-le</button> et refaites son PDF.</small>`}</span>
      <small>${x.date ? quand(x.date, { heure: false }) : ''}</small></label></li>`
    function rendre() {
      const vus = liste.filter((x) => cherche(sansAccents(`${x.nom} ${x.detail} ${x.org}`), q.value))
      const groupes = []
      const pris = new Set()
      if (candidature) { const l = vus.filter((x) => x.candidature === candidature.id); l.forEach((x) => pris.add(x)); groupes.push([candidature.org, l]) }
      for (const g of Object.keys(RANGS)) groupes.push([TITRES[g], vus.filter((x) => x.genre === g && !pris.has(x))])
      const garnis = groupes.filter(([, l]) => l.length)
      poser($('#pd-liste', d), garnis.length ? html`${garnis.map(([titre, l]) => html`<h3 class="et-genre" style="font-family:var(--font-texte)">${titre}</h3><ul class="et-liste">${l.slice(0, q.value.trim() ? 60 : 12).map(ligne)}</ul>${l.length > 12 && !q.value.trim() && html`<p class="et-vide" style="padding:var(--px-2) 0">${l.length - 12} de plus : cherchez par mot.</p>`}`)}`
        : html`<p class="et-vide">${liste.length ? 'Rien ne correspond.' : 'Rien pour l’instant : les PDF de vos courriers et de vos CV apparaîtront ici.'}</p>`)
      compter()
    }
    const compter = () => { const b = $('#pd-ok', d); b.disabled = !coches.size; b.textContent = coches.size ? `Ajouter ${pluriel(coches.size, 'document')}` : 'Rien de coché' }
    q.addEventListener('input', rendre)
    d.addEventListener('change', (e) => { const c = e.target.dataset.cle; if (!c) return; e.target.checked ? coches.add(c) : coches.delete(c); compter() })
    boutons(d, {
      fermer: () => d.close(),
      voir: tenter(async (b) => { d.close(); await appeler('documents.ouvrir', b.dataset.genre, { id: b.dataset.id }) }),
      ailleurs: () => { reponse = null; d.close() },
      prendre: () => { reponse = liste.filter((x) => coches.has(cle(x))).sort((a, b) => RANGS[a.genre] - RANGS[b.genre]); d.close() },
    })
    d.addEventListener('click', (e) => { if (e.target === d) d.close() })
    d.addEventListener('close', () => { d.remove(); repondre(reponse) })
    rendre()
    d.showModal()
    if (!$$('input:checked', d).length) q.focus()
  })
}
