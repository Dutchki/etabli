// Les exemplaires : à chacun le sien. Un document qu'on envoie porte une référence à lui, et le coffre retient à qui elle est.
// S'il reparaît un jour, sur Internet ou sur un bureau, on sait lequel c'est.
//
// Un exemplaire est un document du coffre comme un autre, avec en plus `exemplaire` : { ref, numero, pour, de, source, marques }.
// Le fichier exact qui est parti y reste, et tout ce qui protège les documents les protège aussi : la relecture, la corbeille,
// le changement de clé, les sauvegardes. Il n'y a pas de registre à part qui pourrait se perdre.
//
// Ici aussi, la preuve de date de n'importe quel document : `preuve`, { ots, demandee, bloc }. Le réseau n'est pas ici : le
// gardien le demande au processus principal, qui ne porte que des empreintes (horodatage.js).

import { createHash, randomInt, randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { REFERENCE, enClair, lire as lireMarques, motif, ressembler } from '../../interface/coffre/marque.js'
import { renommer } from '../../interface/coffre/noms.js'
import { dire, ecrireACote, fiche, idNeuf, maintenant, simple, sortir } from './coffre.js'
import { attentes, blocs, completer, ecrire, lire, nouvelle } from './ots.js'
import { PLACE, empreinteCertificat, nouvelleSignature, signerPdf } from './signature.js'

/**
 * Une marque abîmée ressemble à celle-ci : à partir de quand le dire ? Mesuré sur des images abîmées par le calcul : à cinq
 * millimètres, la bonne est toujours au-dessus de 0,83. Deux références différentes, sur cinq milliards de paires, ne se
 * ressemblent jamais à plus de 0,66 (docs/exemplaires.md).
 */
export const SUR = 0.68, PEUT_ETRE = 0.58
/** Du plus sûr au moins sûr : ce qui dit à qui est un fichier. */
const PREUVES = ['exact', 'suite', 'cachee', 'imprimee', 'ressemble']
/**
 * Une preuve demandée aujourd'hui ne peut mener qu'à un bloc récent, qui a coûté un travail énorme (horodatage.js). Un bloc des
 * débuts, lui, se refait en une minute, avec la date qu'on veut. L'horloge d'ici ne compte pas : elle est peut-être fausse.
 */
const PREMIER_BLOC = 900000

const garder = (l, bon) => (Array.isArray(l) ? l.filter(bon).slice(0, 400) : [])
const enOctets = (x) => Buffer.from(x.buffer ?? x, x.byteOffset ?? 0, x.byteLength)

export class Exemplaires {
  /** `demander` : ('envoyer' | 'suite' | 'bloc', …) → ce que le réseau en rapporte */
  constructor(coffre, demander = async () => { throw new Error('Pas de réseau ici.') }) { Object.assign(this, { coffre, demander, motifs: new Map() }) }
  get tous() { this.coffre.exiger(); return this.coffre.index.documents.filter((d) => d.exemplaire) }
  trouver(id) { const d = this.coffre.trouver(id); if (!d.exemplaire) throw dire('Ce n’est pas un exemplaire.'); return d }
  /** Un seul par référence : le même peut être au registre et, depuis un coffre d'avant, à la corbeille. */
  get distincts() { const par = new Map(); for (const d of this.tous) { const { ref } = d.exemplaire; if (!par.has(ref) || (par.get(ref).supprime && !d.supprime)) par.set(ref, d) } return [...par.values()] }

  // ---------- en faire un ----------
  /** Une référence que personne n'a, et ce qu'on avait choisi la dernière fois. */
  preparer() {
    const prises = new Set(this.tous.map((d) => d.exemplaire.ref))
    let ref
    do ref = String(randomInt(1e10)).padStart(10, '0'); while (prises.has(ref) || /^00000|00000$/.test(ref)) // un zéro tout seul se confond, dans une page
    return { ref, numero: randomUUID(), marques: this.coffre.index.marques ?? null, pour: [...new Set(this.tous.map((d) => d.exemplaire.pour))].slice(-40), signature: this.signature, place: PLACE.octets }
  }
  /**
   * Le range, puis le sort. D'abord dans le coffre : un exemplaire parti sans y être ne dirait rien à personne.
   * `octets` : le PDF marqué par la visionneuse, avec la place d'une signature s'il faut `signer`. `remplacer` : la personne a
   * choisi d'écraser ce qui était à cette place.
   */
  sortir({ octets, nom, chemin, remplacer = false, exemplaire, signer = false, date = false }) {
    const c = this.coffre
    return c.chacun(async () => {
      c.exiger()
      c.exigerReconnu()
      if (this.tous.some((d) => d.exemplaire.ref === exemplaire.ref)) throw dire('Cette référence est déjà celle d’un autre exemplaire. Recommencez.')
      if (signer && !c.index.signature) throw dire('Il faut d’abord créer votre signature.')
      const o = signer ? signerPdf(octets, c.index.signature) : enOctets(octets), quand = maintenant()
      const f = fiche({ id: idNeuf(), nom, exemplaire: { ...exemplaire, marques: { ...exemplaire.marques, signature: signer } }, ajoute: quand })
      if (!f.exemplaire) throw dire('Il manque quelque chose à cet exemplaire : recommencez.')
      const depose = await c.deposer(f, o.length, [o], false), oublier = () => rm(c.chemin('documents', depose.fichier), { force: true }).catch(() => {})
      // Il est écrit en entier à côté de sa place avant d'être dit donné : ce qui peut rater rate maintenant.
      const dehors = await ecrireACote(chemin, [o], { remplacer }).catch(async (e) => { await oublier(); throw e })
      await c.appliquer((index) => {
        index.documents.push({ ...f, ...depose, taille: o.length })
        index.marques = { ...f.exemplaire.marques, date: !!date }
        c.noter(`Exemplaire sorti pour ${f.exemplaire.pour} (${enClair(f.exemplaire.ref)})`, f.exemplaire.de)
      }).catch(async (e) => { await dehors.oublier(); await oublier(); throw e })
      try { await dehors.poser() } catch (e) {
        // Il n'est pas parti : il n'a pas à être au registre.
        await c.appliquer((index) => { c.oter(index.documents.filter((d) => d.id === f.id)); c.noter('Exemplaire non sorti : le fichier n’a pas pu être écrit', f.exemplaire.de) }).catch(() => {})
        await c.balayer()
        throw e
      }
      return { id: f.id, ref: f.exemplaire.ref }
    })
  }

  resume(d) {
    const { exemplaire: x, preuve: p } = d
    return { id: d.id, nom: d.nom, type: d.type, taille: d.taille, sha256: d.sha256, note: d.note, le: d.ajoute, supprime: d.supprime ?? null, ref: x.ref, pour: x.pour, de: x.de, source: x.source, deja: x.deja ?? [], marques: x.marques, preuve: this.etatPreuve(p) }
  }
  etatPreuve(p) { return p ? { etat: p.bloc ? 'faite' : 'attente', demandee: p.demandee, ...(p.bloc ?? {}) } : null }
  un(id) { return this.resume(this.trouver(id)) }
  /** Les derniers donnés d'abord. `source` : ceux d'un seul document. */
  lister({ demande = '', source = null } = {}) {
    const mots = simple(demande).split(/\s+/).filter(Boolean)
    return this.tous.filter((d) => !d.supprime && (source === null || d.exemplaire.source === source)).filter((d) => { const x = d.exemplaire, t = simple(`${x.pour} ${x.de} ${d.nom} ${d.note} ${x.ref} ${enClair(x.ref)}`); return mots.every((m) => t.includes(m)) }).map((d) => this.resume(d)).sort((a, b) => (a.le < b.le ? 1 : -1))
  }
  /** On s'est trompé de nom, ou on veut noter quelque chose. Le nom va aussi dans le fichier : le registre se refait de lui si la liste se perd. Et le nom du fichier suit. */
  async corriger(id, { pour, note }) {
    const c = this.coffre, d = this.trouver(id), neuf = pour?.trim()
    if (neuf && neuf !== d.exemplaire.pour) await c.reecrire(id, { nom: renommer(d.nom, d.exemplaire.pour, neuf), note: note ?? d.note, exemplaire: { ...d.exemplaire, pour: neuf } }, 'Nom corrigé sur un exemplaire')
    else if (note !== undefined && note !== d.note) await c.changer(() => { c.exigerReconnu(); const la = this.trouver(id); la.note = fiche({ ...la, note }).note })
    return this.un(id)
  }

  // ---------- à qui est-il ? ----------
  /**
   * @param {{ octets?: Uint8Array, numeros?: string[], refs?: string[], dessinees?: string[], lues?: Float32Array[] }} trouve
   *   le fichier lui-même, et ce que la visionneuse y a lu : ce qui y est caché, les marques qui y sont tracées, celles d'une image
   * @returns {{ siens: object[], inconnues: { ref: string, venus: string[] }[], original: string | null }}
   *   Chacun a `comment`, la meilleure des PREUVES ; `aussi`, ceux qu'on a faits d'après lui, qui portent aussi ses marques.
   *   `inconnues` : des références qui ne sont pas au registre, et à qui sont les exemplaires faits d'après, s'il y en a : elle en a
   *   été effacée. `original` : un document du coffre est ce fichier-là, à l'octet près.
   */
  identifier({ octets = null, ...lu }) {
    // Ce qui a été lu vient d'un fichier trouvé quelque part, par la visionneuse : seul passe ce qui a la bonne forme.
    const reference = (x) => typeof x === 'string' && REFERENCE.test(x), { numeros, refs, dessinees, lues } = { numeros: garder(lu.numeros, (x) => typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x)), refs: garder(lu.refs, reference), dessinees: garder(lu.dessinees, reference), lues: garder(lu.lues, (x) => x instanceof Float32Array && x.length === 100 && x.every(Number.isFinite)) }
    let original = null
    const l = this.distincts, par = new Map(), noter = (d, comment, plus = {}) => { const x = par.get(d.id); if (!x || PREUVES.indexOf(comment) < PREUVES.indexOf(x.comment)) par.set(d.id, { ...this.resume(d), ...plus, comment }) }
    if (octets) {
      // Son empreinte, et celle de chaque début qui aurait la taille d'un des nôtres : en une seule lecture.
      const o = enOctets(octets), suite = createHash('sha256'), debuts = new Map()
      let i = 0
      for (const n of [...new Set(l.map((d) => d.taille))].filter((n) => n < o.length).sort((a, b) => a - b)) { suite.update(o.subarray(i, n)); i = n; debuts.set(n, suite.copy().digest('hex')) }
      const h = suite.update(o.subarray(i)).digest('hex')
      for (const d of l) {
        if (d.sha256 === h) noter(d, 'exact')
        // Beaucoup d'outils ajoutent à la fin sans toucher au reste. Mais ce qu'ils ajoutent peut remplacer ce qui se voit.
        else if (debuts.get(d.taille) === d.sha256) noter(d, 'suite', { ajoute: o.length - d.taille })
      }
      original = this.coffre.index.documents.find((d) => !d.exemplaire && d.sha256 === h)?.nom ?? null
    }
    const n = new Set(numeros), r = new Set(refs), vues = new Set([...dessinees, ...lireMarques(lues)])
    for (const d of l) {
      if (n.has(d.exemplaire.numero) || r.has(d.exemplaire.ref)) noter(d, 'cachee')
      if (vues.has(d.exemplaire.ref)) noter(d, 'imprimee')
    }
    if (lues.length && l.length) {
      const motifs = new Map(l.map(({ exemplaire: { ref } }) => { if (!this.motifs.has(ref)) this.motifs.set(ref, motif(ref)); return [ref, this.motifs.get(ref)] }))
      // Une page peut en réunir plusieurs : chaque endroit parle pour lui.
      for (const cases of lues) {
        const m = ressembler([cases], motifs)
        if (!m || m.accord < PEUT_ETRE || m.avance < 0.1) continue
        for (const d of l) if (d.exemplaire.ref === m.ref) noter(d, m.accord >= SUR ? 'imprimee' : 'ressemble', { accord: m.accord })
      }
    }
    // Fait d'après un autre, un exemplaire porte aussi la marque de celui-là : c'est le dernier fait qui parle.
    const vus = [...par.values()], derniers = vus.filter((x) => !vus.some((y) => y !== x && y.comment !== 'ressemble' && this.trouver(y.id).exemplaire.deja?.includes(x.ref)))
    for (const x of derniers) { const aussi = ['exact', 'suite'].includes(x.comment) ? [] : l.filter((d) => d.exemplaire.deja?.includes(x.ref)).map((d) => d.exemplaire.pour); if (aussi.length) x.aussi = [...new Set(aussi)].slice(0, 6) }
    // Celles qu'on ne connaît pas ; mais pas celle d'un exemplaire effacé, quand celui qui en vient est là.
    const connues = new Set([...l.map((d) => d.exemplaire.ref), ...derniers.flatMap((x) => x.deja)]), inconnues = [...new Set([...refs, ...vues])].filter((x) => !connues.has(x))
    return { siens: derniers.sort((a, b) => PREUVES.indexOf(a.comment) - PREUVES.indexOf(b.comment)), inconnues: inconnues.map((ref) => ({ ref, venus: [...new Set(l.filter((d) => d.exemplaire.deja?.includes(ref)).map((d) => d.exemplaire.pour))].slice(0, 6) })), original }
  }
  /**
   * Les chiffres qu'on arrive à lire : « 48217 73509 », « 482?7 ??509 », ou un bout. Un ou deux mal lus : on propose les plus proches.
   * @returns {{ siens: object[], pres: boolean }}
   */
  chercher(tape) {
    const t = String(tape).replace(/[\s.\-–]/g, '').replace(/[^\d]/g, '?'), l = this.distincts, rendre = (x, pres = false) => ({ siens: x.map((d) => this.resume(d)), pres })
    if ((t.match(/\d/g)?.length ?? 0) < 3 || t.length > 10) return rendre([])
    const colle = (ref, ici) => [...t].every((c, i) => c === '?' || c === ref[ici + i]), justes = l.filter(({ exemplaire: { ref } }) => Array.from({ length: 11 - t.length }, (_, i) => i).some((i) => colle(ref, i)))
    if (justes.length || t.length < 10) return rendre(justes)
    const ecart = (ref) => [...t].filter((c, i) => c !== '?' && c !== ref[i]).length
    return rendre(l.map((d) => [ecart(d.exemplaire.ref), d]).filter(([e]) => e <= 2).sort((a, b) => a[0] - b[0]).map(([, d]) => d), true)
  }

  // ---------- la signature ----------
  /** Ce qu'on peut en dire : jamais la clé. */
  get signature() { const s = this.coffre.index?.signature; return s ? { nom: s.nom, mail: s.mail, cree: s.cree, empreinte: empreinteCertificat(s) } : null }
  async creerSignature({ nom, mail }) {
    this.coffre.exiger()
    this.coffre.exigerReconnu()
    const s = await nouvelleSignature({ nom, mail })
    await this.coffre.changer((index) => { this.coffre.exigerReconnu(); index.signature = s; this.coffre.noter('Signature créée', s.nom) })
    return this.signature
  }
  /** Le certificat, à donner à qui veut vérifier : il ne contient que la clé publique. */
  async certificat(chemin, options) { this.coffre.exiger(); await sortir(chemin, [Buffer.from(this.coffre.index.signature.certificat, 'base64')], options) }

  // ---------- la date ----------
  /** Demande la preuve qu'un document existe aujourd'hui. Seule part une empreinte mêlée de hasard : elle ne dit rien de lui, même à qui l'aurait. */
  async prouver(id) {
    this.coffre.exiger()
    this.coffre.exigerReconnu()
    const { preuve: deja, sha256: empreinte } = this.coffre.trouver(id)
    if (deja) return this.etatPreuve(deja)
    const { preuve, engagement } = nouvelle(empreinte)
    let recues = 0
    for (const r of await this.demander('envoyer', engagement)) try { completer(preuve, engagement, Buffer.from(r, 'base64')); recues++ } catch { /* une réponse qui ne se lit pas ne compte pas */ }
    if (!recues) throw dire('Les serveurs qui datent les empreintes n’ont rien répondu d’utile. Réessayez plus tard.', 'reseau')
    return this.coffre.changer(() => {
      this.coffre.exigerReconnu()
      const la = this.coffre.trouver(id)
      if (la.sha256 !== empreinte) throw dire('Ce document vient de changer : demandez à nouveau la preuve de sa date.')
      la.preuve = { ots: ecrire(preuve).toString('base64'), demandee: maintenant() }
      this.coffre.noter('Preuve de date demandée', la.nom)
      return this.etatPreuve(la.preuve)
    })
  }
  /** Va chercher la suite des preuves qui attendent leur bloc. Sans réseau, rien ne change. Rend combien sont arrivées. */
  async suivre() {
    let arrivees = 0
    if (this.coffre.alertes.doute?.quoi === 'cle') return arrivees // ce coffre n'est peut-être pas le sien
    for (const { id, sha256: empreinte, preuve } of this.coffre.index.documents.filter((d) => d.preuve && !d.preuve.bloc)) {
      const changer = (neuve) => this.coffre.changer((index) => {
        const d = index.documents.find((x) => x.id === id)
        if (d?.sha256 !== empreinte || !d.preuve) return // effacé, ou changé, pendant ce temps
        if (neuve) d.preuve = neuve
        else delete d.preuve
        if (!neuve || neuve.bloc) this.coffre.noter(neuve ? 'Date prouvée' : 'Preuve de date illisible, à redemander', d.nom)
      })
      let p, change = false
      try { p = lire(Buffer.from(preuve.ots, 'base64'), empreinte) } catch { await changer(null); continue }
      for (const a of attentes(p)) try { const s = await this.demander('suite', a.adresse, a.engagement); if (s) change = completer(p, a.engagement, Buffer.from(s, 'base64')) || change } catch { /* plus tard */ }
      const bloc = await this.trouverBloc(p)
      if (!this.coffre.ouvert) return arrivees
      if (!change && !bloc) continue
      await changer({ ...preuve, ots: ecrire(p).toString('base64'), ...(bloc ? { bloc } : {}) })
      if (bloc) arrivees++
    }
    return arrivees
  }
  /** Le premier bloc où mène la preuve, s'il est vraiment ce qu'elle annonce. */
  async trouverBloc(p) {
    for (const b of blocs(p)) try {
      if (b.hauteur < PREMIER_BLOC) continue
      const r = await this.demander('bloc', b.hauteur)
      if (r?.racine === b.racine) return { hauteur: b.hauteur, date: r.date, temoins: r.temoins }
    } catch { /* un explorateur muet : au prochain passage */ }
    return null
  }
  /** Le fichier .ots, à garder avec le document : l'outil officiel et le site d'OpenTimestamps le lisent. */
  async preuveDans(id, chemin, options) { const d = this.coffre.trouver(id); if (!d.preuve) throw dire('Ce document n’a pas de preuve de date.'); await sortir(chemin, [Buffer.from(d.preuve.ots, 'base64')], options) }
}
