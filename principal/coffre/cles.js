// Ouvrir le coffre avec une clé et un code, au lieu de la phrase. La phrase et la feuille de secours marchent toujours : une clé
// perdue n'enferme rien. Il y en a de deux genres :
//
//   usb    une clé USB ordinaire. Elle porte un petit fichier, avec 256 bits tirés au hasard : avec le code, ils ouvrent
//          cles/usb-….age. Sans elle, il n'y a rien à deviner. Mais un fichier se copie : à qui l'a eue en main, il ne reste que le code.
//   fido   une clé de sécurité, YubiKey ou une autre à la norme FIDO2. Elle calcule elle-même ce qui ouvre cles/fido-….age, une fois
//          son code tapé et sa surface touchée. Elle ne se copie pas, et se bloque après huit codes faux.
//
// Ce qu'elles ouvrent, ce sont les 24 mots, comme cle.age avec la phrase : changer la phrase n'y change rien, changer la clé du coffre les
// retire toutes. Le format est toujours age. Pour une clé de sécurité, c'est celui de la bibliothèque et de son greffon
// (age-encryption.org/fido2prf) : « age » et « age-plugin-fido2prf » ouvrent le coffre sans Établi.
//
// Le nom qu'on leur donne est dans la liste chiffrée. Le dossier dit seulement combien il y en a, et leur genre.

import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { bech32 } from '@scure/base'
import { Decrypter, Encrypter, webauthn } from 'age-encryption'
import { reprocheFido, reprocheUsb } from '../../interface/coffre/codes.js'
import { PANNES, ecrireFichier } from '../dossier.js'
import { Appareils, FIGEE } from './appareils.js'
import { LISEZ_MOI, chiffrer, dechiffrerFichier, dire, idNeuf, maintenant, octetsDe, sansPlace } from './coffre.js'
import { verifierMots } from './mots.js'

const FAITE = /^(usb|fido)-([0-9a-f]{16})\.age$/, IDENTITE = /^AGE-PLUGIN-FIDO2PRF-1[A-Z0-9]+$/m
const INCONNUE = 'Cette clé est celle d’un coffre d’avant, ou d’avant un changement de sa clé. Ouvrez avec la phrase, puis ajoutez-la de nouveau.'
const ABIMEE = 'Le fichier de cette clé est abîmé. Ouvrez avec la phrase, retirez-la dans « Sécurité », puis ajoutez-la de nouveau.'
/** De plusieurs refus, celui qui aide le plus : le code d'abord, puis ce qui est abîmé. */
const pire = (a, b) => (!a || (a.code !== 'code' && b.code === 'code') || (a.code === 'perimee' && b.code === 'abimee') ? b : a)

// ---------- la clé USB ----------
const nomSurUsb = (id) => `Etabli, cle du coffre ${id}.txt`
const texteUsb = (id, secret) => `Cette clé USB ouvre un coffre d'Établi, avec le code qui va avec.

Ne copiez pas ce fichier, ne l'envoyez à personne : avec le coffre, il ne resterait
que le code à deviner. Clé perdue ? Retirez-la dans Établi : Coffre, Sécurité.

etabli-cle-usb:${id}:${secret}
`
const lireUsb = (t) => { const m = /etabli-cle-usb:([0-9a-f]{16}):([A-Za-z0-9_-]{43})\b/.exec(t); return m && { id: m[1], secret: m[2] } }

