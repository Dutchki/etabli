import assert from 'node:assert/strict'
import { X509Certificate, createHash, randomBytes } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { deflateSync } from 'node:zlib'
import { trouver } from '../interface/coffre/lecteur.js'
import { BLANC, HAUTEUR, LARGEUR, decorriger, dessin, enClair, lire as lireMarques, lireDessin, matrice, motif, papier, placeBlanche, placer, placesLibres, points, ressembler } from '../interface/coffre/marque.js'
import { cacher, enregistrerPourSigner, lireCaches, parcourirPages, placerSignature, poserMarques } from '../interface/outils/pdf/marquer.js'
import { PDFDocument, PDFName, contenuPage, enregistrerPdf, multiplier, ordres, ouvrirPdf } from '../interface/outils/pdf/objets.js'
import { PDFRawStream, concatTransformationMatrix, decodePDFRawStream, drawObject } from '../interface/moteur-pdf/pdf-lib.min.mjs'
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
  assert.deepEqual([c.fond, c.couvre], [true, true])
  assert.ok(!d.fond && !d.couvre && d.y > 60 && d.y + HAUTEUR < 780, 'le long d’un bord, entre les deux bandes')
  // Tout est écrit, mais moins ici que là : elle va où elle gêne le moins, et le dit.
  const [e] = placer([page([[0, 0, 595, 700], [0, 700, 540, 142], [540, 700, 55, 90]])])
  assert.ok(e.couvre && e.x > 500 && e.y > 780, JSON.stringify(e))
  // Une page minuscule : elle déborderait, et c'est à qui la pose de le voir.
  assert.ok(placer([{ l: 30, h: 10, libres: placesLibres({ g: new Uint8Array(300).fill(255), l: 30, h: 10 }, 1) }])[0].couvre)
})

