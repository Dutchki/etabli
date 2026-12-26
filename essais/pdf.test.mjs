import assert from 'node:assert/strict'
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { deflateSync } from 'node:zlib'
import { ajouterSource, decaler, deplacer, extraire, groupes, normaliser, partout, pointDansPage, remplacerSource, retirer, tourner, versPage } from '../interface/outils/pdf/donnees.js'
import { PDFDocument, PDFName, ajouterImage, aplatir, enregistrerPdf, inverser, lireJpeg, mesurerImages, multiplier, ordres, ouvrirPdf, pageVide, planche, poserCalques, poserCouches, reponsesADessiner, retirerDernierePage, reunir, sansPredicteur, tournerPage } from '../interface/outils/pdf/objets.js'
import { resume } from '../interface/outils/pdf/resume.js'
import { PDFHexString, PDFRawStream, decodePDFRawStream } from '../interface/moteur-pdf/pdf-lib.min.mjs'
import { Bibliotheque } from '../principal/documents.js'
import { Dossier } from '../principal/dossier.js'
import { dossierJetable, formulaire, pages } from './exemples.mjs'

const N = PDFName.of
const source = (id, n, plus = {}) => ({ id, cle: 'a'.repeat(63) + id.length, nom: `${id}.pdf`, pages: n, taille: 1000, texte: '', ...plus })
const assemblage = () => { const S = normaliser(); ajouterSource(S, source('a', 3)); ajouterSource(S, source('bb', 1)); return S }
const ordre = (S) => S.pages.map((p) => `${p.s}${p.n}`).join(' ')
const ids = (S, ...rangs) => rangs.map((r) => S.pages[r].id)

// ---------- lire, et rendre ----------
test('un fichier un peu de travers en ressort droit : un flux qui finit par un retour chariot, un objet et son ancien état', async () => {
  const flux = Buffer.from('0 0 10 10 re f\n% fin\r', 'latin1'), objets = [
    '1 0 obj\n<</Type/Catalog/Pages 2 0 R>>\nendobj\n', '2 0 obj\n<</Type/Pages/Kids[3 0 R]/Count 1>>\nendobj\n', '3 0 obj\n<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Annots 6 1 R>>\nendobj\n',
    `4 0 obj\n<</Length 5 0 R>>\nstream\n${flux.toString('latin1')}\nendstream\nendobj\n`, `5 0 obj\n${flux.length}\nendobj\n`, '6 0 obj\n(avant)\nendobj\n', '6 1 obj\n[]\nendobj\n', '7 0 obj\n(la suite)\nendobj\n',
  ]
  const doc = await ouvrirPdf(Buffer.from(`%PDF-1.4\n${objets.join('')}trailer\n<</Root 1 0 R/Size 8>>\n%%EOF`, 'latin1')), refs = doc.context.enumerateIndirectObjects().map(([r]) => r.toString())
  assert.deepEqual(refs.filter((r) => r.startsWith('6 ')), ['6 1 R'], 'de deux états, le dernier')
  assert.ok(Buffer.from(doc.context.lookup(doc.getPage(0).node.get(N('Contents'))).contents).equals(flux), 'jusqu’au dernier octet')
  // Quelle que soit sa fin, et ce qui la sépare de « endstream ». Le même numéro a servi avant, pour un flux qui finissait autrement.
  for (const fin of ['\r', '\n', '\r\n', '\n\r', 'x']) for (const entre of ['\n', '\r\n', '\r', '']) for (const debut of ['\n', '\r\n']) {
    const sien = `0 0 10 10 re f${fin}`, un = (t) => `4 0 obj\n<</Length 5 0 R>>\nstream${debut}${t}${entre}endstream\nendobj\n`
    const x = await ouvrirPdf(Buffer.from(`%PDF-1.4\n${objets.slice(0, 3).join('')}${un(`9 9 99 99 re f${fin}`)}${un(sien)}5 0 obj\n${sien.length}\nendobj\n6 1 obj\n[]\nendobj\ntrailer\n<</Root 1 0 R/Size 8>>\n%%EOF`, 'latin1'))
    assert.equal(Buffer.from(x.context.lookup(x.getPage(0).node.get(N('Contents'))).contents).toString('latin1'), sien, JSON.stringify([fin, entre, debut]))
  }
  // L'index mène à chaque objet, à son vrai numéro.
  const o = Buffer.from(await doc.save({ useObjectStreams: false })).toString('latin1'), table = o.slice(+/startxref\n(\d+)/.exec(o)[1]).split('\n').slice(1)
  for (let i = 0; /^\d+ \d+$/.test(table[i]);) { const [debut, combien] = table[i].split(' ').map(Number); for (let k = 0; k < combien; k++) { const [, la, etat] = /^(\d{10}) \d{5} (.)/.exec(table[i + 1 + k]); if (etat === 'n') assert.ok(o.startsWith(`${debut + k} `, +la), `l’objet ${debut + k}`) } i += combien + 1 }
})