// ---------- la clé de sécurité ----------
/** Le nom sous lequel elle connaît le coffre. « .invalid » n'est à personne : aucun site ne pourra jamais le lui demander. */
const CHEZ = 'coffre.etabli.invalid'
/** L'identité qu'attendent age et son greffon : la version, l'identifiant, chez qui, et par où. Du CBOR, écrit en bech32. */
export function identiteFido(identifiant, chez = CHEZ) {
  const mot = (genre, o) => [...(o.length < 24 ? [genre << 5 | o.length] : o.length < 256 ? [genre << 5 | 24, o.length] : [genre << 5 | 25, o.length >> 8, o.length & 255]), ...o]
  return bech32.encode('AGE-PLUGIN-FIDO2PRF-', bech32.toWords(Uint8Array.from([1, ...mot(2, identifiant), ...mot(3, Buffer.from(chez)), 0x81, ...mot(3, Buffer.from('usb'))])), false).toUpperCase()
}
/** Ce que le navigateur demanderait à la clé pour ce fichier : deux nombres, dont elle seule tire deux secrets. */
const sels = (nonce) => Buffer.concat([1, 2].map((n) => createHash('sha256').update('WebAuthn PRF\0age-encryption.org/fido2prf').update(Uint8Array.of(n)).update(nonce).digest()))
/** La bibliothèque passe par le navigateur ; ici, par `demander`, qui reçoit les sels et rend les deux secrets, 64 octets. */
const parCle = (Genre, identite, demander) => Object.assign(new Genre({ identity: identite }), { getCredential: async (nonce) => { const o = await demander(sels(nonce)); return { first: o.subarray(0, 32), second: o.subarray(32, 64) } } })

export class Cles {
  /**
   * @param {import('./coffre.js').Coffre} coffre
   * @param {object} lieux  voir Appareils
   */
  constructor(coffre, lieux = {}) { Object.assign(this, { coffre, appareils: new Appareils(lieux), tenue: null, voulu: null }) }
  chemin(...m) { return this.coffre.chemin('cles', ...m) }

  // ---------- y renoncer ----------
  /** Ce qu'on lance, une chose à la fois. Rend de quoi s'assurer, avant chaque étape, qu'on le veut toujours. */
  vouloir() { const v = this.voulu = {}; return () => { if (this.voulu !== v) throw dire('Arrêté.', 'arret') } }
  renoncer() { this.voulu = null; this.appareils.renoncer() }

  // ---------- celles de ce coffre ----------
  /**
   * Sur le disque : [{ genre, id }], la dernière d'abord. C'est lui qui fait foi ; la liste chiffrée n'a que leurs noms. Un dossier recopié
   * par-dessus un autre peut en avoir une d'avant un changement de clé : elle n'ouvre plus rien, mais elle est là.
   */
  async faites() {
    const l = (await readdir(this.chemin()).catch(() => [])).map((n) => FAITE.exec(n)).filter(Boolean)
    return (await Promise.all(l.map(async ([n, genre, id]) => ({ genre, id, le: await stat(this.chemin(n)).then((s) => s.mtimeMs, () => 0) })))).sort((a, b) => b.le - a.le).map(({ genre, id }) => ({ genre, id }))
  }
  /** Ce qu'en dit la liste chiffrée : { id, genre, nom, ajoutee, servie }. Rien, si elle n'a pas été ajoutée à ce coffre-ci. */
  connue(id) { return this.coffre.index?.cles?.find((c) => c.id === id) }
  /** Pour la fenêtre, le coffre ouvert : [{ id, genre, nom, ajoutee, servie, inconnue }]. */
  async lister() {
    this.coffre.exiger()
    return (await this.faites()).map((c) => ({ ...c, nom: c.genre === 'usb' ? 'Clé USB' : 'Clé de sécurité', ajoutee: '', servie: '', inconnue: !this.connue(c.id), ...this.connue(c.id) }))
  }
  /**
   * Les clés USB branchées : [{ nom, la, point, amovible, ids, figee }], `ids` étant celles de ce coffre qu'elles portent. On cherche leur
   * fichier, à son nom : le reste n'est pas lu, ni même listé. Une qui ne répond pas (`figee`) n'en fait pas attendre une autre, ni la
   * phrase ; sauf avec `vraiment`, quand il faut en être sûr.
   */
  async toutesUsb(faites = null, vraiment = false) {
    const ids = (faites ?? await this.faites()).filter((c) => c.genre === 'usb').map((c) => c.id)
    if (!ids.length) return []
    return Promise.all((await this.appareils.disques()).map(async (d) => { const { noms, figee = false } = await this.appareils.presents(d, ids.map(nomSurUsb), vraiment); return { ...d, figee, ids: ids.filter((id) => noms.includes(nomSurUsb(id))) } }))
  }
  /**
   * Devant le coffre fermé : { cles, combien, fermees, figee }. `cles` : celles de ce coffre qui sont branchées, [{ genre, id, nom }] ; d'une clé de
   * sécurité, on sait seulement qu'il y en a une, elle ne dit pas laquelle sans son code. `combien` : il en a. `fermees` : des clés USB que le bureau n'a pas ouvertes.
   * `figee` : l'une d'elles ne répond pas ; un disque qui dort ne compte pas.
   */
  async dehors() {
    const faites = await this.faites(), a = (genre) => faites.some((c) => c.genre === genre)
    const toutes = await this.toutesUsb(faites), usb = toutes.filter((d) => d.ids.length), fido = a('fido') ? await this.appareils.jetons() : []
    const cles = [...usb.map(({ ids, nom }) => ({ genre: 'usb', id: ids[0], nom })), ...(fido.length ? [{ genre: 'fido', id: '', nom: fido.length > 1 ? '' : fido[0].nom }] : [])]
    return { cles, combien: faites.length, fermees: a('usb') && !cles.length ? await this.appareils.fermees() : [], figee: toutes.some((d) => d.figee && d.amovible) }
  }
  /** Pour en ajouter une : ce qui est branché. */
  async possibles() {
    const [disques, fermees, jetons] = await Promise.all([this.appareils.disques(), this.appareils.fermees(), this.appareils.jetons()])
    return { usb: await Promise.all(disques.map(async (d) => ({ point: d.point, nom: d.nom, la: d.la, amovible: d.amovible, ...await this.appareils.taille(d) }))), fermees, fido: jetons.map(({ nom, la }) => ({ nom, la })) }
  }
  monter(source) { return this.appareils.monter(source) }

