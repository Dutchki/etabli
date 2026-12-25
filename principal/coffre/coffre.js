// Le coffre : des documents chiffrés, dont ni le nom, ni la taille exacte, ni le nombre de corbeille ne se lisent du dehors.
//
//   Coffre/cle.age               24 mots, la clé de tout le reste, chiffrés par la phrase
//   Coffre/index.age             la liste : noms, dossiers, notes, empreintes ; chiffrée par les 24 mots
//   Coffre/documents/….age       un document par fichier, sous un nom au hasard ; de même
//   Coffre/.anciens/             les index d'avant, de même
//
// Tout est au format age (https://age-encryption.org), écrit par la bibliothèque de son auteur : l'outil « age » de
// n'importe quelle distribution l'ouvre, sans Établi. La clé étant un secret partagé et non une clé publique, personne
// ne peut fabriquer un faux document : ce qui se déchiffre a été écrit par ce coffre.
//
// Ce module ne connaît ni fenêtre, ni Electron. Dans l'application, il vit dans un programme à part (gardien.js) :
// verrouiller, c'est arrêter ce programme, et rendre sa mémoire.

import { createHash, randomBytes } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, mkdir, open, readFile, readdir, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { Decrypter, Encrypter } from 'age-encryption'
import { ecrireFichier, ecrireJSON, existe, lireJSON } from '../dossier.js'
import { SOLIDE, enMots, normaliser, nouvelleCle, solidite, verifierMots } from './mots.js'
import * as tar from './tar.js'

// Le coût d'un essai. La phrase : un gigaoctet de mémoire et quelques secondes. La clé fait 256 bits : rien à ralentir.
const TRAVAIL = { phrase: 20, cle: 10 }
export const MAXIMUM = 512 * 1024 ** 2 // un document plus gros tiendrait mal dans la mémoire où on le regarde
// Ce qu'on accepte d'un fichier du dossier : quelqu'un pourrait y avoir posé autre chose.
const TRAVAIL_ACCEPTE = 14, TAILLE_ACCEPTEE = 1024 ** 3
const JOUR = 24 * 3600 * 1000, CORBEILLE = 30 * JOUR, ANCIENS = 20

const TYPES = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif',
  txt: 'text/plain', md: 'text/plain', csv: 'text/plain', json: 'text/plain', log: 'text/plain', xml: 'text/plain', html: 'text/plain', eml: 'text/plain', ics: 'text/plain', vcf: 'text/plain',
}
export const typeDe = (nom) => TYPES[extname(nom).slice(1).toLowerCase()] ?? 'application/octet-stream'

export const LISEZ_MOI = `Ce coffre est chiffré. Établi l'ouvre avec votre phrase.

Sans Établi, avec l'outil « age » (https://age-encryption.org, paquet « age » de Debian) :

  age -d cle.age
      demande votre phrase, et affiche 24 mots : la clé de tout le reste.
      Phrase oubliée ? Les mêmes 24 mots sont sur votre feuille de secours.

  age -d index.age
      demande les 24 mots, tels quels, avec leurs tirets. Affiche la liste :
      quel fichier est quel document.

  age -d documents/<fichier>.age | tar x
      demande les 24 mots, et sort le document sous son vrai nom.

Tout d'un coup, avec age 1.3 ou plus récent :

  export AGE_PASSPHRASE='les 24 mots'
  for f in documents/*.age; do age -d -j batchpass "$f" | tar x --exclude=etabli.json; done

Ne renommez et ne supprimez rien ici : passez par Établi. Pour sauvegarder, copiez tout le dossier.
`

const empreinte = (b) => createHash('sha256').update(b).digest('hex')
const maintenant = () => new Date().toISOString()
const texte = (v, max) => String(v ?? '').normalize('NFC').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').slice(0, max)
const nomPropre = (v) => texte(v, 180).replace(/[\\/\n\t]+/g, ' ').trim() || 'Sans nom'
const jourPropre = (v) => (/^\d{4}-\d\d-\d\d$/.test(v ?? '') ? v : '')