test('sur un scan au papier gris et piqué, elle voit encore où il n’y a rien d’écrit', () => {
  const r = hasard(9), scan = (clair, bruit) => { const g = new Uint8Array(595 * 842); for (let i = 0; i < g.length; i++) g[i] = clair + (r() + r() + r() - 1.5) * bruit; return g }
  for (const [clair, bruit] of [[255, 0], [237, 6], [222, 14], [205, 10]]) {
    const g = scan(clair, bruit)
    for (let y = 790; y < 815; y++) for (let x = 20; x < 120; x++) if ((x + y) % 5 < 2) g[y * 595 + x] = 60 // un paraphe, en bas à gauche
    const [p] = placer([{ l: 595, h: 842, libres: placesLibres({ g, l: 595, h: 842 }, 1) }])
    assert.ok(!p.couvre && !p.fond && p.x > 400 && p.y > 780, `papier à ${clair} : ${JSON.stringify(p)}`)
    assert.ok(papier(g).encre < clair && papier(g).encre > 100)
  }
  assert.equal(placer([{ l: 595, h: 842, libres: placesLibres({ g: scan(150, 8), l: 595, h: 842 }, 1) }])[0].fond, true, 'sur une page sombre, elle apporte son papier')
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

test('la marque tombe où on l’a dite, sur une page tournée comme sur une page qui laisse tout de travers ; elle n’ajoute ni texte, ni police', async () => {
  /** Ce que la page dessine, et l'état où se trouve le premier rectangle ajouté après `avant` rectangles. */
  const ouTombe = async (octets, avant = 0) => {
    let m = [1, 0, 0, 1, 0, 0], n = 0, la = null
    const pile = [], vus = new Set()
    for (const [o, d] of ordres(contenuPage((await ouvrirPdf(octets)).getPage(0)))) { vus.add(o); if (o === 'q') pile.push(m); if (o === 'Q') m = pile.pop() ?? m; if (o === 'cm') m = multiplier(d, m); if (o === 're' && n++ === avant) la ??= m }
    return { la: la.map((v) => Math.round(v * 100) / 100), vus, reste: pile.length }
  }
  const doc = await PDFDocument.create()
  doc.addPage([300, 200])
  // La page se voit tournée d'un quart de tour : sa vue mène de ses points à ceux de l'écran.
  poserMarques(doc, REF, [{ page: 0, x: 30, y: 40, vue: [0, 1, 1, 0, 0, 0], fond: true }])
  const tournee = await ouTombe(await doc.save())
  assert.deepEqual(tournee.la, [0, 1, 1, 0, 40, 30], 'à 30 du bord gauche et 40 du haut, vu tourné')
  assert.ok(!['Tj', 'TJ', 'Tf', 'Do'].some((o) => tournee.vus.has(o)))
  // Une page qui se réduit, se tourne, et ne revient jamais à son état de départ.
  const mal = await PDFDocument.create(), page = mal.addPage([300, 200]), t = new TextEncoder().encode('0.5 0 0 0.5 0 0 cm q 0 1 -1 0 60 30 cm q 3 0 0 3 0 0 cm 0 0 60 40 re f')
  page.node.set(PDFName.of('Contents'), mal.context.register(PDFRawStream.of(mal.context.obj({ Length: t.length }), t)))
  const relue = await ouvrirPdf(await mal.save())
  poserMarques(relue, REF, [{ page: 0, x: 30, y: 40, vue: [1, 0, 0, -1, 0, 200], fond: false }])
  cacher(relue, { ref: REF, numero: NUMERO })
  const droite = await ouTombe(await relue.save(), 1)
  assert.deepEqual([droite.la, droite.reste], [[1, 0, 0, -1, 30, 160], 0])
  // De même si elle finit rognée, dans un calque, au milieu d'un texte, ou si elle ferme plus qu'elle n'a ouvert.
  for (const contenu of ['q 0 0 5 5 re W n', '/OC /Cache BDC q', 'BT 1 0 0 1 5 5 Tm', 'Q Q 2 0 0 2 9 9 cm', 'q Q Q 3 0 0 3 0 0 cm q', '/Span BMC BT Q']) {
    const x = await PDFDocument.create(), q = x.addPage([300, 200]), o = new TextEncoder().encode(contenu)
    q.node.set(PDFName.of('Contents'), x.context.register(PDFRawStream.of(x.context.obj({ Length: o.length }), o)))
    const y = await ouvrirPdf(await x.save())
    poserMarques(y, REF, [{ page: 0, x: 30, y: 40, vue: [1, 0, 0, -1, 0, 200], fond: false }])
    const sortie = await y.save(), pile = [], la = [...ordres(contenuPage((await ouvrirPdf(sortie)).getPage(0)))].map(([o]) => o), avant = la.slice(0, la.lastIndexOf('W') > la.indexOf('f') ? la.length : la.indexOf('f'))
    let manques = 0
    for (const o of avant) { if (/^(q|BDC|BMC|BT)$/.test(o)) pile.push(o); if (/^(Q|EMC|ET)$/.test(o)) { const i = pile.findLastIndex((z) => ({ Q: /^q$/, EMC: /^B[DM]C$/, ET: /^BT$/ })[o].test(z)); if (i < 0) manques++; else pile.splice(i, 1) } }
    assert.deepEqual([pile, manques], [['q'], 0], `${contenu} : la marque est seule dans son état`)
    assert.deepEqual((await ouTombe(sortie, (contenu.match(/ re/g) ?? []).length)).la, [1, 0, 0, -1, 30, 160], contenu)
  }
})

test('un contenu qui finit par une remarque, ou que deux pages partagent : chacune a sa marque, une fois', async () => {
  const deux = async (contenu, partage) => {
    const x = await PDFDocument.create(), o = new TextEncoder().encode(contenu), flux = x.context.register(PDFRawStream.of(x.context.obj({ Length: o.length }), o)), liste = x.context.register(x.context.obj([flux]))
    for (const n of [0, 1]) x.addPage([300, 200 + n]).node.set(PDFName.of('Contents'), partage ? liste : flux)
    const y = await ouvrirPdf(await x.save())
    poserMarques(y, REF, [0, 1].map((page) => ({ page, x: 30, y: 40, vue: [1, 0, 0, -1, 0, 200 + page], fond: false })))
    cacher(y, { ref: REF, numero: NUMERO })
    const z = await ouvrirPdf(await y.save())
    // Comme un autre lecteur réunit les morceaux : une espace entre deux, et une remarque va jusqu'à la fin de la ligne.
    return z.getPages().map((p) => { const c = p.node.lookup(PDFName.of('Contents')), t = c.asArray().map((r) => { const s = z.context.lookup(r); return Buffer.from(s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s.getUnencodedContents()).toString('latin1') }).join(' ').replace(/%[^\r\n]*/g, ''), l = t.split(/\s+/); return { marques: t.split(' re').length - 1, q: l.filter((m) => m === 'q').length - l.filter((m) => m === 'Q').length, vues: [...t.matchAll(/1 0 0 -1 0 (\d+) cm/g)].map((m) => +m[1]) } })
  }
  const [normale] = await deux('0 0 5 5 re f\n', false)
  for (const [contenu, partage] of [['q 2 0 0 2 0 0 cm 0 0 5 5 re f Q % fin', false], ['0 0 5 5 re f\n', true], ['0 0 5 5 re f % fin', true]]) {
    const [a, b] = await deux(contenu, partage)
    assert.deepEqual([a.marques, b.marques, a.q, b.q], [normale.marques, normale.marques, 0, 0], contenu)
    assert.deepEqual([new Set(a.vues), new Set(b.vues)], [new Set([200]), new Set([201])], contenu)
  }
})

test('les métadonnées du fichier restent, avec le numéro en plus ; celles des images qu’on y a placées ne changent pas', async () => {
  const avec = async (xmp) => { const d = await PDFDocument.create(), o = new TextEncoder().encode(xmp); d.addPage([300, 200]); d.catalog.set(PDFName.of('Metadata'), d.context.register(PDFRawStream.of(d.context.obj({ Type: 'Metadata', Subtype: 'XML', Length: o.length }), o))); cacher(d, { ref: REF, numero: NUMERO }); const s = await d.save(); return [Buffer.from((await ouvrirPdf(s)).catalog.lookup(PDFName.of('Metadata')).contents).toString(), (await caches(s)).numeros] }
  const corps = (dedans, plus = '', attribut = '') => `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><!-- <rdf:Description> --><rdf:Description rdf:about="uuid:a" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" pdfaid:part="2"${attribut}><dc:creator>Camille</dc:creator>${dedans}</rdf:Description>${plus}</rdf:RDF></x:xmpmeta><?xpacket end="w"?>`
  const mm = (p) => `xmlns:${p}="http://ns.adobe.com/xap/1.0/mm/"`, vieux = 'uuid:0f9d3c1a-0000-4c2d-9a10-6e5f4d3c2b1a', photo = (n) => `<rdf:li rdf:parseType="Resource"><xmpMM:InstanceID>uuid:photo-${n}</xmpMM:InstanceID></rdf:li>`
  const reserve = `<xmpMM:Pantry ${mm('xmpMM')}><rdf:Bag>${photo(1)}<rdf:li><rdf:Description xmpMM:InstanceID="uuid:photo-2"/></rdf:li></rdf:Bag></xmpMM:Pantry>`
  for (const [x, combien] of [
    [corps(''), 1], [corps(`<xmpMM:InstanceID ${mm('xmpMM')}>${vieux}</xmpMM:InstanceID>`), 1], [corps('', `<rdf:Description ${mm('xmpMM')} xmpMM:InstanceID='${vieux}'/>`), 1],
    [corps('', `<rdf:Description ${mm('xapMM')} xapMM:DocumentID="uuid:d" xapMM:InstanceID="${vieux}"/>`), 1], [corps('', `<rdf:Description ${mm('xapMM')}><xapMM:InstanceID/></rdf:Description>`), 1],
    [corps(`<x:InstanceID>${vieux}</x:InstanceID>`, `<rdf:Description ${mm('x')} x:InstanceID="${vieux}"/>`, ` ${mm('x')} x:InstanceID="${vieux}"`), 1],
    [corps(`${reserve}<xmpMM:InstanceID>${vieux}</xmpMM:InstanceID>`), 3], [corps(reserve), 3],
  ]) {
    const [t, numeros] = await avec(x)
    assert.ok(/pdfaid:part="2"/.test(t) && /Camille/.test(t) && !t.includes('0f9d3c1a-0000'), t)
    assert.deepEqual([t.split(`uuid:${NUMERO}`).length - 1, t.match(/InstanceID(?=>uuid|\s*=)/g).length, t.split('uuid:photo-').length - 1], [1, combien, combien - 1], t)
    assert.equal(t.includes('uuid:d"'), x.includes('uuid:d"'))
    assert.deepEqual(numeros, [NUMERO])
  }
  assert.deepEqual((await avec('ceci n’est pas du XMP'))[1], [NUMERO])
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

test('elle se relit quand la page a été déplacée, tournée, agrandie et arrondie ; et rien d’autre ne lui ressemble', async () => {
  const lue = async (t) => { const d = await PDFDocument.create(), p = d.addPage([300, 200]), o = new TextEncoder().encode(t); p.node.set(PDFName.of('Contents'), d.context.register(PDFRawStream.of(d.context.obj({ Length: o.length }), o))); return lireCaches(d).refs }
  const r = hasard(4), tracer = (p) => p.map(([x, y]) => `${x} ${y} m\n${x} ${y} l\n`).join('')
  for (let i = 0; i < 300; i++) {
    const ref = String(Math.floor(r() * 1e10)).padStart(10, '0'), a = r() * 7, k = 5 + r() * 90, sens = i % 2 ? 1 : -1, [ox, oy] = [r() * 500 - 90, r() * 700 - 90]
    const p = points(ref).map(([u, v]) => [ox + k * (u * Math.cos(a) - sens * v * Math.sin(a)), oy + k * (u * Math.sin(a) + sens * v * Math.cos(a))].map((z) => +z.toFixed(3)))
    assert.deepEqual(await lue(`q 0.1 0 0 0.1 0 0 cm 1 G\n${tracer(p)}S\nQ`), [ref], `${ref} ${JSON.stringify(p)}`)
    if (i < 20) assert.deepEqual(await lue(`q ${tracer(p.map(([x, y]) => [x, +(y + r()).toFixed(3)]))}S Q`), [], 'cinq points au hasard')
  }
  for (const t of ['q 0 0 m 0 0 l 0 0 m 0 0 l 0 0 m 0 0 l 0 0 m 0 0 l 0 0 m 0 0 l S Q', tracer(points(REF)).slice(0, -4), '1'.repeat(300000), '1 '.repeat(200000)]) assert.deepEqual(await lue(t), [])
})

test('la marque tracée se lit dans le fichier, sans rien dessiner ; et l’on sait quelles pages ont une image', async () => {
  const r = hasard(6), carre = (ref) => dessin(ref).carres
  for (let i = 0; i < 200; i++) {
    const ref = String(Math.floor(r() * 1e10)).padStart(10, '0'), k = 0.1 + r() * 20, [x0, y0] = [r() * 900 - 300, r() * 900 - 300], bruit = () => (r() - 0.5) * 0.02 * k
    // Tournée d'un quart de tour ou plus, retournée, agrandie, arrondie.
    const vues = carre(ref).map(([x, y, l, h]) => { let q = [[x, y], [x + l, y + h]]; if (i & 1) q = q.map(([a, b]) => [b, a]); if (i & 2) q = q.map(([a, b]) => [-a, b]); if (i & 4) q = q.map(([a, b]) => [a, -b]); const [[a, b], [c, d]] = q; return [x0 + k * a + bruit(), y0 + k * b + bruit(), k * (c - a), k * (d - b)] })
    assert.equal(lireDessin(vues), ref, `${ref}, vue ${i & 7}`)
  }
  const autre = carre(REF)
  assert.deepEqual([lireDessin(autre.slice(1)), lireDessin(autre.map(([x, y, l, h], i) => (i === 9 ? [x + 0.5, y, l, h] : [x, y, l, h]))), lireDessin(Array.from({ length: 40 }, (_, i) => [i % 8, i >> 3, 1, 1])), lireDessin([[0, 0, 0, 0]])], [null, null, null, null])

  // Dans un fichier, tel quel, puis refait par d'autres ; et un scan de la même page, qui n'a plus que son image.
  const d = dossierJetable('tracee'), f = join(d, 'a.pdf'), g = join(d, 'b.pdf'), doc = await ouvrirPdf(await pages(['Un', 'Deux', 'Trois']))
  poserMarques(doc, REF, [{ page: 1, x: 25, y: 800, vue: [1, 0, 0, -1, 0, 841.89], fond: true }])
  const grise = deflateSync(Buffer.alloc(40000, 200)), nom = doc.getPage(2).node.newXObject('Scan', doc.context.register(PDFRawStream.of(doc.context.obj({ Type: 'XObject', Subtype: 'Image', Width: 200, Height: 200, ColorSpace: 'DeviceGray', BitsPerComponent: 8, Filter: 'FlateDecode', Length: grise.length }), grise)))
  doc.getPage(2).pushOperators(concatTransformationMatrix(300, 0, 0, 300, 50, 50), drawObject(nom))
  writeFileSync(f, await enregistrerPdf(doc))
  assert.deepEqual(parcourirPages(await ouvrirPdf(readFileSync(f))), { dessinees: [REF], images: [2] })
  for (const outil of [['qpdf', '--object-streams=generate', '--recompress-flate', f, g], ['gs', '-q', '-dNOPAUSE', '-dBATCH', '-sDEVICE=pdfwrite', '-dPDFSETTINGS=/ebook', `-sOutputFile=${g}`, f], ['pdftocairo', '-pdf', f, g], ['mutool', 'convert', '-o', g, f]]) {
    if (manque(outil[0], '--version')) continue
    execFileSync(outil[0], outil.slice(1))
    assert.deepEqual(parcourirPages(await ouvrirPdf(readFileSync(g))), { dessinees: [REF], images: [2] }, outil[0])
  }
})

test('refaite par un programme qui réécrit chaque rectangle en tracé fermé, la marque se lit encore', async () => {
  // Quatre façons de l'écrire : cairo, qui imprime pour GNOME ; LibreOffice et Poppler ; d'un autre coin, dans l'autre sens ; et, la dernière, fermée par le remplissage seul.
  const facons = [
    ([x, y, l, h]) => `${x} ${y} m ${x + l} ${y} l ${x + l} ${y + h} l ${x} ${y + h} l h`, ([x, y, l, h]) => `${x} ${y} m ${x + l} ${y} l ${x + l} ${y + h} l ${x} ${y + h} l ${x} ${y} l h`,
    ([x, y, l, h]) => `${x + l} ${y + h} m ${x + l} ${y} l ${x} ${y} l ${x} ${y + h} l h`, ([x, y, l, h]) => `${x} ${y} m ${x} ${y + h} l ${x + l} ${y + h} l ${x + l} ${y} l`,
  ]
  const lue = async (t) => { const d = await PDFDocument.create(), p = d.addPage([600, 800]), o = new TextEncoder().encode(t); p.node.set(PDFName.of('Contents'), d.context.register(PDFRawStream.of(d.context.obj({ Length: o.length }), o))); return parcourirPages(d) }
  const carres = dessin(REF).carres.map((r) => r.map((v) => +(v * 1.5 + 0).toFixed(3))), autour = (t) => `0 0 600 800 re f q 1 0 0 -1 400 90 cm 0 g ${t} Q 10 10 m 20 20 l S`
  for (const facon of facons) for (const fin of ['f', 'f*', 'h f']) assert.deepEqual(await lue(autour(`${carres.map(facon).join('\n')} ${fin}`)), { dessinees: [REF], images: [] }, `${facon} ${fin}`)
  // Un autre morceau dans le même tracé ne gêne pas ; une case de travers, si.
  assert.deepEqual((await lue(autour(`${carres.map(facons[0]).join(' ')} 1 1 m 9 1 l 5 9 l h 2 2 m 3 3 4 4 5 5 c h f`))).dessinees, [REF])
  assert.deepEqual((await lue(autour(`${carres.map((r, i) => (i === 9 ? `${r[0]} ${r[1]} m ${r[0] + r[2]} ${r[1] + 1} l ${r[0] + r[2]} ${r[1] + r[3] + 1} l ${r[0]} ${r[1] + r[3]} l h` : facons[0](r))).join(' ')} f`))).dessinees, [])
  assert.deepEqual(await lue('1 1 m 2 2 l h m l re c h f q Q 5 5 m f*'), { dessinees: [], images: [] })
})

test('un scan en bandes, des images écrites sur place, un même dessin pour toutes les pages : rien n’échappe, et chaque dessin se lit une fois', async () => {
  const d = await PDFDocument.create(), { context } = d, contenu = (page, t) => { const o = Buffer.from(t, 'latin1'); page.node.set(PDFName.of('Contents'), context.register(PDFRawStream.of(context.obj({ Length: o.length }), o))) }
  const image = (l, h) => context.register(PDFRawStream.of(context.obj({ Type: 'XObject', Subtype: 'Image', Width: l, Height: h, ColorSpace: 'DeviceGray', BitsPerComponent: 1, Length: 1 }), new Uint8Array(1)))
  const forme = (t, plus = {}) => { const o = Buffer.from(t, 'latin1'); return context.register(PDFRawStream.of(context.obj({ Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 600, 800], Length: o.length, ...plus }), o)) }
  const avec = (objets, t) => { const p = d.addPage([600, 800]); p.node.set(PDFName.of('Resources'), context.obj({ XObject: objets })); contenu(p, t); return p }
  avec({ B: image(1180, 8) }, 'q /B Do Q '.repeat(30)) // des bandes de huit points : aucune ne suffit seule
  avec({ L: image(60, 60) }, '/L Do /L Do /L Do') // trois petits dessins
  avec({}, `q BI /W 200 /H 120 /IM true /D[1 0] /BPC 1 ID ${'\xaa'.repeat(3000)}\nEI Q`)
  avec({}, `BI /Width 20 /Height 12 /CS /G /BPC 8 /F [/Fl] ID ${'\xaa'.repeat(30)}\nEI 0 0 5 5 re f`)
  // Un papier à en-tête, qui porte la marque, sur trois pages ; et une boîte dans une boîte, vingt fois, chacune ouverte dix fois.
  const entete = forme(`q 0 g ${dessin(REF).carres.map((r) => `${r.join(' ')} re`).join(' ')} f Q`, { Resources: context.obj({}) })
  for (let i = 0; i < 3; i++) avec({ E: entete }, '/E Do')
  let boite = forme('/I Do', { Resources: context.obj({ XObject: { I: image(10, 10) } }) })
  for (let i = 0; i < 12; i++) boite = forme('/X Do '.repeat(10), { Resources: context.obj({ XObject: { X: boite } }) })
  avec({ X: boite }, '/X Do')
  const soi = forme('/S Do', {})
  context.lookup(soi).dict.set(PDFName.of('Resources'), context.obj({ XObject: { S: soi } }))
  avec({ S: soi }, '/S Do')
  const x = await ouvrirPdf(await d.save()), flux = x.context.lookup(x.getPage(4).node.Resources().lookup(PDFName.of('XObject')).get(PDFName.of('E'))), { contents } = flux
  let lus = 0
  Object.defineProperty(flux, 'contents', { get: () => { lus++; return contents } })
  assert.deepEqual(parcourirPages(x), { dessinees: [REF], images: [0, 2, 7] })
  assert.ok(lus > 0 && lus < 3, `lu ${lus} fois`)
})

test('un contenu où traîne autre chose qu’un flux : la page garde ce qu’elle a, et porte sa marque', async () => {
  const x = await PDFDocument.create(), o = new TextEncoder().encode('0 0 5 5 re f'), flux = x.context.register(PDFRawStream.of(x.context.obj({ Length: o.length }), o))
  for (const l of [[flux, 999, 0], [0], flux, 12]) x.addPage([300, 200]).node.set(PDFName.of('Contents'), Array.isArray(l) ? x.context.obj(l) : typeof l === 'number' ? x.context.obj(l) : l)
  poserMarques(x, REF, [0, 1, 2, 3].map((page) => ({ page, x: 30, y: 40, vue: [1, 0, 0, -1, 0, 200], fond: false })))
  cacher(x, { ref: REF, numero: NUMERO })
  const y = await ouvrirPdf(await x.save())
  for (const [n, p] of y.getPages().entries()) {
    const l = p.node.lookup(PDFName.of('Contents')).asArray().map((r) => y.context.lookup(r))
    assert.ok(l.every((f) => f instanceof PDFRawStream), `page ${n + 1}`)
    assert.equal([...ordres(contenuPage(p))].filter(([z]) => z === 're').length, dessin(REF).carres.length + (n % 2 ? 0 : 1), `page ${n + 1}`)
  }
})

test('Ghostscript, qui refait tout le dessin pour l’alléger, garde la référence ; blanche sur blanc, elle ne se voit nulle part', { skip: manque('gs', '--version') }, async () => {
  const d = dossierJetable('gs'), f = (n) => join(d, n), image = { l: 595, h: 842, g: new Uint8Array(595 * 842).fill(255) }, vue = [1, 0, 0, -1, 0, 842]
  const la = placeBlanche(image, 1, REF)
  assert.ok(la.cote === 8 && la.x < 9 && la.y > 820, 'tout au bord, sous la marque')
  image.g.fill(90)
  assert.equal(placeBlanche(image, 1, REF), null)
  for (let y = 400; y < 420; y++) image.g.fill(255, y * 595 + 300, y * 595 + 320)
  const { x, y } = placeBlanche(image, 1, REF)
  assert.ok(x >= 300 && x + 8 < 320 && y >= 400 && y + 8 < 420, 'le seul endroit blanc de la page')
  const doc = await ouvrirPdf(await pages(['Contrat', 'Suite']))
  writeFileSync(f('avant.pdf'), await doc.save())
  cacher(doc, { ref: REF, numero: NUMERO, places: doc.getPages().map(() => ({ ...la, vue })) })
  writeFileSync(f('a.pdf'), await enregistrerPdf(doc))
  assert.deepEqual(await caches(readFileSync(f('a.pdf'))), { numeros: [NUMERO], refs: [REF] })
  const gs = (de, vers, ...a) => execFileSync('gs', ['-q', '-dNOPAUSE', '-dBATCH', ...a, `-sOutputFile=${f(vers)}`, f(de)])
  for (const reglage of ['/screen', '/ebook', '/prepress']) { gs('a.pdf', 'b.pdf', '-sDEVICE=pdfwrite', `-dPDFSETTINGS=${reglage}`); assert.deepEqual((await caches(readFileSync(f('b.pdf')))).refs, [REF], reglage) }
  // Une grande page : il n'écrit que six chiffres, et arrondit d'autant plus qu'on est loin de l'origine. Dans chaque coin, et au milieu.
  for (const [l, h] of [[1440, 810], [1190.55, 841.89], [2384, 3370], [14400, 9000]]) {
    const k = 300 / Math.max(l, h), grande = await PDFDocument.create(), lieux = []
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]]) {
      const i = { l: Math.round(l * k), h: Math.round(h * k), g: new Uint8Array(Math.round(l * k) * Math.round(h * k)).fill(90) }, c = 60
      for (let y = Math.round(v * (i.h - c)), n = 0; n < c; n++, y++) i.g.fill(255, y * i.l + Math.round(u * (i.l - c)), y * i.l + Math.round(u * (i.l - c)) + c)
      grande.addPage([l, h])
      lieux.push({ ...placeBlanche(i, k, REF), vue: [1, 0, 0, -1, 0, h] })
    }
    assert.ok(lieux.every((x) => x.x > 0 && x.cote >= 80), `${l} × ${h} : ${JSON.stringify(lieux)}`)
    cacher(grande, { ref: REF, numero: NUMERO, places: lieux })
    writeFileSync(f('g.pdf'), await enregistrerPdf(grande))
    gs('g.pdf', 'h.pdf', '-sDEVICE=pdfwrite')
    const allegee = await ouvrirPdf(readFileSync(f('h.pdf')))
    for (let n = 0; n < lieux.length; n++) { const seule = await PDFDocument.create(); seule.addPage((await seule.copyPages(allegee, [n]))[0]); assert.deepEqual(lireCaches(await ouvrirPdf(await seule.save())).refs, [REF], `${l} × ${h}, place ${n}`) }
  }
  for (const n of ['avant', 'a']) gs(`${n}.pdf`, `${n}.pgm`, '-sDEVICE=pgmraw', '-r200')
  assert.ok(readFileSync(f('avant.pgm')).equals(readFileSync(f('a.pgm'))), 'au point près, la même image')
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
  // Et une preuve qui mène à un bloc des débuts, que n'importe qui peut refaire, n'est pas suivie.
  const x = new Exemplaires({}, async () => ({ racine: ots.blocs(ots.lire(EXEMPLE))[0].racine, date: new Date().toISOString(), temoins: 2 }))
  assert.equal(await x.trouverBloc(ots.lire(EXEMPLE), new Date().toISOString()), null)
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
  // Le dernier pas lui-même échoue : un dossier porte déjà ce nom. Rien n'est au registre, et rien ne traîne à côté.
  mkdirSync(join(d, 'sortie', 'z.pdf', 'dedans'), { recursive: true })
  await assert.rejects(x.sortir({ octets: a.sorti, nom: 'z.pdf', chemin: join(d, 'sortie', 'z.pdf'), exemplaire }))
  assert.equal(x.lister().length, 1)
  assert.deepEqual(readdirSync(join(d, 'sortie')).sort(), ['Agence Exemple.pdf', 'z.pdf'])
  // Un fichier a pris la place pendant la préparation : il reste, et cela se dit. Sauf si on avait choisi de le remplacer.
  const la = join(d, 'sortie', 'autre.pdf')
  writeFileSync(la, 'pas à nous')
  await assert.rejects(x.sortir({ octets: a.sorti, nom: 'autre.pdf', chemin: la, exemplaire }), /vient de prendre ce nom/)
  assert.deepEqual([readFileSync(la, 'utf8'), x.lister().length, readdirSync(join(d, 'sortie')).length], ['pas à nous', 1, 3])
  await x.sortir({ octets: a.sorti, nom: 'autre.pdf', chemin: la, remplacer: true, exemplaire })
  assert.ok(readFileSync(la).equals(a.sorti))
  // On s'était trompé de nom.
  assert.equal((await x.corriger(a.id, { pour: 'Agence du Parc', note: 'Par e-mail' })).pour, 'Agence du Parc')
  assert.equal(x.un(a.id).note, 'Par e-mail')
  await assert.rejects(x.corriger(source, { pour: 'x' }), /pas un exemplaire/)
  // La fenêtre ne peut pas en inventer un, ni changer sa référence.
  await c.modifier(source, { nom: 'bail 2026.pdf', exemplaire: { ref, numero, pour: 'x' }, preuve: { ots: 'x' } })
  assert.ok(!c.trouver(source).exemplaire && !c.trouver(source).preuve)
})

