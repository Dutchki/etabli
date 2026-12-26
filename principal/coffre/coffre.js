// Le coffre : des documents chiffrés, dont ni le nom, ni la taille exacte, ni le nombre de corbeille ne se lisent du dehors.
//
//   Coffre/cle.age               24 mots, la clé de tout le reste, chiffrés par la phrase
//   Coffre/cles/                 les mêmes 24 mots, pour une clé USB ou une clé de sécurité, et son code (cles.js)
//   Coffre/index.age             la liste : noms, dossiers, notes, empreintes ; chiffrée par les 24 mots
//   Coffre/documents/….age       un document par fichier, sous un nom au hasard ; de même
//   Coffre/.anciens/             les listes d'avant, de même
//
// Tout est au format age (https://age-encryption.org), écrit par la bibliothèque de son auteur : l'outil « age » de
// n'importe quelle distribution l'ouvre, sans Établi. La clé étant un secret partagé et non une clé publique, personne
// ne peut fabriquer un faux document : ce qui se déchiffre a été écrit par ce coffre.
//
// Trois règles :
//   - ce qui change le coffre attend son tour (« chacun ») : un ajout ne croise jamais un changement de clé ;
//   - un document n'est dit rangé qu'une fois relu sur le disque ;
//   - un fichier qui s'ouvre n'est jamais effacé sans qu'on l'ait demandé.
//
// Tout ce que le coffre garde est un document, avec son fichier chiffré : un papier, mais aussi l'exemplaire donné à quelqu'un
// (exemplaires.js), un contact ou un mot de passe (carnet.js), un travail de l'atelier PDF et ses pages (ateliers.js). Sa fiche dit
// lequel (« sorteDe »). Corbeille, relecture, changement de clé, sauvegardes, reprise : ce qui vaut pour l'un vaut pour tous.
//
// Ce module ne connaît ni fenêtre, ni Electron. Dans l'application, il vit dans un programme à part (gardien.js) :
// verrouiller, c'est arrêter ce programme, et rendre sa mémoire.

import { createHash, randomBytes } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import { copyFile, link, lstat, mkdir, open, readFile, readdir, rename, rm, rmdir, stat, statfs } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { Readable } from 'node:stream'
import { Decrypter, Encrypter } from 'age-encryption'
import { contactPropre, secretPropre } from '../../interface/coffre/carnet.js'
import { deviner, genreDuDossier, genrePropre, titreDuGenre } from '../../interface/coffre/genres.js'
import { cheminPropre } from '../../interface/commun/chemins.js'
import { PANNES, ancrer, cheminLibre, ecrireFichier, ecrireJSON, existe, lireJSON } from '../dossier.js'
import { enMots, estTiree, normaliser, nouvelleCle, verifierMots } from './mots.js'
import * as tar from './tar.js'

// Le coût d'un essai. La phrase : un gigaoctet de mémoire et quelques secondes. La clé fait 256 bits : rien à ralentir.
const TRAVAIL = { phrase: 20, cle: 10 }
/** Un document entre et sort par morceaux, quelle que soit sa taille ; au-delà de MONTRABLE, il ne tient plus à l'écran. */
export const MAXIMUM = 2 * 1024 ** 3, MONTRABLE = 200 * 1024 ** 2
// Ce qu'on accepte d'un fichier du dossier : quelqu'un pourrait y avoir posé autre chose.
const TRAVAIL_ACCEPTE = 14, LISTE_ACCEPTEE = 256 * 1024 ** 2
const JOUR = 24 * 3600 * 1000, CORBEILLE = 30 * JOUR, ANCIENS = 20
const FICHIER = /^[0-9a-f]{32}\.age$/, LISTE = /^(index|abimee)-\d+\.age$/

/** Un changement de clé prépare le nouveau coffre à côté, puis l'échange. Des noms que personne ne donne à un dossier, et une marque dedans. */
export const PREPARE = '.coffre-en-preparation', REMPLACE = '.coffre-remplace'
const MARQUE = '.etabli-changement-de-cle'
/** Ce qui est à nous dans le dossier d'un coffre. Le reste y a été posé à la main : on n'y touche pas. */
const A_NOUS = {
  '': /^(cle\.age|cles|index\.age|LISEZ-MOI\.txt|\.anciens|documents|\.etabli-changement-de-cle|\.(cle\.age|index\.age|LISEZ-MOI\.txt|\.etabli-changement-de-cle)\.[0-9a-f]{8}\.tmp)$/,
  documents: /^[0-9a-f]{32}\.age(\.tmp)?$/,
  cles: /^((usb|fido)-[0-9a-f]{16}\.age|fido-[0-9a-f]{16}\.txt|\.(usb|fido)-[0-9a-f]{16}\.(age|txt)\.[0-9a-f]{8}\.tmp)$/,
  '.anciens': /^((index|abimee|cle)-\d+\.age|\.(index|abimee|cle)-\d+\.age\.[0-9a-f]{8}\.tmp)$/,
}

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

Tout d'un coup, chaque document dans son propre dossier (il faut age 1.3 ou plus
récent, avec son greffon age-plugin-batchpass : ceux du site les ont tous les deux) :

  export AGE_PASSPHRASE='les 24 mots'
  for f in documents/*.age; do d="sortie/$(basename "$f" .age)"; mkdir -p "$d"; age -d -j batchpass "$f" | tar x -C "$d"; done

Le dossier « cles » garde les mêmes 24 mots, une fois par clé USB ou de sécurité ajoutée au
coffre. Il ne sert pas ici : la phrase, ou la feuille de secours, suffit.

Ne renommez et ne supprimez rien ici : passez par Établi. Pour sauvegarder, copiez tout le dossier.
`

const empreinte = (b) => createHash('sha256').update(b).digest('hex')
/** De quoi reconnaître une clé sans rien en dire. */
const marqueDe = (mots) => empreinte(`etabli coffre ${mots}`).slice(0, 32)
export const maintenant = () => new Date().toISOString()
export const idNeuf = () => randomBytes(8).toString('hex')
const texte = (v, max) => String(v ?? '').normalize('NFC').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').slice(0, max)
const nomPropre = (v) => texte(v, 180).replace(/[\\/\n\t]+/g, ' ').trim() || 'Sans nom'
const jourPropre = (v) => (/^\d{4}-\d\d-\d\d$/.test(v ?? '') ? v : '')

/** Une erreur que la fenêtre montre telle quelle. */
export const dire = (message, code) => Object.assign(new Error(message), { code })
const INTERROMPU = () => dire('Interrompu.', 'arret')
const AUTRES = { ENOENT: 'Ce dossier n’est plus là : rien n’a été enregistré.', ENOTDIR: 'Ce dossier n’est plus là : rien n’a été enregistré.', EEXIST: 'Un autre fichier vient de prendre ce nom : rien n’a été enregistré. Recommencez.' }
const enClair = (e) => { const t = PANNES[e.code] ?? AUTRES[e.code] ?? (e.syscall && `Le disque a refusé (${e.code}) : rien n’a été enregistré.`); throw t ? dire(t, e.code) : e }

export async function chiffrer(contenu, secret, travail) {
  const e = new Encrypter()
  e.setPassphrase(secret)
  e.setScryptWorkFactor(travail)
  return e.encrypt(contenu)
}
/** `secret` : une phrase ; ou un déchiffreur déjà prêt, pour une clé de sécurité. */
async function dechiffrer(contenu, secret) {
  if (secret instanceof Decrypter) return secret.decrypt(contenu)
  const d = new Decrypter()
  d.addPassphrase(secret)
  return d.decrypt(contenu)
}
/**
 * Un fichier du dossier, ouvert, et rien d'autre à sa place : ni un lien, ni un tube, ni un fichier démesuré, ni un fichier
 * dont le déchiffrement prendrait des minutes. Un dossier piégé n'empêche pas de lire le reste.
 */
async function ouvrirBrut(chemin, { taille = LISTE_ACCEPTEE, travail = TRAVAIL_ACCEPTE, entete = null } = {}) {
  const f = await open(chemin, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const s = await f.stat(), debut = Buffer.alloc(200)
    if (s.isFile() && s.size <= taille) await f.read(debut, 0, 200, 0)
    const t = debut.toString('latin1')
    if (entete ? !entete.test(t) : !(+/^age-encryption\.org\/v1\n-> scrypt \S+ (\d{1,2})\n/.exec(t)?.[1] <= travail)) throw dire('Ce fichier n’est pas un fichier du coffre.', 'abime')
    return f
  } catch (e) { await f.close(); throw e }
}
/** Un fichier court (la clé, la liste), déchiffré d'un coup. Rend aussi ses octets chiffrés. */
export async function dechiffrerFichier(chemin, secret, options) {
  const f = await ouvrirBrut(chemin, options)
  try { const chiffre = await f.readFile(); return { chiffre, clair: Buffer.from(await dechiffrer(new Uint8Array(chiffre.buffer, chiffre.byteOffset, chiffre.byteLength), secret)).toString('utf8') } } finally { await f.close() }
}
/** Les octets d'un fichier ordinaire, tels quels ; null s'il n'y en a pas. */
export async function octetsDe(chemin) {
  const s = await lstat(chemin).catch(() => null)
  return s?.isFile() && s.size <= LISTE_ACCEPTEE ? readFile(chemin).catch(() => null) : null
}
/** Des espaces à la fin d'un texte : sa taille exacte ne se lit pas. */
const rembourrer = (t) => { const b = Buffer.from(t, 'utf8'); return new Uint8Array(Buffer.concat([b, Buffer.alloc(tar.arrondir(b.length) - b.length, 0x20)])) }