async function chiffrer(contenu, secret, travail) {
  const e = new Encrypter()
  e.setPassphrase(secret)
  e.setScryptWorkFactor(travail)
  return e.encrypt(contenu)
}
async function dechiffrer(octets, secret) {
  const d = new Decrypter()
  d.addPassphrase(secret)
  return Buffer.from(await d.decrypt(new Uint8Array(octets.buffer, octets.byteOffset, octets.byteLength)))
}
/** Les octets d'un fichier du dossier, et rien d'autre à sa place : ni un lien, ni un fichier démesuré. */
async function octetsDe(chemin) {
  const s = await lstat(chemin)
  if (!s.isFile() || s.size > TAILLE_ACCEPTEE) throw dire('Ce fichier n’est pas un fichier du coffre.', 'abime')
  return readFile(chemin)
}
/** De même, pour un fichier à déchiffrer : l'ouvrir ne doit pas prendre des minutes. Un dossier piégé n'empêche pas de lire le reste. */
async function lireBrut(chemin, travail = TRAVAIL_ACCEPTE) {
  const b = await octetsDe(chemin), cout = /^age-encryption\.org\/v1\n-> scrypt \S+ (\d{1,2})\n/.exec(b.subarray(0, 200).toString('latin1'))?.[1]
  if (!(+cout <= travail)) throw dire('Ce fichier n’est pas un fichier du coffre.', 'abime')
  return b
}
/** Des espaces à la fin d'un texte : sa taille exacte ne se lit pas. */
const rembourrer = (t) => { const b = Buffer.from(t, 'utf8'); return new Uint8Array(Buffer.concat([b, Buffer.alloc(tar.arrondir(b.length) - b.length, 0x20)])) }

/** Une erreur que la fenêtre montre telle quelle. */
const dire = (message, code) => Object.assign(new Error(message), { code })

export class Coffre {
  /**
   * @param {string} racine  le dossier du coffre
   * @param {{ memoire?: string, travail?: number }} options
   *   `memoire` : un fichier hors du coffre, qui retient le dernier index vu ; `travail` : le coût d'un essai, moindre dans les essais du code
   */
  constructor(racine, { memoire = null, travail = TRAVAIL.phrase } = {}) {
    Object.assign(this, { racine, memoire, travail, mots: null, index: null, alertes: {} })
    this.tour = Promise.resolve()
  }
  chemin(...m) { return join(this.racine, ...m) }
  get ouvert() { return !!this.index }
  /** Une écriture à la fois. */
  chacun(action) { const r = this.tour.catch(() => {}).then(action); this.tour = r; return r }
  exiger() { if (!this.index) throw dire('Le coffre est verrouillé.', 'verrouille') }

  // ---------- créer, ouvrir ----------
  /** Même sans sa clé, un coffre en est un : on ne crée rien par-dessus, la feuille de secours l'ouvre. */
  static async existe(racine) {
    if (await existe(join(racine, 'cle.age')) || await existe(join(racine, 'index.age'))) return true
    return (await readdir(join(racine, 'documents')).catch(() => [])).some((n) => n.endsWith('.age'))
  }

  /** Un renouvellement de clé coupé net (panne de courant) se termine ou s'efface ici. */
  static async reparer(racine) {
    const [neuf, ancien] = [`${racine}.nouveau`, `${racine}.ancien`]
    if (!(await existe(racine)) && await existe(ancien) && await existe(neuf)) await rename(neuf, racine)
    if (await Coffre.existe(racine)) for (const d of [neuf, ancien]) await rm(d, { recursive: true, force: true })
  }

