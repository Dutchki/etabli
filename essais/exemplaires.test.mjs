import assert from 'node:assert/strict'
import { X509Certificate, createHash, randomBytes } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { trouver } from '../interface/coffre/lecteur.js'
import { BLANC, HAUTEUR, LARGEUR, decorriger, enClair, lire as lireMarques, matrice, motif, placer, placesLibres, ressembler } from '../interface/coffre/marque.js'
import { cacher, enregistrerPourSigner, lireCaches, placerSignature, poserMarques } from '../interface/outils/pdf/marquer.js'
import { PDFDocument, enregistrerPdf, ouvrirPdf } from '../interface/outils/pdf/objets.js'
import { decodePDFRawStream } from '../interface/moteur-pdf/pdf-lib.min.mjs'
import { Coffre } from '../principal/coffre/coffre.js'
import { Exemplaires, SUR } from '../principal/coffre/exemplaires.js'
import { Horodatage, lireEntete } from '../principal/coffre/horodatage.js'
import * as ots from '../principal/coffre/ots.js'
import { PLACE, cms, empreinteCertificat, nouvelleSignature, signerPdf } from '../principal/coffre/signature.js'
import { dossierJetable, formulaire, pages } from './exemples.mjs'

// Les exemplaires : la petite marque, ce qui est caché dans le fichier, la signature, la date, et le registre du coffre.
// Tout ce qui est écrit ici est relu par quelqu'un d'autre quand il y a quelqu'un d'autre : un autre générateur, OpenSSL, qpdf.

const PHRASE = 'homard-festival-nuisible-frontal-calomnie-ruser-recolter-barque'
const REF = '4821773509', NUMERO = '0f9d3c1a-5b7e-4c2d-9a10-6e5f4d3c2b1a'
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
/** Du hasard, toujours le même. */
const hasard = (graine) => () => { graine = (graine * 1664525 + 1013904223) % 4294967296; return graine / 4294967296 }
const manque = (outil, ...a) => spawnSync(outil, a).error && `${outil} n’est pas installé`

// ---------- la marque ----------
test('la marque est un Data Matrix de la norme : le même que celui d’un autre générateur', () => {
  // libdmtx, « 4821773509 » en 12 × 12
  assert.equal(matrice(REF).map((l) => l.map(Number).join('')).join(' '), '101010101010 110111100101 101010101110 111100110011 101101110010 100101100011 100011011110 111100011101 101001000000 111100111101 100110110010 111111111111')
  assert.throws(() => matrice('48217'), /dix chiffres/)
  assert.equal(enClair(REF), '48217 73509')
})

test('trois octets faux sur douze se corrigent ; davantage ne donne jamais une autre référence', () => {
  const r = hasard(7), alea = (n) => Math.floor(r() * n)
  // Les douze octets d'une marque, relus de son dessin par le lecteur lui-même.
  const cases = motif(REF), abimer = (n) => { const c = Float32Array.from(cases); for (const i of [...Array(100).keys()].sort(() => r() - 0.5).slice(0, n)) c[i] = -c[i]; return c }
  assert.deepEqual(lireMarques([cases]), [REF])
  for (let i = 0; i < 200; i++) assert.deepEqual(lireMarques([abimer(3)]), [REF], 'trois cases fausses : trois octets au plus')
  let autres = 0
  for (let i = 0; i < 2000; i++) autres += lireMarques([abimer(12 + alea(30))]).some((x) => x !== REF)
  assert.equal(autres, 0)
  assert.equal(decorriger([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), null)
})

/** Une page A4 telle qu'un scanner la rend, ou seulement le bas, depuis `haut` : la marque en bas à gauche, du texte, de travers, floue, grise, piquée. */
function numeriser(ref, { ppp = 200, angle = 0, flou = 1, noir = 60, blanc = 225, bruit = 14, haut = 0 } = {}) {
  const r = hasard(3), k = ppp / 72, l = Math.round(595.28 * k), h = Math.round((841.89 - haut) * k), g = new Float32Array(l * h).fill(blanc), a = (angle * Math.PI) / 180, [c, s] = [Math.cos(a), Math.sin(a)], [x0, y0] = [25.5, 841.89 - 25.5 - HAUTEUR]
  const m = ref && matrice(ref), une = HAUTEUR / 12, encre = (x, y) => (m && x >= x0 && y >= y0 && m[Math.floor((y - y0) / une)]?.[Math.floor((x - x0) / une)]) || (y > 90 && y < 700 && y % 14 < 6 && x > 70 && x < 520 && Math.sin(x * 1.9 + Math.floor(y / 14)) > 0.1)
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
    let n = 0
    for (const i of [0.17, 0.5, 0.83]) for (const j of [0.17, 0.5, 0.83]) { const u = (x + i) / k - 297.6, v = (y + j) / k + haut - 420.9; if (encre(u * c + v * s + 297.6, v * c - u * s + 420.9)) n++ }
    if (n) g[y * l + x] = blanc + ((noir - blanc) * n) / 9
  }
  for (let t = 0; t < flou; t++) for (const [pas, saut, m, n] of [[1, l, l, h], [l, 1, h, l]]) for (let i = 0; i < n; i++) { let avant = g[i * saut]; for (let j = 1; j < m - 1; j++) { const p = i * saut + j * pas, v = g[p]; g[p] = (avant + 2 * v + g[p + pas]) / 4; avant = v } }
  return { l, h, g: Uint8Array.from(g, (v) => Math.max(0, Math.min(255, v + (r() - 0.5) * 2 * bruit))) }
}
test('elle se retrouve dans une page numérisée, de travers, floue et grise ; une page sans elle ne désigne personne', () => {
  const r = hasard(11), motifs = new Map([[REF, motif(REF)]])
  while (motifs.size < 3000) { const x = String(Math.floor(r() * 1e10)).padStart(10, '0'); motifs.set(x, motif(x)) }
  const qui = (image) => ressembler(trouver(image).slice(0, 24).map((x) => x.cases), motifs)
  const bas = { haut: 560 }
  for (const [quoi, options] of [['une page entière, de travers', { angle: 2.4, flou: 2 }], ['droite, propre', bas], ['pâle, floue', { ...bas, angle: -1.2, flou: 5, noir: 130, bruit: 20 }], ['une photo de messagerie', { ppp: 137, angle: 4, flou: 2, bruit: 18 }]]) {
    const m = qui(numeriser(REF, options))
    assert.ok(m?.ref === REF && m.accord > SUR + 0.05 && m.avance > 0.2, `${quoi} : ${JSON.stringify(m)}`)
  }
  // La tête en bas : la marque est en haut à droite, et se lit quand même.
  const droite = numeriser(REF, bas), m = qui({ ...droite, g: droite.g.toReversed() })
  assert.ok(m.ref === REF && m.accord > SUR, JSON.stringify(m))
  const rien = qui(numeriser(null, { ...bas, angle: 1, flou: 2 }))
  assert.ok(!rien || rien.accord < 0.58, JSON.stringify(rien))
})