const aCote = (racine, nom) => join(dirname(racine), nom)
/**
 * Un dossier d'échange, et lui seul : il porte la marque, qui part en dernier. Coupé en route, le ménage reprend à la
 * prochaine ouverture. Ce qui n'est pas à nous, posé là à la main, passe dans le coffre en place (`racine`).
 */
async function retirer(dossier, racine) {
  if (!(await existe(join(dossier, MARQUE)))) {
    // Coupé avant la marque, ou juste après elle : il est vide, ou n'a qu'elle, à moitié écrite.
    for (const n of await readdir(dossier).catch(() => [])) if (n.startsWith(`.${MARQUE}.`) && A_NOUS[''].test(n)) await rm(join(dossier, n))
    return rmdir(dossier).catch(() => {})
  }
  for (const sous of ['documents', '.anciens', 'cles', '']) {
    for (const n of await readdir(join(dossier, sous)).catch(() => [])) {
      const c = join(dossier, sous, n), vers = join(racine, sous)
      if (n === MARQUE) continue
      if (!A_NOUS[sous].test(n)) { await mkdir(vers, { recursive: true, mode: 0o700 }); await rename(c, await cheminLibre(vers, n.slice(0, n.length - extname(n).length), extname(n))) }
      else if (!sous && ['documents', '.anciens', 'cles'].includes(n)) await rmdir(c).catch(async (e) => { if (!(await lstat(c)).isSymbolicLink()) throw e; await rm(c) })
      else await rm(c, { force: true })
    }
  }
  await rm(join(dossier, MARQUE))
  await rmdir(dossier)
}
/** Un fichier du dossier suit, tel quel : un deuxième nom, sans rien recopier ; une copie là où le disque ne sait pas faire. */
const suivre = (de, vers) => link(de, vers).catch(() => copyFile(de, vers, constants.COPYFILE_EXCL))
/** Un fichier provisoire à côté de celui qu'on veut écrire : son nom est connu de qui doit l'effacer si tout s'arrête. */
export const provisoireDe = (chemin) => join(dirname(chemin), `.${basename(chemin).slice(0, 60)}.etabli-coffre`)
/**
 * Écrit des morceaux juste à côté de leur place, en entier. `poser` les y met d'un coup ; `oublier` les efface. Ce qui peut
 * rater (un disque plein, un dossier interdit) rate donc avant que rien ne soit changé. Un fichier qui aurait pris la place
 * entre-temps n'est pas écrasé, sauf avec `remplacer`. `mode` : qui peut le lire ; ce qui sort du coffre n'est qu'à soi.
 */
export async function ecrireACote(chemin, morceaux, { remplacer = false, mode = 0o600 } = {}) {
  const provisoire = provisoireDe(chemin), oublier = () => rm(provisoire, { force: true }).catch(() => {})
  await oublier()
  const f = await open(provisoire, 'wx', mode).catch(enClair)
  try {
    for await (const m of morceaux) await f.appendFile(m)
    await f.sync()
    await f.close()
  } catch (e) { await f.close().catch(() => {}); await oublier(); return enClair(e) }
  /** Un lien échoue si le nom est pris. Un disque qui n'a pas de liens (une clé USB) n'a qu'une question, posée juste avant. */
  const poserNeuf = () => link(provisoire, chemin).then(oublier, async (e) => {
    if (e.code === 'EEXIST' || await lstat(chemin).catch(() => null)) throw Object.assign(e, { code: 'EEXIST' })
    await rename(provisoire, chemin)
  })
  return { oublier, poser: () => (remplacer ? rename(provisoire, chemin) : poserNeuf()).catch(async (e) => { await oublier(); return enClair(e) }) }
}
/** De même, d'un trait : rien n'est à moitié dans le fichier, et rien ne reste d'un échec. */
export const sortir = async (chemin, morceaux, options) => (await ecrireACote(chemin, morceaux, options)).poser()

export class Coffre {
  /**
   * @param {string} racine  le dossier du coffre
   * @param {{ memoire?: string, travail?: number }} options
   *   `memoire` : un fichier hors du coffre, qui retient le dernier vu ici ; `travail` : le coût d'un essai, moindre dans les essais du code
   */
  constructor(racine, { memoire = null, travail = TRAVAIL.phrase } = {}) {
    Object.assign(this, { racine, memoire, travail, mots: null, index: null, alertes: {}, abimes: new Set(), etapes: new Map(), presse: false, changement: null })
    this.tour = Promise.resolve()
  }
  chemin(...m) { return join(this.racine, ...m) }
  get ouvert() { return !!this.index }
  /** Une action à la fois. */
  chacun(action) { const r = this.tour.catch(() => {}).then(action); this.tour = r; return r }
  exiger() { if (!this.index) throw dire('Le coffre est verrouillé.', 'verrouille') }
  /** Une opération longue s'arrête entre deux morceaux quand on verrouille. */
  poursuivre() { if (this.presse) throw INTERROMPU() }
  /** Arrête le changement de clé demandé, même s'il attend encore son tour. */
  arreter() { if (this.changement) this.changement.arrete = true }
  /** On va couper : ce qui est long laisse la place à ce qui est court. */
  presser() { this.presse = true }
  /** Avant de couper : ce qui est long s'arrête, ce qui est court (une note, une fiche) s'achève. */
  async finir() {
    this.presser()
    for (let t; t !== this.tour;) { t = this.tour; await t.catch(() => {}) }
    this.fermer()
  }
  fermer() { this.mots = null; this.index = null; this.alertes = {}; this.abimes.clear(); this.etapes.clear() }

  // ---------- créer, ouvrir ----------
  /** Même sans sa clé, un coffre en est un : on ne crée rien par-dessus, la feuille de secours l'ouvre. */
  static async existe(racine) {
    if (await existe(join(racine, 'cle.age')) || await existe(join(racine, 'index.age'))) return true
    return (await readdir(join(racine, 'documents')).catch(() => [])).some((n) => n.endsWith('.age'))
  }

  /** Un changement de clé coupé net entre deux noms : le nouveau coffre prend sa place, ou l'ancien la reprend. Rien n'est effacé ici. */
  static async reparer(racine) {
    const neuf = aCote(racine, PREPARE), ancien = aCote(racine, REMPLACE)
    if (await lstat(racine).catch(() => null) || !(await existe(join(ancien, MARQUE)))) return
    await rename(await Coffre.existe(neuf) && await existe(join(neuf, 'cle.age')) ? neuf : ancien, racine)
  }

  /** Crée le coffre et l'ouvre. Rend les 24 mots de la feuille de secours. */
  creer(phrase) {
    return this.chacun(async () => {
      if (await Coffre.existe(this.racine)) throw dire('Il y a déjà un coffre ici.')
      exigerTiree(phrase)
      try {
        await mkdir(this.chemin('documents'), { recursive: true, mode: 0o700 })
        await ecrireFichier(this.chemin('LISEZ-MOI.txt'), LISEZ_MOI)
        Object.assign(this, { mots: enMots(nouvelleCle()), index: listeVide(), surDisque: null })
        this.noter('Coffre créé')
        await this.ecrireCle(phrase)
        await this.ecrireIndex()
        // Relu depuis le disque avant de dire que c'est fait.
        if (await this.motsAvec(phrase) !== this.mots) throw new Error('Le coffre écrit ne se relit pas.')
        return { mots: this.mots }
      } catch (e) { this.fermer(); return enClair(e) }
    })
  }
  async ecrireCle(phrase) { await ecrireFichier(this.chemin('cle.age'), await chiffrer(new TextEncoder().encode(`${this.mots}\n`), normaliser(phrase), this.travail)).catch(enClair) }

  /** Retrouve les 24 mots avec la phrase. Prend quelques secondes : c'est ce qui décourage de deviner. */
  async motsAvec(phrase) {
    let clair
    try { ({ clair } = await dechiffrerFichier(this.chemin('cle.age'), normaliser(phrase), { travail: 20 })) } catch (e) {
      if (/no identity matched/.test(e.message)) throw dire('Ce n’est pas la bonne phrase.', 'phrase')
      if (e.code === 'ENOENT') throw dire('Il n’y a pas de coffre ici.')
      throw dire('Le fichier de la clé est abîmé. Ouvrez avec la feuille de secours : il sera refait.', 'cle')
    }
    return verifierMots(clair)
  }
  ouvrir(phrase) { return this.chacun(async () => this.ouvrirAvec(await this.motsAvec(phrase), true)) }

