// L'atelier PDF du coffre : le même que celui d'Établi, dans un cadre isolé de cette fenêtre. Il ouvre des documents qui peuvent être
// piégés. Il ne voit donc que ceux qu'on y a mis : il n'a ni la liste, ni la clé, et ne peut demander que ce qui est écrit ici
// (`REPONSES`). Ce qu'il fait revient au coffre. Pour en sortir, il faut le dire, ici, à chaque fois.

import { cheminPropre, lisible } from '../commun/chemins.js'
import { confirmer, message, montrer, tenter } from '../commun/dialogue.js'
import { connu, nomsDe } from '../commun/dossiers.js'
import { $, html, poser } from '../commun/html.js'
import { valeursDe } from '../commun/valeurs.js'
import { couchesPropres } from '../outils/pdf/donnees.js'
import { dessinerCouches } from '../outils/pdf/poses.js'
import { choisirContact } from './contacts.js'
import { direSorti, imprimerPapier, sortirOriginal } from './dehors.js'
import { actif, demander, exigerReconnu, gardien, reste } from './liens.js'
import { garderRemises, numeriserIci, oublierRemises, rangement, recues } from './numeriser.js'
import { choisirPapiers } from './prendre.js'

const sansFin = (nom) => String(nom).replace(/\.(pdf|jpe?g|png|webp)$/i, '')
let ouvert = null
export const atelierOuvert = () => !!ouvert

/**
 * @param {{ travail?: string, document?: object, dossier?: string, transmis?: { nom: string, donnees: object, fichiers: { id: string, nom: string, octets: Uint8Array }[] }, choisir?: boolean }} depart
 *   `travail` : l'un de ceux qui sont commencés ; `document` : un papier du coffre, avec le travail qui l'a fait s'il en vient ;
 *   `dossier` : un PDF vide, rangé là ensuite ; `transmis` : un travail commencé dans Établi, qui se finit ici, en y ajoutant des papiers
 * @param {{ rafraichir: () => Promise<void>, etat: () => object, surOuverture: (ouvert: boolean) => void }} ctx
 * @returns {Promise<boolean>}  faux si celui d'avant reste ouvert : ses derniers changements n'ont pas pu être rangés, et on ne veut pas les perdre
 */
export async function ouvrirAtelier(depart, ctx) {
  exigerReconnu(ctx.etat())
  if (ouvert && !await ouvert.fermer()) return false
  const a = ouvert = new Seance(ctx)
  try { await a.commencer(depart) } catch (e) { if (ouvert === a) ouvert = null; throw e }
  return true
}
/** Ce qui vient d'être posé sur les pages est rangé : avant un verrouillage, avant de fermer. */
export const garderAtelier = () => ouvert?.garder()
export const fermerAtelier = () => ouvert?.fermer()
/** Un raccourci du menu d'Établi, ou le thème, pour l'atelier ouvert. Rend faux s'il n'y en a pas. */
export const direAtelier = (quoi, donnees) => { if (!ouvert?.cadre) return false; ouvert.evenement(quoi, donnees); return true }

class Seance {
  constructor(ctx) { Object.assign(this, { ctx, cles: new Set(), papiers: new Set(), id: null, enregistre: false, dossier: '', source: null, resultat: '', recus: [], donnees: null, reste: false, montre: false }) }

  async commencer({ travail = null, document: papier = null, dossier = '', transmis = null, choisir = false }) {
    this.dossier = papier?.dossier ?? dossier
    const connu = travail ?? (papier && (await gardien('travaux')).de[papier.id])
    if (connu) {
      const t = await gardien('travail', connu)
      Object.assign(this, { id: connu, enregistre: true, donnees: t.donnees, resultat: t.resultat, cles: new Set(t.cles) })
      if (t.resultat && !papier) this.dossier = (await gardien('lister', {})).find((d) => d.id === t.resultat)?.dossier ?? ''
    } else {
      this.id = await gardien('travailNeuf')
      if (papier) { const { nom, octets, type } = await gardien('lire', papier.id); this.recus = [{ nom, octets, type, de: { coffre: papier.id } }]; this.source = { id: papier.id, nom }; this.papiers.add(papier.id) }
      if (transmis?.fichiers.length) await this.reprendre(transmis)
    }
    this.choisir = choisir
    this.poser()
  }
  /** Un travail venu d'Établi : ses pages d'abord, puis ce qui est posé dessus. */
  async reprendre({ nom, donnees, fichiers }) {
    const d = structuredClone(donnees)
    for (const f of fichiers) { const s = d.sources.find((x) => x.id === f.id); if (s) this.cles.add(s.cle = (await gardien('page', this.id, f.octets, { nom: f.nom })).cle) }
    d.sources = d.sources.filter((s) => fichiers.some((f) => f.id === s.id))
    await this.ranger(nom, d)
    Object.assign(this, { donnees: d, enregistre: true })
  }

