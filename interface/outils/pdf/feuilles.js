// Les pages à l'écran : petites à gauche, grandes à droite. Une page n'est dessinée que lorsqu'elle approche de l'écran,
// et garde son dessin quand on la déplace.

import { $, $$, attendre, html, poser } from '../../commun/html.js'
import { aFiligrane, posesDe, sourceDe } from './donnees.js'
import { dessiner, mesure, poserChamps } from './moteur.js'
import { couche, dessinSignature, filigrane, stylePose } from './poses.js'
import { sansExtension } from './resume.js'

const VIGNETTE = { l: 104, h: 138 }
const element = (contenu) => { const x = document.createElement('template'); poser(x, contenu); return x.content.firstElementChild }

export class Feuilles {
  /** @param {{ lire: () => object, fichiers: Map, grille: Element, liste: Element, scene: Element, zoom: Element, surReponse: (source: string) => void }} options */
  constructor(options) {
    Object.assign(this, options)
    this.vues = new Map() // id de la page → ses deux vues
    this.mesures = new Map() // « source n » → sa taille
    this.zoomChoisi = 1
    this.prise = null // la pose choisie
    this.passage = 0
    const guetter = (racine, sorte) => new IntersectionObserver((l) => {
      for (const { target, isIntersecting } of l) { const v = this.vues.get(target.dataset.page)?.[sorte]; if (v) { v.proche = isIntersecting; if (isIntersecting) this.dessiner(v); else this.liberer(v) } }
    }, { root: racine, rootMargin: '700px 0px' })
    this.guets = { petite: guetter(this.grille.closest('.at-formulaire'), 'petite'), grande: guetter(this.scene, 'grande') }
    this.redessinerBientot = attendre(() => { for (const v of this.vues.values()) if (v.grande.proche) this.dessiner(v.grande) }, 160)
    new ResizeObserver(() => this.caler()).observe(this.scene)
    this.liste.addEventListener('input', (e) => this.repondu(e))
    this.liste.addEventListener('change', (e) => this.repondu(e))
  }

  async mesurer(page) {
    const cle = `${page.s} ${page.n}`, f = this.fichiers.get(page.s)
    if (!f?.doc) return { l: 595.28, h: 841.89, vue: [1, 0, 0, -1, 0, 841.89], manque: true }
    if (this.mesures.get(cle)?.doc !== f.doc) this.mesures.set(cle, { doc: f.doc, ...await mesure(f.doc, page.n) })
    return this.mesures.get(cle)
  }

  /** Remet les pages à l'écran comme dans l'assemblage. Rien n'est redessiné pour rien. */
  async synchroniser() {
    const passage = ++this.passage, S = this.lire()
    for (const p of S.pages) {
      const taille = await this.mesurer(p)
      if (passage !== this.passage) return
      const v = this.vues.get(p.id)
      if (!v) this.vues.set(p.id, this.creer(p, taille))
      else if (v.taille !== taille || v.page.s !== p.s || v.page.n !== p.n) { v.taille = taille; for (const x of [v.petite, v.grande]) { x.fait = null; this.tailler(x, taille) } }
    }
    const la = new Set(S.pages.map((p) => p.id))
    for (const [id, v] of this.vues) if (!la.has(id)) { for (const s of ['petite', 'grande']) { v[s].tache?.cancel(); this.guets[s].unobserve(v[s].el); v[s].el.remove() } this.vues.delete(id) }
    ranger(this.grille, S.pages.map((p) => this.vues.get(p.id).petite.el))
    ranger(this.liste, S.pages.map((p) => this.vues.get(p.id).grande.el))
    S.pages.forEach((p, i) => this.etiqueter(this.vues.get(p.id), p, i, S))
    this.caler()
    for (const v of this.vues.values()) for (const x of [v.petite, v.grande]) if (x.proche) this.dessiner(x)
  }

  creer(p, taille) {
    const cadre = html`<div class="pd-cadre" data-theme="jour"><div class="pd-feuille"><canvas></canvas><div class="pd-champs"></div><div class="pd-poses"></div></div></div>`
    const v = { taille, page: p }
    v.petite = { sorte: 'petite', vue: v, el: element(html`<li class="pd-vignette" role="option" tabindex="-1" draggable="true" data-page="${p.id}" aria-selected="false">${cadre}<p></p></li>`) }
    v.grande = { sorte: 'grande', vue: v, el: element(html`<li class="pd-page" data-page="${p.id}"><div class="pd-page__tete"><span></span><button class="et-lien et-lien--doux" type="button" data-faire="tourner-page">Tourner</button><button class="et-lien et-lien--doux" type="button" data-faire="retirer-page">Retirer</button></div>${cadre}</li>`) }
    for (const x of [v.petite, v.grande]) { x.fait = null; this.tailler(x, taille); this.guets[x.sorte].observe(x.el) }
    return v
  }

