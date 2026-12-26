// Les travaux de l'atelier PDF du coffre : ce qu'on y pose (textes, signature, ordre des pages) reste modifiable, chiffré comme le
// reste. Un travail est un petit document ; ses pages sont celles des documents du coffre, retrouvées à leur empreinte, ou des
// copies à lui quand il a fallu les préparer (une photo mise en page, un PDF protégé).

import { createHash } from 'node:crypto'
import { dire, idNeuf, sorteDe } from './coffre.js'

export class Ateliers {
  constructor(coffre) { this.coffre = coffre }
  tous() { this.coffre.exiger(); return this.coffre.index.documents.filter((d) => sorteDe(d) === 'projet') }

  /** Ceux qu'on n'a pas finis, les plus récents d'abord ; et pour chaque document qui en vient, son travail : { enCours, de: { document: travail } }. */
  lister() {
    const l = this.tous().filter((d) => !d.supprime)
    return { enCours: l.filter((d) => !d.atelier.resultat).map((d) => ({ id: d.id, nom: d.nom.replace(/\.json$/, ''), modifie: d.modifie })).sort((a, b) => (a.modifie < b.modifie ? 1 : -1)), de: Object.fromEntries(l.filter((d) => d.atelier.resultat).map((d) => [d.atelier.resultat, d.id])) }
  }
  /** Un numéro, avant même le premier enregistrement : les pages préparées pour lui le portent déjà. */
  neuf() { this.coffre.exiger(); return idNeuf() }

  async lire(id) {
    const d = this.coffre.trouver(id)
    if (sorteDe(d) !== 'projet') throw dire('Ce travail n’est plus dans le coffre.')
    return { id, nom: d.nom.replace(/\.json$/, ''), resultat: d.atelier.resultat ?? '', cles: d.atelier.cles ?? [], donnees: JSON.parse((await this.coffre.lire(id)).octets.toString('utf8')) }
  }
  /**
   * Tel qu'il est à cet instant. Les étapes d'avant ne se gardent pas ; les pages dont il ne se sert plus s'effacent. `cles` : les
   * empreintes des pages qu'on lui a données. C'est la fenêtre du coffre qui le dit, et non l'atelier : dans `donnees`, il pourrait
   * s'en attribuer d'autres, et les lire une fois rouvert.
   */
  async garder(id, { nom, donnees, resultat, cles = [] }) {
    const servent = new Set((donnees.sources ?? []).map((s) => s.cle)), c = this.coffre, la = c.index?.documents.find((d) => d.id === id)
    const octets = Buffer.from(JSON.stringify(donnees)), siennes = cles.filter((k) => servent.has(k)), champs = { nom: `${nom || 'PDF sans nom'}.json`, atelier: { resultat: resultat ?? la?.atelier.resultat ?? '', cles: siennes } }
    if (la) await c.remplacer(id, octets, champs, { jetable: true })
    else await c.ajouter({ ...champs, octets }, { id })
    // Le même contenu, à une page de plus près qu'on vient de lui donner : seule la liste change.
    const d = c.trouver(id)
    if (String(d.atelier.cles ?? []) !== String(siennes)) await c.changer(() => { c.trouver(id).atelier = { ...d.atelier, cles: siennes } })
    const inutiles = c.index.documents.filter((d) => d.atelier?.projet === id && !servent.has(d.sha256))
    if (inutiles.length) try { await c.changer(() => c.oter(inutiles)) } finally { await c.balayer() }
    return { id }
  }
  /** Le document que ce travail a fait : la prochaine fois, « Modifier » le rouvre avec tout ce qui y est posé. */
  async lier(id, resultat) { const c = this.coffre; await c.changer(() => { const d = c.trouver(id); d.atelier = { ...d.atelier, resultat } }) }

  /**
   * Des pages de ce travail. Telles quelles dans l'un des `papiers` qu'on y a mis, elles s'y retrouvent ; les autres sont gardées pour
   * lui. Rend leur empreinte. Une copie du même document, ailleurs dans le coffre, ne se devine pas à ce qui est gardé ou non.
   */
  async page(id, octets, { nom = 'pages.pdf', source = '', papiers = [] } = {}) {
    const cle = createHash('sha256').update(octets).digest('hex')
    this.coffre.exiger()
    if (!this.coffre.index.documents.some((d) => d.sha256 === cle && (d.atelier?.projet === id || (papiers.includes(d.id) && !d.supprime)))) await this.coffre.ajouter({ nom, octets, atelier: { projet: id, source } })
    return { cle }
  }
  /** Ce travail va changer le document dont il se sert : il en garde d'abord les pages, telles qu'elles étaient. */
  async garderPages(id, document) { const { nom, octets } = await this.coffre.lire(document); return this.page(id, octets, { nom, source: document }) }
  /**
   * Les pages qui ont cette empreinte : celles de ce travail, ou d'un papier, même changé depuis, tant que sa version d'avant est à
   * la corbeille ; ou celles qu'un autre travail garde pour lui, si on les lui avait données. Un contact, un mot de passe ou un autre
   * travail n'en sont jamais, même à leur empreinte : elle se devine.
   */
  async pages(id, cle) {
    this.coffre.exiger()
    const { documents } = this.coffre.index, siennes = documents.find((d) => d.id === id)?.atelier?.cles ?? []
    const l = documents.filter((d) => d.sha256 === cle && (d.atelier?.projet === id || sorteDe(d) === 'document' || (sorteDe(d) === 'piece' && siennes.includes(cle)))), d = l.find((x) => !x.supprime) ?? l[0]
    if (!d) throw dire('Ces pages ne sont plus dans le coffre.', 'manque')
    return { ...await this.coffre.lire(d.id), papier: d.atelier ? '' : d.id }
  }
}