  /** Ce que l'atelier y a posé, tel qu'il l'écrit ; et les pages auxquelles il a droit, telles que cette fenêtre les lui a données. */
  async ranger(nom, donnees, resultat) {
    const fini = rangement()
    await gardien('garderTravail', this.id, { nom, donnees, resultat, cles: [...this.cles] })
    fini()
  }
  pages(cle) { if (!this.cles.has(cle)) throw new Error('Ces pages ne sont pas de ce travail.'); return gardien('pages', this.id, cle) }

  // ---------- le cadre ----------
  poser() {
    const adresse = this.adresse = `etabli://a${crypto.randomUUID().replaceAll('-', '')}`, cadre = this.cadre = document.createElement('iframe'), hote = this.hote = document.createElement('section')
    hote.className = 'co-atelier'
    hote.setAttribute('aria-label', 'Atelier PDF du coffre')
    cadre.title = 'L’atelier PDF'
    // Les formulaires servent à ses petites fenêtres ; ses règles (protocole.js) interdisent qu'ils aillent où que ce soit.
    cadre.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms')
    this.recevoir = ({ origin, source, data }) => { if (origin === adresse && source === cadre.contentWindow && data?.sorte === 'demande') this.repondre(data) }
    addEventListener('message', this.recevoir)
    cadre.src = `${adresse}/outils/pdf/index.html${document.documentElement.dataset.theme === 'nuit' ? '?nuit' : ''}`
    hote.append(cadre)
    document.body.append(hote)
    this.ctx.surOuverture(true)
    cadre.focus()
  }
  envoyer(m, transferts = []) { this.cadre?.contentWindow?.postMessage(m, this.adresse, transferts) }
  evenement(quoi, donnees) { this.envoyer({ sorte: 'evenement', quoi, donnees }) }
  async repondre({ n, action, donnees = [] }) {
    let reponse
    const montre = MONTRENT.has(action) // une à la fois : une deuxième s'ouvrirait sous le clic destiné à la première
    try {
      if (!Object.hasOwn(REPONSES, action)) throw new Error(`Action inconnue : ${action}`)
      if (montre && this.montre) throw new Error('Une fenêtre est déjà ouverte.')
      if (montre) this.montre = true
      try { reponse = { valeur: await REPONSES[action].apply(this, donnees) } } finally { if (montre) this.montre = false }
    } catch (e) { reponse = { erreur: e?.message ?? String(e) } }
    this.envoyer({ sorte: 'reponse', n, reponse })
  }

  /** Attend que l'atelier ait rangé ce qui vient d'être posé ; pas plus longtemps : un document piégé a pu le bloquer. */
  garder(patience = 1400) {
    if (!this.cadre) return Promise.resolve()
    return new Promise((ok) => { this.garde = ok; this.evenement('avant-fermeture'); setTimeout(ok, patience) })
  }
  /** Rend faux si la personne préfère rester. */
  fermer() { return (this.enFermeture ??= this.refermer().finally(() => { this.enFermeture = null })) }
  async refermer() {
    if (!this.cadre) return true
    await this.garder(8000)
    // Des pages numérisées qu'il n'a jamais prises : elles ne se perdent pas avec lui.
    const seules = await garderRemises().catch(() => { this.reste = true; return [] })
    if (this.reste && !await confirmer({ chemin: 'coffre', titre: 'Fermer sans enregistrer', texte: 'Vos derniers changements n’ont pas pu être rangés dans le coffre : ils seraient perdus. Faites de la place sur le disque, puis réessayez.', oui: 'Fermer quand même', non: 'Rester ici', danger: true, prudent: true })) return false
    removeEventListener('message', this.recevoir)
    this.hote?.remove()
    this.cadre = null
    if (ouvert === this) ouvert = null
    reste('atelier', false)
    oublierRemises()
    this.ctx.surOuverture(false)
    await this.ctx.rafraichir()
    if (seules.length) message(`Les pages numérisées n’étaient pas encore dans ce PDF. Elles sont dans le coffre : « ${seules[0]} »`)
    else if (this.resultat && this.change) message('Vos derniers changements restent dans l’atelier, pas encore dans le document : rouvrez-le pour l’enregistrer.')
    return true
  }