  // ---------- ouvrir ----------
  /** @param {{ genre: string, id?: string }} cle  @param {string} code  @param {(etape: string) => void} avance */
  async ouvrir(cle, code, avance = () => {}) {
    const encore = this.vouloir()
    const { etat, ...tenue } = await this.essayer(cle, code, avance, encore, (mots, id) => this.coffre.chacun(() => { encore(); return this.coffre.ouvrirAvec(mots, true, id) }))
    this.tenue = tenue
    return etat
  }
  /**
   * Avec la clé et son code, cherche les 24 mots que `prendre` accepte. Elle peut en donner d'autres, d'avant un changement de clé :
   * `prendre` les refuse (« mots »), et l'on passe à la suivante. Rend ce qu'il rend (`etat`), et la clé : { genre, id, la, point }.
   */
  async essayer({ genre, id }, code, avance, encore, prendre) {
    let refus = null
    for await (const { mots, ...cle } of genre === 'usb' ? this.motsUsb(id, code) : this.motsFido(code, avance)) {
      encore()
      try { return { etat: await prendre(mots, cle.id), genre, ...cle } } catch (e) { if (e.code !== 'mots') throw e; refus = dire(INCONNUE, 'perimee') }
    }
    throw refus
  }
  /** Les mots que donne une clé USB, un fichier après l'autre : presque toujours un seul. S'arrête sur ce qui n'allait pas. */
  async *motsUsb(id, code) {
    const toutes = await this.toutesUsb(), d = toutes.find((x) => x.ids.includes(id))
    let refus = null
    if (!d) throw toutes.some((x) => x.figee) ? dire(FIGEE, 'figee') : dire('La clé USB n’est plus branchée.', 'absente')
    for (const un of d.ids) {
      let mots
      try { mots = await this.motsSur(d, un, code) } catch (e) { if (e.code === 'figee') throw e; refus = pire(refus, e); continue }
      yield { mots, id: un, la: d.la, point: d.point }
    }
    if (refus) throw refus
  }
  async motsSur(d, id, code) {
    const cle = lireUsb(await this.appareils.lireSur(d, nomSurUsb(id)).catch((e) => { if (e.code === 'figee') throw e; return '' }))
    if (cle?.id !== id) throw dire('Le fichier de cette clé USB est abîmé. Ouvrez avec la phrase, puis ajoutez-la de nouveau.', 'abimee')
    try { return verifierMots((await dechiffrerFichier(this.chemin(`usb-${id}.age`), `${cle.secret}-${code.normalize('NFC')}`, { travail: 20 })).clair) } catch (e) {
      throw /no identity matched/.test(e.message) ? dire('Ce n’est pas le bon code.', 'code') : dire(INCONNUE, 'perimee')
    }
  }