  /** Avec la feuille de secours : une nouvelle phrase remplace celle qui est perdue. */
  ouvrirAvecMots(mots, phrase) {
    return this.chacun(async () => {
      exigerTiree(phrase)
      await this.ouvrirAvec(verifierMots(mots), false)
      try {
        // Des fichiers que ces mots n'ouvrent pas ? La clé qu'on va remplacer est peut-être la leur : elle reste, à part.
        const avantElle = (this.alertes.illisibles || this.alertes.index) && await octetsDe(this.chemin('cle.age'))
        if (avantElle) await ecrireFichier(this.chemin('.anciens', `cle-${Date.now()}.age`), avantElle)
        await this.ecrireCle(phrase)
        this.noter('Ouvert avec la feuille de secours, phrase changée')
        await this.ecrireIndex()
        return this.etat()
      } catch (e) { this.fermer(); throw e }
    })
  }

  /**
   * `surs` : les mots viennent du fichier de la clé, et non d'une feuille qui est peut-être celle d'un autre coffre ; `cle` : celle qui les a
   * donnés, au lieu de la phrase (cles.js).
   */
  async ouvrirAvec(mots, surs, cle = '') {
    try {
      const { index, chiffre, ancien } = await this.lireIndex(mots, surs, cle)
      Object.assign(this, { mots, index, surDisque: chiffre && empreinte(chiffre), abimee: ancien, alertes: ancien ? { index: 'La liste était abîmée : elle a été refaite à partir de celle d’avant, et des documents.' } : {} })
      await this.rapprocher()
      const connu = await this.comparerMemoire(ancien), tel = structuredClone(this.index), { index: refaite, doute, manquent } = this.alertes
      const c = cle && this.index.cles?.find((x) => x.id === cle)
      if (c) c.servie = maintenant()
      this.noter(connu ? (cle ? 'Ouvert avec une clé' : 'Ouvert') : 'Ouvert, pour la première fois sur cet ordinateur', c?.nom ?? '')
      // Un coffre qui revient d'ailleurs garde sa corbeille trente jours de plus : on y cherche peut-être quelque chose.
      if (!refaite && !doute && Date.now() - Date.parse(this.depuis) > CORBEILLE) this.purger()
      try { await this.ecrireIndex() } catch (e) {
        // Un disque plein n'empêche pas de lire.
        if (!PANNES[e.code]) throw e
        this.index = tel
        this.alertes.ecriture = e.message
      }
      // Ce qu'un changement de clé coupé net a laissé, une fois sûr que ce coffre-ci est entier.
      if (!refaite && !doute && !manquent) {
        for (const n of [PREPARE, REMPLACE]) await retirer(aCote(this.racine, n), this.racine).catch(() => {})
        await rm(this.chemin(MARQUE), { force: true }).catch(() => {})
      }
      return this.etat()
    } catch (e) { this.fermer(); throw e }
  }

  async lireIndex(mots, surs, cle = '') {
    const essayer = async (c) => { const { chiffre, clair } = await dechiffrerFichier(c, mots); return { chiffre, index: JSON.parse(clair) } }
    let autre = false // la liste est entière, mais ce ne sont pas ses mots
    try { return { ...await essayer(this.chemin('index.age')), ancien: false } } catch (e) { autre = /no identity matched/.test(e.message) /* sinon elle manque, ou elle est abîmée */ }
    // Une clé d'avant un changement, restée dans un dossier recopié par-dessus un autre, n'ouvre que ce qui l'est aussi. Ce n'est pas la
    // bonne, et la phrase, elle, ouvre toujours la bonne liste.
    const pasElle = () => dire('Cette clé n’est pas celle de ces documents.', 'mots')
    if (cle && autre) throw pasElle()
    // Des mots tapés vont remplacer la clé : ils doivent ouvrir plus de fichiers qu'ils n'en laissent fermés. La feuille d'avant
    // un changement de clé ouvre peut-être un document repris d'une vieille sauvegarde, et perdrait tous les autres.
    const { oui, non } = await this.compter(mots)
    if (cle && oui <= non) throw pasElle()
    if (surs ? !oui && (non || (await this.fichiers()).length) : oui <= non) throw dire(surs ? 'Votre phrase est la bonne, mais la clé qu’elle ouvre n’est pas celle de ces documents. Reprenez tout le coffre dans une sauvegarde.' : oui ? `Ces 24 mots n’ouvrent que ${oui} fichier${oui > 1 ? 's' : ''} sur ${oui + non} : ce sont ceux d’une feuille d’avant. Rien n’a changé.` : 'Ces 24 mots n’ouvrent rien ici : ce sont ceux d’un autre coffre, ou d’une feuille d’avant.', 'mots')
    // La dernière gardée, puis les documents eux-mêmes, qui portent leur description.
    const chiffre = await octetsDe(this.chemin('index.age'))
    for (const n of (await readdir(this.chemin('.anciens')).catch(() => [])).filter((x) => x.startsWith('index-') && LISTE.test(x)).sort().reverse()) {
      try { return { index: (await essayer(this.chemin('.anciens', n))).index, chiffre, ancien: true } } catch { /* la précédente */ }
    }
    return { index: listeVide(), chiffre, ancien: true }
  }
  /** Combien de fichiers du coffre ces mots ouvrent, et combien les refusent. Un fichier abîmé ne dit ni l'un ni l'autre. */
  async compter(mots) {
    let oui = 0, non = 0
    const la = async (d) => (await readdir(this.chemin(d)).catch(() => [])).map((n) => this.chemin(d, n))
    for (const c of [this.chemin('index.age'), ...(await la('.anciens')).filter((x) => LISTE.test(basename(x))), ...(await la('documents')).filter((x) => FICHIER.test(basename(x)))]) {
      const f = await ouvrirBrut(c, { taille: MAXIMUM * 1.2 }).catch(() => null)
      try { if (f) { await (await dechiffrer(Readable.toWeb(f.createReadStream({ start: 0, autoClose: false })), mots)).cancel(); oui++ } } catch (e) { if (/no identity matched/.test(e.message)) non++ } finally { await f?.close().catch(() => {}) }
    }
    return { oui, non }
  }
  async fichiers() { return (await readdir(this.chemin('documents')).catch(() => [])).filter((n) => FICHIER.test(n)) }

  /**
   * Est-ce le coffre vu ici la dernière fois ? Quelqu'un a pu en remettre un vieux, un autre, ou en retirer un document
   * avec la liste. Tant qu'on n'a pas dit que c'était voulu, la mémoire garde ce qu'elle avait vu.
   */
  async comparerMemoire(refaite) {
    const lu = this.memoire && await lireJSON(this.memoire).catch(() => null), ici = this.portrait()
    this.depuis = maintenant()
    // Ce qu'une écriture coupée net y a laissé.
    if (this.memoire) for (const n of await readdir(dirname(this.memoire)).catch(() => [])) if (n.startsWith(`.${basename(this.memoire)}.`) && /\.[0-9a-f]{8}\.tmp$/.test(n)) await rm(join(dirname(this.memoire), n), { force: true }).catch(() => {})
    if (!lu?.cle) return false
    // Un changement de clé coupé juste après l'échange : le nouveau coffre était annoncé.
    const vu = lu.ensuite?.cle === ici.cle ? lu.ensuite : lu, manquent = (vu.traces ?? []).filter((t) => !ici.traces.includes(t)).length
    const doute = (quoi) => { this.alertes.doute = { quoi, vu: vu.date, avait: vu.documents, a: ici.documents, manquent } }
    if (vu.cle !== ici.cle) doute('cle')
    else if (refaite) { if (manquent || ici.documents < vu.documents) doute('nombre'); Object.assign(this.index, { cree: vu.cree, version: Math.max(this.index.version, vu.version) }) }
    else if (vu.cree !== this.index.cree || vu.version > this.index.version) doute('version')
    if (!this.alertes.doute) this.depuis = lu.depuis ?? this.depuis
    return true
  }
  /** De quoi reconnaître ce coffre sans rien en dire : la marque de sa clé, son numéro, et une trace par document, que la clé seule sait faire. */
  portrait() { return { cle: marqueDe(this.mots), cree: this.index.cree, version: this.index.version, documents: this.index.documents.length, traces: this.index.documents.map((d) => empreinte(`${this.mots} ${d.sha256}`).slice(0, 12)), date: this.index.ecrit } }
  async retenir(plus = {}) { if (this.memoire && !this.alertes.doute) await ecrireJSON(this.memoire, { ...this.portrait(), depuis: this.depuis ??= maintenant(), ...plus }).catch(() => {}) }
  /** « C'est voulu » : ce coffre-ci devient celui qu'on connaît. */
  admettre() { return this.changer(() => { delete this.alertes.doute; this.depuis = maintenant(); this.noter('Reconnu comme le bon') }) }