// ---------- l'ordre des pages ----------
test('les pages se déplacent ensemble, dans leur ordre, où qu’on les lâche', () => {
  const S = assemblage()
  assert.equal(ordre(S), 'a0 a1 a2 bb0')
  deplacer(S, ids(S, 3, 0), S.pages[2].id)
  assert.equal(ordre(S), 'a1 a0 bb0 a2')
  assert.equal(deplacer(S, ids(S, 0, 1), S.pages[1].id), false, 'lâchées sur elles-mêmes : rien ne bouge')
  deplacer(S, ids(S, 0), null)
  assert.equal(ordre(S), 'a0 bb0 a2 a1')
  assert.equal(decaler(S, ids(S, 0), -1), false, 'déjà la première')
  decaler(S, ids(S, 0), 1)
  assert.equal(ordre(S), 'bb0 a0 a2 a1')
  decaler(S, ids(S, 2, 3), -1)
  assert.equal(ordre(S), 'bb0 a2 a1 a0')
})

test('retirer une page emporte ce qui était dessus, et le fichier qui ne sert plus', () => {
  const S = assemblage()
  S.poses.push({ id: 'x', page: S.pages[3].id, type: 'texte', texte: 'ici' })
  S.champs.bb = { 1: { value: 'oui' } }
  S.filigrane.pages = ids(S, 0, 3)
  retirer(S, ids(S, 3))
  assert.deepEqual([S.sources.map((s) => s.id), S.poses, S.champs, S.filigrane.pages.length], [['a'], [], {}, 1])
})

test('extraire ne touche pas à l’original ; une pose se répète sur chaque page', () => {
  const S = assemblage()
  S.poses.push({ id: 'x', page: S.pages[0].id, type: 'texte', texte: 'ici', x: 10, y: 20 })
  assert.equal(partout(S, 'x'), 3)
  const E = extraire(S, ids(S, 1, 3), 'Deux pages')
  assert.deepEqual([ordre(E), E.nom, E.poses.length, S.pages.length], ['a1 bb0', 'Deux pages', 2, 4])
})

test('un fichier refait prend la place de l’ancien, page pour page', () => {
  const S = assemblage()
  tourner(S, ids(S, 1), 90)
  deplacer(S, ids(S, 3), S.pages[0].id)
  remplacerSource(S, 'a', source('neuf', 4))
  assert.equal(ordre(S), 'bb0 neuf0 neuf1 neuf2 neuf3', 'la page de plus se range à la suite')
  assert.equal(S.pages[2].tour, 90)
  S.poses.push({ id: 'signature', page: S.pages[4].id, type: 'image', x: 10, y: 20 }, { id: 'date', page: S.pages[1].id, type: 'texte', texte: 'ici', x: 1, y: 2 })
  assert.equal(remplacerSource(S, 'neuf', source('court', 1)), 1)
  assert.equal(ordre(S), 'bb0 court0')
  assert.deepEqual(S.poses.map((p) => [p.id, p.page === S.pages[1].id]), [['signature', true], ['date', true]], 'la signature de la dernière page n’est pas perdue')
  // De ce fichier, seule une page qui n'existe plus : la dernière du nouveau prend sa place.
  const T = assemblage()
  retirer(T, ids(T, 0, 1))
  T.poses.push({ id: 'signature', page: T.pages[0].id, type: 'image', x: 10, y: 20 })
  assert.equal(remplacerSource(T, 'a', source('neuf', 2)), 0)
  assert.deepEqual([ordre(T), T.poses.length], ['neuf1 bb0', 1])
})

test('une page deux fois : le fichier est pris deux fois', () => {
  const S = assemblage()
  S.pages.push({ ...S.pages[0], id: 'encore' })
  assert.deepEqual(groupes(S), [{ s: 'a', includePages: [0, 1, 2], pageIndices: [0, 1, 2] }, { s: 'bb', includePages: [0], pageIndices: [3] }, { s: 'a', includePages: [0], pageIndices: [4] }])
})