test('elle va où la page est vide, au même coin partout si elle peut ; sinon elle apporte son papier', () => {
  const page = (taches) => { const g = new Uint8Array(595 * 842).fill(255); for (const [x, y, l, h] of taches) for (let j = y; j < y + h; j++) g.fill(0, j * 595 + x, j * 595 + x + l); return { l: 595, h: 842, libres: placesLibres({ g, l: 595, h: 842 }, 1) } }
  const vide = page([]), pris = page([[20, 780, 200, 40]]), plein = page([[0, 0, 595, 842]]), bords = page([[0, 0, 595, 60], [0, 780, 595, 62]])
  assert.ok(vide.libres[0].coin.startsWith('bg'))
  assert.ok(vide.libres.every((p) => p.x >= BLANC && p.y >= BLANC && p.x + LARGEUR + BLANC <= 595 && p.y + HAUTEUR + BLANC <= 842))
  const [a, b] = placer([vide, pris])
  assert.deepEqual([a.x, a.y, a.fond, b.fond], [b.x, b.y, false, false])
  assert.ok(a.x > 400, 'en bas à droite sur les deux : à gauche, la deuxième est écrite')
  const [c] = placer([plein]), [d] = placer([bords])
  assert.equal(c.fond, true)
  assert.ok(!d.fond && d.y > 60 && d.y + HAUTEUR < 780, 'le long d’un bord, entre les deux bandes')
})

// ---------- dans le fichier ----------
const marquer = async (octets, ref, numero, plus = {}) => {
  const doc = await ouvrirPdf(octets)
  poserMarques(doc, ref, doc.getPages().map((_, page) => ({ page, x: 25, y: 800, vue: [1, 0, 0, -1, 0, 841.89], fond: false })))
  cacher(doc, { ref, numero })
  if (!plus.nom) return Buffer.from(await enregistrerPdf(doc))
  placerSignature(doc, { nom: plus.nom, octets: PLACE.octets })
  return Buffer.from(await enregistrerPourSigner(doc))
}
const caches = async (octets) => lireCaches(await ouvrirPdf(octets))

test('la marque tombe où on l’a dite, même sur une page tournée ; elle n’ajoute ni texte, ni police', async () => {
  const doc = await PDFDocument.create()
  doc.addPage([300, 200])
  // La page se voit tournée d'un quart de tour : sa vue mène de ses points à ceux de l'écran.
  poserMarques(doc, REF, [{ page: 0, x: 30, y: 40, vue: [0, 1, 1, 0, 0, 0], fond: true }])
  const relu = await ouvrirPdf(await doc.save()), contenu = relu.getPage(0).node.Contents(), t = Array.from({ length: contenu.size() }, (_, i) => Buffer.from(decodePDFRawStream(contenu.lookup(i)).decode()).toString('latin1')).join('\n')
  const [[a, b, c, d, e, f], [, , , , x, y]] = [...t.matchAll(/^((?:-?[\d.]+ ){6})cm$/gm)].map(([, n]) => n.trim().split(' ').map(Number)), coin = [a * x + c * y + e, b * x + d * y + f]
  assert.deepEqual(coin.map(Math.round), [40, 30], 'à 30 du bord gauche et 40 du haut, vu tourné')
  assert.ok(/ re$/m.test(t) && !/T[jJf]$| Do$/m.test(t))
})

