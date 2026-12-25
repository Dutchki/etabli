// Signer un PDF avec un certificat fait ici. Il dit : ce fichier n'a pas changé depuis, et c'est le même signataire que
// l'autre fois. Il ne dit pas qui : personne d'autre ne s'en porte garant, et un lecteur de PDF le signale.
//
// Au format des signatures de PDF (CMS, PAdES de base) : Acrobat, Okular, pdfsig ou OpenSSL la vérifient. L'atelier laisse
// dans le fichier la place de la signature (marquer.js) ; ici, on la remplit. Rien d'autre du PDF n'est lu : il vient de n'importe où.

import { createHash, createPrivateKey, generateKeyPair, randomBytes, sign } from 'node:crypto'
import { promisify } from 'node:util'

const sha256 = (b) => createHash('sha256').update(b).digest()

// ---------- ce qu'il faut de DER ----------
const der = (marque, ...contenu) => {
  const b = Buffer.concat(contenu.flat()), n = b.length
  return Buffer.concat([Buffer.from([marque]), n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x82, n >> 8, n & 255]) : Buffer.from([0x83, n >> 16, (n >> 8) & 255, n & 255]), b])
}
const suite = (...c) => der(0x30, ...c), octets = (b) => der(0x04, b), nul = der(0x05)
/** Un ensemble s'écrit dans l'ordre de ses octets. */
const ensemble = (...c) => der(0x31, ...c.flat().sort(Buffer.compare))
const entier = (b) => { let v = Buffer.isBuffer(b) ? b : Buffer.from([b]); while (v.length > 1 && !v[0] && !(v[1] & 128)) v = v.subarray(1); return der(0x02, v[0] & 128 ? Buffer.concat([Buffer.from([0]), v]) : v) }
const objet = (t) => { const [a, b, ...r] = t.split('.').map(Number); return der(0x06, Buffer.from([a * 40 + b, ...r.flatMap((v) => { const o = [v & 127]; while ((v = Math.floor(v / 128))) o.unshift((v & 127) | 128); return o })])) }
const drapeaux = (v, vides) => der(0x03, Buffer.from([vides, v]))
const moment = (d) => { const t = d.toISOString().replace(/[-:T]/g, '').slice(0, 14); return d.getUTCFullYear() < 2050 ? der(0x17, Buffer.from(`${t.slice(2)}Z`)) : der(0x18, Buffer.from(`${t}Z`)) }
const OID = { rsaSha256: '1.2.840.113549.1.1.11', sha256: '2.16.840.1.101.3.4.2.1', nom: '2.5.4.3', donnees: '1.2.840.113549.1.7.1', signees: '1.2.840.113549.1.7.2', genre: '1.2.840.113549.1.9.3', empreinte: '1.2.840.113549.1.9.4', certificat: '1.2.840.113549.1.9.16.2.47' }
const RSA_SHA256 = suite(objet(OID.rsaSha256), nul), SHA256 = suite(objet(OID.sha256), nul)

// ---------- le certificat ----------
const nomX500 = (nom) => suite(der(0x31, suite(objet(OID.nom), der(0x0c, Buffer.from(nom, 'utf8')))))
const extension = (id, valeur, critique = false) => suite(objet(id), critique ? der(0x01, Buffer.from([255])) : Buffer.alloc(0), octets(valeur))

