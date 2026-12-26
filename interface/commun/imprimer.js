// La fenêtre « Imprimer », la même partout : quelle imprimante, combien, quelles pages. Dans le coffre, elle parle au gardien ;
// ailleurs, au processus principal.

import { message, montrer, tenter } from './dialogue.js'
import { $, boutons, html, poser } from './html.js'

const HABITUDE = 'imprimer'
const retenu = () => { try { return JSON.parse(localStorage.getItem(HABITUDE)) ?? {} } catch { return {} } }

/** Par le processus principal : la fenêtre du coffre n'en a pas le droit, et passe la sienne (`voie`). */
const voieOrdinaire = async () => { const { appeler } = await import('./api.js'); return { lister: () => appeler('impression.imprimantes'), capacites: (nom) => appeler('impression.capacites', nom), envoyer: (quoi, o) => appeler('impression.envoyer', quoi, o) } }

/**
 * @param {{ nom: string, [quoi]: any }} quoi  ce qu'on imprime ; `nom` est dit en haut. Le reste dit où le prendre : `octets`, `fichier`, ou `fenetre`, la feuille à l'écran
 * @param {{ reelle?: boolean, pages?: number, dit?: string, voie?: object, prudent?: boolean }} o
 *   `reelle` : à sa taille exacte d'abord (une adresse dans la fenêtre d'une enveloppe) ; `pages` : combien il en a ; `dit` : ce qu'il faut savoir avant ; `prudent` : voir `montrer`
 * @returns {Promise<boolean>}  vrai si c'est parti
 */
export async function imprimer(quoi, { reelle = true, pages = 0, dit = '', voie = null, prudent = false } = {}) {
  const v = voie ?? await voieOrdinaire(), avant = retenu()
  const d = document.createElement('dialog')
  d.className = 'as-fenetre et-question'
  d.setAttribute('aria-labelledby', 'imp-titre')
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">imprimer</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <form class="as-fenetre__corps"><h2 id="imp-titre" class="as-titre as-titre--section-ecran">Imprimer</h2><p>${quoi.nom}</p><div id="imp-corps"><p class="et-vide" role="status">Recherche des imprimantes…</p></div></form>`)
  document.body.append(d)
  const corps = $('#imp-corps', d), f = $('form', d)
  let parti = false, liste = []

  async function chercher() {
    liste = await v.lister()
    if (!d.isConnected) return
    if (!liste.length) {
      poser(corps, html`<p><b>Aucune imprimante sur cet ordinateur.</b> Allumez-la, ou ajoutez-la dans les réglages du système, à la rubrique Imprimantes.</p>
        <div class="et-question__choix"><button class="as-bouton" type="button" data-faire="chercher">Chercher encore</button><button class="as-bouton as-bouton--ouvert" type="button" data-faire="fermer">Fermer</button></div>`)
      return
    }
    const choisie = liste.find((i) => i.nom === avant.imprimante) ?? liste.find((i) => i.defaut) ?? liste[0]
    poser(corps, html`<div class="et-grille" style="margin-top:var(--px-3)">
        <label class="as-champ et-4"><span class="as-champ__libelle">Imprimante</span><select class="as-champ__saisie" name="imprimante">${liste.map((i) => html`<option value="${i.nom}" ${i === choisie ? 'selected' : ''}>${i.titre}</option>`)}</select></label>
        <label class="as-champ et-2"><span class="as-champ__libelle">Exemplaires</span><input class="as-champ__saisie" type="number" name="exemplaires" min="1" max="99" value="1" required></label>
        <label class="as-champ et-3"><span class="as-champ__libelle">Pages <small>${pages > 1 ? `toutes, de 1 à ${pages}` : 'toutes'}</small></span><input class="as-champ__saisie" name="pages" placeholder="1-3, 5" autocomplete="off" ${pages === 1 ? 'disabled' : ''}></label>
        <label class="as-champ et-3"><span class="as-champ__libelle">Taille</span><select class="as-champ__saisie" name="taille"><option value="reelle" ${reelle ? 'selected' : ''}>Réelle, 100 %</option><option value="ajuster" ${reelle ? '' : 'selected'}>Ajustée à la feuille</option></select></label>
      </div>
      <div id="imp-plus" style="margin-top:var(--px-3)"></div><p class="as-champ__aide" id="imp-dit" role="status">${dit}</p>
      <div class="et-question__choix"><button class="as-bouton" type="submit">Imprimer</button><button class="as-bouton as-bouton--ouvert" type="button" data-faire="fermer">Annuler</button></div>`)
    if (!prudent) f.imprimante.focus()
    await savoirFaire()
  }
  /** Des deux côtés, en noir : seulement si cette imprimante sait le faire. */
  async function savoirFaire() {
    const nom = f.imprimante.value, i = liste.find((x) => x.nom === nom)
    $('#imp-dit', d).textContent = i.arretee ? 'Cette imprimante est en pause : le document attendra qu’elle reparte.' : dit
    const c = await v.capacites(nom)
    if (!d.isConnected || f.imprimante?.value !== nom) return
    poser($('#imp-plus', d), html`${c.deuxCotes && html`<label class="as-case" style="font-size:14.5px"><input type="checkbox" name="deuxCotes" ${avant.deuxCotes ? 'checked' : ''}>Des deux côtés</label>`}${c.gris && html`<label class="as-case" style="font-size:14.5px"><input type="checkbox" name="gris" value="${c.gris}" ${avant.gris ? 'checked' : ''}>En noir seulement</label>`}`)
  }
  f.addEventListener('change', (e) => { if (e.target.name === 'imprimante') tenter(savoirFaire)() })
  f.addEventListener('submit', async (e) => {
    e.preventDefault()
    const b = $('[type=submit]', f), o = { imprimante: f.imprimante.value, exemplaires: +f.exemplaires.value, pages: f.pages.value.trim(), reelle: f.taille.value === 'reelle', deuxCotes: !!f.deuxCotes?.checked, gris: f.gris?.checked ? f.gris.value : null }
    b.disabled = true
    $('#imp-dit', d).textContent = 'Envoi à l’imprimante…'
    try {
      const { nom, ...source } = quoi
      if (typeof source.octets === 'function') source.octets = await source.octets()
      if (!source.octets && 'octets' in source) { d.close(); return }
      await v.envoyer(source, { ...o, titre: nom })
      try { localStorage.setItem(HABITUDE, JSON.stringify({ imprimante: o.imprimante, deuxCotes: o.deuxCotes, gris: !!o.gris })) } catch { /* rien n'en est gardé */ }
      parti = true
      d.close()
      message(`Envoyé à « ${liste.find((i) => i.nom === o.imprimante).titre} »`)
    } catch (x) { b.disabled = false; $('#imp-dit', d).textContent = x.message }
  })
  boutons(d, { fermer: () => d.close(), chercher: tenter(chercher) })
  d.addEventListener('click', (e) => { if (e.target === d) d.close() })
  // Elle peut se fermer pendant qu'on cherche encore les imprimantes.
  const fermee = new Promise((ok) => { d.addEventListener('close', () => { d.remove(); ok() }) })
  montrer(d, null, prudent)
  try { await chercher() } catch (x) { poser(corps, html`<p>${x.message}</p>`) }
  await fermee
  return parti
}