test('à qui est-il ? le fichier même, ses références cachées, ses cases, ou ses chiffres', async () => {
  const { c, x, donner } = await neuf(), un = await donner('Agence Exemple'), deux = await donner('Monsieur Exemple'), qui = (r) => r.siens.map((s) => [s.pour, s.comment])
  assert.deepEqual(qui(x.identifier({ octets: un.sorti })), [['Agence Exemple', 'exact']])
  assert.deepEqual(qui(x.identifier({ octets: Buffer.concat([deux.sorti, Buffer.from('% annoté')]) })), [['Monsieur Exemple', 'suite']])
  assert.deepEqual(qui(x.identifier({ numeros: [deux.numero, '00000000-0000-4000-8000-000000000000'] })), [['Monsieur Exemple', 'cachee']])
  assert.deepEqual(x.identifier({ refs: [un.ref, '1234567890'] }).inconnues, [{ ref: '1234567890', venus: [] }], 'celle d’un autre coffre se dit, sans nom')
  // Ses cases, lues dans une image : nettes, puis très abîmées, puis n'importe quoi.
  const cases = motif(deux.ref), r = hasard(5), brouiller = (f) => Float32Array.from(cases, (v) => v * 0.7 + (r() - 0.5) * f)
  assert.deepEqual(qui(x.identifier({ lues: [brouiller(0.2)] })), [['Monsieur Exemple', 'imprimee']])
  assert.deepEqual(qui(x.identifier({ lues: [brouiller(1.7)] })), [['Monsieur Exemple', 'imprimee']], 'illisible seule, reconnue parmi les siennes')
  const doute = x.identifier({ lues: [Float32Array.from(cases, (v, i) => (i % 9 < 2 ? -v : v))] })
  assert.ok(!doute.siens.length || doute.siens[0].comment === 'ressemble', JSON.stringify(doute))
  assert.deepEqual(x.identifier({ lues: [Float32Array.from(cases, () => r() - 0.5)] }), { siens: [], inconnues: [], original: null })
  // Un fichier piégé fait dire n'importe quoi à la visionneuse : rien n'en passe.
  assert.deepEqual(x.identifier({ numeros: 'x', refs: [{}, '<b>', 12, `${un.ref}1`], lues: [[1, 2], new Float32Array(3), new Float32Array(100).fill(NaN), null] }), { siens: [], inconnues: [], original: null })
  // Deux exemplaires réunis dans un même fichier : les deux se disent.
  assert.deepEqual(qui(x.identifier({ lues: [motif(un.ref), motif(deux.ref)] })).map(([p]) => p).sort(), ['Agence Exemple', 'Monsieur Exemple'])
  assert.deepEqual(qui(x.identifier({ dessinees: [un.ref, 'x'] })), [['Agence Exemple', 'imprimee']], 'tracée dans le fichier, elle se lit sans image')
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
  // Fait d'après celui d'un autre, il porte les deux marques : c'est de lui qu'il s'agit. L'autre seul peut encore être l'un ou l'autre.
  const { ref, numero } = x.preparer(), trois = await marquer(un.sorti, ref, numero)
  await x.sortir({ octets: trois, nom: 'trois.pdf', chemin: join(dossierJetable('sortie'), 'trois.pdf'), exemplaire: { ref, numero, pour: 'Troisième', de: 'x.pdf', deja: [un.ref], marques: {} } })
  assert.deepEqual(qui(x.identifier({ refs: [un.ref, ref] })), [['Troisième', 'cachee']])
  assert.deepEqual(qui(x.identifier({ lues: [motif(ref), motif(un.ref)] })), [['Troisième', 'imprimee']])
  assert.deepEqual(x.identifier({ refs: [un.ref] }).siens.map((s) => [s.pour, s.aussi]), [['Agence Exemple', ['Troisième']]])
  assert.equal(x.identifier({ octets: un.sorti }).siens[0].aussi, undefined, 'le fichier exact, lui, ne fait pas de doute')
  // À la corbeille, il se reconnaît encore, et le dit. Repris d'un coffre d'avant pendant qu'il y est : il ne se dit qu'une fois.
  await c.jeter(un.id)
  assert.ok(x.identifier({ octets: un.sorti }).siens[0].supprime)
  assert.equal(x.lister().length, 2)
  await c.changer((index) => { const d = index.documents.find((y) => y.id === un.id); index.documents.push({ ...structuredClone(d), id: 'a'.repeat(16), supprime: undefined }) })
  assert.deepEqual([x.identifier({ octets: un.sorti }), x.chercher(un.ref)].map(({ siens }) => siens.map((s) => s.supprime)), [[null], [null]])
  await c.jeter('a'.repeat(16))
  // Effacé, il n'a plus de nom ; mais celui qu'on a fait d'après lui s'en souvient.
  await c.effacer()
  assert.deepEqual(x.identifier({ refs: [un.ref] }), { siens: [], inconnues: [{ ref: un.ref, venus: ['Troisième'] }], original: null })
  assert.deepEqual([qui(x.identifier({ refs: [un.ref, ref] })), x.identifier({ refs: [un.ref, ref] }).inconnues], [[['Troisième', 'cachee']], []])
})

