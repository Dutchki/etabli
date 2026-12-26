// L'atelier PDF, quand il est dans la fenêtre du coffre. Il n'écrit nulle part : ce qui est posé sur les pages, et le PDF fini, vont à
// la fenêtre qui l'entoure, qui les chiffre. Il n'a que deux sorties, « Enregistrer » et « Imprimer », et c'est elle qui demande où.

import { appeler } from '../../commun/api.js'
import { Atelier } from '../../commun/atelier.js'
import { $, attendre } from '../../commun/html.js'

export class AtelierCoffre extends Atelier {
  constructor(...a) {
    super(...a)
    // Chaque enregistrement récrit la liste chiffrée du coffre : un peu moins souvent qu'ailleurs. Au verrouillage, il est immédiat.
    this.bientot = attendre(() => this.enregistrer(), 1500)
    // La personne est là : le coffre ne se verrouille pas sous sa main.
    let vu = 0
    for (const quoi of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(quoi, () => { if (Date.now() - vu > 5000) { vu = Date.now(); appeler('coffre.activite') } }, { passive: true })
  }
  /** La fenêtre du coffre sait s'il reste quelque chose à ranger : elle le dira si un verrouillage l'a perdu. */
  signaler() { if (this.change !== this.dit) { this.dit = this.change; appeler('coffre.reste', this.change) } }
  touche() { super.touche(); this.signaler() }
  enregistrer() { const t = super.enregistrer(); t.finally(() => this.signaler()); return t }

  /** Où l'enregistrer se choisit à chaque fois : « Enregistrer sous » dirait deux fois la même chose. */
  poserSorties() { super.poserSorties(); $('[data-sortie=enregistrerSous]').remove() }
  suivre() {} // un exemplaire suivi se fait depuis la fiche du document
  async sortir(action) { const p = await this.preparer(); if (p) await appeler(action, { nom: this.sorties.nom(), octets: p.faits, pages: this.sorties.pages(), reelle: this.sorties.reelle() }) }
  enPdf() { return this.sortir('coffre.enregistrer') }
  enregistrerSous() { return this.enPdf() }
  imprimer() { return this.sortir('coffre.imprimer') }
}
