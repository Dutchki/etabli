// Choisir ce qui entre dans un PDF de l'atelier du coffre : des papiers du coffre, ou des documents d'Établi. C'est la fenêtre du
// coffre qui montre ces listes, et non l'atelier : il ne reçoit que ce qu'on a coché.

import { lisible } from '../commun/chemins.js'
import { montrer, tenter } from '../commun/dialogue.js'
import { $, attendre, boutons, html, pluriel, poser } from '../commun/html.js'
import { cherche, sansAccents } from '../commun/texte.js'
import { titreDuGenre } from './genres.js'
import { demander, gardien, le, pourPdf } from './liens.js'

const MONTRES = 40
/** Les documents d'Établi qui ont un PDF à jour ou un fichier : [{ cle, nom, detail, date, prendre }]. */
const dEtabli = async () => (await demander('disponibles')).filter((x) => x.date).map((x) => ({
  cle: `${x.quoi} ${x.id}`, nom: x.nom, detail: [x.detail, x.org].filter(Boolean).join(' · '), date: x.date,
  prendre: async () => { const { nom, octets } = await demander('prendre', { quoi: x.quoi, id: x.id, candidature: x.candidature }); return { nom, octets, type: '' } },
}))
/** Les papiers du coffre, ceux dont un mot correspond compris. */
const duCoffre = async (demande) => (await gardien('lister', { demande })).filter((d) => pourPdf(d) && !d.manque).map((d) => ({
  cle: d.id, nom: d.nom, detail: [titreDuGenre(d.genre), d.dossier && lisible(d.dossier)].filter(Boolean).join(' · '), date: d.modifie,
  prendre: async () => { const { nom, octets, type } = await gardien('lire', d.id); return { nom, octets, type, de: { coffre: d.id } } },
}))

/**
 * @param {'coffre' | 'etabli'} ou
 * @returns {Promise<{ nom: string, octets: Uint8Array, type: string, de?: object }[]>}  dans l'ordre où ils ont été cochés
 */
export async function choisirPapiers(ou) {
  const tous = ou === 'etabli' ? await dEtabli() : null, coches = new Map()
  let liste = tous ?? await duCoffre('')
  return new Promise((repondre, echouer) => {
    const d = document.createElement('dialog')
    d.className = 'as-fenetre et-fenetre-large et-prendre'
    d.setAttribute('aria-labelledby', 'co-prendre')
    poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
      <div class="as-fenetre__corps"><h2 id="co-prendre" class="as-titre as-titre--section-ecran">${tous ? 'Prendre dans Établi' : 'Prendre dans le coffre'}</h2>
        <label class="as-masque" for="co-q">Chercher</label><input class="as-champ__saisie" id="co-q" type="search" autocomplete="off" placeholder="${tous ? 'Une entreprise, un CV, un fichier…' : 'Un nom, un mot du document…'}">
        <div id="co-papiers"></div>
        <div class="et-question__choix"><button class="as-bouton" type="button" data-faire="prendre" id="co-ok"></button></div></div>`)
    document.body.append(d)
    const q = $('#co-q', d)
    const compter = () => { const b = $('#co-ok', d); b.disabled = !coches.size; b.textContent = coches.size ? `Ajouter ${pluriel(coches.size, 'document')}` : 'Rien de coché' }
    function rendre() {
      poser($('#co-papiers', d), liste.length ? html`<ul class="et-liste">${liste.slice(0, MONTRES).map((x) => html`<li><label><input type="checkbox" data-cle="${x.cle}" ${coches.has(x.cle) ? 'checked' : ''}><span><b>${x.nom}</b><small>${x.detail}</small></span><small>${le(x.date)}</small></label></li>`)}</ul>${liste.length > MONTRES && html`<p class="et-vide">${liste.length - MONTRES} de plus : cherchez par mot.</p>`}` : html`<p class="et-vide">${q.value.trim() ? 'Rien ne correspond.' : tous ? 'Rien pour l’instant : les PDF de vos courriers et de vos CV apparaîtront ici.' : 'Le coffre n’a encore ni PDF ni photo.'}</p>`)
      compter()
    }
    let tour = 0
    q.addEventListener('input', attendre(tenter(async () => {
      const moi = ++tour, l = tous ? tous.filter((x) => cherche(sansAccents(`${x.nom} ${x.detail}`), q.value)) : await duCoffre(q.value)
      if (moi === tour) { liste = l; rendre() }
    }), 120))
    d.addEventListener('change', (e) => { const c = e.target.dataset.cle; if (!c) return; if (e.target.checked) coches.set(c, liste.find((x) => x.cle === c)); else coches.delete(c); compter() })
    let pris = []
    boutons(d, { fermer: () => d.close(), prendre: () => { pris = [...coches.values()]; d.close() } })
    d.addEventListener('click', (e) => { if (e.target === d) d.close() })
    d.addEventListener('close', () => { d.remove(); Promise.all(pris.map((x) => x.prendre())).then(repondre, echouer) })
    rendre()
    montrer(d, null, true)
  })
}