test('le registre ne se perd ni avec la liste, ni avec un changement de clé', async () => {
  const { racine, c, x, donner, rouvrir } = await neuf(), a = await donner('Agence Exemple')
  await x.creerSignature({ nom: 'Camille MARTIN' })
  const { empreinte } = x.signature
  assert.ok(!JSON.stringify([x.signature, x.preparer(), c.etat(), c.lister()]).includes(c.index.signature.cle.slice(0, 40)), 'la clé ne sort jamais du gardien')
  await c.renouveler(PHRASE)
  assert.deepEqual([x.un(a.id).pour, x.signature.empreinte], ['Agence Exemple', empreinte])
  assert.deepEqual((await c.lire(a.id)).octets, a.sorti)
  // Un nom corrigé va dans le fichier lui-même, qui ne change pas pour autant.
  const avant = c.trouver(a.id).fichier
  await x.corriger(a.id, { pour: 'Agence du Parc' })
  assert.notEqual(c.trouver(a.id).fichier, avant)
  assert.ok(!existsSync(c.chemin('documents', avant)))
  assert.deepEqual([(await c.lire(a.id)).octets.equals(a.sorti), x.un(a.id).pour, c.etat().alertes], [true, 'Agence du Parc', {}])
  const mots = c.mots
  c.fermer()
  // La liste et toutes celles d'avant disparaissent : chaque fichier dit encore à qui il est.
  for (const f of [join(racine, 'index.age'), ...(existsSync(join(racine, '.anciens')) ? readdirSync(join(racine, '.anciens')).map((n) => join(racine, '.anciens', n)) : [])]) writeFileSync(f, 'abîmé')
  const r = await rouvrir()
  assert.equal(r.c.mots, mots)
  assert.deepEqual(r.x.identifier({ octets: a.sorti }).siens.map((s) => [s.pour, s.ref]), [['Agence du Parc', a.ref]])
})