  /** Les identifiants des clés de sécurité de ce coffre : [{ id, identite }], `identite` étant null si son fichier est abîmé. */
  async identites() {
    return Promise.all((await this.faites()).filter((c) => c.genre === 'fido').map(async ({ id }) => {
      const identite = IDENTITE.exec((await octetsDe(this.chemin(`fido-${id}.txt`)))?.toString('latin1') ?? '')?.[0]
      try { Cles.identifiantDe(identite); return { id, identite } } catch { return { id, identite: null } }
    }))
  }
  /** Les mots que donne la clé de sécurité, une touche pour chacun. */
  async *motsFido(code, avance) {
    const j = await this.appareils.jeton(), celles = await this.identites()
    let refus = celles.some((c) => !c.identite) ? dire(ABIMEE, 'abimee') : null, connue = false
    for (const { id, identite } of celles.filter((c) => c.identite)) {
      // Avec plusieurs clés, on demande d'abord à celle-ci si elle connaît cet identifiant : sans la toucher.
      if (celles.length > 1 && !await this.connait(j, code, identite)) continue
      avance('Touchez votre clé : son voyant clignote.')
      let mots
      try { mots = await this.dechiffrerFido(id, identite, j, code) } catch (e) {
        if (e.code === 'autre') continue
        if (e.code !== 'abimee') throw await this.essaisRestants(j, e)
        refus = e
        continue
      }
      connue = true
      yield { mots, id, la: j.la }
    }
    if (!connue) throw refus ?? dire('Cette clé de sécurité n’est pas une de celles de ce coffre.', 'autre')
  }
  /** Un code faux compte : on dit combien il en reste. */
  async essaisRestants(j, e) {
    if (e.code !== 'code') return e
    const n = (await this.appareils.interroger(j.noeud).catch(() => null))?.essais
    return Number.isInteger(n) ? dire(n > 1 ? `Ce n’est pas le bon code. Encore ${n} essais, puis la clé se bloque.` : 'Ce n’est pas le bon code. Encore un essai faux, et la clé se bloque : ouvrez plutôt avec la phrase.', 'code') : e
  }
  async dechiffrerFido(id, identite, j, code) {
    const d = new Decrypter()
    let elle = null // ce qui n'allait pas avec la clé elle-même
    d.addIdentity(parCle(webauthn.WebAuthnIdentity, identite, (s) => this.demander(j, code, identite, s).catch((e) => { elle = e; throw e })))
    try { return verifierMots((await dechiffrerFichier(this.chemin(`fido-${id}.age`), d, { entete: /^age-encryption\.org\/v1\n-> age-encryption\.org\/fido2prf [A-Za-z0-9+/]{22}\n/ })).clair) } catch { throw elle ?? dire(ABIMEE, 'abimee') }
  }