  /** Crée le coffre et l'ouvre. Rend les 24 mots de la feuille de secours. */
  async creer(phrase) {
    if (await Coffre.existe(this.racine)) throw dire('Il y a déjà un coffre ici.')
    exigerSolide(phrase)
    await mkdir(this.chemin('documents'), { recursive: true, mode: 0o700 })
    const mots = enMots(nouvelleCle())
    await ecrireFichier(this.chemin('LISEZ-MOI.txt'), LISEZ_MOI)
    this.mots = mots
    this.index = { coffre: 1, version: 0, precedent: '', cree: maintenant(), documents: [], effaces: [], journal: [] }
    this.surDisque = null
    this.noter('Coffre créé')
    await this.ecrireCle(phrase)
    await this.ecrireIndex()
    // Relu depuis le disque avant de dire que c'est fait.
    if ((await dechiffrer(await readFile(this.chemin('cle.age')), normaliser(phrase))).toString('utf8').trim() !== mots) throw new Error('Le coffre écrit ne se relit pas.')
    return { mots }
  }
  async ecrireCle(phrase) { await ecrireFichier(this.chemin('cle.age'), await chiffrer(new TextEncoder().encode(`${this.mots}\n`), normaliser(phrase), this.travail)) }

  /** Retrouve les 24 mots avec la phrase. Prend quelques secondes : c'est ce qui décourage de deviner. */
  async motsAvec(phrase) {
    let clair
    try { clair = await dechiffrer(await lireBrut(this.chemin('cle.age'), 20), normaliser(phrase)) } catch (e) {
      if (/no identity matched/.test(e.message)) throw dire('Ce n’est pas la bonne phrase.', 'phrase')
      if (e.code === 'ENOENT') throw dire('Il n’y a pas de coffre ici.')
      throw dire('Le fichier de la clé est abîmé. Ouvrez avec la feuille de secours : il sera refait.', 'cle')
    }
    return verifierMots(clair.toString('utf8'))
  }
  async ouvrir(phrase) { return this.ouvrirAvec(await this.motsAvec(phrase)) }

  /** Avec la feuille de secours : une nouvelle phrase remplace celle qui est perdue. */
  async ouvrirAvecMots(mots, phrase) {
    exigerSolide(phrase)
    const r = await this.ouvrirAvec(verifierMots(mots))
    await this.ecrireCle(phrase)
    this.noter('Ouvert avec la feuille de secours, phrase changée')
    await this.ecrireIndex()
    return r
  }

  async ouvrirAvec(mots) {
    const { index, chiffre, ancien } = await this.lireIndex(mots)
    Object.assign(this, { mots, index, surDisque: chiffre && empreinte(chiffre), abimee: !!ancien, alertes: {} })
    if (ancien) this.alertes.index = 'La liste était abîmée : celle d’avant a été reprise.'
    await this.comparerMemoire()
    await this.rapprocher()
    this.noter('Ouvert')
    await this.purger()
    await this.ecrireIndex()
    return this.etat()
  }

  async lireIndex(mots) {
    const essayer = async (c) => { const chiffre = await lireBrut(c); return { chiffre, index: JSON.parse((await dechiffrer(chiffre, mots)).toString('utf8')) } }
    let faux = false
    try { return await essayer(this.chemin('index.age')) } catch (e) { faux = /no identity matched/.test(e.message) }
    // La liste manque, ou ne s'ouvre pas : la dernière gardée, puis les documents eux-mêmes, qui portent leur description.
    for (const n of (await readdir(this.chemin('.anciens')).catch(() => [])).filter((x) => x.endsWith('.age')).sort().reverse()) {
      try { return { ...await essayer(this.chemin('.anciens', n)), chiffre: await octetsDe(this.chemin('index.age')).catch(() => null), ancien: true } } catch { /* la précédente */ }
    }
    this.mots = mots
    const fichiers = await readdir(this.chemin('documents')).catch(() => []), unAuMoins = async () => { for (const f of fichiers) { try { await this.ouvrirFichier(f); return true } catch { /* le suivant */ } } return false }
    if (faux && !(await unAuMoins())) { this.mots = null; throw dire('Ces 24 mots sont ceux d’un autre coffre.', 'mots') }
    return { index: { coffre: 1, version: 0, precedent: '', cree: maintenant(), documents: [], effaces: [], journal: [] }, chiffre: await octetsDe(this.chemin('index.age')).catch(() => null), ancien: true }
  }

