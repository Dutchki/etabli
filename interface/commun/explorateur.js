// Des documents rangés dans des dossiers, montrés de quatre façons : en grille (des aperçus carrés), en arbre, en colonnes, en
// liste. Les Documents et le coffre disent ce qu'ils ont et ce qu'on peut en faire ; ici, seulement comment on le voit.
//
// Un document : { cle, nom, dossier }. Un dossier : son chemin, « Maison/Factures » (chemins.js).

import { arbre, joindre, lignee, lisible, parent } from './chemins.js'
import { SANS, parDossier, replier, sections } from './dossiers.js'
import { VUES, vuePropre } from './explorateur-vues.js'
import { $, $$, html, pluriel, poser } from './html.js'

/** Les premiers documents d'un dossier, les siens d'abord, puis ceux des dossiers qu'il contient : de quoi le reconnaître. */
function premiers(n, combien) {
  const l = n.contenu.slice(0, combien)
  for (const d of n.dossiers) { if (l.length >= combien) break; l.push(...premiers(d, combien - l.length)) }
  return l
}

export class Explorateur {
  /**
   * @param {HTMLElement} racine
   * @param {object} o
   * @param {string} o.titre  le nom de la racine : « Documents », « Coffre »
   * @param {(x: object) => object} o.attributs  ce qui le désigne aux boutons de l'écran : html`data-doc="…"`
   * @param {(x: object) => string} o.ouvre  l'action (`data-faire`) d'un clic dessus
   * @param {(x: object) => object} o.sous  sous son nom : son genre, sa date
   * @param {(x: object) => object} o.menu  son menu « Plus »
   * @param {(x: object) => object} o.fiche  à droite des colonnes : ce qu'on peut en faire
   * @param {(x: object, dedans: boolean) => object} o.ligne  sa ligne ; `dedans` : son dossier est déjà dit
   * @param {(chemin: string) => object} o.actions  ce qu'on peut faire d'un dossier, en boutons ; `menuDossier`, en menu
   * @param {import('./vignettes.js').Vignettes} o.vignettes
   * @param {{ vue?: string, ici?: string, fermes?: Set<string> }} etat  d'où on repart ; `o.surEtat` est appelé quand il change
   */
  constructor(racine, o, { vue = 'grille', ici = '', fermes = new Set() } = {}) {
    Object.assign(this, { racine, o, vue: vuePropre(vue), ici, fermes, choisi: null, quoi: { liste: [], crees: [], plat: false, recherche: false } })
    this.par = arbre([])
    replier(racine, fermes, () => { if (!this.quoi.recherche) o.surEtat?.() })
    racine.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ex]')
      if (!b || !racine.contains(b)) return
      e.preventDefault()
      this[{ aller: 'aller', plier: 'plier', choisir: 'choisir' }[b.dataset.ex]](b.dataset.ex === 'choisir' ? b.closest('[data-cle]').dataset.cle : b.dataset.chemin)
    })
    racine.addEventListener('keydown', (e) => this.touche(e))
  }

  /** `plat` : sans les dossiers, tout en une fois. `recherche` : ce qui est montré est le résultat d'une recherche. */
  montrer(quoi) { this.quoi = quoi; this.rendre() }
  changerVue(vue) { this.vue = vuePropre(vue); this.o.surEtat?.(); this.rendre() }
  /** Les dossiers se parcourent, au lieu de tout voir d'un coup : on y est quelque part. */
  get parcours() { return !this.quoi.plat && !this.quoi.recherche && ['grille', 'colonnes'].includes(this.vue) }
  /** Le dossier où l'on est, pour ce qu'on y crée ; '' ailleurs. */
  get ou() { return this.parcours ? this.ici : '' }

  aller(chemin) { this.ici = chemin; this.choisi = null; this.o.surEtat?.(); this.rendre(); this.viser(chemin) }
  choisir(cle) { this.choisi = cle; const x = this.quoi.liste.find((y) => y.cle === cle); if (x && this.parcours) this.ici = x.dossier || ''; this.rendre(); this.viser(null, cle) }
  plier(chemin) { if (!this.fermes.delete(chemin)) this.fermes.add(chemin); this.o.surEtat?.(); this.rendre(); this.viser(chemin) }

  rendre() {
    const { liste, crees, plat, recherche } = this.quoi, tenu = this.tenu(), defile = $('.ex-colonnes', this.racine)?.scrollLeft
    this.par = arbre(liste, recherche ? [] : crees)
    // Un dossier parti (renommé, vidé) : on remonte à celui qui le contenait.
    if (!recherche && !plat) while (this.ici && !this.par.has(this.ici)) this.ici = parent(this.ici)
    poser(this.racine, !liste.length && (plat || recherche || !crees.length) ? this.o.rien() : this[this.vue]())
    this.o.vignettes?.suivre(this.racine)
    const c = $('.ex-colonnes', this.racine)
    if (c) c.scrollLeft = defile === undefined || !tenu ? c.scrollWidth : Math.max(defile, c.scrollWidth - c.clientWidth)
    if (tenu) this.viser(tenu.chemin, tenu.cle)
  }

  // ---------- la grille ----------
  grille() {
    if (!this.parcours) return html`<ul class="ex-grille">${this.quoi.liste.map((x) => this.tuile(x, true))}</ul>`
    const n = this.par.get(this.ici)
    return html`${this.fil()}<ul class="ex-grille">${n.dossiers.map((d) => this.tuileDossier(d))}${n.contenu.map((x) => this.tuile(x))}</ul>
      ${!n.dossiers.length && !n.contenu.length && html`<p class="et-vide">Ce dossier est vide. Glissez-y un document, ou créez-en un avec « Nouveau ».</p>`}`
  }
  /** Où l'on est : chaque dossier traversé, d'un clic, et où lâcher un document pour qu'il en sorte. */
  fil() {
    if (!this.ici) return ''
    const l = lignee(this.ici)
    return html`<nav class="ex-fil" aria-label="Où vous êtes"><button class="et-lien" type="button" data-ex="aller" data-chemin="" data-depot="">${this.o.titre}</button>${l.map((c, i) => html`<span aria-hidden="true">/</span>${i < l.length - 1 ? html`<button class="et-lien" type="button" data-ex="aller" data-chemin="${c}" data-depot="${c}">${this.par.get(c).nom}</button>` : html`<b>${this.par.get(c).nom}</b>`}`)}
      <span class="et-dossier__actions">${this.o.actions(this.ici)}</span></nav>`
  }
  tuile(x, dire = false) {
    return html`<li class="ex-tuile" data-cle="${x.cle}" ${this.o.attributs(x)} draggable="true" data-glisse="${x.cle}" data-dans="${x.dossier || ''}">
      <button class="ex-tuile__ouvrir" type="button" data-faire="${this.o.ouvre(x)}" title="${x.nom}"><span class="ex-carre"><span class="ex-page" data-vignette="${x.cle}"></span></span><b>${x.nom}</b></button>
      <div class="ex-tuile__pied"><span>${this.o.sous(x)}${dire && x.dossier && html`<br>dans ${lisible(x.dossier)}`}</span>${this.o.menu(x)}</div></li>`
  }
  tuileDossier(n) {
    const l = premiers(n, 4)
    return html`<li class="ex-tuile ex-tuile--dossier" data-dossier="${n.chemin}" data-depot="${n.chemin}" draggable="true" data-glisse="dossier:${n.chemin}">
      <button class="ex-tuile__ouvrir" type="button" data-ex="aller" data-chemin="${n.chemin}" title="${n.nom}"><span class="ex-carre" data-n="${l.length}">${l.map((x) => html`<span class="ex-page" data-vignette="${x.cle}"></span>`)}</span><b>${n.nom}</b></button>
      <div class="ex-tuile__pied"><span>${n.total ? pluriel(n.total, 'document') : 'Vide'}</span>${this.o.menuDossier(n.chemin)}</div></li>`
  }

  // ---------- l'arbre ----------
  arbre() {
    if (this.quoi.plat) return this.toutes()
    const racine = this.par.get('')
    return html`<ul class="ex-arbre" role="tree" aria-label="${this.o.titre}">${this.branches(racine, 1)}</ul>`
  }
  branches(n, rang) {
    return html`${n.dossiers.map((d) => {
      const ouvert = this.quoi.recherche || !this.fermes.has(d.chemin)
      return html`<li role="treeitem" aria-level="${rang}" aria-expanded="${String(ouvert)}" data-dossier="${d.chemin}" data-depot="${d.chemin}" draggable="true" data-glisse="dossier:${d.chemin}">
        <div class="ex-branche ex-branche--dossier"><button type="button" class="ex-branche__nom" data-ex="plier" data-chemin="${d.chemin}"><i aria-hidden="true">${ouvert ? '−' : '+'}</i><b>${d.nom}</b><small>${d.total || 'vide'}</small></button><span class="et-ligne__actions">${this.o.menuDossier(d.chemin)}</span></div>
        ${ouvert && html`<ul role="group">${this.branches(d, rang + 1)}</ul>`}</li>`
    })}${n.contenu.map((x) => html`<li role="treeitem" aria-level="${rang}" data-cle="${x.cle}" ${this.o.attributs(x)} draggable="true" data-glisse="${x.cle}" data-dans="${x.dossier || ''}">
        <div class="ex-branche"><button type="button" class="ex-branche__nom" data-faire="${this.o.ouvre(x)}" title="${x.nom}"><span>${x.nom}</span></button><span class="et-ligne__actions"><small>${this.o.sous(x)}</small>${this.o.menu(x)}</span></div></li>`)}`
  }

  // ---------- les colonnes ----------
  colonnes() {
    const x = this.choisi && this.quoi.liste.find((y) => y.cle === this.choisi)
    const bouton = (y) => html`<li data-cle="${y.cle}" ${this.o.attributs(y)} draggable="true" data-glisse="${y.cle}" data-dans="${y.dossier || ''}"><button type="button" data-ex="choisir" title="${y.nom}" ${y.cle === this.choisi && 'aria-current="true"'}><span>${y.nom}</span></button></li>`
    const chemins = this.parcours ? ['', ...lignee(this.ici)] : ['']
    const colonne = (c, i) => {
      const n = this.par.get(c), suivant = chemins[i + 1]
      return html`<ul class="ex-colonne" data-depot="${c}" aria-label="${n.nom || this.o.titre}">${n.dossiers.map((d) => html`<li data-dossier="${d.chemin}" data-depot="${d.chemin}" draggable="true" data-glisse="dossier:${d.chemin}"><button type="button" data-ex="aller" data-chemin="${d.chemin}" title="${d.nom}" ${d.chemin === suivant && 'aria-current="true"'}><b>${d.nom}</b><small>${d.total || ''}</small></button></li>`)}${n.contenu.map(bouton)}
        ${!n.dossiers.length && !n.contenu.length && html`<li class="et-vide">Vide</li>`}</ul>`
    }
    return html`<div class="ex-colonnes">${this.parcours ? chemins.map(colonne) : html`<ul class="ex-colonne">${this.quoi.liste.map(bouton)}</ul>`}
      <section class="ex-fiche" aria-live="polite">${x ? html`<div data-cle="${x.cle}" ${this.o.attributs(x)}><button class="ex-fiche__page" type="button" data-faire="${this.o.ouvre(x)}" aria-label="Ouvrir ${x.nom}"><span class="ex-page" data-vignette="${x.cle}"></span></button>
        <div><h2>${x.nom}</h2><p>${this.o.sous(x)}${x.dossier && html`<br>dans ${lisible(x.dossier)}`}</p>${this.o.fiche(x)}</div></div>`
        : this.parcours && this.ici ? html`<h2>${this.par.get(this.ici).nom}</h2><p>${pluriel(this.par.get(this.ici).total, 'document')}</p><div class="ex-fiche__actions">${this.o.actions(this.ici)}</div>`
          : html`<p class="et-vide">Choisissez un document : son aperçu s’affiche ici.</p>`}</section></div>`
  }

  // ---------- la liste ----------
  toutes() { return html`<ul class="et-liste">${this.quoi.liste.map((x) => this.o.ligne(x, false))}</ul>` }
  liste() {
    if (this.quoi.plat) return this.toutes()
    return sections(parDossier(this.quoi.liste, this.quoi.recherche ? [] : this.quoi.crees), { ligne: (x) => this.o.ligne(x, true), fermes: this.quoi.recherche ? new Set() : this.fermes, actions: this.o.actions })
  }

  // ---------- au clavier ----------
  /** Ce qui a la main, pour la lui rendre après avoir tout redessiné ; entré dans un dossier, c'est à ce qu'il a de premier. */
  tenu() {
    const a = document.activeElement
    if (!a || !this.racine.contains(a)) return null
    const x = a.closest('[data-cle], [data-dossier]')
    return x ? { cle: x.dataset.cle ?? null, chemin: x.dataset.dossier ?? null } : { cle: null, chemin: this.ici }
  }
  viser(chemin, cle = null) {
    const la = cle !== null ? `[data-cle="${CSS.escape(cle)}"]` : `[data-dossier="${CSS.escape(chemin ?? '')}"]`
    const e = $(`${la} [data-ex], ${la} [data-faire]`, this.racine) ?? $('.ex-tuile__ouvrir', this.racine) ?? $$('.ex-fil [data-ex]', this.racine).at(-1)
    e?.focus({ preventScroll: e.getBoundingClientRect().top > 0 && e.getBoundingClientRect().bottom < innerHeight })
  }
  touche(e) {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.target.closest('.et-menu, input, textarea, select')) return
    if ((e.altKey && e.key === 'ArrowUp') || (e.key === 'Backspace' && !e.altKey)) {
      if (!this.parcours || !this.ici) return
      e.preventDefault()
      const avant = this.ici
      this.aller(parent(this.ici))
      return this.viser(avant)
    }
    const sens = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!sens || e.altKey) return
    const b = e.target.closest('.ex-tuile__ouvrir, .ex-branche__nom, .ex-colonne button')
    if (!b) return
    e.preventDefault()
    if (b.matches('.ex-tuile__ouvrir')) return this.voisin(b, sens)
    const li = b.closest('li'), l = $$(b.matches('.ex-branche__nom') ? '.ex-branche__nom' : 'button', b.matches('.ex-branche__nom') ? this.racine : b.closest('ul')), autre = l[l.indexOf(b) + sens[1]]
    if (sens[1]) { autre?.focus(); if (autre?.dataset.ex === 'choisir') this.choisir(autre.closest('li').dataset.cle); return }
    if (b.matches('.ex-branche__nom')) {
      const ouvert = li.getAttribute('aria-expanded')
      if ((sens[0] > 0 && ouvert === 'false') || (sens[0] < 0 && ouvert === 'true')) return this.plier(li.dataset.dossier)
      if (sens[0] > 0 && ouvert === 'true') return l[l.indexOf(b) + 1]?.focus()
      return $('.ex-branche__nom', li.parentElement.closest('li') ?? document.createElement('i'))?.focus()
    }
    if (sens[0] > 0 && li.dataset.dossier) { this.aller(li.dataset.dossier); return $$('.ex-colonne', this.racine).at(-1)?.querySelector('button')?.focus() }
    if (sens[0] < 0) { const c = b.closest('ul').dataset.depot; if (c) { this.aller(parent(c)); this.viser(c) } }
  }
  /** La tuile d'à côté, ou la plus proche au-dessus et en dessous. */
  voisin(b, [dx, dy]) {
    const l = $$('.ex-tuile__ouvrir', this.racine), i = l.indexOf(b)
    if (dx) return l[i + dx]?.focus()
    const r = b.getBoundingClientRect(), autres = l.map((x) => ({ x, r: x.getBoundingClientRect() })).filter((y) => (dy > 0 ? y.r.top > r.top + 5 : y.r.top < r.top - 5))
    if (!autres.length) return
    const rangee = (dy > 0 ? Math.min : Math.max)(...autres.map((y) => y.r.top))
    autres.filter((y) => Math.abs(y.r.top - rangee) < 5).sort((p, q) => Math.abs(p.r.left - r.left) - Math.abs(q.r.left - r.left))[0].x.focus()
  }
}

