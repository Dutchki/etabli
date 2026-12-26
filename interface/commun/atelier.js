// Ce que partagent les fenêtres d'un document : l'enregistrement tout seul, ses sorties (en PDF, ailleurs, à l'imprimante, dans
// l'atelier PDF), et la fermeture propre.

import { appeler, sur, taille } from './api.js'
import { message, tenter } from './dialogue.js'
import { fusionner } from './fusion.js'
import { $, attendre, html, poser } from './html.js'
import { refermer } from './menu.js'

/**
 * @param {string} outil  « textes », « courriers », « cv » ou « pdf »
 * @param {() => { titre: string, sousTitre: string, nomFichier: string, donnees: object, candidature?: string }} contenu
 * @param {(donnees: object) => void} options.recevoir  affiche un contenu venu d'ailleurs : Claude a écrit dans ce document
 * @param {() => Promise<void>} [options.avant]  ce qui doit être rangé avant d'enregistrer
 * @param {string} [options.dossier]  où ranger un document neuf, à son premier enregistrement
 * @param {object} [options.sorties]  ce que l'outil sait de son PDF :
 *   `nom()` ; `renommer(nom)`, un nom choisi en l'enregistrant ; `pret()`, faux si la personne préfère d'abord le compléter ;
 *   `faits()`, le PDF qu'il assemble lui-même, ou null si on renonce ; `suite()`, des actions à proposer après ; `quoi`, « Le courrier » ;
 *   `reelle()`, à imprimer à sa taille exacte ; `pages()` ; `original()`, le nom du fichier qu'il peut remplacer ;
 *   `restes()`, avant de fermer : ce qui n'est pas encore dans le document
 */
export class Atelier {
  constructor(outil, contenu, { id = null, surEtat = () => {}, recevoir, avant, dossier = '', sorties = {} } = {}) {
    Object.assign(this, { outil, contenu, id, surEtat, recevoir, avant, dossier, sorties: { nom: () => contenu().nomFichier, pret: async () => true, faits: null, suite: () => [], quoi: 'Le document', reelle: () => true, pages: () => 0, original: () => '', ...sorties } })
    this.vu = null // le document tel qu'il était dans le dossier la dernière fois : { modifie, donnees }
    this.change = false
    this.souci = '' // pourquoi le dernier enregistrement n'a pas marché
    this.tour = this.sortant = Promise.resolve() // `sortant` : ce qui est en train de sortir, et que fermer la fenêtre couperait
    this.bientot = attendre(() => this.enregistrer(), 700)
    sur('documents', () => this.regarder().catch(() => {}))
    sur('avant-fermeture', async () => {
      let perdu = ''
      try {
        document.activeElement?.blur?.()
        await this.sorties.restes?.().catch((e) => { perdu = e.message })
        do { this.souci = ''; await this.enregistrer() } while (this.change && !this.souci) // ce qu'on tape encore pendant qu'il écrit
        for (let t; t !== this.sortant;) { t = this.sortant; await t; await new Promise((ok) => { setTimeout(ok) }) } // un PDF qui s'écrit
      } finally { appeler('fenetre.prete', perdu || (this.change ? this.souci : '')) }
    })
    sur('faire', (quoi) => this.faire(quoi))
    refermer()
    this.poserSorties()
    this.suivre()
    sur('pdf', tenter(() => this.enPdf()))
    sur('imprimer', tenter(() => this.imprimer()))
    sur('enregistrer-sous', tenter(() => this.enregistrerSous()))
  }

  // ---------- les sorties ----------
  /** Les mêmes boutons dans chaque atelier, juste avant « Enregistrer en PDF ». */
  poserSorties() {
    const bouton = $('.at-barre [data-faire=pdf]')
    if (!bouton) return
    const t = document.createElement('template')
    poser(t, html`<button class="et-lien" type="button" data-sortie="imprimer">Imprimer</button>${this.outil !== 'pdf' && html`<button class="et-lien" type="button" data-sortie="signer" title="Son PDF s’ouvre dans l’atelier PDF : écrire dessus, signer, réunir">Signer ou compléter</button>`}<button class="et-lien" type="button" data-sortie="enregistrerSous" title="Choisir le nom, et où : un dossier, l’ordinateur, le coffre">Enregistrer sous</button>`)
    bouton.before(t.content)
    $('.at-barre').addEventListener('click', (e) => { const b = e.target.closest('[data-sortie], [data-faire=pdf]'); if (b && !b.disabled) tenter(() => this[b.dataset.sortie ?? 'enPdf']())() })
  }
  /** Prêt à sortir ? Rend ce que l'outil a assemblé (`faits`), ou rien si la fenêtre s'imprime telle quelle ; null si on renonce. */
  async preparer() {
    if (this.occupe) return null
    if (!await this.sorties.pret()) return null
    this.occupe = true
    return this.retenir(async () => {
      try {
        const faits = this.sorties.faits ? await this.sorties.faits() : undefined
        if (faits === null) return null
        if (!this.id) this.change = true
        await this.enregistrer()
        if (!this.id) return null
        await document.fonts.ready
        return { faits }
      } finally { this.occupe = false }
    })
  }
  /** Ce qui a commencé à sortir s'achève, même si on ferme la fenêtre à cet instant. */
  retenir(action) { const p = action(); this.sortant = Promise.allSettled([this.sortant, p]); return p }
  async enPdf() { const p = await this.preparer(); if (p) await this.pdf(this.sorties.nom(), this.sorties.suite(), p.faits) }

