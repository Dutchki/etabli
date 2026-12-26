// Les aperçus : la première page d'un document, en petit. Chacun n'est dessiné que lorsqu'il approche de l'écran, deux à la
// fois, et reste en mémoire tant qu'il n'a pas changé. Rien n'en est écrit sur le disque.

import { $$ } from './html.js'

const GARDEES = 400

export class Vignettes {
  /**
   * @param {(cle: string) => object | undefined} trouver
   * @param {(x: object) => string} empreinte  change quand il faut redessiner
   * @param {(x: object) => Promise<((hote: HTMLElement) => void) | null>} dessiner  de quoi remplir une page de la grille ; null : rien à montrer
   * @param {(x: object) => string} mot  ce qui se lit à la place, sans aperçu : « XLSX »
   */
  constructor({ trouver, empreinte, dessiner, mot, ensemble = 2 }) {
    Object.assign(this, { trouver, empreinte, dessiner, mot, ensemble, faites: new Map(), file: [], enCours: 0 })
  }

  /** Remplit les pages qu'on voit dans `racine`, et les suivantes à mesure qu'on descend. */
  suivre(racine) {
    this.guet?.disconnect()
    this.file = []
    this.guet = new IntersectionObserver((l) => { for (const { target, isIntersecting } of l) if (isIntersecting) { this.guet.unobserve(target); this.demander(target) } }, { rootMargin: '250px' })
    for (const hote of $$('[data-vignette]', racine)) {
      const x = this.trouver(hote.dataset.vignette)
      if (!x) continue
      const faite = this.faites.get(this.empreinte(x))
      if (faite !== undefined) this.remplir(hote, x, faite)
      else { this.nommer(hote, x); this.guet.observe(hote) }
    }
  }
  arreter() { this.guet?.disconnect(); this.file = [] }
  /** Tout oublier : au verrouillage du coffre, ou quand il n'y a plus rien à voir. */
  oublier() { this.arreter(); for (const f of this.faites.values()) f?.oublier?.(); this.faites.clear() }

  demander(hote) { this.file.push(hote); this.avancer() }
  async avancer() {
    while (this.enCours < this.ensemble && this.file.length) {
      const hote = this.file.shift(), x = hote.isConnected && this.trouver(hote.dataset.vignette)
      if (!x) continue
      const marque = this.empreinte(x)
      this.enCours++
      Promise.resolve().then(() => (this.faites.has(marque) ? this.faites.get(marque) : this.dessiner(x))).catch(() => null).then((faite) => {
        if (this.faites.size >= GARDEES) { const [vieille, f] = this.faites.entries().next().value; f?.oublier?.(); this.faites.delete(vieille) }
        this.faites.set(marque, faite)
        if (hote.isConnected) this.remplir(hote, x, faite)
      }).finally(() => { this.enCours--; this.avancer() })
    }
  }
  remplir(hote, x, faite) {
    if (!faite) return this.nommer(hote, x)
    hote.replaceChildren()
    hote.classList.remove('ex-page--mot')
    faite(hote)
  }
  nommer(hote, x) {
    const m = document.createElement('i')
    m.textContent = this.mot(x)
    hote.classList.add('ex-page--mot')
    hote.replaceChildren(m)
  }
}

/** Une image, à la largeur de la page : `ratio`, sa largeur sur sa hauteur. */
export function enImage(blob, ratio) {
  const url = URL.createObjectURL(blob)
  const remplir = (hote) => {
    const i = new Image()
    Object.assign(i, { alt: '', draggable: false, src: url })
    hote.style.aspectRatio = String(ratio)
    hote.classList.toggle('ex-page--large', ratio > 1)
    hote.append(i)
  }
  return Object.assign(remplir, { oublier: () => URL.revokeObjectURL(url) })
}
/** Une toile, gardée en petite image : une page y tient en quelques dizaines de kilo-octets, au lieu de quelques mégas. */
export const garderToile = async (toile) => enImage(await toile.convertToBlob({ type: 'image/webp', quality: 0.86 }), toile.width / toile.height)
