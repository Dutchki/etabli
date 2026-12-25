// Une preuve de date, au format OpenTimestamps (https://opentimestamps.org) : un arbre d'opérations qui mène de l'empreinte
// d'un fichier à la racine d'un bloc de Bitcoin. Ici : la lire, l'écrire, la compléter. Rien ne va sur le réseau (horodatage.js).
//
//   { message, attestations: [{ sorte: 'attente', adresse } | { sorte: 'bloc', hauteur } | { sorte: 'autre', marque, contenu }],
//     suites: [{ code, plus, noeud }] }
//
// Une réponse vient d'un serveur : rien n'y est cru, tout y est borné. Ce qui prouve, c'est le calcul.

import { createHash, randomBytes } from 'node:crypto'

const ENTETE = Buffer.from('004f70656e54696d657374616d7073000050726f6f6600bf89e2e884e89294', 'hex')
const SHA256 = 0x08, AJOUTER = 0xf0, PRECEDER = 0xf1, RETOURNER = 0xf2, EN_HEXA = 0xf3
const MARQUES = { '83dfe30d2ef90c8e': 'attente', '0588960d73d71901': 'bloc' }
const PROFONDEUR = 256, MESSAGE = 4096
const abimee = (quoi) => Object.assign(new Error(`Cette preuve de date ne se lit pas : ${quoi}.`), { code: 'preuve' })
const sha256 = (b) => createHash('sha256').update(b).digest()

function appliquer(code, plus, m) {
  const r = { [SHA256]: () => sha256(m), 0x02: () => createHash('sha1').update(m).digest(), 0x03: () => createHash('ripemd160').update(m).digest(), [AJOUTER]: () => Buffer.concat([m, plus]), [PRECEDER]: () => Buffer.concat([plus, m]), [RETOURNER]: () => Buffer.from(m).reverse(), [EN_HEXA]: () => Buffer.from(m.toString('hex')) }[code]?.()
  if (!r || !m.length || r.length > MESSAGE) throw abimee('une opération inconnue')
  return r
}

// ---------- lire ----------
class Lecteur {
  constructor(octets) { this.o = Buffer.from(octets); this.i = 0 }
  prendre(n) { if (!(n >= 0) || this.i + n > this.o.length) throw abimee('elle est coupée'); this.i += n; return this.o.subarray(this.i - n, this.i) }
  octet() { return this.prendre(1)[0] }
  nombre() { let v = 0, p = 1; for (let k = 0; k < 7; k++) { const b = this.octet(); v += (b & 127) * p; if (b < 128) return v; p *= 128 } throw abimee('un nombre démesuré') }
  morceau(max, min = 0) { const n = this.nombre(); if (n > max || n < min) throw abimee('un morceau démesuré'); return Buffer.from(this.prendre(n)) }
}
function lireNoeud(l, message, reste = PROFONDEUR) {
  if (!reste) throw abimee('elle est trop profonde')
  const noeud = { message, attestations: [], suites: [] }
  const un = (code) => {
    if (code === 0) {
      const marque = l.prendre(8).toString('hex'), contenu = l.morceau(8192), sorte = MARQUES[marque] ?? 'autre', c = new Lecteur(contenu)
      noeud.attestations.push(sorte === 'attente' ? { sorte, adresse: c.morceau(1000).toString('latin1') } : sorte === 'bloc' ? { sorte, hauteur: c.nombre() } : { sorte, marque, contenu })
      return
    }
    const plus = code === AJOUTER || code === PRECEDER ? l.morceau(MESSAGE, 1) : null
    noeud.suites.push({ code, plus, noeud: lireNoeud(l, appliquer(code, plus, message), reste - 1) })
  }
  for (;;) { const code = l.octet(); if (code !== 0xff) { un(code); return noeud } un(l.octet()) }
}
/** @param {Uint8Array} octets  un fichier .ots  @param {string} [empreinte]  SHA-256 attendu, en hexadécimal */
export function lire(octets, empreinte = null) {
  const l = new Lecteur(octets)
  if (!l.prendre(ENTETE.length).equals(ENTETE) || l.nombre() !== 1 || l.octet() !== SHA256) throw abimee('ce n’est pas une preuve d’OpenTimestamps')
  const noeud = lireNoeud(l, Buffer.from(l.prendre(32)))
  if (l.i !== l.o.length) throw abimee('il y a autre chose à la suite')
  if (empreinte && noeud.message.toString('hex') !== empreinte) throw abimee('elle est celle d’un autre fichier')
  return noeud
}

