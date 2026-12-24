// La feuille de secours : 24 mots, un QR code, et comment s'en servir, avec Établi ou sans lui. Rien n'en est enregistré.

import { $, html, brut, poser } from '../commun/html.js'
import { dessiner } from '../outils/cv/qr.js'
import { demander, gardien } from './liens.js'

export const mots24 = (mots) => html`<ol class="co-mots">${mots.split('-').map((m, i) => html`<li data-n="${i + 1}">${m}</li>`)}</ol>`

const cle = (mots) => html`<div class="fe-cle"><ol>${mots.split('-').map((m, i) => html`<li data-n="${i + 1}">${m}</li>`)}</ol>${brut(dessiner(mots))}</div>`

/** `moities` : la clé entière, ou ses deux moitiés sur deux feuilles. */
export async function feuilleDeSecours(moities) {
  const date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }), deux = moities.length > 1
  const zone = $('#feuille')
  poser(zone, html`${moities.map((mots, i) => html`<section class="fe-page" data-theme="jour">
    <h1>Feuille de secours${deux ? `, moitié ${i + 1} sur 2` : ''}</h1>
    <p>${deux ? 'Cette moitié seule n’ouvre rien. Avec l’autre, elle ouvre' : 'Ces 24 mots ouvrent'} le coffre d’Établi, si la phrase est oubliée ou l’ordinateur perdu. Faite le ${date}.</p>
    ${cle(mots)}
    <div><h2>Où la garder</h2><p>${deux ? 'Les deux moitiés à deux endroits différents.' : 'Loin de l’ordinateur, avec vos papiers importants.'} Ni photo, ni scan, ni e-mail. Qui a ${deux ? 'les deux moitiés' : 'cette feuille'} et une copie du coffre peut tout lire.</p></div>
    <div><h2>S’en servir</h2><p>Dans Établi : Coffre, « Phrase oubliée », puis tapez les 24 mots${deux ? ' de chaque moitié' : ''}. Les quatre premières lettres de chaque mot suffisent.</p>
      ${!deux && html`<p>Sans Établi, avec l’outil libre <code>age</code> (age-encryption.org), dans le dossier <code>Coffre</code> :<br><code>age -d documents/NOM.age | tar x</code><br>Il demande un mot de passe : les 24 mots, en minuscules, avec un tiret entre deux. Le QR code les contient ainsi.</p>`}</div>
    <p class="fe-pied">Si cette feuille est perdue ou a été vue : dans Établi, Coffre, Sécurité, « Changer la clé ». Elle n’ouvrira plus rien, sauf les sauvegardes d’avant.</p></section>`)}`)
  await document.fonts.ready
  try { return await demander('imprimer') } finally { zone.replaceChildren() }
}
export const marquerFaite = () => gardien('feuilleFaite')
