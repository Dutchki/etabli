// La feuille de secours du coffre : 24 mots, en une page ou en deux moitiés, et comment s'en servir, avec Établi ou sans lui.

import { aujourdhui, imprimer, listeMots, page } from '../commun/feuille-secours.js'
import { html } from '../commun/html.js'
import { demander, gardien } from './liens.js'

export const mots24 = listeMots

/** `moities` : la clé entière, ou ses deux moitiés sur deux feuilles. */
export function feuilleDeSecours(moities) {
  const deux = moities.length > 1
  return imprimer(moities.map((mots, i) => page({
    titre: `Feuille de secours${deux ? `, moitié ${i + 1} sur 2` : ''}`, mots,
    dit: `${deux ? 'Cette moitié seule n’ouvre rien. Avec l’autre, elle ouvre' : 'Ces 24 mots ouvrent'} le coffre d’Établi, si la phrase est oubliée ou l’ordinateur perdu. Faite le ${aujourdhui()}.`,
    rubriques: [
      ['Où la garder', html`<p>${deux ? 'Les deux moitiés à deux endroits différents.' : 'Loin de l’ordinateur, avec vos papiers importants.'} Ni photo, ni scan, ni e-mail. Qui a ${deux ? 'les deux moitiés' : 'cette feuille'} et une copie du coffre peut tout lire.</p>`],
      ['S’en servir', html`<p>Dans Établi : Coffre, « Phrase oubliée », puis tapez les 24 mots${deux ? ' de chaque moitié' : ''}. Les quatre premières lettres de chaque mot suffisent.</p>
        ${!deux && html`<p>Sans Établi, avec l’outil libre <code>age</code> (age-encryption.org), dans le dossier <code>Coffre</code> :</p><pre>age -d documents/NOM.age | tar x</pre><p>Il demande un mot de passe : les 24 mots, en minuscules, avec un tiret entre deux. Le QR code les contient ainsi.</p>`}`],
    ],
    pied: 'Si cette feuille est perdue ou a été vue : dans Établi, Coffre, Sécurité, « Changer la clé ». Elle n’ouvrira plus rien, sauf les sauvegardes d’avant.',
  })), () => demander('imprimer'))
}
export const marquerFaite = () => gardien('feuilleFaite')
