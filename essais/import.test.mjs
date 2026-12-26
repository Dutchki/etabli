import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { Candidatures } from '../principal/candidatures.js'
import { Bibliotheque } from '../principal/documents.js'
import { Dossier } from '../principal/dossier.js'
import { Fiche } from '../principal/fiche.js'
import { analyser, ouvrir, reconnaitre } from '../principal/import.js'
import { dejaLa, importer } from '../principal/importer.js'
import { Pages } from '../principal/pages.js'
import { ouvrirZip } from '../principal/zip.js'
import { resume as resumeCourrier } from '../interface/outils/courriers/resume.js'
import { depuisTexte, normaliser, resume as resumeTexte } from '../interface/outils/textes/modele.js'
import { FICHES, ancienCV, ancienSuivi, courrier, cv, dossierJetable, page, pdf, poserFichiers, versionCV, zip } from './exemples.mjs'

const B = (t) => Buffer.from(typeof t === 'string' ? t : JSON.stringify(t))
const services = () => {
  const dossier = new Dossier(dossierJetable())
  const jeter = async () => {}
  return { dossier, bibliotheque: new Bibliotheque(dossier, jeter), candidatures: new Candidatures(dossier), pages: new Pages(dossier, jeter), fiche: new Fiche(dossier) }
}
const toutImporter = async (s, chemins) => {
  const lignes = analyser(await ouvrir(chemins), { connus: await dejaLa(s) })
  return { lignes, ...(await importer(lignes.filter((l) => l.coche), s)) }
}

test('chaque fichier est reconnu à son contenu', () => {
  const type = (nom, t) => reconnaitre(nom, B(t)).type
  assert.equal(type('n’importe quoi.html', ancienCV([versionCV('a', 'Stage')])), 'cv')
  assert.equal(type('export.json', { v: 3, versions: [versionCV('a', 'Stage')] }), 'cv')
  assert.equal(type('vieux.json', cv()), 'cv')
  assert.equal(type('x.html', ancienSuivi()), 'suivi')
  assert.equal(type('x.json', { candidatures: FICHES() }), 'suivi')
  assert.equal(type('l.json', courrier()), 'courrier')
  assert.equal(type('q.json', [{ q: 1, a: 1 }, { q: 1, a: 1 }, { q: 1, a: 1 }, { q: 1, a: 1 }]), 'banque')
  assert.equal(type('p.html', page()), 'page')
  assert.equal(type('l.html', '<!doctype html><title>Rédacteur de courriers — format français</title>'), 'outil-vide')
  assert.equal(reconnaitre('x.pdf', pdf()).type, 'pdf')
  assert.equal(type('package.json', { name: 'x' }), 'inconnu')
  assert.equal(type('cassé.json', '{'), 'inconnu')
})

test('une archive .zip s’ouvre, compressée ou non ; une archive cassée se dit', () => {
  const z = zip({ 'a.json': '{"é":1}', 'sous/b.html': '<html>' })
  assert.deepEqual(ouvrirZip(z).map((f) => [f.nom, f.octets.toString()]), [['a.json', '{"é":1}'], ['sous/b.html', '<html>']])
  assert.throws(() => ouvrirZip(Buffer.from('rien du tout, ici')), /illisible/)
})

test('tri : la plus récente version, les doubles et les anciennes à part', async () => {
  const d = dossierJetable()
  poserFichiers(d, {
    'CV.html': ancienCV([versionCV('a', 'Stage')], 1000), 'CV(1).html': ancienCV([versionCV('a', 'Stage'), versionCV('b', 'Emploi', 'it')], 3000), 'CV copie.html': ancienCV([versionCV('a', 'Stage'), versionCV('b', 'Emploi', 'it')], 3000),
    'L1.json': JSON.stringify(courrier()), 'L2.json': JSON.stringify(courrier({ corps: courrier().corps.replace('d’autres jettent', 'd’autres\njettent') })), 'vide.json': JSON.stringify(courrier({ dst_org: '', dst_attn: '', objet: '', corps: '' })),
  })
  const l = analyser(await ouvrir([d]))
  const etat = Object.fromEntries(l.map((x) => [x.nom, x.etat]))
  assert.equal(etat['CV.html'], 'ancien')
  assert.deepEqual([etat['CV(1).html'], etat['CV copie.html']].sort(), ['double', 'neuf'])
  assert.equal(etat['vide.json'], 'rien')
  assert.deepEqual([etat['L1.json'], etat['L2.json']], ['neuf', 'double'], 'on garde la copie dont les phrases ne sont pas coupées')
  assert.deepEqual(l.filter((x) => x.coche).map((x) => x.type), ['cv', 'courrier'])
})