test('une correction coupée juste avant la liste : le nom corrigé, une seule fois, et l’ancien fichier s’efface', async () => {
  const { d, racine, c, x, donner } = await neuf(), a = await donner('Agence Exemple'), coupe = join(d, 'coupé')
  await x.corriger(a.id, { note: 'remis en main propre' })
  cpSync(racine, coupe, { recursive: true })
  await x.corriger(a.id, { pour: 'Agence du Parc' })
  // La liste d'avant, et les deux fichiers : ce qu'une panne laisserait à cet instant.
  cpSync(join(racine, 'documents'), join(coupe, 'documents'), { recursive: true })
  const r = new Coffre(coupe, { travail: 10 }), fichiers = () => readdirSync(join(coupe, 'documents'))
  assert.equal(fichiers().length, 2)
  await r.ouvrir(PHRASE)
  assert.deepEqual(new Exemplaires(r).identifier({ octets: a.sorti }).siens.map((s) => [s.pour, s.note, s.supprime]), [['Agence du Parc', 'remis en main propre', null]])
  assert.deepEqual([r.index.documents.length, r.etat().alertes.manquent, (await r.lire(a.id)).octets.equals(a.sorti)], [1, undefined, true])
  await r.changer(() => {})
  await r.balayer()
  assert.equal(fichiers().length, 1)
})