/** Le choix de la disposition : quatre mots, celui d'aujourd'hui appuyé. */
export const choixVue = (vue) => html`<div class="et-choix ex-vues" role="group" aria-label="Disposition">${VUES.map(([id, nom, dit]) => html`<button type="button" data-faire="vue" data-vue="${id}" aria-pressed="${String(id === vue)}" title="${dit}">${nom}</button>`)}</div>`

/** Ce qu'on peut faire d'un dossier, les mêmes mots partout : en menu sur une tuile, en boutons en haut. */
export const actionsDossier = [['renommer-dossier', 'Renommer'], ['deplacer-dossier', 'Déplacer'], ['defaire-dossier', 'Supprimer']]
export const boutonsDossier = (chemin) => html`${actionsDossier.map(([f, nom]) => html`<button class="et-lien et-lien--doux" type="button" data-faire="${f}" data-chemin="${chemin}">${nom}</button>`)}`
export const menuDossier = (chemin) => html`<details class="et-menu"><summary class="et-lien et-lien--doux">Plus</summary><div class="et-menu__volet"><button type="button" data-faire="dossier-neuf" data-chemin="${chemin}">Nouveau dossier dedans</button><button type="button" data-faire="renommer-dossier" data-chemin="${chemin}">Renommer</button><button type="button" data-faire="deplacer-dossier" data-chemin="${chemin}">Déplacer dans un autre</button><hr><button type="button" data-faire="defaire-dossier" data-chemin="${chemin}">Supprimer ce dossier<small>Ses documents restent, un cran plus haut</small></button></div></details>`