  /** Les fichiers et la liste disent-ils la même chose ? Un document écrit juste avant une panne est retrouvé. */
  async rapprocher() {
    for (const quoi of ['retrouves', 'illisibles', 'manquent', 'poses']) delete this.alertes[quoi]
    const cites = new Set(this.index.documents.map((d) => d.fichier)), la = new Set(await this.fichiers()), illisibles = [], restent = []
    // Ce qu'une écriture coupée net a laissé.
    for (const [d, motif] of [['documents', /^[0-9a-f]{32}\.age\.tmp$/], ['', /^\.(cle|index)\.age\.[0-9a-f]{8}\.tmp$/], ['.anciens', /^\.(index|abimee)-\d+\.age\.[0-9a-f]{8}\.tmp$/], ['cles', /^\.(usb|fido)-[0-9a-f]{16}\.(age|txt)\.[0-9a-f]{8}\.tmp$/]]) for (const n of await readdir(this.chemin(d)).catch(() => [])) if (motif.test(n)) await rm(this.chemin(d, n), { force: true }).catch(() => {})
    for (const f of this.index.effaces) if (la.has(f) && !cites.has(f)) { await rm(this.chemin('documents', f), { force: true }).catch(() => restent.push(f)); la.delete(f) }
    this.index.effaces = restent
    let retrouves = 0
    for (const f of la) {
      if (cites.has(f)) continue
      let x
      try { x = await this.parcourir(f) } catch { illisibles.push(f); continue }
      const neuf = { ...fiche(x.description), fichier: f, taille: x.taille, sha256: x.sha256 }, actuel = this.index.documents.find((d) => d.id === neuf.id)
      // Un travail de l'atelier et ses pages ne sont pas des papiers : ils reprennent leur place sans qu'on en parle.
      if (!neuf.atelier) retrouves++
      if (!actuel) { this.index.documents.push(neuf); continue }
      const recent = neuf.modifie > actuel.modifie
      // Une description réécrite, coupée juste avant la liste : c'est le même contenu, qui vient d'être relu. Il remplace l'autre.
      if (recent && neuf.sha256 === actuel.sha256) { this.index.effaces.push(actuel.fichier); Object.assign(actuel, neuf); continue }
      // Deux versions du même document : la plus récente reste.
      const [garde, part] = recent ? [neuf, actuel] : [actuel, neuf]
      if (neuf.atelier) this.index.effaces.push(part.fichier) // ce n'en était qu'une étape
      this.index.documents = [...this.index.documents.filter((d) => d !== actuel), garde, ...(neuf.atelier ? [] : [remplacee(part)])]
    }
    const manquent = this.index.documents.filter((d) => !la.has(d.fichier)).map((d) => d.id)
    // Posés là à la main : ils ne sont pas chiffrés, et on le dit. Les noms qui commencent par un point sont ceux des bureaux et des synchronisations.
    const poses = (await Promise.all(['', 'documents', 'cles'].map(async (d) => (await readdir(this.chemin(d)).catch(() => [])).filter((n) => !n.startsWith('.') && !A_NOUS[d].test(n))))).flat()
    Object.assign(this.alertes, { ...(retrouves ? { retrouves } : {}), ...(illisibles.length ? { illisibles } : {}), ...(manquent.length ? { manquent } : {}), ...(poses.length ? { poses } : {}) })
  }

  // ---------- la liste ----------
  noter(quoi, nom = '') { this.index.journal = [...this.index.journal, { date: maintenant(), quoi, ...(nom ? { nom } : {}) }].slice(-500) }

  async ecrireIndex() {
    const c = this.chemin('index.age'), anciens = this.chemin('.anciens'), la = await octetsDe(c)
    if (this.surDisque && la && empreinte(la) !== this.surDisque) throw dire('Le coffre a changé sur le disque pendant qu’il était ouvert ici : ce changement-ci n’a pas été enregistré. Verrouillez-le, rouvrez-le, puis refaites-le.', 'change')
    const clair = JSON.stringify({ ...this.index, version: this.index.version + 1, precedent: this.surDisque ?? '', ecrit: maintenant() })
    const chiffre = await chiffrer(rembourrer(clair), this.mots, TRAVAIL.cle)
    try {
      if (la) {
        if ((await lstat(anciens).catch(() => null))?.isSymbolicLink()) await rm(anciens) // un lien posé là mènerait ailleurs
        await mkdir(anciens, { recursive: true, mode: 0o700 })
        // Une liste abîmée se garde aussi, mais pas à la place de la bonne.
        await ecrireFichier(join(anciens, this.abimee ? `abimee-${Date.now()}.age` : `index-${String(this.index.version).padStart(9, '0')}.age`), la)
        for (const n of (await readdir(anciens)).filter((x) => LISTE.test(x)).sort().slice(0, -ANCIENS)) await rm(join(anciens, n), { force: true }).catch(() => {})
      }
      await ecrireFichier(c, chiffre)
    } catch (e) { enClair(e) }
    this.index = JSON.parse(clair)
    this.surDisque = empreinte(chiffre)
    this.abimee = false
    delete this.alertes.ecriture
    await this.retenir()
  }
  /** Change la liste et l'écrit. Si l'écriture échoue, la liste d'avant revient. Une action qui a déjà son tour passe par ici. */
  async appliquer(action) {
    this.exiger()
    const tel = structuredClone(this.index)
    try { const r = await action(this.index); await this.ecrireIndex(); return r } catch (e) { if (this.index) this.index = tel; throw e }
  }
  changer(action) { return this.chacun(() => this.appliquer(action)) }

  etat() {
    this.exiger()
    const tous = this.index.documents.filter((d) => !d.supprime), combien = (s) => tous.filter((d) => sorteDe(d) === s).length, vivants = tous.filter((d) => sorteDe(d) === 'document')
    return { exemplaires: combien('exemplaire'), contacts: combien('contact'), secrets: combien('secret'), dossiers: this.index.dossiers ?? [], enAttente: tous.filter((d) => d.preuve && !d.preuve.bloc).length, version: this.index.version, cree: this.index.cree, documents: vivants.length, corbeille: this.index.documents.filter((d) => d.supprime && enCorbeille(d)).length, taille: tous.reduce((t, d) => t + d.taille, 0), verifie: this.index.verifie ?? null, feuille: this.index.feuille ?? null, alertes: this.alertes }
  }

  /**
   * Les documents, les plus récents d'abord. `demande` : des mots, cherchés aussi dans le texte des documents. Les exemplaires, les
   * contacts, les mots de passe et les travaux de l'atelier ont leur propre liste ; dans la corbeille, tout est ensemble.
   */
  lister({ demande = '', corbeille = false } = {}) {
    this.exiger()
    const mots = simple(demande).split(/\s+/).filter(Boolean), manquent = new Set(this.alertes.manquent)
    return this.index.documents.filter((d) => !!d.supprime === corbeille && (corbeille ? enCorbeille(d) : sorteDe(d) === 'document'))
      .map((d) => ({ d, genre: d.genre || deviner(d) }))
      .filter(({ d, genre }) => { const t = simple(`${d.nom} ${d.dossier} ${titreDuGenre(genre)} ${d.note} ${d.texte ?? ''}`); return mots.every((m) => t.includes(m)) })
      .map(({ d: { texte: t, fichier, preuve, secret, contact, atelier, ...d }, genre }) => ({ ...d, titre: titreDe({ ...d, secret, contact, atelier }), sorte: sorteDe({ ...d, secret, contact, atelier }), ...(preuve ? { preuve: { etat: preuve.bloc ? 'faite' : 'attente', demandee: preuve.demandee, ...(preuve.bloc ?? {}) } } : {}), genre, choisi: d.genre ?? '', lu: t !== undefined, ...(manquent.has(d.id) ? { manque: true } : {}) }))
      .sort((a, b) => (a.modifie < b.modifie ? 1 : -1))
  }
  journal() { this.exiger(); return [...this.index.journal].reverse() }
  trouver(id) { const d = this.index.documents.find((x) => x.id === id); if (!d) throw dire('Ce document n’est plus dans le coffre.'); return d }

  // ---------- les documents ----------
  /**
   * Écrit un fichier chiffré, puis le relit : ce qui est dit rangé se rouvre. `morceaux` : son contenu, par bouts.
   * `long` : s'arrête si on verrouille ; ce qui est court s'achève.
   */
  async deposer(description, taille, morceaux, long = true) {
    const fichier = `${randomBytes(16).toString('hex')}.age`, c = this.chemin('documents', fichier), hache = createHash('sha256'), coffre = this
    const dit = Buffer.from(JSON.stringify(description, null, 1), 'utf8')
    const debut = Buffer.concat([tar.avant('etabli.json', dit.length), dit, tar.apres(dit.length), tar.avant(description.nom, taille, Date.parse(description.ajoute))])
    const utile = debut.length + taille + tar.apres(taille).length + 1024
    async function* archive() {
      yield new Uint8Array(debut)
      let vu = 0
      for await (const m of morceaux) { if (long) coffre.poursuivre(); hache.update(m); vu += m.length; yield new Uint8Array(m) }
      if (vu !== taille) throw dire('Ce fichier a changé pendant la copie : recommencez.')
      yield new Uint8Array(tar.apres(taille))
      for (let reste = tar.arrondir(utile) - utile + 1024; reste > 0; reste -= 65536) yield new Uint8Array(Math.min(reste, 65536))
    }
    await mkdir(dirname(c), { recursive: true, mode: 0o700 }).catch(enClair)
    const provisoire = `${c}.tmp`, f = await open(provisoire, 'wx', 0o600).catch(enClair)
    try {
      for await (const m of await chiffrer(ReadableStream.from(archive()), this.mots, TRAVAIL.cle)) await f.appendFile(m)
      await f.sync()
      await f.close()
      await rename(provisoire, c)
      await ancrer(dirname(c))
      const sha256 = hache.digest('hex')
      if ((await this.parcourir(fichier, long ? () => this.poursuivre() : undefined)).sha256 !== sha256) throw dire('Ce document ne se relit pas une fois écrit : le disque a peut-être un problème. L’original n’a pas bougé.')
      return { fichier, sha256 }
    } catch (e) {
      await f.close().catch(() => {})
      for (const x of [provisoire, c]) await rm(x, { force: true }).catch(() => {})
      return enClair(e)
    }
  }