  // ---------- les sorties ----------
  /** Le PDF fini : dans le coffre, à la place de celui d'où il vient, ou dehors. */
  async enregistrer({ nom, octets }) {
    const tous = await gardien('lister', {}), noms = nomsDe(tous, this.ctx.etat().dossiers), la = tous.find((d) => d.id === (this.resultat || this.source?.id)), remplace = la?.type === 'application/pdf' ? la : null
    const r = await demanderOu({ nom: sansFin(nom), dossier: this.dossier, noms, remplace, sien: !!this.resultat && la?.id === this.resultat, pris: new Set(tous.map((d) => `${d.dossier}/${d.nom}`.toLowerCase())) })
    if (!r) return
    if (r.ou === 'dehors') {
      const ou = await demander('ou', `${r.nom}.pdf`)
      if (!ou) return
      await gardien('sortirFait', ou, octets, r.nom)
      return direSorti(ou.chemin)
    }
    let id
    if (r.ou === 'place') {
      // Ce travail se sert des pages de celui qu'il va remplacer : il les garde, pour rester modifiable.
      if (this.id && remplace.sha256 && this.cles.has(remplace.sha256)) await gardien('garderPages', this.id, remplace.id)
      await gardien('remplacer', remplace.id, octets, { nom: `${r.nom}.pdf` })
      id = remplace.id
    } else ({ id } = await gardien('ecrire', `${r.nom}.pdf`, octets, { type: 'application/pdf', dossier: r.dossier, genre: la?.choisi ?? '' }))
    if (this.enregistre) await gardien('lierTravail', this.id, id)
    Object.assign(this, { resultat: id, change: false, dossier: r.ou === 'place' ? remplace.dossier : r.dossier })
    await this.ctx.rafraichir()
    message(`« ${r.nom}.pdf » est rangé dans le coffre${r.ou === 'place' ? '. Celui d’avant est à la corbeille, pour trente jours' : r.dossier ? `, dans « ${lisible(r.dossier)} »` : ''}`, ['Sortir une copie', tenter(() => sortirOriginal(id, `${r.nom}.pdf`))], ['Revenir au coffre', tenter(() => this.fermer())])
  }
}

/** Ce qui ouvre une petite fenêtre devant lui. */
const MONTRENT = new Set(['coffre.choisir', 'coffre.numeriser', 'coffre.contact', 'coffre.enregistrer', 'coffre.imprimer', 'coffre.fermer'])
/** Tout ce que l'atelier peut demander. `this` : la séance. */
const REPONSES = {
  'coffre.activite': () => actif(),
  'coffre.reste'(oui) { this.reste = !!oui; reste('atelier', this.reste) },
  'coffre.depart'() { const { recus, choisir } = this; this.recus = []; return { ...(this.donnees ? { id: this.id, donnees: this.donnees } : { id: null, recus }), choisir } },
  'fenetre.prete'() { this.garde?.() },
  'coffre.fermer'() { return this.fermer() },
  /** De la fiche d'Établi : la signature, et de quoi remplir une case. */
  'fiche.lire': () => demander('fiche'),

  // ---------- ce qui est posé sur les pages ----------
  async 'documents.creer'(outil, { titre, donnees }) { this.change = true; await this.ranger(titre, donnees, this.resultat); this.enregistre = true; return { id: this.id, modifie: '' } },
  async 'documents.ecrire'(id, { titre, donnees }) { this.change = true; await this.ranger(titre, donnees); return { modifie: '' } },
  /** Ses pages, et seulement celles qu'on lui a données : une empreinte devinée, ou qu'il s'attribue, ne donne rien. */
  async 'pdf.source'(cle) { return (await this.pages(cle)).octets },
  async 'pdf.garder'(octets) { const { cle } = await gardien('page', this.id, octets, { papiers: [...this.papiers] }); this.cles.add(cle); return { cle } },
  async 'coffre.choisir'(ou) { const l = await choisirPapiers(ou === 'etabli' ? 'etabli' : 'coffre'); for (const { de } of l) if (de?.coffre) this.papiers.add(de.coffre); return l },
  /** Des feuilles, du scanner à ce PDF : la fenêtre du coffre les numérise, et il ne reçoit que ce qu'on garde. */
  'coffre.numeriser'() { return numeriserIci({ dossier: this.dossier, prudent: true }) },
  'coffre.recues'() { recues() },
  async 'coffre.contact'() { const c = await choisirContact({ dit: 'L’atelier reçoit ce que vous choisissez : son nom, ses adresses, ses numéros. Rien ne quitte le coffre.', adresses: false, mefiant: true }); return c && { titre: c.titre, valeurs: valeursDe(c.contact) } },
  /** Quelques pages, dans un autre travail, qui a les siennes à lui. */
  async 'coffre.extraire'({ nom, donnees }) {
    const id = await gardien('travailNeuf')
    for (const { cle } of donnees.sources) { const p = await this.pages(cle); await gardien('page', id, p.octets, { nom: p.nom, papiers: [p.papier] }) }
    await gardien('garderTravail', id, { nom, donnees, cles: donnees.sources.map((s) => s.cle) })
    const { ctx, dossier } = this
    setTimeout(tenter(async () => { if (!await ouvrirAtelier({ travail: id }, ctx)) return; ouvert.dossier = dossier; message(`« ${nom} » : un autre PDF, avec ces pages. Celui d’avant est dans la liste du coffre.`) }))
  },

  // ---------- ce qu'il ne peut pas faire seul ----------
  /** Un cadre ne s'imprime pas seul : ce qui est posé se dessine dans cette fenêtre, une fois vérifié que ce ne sont que des nombres, des textes et un tracé. */
  async 'coffre.couches'(quoi) {
    const { S, mesures, reponses } = couchesPropres(quoi), zone = document.createElement('div'), style = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('../outils/pdf/poses.css', import.meta.url).href })
    zone.id = 'couches'
    zone.setAttribute('aria-hidden', 'true')
    try {
      await new Promise((ok, ko) => { style.addEventListener('load', ok); style.addEventListener('error', () => ko(new Error('Ce qui est posé sur les pages ne s’est pas dessiné.'))); document.head.append(style) })
      document.body.append(zone)
      const places = await dessinerCouches(zone, S, mesures, reponses)
      return { couches: places.length ? await demander('couches') : null, places }
    } finally { zone.remove(); style.remove() }
  },
  'coffre.enregistrer'(fait) { return this.enregistrer(fait) },
  async 'coffre.imprimer'({ nom, octets, pages, reelle }) { await imprimerPapier({ id: this.resultat || this.source?.id || null, nom: `${sansFin(nom)}.pdf`, octets, pages: +pages || 0, reelle: reelle !== false, prudent: true }) },
}