/** Une clé neuve et son certificat, valable vingt ans. @returns {Promise<{ nom, mail, cle, certificat, numero, cree }>} clé et certificat en base64 */
export async function nouvelleSignature({ nom, mail = '' }, { bits = 3072, quand = new Date() } = {}) {
  const propre = String(nom ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 64), adresse = /^[\x21-\x7e]+@[\x21-\x7e]+$/.test(mail ?? '') ? mail.slice(0, 120) : ''
  if (!propre) throw new Error('Il faut un nom : celui que la signature portera.')
  const { publicKey, privateKey } = await promisify(generateKeyPair)('rsa', { modulusLength: bits, publicExponent: 65537 })
  const publique = publicKey.export({ type: 'spki', format: 'der' }), numero = Buffer.concat([Buffer.from([1 + (randomBytes(1)[0] & 126)]), randomBytes(15)])
  // L'empreinte de la clé : le contenu de sa suite de bits, comme le veut la norme.
  const cleSeule = publicKey.export({ type: 'pkcs1', format: 'der' }), marque = createHash('sha1').update(cleSeule).digest()
  const fin = new Date(quand); fin.setUTCFullYear(fin.getUTCFullYear() + 20)
  const corps = suite(der(0xa0, entier(2)), entier(numero), RSA_SHA256, nomX500(propre), suite(moment(quand), moment(fin)), nomX500(propre), publique, der(0xa3, suite(
    extension('2.5.29.19', suite(), true), // pas une autorité
    extension('2.5.29.15', drapeaux(0xc0, 6), true), // signer, et s'engager
    extension('2.5.29.37', suite(objet('1.3.6.1.5.5.7.3.36'), objet('1.2.840.113583.1.1.5'), objet('1.3.6.1.5.5.7.3.4'))), // des documents
    extension('2.5.29.14', octets(marque)),
    ...(adresse ? [extension('2.5.29.17', suite(der(0x81, Buffer.from(adresse, 'latin1'))))] : []),
  )))
  return { nom: propre, mail: adresse, cle: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), certificat: suite(corps, RSA_SHA256, der(0x03, Buffer.from([0]), sign('sha256', corps, privateKey))).toString('base64'), numero: numero.toString('hex'), cree: quand.toISOString() }
}
/** De quoi reconnaître un certificat, à dicter au téléphone : « 4F2A 90B1 … ». */
export const empreinteCertificat = (s) => sha256(Buffer.from(s.certificat, 'base64')).toString('hex').toUpperCase().match(/.{4}/g).join(' ')

// ---------- signer ----------
/** Une signature à part (CMS) de ces octets, donnés par morceaux. */
export function cms(morceaux, s) {
  const hache = createHash('sha256'), certificat = Buffer.from(s.certificat, 'base64')
  for (const m of morceaux) hache.update(m)
  const attribut = (id, v) => suite(objet(id), der(0x31, v))
  const attributs = [attribut(OID.genre, objet(OID.donnees)), attribut(OID.empreinte, octets(hache.digest())), attribut(OID.certificat, suite(suite(suite(octets(sha256(certificat))))))]
  const signes = ensemble(attributs), signature = sign('sha256', signes, createPrivateKey({ key: Buffer.from(s.cle, 'base64'), format: 'der', type: 'pkcs8' }))
  const signataire = suite(entier(1), suite(nomX500(s.nom), entier(Buffer.from(s.numero, 'hex'))), SHA256, Buffer.concat([Buffer.from([0xa0]), signes.subarray(1)]), RSA_SHA256, octets(signature))
  return suite(objet(OID.signees), der(0xa0, suite(entier(1), der(0x31, SHA256), suite(objet(OID.donnees)), der(0xa0, certificat), der(0x31, signataire))))
}

/** La place que l'atelier laisse : quatre nombres à compléter, et des zéros. Elle est écrite ainsi, et nulle part ailleurs. */
export const PLACE = { nombres: '/ByteRange [ 0 9999999999 9999999999 9999999999 ]', octets: 6000 }
/** Remplit la place de la signature. Rend le PDF signé ; il n'en change pas la longueur. */
export function signerPdf(pdf, s) {
  const o = Buffer.from(pdf), ou = o.indexOf(PLACE.nombres), zeros = `<${'0'.repeat(PLACE.octets * 2)}>`, trou = o.indexOf(zeros)
  if (ou < 0 || trou < 0 || o.indexOf(PLACE.nombres, ou + 1) >= 0 || o.indexOf(zeros, trou + 1) >= 0) throw new Error('Ce PDF n’a pas de place pour une signature.')
  const apres = trou + zeros.length, plage = `/ByteRange [ 0 ${trou} ${apres} ${o.length - apres}`
  o.write(`${plage.padEnd(PLACE.nombres.length - 2)} ]`, ou, 'latin1')
  const c = cms([o.subarray(0, trou), o.subarray(apres)], s).toString('hex')
  if (c.length > PLACE.octets * 2) throw new Error('La signature ne tient pas dans la place prévue.')
  o.write(c, trou + 1, 'latin1')
  return o
}