  /** Un fichier du coffre, déchiffré à mesure : { description, taille }, puis son contenu par morceaux. */
  async* derouler(fichier, mots = this.mots) {
    const f = await ouvrirBrut(this.chemin('documents', fichier), { taille: MAXIMUM * 1.2 }), dit = []
    try {
      let rang = 0
      for await (const x of tar.derouler(await dechiffrer(Readable.toWeb(f.createReadStream({ start: 0, autoClose: false, highWaterMark: 1 << 20 })), mots))) {
        if (Buffer.isBuffer(x)) { if (rang === 1) dit.push(x); else yield x; continue }
        rang++
        if (rang > 2 || (rang === 1 && (x.nom !== 'etabli.json' || x.taille > 1 << 20))) throw dire('Ce fichier du coffre est abîmé.', 'abime')
        if (rang === 2) yield { description: JSON.parse(Buffer.concat(dit).toString('utf8')), taille: x.taille }
      }
      if (rang !== 2) throw dire('Ce fichier du coffre est abîmé.', 'abime')
    } finally { await f.close().catch(() => {}) }
  }
  /** Le lit en entier. `suivre` reçoit chaque morceau, et la taille du tout. */
  async parcourir(fichier, suivre = () => {}, mots = this.mots) {
    const hache = createHash('sha256')
    let tete = null
    for await (const x of this.derouler(fichier, mots)) { if (Buffer.isBuffer(x)) { hache.update(x); await suivre(x, tete.taille) } else tete = x }
    return { ...tete, sha256: hache.digest('hex') }
  }
  /** Le contenu d'un document de la liste, par morceaux, comparé à son empreinte : une erreur à la fin vaut pour tout ce qui précède. */
  async* morceaux(d) {
    // Celui de cet instant : un changement peut le remplacer pendant qu'on le lit, et l'ancien se compare à sa propre empreinte.
    const hache = createHash('sha256'), { fichier, sha256 } = d
    try { for await (const x of this.derouler(fichier)) if (Buffer.isBuffer(x)) { hache.update(x); yield x } } catch (e) {
      if (e.code === 'arret') throw e
      throw dire(e.code === 'ENOENT' ? 'Le fichier de ce document manque dans le coffre. Reprenez-le dans une sauvegarde.' : 'Le fichier de ce document est abîmé. Reprenez-le dans une sauvegarde.', e.code === 'ENOENT' ? 'manque' : 'abime')
    }
    if (hache.digest('hex') !== sha256) throw dire('Ce document n’est pas celui qui avait été rangé : son empreinte a changé.', 'abime')
  }
  /** Se relit-il ? null, ou ce qui ne va pas. */
  async souci(d, long = true) { try { for await (const _ of this.morceaux(d)) if (long) this.poursuivre(); this.abimes.delete(d.id); return null } catch (e) { if (e.code === 'arret') throw e; this.abimes.add(d.id); return e.message } }

  /** Range un fichier du disque, sans l'y toucher ; ou des octets ; ou un flux. `ajoute` : sa date, s'il revient d'ailleurs avec elle. */
  ajouter({ chemin, octets, flux, taille, nom, ...champs }, { id = idNeuf() } = {}) {
    return this.chacun(async () => {
      this.exiger()
      this.exigerReconnu()
      const s = chemin ? await stat(chemin) : null
      if (s && !s.isFile()) throw dire('Un dossier ne s’ajoute pas d’un coup : choisissez ses fichiers.')
      const n = s?.size ?? taille ?? octets.length
      if (n > MAXIMUM) throw dire('Ce fichier fait plus de 2 Go : le coffre est fait pour des documents.')
      const f = fiche({ ...champs, id, nom: nom ?? basename(chemin), ajoute: champs.ajoute ?? maintenant(), modifie: maintenant() })
      const depose = await this.deposer(f, n, chemin ? createReadStream(chemin, { highWaterMark: 1 << 16 }) : flux ?? [octets], !octets)
      try {
        return await this.appliquer(async (index) => {
          const pareil = index.documents.find((d) => d.sha256 === depose.sha256 && d.taille === n && !d.supprime && referenceDe(d) === referenceDe(f))
          if (!pareil) { index.documents.push({ ...f, ...depose, taille: n }); this.etapes.set(f.id, depose.sha256); if (!f.atelier) this.noter('Ajouté', titreDe(f)); return { id: f.id, nom: f.nom, sha256: depose.sha256 } }
          // Déjà là ? Encore faut-il qu'il se relise : sinon, celui-ci prend sa place.
          const souci = await this.souci(pareil, !octets)
          index.effaces.push(souci ? pareil.fichier : depose.fichier)
          const prouve = prouveMieux(f, pareil)
          if (prouve) { pareil.preuve = f.preuve; this.noter('Preuve de date reprise', pareil.nom) }
          if (!souci) return { id: pareil.id, nom: pareil.nom, deja: !prouve }
          pareil.fichier = depose.fichier
          this.abimes.delete(pareil.id)
          this.neManquePlus([pareil])
          this.noter('Fichier abîmé remplacé', titreDe(pareil))
          return { id: pareil.id, nom: pareil.nom, repare: true }
        })
      } catch (e) { if (chemin) await rm(this.chemin('documents', depose.fichier), { force: true }).catch(() => {}); throw e } finally { await this.balayer() }
    })
  }
  /**
   * Plusieurs d'un coup, en une seule écriture de la liste : tous, ou aucun ; après une coupure de courant, ceux qui étaient déjà
   * écrits. [{ nom, octets, …champs }]. Ce qui y est déjà, à l'identique, n'y entre pas deux fois. Rend { ajoutes, deja }.
   */
  ajouterLot(liste, quoi, avance = () => {}) {
    return this.chacun(async () => {
      this.exiger()
      this.exigerReconnu()
      const neufs = [], cle = (d) => `${d.sha256} ${referenceDe(d)}`, la = new Set(this.index.documents.filter((d) => !d.supprime).map(cle))
      try {
        for (const [i, { octets, ...champs }] of liste.entries()) {
          this.poursuivre()
          const f = fiche({ ...champs, id: idNeuf(), ajoute: maintenant(), modifie: maintenant() }), c = cle({ ...f, sha256: empreinte(octets) })
          if (la.has(c)) continue
          la.add(c)
          neufs.push({ ...f, ...await this.deposer(f, octets.length, [octets], false), taille: octets.length })
          if (i % 10 === 0) avance(`${i + 1} sur ${liste.length}`)
        }
        if (neufs.length) await this.appliquer((index) => { index.documents.push(...neufs); this.noter(quoi, `${neufs.length}`) })
        return { ajoutes: neufs.length, deja: liste.length - neufs.length }
      } catch (e) { for (const d of neufs) await rm(this.chemin('documents', d.fichier), { force: true }).catch(() => {}); throw e }
    })
  }
  /** Ce qu'on range dans un coffre qui n'est peut-être pas le sien serait lu par quelqu'un d'autre. */
  exigerReconnu() { if (this.alertes.doute?.quoi === 'cle') throw dire('Ce coffre n’a pas la clé de celui qu’Établi connaît ici. Dites d’abord, en haut de la liste, si c’est voulu.', 'doute') }

  /** Le contenu d'un document, vérifié contre son empreinte. Un fichier que le changement de clé vient de renommer est relu à sa nouvelle place. */
  async lire(id) {
    this.exiger()
    const relire = async () => {
      const d = this.trouver(id)
      if (d.taille > MONTRABLE) throw dire('Ce document est trop gros pour être montré ici : sortez-en une copie.', 'gros')
      const octets = Buffer.allocUnsafeSlow(d.taille)
      let n = 0
      for await (const m of this.morceaux(d)) { m.copy(octets, n); n += m.length }
      return { id, nom: d.nom, type: d.type, octets }
    }
    try { return await relire() } catch (e) { if (e.code !== 'manque') throw e; await this.tour.catch(() => {}); this.exiger(); return relire() }
  }

