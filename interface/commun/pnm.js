// Une page qui arrive d'un scanner, au format PNM : « P6 2480 3508 255 », puis les points, de haut en bas. Rien à décoder : chaque
// octet est une couleur. N'affiche rien ; la fenêtre « Numériser » s'en sert pour montrer la feuille à mesure.

const COTE = 25000, POIDS = 500 * 1024 ** 2 // au-delà, ce n'est pas une feuille
const abimee = () => new Error('Ce que le scanner envoie ne se lit pas.')

export class Page {
  constructor() { Object.assign(this, { tete: new Uint8Array(0), l: 0, h: 0, canaux: 3, points: null, recu: 0 }) }
  /** Les lignes déjà arrivées en entier. */
  get lignes() { return this.points ? Math.min(this.h, Math.floor(this.recu / (this.l * this.canaux))) : 0 }
  /** Des octets de plus. Un scanner peut en annoncer trop, ou trop peu : ce qui manque reste blanc, ce qui dépasse est laissé. */
  ajouter(octets) {
    if (this.points) return this.poser(octets)
    const t = new Uint8Array(this.tete.length + octets.length)
    t.set(this.tete)
    t.set(octets, this.tete.length)
    this.tete = t
    const fin = this.lireTete()
    if (fin) { const reste = t.subarray(fin); this.tete = new Uint8Array(0); this.poser(reste) } else if (t.length > 4096) throw abimee()
  }
  poser(octets) {
    const place = this.points.length - this.recu
    this.points.set(place < octets.length ? octets.subarray(0, place) : octets, this.recu)
    this.recu += Math.min(place, octets.length)
  }
  /** Trois nombres, séparés par des blancs ou des remarques (« # … »). Rend où commencent les points ; 0 s'il manque encore de l'en-tête. */
  lireTete() {
    const t = this.tete, mots = []
    let i = 0, mot = ''
    for (; i < t.length && mots.length < 4; i++) {
      const c = String.fromCharCode(t[i])
      if (c === '#' && !mot) { while (i < t.length && t[i] !== 10) i++; if (i === t.length) return 0 } else if (/\s/.test(c)) { if (mot) mots.push(mot); mot = '' } else mot += c
      if (mots.length === 1 && !/^P[56]$/.test(mots[0])) throw abimee()
    }
    if (mots.length < 4) return 0
    const [genre, l, h, max] = [mots[0], ...mots.slice(1).map(Number)], canaux = genre === 'P5' ? 1 : 3
    if (max !== 255 || ![l, h].every((x) => Number.isInteger(x) && x > 0 && x <= COTE) || l * h * canaux > POIDS) throw abimee()
    Object.assign(this, { l, h, canaux, points: new Uint8Array(l * h * canaux).fill(255) })
    return i
  }

  /** Les lignes de `de` à `a`, en RVBA, un point sur `pas` : de quoi les dessiner. `niveaux` : une table de 256 valeurs. */
  image(de, a, pas = 1, niveaux = null) {
    const { l, canaux, points } = this, n = niveaux ?? TELS, large = Math.ceil(l / pas), hautes = Math.ceil((a - de) / pas), r = new Uint8ClampedArray(large * hautes * 4)
    let o = 0
    for (let y = de; y < a; y += pas) for (let x = 0, i = y * l * canaux; x < l; x += pas, i += canaux * pas, o += 4) {
      r[o] = n[points[i]]
      r[o + 1] = n[points[canaux === 3 ? i + 1 : i]]
      r[o + 2] = n[points[canaux === 3 ? i + 2 : i]]
      r[o + 3] = 255
    }
    return { data: r, width: large, height: hautes }
  }

  /**
   * De quoi rendre le papier blanc et l'encre noire : la teinte la plus fréquente parmi les claires est celle du papier, elle devient blanche,
   * et le reste s'étire d'autant. Une page reste telle quelle si elle y perdrait : une photo, un fond coloré, une carte ou un formulaire où
   * quelque chose est plus clair que le fond.
   */
  blanchir() {
    const { canaux, points } = this, compte = new Uint32Array(256), pas = canaux * 7, clarte = (i) => (canaux === 3 ? (points[i] * 3 + points[i + 1] * 6 + points[i + 2]) / 10 | 0 : points[i])
    let n = 0
    for (let i = 0; i < points.length; i += pas, n++) compte[clarte(i)]++
    let papier = 0
    for (let v = 160; v < 256; v++) if (compte[v] > compte[papier]) papier = v
    const entre = (a, b) => compte.slice(Math.max(0, a), b).reduce((s, x) => s + x, 0)
    if (papier < 160 || entre(papier - 12, papier + 13) < n * 0.25 || entre(papier + 14, 256) > n * 0.007) return null
    if (canaux === 3) {
      const teinte = [0, 0, 0]
      let k = 0
      for (let i = 0; i < points.length; i += pas) if (Math.abs(clarte(i) - papier) < 6) { k++; for (let c = 0; c < 3; c++) teinte[c] += points[i + c] }
      if (Math.max(...teinte) - Math.min(...teinte) > 24 * k) return null
    }
    let noir = 0
    for (let s = 0; noir < 60 && (s += compte[noir]) < n * 0.002;) noir++
    const blanc = Math.max(noir + 80, papier - 6)
    return Uint8ClampedArray.from({ length: 256 }, (_, v) => ((v - noir) * 255) / (blanc - noir))
  }
}
const TELS = Uint8ClampedArray.from({ length: 256 }, (_, v) => v)