  tailler(x, { l, h, manque }) {
    const c = $('.pd-cadre', x.el)
    c.style.setProperty('--l', l)
    c.style.setProperty('--h', h)
    $('.pd-manque', c)?.remove()
    if (manque && x.sorte === 'grande') $('.pd-feuille', c).append(element(html`<p class="pd-manque">Le fichier de cette page n’est plus dans le dossier Établi.</p>`))
  }

  etiqueter(v, p, i, S) {
    v.page = p
    const nom = sansExtension(sourceDe(S, p).nom), premiere = !i || S.pages[i - 1].s !== p.s, couche_ = p.tour % 180 !== 0, { l, h } = v.taille
    const [large, haut] = couche_ ? [h, l] : [l, h]
    for (const x of [v.petite, v.grande]) $('.pd-cadre', x.el).dataset.tour = p.tour
    v.petite.el.style.setProperty('--k', Math.min(VIGNETTE.l / large, VIGNETTE.h / haut))
    v.petite.el.title = nom
    v.petite.el.setAttribute('aria-label', `Page ${i + 1}, ${nom}`)
    poser($('p', v.petite.el), html`${i + 1}${premiere && html` <small>${nom}</small>`}`)
    v.grande.el.style.setProperty('--large', large)
    poser($('.pd-page__tete span', v.grande.el), html`Page ${i + 1} sur ${S.pages.length} · ${nom}`)
    this.poserSur(v)
  }

  // ---------- dessiner ----------
  async dessiner(x) {
    const { vue: v } = x, { page } = v.taille, f = this.fichiers.get(v.page.s)
    if (!page || !f?.doc) return
    const k = x.sorte === 'petite' ? parseFloat(x.el.style.getPropertyValue('--k')) : v.k
    if (!k) return
    // Une très grande page, très agrandie : la finesse s'arrête avant que la mémoire manque.
    const largeur = Math.min(v.taille.l * k * (window.devicePixelRatio || 1), Math.sqrt(2.4e7 * (v.taille.l / v.taille.h)))
    if (x.fait !== null && Math.abs(x.fait - largeur) < 1) return
    x.fait = largeur
    x.tache?.cancel()
    const toile = document.createElement('canvas'), formulaire = x.sorte === 'grande' && sourceDe(this.lire(), v.page)?.formulaire, cases = formulaire ? new Map() : undefined
    const tache = x.tache = dessiner(page, toile, largeur, { reponses: x.sorte === 'petite', annotationCanvasMap: cases })
    try { await tache.promise } catch (e) { if (e.name !== 'RenderingCancelledException') { console.error(e); x.fait = null } return }
    if (x.tache !== tache) return
    $('.pd-feuille > canvas', x.el)?.replaceWith(toile)
    if (!formulaire) return
    const champs = document.createElement('div'), ici = $('.pd-champs, .annotationLayer', x.el)
    const actif = ici.contains(document.activeElement) ? document.activeElement.id : null
    if (!await poserChamps(f.doc, page, champs, cases)) champs.className = 'pd-champs'
    if (x.tache !== tache) return
    ici.replaceWith(champs)
    if (actif) document.getElementById(actif)?.focus()
  }

  /** Loin de l'écran, dans un long document, une page rend sa mémoire. */
  liberer(x) {
    if (this.vues.size < 40) return
    x.tache?.cancel()
    const toile = $('.pd-feuille > canvas', x.el)
    if (toile) toile.width = toile.height = 0
    x.fait = null
  }

  /** Une page a changé de contenu : ses petites images et, si on le demande, sa grande. */
  refaire(source, { grandes = false } = {}) {
    for (const v of this.vues.values()) if (v.page.s === source) for (const x of grandes ? [v.petite, v.grande] : [v.petite]) { x.fait = null; if (x.proche) this.dessiner(x) }
  }

  repondu(e) {
    if (!e.target.closest('.annotationLayer')) return
    const s = this.vues.get(e.target.closest('.pd-page').dataset.page)?.page.s
    if (s) this.surReponse(s)
  }