  /** Sort une copie en clair, par morceaux. `options` : { remplacer }, si la personne a choisi d'écraser ce qui était là. */
  exporter(id, chemin, options) {
    return this.chacun(async () => {
      this.exiger()
      const d = this.trouver(id), coffre = this
      await sortir(chemin, (async function* () { for await (const m of coffre.morceaux(d)) { coffre.poursuivre(); yield m } }()), options)
      await this.appliquer(() => this.noter('Copie sortie', d.nom)).catch(sansPlace)
      return { nom: basename(chemin) }
    })
  }
  modifier(id, champs) { return this.changer(() => this.ficher(id, champs)) }
  /** Sa fiche seule, quand on a déjà son tour. */
  ficher(id, champs) {
    if (Object.keys(champs).some((x) => x !== 'texte')) this.exigerReconnu()
    const d = this.trouver(id), neuf = fiche({ ...d, ...champs, id, exemplaire: d.exemplaire, preuve: d.preuve, contact: d.contact, secret: d.secret, atelier: d.atelier })
    Object.assign(d, neuf, champs.texte === undefined ? {} : { texte: motsDistincts(champs.texte) }, 'texte' in champs && Object.keys(champs).length === 1 ? { modifie: d.modifie } : { modifie: maintenant() })
    return { id }
  }

  /**
   * Un changement que le fichier lui-même doit porter, et pas seulement la liste : il est écrit à nouveau avec sa nouvelle
   * description, relu, puis l'ancien s'efface. Un fichier qui ne se relit plus reste où il est : la liste seule change.
   */
  reecrire(id, champs, quoi = '') {
    return this.chacun(async () => {
      this.exiger()
      this.exigerReconnu()
      const d = this.trouver(id), f = fiche({ ...d, ...champs, id, modifie: maintenant() })
      const depose = await this.deposer(f, d.taille, this.morceaux(d), false).catch((e) => { if (e.code !== 'abime' && e.code !== 'manque') throw e; return null })
      try {
        return await this.appliquer((index) => {
          const la = this.trouver(id)
          if (depose) index.effaces.push(la.fichier)
          Object.assign(la, f, depose ?? {})
          if (quoi) this.noter(quoi, f.nom)
          return { id }
        })
      } catch (e) { if (depose) await rm(this.chemin('documents', depose.fichier), { force: true }).catch(() => {}); throw e } finally { await this.balayer() }
    })
  }

  /**
   * Range plusieurs documents d'un coup, en une seule écriture : [{ id, dossier, genre }], l'un, l'autre ou les deux.
   * Rend ce qu'ils avaient, de quoi revenir en arrière.
   */
  classer(liste) {
    return this.changer(() => {
      this.exigerReconnu()
      return liste.map(({ id, dossier, genre }) => {
        const d = this.trouver(id), avant = { id, dossier: d.dossier, genre: d.genre ?? '' }
        // Ce qui était dans « Identité » reste une pièce d'identité quand on le range ailleurs.
        const garde = genre ?? (dossier !== undefined && !d.genre ? genreDuDossier(d.dossier) : d.genre)
        Object.assign(d, fiche({ ...d, dossier: dossier ?? d.dossier, genre: garde, id }))
        return avant
      })
    })
  }

  /**
   * Range des documents, et dit quels dossiers existent même vides, en une seule écriture : { documents: [{ id, dossier }], dossiers }.
   * Rend ce qu'il y avait, sous la même forme.
   */
  ranger({ documents = [], dossiers = null }) {
    return this.changer((index) => {
      this.exigerReconnu()
      const avant = { documents: documents.map(({ id }) => ({ id, dossier: this.trouver(id).dossier })), dossiers: index.dossiers ?? [] }
      for (const { id, dossier } of documents) { const d = this.trouver(id), garde = d.genre || genreDuDossier(d.dossier); Object.assign(d, fiche({ ...d, dossier, genre: sorteDe(d) === 'document' ? garde : d.genre, id })) }
      if (dossiers) index.dossiers = [...new Set(dossiers.map(cheminPropre).filter(Boolean))].slice(0, 2000)
      return avant
    })
  }

  /**
   * Un nouveau contenu pour une note, un contact, un mot de passe. Celui d'avant va à la corbeille du coffre, ou reste à côté s'il a
   * sa preuve de date : elle ne vaut que pour lui. `suite` : une étape de plus du même changement, l'étape d'avant s'efface ; mais
   * seulement si c'en est une (`etapes`), et jamais ce qu'il y avait quand le changement a commencé. `jetable` : un travail de
   * l'atelier, dont aucune étape ne se garde.
   */
  remplacer(id, octets, champs = {}, { suite = false, jetable = false } = {}) {
    return this.chacun(async () => {
      this.exiger()
      this.exigerReconnu()
      // Une lettre tapée puis effacée ne fait pas une version de plus.
      if (empreinte(octets) === this.trouver(id).sha256) return this.appliquer(() => this.ficher(id, champs))
      const f = fiche({ ...this.trouver(id), ...champs, id, modifie: maintenant(), exemplaire: null, preuve: null }), depose = await this.deposer(f, octets.length, [octets], false)
      return this.appliquer((index) => {
        const la = this.trouver(id), etape = !la.preuve && (jetable || (suite && this.etapes.get(id) === la.sha256)), vieux = etape ? null : remplacee(la)
        if (etape) index.effaces.push(la.fichier)
        else index.documents.push(vieux)
        Object.assign(la, f, depose, { taille: octets.length, texte: undefined })
        delete la.preuve
        this.etapes.set(id, depose.sha256)
        if (!etape) this.noter('Modifié', titreDe(f))
        return { id, ...(!vieux || vieux.supprime ? {} : { gardee: vieux.nom }) }
      }).finally(() => this.balayer())
    })
  }

  /** À la corbeille du coffre. Le travail de l'atelier qui a fait ce document y va avec lui, et en revient avec lui. */
  jeter(id) { return this.changer(() => { const d = this.trouver(id), quand = maintenant(); for (const x of [d, ...this.travauxDe(id)]) x.supprime = quand; this.noter('Mis à la corbeille', titreDe(d)); return { id } }) }
  reprendre(id) { return this.changer(() => { const d = this.trouver(id); for (const x of [d, ...this.travauxDe(id)]) delete x.supprime; this.noter('Sorti de la corbeille', titreDe(d)); return { id } }) }
  travauxDe(id) { return this.index.documents.filter((x) => x.atelier?.resultat === id) }
  /** Efface pour de bon : un document, ou toute la corbeille. Rend { effaces, gardent }, `gardent` : les travaux qui montrent encore leurs pages. */
  async effacer(id = null) {
    const { effaces, gardent } = await this.chacun(async () => {
      try {
        return await this.appliquer((index) => {
          const partent = index.documents.filter((d) => d.supprime && (id === null || d.id === id)), vus = partent.filter(enCorbeille), combien = vus.length, nom = combien === 1 ? titreDe(vus[0]) : `${combien} documents`
          const gardent = this.oter(partent)
          if (combien) this.noter('Effacé', nom)
          return { effaces: combien, gardent }
        })
      } finally { await this.balayer() }
    })
    // Le fichier de ces pages oublie aussi ce qu'il disait du document.
    for (const x of gardent) await this.reecrire(x.id, {}).catch(() => {})
    return { effaces, gardent: [...new Set(gardent.map((x) => x.travail))] }
  }
  purger() {
    const limite = Date.now() - CORBEILLE, vieux = this.index.documents.filter((d) => d.supprime && Date.parse(d.supprime) < limite)
    // Des pages rangées pour un travail de l'atelier qui n'a jamais été enregistré.
    const la = new Set(this.index.documents.map((d) => d.id))
    this.oter(this.index.documents.filter((d) => d.atelier?.projet && !la.has(d.atelier.projet) && Date.now() - Date.parse(d.ajoute) > JOUR))
    if (!vieux.length) return
    this.oter(vieux)
    this.noter('Effacé après trente jours de corbeille', vieux.length > 1 ? `${vieux.length} documents` : titreDe(vieux[0]))
  }
  /** Leur fichier est revenu, ou ils ont quitté la liste. */
  neManquePlus(documents) { const r = this.alertes.manquent?.filter((id) => !documents.some((d) => d.id === id)); if (r?.length) this.alertes.manquent = r; else delete this.alertes.manquent }
  /**
   * Ce qui n'existait que par eux part avec : le travail dont vient un document, les pages d'un travail, celles tirées d'un document.
   * Des pages qu'un autre travail montre encore restent, cachées, et deviennent les siennes : un PDF signé se modifie encore quand
   * l'original est effacé. Rend ces documents : [{ id, travail }], `travail` : son nom.
   */
  oter(ceux) {
    const { documents } = this.index, ids = new Set([...ceux, ...ceux.flatMap((d) => this.travauxDe(d.id))].map((d) => d.id)), perdus = new Set([...(this.alertes.manquent ?? []), ...this.abimes])
    const partent = new Set(documents.filter((d) => ids.has(d.id) || ids.has(d.atelier?.projet) || ids.has(d.atelier?.source))), gardent = []
    const pages = (d) => ['document', 'piece'].includes(sorteDe(d)) && !perdus.has(d.id)
    for (const d of [...partent].filter(pages)) {
      if (documents.some((x) => !partent.has(x) && x.sha256 === d.sha256 && pages(x))) continue
      const travail = documents.find((x) => !partent.has(x) && x.atelier?.cles?.includes(d.sha256))
      if (!travail) continue
      partent.delete(d)
      if (sorteDe(d) === 'document') gardent.push({ id: d.id, travail: titreDe(travail) })
      // Du document, il ne reste que ses pages : ni sa note, ni son texte, ni son dossier.
      const neuf = { ...fiche({ id: d.id, nom: d.nom, type: d.type, ajoute: d.ajoute, modifie: d.modifie, atelier: { projet: travail.id } }), fichier: d.fichier, taille: d.taille, sha256: d.sha256 }
      for (const k of Object.keys(d)) delete d[k]
      Object.assign(d, neuf)
    }
    this.neManquePlus([...partent])
    this.index.documents = documents.filter((d) => !partent.has(d))
    this.index.effaces.push(...[...partent].map((d) => d.fichier))
    return gardent
  }
  /** Les fichiers effacés de la liste quittent le disque, une fois la liste écrite. */
  async balayer() {
    if (!this.index) return
    const cites = new Set(this.index.documents.map((d) => d.fichier))
    for (const f of this.index.effaces) if (!cites.has(f)) await rm(this.chemin('documents', f), { force: true }).catch(() => {})
  }