test('repris d’un coffre d’avant, un exemplaire garde sa date, et deux fichiers pareils restent à deux personnes', async () => {
  const { d, racine, c, x, donner } = await neuf(), vieux = join(d, 'avant', 'Coffre')
  await donner('Agence Exemple')
  c.trouver(x.lister()[0].id).ajoute = '2025-03-03T10:00:00.000Z'
  await c.changer(() => {})
  // Le même document, sans aucune marque, à deux personnes : le même fichier, deux fois.
  const octets = await pages(['Pareil'])
  for (const pour of ['Alice', 'Bob']) { const { ref, numero } = x.preparer(); await x.sortir({ octets, nom: `${pour}.pdf`, chemin: join(d, 'sortie', `${pour}.pdf`), exemplaire: { ref, numero, pour, de: 'x.pdf', marques: {} } }) }
  await c.ajouter({ nom: 'pareil.pdf', octets })
  mkdirSync(join(d, 'avant'))
  cpSync(racine, vieux, { recursive: true })
  for (const y of x.lister()) { await c.jeter(y.id); await c.effacer(y.id) }
  const manquent = await c.manquants(vieux)
  assert.deepEqual(manquent.map((y) => y.pour).sort(), ['Agence Exemple', 'Alice', 'Bob'])
  assert.equal(await c.reprendreDe(vieux, manquent.map((y) => y.id)), 3)
  assert.deepEqual(x.lister().map((y) => y.pour).sort(), ['Agence Exemple', 'Alice', 'Bob'])
  assert.equal(x.lister().find((y) => y.pour === 'Agence Exemple').le, '2025-03-03T10:00:00.000Z')
  assert.deepEqual(await c.manquants(vieux), [])
})