test('un clic sur une page tournée tombe au bon endroit du papier', () => {
  const [l, h] = [600, 800]
  for (const [tour, vu] of [[0, [100, 50]], [90, [h - 50, 100]], [180, [l - 100, h - 50]], [270, [50, l - 100]]]) assert.deepEqual(pointDansPage(...vu, l, h, tour), [100, 50], `${tour}°`)
  for (const tour of [0, 90, 180, 270]) { const [a, b] = versPage(3, 5, tour); assert.deepEqual(versPage(a, b, (360 - tour) % 360).map((x) => x + 0), [3, 5]) }
})

test('un contenu abîmé ou d’ailleurs se relit sans casser', () => {
  const S = normaliser({ sources: [source('a', 2), null, { id: 'sans-cle' }], pages: [{ id: '1', s: 'a', n: 0, tour: 91 }, { id: '1', s: 'a', n: 1 }, { s: 'a', n: 7 }, { s: 'inconnu', n: 0 }], poses: [{ page: '1', type: 'texte', texte: 'x', taille: 9999, encre: 'or' }, { page: '9', type: 'texte' }], limite: 'beaucoup' })
  assert.deepEqual([S.pages.length, S.pages[0].tour, new Set(S.pages.map((p) => p.id)).size, S.poses[0].taille, S.poses[0].encre, S.poses.length, S.limite], [2, 90, 2, 96, 'noire', 1, 0])
})

test('le nom : celui qu’on donne, sinon celui du premier fichier', () => {
  const S = assemblage()
  assert.deepEqual([resume(S).titre, resume(S).sousTitre], ['a', '4 pages · a, bb'])
  S.nom = 'Mon dossier'
  assert.equal(resume(S).nomFichier, 'Mon dossier')
  assert.equal(resume(normaliser()).titre, 'PDF sans nom')
})

// ---------- les objets du PDF ----------
/** Le contenu d'une page, en clair. */
function texteDe(doc, i) {
  const c = doc.getPage(i).node.normalizedEntries().Contents
  return Array.from({ length: c.size() }, (_, k) => { const f = c.lookup(k); return Buffer.from(f instanceof PDFRawStream ? decodePDFRawStream(f).decode() : f.getUnencodedContents()).toString('latin1') }).join('\n')
}

test('la page blanche ajoutée pour réunir s’en va, et rien d’autre', async () => {
  const doc = await ouvrirPdf(await pages(['un', 'deux'])), vide = await PDFDocument.load(await pageVide())
  const [p] = await doc.copyPages(vide, [0])
  doc.addPage(p)
  retirerDernierePage(doc)
  assert.equal((await ouvrirPdf(await enregistrerPdf(doc))).getPageCount(), 2)
})

test('figer : les réponses entrent dans la page, le formulaire disparaît', async () => {
  const doc = await ouvrirPdf(await formulaire()), f = doc.getForm()
  f.getTextField('nom').setText('Camille')
  f.getCheckBox('accord').check()
  f.updateFieldAppearances()
  assert.deepEqual(reponsesADessiner(doc), [], 'tout a déjà son dessin')
  aplatir(doc)
  const relu = await ouvrirPdf(await enregistrerPdf(doc))
  assert.equal(relu.catalog.lookup(N('AcroForm')), undefined)
  assert.equal(relu.getPage(0).node.Annots()?.size() ?? 0, 0)
  assert.match(texteDe(doc, 0), /\/Etabli\S* Do/)
})

test('une réponse que le fichier ne sait pas dessiner est signalée, avec sa place', async () => {
  const doc = await ouvrirPdf(await formulaire({ demander: true })), f = doc.getForm()
  for (const nom of ['nom', 'accord']) for (const w of f.getField(nom).acroField.getWidgets()) w.dict.delete(N('AP'))
  f.getTextField('nom').acroField.dict.set(N('V'), PDFHexString.fromText('Łukasz'))
  f.getCheckBox('accord').acroField.getWidgets()[0].dict.set(N('AS'), N('Yes'))
  const r = reponsesADessiner(doc)
  assert.deepEqual(r.map((x) => [x.page, x.texte, x.croix ?? false, x.rect.slice(0, 2).map(Math.round)]), [[0, 'Łukasz', false, [200, 712]], [0, '×', true, [200, 600]]])
})