  // ---------- la phrase, la clé ----------
  /** Les 24 mots, à qui redonne la phrase : un coffre laissé ouvert ne les donne pas. */
  async exigerPhrase(phrase) { this.exiger(); const mots = await this.motsAvec(phrase); if (mots !== this.mots) throw new Error('La clé du disque n’est pas celle du coffre ouvert.'); return mots }
  secours(phrase) { return this.chacun(() => this.exigerPhrase(phrase)) }
  feuilleFaite() { return this.changer((index) => { index.feuille = maintenant(); this.noter('Feuille de secours faite') }) }

  changerPhrase(ancienne, neuve) { return this.remplacerPhrase(neuve, () => this.exigerPhrase(ancienne), 'Phrase changée') }
  /** `prouver` rend les 24 mots, à qui les a : par la phrase d'avant, ou par une clé et son code (cles.js). */
  remplacerPhrase(neuve, prouver, dit) {
    return this.chacun(async () => {
      this.exiger()
      exigerTiree(neuve)
      if (await prouver() !== this.mots) throw new Error('La clé du disque n’est pas celle du coffre ouvert.')
      await this.ecrireCle(neuve)
      // La phrase est changée, et c'est cela qu'il faut dire, même si le journal n'a pas pu l'écrire.
      await this.appliquer(() => this.noter(dit)).catch(sansPlace)
    })
  }

  /**
   * Une nouvelle clé : tout est rechiffré dans un coffre neuf, relu, puis mis à la place de l'autre. L'ancienne feuille
   * de secours n'ouvre plus rien ici (mais toujours les anciennes sauvegardes). `neuve` : une autre phrase, si quelqu'un
   * a pu voir celle d'aujourd'hui.
   */
  renouveler(phrase, neuve = null, avance = () => {}) {
    const jeton = this.changement = { arrete: false }, poursuivre = () => { if (this.presse || jeton.arrete) throw INTERROMPU() }
    return this.chacun(async () => {
      this.exiger()
      if (neuve) exigerTiree(neuve)
      poursuivre()
      if (this.alertes.doute) throw dire('Ce coffre n’est pas tout à fait celui qu’Établi connaît ici. Dites d’abord, en haut de la liste, si c’est voulu.', 'doute')
      await this.exigerPhrase(phrase)
      poursuivre()
      await this.rapprocher() // un fichier du coffre remis là depuis l'ouverture en fait partie
      if (this.alertes.manquent) throw dire('Il manque des fichiers dans ce coffre : reprenez-les, ou effacez ces documents, avant de changer la clé.', 'manque')
      if ((await lstat(this.racine)).isSymbolicLink()) throw dire('Le dossier « Coffre » est un lien vers un autre endroit : remettez le vrai dossier à sa place avant de changer la clé.')
      const ici = aCote(this.racine, PREPARE), la = aCote(this.racine, REMPLACE), tous = this.index.documents
      for (const x of [ici, la]) { await retirer(x, this.racine); if (await existe(x)) throw dire(`Un dossier « ${basename(x)} » gêne, à côté du coffre : déplacez-le.`) }
      const { bavail, bsize } = await statfs(dirname(this.racine)), besoin = tous.reduce((t, d) => t + d.taille, 0) * 1.15 + 50 * 1024 ** 2
      if (bavail * bsize < besoin) throw dire(`Il faut ${Math.ceil(besoin / 1024 ** 3 * 10) / 10} Go libres pour tout rechiffrer à côté.`, 'place')
      const neuf = new Coffre(ici, { travail: this.travail }), date = maintenant()
      neuf.poursuivre = poursuivre
      try {
        await mkdir(ici, { mode: 0o700 })
        await ecrireFichier(neuf.chemin(MARQUE), `${date}\n`)
        await mkdir(neuf.chemin('documents'), { mode: 0o700 })
        await ecrireFichier(neuf.chemin('LISEZ-MOI.txt'), LISEZ_MOI)
        Object.assign(neuf, { mots: enMots(nouvelleCle()), index: { ...structuredClone(this.index), documents: [], effaces: [], feuille: null, cles: [] }, surDisque: null }) // une clé ouvre les anciens mots : elles se rajoutent
        for (const [i, d] of tous.entries()) {
          avance(`Document ${i + 1} sur ${tous.length}`)
          const depose = await neuf.deposer(fiche(d), d.taille, this.morceaux(d))
          if (depose.sha256 !== d.sha256) throw new Error('Un document ne s’est pas recopié à l’identique.')
          neuf.index.documents.push({ ...structuredClone(d), fichier: depose.fichier })
        }
        // Ce qui ne s'ouvre pas avec cette clé suit, tel quel, avec la clé d'avant s'il en reste une.
        const connus = new Set([...tous.map((d) => d.fichier), ...this.index.effaces]), autres = (await this.fichiers()).filter((f) => !connus.has(f))
        const cles = autres.length ? (await readdir(this.chemin('.anciens')).catch(() => [])).filter((n) => /^cle-\d+\.age$/.test(n)) : []
        if (cles.length) await mkdir(neuf.chemin('.anciens'), { mode: 0o700 })
        for (const [d, l] of [['documents', autres], ['.anciens', cles]]) for (const f of l) if ((await lstat(this.chemin(d, f))).isFile()) await suivre(this.chemin(d, f), neuf.chemin(d, f))
        avance('Relecture')
        neuf.noter('Clé changée, tout a été rechiffré')
        await neuf.ecrireIndex()
        await neuf.ecrireCle(neuve ?? phrase)
        const relu = new Coffre(ici, { travail: this.travail })
        if ((await relu.lireIndex(await relu.motsAvec(neuve ?? phrase), true)).index.documents.length !== tous.length) throw new Error('Le nouveau coffre ne se relit pas.')
        poursuivre()
        await this.retenir({ ensuite: neuf.portrait() }) // coupé juste après l'échange, le nouveau sera reconnu
        await ecrireFichier(this.chemin(MARQUE), `${date}\n`)
        await rename(this.racine, la)
        await rename(ici, this.racine).catch(async (e) => { await rename(la, this.racine); throw e })
        await ancrer(dirname(this.racine))
      } catch (e) {
        await retirer(ici, this.racine).catch(() => {})
        await rm(this.chemin(MARQUE), { force: true }).catch(() => {})
        return enClair(e)
      }
      const { illisibles, poses } = this.alertes
      Object.assign(this, { mots: neuf.mots, index: neuf.index, surDisque: neuf.surDisque, alertes: { ...(illisibles ? { illisibles } : {}), ...(poses ? { poses } : {}) } })
      await this.retenir()
      await retirer(la, this.racine).catch(() => {})
      await rm(this.chemin(MARQUE), { force: true }).catch(() => {})
      return { mots: this.mots }
    }).finally(() => { if (this.changement === jeton) this.changement = null })
  }