  /** Quelqu'un a-t-il remis un vieux coffre à la place du dernier ? */
  async comparerMemoire() {
    const vu = this.memoire && await lireJSON(this.memoire).catch(() => null)
    if (vu?.cree === this.index.cree && vu.version > this.index.version) this.alertes.ancien = { vu: vu.date, version: vu.version }
  }

  /** Les fichiers et la liste disent-ils la même chose ? Un document écrit juste avant une panne est retrouvé. */
  async rapprocher() {
    const noms = await readdir(this.chemin('documents')).catch(() => []), la = new Set(noms.filter((n) => /^[0-9a-f]{32}\.age$/.test(n)))
    for (const n of noms) if (n.endsWith('.age.tmp')) await rm(this.chemin('documents', n), { force: true }) // une copie coupée en route
    for (const f of this.index.effaces) if (la.delete(f)) await rm(this.chemin('documents', f), { force: true })
    this.index.effaces = []
    const connus = new Map(this.index.documents.map((d) => [d.fichier, d])), illisibles = []
    let retrouves = 0
    for (const f of la) {
      if (connus.has(f)) continue
      try {
        const { description, contenu } = await this.ouvrirFichier(f)
        if (this.index.documents.some((d) => d.id === description.id)) { await rm(this.chemin('documents', f), { force: true }); continue }
        this.index.documents.push({ ...fiche(description), fichier: f, taille: contenu.length, sha256: empreinte(contenu) })
        retrouves++
      } catch { illisibles.push(f) }
    }
    const manquent = this.index.documents.filter((d) => !la.has(d.fichier)).map((d) => d.id)
    Object.assign(this.alertes, { ...(retrouves ? { retrouves } : {}), ...(illisibles.length ? { illisibles } : {}), ...(manquent.length ? { manquent } : {}) })
  }

  fermer() { this.mots = null; this.index = null; this.alertes = {} }

  // ---------- la liste ----------
  noter(quoi, nom = '') { this.index.journal = [...this.index.journal, { date: maintenant(), quoi, ...(nom ? { nom } : {}) }].slice(-500) }

  async ecrireIndex() {
    const c = this.chemin('index.age'), avant = await octetsDe(c).catch(() => null)
    if (this.surDisque && avant && empreinte(avant) !== this.surDisque) throw dire('Le coffre a changé sur le disque pendant qu’il était ouvert ici. Verrouillez-le et rouvrez-le : rien n’est perdu.', 'change')
    const clair = JSON.stringify({ ...this.index, version: this.index.version + 1, precedent: this.surDisque ?? '', ecrit: maintenant() })
    const chiffre = await chiffrer(rembourrer(clair), this.mots, TRAVAIL.cle)
    if (avant) {
      await mkdir(this.chemin('.anciens'), { recursive: true, mode: 0o700 })
      // Une liste abîmée se garde aussi, mais pas à la place de la bonne.
      await ecrireFichier(this.chemin('.anciens', this.abimee ? `abimee-${Date.now()}.age` : `index-${String(this.index.version).padStart(9, '0')}.age`), avant)
      const anciens = (await readdir(this.chemin('.anciens'))).filter((n) => n.endsWith('.age')).sort()
      for (const n of anciens.slice(0, -ANCIENS)) await rm(this.chemin('.anciens', n), { force: true })
    }
    await ecrireFichier(c, chiffre)
    this.index = JSON.parse(clair)
    this.surDisque = empreinte(chiffre)
    this.abimee = false
    if (this.memoire) await ecrireJSON(this.memoire, { cree: this.index.cree, version: this.index.version, date: this.index.ecrit }).catch(() => {})
  }
  /** Change la liste et l'écrit. Si l'écriture échoue, la liste d'avant revient. */
  changer(action) {
    return this.chacun(async () => {
      this.exiger()
      const avant = structuredClone(this.index)
      try { const r = await action(this.index); await this.ecrireIndex(); return r } catch (e) { if (this.index) this.index = avant; throw e }
    })
  }