  // ---------- l'échelle ----------
  /** La largeur de page la plus courante prend toute la place ; une page plus large se réduit pour tenir aussi. */
  caler() {
    const S = this.lire(), vues = S.pages.map((p) => this.vues.get(p.id)).filter(Boolean)
    if (!vues.length || !this.scene.clientWidth) return
    const s = getComputedStyle(this.scene), place = this.scene.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)
    const large = (v) => (v.page.tour % 180 ? v.taille.h : v.taille.l), largeurs = vues.map(large).sort((a, b) => a - b)
    const commune = Math.min(1.75, place / largeurs[(largeurs.length - 1) >> 1])
    const repere = this.repere()
    let change = false
    for (const v of vues) {
      const k = Math.min(commune, place / large(v)) * this.zoomChoisi
      if (Math.abs(k - (v.k ?? 0)) < 0.0005) continue
      v.k = k
      v.grande.el.style.setProperty('--k', k)
      change = true
    }
    if (change) {
      repere?.()
      this.redessinerBientot()
    }
    this.zoom.textContent = `${Math.round((commune * this.zoomChoisi * 72 * 100) / 96)} %`
  }
  echelle(id) { return this.vues.get(id)?.k ?? 1 }
  /** Retient ce qui est en haut de l'écran, pour l'y remettre quand les pages changent de taille. */
  repere() {
    const haut = this.scene.getBoundingClientRect().top, x = $$('.pd-page', this.liste).find((p) => p.getBoundingClientRect().bottom > haut)
    if (!x) return null
    const r = x.getBoundingClientRect(), part = r.height ? (haut - r.top) / r.height : 0
    return () => { const n = x.getBoundingClientRect(); this.scene.scrollTop += n.top + part * n.height - haut }
  }
  agrandir(pas) { this.zoomChoisi = Math.min(4, Math.max(0.4, this.zoomChoisi + pas)); this.caler() }

  // ---------- ce qui est posé dessus ----------
  /** Les textes, les signatures et le filigrane d'une page. Un texte en train d'être tapé n'est pas touché. */
  poserSur(v) {
    const S = this.lire(), { l, h } = v.taille
    poser($('.pd-poses', v.petite.el), couche(S, v.page, { l, h }))
    const zone = $('.pd-poses', v.grande.el), ecrite = $('.pd-pose--ecrite', zone), poses = posesDe(S, v.page)
    for (const x of $$('.pd-filigrane', zone)) x.remove()
    if (aFiligrane(S, v.page)) zone.prepend(element(filigrane(S.filigrane.texte, l, h)))
    for (const x of $$('.pd-pose', zone)) if (x !== ecrite && !poses.some((p) => p.id === x.dataset.pose)) x.remove()
    for (const p of poses) {
      let x = $(`[data-pose="${p.id}"]`, zone)
      if (x && x === ecrite) { x.style.cssText = stylePose(p); continue }
      const neuf = element(html`<div class="pd-pose pd-pose--${p.type} ${p.id === this.prise ? 'pd-pose--prise' : ''}" data-pose="${p.id}" tabindex="0" role="group" aria-label="${p.type === 'texte' ? `Texte : ${p.texte}` : 'Signature'}" style="${stylePose(p)}">${p.type === 'texte' ? html`<span class="pd-texte">${p.texte}</span>` : dessinSignature(p.dessin, p.encre)}${p.type === 'signature' && p.id === this.prise && html`<i class="pd-poignee"></i>`}</div>`)
      if (!x) zone.append(neuf)
      else if (x.outerHTML !== neuf.outerHTML) {
        // Le même élément reste en place : il garde le curseur et le geste en cours.
        x.className = neuf.className
        x.style.cssText = neuf.style.cssText
        x.setAttribute('aria-label', neuf.getAttribute('aria-label'))
        if (x.innerHTML !== neuf.innerHTML) x.innerHTML = neuf.innerHTML
      }
    }
  }
  poserPartout() { for (const v of this.vues.values()) this.poserSur(v) }
  poserPage(id) { const v = this.vues.get(id); if (v) this.poserSur(v) }

  choisir(ids) { for (const [id, v] of this.vues) v.petite.el.setAttribute('aria-selected', String(ids.has(id))) }
  montrer(id, { doux = true } = {}) { this.vues.get(id)?.grande.el.scrollIntoView({ block: 'start', behavior: doux ? 'smooth' : 'instant' }) }
  /** La page au milieu de l'écran. */
  courante() {
    const r = this.scene.getBoundingClientRect(), y = r.top + r.height / 2
    return $$('.pd-page', this.liste).find((x) => x.getBoundingClientRect().bottom > y)?.dataset.page ?? this.lire().pages.at(-1)?.id ?? null
  }
}

/** Met des éléments dans l'ordre, en ne bougeant que ceux qui ne sont pas à leur place. */
function ranger(parent, elements) {
  elements.forEach((x, i) => {
    const la = parent.children[i] ?? null
    if (la === x) return
    if (x.parentElement === parent && parent.moveBefore) parent.moveBefore(x, la)
    else parent.insertBefore(x, la)
  })
}