  // ---------- un coffre d'avant, sorti d'une sauvegarde ----------
  /** L'ouvre sans rien y écrire. La même clé suffit ; si elle a changé depuis, il faut la phrase de ce temps-là. */
  async ancien(racine, phrase = null) {
    this.exiger()
    if (!(await Coffre.existe(racine))) throw dire('Il n’y a pas de coffre dans ce dossier : choisissez celui qui s’appelle « Coffre ».')
    const autre = new Coffre(racine, { travail: this.travail }), mots = phrase === null ? this.mots : await autre.motsAvec(phrase)
    const { index } = await autre.lireIndex(mots, phrase !== null).catch((e) => { throw e.code === 'mots' && phrase === null ? dire('Ce coffre a une autre clé.', 'phrase') : e })
    return Object.assign(autre, { mots, index })
  }
  /** Ce qu'il contient et qui n'est plus ici : [{ id, nom, dossier, taille, ajoute, pour, preuve }]. `preuve` : il n'y manque que sa preuve de date. */
  async manquants(racine, phrase) {
    // Ce qui est dans la liste, mais dont le fichier manque ou s'est abîmé, est à reprendre aussi.
    const autre = await this.ancien(racine, phrase), perdus = new Set([...(this.alertes.manquent ?? []), ...this.abimes]), cle = (d) => d.sha256 + referenceDe(d), ici = new Map(this.index.documents.filter((d) => !d.supprime && !perdus.has(d.id)).map((d) => [cle(d), d]))
    // De même un document qui est bien ici, mais dont la preuve de date n'est plus que là-bas.
    // Un travail en cours de l'atelier n'est pas un papier perdu : ce qu'il a fait, si.
    return autre.index.documents.filter((d) => !d.atelier && (!ici.has(cle(d)) || prouveMieux(d, ici.get(cle(d)))))
      .map((d) => ({ id: d.id, nom: titreDe(d), sorte: sorteDe(d), dossier: d.dossier, taille: d.taille, ajoute: d.ajoute, corbeille: !!d.supprime, ...(d.exemplaire ? { pour: d.exemplaire.pour } : {}), ...(ici.has(cle(d)) ? { preuve: true } : {}) })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
  }
  /** Les remet ici, avec leur fiche. L'autre coffre ne change pas. */
  async reprendreDe(racine, ids, phrase) {
    const autre = await this.ancien(racine, phrase)
    let n = 0
    for (const id of ids) {
      const d = autre.trouver(id)
      if (!(await this.ajouter({ nom: d.nom, flux: autre.morceaux(d), taille: d.taille, type: d.type, dossier: d.dossier, genre: d.genre, note: d.note, expire: d.expire, exemplaire: d.exemplaire, preuve: d.preuve, contact: d.contact, secret: d.secret, ...(d.exemplaire ? { ajoute: d.ajoute } : {}) })).deja) n++
    }
    return n
  }

  /** Relit tout, document par document : entre deux, le reste peut passer. */
  async verifier(avance = () => {}) {
    this.exiger()
    const abimes = [], tous = [...this.index.documents]
    for (const [i, { id }] of tous.entries()) {
      avance(`Document ${i + 1} sur ${tous.length}`)
      await this.chacun(async () => {
        this.exiger()
        const d = this.index.documents.find((x) => x.id === id), dit = d && await this.souci(d)
        if (dit) abimes.push({ id, nom: titreDe(d), dit })
      })
    }
    await this.changer((index) => { index.verifie = { date: maintenant(), abimes: abimes.length }; this.noter(abimes.length ? `Vérifié : ${abimes.length} abîmé(s)` : 'Vérifié : tout se relit') })
    return { documents: tous.length, abimes }
  }
}

const listeVide = () => ({ coffre: 1, version: 0, precedent: '', cree: maintenant(), documents: [], effaces: [], journal: [] })
/** Ce qui vient d'être fait est fait, même si le journal n'a pas trouvé de place pour le dire. */
export const sansPlace = (e) => { if (!PANNES[e.code]) throw e }
/** Le nom de la version d'avant : « Codes (avant).txt ». */
const avant = (nom) => { const x = extname(nom); return `${nom.slice(0, nom.length - x.length)} (avant)${x}` }
/** Celui d'une version qui a sa preuve de date : « Codes (version du 25 décembre 2026).txt ». */
const versionDu = (nom, { demandee }) => { const x = extname(nom); return `${nom.slice(0, nom.length - x.length)} (version du ${new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(demandee))})${x}` }
/** La version qu'une autre remplace : à la corbeille, sauf si une preuve de date ne vaut que pour elle. */
const remplacee = (d) => ({ ...d, id: idNeuf(), ...(d.preuve ? { nom: versionDu(d.nom, d.preuve) } : { nom: avant(d.nom), supprime: maintenant() }) })
/** Le même document, avec une preuve de date que l'autre n'a pas, ou qui attend encore son bloc. */
const prouveMieux = (d, la) => !!d.preuve && !la.preuve?.bloc && (!!d.preuve.bloc || !la.preuve)
/** Papier, exemplaire, contact, mot de passe, travail de l'atelier, page d'un travail : ce qu'est un document du coffre. */
export const sorteDe = (d) => (d.exemplaire ? 'exemplaire' : d.contact ? 'contact' : d.secret ? 'secret' : d.atelier ? (d.atelier.projet ? 'piece' : 'projet') : 'document')
/** Son nom, tel qu'on le lit : celui d'un contact, d'un mot de passe ou d'un travail de l'atelier, sans la fin de son fichier. */
const titreDe = (d) => (d.contact || d.secret || d.atelier ? d.nom.replace(/\.(vcf|json)$/, '') : d.nom)
/** Une page d'un travail, ou le travail dont vient un document, suivent sans se montrer. */
const enCorbeille = (d) => !d.atelier || (sorteDe(d) === 'projet' && !d.atelier.resultat)
/**
 * Le même contenu peut être deux choses : deux exemplaires du même document, à deux personnes ; une carte de visite rangée comme un
 * papier, et le contact du carnet. La référence les distingue.
 */
const referenceDe = (d) => { const s = sorteDe(d); return s === 'exemplaire' ? d.exemplaire.ref : s === 'document' ? '' : s === 'projet' ? `projet ${d.id}` : s === 'piece' ? `piece ${d.atelier.projet}` : s }
export const simple = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** De quoi chercher dans un document, sans garder son texte deux fois : ses mots, chacun une seule fois. */
const motsDistincts = (t) => [...new Set(simple(t).split(/\s+/).map((m) => m.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter((m) => m && m.length < 60))].join(' ').slice(0, 12000)
/** La fiche d'un document : seulement ce qui est attendu, à la bonne longueur. */
export function fiche({ id, nom, type, dossier, genre, note, expire, ajoute, modifie, exemplaire, preuve, contact, secret, atelier }) {
  const n = nomPropre(nom), x = exemplairePropre(exemplaire), p = preuvePropre(preuve), c = contactPropre(contact), s = secretPropre(secret), a = atelierPropre(atelier)
  return { ...(x ? { exemplaire: x } : {}), ...(p ? { preuve: p } : {}), ...(c ? { contact: c } : {}), ...(s ? { secret: s } : {}), ...(a ? { atelier: a } : {}), id, nom: n, type: type === 'text/plain' ? type : typeDe(n), dossier: cheminPropre(dossier), genre: genrePropre(genre), note: texte(note, 4000), expire: jourPropre(expire), ajoute, modifie: modifie ?? ajoute }
}
/** Un travail de l'atelier PDF (`resultat` : le document qu'il a fait ; `cles` : les empreintes des pages qu'on lui a données) ; ou une de ses pages (`projet` : lequel, `source` : le document d'où elle vient). */
function atelierPropre(a) {
  if (!a || typeof a !== 'object') return null
  const id = (v) => (/^[0-9a-f]{16}$/.test(v ?? '') ? v : '')
  const cles = Array.isArray(a.cles) ? a.cles.filter((k) => /^[0-9a-f]{64}$/.test(k)).slice(0, 10000) : []
  return { ...Object.fromEntries(['projet', 'source', 'resultat'].map((k) => [k, id(a[k])]).filter(([, v]) => v)), ...(cles.length ? { cles } : {}) }
}
/** Un exemplaire donné à quelqu'un (exemplaires.js) : sa référence, son numéro caché, à qui, de quoi, ses marques, et celles (`deja`) que portait le fichier dont il vient. */
function exemplairePropre(x) {
  const reference = (r) => /^\d{10}$/.test(r)
  if (!x || !reference(x.ref) || !/^[0-9a-f-]{36}$/.test(x.numero)) return null
  const deja = Array.isArray(x.deja) ? x.deja.filter(reference).slice(0, 20) : []
  return { ref: x.ref, numero: x.numero, pour: texte(x.pour, 120).trim() || 'Quelqu’un', de: nomPropre(x.de), source: /^[0-9a-f]{16}$/.test(x.source) ? x.source : '', ...(deja.length ? { deja } : {}), marques: Object.fromEntries(['imprimee', 'cachee', 'filigrane', 'signature'].map((k) => [k, !!x.marques?.[k]])) }
}
/** La preuve de sa date : le fichier .ots, et le bloc où il mène. */
function preuvePropre(p) {
  if (!p || typeof p.ots !== 'string' || p.ots.length > 400000) return null
  const b = p.bloc
  return { ots: p.ots, demandee: texte(p.demandee, 30), ...(Number.isInteger(b?.hauteur) ? { bloc: { hauteur: b.hauteur, date: texte(b.date, 30), temoins: +b.temoins || 1 } } : {}) }
}
/** Une phrase se tire, elle ne s'invente pas : tout le reste ne vaut que ce qu'elle vaut. */
function exigerTiree(phrase) { if (!estTiree(phrase)) throw dire('Il faut une phrase de huit mots tirés au hasard : prenez celle qu’Établi propose.', 'faible') }