test('tout arrive à sa place, relié, sans rien changer à l’origine', async () => {
  const d = dossierJetable(), s = services()
  poserFichiers(d, {
    'suivi.html': ancienSuivi(), 'CV.html': ancienCV([versionCV('a', 'Stage'), versionCV('b', 'Emploi', 'it')]), 'lettres.zip': zip({ 'Lettre.json': JSON.stringify(courrier()) }),
    'Lettre_Fabrique.pdf': pdf('lettre'), 'CV_ailleurs.pdf': pdf('cv'), 'outil.html': page(),
  })
  const avant = readdirSync(d).map((f) => [f, readFileSync(join(d, f), 'latin1')])
  const r = await toutImporter(s, [d])
  assert.deepEqual(r.erreurs, [])
  assert.deepEqual(r.compte, { candidatures: 4, courriers: 1, cv: 2, pages: 1, pdf: 2, documents: 0 })
  assert.deepEqual(readdirSync(d).map((f) => [f, readFileSync(join(d, f), 'latin1')]), avant)

  const docs = await s.bibliotheque.lister()
  assert.equal(docs.find((x) => x.outil === 'courriers').candidature, 'a', 'le courrier est relié à la fiche')
  assert.deepEqual(docs.filter((x) => x.outil === 'cv').map((x) => x.titre), ['Stage', 'Emploi'], 'dans l’ordre de l’ancien outil')
  const etat = await s.candidatures.lire()
  assert.equal(etat.recherche.titre, 'Suivi des candidatures de stage')
  assert.equal(etat.recherche.precision, 'Six semaines, du 3 mai au 11 juin 2027')
  assert.equal(etat.bilan.difficultes, 'Peu de réponses')
  assert.equal(etat.candidatures[0].fichiers[0].nom, 'Lettre_Fabrique.pdf', 'le PDF cité rejoint sa fiche')
  assert.ok(await s.candidatures.fichier('a', etat.candidatures[0].fichiers[0].chemin))
  assert.deepEqual(readdirSync(s.dossier.chemin('Fichiers', 'Importés')), ['CV_ailleurs.pdf'])
  const f = await s.fiche.lire()
  assert.deepEqual([f.prenom, f.nom, f.cp, f.github], ['Camille', 'MARTIN', '69000', 'github.com/exemple'])
  assert.equal((await s.pages.lister())[0].id, 'petit-outil-essai')

  const encore = await toutImporter(s, [d])
  assert.deepEqual(encore.lignes.filter((l) => l.coche), [], 'une deuxième fois : tout est déjà là')
})

test('un document d’Établi, repris d’un autre dossier, garde son genre, son titre et son nom de fichier', async () => {
  const d = dossierJetable(), s = services(), autre = services()
  const T = normaliser({ nom: 'Notes de lecture', blocs: depuisTexte('# Chapitre un\n\nCe qu’il faut retenir.') }), S = courrier()
  const textes = await autre.bibliotheque.creer('textes', { ...resumeTexte(T), donnees: T }), lettre = await autre.bibliotheque.creer('courriers', { ...resumeCourrier(S), donnees: S })
  poserFichiers(d, Object.fromEntries([textes, lettre].map((x, i) => [`${i}.json`, JSON.stringify(x)])))
  const r = await toutImporter(s, [d]), noms = async (x) => (await x.bibliotheque.lister()).map((y) => [y.outil, y.titre, y.sousTitre, y.fichier]).sort()
  assert.deepEqual([r.erreurs, r.compte.documents], [[], 2])
  assert.deepEqual(await noms(s), await noms(autre))
})

test('un vieux suivi n’écrase pas un suivi plus récent', async () => {
  const s = services(), d = dossierJetable(), e = dossierJetable()
  poserFichiers(d, { 'suivi.html': ancienSuivi() })
  await toutImporter(s, [d])
  await s.candidatures.modifier((etat) => { etat.candidatures[0].notes = 'Écrit dans Établi' })
  poserFichiers(e, { 'vieux.json': JSON.stringify({ savedAt: '2026-10-01T00:00:00Z', candidatures: [{ ...FICHES()[0], notes: 'Vieux' }, { ...FICHES()[1], id: 'z', org: 'Oubliée' }] }) })
  const r = await toutImporter(s, [e])
  const { candidatures } = await s.candidatures.lire()
  assert.equal(candidatures.find((c) => c.id === 'a').notes, 'Écrit dans Établi')
  assert.ok(candidatures.some((c) => c.org === 'Oubliée'), 'la fiche absente s’ajoute')
  assert.equal(r.compte.candidatures, 1)
})