  etat() {
    this.exiger()
    const vivants = this.index.documents.filter((d) => !d.supprime)
    return { version: this.index.version, cree: this.index.cree, documents: vivants.length, corbeille: this.index.documents.length - vivants.length, taille: vivants.reduce((t, d) => t + d.taille, 0), verifie: this.index.verifie ?? null, feuille: this.index.feuille ?? null, alertes: this.alertes }
  }

  /** Les documents, les plus récents d'abord. `demande` : des mots, cherchés aussi dans le texte des documents. */
  lister({ demande = '', corbeille = false } = {}) {
    this.exiger()
    const mots = simple(demande).split(/\s+/).filter(Boolean), manquent = new Set(this.alertes.manquent)
    return this.index.documents.filter((d) => !!d.supprime === corbeille)
      .filter((d) => { const t = simple(`${d.nom} ${d.dossier} ${d.note} ${d.texte ?? ''}`); return mots.every((m) => t.includes(m)) })
      .map(({ texte: t, fichier, ...d }) => ({ ...d, lu: t !== undefined, ...(manquent.has(d.id) ? { manque: true } : {}) }))
      .sort((a, b) => (a.modifie < b.modifie ? 1 : -1))
  }
  journal() { this.exiger(); return [...this.index.journal].reverse() }
  trouver(id) { const d = this.index.documents.find((x) => x.id === id); if (!d) throw dire('Ce document n’est plus dans le coffre.'); return d }

  // ---------- les documents ----------
  /** Écrit un fichier chiffré. `morceaux` : son contenu, par bouts. */
  async deposer(description, taille, morceaux) {
    const fichier = `${randomBytes(16).toString('hex')}.age`, c = this.chemin('documents', fichier), hache = createHash('sha256')
    const dit = Buffer.from(JSON.stringify(description, null, 1), 'utf8')
    const debut = Buffer.concat([tar.avant('etabli.json', dit.length), dit, tar.apres(dit.length), tar.avant(description.nom, taille, Date.parse(description.ajoute))])
    const utile = debut.length + taille + tar.apres(taille).length + 1024
    async function* archive() {
      yield new Uint8Array(debut)
      let vu = 0
      for await (const m of morceaux) { hache.update(m); vu += m.length; yield new Uint8Array(m) }
      if (vu !== taille) throw dire('Ce fichier a changé pendant la copie : recommencez.')
      yield new Uint8Array(tar.apres(taille))
      for (let reste = tar.arrondir(utile) - utile + 1024; reste > 0; reste -= 65536) yield new Uint8Array(Math.min(reste, 65536))
    }
    await mkdir(dirname(c), { recursive: true, mode: 0o700 })
    const provisoire = `${c}.tmp`, f = await open(provisoire, 'wx', 0o600)
    try {
      for await (const m of await chiffrer(ReadableStream.from(archive()), this.mots, TRAVAIL.cle)) await f.write(m)
      await f.sync()
      await f.close()
      await rename(provisoire, c)
    } catch (e) {
      await f.close().catch(() => {})
      await rm(provisoire, { force: true })
      throw e
    }
    return { fichier, sha256: hache.digest('hex') }
  }

  async ouvrirFichier(fichier) {
    const [description, document] = tar.lire(await dechiffrer(await lireBrut(this.chemin('documents', fichier)), this.mots))
    if (description?.nom !== 'etabli.json' || !document) throw dire('Ce fichier du coffre est abîmé.')
    return { description: JSON.parse(description.contenu.toString('utf8')), contenu: document.contenu }
  }