  // ---------- ce qu'on demande à la clé de sécurité ----------
  /** Une ligne par valeur, telles que fido2-tools les lit. Rien n'y est secret : le code vient après, quand il le demande. */
  static lignes(...valeurs) { return `${[randomBytes(32).toString('base64'), CHEZ, ...valeurs].join('\n')}\n` }
  static identifiantDe(identite) { return Buffer.from(new webauthn.WebAuthnIdentity({ identity: identite }).credId).toString('base64') }
  /** Ses deux secrets pour ces sels, 64 octets : une fois le code vérifié, et la clé touchée. */
  async demander({ noeud }, code, identite, s) {
    const t = await this.appareils.outil('fido2-assert', ['-G', '-h', '-t', 'pin=true', noeud], { entree: Cles.lignes(Cles.identifiantDe(identite), s.toString('base64')), codes: [code] }), o = Buffer.from(t.trim().split('\n').at(-1) ?? '', 'base64')
    if (o.length !== 64) throw dire('Cette clé de sécurité ne sait pas faire ce qu’il faut.', 'ancienne')
    return o
  }
  /** Est-ce elle qui a fait cet identifiant ? Il lui faut le code, mais pas qu'on la touche. */
  async connait({ noeud }, code, identite) {
    try { await this.appareils.outil('fido2-assert', ['-G', '-t', 'up=false', '-t', 'pin=true', noeud], { entree: Cles.lignes(Cles.identifiantDe(identite)), codes: [code], patience: 20000 }); return true } catch (e) { if (e.code === 'autre') return false; throw e.code === 'code' ? await this.essaisRestants({ noeud }, e) : e }
  }
  /** Lui fait un identifiant neuf, qui ne répond qu'avec le code (« credProtect » 3) et sait calculer un secret (« hmac-secret »). */
  async identifier({ noeud }, code) {
    const t = (await this.appareils.outil('fido2-cred', ['-M', '-h', '-c', '3', noeud], { entree: Cles.lignes('Coffre Etabli', randomBytes(16).toString('base64')), codes: [code] })).split('\n').map((x) => Buffer.from(x, 'base64'))
    const [, , , dit, identifiant] = t
    if (!identifiant?.length || !dit.includes(Buffer.from('\x6bcredProtect\x03', 'latin1')) || !dit.includes(Buffer.from('\x6bhmac-secret\xf5', 'latin1'))) throw dire('Cette clé de sécurité ne sait pas faire ce qu’il faut.', 'ancienne')
    return identifiant
  }