test('dans un coffre qui n’est peut-être pas le sien, rien ne se range : ni correction, ni signature, ni date', async () => {
  const { c, x, donner } = await neuf(async () => []), a = await donner('Agence Exemple')
  c.alertes.doute = { quoi: 'cle' }
  for (const action of [() => x.corriger(a.id, { pour: 'x' }), () => x.corriger(a.id, { note: 'x' }), () => x.creerSignature({ nom: 'x' }), () => x.prouver(a.id)]) await assert.rejects(async () => action(), { code: 'doute' })
  assert.equal(await x.suivre(), 0)
  assert.deepEqual([x.un(a.id).pour, x.un(a.id).note, x.signature], ['Agence Exemple', '', null])
})

test('signé en sortant : le coffre garde le fichier signé, et la suite s’en souvient', { skip: manque('openssl', 'version') }, async () => {
  const { x, donner } = await neuf()
  assert.equal(x.preparer().signature, null)
  await x.creerSignature({ nom: 'Camille MARTIN', mail: '' })
  const a = await donner('Agence Exemple', { signer: true })
  assert.ok(x.un(a.id).marques.signature && !a.sorti.includes('9999999999'))
  assert.deepEqual(x.preparer().marques, { imprimee: true, cachee: true, filigrane: false, signature: true, date: false })
  assert.deepEqual(x.identifier({ octets: a.sorti }).siens.map((s) => s.comment), ['exact'])
  assert.deepEqual((await caches(a.sorti)).refs, [a.ref])
})