  /** Ajoute un fichier du disque, sans l'y toucher ; ou des octets. */
  async ajouter({ chemin, octets, nom, ...champs }) {
    this.exiger()
    const taille = chemin ? (await stat(chemin)).size : octets.length
    if (chemin && !(await stat(chemin)).isFile()) throw dire('Un dossier ne s’ajoute pas d’un coup : choisissez ses fichiers.')
    if (taille > MAXIMUM) throw dire('Ce fichier fait plus de 512 Mo : le coffre est fait pour des documents.')
    const f = fiche({ ...champs, id: randomBytes(8).toString('hex'), nom: nom ?? basename(chemin), ajoute: maintenant(), modifie: maintenant() })
    const depose = await this.deposer(f, taille, chemin ? createReadStream(chemin, { highWaterMark: 65536 }) : [octets])
    return this.changer((index) => {
      const pareil = index.documents.find((d) => d.sha256 === depose.sha256 && d.taille === taille && !d.supprime)
      if (pareil) { index.effaces.push(depose.fichier); return { id: pareil.id, nom: pareil.nom, deja: true } }
      index.documents.push({ ...f, ...depose, taille })
      this.noter('Ajouté', f.nom)
      return { id: f.id, nom: f.nom, sha256: depose.sha256 }
    }).finally(() => this.balayer())
  }

  /** Le contenu d'un document, vérifié contre son empreinte. */
  async lire(id) {
    this.exiger()
    const d = this.trouver(id)
    let contenu
    try { ({ contenu } = await this.ouvrirFichier(d.fichier)) } catch (e) { throw dire(e.code === 'ENOENT' ? 'Le fichier de ce document manque dans le coffre. Reprenez-le dans une sauvegarde.' : 'Le fichier de ce document est abîmé. Reprenez-le dans une sauvegarde.', 'abime') }
    if (empreinte(contenu) !== d.sha256) throw dire('Ce document n’est pas celui qui avait été rangé : son empreinte a changé.', 'abime')
    return { id, nom: d.nom, type: d.type, octets: contenu }
  }

  /** Sort une copie en clair. `chemin` n'existe pas encore, sauf si la personne a choisi de l'écraser. */
  async exporter(id, chemin) {
    const { octets, nom } = await this.lire(id)
    await ecrireFichier(chemin, octets)
    await this.changer(() => this.noter('Copie sortie', nom))
    return { nom: basename(chemin) }
  }

  modifier(id, champs) {
    return this.changer(() => {
      const d = this.trouver(id), neuf = fiche({ ...d, ...champs, id })
      Object.assign(d, neuf, champs.texte === undefined ? {} : { texte: motsDistincts(champs.texte) }, 'texte' in champs && Object.keys(champs).length === 1 ? { modifie: d.modifie } : { modifie: maintenant() })
      return { id }
    })
  }

  /** Un nouveau contenu pour une note. Celui d'avant va dans la corbeille du coffre. */
  async remplacer(id, octets, champs = {}) {
    this.exiger()
    const d = this.trouver(id), f = fiche({ ...d, ...champs, id, modifie: maintenant() }), depose = await this.deposer(f, octets.length, [octets])
    return this.changer((index) => {
      const la = this.trouver(id), avant = { ...la, id: randomBytes(8).toString('hex'), nom: `${la.nom} (avant)`, supprime: maintenant() }
      Object.assign(la, f, depose, { taille: octets.length, texte: undefined })
      index.documents.push(avant)
      this.noter('Modifié', f.nom)
      return { id }
    })
  }