  // ---------- en ajouter une, en retirer ----------
  /** La phrase est redemandée : un coffre laissé ouvert ne donne pas de clé à qui passe par là. */
  async exiger(phrase) { this.coffre.exiger(); return this.coffre.secours(phrase) }
  /**
   * Range ce que la clé ouvre, le relit avec elle, et note son nom. `fichiers` : { nom: contenu } ; `relire` : rend les 24 mots, relus ;
   * `encore` : la veut-on toujours ? Si quoi que ce soit rate, rien n'en reste.
   */
  async garder({ genre, id, nom, mots, encore }, fichiers, relire) {
    const { coffre } = this, propre = String(nom ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60) || (genre === 'usb' ? 'Clé USB' : 'Clé de sécurité')
    try {
      await coffre.chacun(async () => {
        coffre.exiger()
        encore()
        if (coffre.mots !== mots) throw dire('La clé du coffre vient de changer : recommencez.')
        await mkdir(this.chemin(), { recursive: true, mode: 0o700 })
        for (const [f, contenu] of Object.entries(fichiers)) await ecrireFichier(this.chemin(f), contenu)
        await ecrireFichier(coffre.chemin('LISEZ-MOI.txt'), LISEZ_MOI) // celui d'un vieux coffre ne parle pas des clés
      })
      if (await relire() !== mots) throw new Error('Cette clé ne se relit pas : rien n’a été ajouté.')
      await coffre.changer((index) => { encore(); index.cles = [...(index.cles ?? []).filter((c) => c.id !== id), { id, genre, nom: propre, ajoutee: maintenant() }]; coffre.noter(genre === 'usb' ? 'Clé USB ajoutée' : 'Clé de sécurité ajoutée', propre) })
      return { id, nom: propre }
    } catch (e) {
      for (const f of Object.keys(fichiers)) await rm(this.chemin(f), { force: true }).catch(() => {})
      throw PANNES[e.code] ? dire(PANNES[e.code], e.code) : e
    }
  }
  async ajouterUsb({ point, nom, code, phrase }, avance = () => {}) {
    const non = reprocheUsb(code), encore = this.vouloir()
    if (non) throw dire(non, 'faible')
    const d = (await this.appareils.disques()).find((x) => x.point === point)
    if (!d) throw dire('Cette clé USB n’est plus branchée.', 'absente')
    if (await this.appareils.contient(d, this.coffre.racine)) throw dire('Le coffre est lui-même sur cette clé USB : qui la trouverait aurait les deux. Prenez-en une autre.', 'ici')
    // Une clé d'avant, restée sur elle et dans le dossier : la neuve la remplace. Une qui sert n'est pas remplacée sans qu'on l'ait dit.
    const { ids: avant = [], figee } = (await this.toutesUsb(null, true)).find((x) => x.la === d.la) ?? {}
    if (figee) throw dire(FIGEE, 'figee')
    if (avant.some((id) => this.connue(id))) throw dire('Cette clé USB ouvre déjà ce coffre. Pour changer son code, retirez-la d’abord de la liste.', 'deja')
    avance('Vérification de la phrase…')
    const mots = await this.exiger(phrase), id = idNeuf(), secret = randomBytes(32).toString('base64url')
    encore()
    try {
      await this.appareils.ecrireSur(d, nomSurUsb(id), texteUsb(id, secret)).catch((e) => { throw e.code === 'figee' ? e : dire({ ENOSPC: 'Cette clé USB est pleine.', EROFS: 'Cette clé USB est protégée en écriture.' }[e.code] ?? 'Établi ne peut pas écrire sur cette clé USB.', e.code) })
      encore()
      avance('Chiffrement…')
      const contenu = await chiffrer(new TextEncoder().encode(`${mots}\n`), `${secret}-${code.normalize('NFC')}`, this.coffre.travail)
      const r = await this.garder({ genre: 'usb', id, nom: String(nom ?? '').trim() || d.nom, mots, encore }, { [`usb-${id}.age`]: contenu }, () => { avance('Relecture…'); return this.motsSur(d, id, code) })
      for (const x of avant) await this.retirer(x).catch(() => {})
      return r
    } catch (e) { await this.appareils.effacerSur(d, nomSurUsb(id)).catch(() => {}); throw e }
  }
  /** Avant de demander le code d'une clé de sécurité : en a-t-elle un, et sait-elle faire ? */
  async regarderFido() {
    const j = await this.appareils.jeton(), { code, essais, extensions } = await this.appareils.interroger(j.noeud)
    if (!['hmac-secret', 'credProtect'].every((x) => extensions.includes(x))) throw dire('Cette clé de sécurité ne sait pas garder un secret derrière son code. Il en faut une à la norme FIDO2, assez récente : pour une YubiKey, version 5.2 ou plus.', 'ancienne')
    if (code && essais === 0) throw dire('Cette clé s’est bloquée après huit codes faux. Pour resservir, elle doit être remise à zéro, et oublie alors tout ce qu’elle ouvre.', 'bloquee')
    return { nom: j.nom, code }
  }
  /** `neuf` : elle n'avait pas de code, et prend celui-ci. */
  async ajouterFido({ nom, code, neuf = false, phrase }, avance = () => {}) {
    const encore = this.vouloir(), vue = await this.regarderFido()
    if (vue.code === neuf) throw dire(neuf ? 'Cette clé a déjà un code : donnez-le.' : 'Cette clé n’a pas encore de code : choisissez-en un.', 'sans-code')
    const non = neuf && reprocheFido(code)
    if (non) throw dire(non, 'faible')
    avance('Vérification de la phrase…')
    const mots = await this.exiger(phrase), j = await this.appareils.jeton()
    encore()
    if (!neuf) return this.lierFido(j, { nom: String(nom ?? '').trim() || vue.nom, code, mots, encore }, avance)
    await this.appareils.poserCode(j.noeud, code)
    try { return await this.lierFido(j, { nom: String(nom ?? '').trim() || vue.nom, code, mots, encore }, avance) } catch (e) { e.message += ' Elle garde le code que vous venez de lui choisir.'; throw e }
  }
  /** Trois touches : lui faire un identifiant, chiffrer avec elle, puis relire. */
  async lierFido(j, { nom, code, mots, encore }, avance) {
    const avant = [] // de même que pour une clé USB : la neuve remplace celle d'avant, pas une qui sert
    for (const c of (await this.identites()).filter((x) => x.identite)) {
      if (!await this.connait(j, code, c.identite)) continue
      if (this.connue(c.id)) throw dire('Cette clé de sécurité ouvre déjà ce coffre.', 'deja')
      avant.push(c.id)
    }
    encore()
    avance('Touchez votre clé quand elle clignote : une fois sur trois.')
    const identite = identiteFido(await this.identifier(j, code).catch(async (e) => { throw await this.essaisRestants(j, e) })), id = idNeuf(), e = new Encrypter()
    e.addRecipient(parCle(webauthn.WebAuthnRecipient, identite, (s) => { encore(); avance('Encore, pour chiffrer : deux fois sur trois.'); return this.demander(j, code, identite, s) }))
    const contenu = await e.encrypt(new TextEncoder().encode(`${mots}\n`))
    const r = await this.garder({ genre: 'fido', id, nom, mots, encore }, { [`fido-${id}.txt`]: `# La clé de sécurité qui ouvre fido-${id}.age. Rien de secret ici.\n${identite}\n`, [`fido-${id}.age`]: contenu }, () => { avance('Une dernière fois, pour vérifier qu’elle ouvre : trois fois sur trois.'); return this.dechiffrerFido(id, identite, j, code) })
    for (const x of avant) await this.retirer(x).catch(() => {})
    return r
  }
  /**
   * La phrase est oubliée, mais une clé ouvre encore : son code en tient lieu pour en mettre une neuve. Qui a la clé et son code a déjà
   * les 24 mots ; sans cela, celui qui n'ouvre plus qu'avec elle perdrait tout le jour où elle se casse. `cle` : { genre, id }, celle dont
   * c'est le code.
   */
  async changerPhrase(cle, code, neuve, avance = () => {}) {
    this.coffre.exiger()
    const encore = this.vouloir(), { etat: mots } = await this.essayer(cle, code, avance, encore, (m) => { if (m !== this.coffre.mots) throw dire(INCONNUE, 'mots'); return m })
    await this.coffre.remplacerPhrase(neuve, () => { encore(); return mots }, 'Phrase changée, avec une clé')
  }