/** Sous quel nom, et où ? `remplace` : le document dont il peut prendre la place ; `sien` : c'est ce travail qui l'avait fait ; `pris` : les noms déjà là. */
function demanderOu({ nom, dossier, noms, remplace, sien, pris }) {
  // Le même nom que l'original, au même endroit, ne se distinguerait pas de lui.
  let propose = nom
  for (let i = 1; !sien && pris.has(`${dossier}/${propose}.pdf`.toLowerCase()); i++) propose = i === 1 ? `${nom} (complété)` : `${nom} (complété ${i})`
  const choix = (valeur, coche, titre, dit, plus = '') => html`<label class="as-case en-choix"><input type="radio" name="ou" value="${valeur}" ${coche && 'checked'}><span><b>${titre}</b><small>${dit}</small>${plus}</span></label>`
  return new Promise((repondre) => {
    let reponse = null
    const d = document.createElement('dialog')
    d.className = 'as-fenetre et-question en-fenetre'
    d.setAttribute('aria-labelledby', 'co-ou')
    poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre</p><button class="as-fenetre__fermer" type="button" data-non>Fermer (Échap)</button></div>
      <form class="as-fenetre__corps" autocomplete="off"><h2 id="co-ou" class="as-titre as-titre--section-ecran">Enregistrer le PDF</h2>
        <label class="as-champ"><span class="as-champ__libelle">Nom du fichier</span><input class="as-champ__saisie" name="nom" value="${propose}" required maxlength="110"></label>
        <fieldset class="en-ou"><legend class="as-champ__libelle">Où</legend>
          ${choix('coffre', !sien, 'Dans le coffre', 'Un document de plus, chiffré comme les autres.', html`<input class="as-champ__saisie" name="dossier" list="co-ou-dossiers" value="${lisible(dossier)}" placeholder="Sans dossier" aria-label="Dossier"><datalist id="co-ou-dossiers">${noms.map((n) => html`<option value="${lisible(n)}"></option>`)}</datalist>`)}
          ${remplace && choix('place', sien, `À la place de « ${remplace.nom} »`, 'Celui d’avant reste trente jours dans la corbeille du coffre.')}
          ${choix('dehors', false, 'Sur l’ordinateur, en clair', 'Il sort du coffre : tout programme pourra le lire. Vous choisissez l’endroit juste après.')}</fieldset>
        <div class="et-question__choix"><button class="as-bouton" type="submit">Enregistrer</button><button class="as-bouton as-bouton--ouvert" type="button" data-non>Annuler</button></div></form>`)
    document.body.append(d)
    const f = $('form', d)
    f.dossier.addEventListener('focus', () => { f.querySelector('[value=coffre]').checked = true })
    // À la place de l'original, il en garde le nom, tant qu'on n'en a pas tapé un autre.
    f.addEventListener('change', (e) => { if (e.target.name === 'ou' && [propose, nom].includes(f.nom.value)) f.nom.value = e.target.value === 'place' ? sansFin(remplace.nom) : propose })
    f.addEventListener('submit', (e) => { e.preventDefault(); reponse = { nom: sansFin(f.nom.value.trim()) || propose, ou: new FormData(f).get('ou'), dossier: connu(cheminPropre(f.dossier.value), noms) }; d.close() })
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-non]')) d.close() })
    d.addEventListener('close', () => { d.remove(); repondre(reponse) })
    montrer(d, null, true)
  })
}