test('ce qu’on pose tombe au même point, même sur une page tournée ou recadrée', async () => {
  // Un point à 100, 50 du coin haut gauche de la page telle qu'on la voit.
  for (const [tour, attendu] of [[0, [120, 710]], [90, [70, 130]]]) {
    const doc = await PDFDocument.create(), p = doc.addPage([600, 800])
    p.setCropBox(20, 30, 560, 730)
    tournerPage(p, tour)
    // Les matrices de PDF.js pour cette page : de la page vers l'écran.
    const versEcran = tour ? [0, 1, 1, 0, -30, -20] : [1, 0, 0, -1, -20, 760]
    const [l, h] = tour ? [730, 560] : [560, 730]
    const couches = await PDFDocument.create()
    couches.addPage([l, h]).drawText('ici', { x: 100, y: h - 50, size: 10 })
    await poserCouches(doc, await couches.save(), [{ page: 0, couche: 0, l, h, vue: versEcran }])
    const m = [...ordres(new TextEncoder().encode(texteDe(doc, 0)))].find(([o]) => o === 'cm')[1]
    const place = multiplier([1, 0, 0, 1, 100, h - 50], m).slice(4).map(Math.round)
    assert.deepEqual(place, attendu, `${tour}°`)
  }
  const m = [2, 1, -1, 3, 40, 50]
  assert.deepEqual(multiplier(m, inverser(m)).map((x) => Math.round(x * 1e9) / 1e9 + 0), [1, 0, 0, 1, 0, 0])
})

test('un calque masqué le reste', async () => {
  const doc = await PDFDocument.create(), p = doc.addPage([300, 300]), c = doc.context
  const [a, b] = ['Visible', 'Masqué'].map((nom) => c.register(c.obj({ Type: 'OCG', Name: PDFHexString.fromText(nom) })))
  p.node.set(N('Resources'), c.obj({ Properties: { M0: a, M1: b } }))
  poserCalques(doc, [[{ nom: 'Visible', visible: true }, { nom: 'Masqué', visible: false }]])
  const D = doc.catalog.lookup(N('OCProperties')).lookup(N('D'))
  assert.deepEqual([D.lookup(N('OFF')).size(), D.lookup(N('OFF')).get(0).toString()], [1, b.toString()])
})

// ---------- les images ----------
const morceau = (marque, corps) => Buffer.concat([Buffer.from([0xff, marque]), Buffer.from([(corps.length + 2) >> 8, (corps.length + 2) & 255]), corps])
/** Une photo inventée : une taille, un sens de prise de vue, et un lieu. */
function photo(l, h, sens) {
  const tiff = Buffer.alloc(40)
  tiff.write('II*\0', 0, 'latin1'); tiff.writeUInt32LE(8, 4); tiff.writeUInt16LE(1, 8); tiff.writeUInt16LE(0x112, 10); tiff.writeUInt16LE(3, 12); tiff.writeUInt32LE(1, 14); tiff.writeUInt16LE(sens, 18)
  const sof = Buffer.from([8, h >> 8, h & 255, l >> 8, l & 255, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0])
  return new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xd8]), morceau(0xe0, Buffer.concat([Buffer.from('JFIF\0'), Buffer.from([1, 1, 0, 0, 1, 0, 1, 0, 0])])), morceau(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff, Buffer.from('GPS 45.7N')])), morceau(0xfe, Buffer.from('appareil de Camille')), morceau(0xc0, sof), Buffer.from([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9])]))
}

test('une photo est remise droite, et perd le lieu de la prise de vue', async () => {
  const p = photo(400, 300, 6), lue = lireJpeg(p)
  assert.equal(lue.sens, 6)
  const propre = Buffer.from(lue.octets).toString('latin1')
  assert.ok(!/GPS|Exif|Camille/.test(propre))
  assert.ok(propre.includes('JFIF'))
  const doc = await PDFDocument.create(), page = await ajouterImage(doc, p, 'image/jpeg')
  assert.ok(page.getHeight() > page.getWidth(), 'prise téléphone debout : la page est debout')
  const [{ l, h }] = mesurerImages(doc).values()
  assert.ok(Math.abs(l / h - 400 / 300) < 0.01, 'ses proportions restent')
})

test('le recto et le verso tiennent sur une feuille, l’un sous l’autre', async () => {
  const doc = await PDFDocument.create()
  for (let i = 0; i < 2; i++) await ajouterImage(doc, photo(800, 500, 1), 'image/jpeg')
  const r = await ouvrirPdf(await planche(await doc.save()))
  assert.deepEqual([r.getPageCount(), r.getPage(0).getSize()], [1, { width: 595.28, height: 841.89 }])
  const places = [...ordres(new TextEncoder().encode(texteDe(r, 0)))].filter(([o]) => o === 'cm').map(([, d]) => d[5])
  assert.equal(places.length, 2)
  assert.ok(places[0] - places[1] > 200, `${places}`)
})