test('une date se demande, attend son bloc, puis se prouve ; une autre version du document n’en hérite pas', async () => {
  let blocs = false, racine = null, panne = false, quand = 3600 * 1000
  const vues = [], calendrier = async (quoi, ...d) => {
    vues.push([quoi, ...d])
    if (panne) throw Object.assign(new Error('Les serveurs qui datent les empreintes ne répondent pas.'), { code: 'reseau' })
    if (quoi === 'envoyer') return [attente(ALICE, 'sel'), attente(FINNEY, 'poivre'), Buffer.from('illisible')].map((b) => b.toString('base64'))
    if (quoi === 'suite') return blocs && d[0] === ALICE ? enBloc(900001, 'racine').toString('base64') : null
    if (quoi === 'bloc') return { racine, date: new Date(Date.now() + quand).toISOString(), temoins: 2 }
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
  // L'horloge d'ici avance d'un jour : le bloc paraît d'avant la demande, et prouve quand même.
  quand = -26 * 3600 * 1000
  assert.equal(await x.suivre(), 1)
  assert.deepEqual([c.lister()[0].preuve.etat, c.lister()[0].preuve.hauteur, c.etat().enAttente], ['faite', 900001, 0])
  assert.equal(await x.suivre(), 0, 'il n’y a plus rien à chercher')
  // Le fichier .ots, tel que l'outil officiel le lit.
  await x.preuveDans(id, join(d, 'codes.txt.ots'))
  assert.equal(ots.blocs(ots.lire(readFileSync(join(d, 'codes.txt.ots')), sha256(octets))).length, 1)
  // Le texte change : la version prouvée reste à côté, avec sa preuve, et pas à la corbeille. Les suivantes n'en laissent plus.
  const { gardee } = await c.remplacer(id, Buffer.from('Codes de secours : 5678\n'))
  assert.match(gardee, /^codes \(version du \d+(er)? \S+ \d{4}\)\.txt$/)
  assert.ok(!c.trouver(id).preuve)
  assert.deepEqual(c.lister().filter((y) => y.preuve).map((y) => [y.nom, y.preuve.etat]), [[gardee, 'faite']])
  assert.equal((await c.remplacer(id, Buffer.from('Codes de secours : 9\n'))).gardee, undefined)
  assert.deepEqual([c.lister().length, c.etat().corbeille], [2, 1])
  // Tapé puis effacé : rien n'a changé, et la preuve reste où elle est.
  const datee = c.lister().find((y) => y.nom === gardee)
  assert.equal((await c.remplacer(datee.id, octets, { note: 'au notaire' })).gardee, undefined)
  assert.deepEqual([c.trouver(datee.id).note, !!c.trouver(datee.id).preuve, c.lister().length], ['au notaire', true, 2])
  await assert.rejects(x.preuveDans(id, join(d, 'x.ots')), /pas de preuve/)
  // Le document change pendant que les serveurs répondent : la preuve ne se colle pas à la nouvelle version.
  const pendant = await c.ajouter({ nom: 'pendant.txt', octets: Buffer.from('avant') })
  x.demander = async (...a) => { await c.remplacer(pendant.id, Buffer.from('après')); x.demander = calendrier; return calendrier(...a) }
  await assert.rejects(x.prouver(pendant.id), /vient de changer/)
  assert.ok(!c.trouver(pendant.id).preuve)
  // Une preuve qui n'est pas celle de son document (d'un coffre abîmé) se retire : on pourra la redemander.
  await c.changer((index) => { index.documents.find((y) => y.id === pendant.id).preuve = { ots: EXEMPLE.toString('base64'), demandee: new Date().toISOString() } })
  await x.suivre()
  assert.ok(!c.trouver(pendant.id).preuve)
  // Un document effacé pendant qu'on cherche sa suite n'arrête rien.
  const autre = await c.ajouter({ nom: 'b.txt', octets: randomBytes(20) })
  await x.prouver(autre.id)
  x.demander = async (...a) => { if (a[0] === 'suite') { await c.jeter(autre.id); await c.effacer(autre.id) } return calendrier(...a) }
  assert.equal(await x.suivre(), 0)
})
