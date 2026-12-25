// Ce que partagent les fenêtres d'un document : l'enregistrement tout seul, le PDF, la fermeture propre.

import { appeler, sur, taille } from './api.js'
import { message } from './dialogue.js'
import { fusionner } from './fusion.js'
import { $, $$, attendre, html, poser } from './html.js'

/**
 * @param {string} outil  « courriers », « cv » ou « pdf »
 * @param {() => { titre: string, sousTitre: string, nomFichier: string, donnees: object, candidature?: string }} contenu
 * @param {(donnees: object) => void} options.recevoir  affiche un contenu venu d'ailleurs : Claude a écrit dans ce document
 * @param {() => Promise<void>} [options.avant]  ce qui doit être rangé avant d'enregistrer
 */
export class Atelier {
  constructor(outil, contenu, { id = null, surEtat = () => {}, recevoir, avant } = {}) {
    Object.assign(this, { outil, contenu, id, surEtat, recevoir, avant })
    this.vu = null // le document tel qu'il était dans le dossier la dernière fois : { modifie, donnees }
    this.change = false
    this.tour = Promise.resolve()
    this.bientot = attendre(() => this.enregistrer(), 700)
    sur('documents', () => this.regarder().catch(() => {}))
    sur('avant-fermeture', async () => { try { document.activeElement?.blur?.(); await this.enregistrer() } finally { appeler('fenetre.prete') } })
    document.addEventListener('click', (e) => { for (const m of $$('details.et-menu[open]')) if (!m.contains(e.target) || e.target.closest('.et-menu__volet button')) m.open = false })
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const m of $$('details.et-menu[open]')) m.open = false })
    this.suivre()
  }

  /** « Exemplaire suivi », à côté du bouton : après le PDF, le coffre en fait un avec sa propre référence. Le choix reste d'une fois à l'autre. */
  suivre() {
    const bouton = $('.at-barre [data-faire=pdf]')
    if (!bouton) return
    const l = document.createElement('label'), garde = (v) => { try { if (v === undefined) return localStorage.getItem('exemplaire.suivi') === 'oui'; localStorage.setItem('exemplaire.suivi', v ? 'oui' : 'non') } catch { /* le navigateur n'en garde rien */ } return v }
    l.className = 'as-case at-suivi'
    l.title = 'Le PDF aura sa propre référence. Le coffre retient à qui il est.'
    poser(l, html`<input type="checkbox" id="suivi" ${garde() ? 'checked' : ''}>Exemplaire suivi`)
    bouton.before(l)
    this.suivi = $('input', l)
    this.suivi.addEventListener('change', () => garde(this.suivi.checked))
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
        await this.avant?.()
        if (this.id) await this.ecrire()
        else {
          const c = this.contenu(), doc = await appeler('documents.creer', this.outil, c)
          this.id = doc.id
          this.connaitre({ modifie: doc.modifie, donnees: c.donnees })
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

  connaitre({ modifie, donnees }) { this.vu = { modifie, donnees: structuredClone(donnees) } }

  async ecrire() {
    for (;;) {
      const c = this.contenu(), envoye = structuredClone(c.donnees)
      const r = await appeler('documents.ecrire', this.id, c, this.vu?.modifie)
      if (!r.conflit) return this.connaitre({ modifie: r.modifie, donnees: envoye })
      // Le document a changé ailleurs pendant qu'on tapait : on réunit les deux, et on recommence.
      const reuni = fusionner(this.vu.donnees, structuredClone(this.contenu().donnees), r.conflit.donnees)
      this.connaitre(r.conflit)
      this.afficher(reuni)
      message(`${r.conflit.par === 'claude' ? 'Claude a changé ce document' : 'Ce document a changé ailleurs'} en même temps que vous : les deux sont réunis. L’autre version est dans « Versions gardées ».`)
    }
  }

  /** Le dossier a changé : si c'est ce document, la fenêtre suit. */
  async regarder() {
    if (!this.id || !this.vu) return
    await this.tour
    const doc = await appeler('documents.lire', this.id)
    if (doc.modifie === this.vu.modifie) return
    if (this.change) return this.enregistrer() // une frappe attend : l'enregistrement réunira les deux
    const avant = structuredClone(this.contenu().donnees)
    this.connaitre(doc)
    this.afficher(doc.donnees)
    if (doc.par === 'claude') message('Claude a modifié ce document', ['Revenir à la version d’avant', () => { this.afficher(avant); this.touche() }])
  }

  /** Le curseur reste où il était, si sa case est toujours là. */
  afficher(donnees) {
    const a = document.activeElement, place = a?.selectionStart != null ? [a.selectionStart, a.selectionEnd] : null
    this.recevoir(donnees)
    if (place && a.isConnected) a.setSelectionRange(...place)
  }

  /** Le PDF : rangé à côté du document, et gardé dans l'historique avec son contenu. Ce qui est à l'écran, ou `faits`, déjà assemblé. */
  async pdf(nom, actions = [], faits = null) {
    if (!this.id) this.change = true
    await this.enregistrer()
    if (!this.id) return null
    await document.fonts.ready
    const avant = document.title
    document.title = nom
    try {
      const suivi = !!this.suivi?.checked, r = await appeler('documents.pdf', this.id, nom, this.contenu().donnees, { faits, suivi })
      message(`${r.nom} est rangé${faits ? ` (${taille(r.taille)})` : ''}${suivi ? '. Son exemplaire vous attend dans le coffre.' : ''}`, ['Ouvrir', () => appeler('documents.ouvrirPdf', this.id)], ['Montrer', () => appeler('documents.montrer', this.id)], ...actions)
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