test('la référence cachée est à trois endroits, et chaque outil en laisse au moins un', { skip: manque('qpdf', '--version') }, async () => {
  const o = await marquer(await pages(['Un', 'Deux']), REF, NUMERO), d = dossierJetable('caches'), f = join(d, 'a.pdf')
  assert.deepEqual(await caches(o), { numeros: [NUMERO], refs: [REF] })
  assert.ok(!o.includes(REF) && !o.includes('48217 73509'), 'elle ne se lit pas en ouvrant le fichier dans un éditeur de texte')
  writeFileSync(f, o)
  const refaire = async (...a) => { execFileSync('qpdf', [...a.map((x) => (x === '@' ? f : x)), join(d, 'b.pdf')]); return caches(readFileSync(join(d, 'b.pdf'))) }
  assert.deepEqual((await refaire('@', '--object-streams=generate', '--recompress-flate')).refs, [REF])
  assert.deepEqual((await refaire('--empty', '--pages', '@', '2', '--')).refs, [REF], 'une seule page, mise dans un autre fichier')
  const autre = await ouvrirPdf(await pages(['Autre']))
  for (const p of await autre.copyPages(await ouvrirPdf(o), [1])) autre.addPage(p)
  assert.deepEqual((await caches(Buffer.from(await enregistrerPdf(autre)))).refs, [REF], 'la même chose, faite par une autre bibliothèque')
  assert.deepEqual(await caches(await pages(['Un'])), { numeros: [], refs: [] })
  // Des chiffres qui commencent par des zéros se relisent aussi.
  assert.deepEqual((await caches(await marquer(await pages(['Un']), '0000100020', NUMERO))).refs, ['0000100020'])
})