  jeter(id) { return this.changer(() => { const d = this.trouver(id); d.supprime = maintenant(); this.noter('Mis à la corbeille', d.nom); return { id } }) }
  reprendre(id) { return this.changer(() => { const d = this.trouver(id); delete d.supprime; this.noter('Sorti de la corbeille', d.nom); return { id } }) }
  /** Efface pour de bon : un document, ou toute la corbeille. */
  effacer(id = null) {
    return this.changer((index) => {
      const partent = index.documents.filter((d) => d.supprime && (id === null || d.id === id))
      index.documents = index.documents.filter((d) => !partent.includes(d))
      index.effaces.push(...partent.map((d) => d.fichier))
      if (partent.length) this.noter('Effacé', partent.length > 1 ? `${partent.length} documents` : partent[0].nom)
      return partent.length
    }).finally(() => this.balayer())
  }
  async purger() {
    const limite = Date.now() - CORBEILLE, vieux = this.index.documents.filter((d) => d.supprime && Date.parse(d.supprime) < limite)
    if (!vieux.length) return
    this.index.documents = this.index.documents.filter((d) => !vieux.includes(d))
    this.index.effaces.push(...vieux.map((d) => d.fichier))
  }
  /** Les fichiers effacés de la liste quittent le disque, une fois la liste écrite. */
  async balayer() { if (this.index) for (const f of this.index.effaces) await rm(this.chemin('documents', f), { force: true }).catch(() => {}) }

  // ---------- la phrase, la clé ----------
  async changerPhrase(ancienne, neuve) {
    this.exiger()
    exigerSolide(neuve)
    if (await this.motsAvec(ancienne) !== this.mots) throw new Error('La clé du disque n’est pas celle du coffre ouvert.')
    await this.ecrireCle(neuve)
    await this.changer(() => this.noter('Phrase changée'))
  }
  /** Les 24 mots, pour la feuille de secours. La phrase est redemandée : un coffre laissé ouvert ne les donne pas. */
  async secours(phrase) { this.exiger(); const mots = await this.motsAvec(phrase); if (mots !== this.mots) throw new Error('La clé du disque n’est pas celle du coffre ouvert.'); return mots }
  feuilleFaite() { return this.changer((index) => { index.feuille = maintenant(); this.noter('Feuille de secours faite') }) }

  /**
   * Une nouvelle clé : tout est rechiffré dans un coffre neuf, relu, puis mis à la place de l'autre.
   * L'ancienne feuille de secours n'ouvre plus rien ici (mais toujours les anciennes sauvegardes).
   */
  async renouveler(phrase, avance = () => {}) {
    this.exiger()
    await this.secours(phrase)
    return this.chacun(async () => {
      const ici = `${this.racine}.nouveau`, avant = `${this.racine}.ancien`
      await rm(ici, { recursive: true, force: true })
      const neuf = new Coffre(ici, { travail: this.travail })
      await mkdir(neuf.chemin('documents'), { recursive: true, mode: 0o700 })
      neuf.mots = enMots(nouvelleCle())
      neuf.index = { ...structuredClone(this.index), documents: [], effaces: [], feuille: null }
      neuf.surDisque = null
      const tous = this.index.documents
      for (const [i, d] of tous.entries()) {
        avance(`Document ${i + 1} sur ${tous.length}`)
        const { octets } = await this.lire(d.id), depose = await neuf.deposer(fiche(d), octets.length, [octets])
        if (depose.sha256 !== d.sha256) throw new Error('Un document ne s’est pas recopié à l’identique.')
        neuf.index.documents.push({ ...structuredClone(d), fichier: depose.fichier })
      }
      neuf.noter('Clé changée, tout a été rechiffré')
      await ecrireFichier(neuf.chemin('LISEZ-MOI.txt'), LISEZ_MOI)
      await neuf.ecrireIndex()
      await neuf.ecrireCle(phrase)
      avance('Relecture')
      for (const d of neuf.index.documents) await neuf.lire(d.id)
      await rename(this.racine, avant)
      await rename(ici, this.racine)
      await rm(avant, { recursive: true, force: true })
      Object.assign(this, { mots: neuf.mots, index: neuf.index, surDisque: neuf.surDisque, alertes: {} })
      await this.comparerMemoire()
      if (this.memoire) await ecrireJSON(this.memoire, { cree: this.index.cree, version: this.index.version, date: this.index.ecrit }).catch(() => {})
      return { mots: this.mots }
    })
  }

