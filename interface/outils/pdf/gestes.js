// Les gestes : choisir et déplacer des pages dans la grille ; placer, déplacer et écrire sur les pages.

import { $, $$ } from '../../commun/html.js'
import { decaler, deplacer, pointDansPage, quart, versPage } from './donnees.js'

const MIENNES = 'application/x-etabli-pages'

/**
 * La grille : un clic choisit, Ctrl et Maj en choisissent plusieurs, glisser déplace. Au clavier : flèches, Alt et flèches, Espace, Suppr.
 * @param {{ lire, grille, choisies: Set, changer: (action) => void, surChoix: (id) => void, retirer: () => void, deposer: (fichiers, avant) => void }} o
 */
export function grille({ lire, grille: zone, choisies, changer, surChoix, retirer, deposer }) {
  let ancre = null
  const ids = () => lire().pages.map((p) => p.id)
  const choisir = (liste, { montrer = true } = {}) => { choisies.clear(); for (const id of liste) choisies.add(id); surChoix(montrer ? liste.at(-1) : null) }
  const viser = (id) => { for (const v of $$('.pd-vignette', zone)) v.tabIndex = v.dataset.page === id ? 0 : -1; $(`[data-page="${id}"]`, zone)?.focus({ preventScroll: false }) }

  zone.addEventListener('click', (e) => {
    const id = e.target.closest('.pd-vignette')?.dataset.page
    if (!id) return choisir([], { montrer: false })
    if (e.shiftKey && ancre) { const l = ids(), [a, b] = [l.indexOf(ancre), l.indexOf(id)].sort((x, y) => x - y); choisir(l.slice(a, b + 1)) }
    else if (e.ctrlKey || e.metaKey) { choisies.has(id) ? choisies.delete(id) : choisies.add(id); ancre = id; surChoix(id) }
    else { choisir(choisies.size === 1 && choisies.has(id) ? [] : [id]); ancre = id }
    viser(id)
  })

  zone.addEventListener('keydown', (e) => {
    const id = e.target.closest?.('.pd-vignette')?.dataset.page
    if (!id) return
    const l = ids(), i = l.indexOf(id), pas = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]
    if (pas && e.altKey) {
      if (!choisies.has(id)) choisir([id])
      changer(() => decaler(lire(), [...choisies], pas))
      viser(id)
    } else if (pas) {
      const autre = l[Math.min(l.length - 1, Math.max(0, i + pas))]
      if (e.shiftKey) { choisies.add(id); choisies.add(autre); surChoix(autre) }
      viser(autre)
    } else if (e.key === ' ' || e.key === 'Enter') { choisies.has(id) ? choisies.delete(id) : choisies.add(id); ancre = id; surChoix(id) }
    else if (e.key === 'Delete' || e.key === 'Backspace') { if (!choisies.size) choisir([id]); retirer() }
    else if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey)) choisir(l, { montrer: false })
    else return
    e.preventDefault()
  })

  // ---------- glisser ----------
  let parties = null
  const effacer = () => { for (const v of $$('.pd-vignette--avant, .pd-vignette--apres', zone)) v.classList.remove('pd-vignette--avant', 'pd-vignette--apres') }
  /** Entre quelles pages on est : la page avant laquelle déposer, ou null pour la fin. */
  function ou(e) {
    const v = e.target.closest?.('.pd-vignette') ?? $$('.pd-vignette', zone).findLast((x) => { const r = x.getBoundingClientRect(); return r.top <= e.clientY && (r.left <= e.clientX || r.bottom < e.clientY) })
    if (!v) return { avant: ids()[0] ?? null, v: $('.pd-vignette', zone), cote: 'avant' }
    const r = v.getBoundingClientRect(), avant = e.clientX < r.left + r.width / 2, l = ids()
    return { v, cote: avant ? 'avant' : 'apres', avant: avant ? v.dataset.page : l[l.indexOf(v.dataset.page) + 1] ?? null }
  }
  zone.addEventListener('dragstart', (e) => {
    const id = e.target.closest?.('.pd-vignette')?.dataset.page
    if (!id) return
    if (!choisies.has(id)) choisir([id], { montrer: false })
    parties = [...choisies]
    e.dataTransfer.setData(MIENNES, JSON.stringify(parties))
    e.dataTransfer.effectAllowed = 'move'
    requestAnimationFrame(() => { for (const v of $$('.pd-vignette', zone)) v.classList.toggle('pd-vignette--partie', parties?.includes(v.dataset.page)) })
  })
  const accepte = (e) => e.dataTransfer.types.includes(MIENNES) || e.dataTransfer.types.includes('Files')
  zone.addEventListener('dragover', (e) => {
    if (!accepte(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = parties ? 'move' : 'copy'
    const { v, cote } = ou(e)
    effacer()
    v?.classList.add(`pd-vignette--${cote}`)
  })
  zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) effacer() })
  zone.addEventListener('drop', (e) => {
    if (!accepte(e)) return
    e.preventDefault()
    e.stopPropagation()
    document.body.classList.remove('pd-survol')
    const { avant } = ou(e)
    effacer()
    if (parties) { const p = parties; changer(() => deplacer(lire(), p, avant)) } else if (e.dataTransfer.files.length) deposer(e.dataTransfer.files, avant)
  })
  zone.addEventListener('dragend', () => { parties = null; effacer(); for (const v of $$('.pd-vignette--partie', zone)) v.classList.remove('pd-vignette--partie') })
  return { choisir, viser }
}