// ---------- écrire ----------
const nombre = (v) => { const r = []; do { r.push((v % 128) | (v >= 128 ? 128 : 0)); v = Math.floor(v / 128) } while (v); return Buffer.from(r) }
const morceau = (b) => Buffer.concat([nombre(b.length), b])
const marqueDe = (a) => (a.sorte === 'autre' ? a.marque : Object.keys(MARQUES).find((m) => MARQUES[m] === a.sorte))
const ecrireAttestation = (a) => Buffer.concat([Buffer.from([0]), Buffer.from(marqueDe(a), 'hex'), morceau(a.sorte === 'attente' ? morceau(Buffer.from(a.adresse, 'latin1')) : a.sorte === 'bloc' ? nombre(a.hauteur) : a.contenu)])
const ordreAttestations = (a, b) => Buffer.compare(Buffer.from(marqueDe(a), 'hex'), Buffer.from(marqueDe(b), 'hex')) || (a.sorte === 'bloc' ? a.hauteur - b.hauteur : Buffer.compare(ecrireAttestation(a), ecrireAttestation(b)))
const ordreSuites = (a, b) => a.code - b.code || Buffer.compare(a.plus ?? Buffer.alloc(0), b.plus ?? Buffer.alloc(0))
/** Les branches dans un ordre à nous : l'outil officiel les lit toutes, quel qu'il soit. Une branche sans rien au bout n'est pas écrite. */
function ecrireNoeud(noeud) {
  const l = [...[...noeud.attestations].sort(ordreAttestations).map(ecrireAttestation),
    ...[...noeud.suites].sort(ordreSuites).map((s) => [s, ecrireNoeud(s.noeud)]).filter(([, b]) => b.length).map(([s, b]) => Buffer.concat([Buffer.from([s.code]), s.plus ? morceau(s.plus) : Buffer.alloc(0), b]))]
  return Buffer.concat(l.map((b, i) => (i < l.length - 1 ? Buffer.concat([Buffer.from([0xff]), b]) : b)))
}
export const ecrire = (preuve) => Buffer.concat([ENTETE, Buffer.from([1, SHA256]), preuve.message, ecrireNoeud(preuve)])

// ---------- commencer, compléter ----------
/** Une preuve neuve. Ce qu'on enverra n'est pas l'empreinte du fichier, mais celle de l'empreinte mêlée à un nombre au hasard : elle ne dit rien de lui. */
export function nouvelle(empreinte, hasard = randomBytes(16)) {
  const message = Buffer.from(empreinte, 'hex'), mele = Buffer.concat([message, hasard]), noeud = { message: sha256(mele), attestations: [], suites: [] }
  if (message.length !== 32) throw abimee('ce n’est pas une empreinte SHA-256')
  return { preuve: { message, attestations: [], suites: [{ code: AJOUTER, plus: hasard, noeud: { message: mele, attestations: [], suites: [{ code: SHA256, plus: null, noeud }] } }] }, engagement: noeud.message.toString('hex') }
}
function* noeuds(n) { yield n; for (const s of n.suites) yield* noeuds(s.noeud) }
function reunir(la, neuf) {
  for (const a of neuf.attestations) if (!la.attestations.some((b) => ecrireAttestation(a).equals(ecrireAttestation(b)))) la.attestations.push(a)
  for (const s of neuf.suites) {
    const meme = la.suites.find((x) => !ordreSuites(x, s))
    if (meme) reunir(meme.noeud, s.noeud)
    else la.suites.push(s)
  }
}
/** Ajoute la réponse d'un serveur, là où la preuve l'attendait. Rend vrai si elle a apporté quelque chose. */
export function completer(preuve, engagement, octets) {
  const la = [...noeuds(preuve)].filter((n) => n.message.toString('hex') === engagement), avant = ecrire(preuve), l = new Lecteur(octets)
  if (!la.length) throw abimee('cette réponse n’est pas pour elle')
  const neuf = lireNoeud(l, la[0].message)
  if (l.i !== l.o.length) throw abimee('il y a autre chose à la suite')
  reunir(la[0], neuf)
  return !ecrire(preuve).equals(avant)
}
/** Ce qui attend encore un bloc : à qui le demander, et avec quoi. */
export const attentes = (preuve) => [...noeuds(preuve)].flatMap((n) => n.attestations.filter((a) => a.sorte === 'attente').map((a) => ({ adresse: a.adresse, engagement: n.message.toString('hex') })))
/** Les blocs de Bitcoin où elle mène, le plus ancien d'abord. `racine` : celle que chacun doit avoir, écrite comme les explorateurs l'écrivent. */
export const blocs = (preuve) => [...noeuds(preuve)].flatMap((n) => n.attestations.filter((a) => a.sorte === 'bloc').map((a) => ({ hauteur: a.hauteur, racine: Buffer.from(n.message).reverse().toString('hex') }))).sort((a, b) => a.hauteur - b.hauteur)