  /** Son PDF s'ouvre dans l'atelier PDF. S'il y est déjà passé, il y retrouve ce qui avait été posé dessus. */
  async signer() {
    const p = await this.preparer()
    if (!p) return
    await this.sousSonNom(this.sorties.nom(), (nom) => appeler('documents.pdf', this.id, nom, this.contenu().donnees, { faits: p.faits }))
    await appeler('documents.signer', this.id)
  }

  async imprimer() {
    const p = await this.preparer()
    if (!p) return
    const { imprimer } = await import('./imprimer.js'), nom = this.sorties.nom()
    await imprimer(p.faits ? { nom, octets: p.faits } : { nom, fenetre: true }, { reelle: this.sorties.reelle(), pages: this.sorties.pages() })
  }

  async enregistrerSous() {
    if (!this.id) { this.change = true; await this.enregistrer() }
    const { enregistrerSous } = await import('./enregistrer.js')
    const r = await enregistrerSous({ nom: this.sorties.nom(), id: this.id, dossier: this.dossier, original: this.sorties.original(), quoi: this.sorties.quoi })
    if (!r) return
    if (r.nom !== this.sorties.nom()) this.sorties.renommer?.(r.nom)
    const p = await this.preparer()
    if (!p) return
    if (r.ou === 'etabli') {
      if (r.deplace) await appeler('dossiers.ranger', [{ sorte: 'documents', id: this.id, nom: r.dossier }])
      return this.pdf(r.nom, this.sorties.suite(), p.faits)
    }
    const c = await this.sousSonNom(r.nom, (nom) => appeler('documents.pdfAilleurs', this.id, nom, this.contenu().donnees, { faits: p.faits, ou: r.ou }))
    if (!c) return
    if (r.ou === 'coffre') return message('Le coffre s’ouvre : dites-y où le ranger.')
    message(r.ou === 'original' ? `« ${c.nom} » est remplacé. Celui d’avant est à la corbeille.` : `« ${c.nom} » est dans ${c.dossier}`, ['Ouvrir', tenter(() => appeler('documents.ouvrirAilleurs'))], ['Montrer', tenter(() => appeler('documents.montrerAilleurs'))])
  }

  /** La fenêtre porte le nom du PDF pendant qu'elle s'imprime : c'est son titre dans le fichier. */
  sousSonNom(nom, action) { return this.retenir(async () => { const avant = document.title; document.title = nom; try { return await action(nom) } finally { document.title = avant } }) }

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
          const c = this.contenu(), doc = await appeler('documents.creer', this.outil, { ...c, dossier: this.dossier })
          this.id = doc.id
          this.connaitre({ modifie: doc.modifie, donnees: c.donnees })
          history.replaceState(null, '', `?id=${this.id}`)
        }
        const d = new Date()
        this.surEtat(`Enregistré à ${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`)
      } catch (e) {
        this.change = true
        this.souci = e.message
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
    const suivi = !!this.suivi?.checked, r = await this.sousSonNom(nom, () => appeler('documents.pdf', this.id, nom, this.contenu().donnees, { faits, suivi }))
    message(`${r.nom} est rangé${faits ? ` (${taille(r.taille)})` : ''}${suivi ? '. Son exemplaire vous attend dans le coffre.' : ''}`, ['Ouvrir', () => appeler('documents.ouvrirPdf', this.id)], ['Montrer', () => appeler('documents.montrer', this.id)], ...actions)
    return r
  }

  /** Ce qu'on a demandé depuis la liste des documents : l'imprimer, le signer, l'enregistrer ailleurs. À appeler une fois le document affiché. */
  faire(quoi) { const m = { imprimer: 'imprimer', signer: 'signer', 'enregistrer-sous': 'enregistrerSous' }[quoi]; if (m) tenter(() => this[m]())() }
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