  /**
   * Elle n'ouvre plus rien. Le fichier de la clé USB part aussi, si elle est branchée : `reste` est le nom de celle où il n'a pas pu être
   * effacé, `muette` celui d'une clé USB qui n'a pas répondu, et le porte peut-être.
   */
  async retirer(id) {
    const c = (await this.lister()).find((x) => x.id === id)
    if (!c) return { reste: '', muette: '' }
    const toutes = c.genre === 'usb' ? await this.toutesUsb(null, true) : [], sur = toutes.filter((d) => d.ids.includes(id)), muette = sur.length ? '' : toutes.find((d) => d.figee)?.nom ?? ''
    let reste = ''
    await rm(this.chemin(`${c.genre}-${id}.age`), { force: true })
    if (c.genre === 'fido') await rm(this.chemin(`fido-${id}.txt`), { force: true })
    for (const d of sur) await this.appareils.effacerSur(d, nomSurUsb(id)).catch(() => { reste = d.nom })
    if (this.tenue?.id === id) this.tenue = null
    // Elle est retirée, et c'est cela qu'il faut dire, même si la liste n'a pas pu l'écrire.
    await this.coffre.changer((index) => { index.cles = (index.cles ?? []).filter((x) => x.id !== id); this.coffre.noter('Clé retirée', c.nom) }).catch(sansPlace)
    return { reste, muette }
  }

  // ---------- la garder à l'œil ----------
  /** Le coffre a-t-il été ouvert avec une clé qui n'est plus là ? Retirée, ou seulement éjectée. */
  async perdue() { const t = this.tenue; return !!t && !(await this.appareils.tient(t.la) && (!t.point || (await this.appareils.disques()).some((d) => d.point === t.point && d.la === t.la))) }
}