  // ---------- un coffre d'avant, sorti d'une sauvegarde ----------
  /** L'ouvre sans rien y écrire. La même clé suffit ; si elle a changé depuis, il faut la phrase de ce temps-là. */
  async ancien(racine, phrase = null) {
    this.exiger()
    if (!(await Coffre.existe(racine))) throw dire('Il n’y a pas de coffre dans ce dossier : choisissez celui qui s’appelle « Coffre ».')
    const autre = new Coffre(racine, { travail: this.travail }), mots = phrase === null ? this.mots : await autre.motsAvec(phrase)
    const { index } = await autre.lireIndex(mots).catch((e) => { throw e.code === 'mots' && phrase === null ? dire('Ce coffre a une autre clé.', 'phrase') : e })
    return Object.assign(autre, { mots, index })
  }
  /** Ce qu'il contient et qui n'est plus ici : [{ id, nom, dossier, taille, ajoute }]. */
  async manquants(racine, phrase) {
    const autre = await this.ancien(racine, phrase), la = new Set(this.index.documents.filter((d) => !d.supprime).map((d) => d.sha256))
    return autre.index.documents.filter((d) => !la.has(d.sha256)).map(({ id, nom, dossier, taille, ajoute, supprime }) => ({ id, nom, dossier, taille, ajoute, corbeille: !!supprime })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
  }
  /** Les remet ici, avec leur fiche. L'autre coffre ne change pas. */
  async reprendreDe(racine, ids, phrase) {
    const autre = await this.ancien(racine, phrase)
    let n = 0
    for (const id of ids) {
      const d = autre.trouver(id), { octets } = await autre.lire(id)
      if (!(await this.ajouter({ nom: d.nom, octets, type: d.type, dossier: d.dossier, note: d.note, expire: d.expire })).deja) n++
    }
    return n
  }

  /** Relit tout, document par document. */
  async verifier(avance = () => {}) {
    this.exiger()
    const abimes = [], tous = this.index.documents
    for (const [i, d] of tous.entries()) {
      avance(`Document ${i + 1} sur ${tous.length}`)
      try { await this.lire(d.id) } catch (e) { abimes.push({ id: d.id, nom: d.nom, dit: e.message }) }
    }
    await this.changer((index) => { index.verifie = { date: maintenant(), abimes: abimes.length }; this.noter(abimes.length ? `Vérifié : ${abimes.length} abîmé(s)` : 'Vérifié : tout se relit') })
    return { documents: tous.length, abimes }
  }
}

const simple = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** De quoi chercher dans un document, sans garder son texte deux fois : ses mots, chacun une seule fois. */
const motsDistincts = (t) => [...new Set(simple(t).split(/\s+/).map((m) => m.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter((m) => m && m.length < 60))].join(' ').slice(0, 12000)
/** La fiche d'un document : seulement ce qui est attendu, à la bonne longueur. */
function fiche({ id, nom, type, dossier, note, expire, ajoute, modifie }) {
  const n = nomPropre(nom)
  return { id, nom: n, type: type === 'text/plain' ? type : typeDe(n), dossier: texte(dossier, 60).trim(), note: texte(note, 4000), expire: jourPropre(expire), ajoute, modifie: modifie ?? ajoute }
}
function exigerSolide(phrase) {
  const bits = solidite(phrase)
  if (bits < SOLIDE) throw dire(`Cette phrase n’est pas assez solide (environ ${bits} bits, il en faut ${SOLIDE}). Prenez celle qu’Établi propose, ou allongez-la : une douzaine de mots au moins, qui ne se suivent nulle part ailleurs.`, 'faible')
}