/**
 * Les poses, sur les grandes pages.
 * @param {{ lire, feuilles, outil: () => string | null, placer: (outil, page, point) => void, prendre: (id | null) => void, avant: () => void, change: (page: string) => void, retirer: (id: string) => void }} o
 */
export function poses({ lire, feuilles, outil, placer, prendre, avant, change, retirer }) {
  const { liste } = feuilles
  const trouver = (id) => lire().poses.find((p) => p.id === id)
  const tourDe = (p) => lire().pages.find((x) => x.id === p.page)?.tour ?? 0
  let geste = null

  const ecrire = (id, { tout = false } = {}) => {
    const x = $(`.pd-page [data-pose="${id}"]`, liste), t = $('.pd-texte', x)
    if (!t) return
    prendre(id)
    x.classList.add('pd-pose--ecrite')
    t.contentEditable = 'plaintext-only'
    t.spellcheck = false
    t.focus()
    const s = getSelection()
    s.selectAllChildren(t)
    if (!tout) s.collapseToEnd()
  }
  const finir = (x) => {
    const p = trouver(x.dataset.pose), t = $('.pd-texte', x)
    x.classList.remove('pd-pose--ecrite')
    t?.removeAttribute('contenteditable')
    if (p && !p.texte.trim()) retirer(p.id)
    else if (p) feuilles.poserPage(p.page)
  }

  liste.addEventListener('pointerdown', (e) => {
    if (e.button) return
    const x = e.target.closest('.pd-pose'), cadre = e.target.closest('.pd-cadre')
    if (outil() && cadre) {
      e.preventDefault()
      const id = cadre.closest('.pd-page').dataset.page, page = lire().pages.find((p) => p.id === id), { l, h } = feuilles.vues.get(id).taille, r = cadre.getBoundingClientRect()
      const k = feuilles.echelle(id), [px, py] = pointDansPage((e.clientX - r.left) / k, (e.clientY - r.top) / k, l, h, page.tour)
      return placer(outil(), page, { x: px, y: py })
    }
    if (!x) { if (!e.target.closest('.pd-page__tete')) prendre(null); return }
    if (x.classList.contains('pd-pose--ecrite')) return
    const p = trouver(x.dataset.pose)
    geste = { p, x, deja: feuilles.prise === p.id, taille: !!e.target.closest('.pd-poignee'), de: [e.clientX, e.clientY], depart: { x: p.x, y: p.y, largeur: p.largeur }, bouge: false }
    e.preventDefault()
    x.setPointerCapture(e.pointerId)
    x.focus({ preventScroll: true })
    prendre(p.id)
  })
  liste.addEventListener('pointermove', (e) => {
    if (!geste) return
    const { p, x, de, depart } = geste, k = feuilles.echelle(p.page), [dx, dy] = [(e.clientX - de[0]) / k, (e.clientY - de[1]) / k]
    if (!geste.bouge) { if (Math.hypot(dx, dy) * k < 3) return; geste.bouge = true; avant() }
    if (geste.taille) p.largeur = Math.min(1000, Math.max(24, depart.largeur + versPage(dx, dy, quart(tourDe(p) + p.angle))[0]))
    else {
      const [u, v] = versPage(dx, dy, tourDe(p)), { l, h } = feuilles.vues.get(p.page).taille
      p.x = Math.min(l - 6, Math.max(-30, depart.x + u))
      p.y = Math.min(h - 6, Math.max(-30, depart.y + v))
    }
    feuilles.poserPage(p.page)
    if (!x.isConnected) geste = null
  })
  for (const fin of ['pointerup', 'pointercancel']) liste.addEventListener(fin, () => {
    if (!geste) return
    const { p, bouge, deja, taille } = geste
    geste = null
    if (bouge) change(p.page)
    else if (deja && !taille && p.type === 'texte') ecrire(p.id)
  })

  liste.addEventListener('input', (e) => {
    const x = e.target.closest?.('.pd-pose--ecrite')
    if (!x) return
    const p = trouver(x.dataset.pose)
    p.texte = $('.pd-texte', x).innerText.replace(/\n$/, '')
    change(p.page)
  })
  liste.addEventListener('focusout', (e) => { const x = e.target.closest?.('.pd-pose--ecrite'); if (x) finir(x) })
  liste.addEventListener('keydown', (e) => {
    const x = e.target.closest?.('.pd-pose')
    if (!x) return
    const p = trouver(x.dataset.pose)
    if (x.classList.contains('pd-pose--ecrite')) { if (e.key === 'Escape') { e.preventDefault(); finir(x); x.focus() } return }
    const fleche = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (fleche) {
      avant()
      const [u, v] = versPage(...fleche.map((n) => n * (e.shiftKey ? 10 : 1)), tourDe(p))
      p.x += u
      p.y += v
      feuilles.poserPage(p.page)
      change(p.page)
    } else if (e.key === 'Delete' || e.key === 'Backspace') retirer(p.id)
    else if (e.key === 'Enter' && p.type === 'texte') ecrire(p.id)
    else if (e.key === 'Escape') { prendre(null); x.blur() }
    else return
    e.preventDefault()
  })
  liste.addEventListener('focusin', (e) => { const x = e.target.closest?.('.pd-pose'); if (x && feuilles.prise !== x.dataset.pose) prendre(x.dataset.pose) })
  return { ecrire }
}