test('les images préparées avant leur compression se relisent, dans les cinq façons', () => {
  const l = 5, brut = Uint8Array.from({ length: 6 * l * 3 }, (_, i) => (i * 37 + (i >> 3)) & 255), ligne = l * 3, morceaux = []
  for (let y = 0; y < 6; y++) {
    const sorte = y % 5, r = [sorte]
    for (let x = 0; x < ligne; x++) {
      const v = brut[y * ligne + x], a = x >= 3 ? brut[y * ligne + x - 3] : 0, b = y ? brut[(y - 1) * ligne + x] : 0, c = x >= 3 && y ? brut[(y - 1) * ligne + x - 3] : 0
      const q = a + b - c, [pa, pb, pc] = [a, b, c].map((k) => Math.abs(q - k)), pv = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      r.push((v - [0, a, b, (a + b) >> 1, pv][sorte]) & 255)
    }
    morceaux.push(Uint8Array.from(r))
  }
  assert.deepEqual(sansPredicteur(reunir(morceaux), { predicteur: 15, composantes: 3, bits: 8, colonnes: l }), brut)
})

test('la taille des images est celle où elles sont dessinées, même dans un dessin', async () => {
  const doc = await PDFDocument.create(), c = doc.context, p = doc.addPage([600, 800])
  const image = c.register(c.stream(deflateSync(Buffer.alloc(12)), { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 2, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'FlateDecode' }))
  const dessin = c.register(c.stream('q 50 0 0 40 0 0 cm /I Do Q', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 50, 40], Resources: { XObject: { I: image } } }))
  p.node.set(N('Resources'), c.obj({ XObject: { F: dessin } }))
  p.node.set(N('Contents'), c.register(c.stream('% un commentaire (avec Do)\nq 2 0 0 3 10 10 cm /F Do Q (texte \\) /F Do) Tj')))
  const [x] = mesurerImages(doc).values()
  assert.deepEqual([x.l, x.h], [100, 120])
})

// ---------- dans le dossier ----------
const neuve = () => { const d = new Dossier(dossierJetable()), jetes = []; return { d, jetes, b: new Bibliotheque(d, async (c) => { jetes.push(c); rmSync(c, { recursive: true }) }) } }
const garder = async (b, texte) => { const o = await pages([texte]); return { ...source(texte, 1), cle: (await b.sources.garder(o)).cle } }

test('les pages apportées sont gardées une fois, et partent avec le dernier PDF qui les emploie', async () => {
  const { d, jetes, b } = neuve(), s = await garder(b, 'carte')
  const contenu = (nom) => { const S = normaliser({ nom }); ajouterSource(S, s); return { ...resume(S), donnees: S } }
  const un = await b.creer('pdf', contenu('Un')), deux = await b.dupliquer(un.id, 'Deux')
  assert.equal((await b.lire(deux.id)).donnees.sources[0].cle, s.cle)
  assert.equal((await b.sources.garder(await pages(['carte']))).cle, s.cle, 'le même fichier : la même copie')
  await b.ajouterPdf(un.id, await pages(['fini']), 'Un')
  assert.equal((await b.lister()).find((x) => x.id === un.id).pdf.nom, 'Un.pdf')
  await b.supprimer(un.id)
  assert.ok(existsSync(b.sources.chemin(s.cle)), 'l’autre PDF s’en sert encore')
  assert.ok(!existsSync(d.chemin('.historique', un.id)), 'ses versions gardées partent')
  await b.supprimer(deux.id)
  assert.deepEqual([readdirSync(d.chemin('PDF', '.sources')), readdirSync(d.chemin('PDF'))], [[], ['.sources']])
  assert.ok(jetes.some((c) => c.endsWith(`${s.cle}.pdf`)), 'à la corbeille, pas effacée')
})

test('un fichier retiré ne reste pas dans un coin ; celui qu’on enregistre à l’instant, si', async () => {
  const { b } = neuve(), s = await garder(b, 'retiré')
  await b.rangerSources({ age: 60000 })
  assert.ok(existsSync(b.sources.chemin(s.cle)))
  await b.rangerSources()
  assert.ok(!existsSync(b.sources.chemin(s.cle)))
  assert.throws(() => b.sources.chemin(join('..', 'ailleurs')), /pas dans le dossier/)
})