// ---------- la signature ----------
test('une signature se vérifie ailleurs ; un octet changé, et elle tombe', { skip: manque('openssl', 'version') }, async () => {
  const s = await nouvelleSignature({ nom: ' Camille MARTIN\n', mail: 'camille@exemple.fr' }, { bits: 2048 }), c = new X509Certificate(Buffer.from(s.certificat, 'base64')), d = dossierJetable('signature')
  assert.deepEqual([s.nom, c.subject, c.issuer, c.ca, c.subjectAltName], ['Camille MARTIN', 'CN=Camille MARTIN', 'CN=Camille MARTIN', false, 'email:camille@exemple.fr'])
  assert.ok(c.verify(c.publicKey) && Date.parse(c.validTo) > Date.now() + 19 * 365 * 864e5)
  assert.equal(empreinteCertificat(s).replaceAll(' ', ''), c.fingerprint256.replaceAll(':', ''))
  const o = signerPdf(await marquer(await formulaire(), REF, NUMERO, { nom: s.nom }), s), [, debut, fin, reste] = /\/ByteRange \[ 0 (\d+) (\d+) (\d+)/.exec(o.toString('latin1')).map(Number)
  assert.equal(fin + reste, o.length, 'elle couvre le fichier jusqu’au dernier octet')
  assert.equal(o[debut], 0x3c)
  const verifier = (pdf) => {
    writeFileSync(join(d, 'cms.der'), Buffer.from(o.subarray(debut + 1, fin - 1).toString('latin1').replace(/0+$/, (z) => (z.length % 2 ? '0' : '')), 'hex'))
    writeFileSync(join(d, 'corps'), Buffer.concat([pdf.subarray(0, debut), pdf.subarray(fin)]))
    writeFileSync(join(d, 'c.pem'), c.toString())
    return spawnSync('openssl', ['cms', '-verify', '-binary', '-inform', 'DER', '-in', join(d, 'cms.der'), '-content', join(d, 'corps'), '-CAfile', join(d, 'c.pem'), '-purpose', 'any', '-out', '/dev/null']).status
  }
  assert.equal(verifier(o), 0)
  const faux = Buffer.from(o)
  faux[1000] ^= 1
  assert.notEqual(verifier(faux), 0)
  // Le PDF signé s'ouvre, et garde ce qui y était caché.
  assert.deepEqual(await caches(o), { numeros: [NUMERO], refs: [REF] })
  assert.throws(() => signerPdf(Buffer.from('%PDF-1.4 rien'), s), /pas de place/)
  await assert.rejects(nouvelleSignature({ nom: '  ' }), /Il faut un nom/)
  assert.ok(cms([Buffer.from('a')], s).length < PLACE.octets)
})

// ---------- la date ----------
// L'exemple de la documentation d'OpenTimestamps : « Hello World! », inscrit dans le bloc 358391 de Bitcoin, et l'en-tête de ce bloc.
const EXEMPLE = Buffer.from('AE9wZW5UaW1lc3RhbXBzAABQcm9vZgC/ieLohOiSlAEIA7ogTlDRJuRnTABeBNguhMITZngK8fQ71Uo3gWtqs0AD8cgBAQAAAAHkgvnTLsw7ple2nYmAEIV7VEV6kEl5gv9W+XxOxY5vmAEAAABrSDBFAiEAslOt0dHPkIRDOKR1oE/xP8nnvSQrB3Yt6gf1YIst42cCIACyaMqcM0KzdpzdBiiRMXzc74eqwxC2hV6dk4mOu+jsASECDY5NEH0rM5sAUO/dS0oJJFqgVgSPElOWN06moqsHCcb/////AmUz5gUAAAAAGXapFAvwV9QPu6Z0SGJRX1tVojEN5XcviKyghgEAAAAAABl2qRTwBoisAAAAAAgI8SCph/cWxTORPDFMeONdNYhMrJQ/pCysSdKyxp9AA/hfiAgI8SDexVs0h+Hj9yKkm1WneDIVhieF9KOss5KEYBn3HcZKnQgI8SCyyhj0heCAR44CXas9RktBbA4ey2Ypya786MghTQQkMggI8CARsOkGYRlv9LCBPD7aFBurXpFgSDe996DJ3zfbDjoRmAgI8CDDS8GkoQk//RSMAWseZkdCkU6Tnvq+TT01ZRWRSybZ4ggI8CDD5ufDjGn2ryTCvjTrrEglft5h7AohuVNeREMne+MGRggI8SAHmL+GBuAAJOXV1UvwyWD2Kd+52taRV0VbbyZSwOjegQgI8CA/mtptYLqiRABrsKrVFEitL6+51LZIegmZz/JrkfD1NggI8SDHAwGelZqN0/rvdIm7MoukhVdHWOcJHwFGTrZYcsl1yAgI8CDL/v/1E/+EuRXj/tb515lnZjD4Nk6ipsdVf62UpbXXiAgI8SAL4jcJhZkTur1EYLvd+O0hPnyHc6Sx+s4w+Kz98JO3BQgIAAWIlg1z1xkBA/fvFQ==', 'base64')
const BLOC = '000000000000000003e892881a8cdcdc117c06d444057c98b6f04a9ee75a2319', EN_TETE = '02000000b96394585a281b7e5f438fd1c9ed492645a1fd61cb3802040000000000000000007ee445d23ad061af4a36b809501fab1ac4f2d7e7a739817dd0cbb7ec661b8a1e376755f58616186272def6'
/** Ce que répond un calendrier : des opérations, puis « j'attends », ou le bloc. */
const pousser = (b) => Buffer.concat([Buffer.from([b.length]), b])
const attente = (adresse, sel) => Buffer.concat([Buffer.from([0xf0]), pousser(Buffer.from(sel)), Buffer.from([0x08, 0x00]), Buffer.from('83dfe30d2ef90c8e', 'hex'), pousser(pousser(Buffer.from(adresse)))])
const nombre = (v) => { const r = []; do { r.push((v % 128) | (v > 127 ? 128 : 0)); v = Math.floor(v / 128) } while (v); return Buffer.from(r) }
const enBloc = (hauteur, sel) => Buffer.concat([Buffer.from([0xf1]), pousser(Buffer.from(sel)), Buffer.from([0x08, 0x08, 0x00]), Buffer.from('0588960d73d71901', 'hex'), pousser(nombre(hauteur))])
const ALICE = 'https://alice.btc.calendar.opentimestamps.org', FINNEY = 'https://finney.calendar.eternitywall.com'

test('une preuve de l’outil officiel se lit, se réécrit à l’octet près, et mène à son bloc', () => {
  const p = ots.lire(EXEMPLE, sha256('Hello World!\n')), [b] = ots.blocs(p)
  assert.ok(ots.ecrire(p).equals(EXEMPLE))
  assert.deepEqual([b.hauteur, b.racine], [358391, lireEntete(Buffer.from(EN_TETE, 'hex'), BLOC).racine])
  assert.throws(() => ots.lire(EXEMPLE, sha256('autre chose')), /celle d’un autre fichier/)
  // Coupée, changée, suivie d'autre chose : jamais une preuve de travers.
  for (let i = 0; i < EXEMPLE.length; i += 7) assert.throws(() => ots.lire(EXEMPLE.subarray(0, i)))
  assert.throws(() => ots.lire(Buffer.concat([EXEMPLE, Buffer.from('x')])), /autre chose à la suite/)
  let fausses = 0
  for (let i = 70; i < EXEMPLE.length; i += 3) { const x = Buffer.from(EXEMPLE); x[i] ^= 4; try { fausses += ots.blocs(ots.lire(x)).some((y) => y.hauteur === 358391 && y.racine === b.racine) } catch { /* elle ne se lit plus */ } }
  assert.equal(fausses, 0)
})

test('une preuve neuve n’envoie qu’une empreinte mêlée de hasard, puis se complète', () => {
  const e = sha256('un document'), { preuve, engagement } = ots.nouvelle(e)
  assert.notEqual(engagement, e)
  assert.notEqual(ots.nouvelle(e).engagement, engagement, 'deux fois le même document : deux envois sans rapport')
  assert.ok(ots.completer(preuve, engagement, attente(ALICE, 'sel')))
  assert.ok(ots.completer(preuve, engagement, attente(FINNEY, 'poivre')))
  assert.ok(!ots.completer(preuve, engagement, attente(ALICE, 'sel')), 'la même réponse n’apporte rien')
  assert.deepEqual(ots.attentes(preuve).map((x) => x.adresse).sort(), [ALICE, FINNEY])
  assert.throws(() => ots.completer(preuve, '00'.repeat(32), attente(ALICE, 'sel')), /pas pour elle/)
  const [a] = ots.attentes(preuve)
  assert.ok(ots.completer(preuve, a.engagement, enBloc(900001, 'racine')))
  const relue = ots.lire(ots.ecrire(preuve), e)
  assert.deepEqual(ots.blocs(relue).map((x) => x.hauteur), [900001])
  assert.equal(ots.attentes(relue).length, 2, 'ce qui attendait encore reste noté')
})

test('le réseau des dates : deux réponses au moins, personne d’inconnu, et un bloc qui porte son travail', async () => {
  const vues = [], monde = (repondre) => new Horodatage(async (u, o = {}) => { vues.push([o.method ?? 'GET', u, o.body?.length ?? 0, o.credentials, o.redirect]); const r = repondre(u, o); if (r === null) throw new TypeError('réseau'); return new Response(r === undefined ? 'Not found' : r, { status: r === undefined ? 404 : 200 }) })
  const engagement = sha256('x')
  assert.equal((await monde((u) => (/a\.pool\.opentimestamps|catallaxy/.test(u) ? null : 'ok')).envoyer(engagement)).length, 2)
  assert.ok(vues.every(([m, u, n, c, r]) => m === 'POST' && u.startsWith('https://') && n === 32 && c === 'omit' && r === 'error'), 'trente-deux octets, et rien d’autre')
  await assert.rejects(monde((u) => (/a\.pool\.opentimestamps/.test(u) ? 'ok' : null)).envoyer(engagement), (e) => e.code === 'reseau')
  await assert.rejects(monde(() => 'ok').envoyer('un document en clair'), /empreinte/)
  await assert.rejects(monde(() => Buffer.alloc(20000)).envoyer(engagement), { code: 'reseau' }, 'une réponse démesurée ne compte pas')
  // La suite ne se demande qu'aux calendriers connus : une preuve ne choisit pas à qui Établi parle.
  vues.length = 0
  for (const x of ['http://alice.btc.calendar.opentimestamps.org', 'https://exemple.fr', 'https://calendar.opentimestamps.org.exemple.fr', 'https://alice.btc.calendar.opentimestamps.org/../x', 'https://192.0.2.1']) assert.equal(await monde(() => 'ok').suite(x, engagement), null)
  assert.equal(vues.length, 0)
  assert.equal(await monde(() => undefined).suite(ALICE, engagement), null, 'elle attend encore')
  assert.equal(await monde(() => 'suite').suite(ALICE, engagement), Buffer.from('suite').toString('base64'))
  // Un bloc.
  const blocs = (un, deux = un) => (u) => { const [nom, tete] = /blockstream/.test(u) ? un : deux; return /block-height/.test(u) ? nom : tete }, vrai = [BLOC, EN_TETE]
  assert.deepEqual(await monde(blocs(vrai)).bloc(358391), { racine: '8a1b66ecb7cbd07d8139a7e7d7f2c41aab1f5009b8364aaf61d03ad245e47e00', date: '2015-05-28T15:41:18.000Z', temoins: 2 })
  assert.equal((await monde((u) => (/mempool/.test(u) ? null : blocs(vrai)(u))).bloc(358391)).temoins, 1)
  const menteur = Buffer.from(EN_TETE, 'hex')
  menteur[68] ^= 1 // une autre date
  await assert.rejects(monde(blocs([BLOC, menteur.toString('hex')])).bloc(358391), { code: 'reseau' })
  const nom = Buffer.from(createHash('sha256').update(createHash('sha256').update(menteur).digest()).digest()).reverse().toString('hex')
  await assert.rejects(monde(blocs([nom, menteur.toString('hex')])).bloc(358391), { code: 'reseau' }, 'un bloc bien nommé, mais fait sans travail')
  assert.equal((await monde(blocs(vrai, ['0'.repeat(64), EN_TETE])).bloc(358391)).temoins, 1, 'celui qui ment ne compte pas')
  await assert.rejects(monde(blocs(vrai)).bloc(950000), { code: 'reseau' }, 'un vieux bloc, facile à refaire, donné pour un bloc d’aujourd’hui')
})

// ---------- le registre ----------
async function neuf(demander) {
  const d = dossierJetable('exemplaires'), racine = join(d, 'Coffre'), options = { travail: 10, memoire: join(d, 'vu.json') }, c = new Coffre(racine, options)
  await c.creer(PHRASE)
  mkdirSync(join(d, 'sortie'))
  const x = new Exemplaires(c, demander)
  /** Comme la fenêtre : la marque et la référence se posent dans la visionneuse, le coffre signe, range et sort. */
  const donner = async (pour, { octets, de = 'bail.pdf', source = '', signer = false, nom = `${pour}.pdf`, marques = { imprimee: true, cachee: true, filigrane: false } } = {}) => {
    const { ref, numero } = x.preparer(), o = await marquer(octets ?? await pages(['Contrat de location', 'Page 2']), ref, numero, signer ? { nom: 'Camille MARTIN' } : {}), chemin = join(d, 'sortie', nom)
    return { ...await x.sortir({ octets: o, nom, chemin, exemplaire: { ref, numero, pour, de, source, marques }, signer }), chemin, numero, sorti: readFileSync(chemin) }
  }
  return { d, racine, c, x, donner, rouvrir: async (phrase = PHRASE) => { const r = new Coffre(racine, options); await r.ouvrir(phrase); return { c: r, x: new Exemplaires(r, demander) } } }
}

test('un exemplaire est au coffre avant d’être dehors ; s’il ne peut pas sortir, il n’y reste pas', async () => {
  const { d, c, x, donner } = await neuf(), { id: source } = await c.ajouter({ nom: 'bail.pdf', octets: await pages(['Contrat de location', 'Page 2']) })
  const a = await donner('Agence Exemple', { source })
  assert.ok((await c.lire(a.id)).octets.equals(a.sorti), 'le fichier exact qui est parti')
  assert.deepEqual(c.lister().map((y) => y.nom), ['bail.pdf'], 'il ne se mêle pas aux documents')
  assert.deepEqual([c.etat().documents, c.etat().exemplaires], [1, 1])
  assert.deepEqual(x.lister().map(({ pour, de, ref, marques, preuve }) => [pour, de, ref, marques, preuve]), [['Agence Exemple', 'bail.pdf', a.ref, { imprimee: true, cachee: true, filigrane: false, signature: false }, null]])
  assert.deepEqual([x.lister({ source }).length, x.lister({ source: 'autre' }).length, x.lister({ demande: 'agence' }).length, x.lister({ demande: enClair(a.ref) }).length, x.lister({ demande: 'mairie' }).length], [1, 0, 1, 1, 0])
  assert.match(c.journal()[0].quoi, new RegExp(`Exemplaire sorti pour Agence Exemple \\(${enClair(a.ref)}\\)`))
  // Un dossier qui n'existe pas : rien ne sort, et rien n'est dit donné.
  const { ref, numero } = x.preparer(), avant = readdirSync(c.chemin('documents')).length, exemplaire = { ref, numero, pour: 'Personne', de: 'bail.pdf', marques: {} }
  await assert.rejects(x.sortir({ octets: a.sorti, nom: 'x.pdf', chemin: join(d, 'nulle-part', 'x.pdf'), exemplaire }))
  assert.deepEqual([x.lister().length, readdirSync(c.chemin('documents')).length], [1, avant])
  // La même référence deux fois, une référence mal faite, une signature qui n'existe pas : refusé, et rien ne sort.
  for (const [quoi, dit] of [[{ exemplaire: { ...exemplaire, ref: a.ref } }, /déjà celle/], [{ exemplaire: { ...exemplaire, ref: '12' } }, /recommencez/i], [{ exemplaire, signer: true }, /créer votre signature/]]) await assert.rejects(x.sortir({ octets: a.sorti, nom: 'y.pdf', chemin: join(d, 'sortie', 'y.pdf'), ...quoi }), dit)
  assert.ok(!existsSync(join(d, 'sortie', 'y.pdf')))
  // On s'était trompé de nom.
  assert.equal((await x.corriger(a.id, { pour: 'Agence du Parc', note: 'Par e-mail' })).pour, 'Agence du Parc')
  assert.equal(x.un(a.id).note, 'Par e-mail')
  await assert.rejects(x.corriger(source, { pour: 'x' }), /pas un exemplaire/)
  // La fenêtre ne peut pas en inventer un, ni changer sa référence.
  await c.modifier(source, { nom: 'bail 2026.pdf', exemplaire: { ref, numero, pour: 'x' }, preuve: { ots: 'x' } })
  assert.ok(!c.trouver(source).exemplaire && !c.trouver(source).preuve)
})

test('à qui est-il ? le fichier même, ses références cachées, ses cases, ou ses chiffres', async () => {
  const { c, x, donner } = await neuf(), un = await donner('Agence Exemple'), deux = await donner('Monsieur Exemple'), qui = (r) => r.siens.map((s) => [s.pour, ...s.comment])
  assert.deepEqual(qui(x.identifier({ octets: un.sorti })), [['Agence Exemple', 'exact']])
  assert.deepEqual(qui(x.identifier({ octets: Buffer.concat([deux.sorti, Buffer.from('% annoté')]) })), [['Monsieur Exemple', 'suite']])
  assert.deepEqual(qui(x.identifier({ numeros: [deux.numero, '00000000-0000-4000-8000-000000000000'] })), [['Monsieur Exemple', 'cachee']])
  assert.deepEqual(x.identifier({ refs: [un.ref, '1234567890'] }).inconnues, ['1234567890'], 'celle d’un autre coffre se dit, sans nom')
  // Ses cases, lues dans une image : nettes, puis très abîmées, puis n'importe quoi.
  const cases = motif(deux.ref), r = hasard(5), brouiller = (f) => Float32Array.from(cases, (v) => v * 0.7 + (r() - 0.5) * f)
  assert.deepEqual(qui(x.identifier({ lues: [brouiller(0.2)] })), [['Monsieur Exemple', 'imprimee']])
  assert.deepEqual(qui(x.identifier({ lues: [brouiller(1.7)] })), [['Monsieur Exemple', 'imprimee']], 'illisible seule, reconnue parmi les siennes')
  const doute = x.identifier({ lues: [Float32Array.from(cases, (v, i) => (i % 9 < 2 ? -v : v))] })
  assert.ok(!doute.siens.length || doute.siens[0].comment.includes('ressemble'), JSON.stringify(doute))
  assert.deepEqual(x.identifier({ lues: [Float32Array.from(cases, () => r() - 0.5)] }), { siens: [], inconnues: [], original: null })
  // Un fichier piégé fait dire n'importe quoi à la visionneuse : rien n'en passe.
  assert.deepEqual(x.identifier({ numeros: 'x', refs: [{}, '<b>', 12, `${un.ref}1`], lues: [[1, 2], new Float32Array(3), new Float32Array(100).fill(NaN), null] }), { siens: [], inconnues: [], original: null })
  // Deux exemplaires réunis dans un même fichier : les deux se disent.
  assert.deepEqual(qui(x.identifier({ lues: [motif(un.ref), motif(deux.ref)] })).map(([p]) => p).sort(), ['Agence Exemple', 'Monsieur Exemple'])
  // L'original, donné à personne.
  const o = await pages(['Contrat de location', 'Page 2'])
  await c.ajouter({ nom: 'bail.pdf', octets: o })
  assert.deepEqual(x.identifier({ octets: o }), { siens: [], inconnues: [], original: 'bail.pdf' })
  // Les chiffres, entiers, à moitié lus, mal lus.
  const chercher = (t) => { const s = x.chercher(t); return [s.siens.map((y) => y.pour).join(), s.pres] }, avec = (ref, i, v) => `${ref.slice(0, i)}${v}${ref.slice(i + 1)}`
  assert.deepEqual(chercher(enClair(un.ref)), ['Agence Exemple', false])
  assert.deepEqual(chercher(avec(avec(un.ref, 2, '?'), 7, '?')), ['Agence Exemple', false])
  assert.deepEqual(chercher(avec(un.ref, 4, (+un.ref[4] + 1) % 10)), ['Agence Exemple', true], 'un chiffre mal lu')
  assert.deepEqual(chercher('12'), ['', false])
  assert.ok(chercher(un.ref.slice(3, 9))[0].includes('Agence Exemple'), 'un bout')
  // À la corbeille, il se reconnaît encore, et le dit.
  await c.jeter(un.id)
  assert.ok(x.identifier({ octets: un.sorti }).siens[0].supprime)
  assert.equal(x.lister().length, 1)
})

test('le registre ne se perd ni avec la liste, ni avec un changement de clé', async () => {
  const { racine, c, x, donner, rouvrir } = await neuf(), a = await donner('Agence Exemple')
  await x.creerSignature({ nom: 'Camille MARTIN' })
  const { empreinte } = x.signature
  assert.ok(!JSON.stringify([x.signature, x.preparer(), c.etat(), c.lister()]).includes(c.index.signature.cle.slice(0, 40)), 'la clé ne sort jamais du gardien')
  await c.renouveler(PHRASE)
  assert.deepEqual([x.un(a.id).pour, x.signature.empreinte], ['Agence Exemple', empreinte])
  assert.deepEqual((await c.lire(a.id)).octets, a.sorti)
  const mots = c.mots
  c.fermer()
  // La liste et toutes celles d'avant disparaissent : chaque fichier dit encore à qui il est.
  for (const f of [join(racine, 'index.age'), ...(existsSync(join(racine, '.anciens')) ? readdirSync(join(racine, '.anciens')).map((n) => join(racine, '.anciens', n)) : [])]) writeFileSync(f, 'abîmé')
  const r = await rouvrir()
  assert.equal(r.c.mots, mots)
  assert.deepEqual(r.x.identifier({ octets: a.sorti }).siens.map((s) => [s.pour, s.ref]), [['Agence Exemple', a.ref]])
})

test('signé en sortant : le coffre garde le fichier signé, et la suite s’en souvient', { skip: manque('openssl', 'version') }, async () => {
  const { x, donner } = await neuf()
  assert.equal(x.preparer().signature, null)
  await x.creerSignature({ nom: 'Camille MARTIN', mail: '' })
  const a = await donner('Agence Exemple', { signer: true })
  assert.ok(x.un(a.id).marques.signature && !a.sorti.includes('9999999999'))
  assert.deepEqual(x.preparer().marques, { imprimee: true, cachee: true, filigrane: false, signature: true, date: false })
  assert.deepEqual(x.identifier({ octets: a.sorti }).siens.map((s) => s.comment), [['exact']])
  assert.deepEqual((await caches(a.sorti)).refs, [a.ref])
})

test('une date se demande, attend son bloc, puis se prouve ; une autre version du document n’en hérite pas', async () => {
  let blocs = false, racine = null, panne = false
  const vues = [], calendrier = async (quoi, ...d) => {
    vues.push([quoi, ...d])
    if (panne) throw Object.assign(new Error('Les serveurs qui datent les empreintes ne répondent pas.'), { code: 'reseau' })
    if (quoi === 'envoyer') return [attente(ALICE, 'sel'), attente(FINNEY, 'poivre'), Buffer.from('illisible')].map((b) => b.toString('base64'))
    if (quoi === 'suite') return blocs && d[0] === ALICE ? enBloc(900001, 'racine').toString('base64') : null
    if (quoi === 'bloc') return { racine, date: '2026-12-25T14:00:00.000Z', temoins: 2 }
  }
  const { d, c, x } = await neuf(calendrier), octets = Buffer.from('Codes de secours : 1234\n'), { id } = await c.ajouter({ nom: 'codes.txt', octets })
  panne = true
  await assert.rejects(x.prouver(id), { code: 'reseau' })
  assert.ok(!c.trouver(id).preuve)
  panne = false
  assert.equal((await x.prouver(id)).etat, 'attente')
  assert.equal(vues.filter(([q]) => q === 'envoyer').length, 2)
  assert.ok(!JSON.stringify(vues).includes(sha256(octets)), 'l’empreinte du document elle-même ne part pas')
  assert.equal(await x.suivre(), 0, 'le bloc n’est pas encore là')
  // Le bloc arrive, mais les explorateurs lui trouvent une autre racine : rien n'est dit prouvé.
  blocs = true
  racine = '00'.repeat(32)
  assert.equal(await x.suivre(), 0)
  assert.deepEqual([c.lister()[0].preuve.etat, c.etat().enAttente], ['attente', 1])
  racine = ots.blocs(ots.lire(Buffer.from(c.trouver(id).preuve.ots, 'base64'), sha256(octets)))[0].racine
  assert.equal(await x.suivre(), 1)
  assert.deepEqual([c.lister()[0].preuve.etat, c.lister()[0].preuve.hauteur, c.etat().enAttente], ['faite', 900001, 0])
  assert.equal(await x.suivre(), 0, 'il n’y a plus rien à chercher')
  // Le fichier .ots, tel que l'outil officiel le lit.
  await x.preuveDans(id, join(d, 'codes.txt.ots'))
  assert.equal(ots.blocs(ots.lire(readFileSync(join(d, 'codes.txt.ots')), sha256(octets))).length, 1)
  // Le texte change : la preuve reste avec la version qu'elle prouve.
  await c.remplacer(id, Buffer.from('Codes de secours : 5678\n'))
  assert.ok(!c.trouver(id).preuve)
  assert.equal(c.lister({ corbeille: true })[0].preuve.etat, 'faite')
  await assert.rejects(x.preuveDans(id, join(d, 'x.ots')), /pas de preuve/)
  // Un document effacé pendant qu'on cherche sa suite n'arrête rien.
  const autre = await c.ajouter({ nom: 'b.txt', octets: randomBytes(20) })
  await x.prouver(autre.id)
  x.demander = async (...a) => { if (a[0] === 'suite') { await c.jeter(autre.id); await c.effacer(autre.id) } return calendrier(...a) }
  assert.equal(await x.suivre(), 0)
})
