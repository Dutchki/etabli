// Ce que partagent les fenêtres d'un document : l'enregistrement tout seul, le PDF, la fermeture propre.

import { appeler, sur } from './api.js'
import { message } from './dialogue.js'
import { $$, attendre } from './html.js'

/**
 * @param {string} outil  « courriers » ou « cv »
 * @param {() => { titre: string, sousTitre: string, nomFichier: string, donnees: object, candidature?: string }} contenu
 */
export class Atelier {
  constructor(outil, contenu, { id = null, surEtat = () => {} } = {}) {
    Object.assign(this, { outil, contenu, id, surEtat })
    this.change = false
    this.tour = Promise.resolve()
    this.bientot = attendre(() => this.enregistrer(), 700)
    sur('avant-fermeture', async () => { try { document.activeElement?.blur?.(); await this.enregistrer() } finally { appeler('fenetre.prete') } })
    document.addEventListener('click', (e) => { for (const m of $$('details.et-menu[open]')) if (!m.contains(e.target) || e.target.closest('.et-menu__volet button')) m.open = false })
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const m of $$('details.et-menu[open]')) m.open = false })
  }

  /** Quelque chose a changé : on enregistre dans un instant. */
  touche() {
    this.change = true
    this.surEtat('')
    this.bientot()
  }

  /** Un document neuf n'a de fichier qu'à partir de son premier changement. */
  enregistrer() {
    this.bientot.annuler()
    if (!this.change) return this.tour
    this.change = false
    this.tour = this.tour.catch(() => {}).then(async () => {
      try {
        if (this.id) await appeler('documents.ecrire', this.id, this.contenu())
        else {
          this.id = (await appeler('documents.creer', this.outil, this.contenu())).id
          history.replaceState(null, '', `?id=${this.id}`)
        }
        const d = new Date()
        this.surEtat(`Enregistré à ${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`)
      } catch (e) {
        this.change = true
        this.surEtat(`Pas enregistré : ${e.message}`)
      }
    })
    return this.tour
  }

  /** Le PDF : rangé à côté du document, et gardé dans l'historique avec son contenu. */
  async pdf(nom, ...actions) {
    if (!this.id) this.change = true
    await this.enregistrer()
    if (!this.id) return null
    await document.fonts.ready
    const avant = document.title
    document.title = nom
    try {
      const r = await appeler('documents.pdf', this.id, nom)
      message(`${r.nom} est rangé`, ['Ouvrir', () => appeler('documents.ouvrirPdf', this.id)], ['Montrer', () => appeler('documents.montrer', this.id)], ...actions)
      return r
    } finally { document.title = avant }
  }
}

/** Le zoom de la feuille : à la largeur de la fenêtre, puis plus ou moins grand. */
export class Feuille {
  constructor({ scene, boite, echelle, feuille, zoom }) {
    Object.assign(this, { scene, boite, echelle, feuille, affichage: zoom })
    this.zoom = 1
    new ResizeObserver(() => this.caler()).observe(scene)
  }

  caler() {
    const l = this.feuille.offsetWidth, h = this.feuille.offsetHeight
    if (!l || !this.scene.clientWidth) return
    const s = getComputedStyle(this.scene)
    const place = this.scene.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)
    const k = Math.min(1.25, place / l) * this.zoom
    this.echelle.style.transform = `scale(${k})`
    this.boite.style.width = `${l * k}px`
    this.boite.style.height = `${h * k}px`
    if (this.affichage) this.affichage.textContent = `${Math.round(k * 100)} %`
  }

  changer(pas) { this.zoom = Math.min(2.5, Math.max(0.4, this.zoom + pas)); this.caler() }
}
