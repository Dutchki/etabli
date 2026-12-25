import assert from 'node:assert/strict'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { deviner, genreDuDossier } from '../interface/coffre/genres.js'
import { connu, nomsDe, parDossier } from '../interface/commun/dossiers.js'
import { dossierDuDocument, dossierDuFichier, renommer, valider } from '../interface/documents/rangement.js'
import { Coffre } from '../principal/coffre/coffre.js'
import { Dossier } from '../principal/dossier.js'
import { Rangement } from '../principal/rangement.js'
import { dossierJetable } from './exemples.mjs'

test('les dossiers par ordre alphabétique, ce qui n’en a pas à la fin, et l’ordre de la liste dans chacun', () => {
  const l = [['c', 'Zoo'], ['a', ''], ['b', 'Été 10'], ['d', 'Zoo'], ['e', 'Été 9'], ['f', undefined]].map(([id, dossier]) => ({ id, dossier }))
  assert.deepEqual(parDossier(l).map((g) => [g.nom, g.contenu.map((x) => x.id).join('')]), [['Été 9', 'e'], ['Été 10', 'b'], ['Zoo', 'cd'], ['', 'af']])
  assert.deepEqual(nomsDe(l), ['Été 9', 'Été 10', 'Zoo'])
  assert.deepEqual([connu(' ETE 9', nomsDe(l)), connu('Canada', nomsDe(l))], ['Été 9', 'Canada'])
})

test('un document se range où on l’a mis ; sinon, avec sa candidature ; un fichier, avec sa page', () => {
  const orgs = new Map([['a', 'Fabrique du Rhône']]), r = valider({ documents: { x: 'Canada', sorti: '' }, candidatures: { b: 'Stage' }, groupes: { Quiz: 'Cours' }, fichiers: { 'Quiz/1.json': 'Archives' }, autre: 1 })
  const doc = (id, candidature) => dossierDuDocument({ id, candidature }, r, orgs)
  assert.deepEqual([doc('x', 'a'), doc('sorti', 'a'), doc('y', 'a'), doc('y', 'b'), doc('y', 'partie'), doc('y')], ['Canada', '', 'Fabrique du Rhône', 'Stage', '', ''])
  assert.deepEqual(['Quiz/1.json', 'Quiz/2.json', 'Autre/3.csv'].map((relatif) => dossierDuFichier({ relatif, groupe: relatif.split('/')[0] }, r)), ['Archives', 'Cours', 'Autre'])
  // Renommer tout un dossier : ce qui s'y rangeait seul change à la source, une fois.
  assert.deepEqual(renommer([{ doc: { id: 'x', candidature: 'a' } }, { doc: { id: 'y', candidature: 'a' } }, { doc: { id: 'z', candidature: 'a' } }, { fichier: { relatif: 'Quiz/1.json', groupe: 'Quiz' } }, { fichier: { relatif: 'Quiz/2.json', groupe: 'Quiz' } }], 'Neuf', r),
    [{ sorte: 'documents', id: 'x', nom: 'Neuf' }, { sorte: 'candidatures', id: 'a', nom: 'Neuf' }, { sorte: 'fichiers', id: 'Quiz/1.json', nom: 'Neuf' }, { sorte: 'groupes', id: 'Quiz', nom: 'Neuf' }])
})

test('ranger s’écrit d’un coup, se défait, et n’écrase jamais un fichier abîmé', async () => {
  const d = new Dossier(dossierJetable()), r = new Rangement(d), un = (id, nom) => ({ sorte: 'documents', id, nom })
  assert.deepEqual(await r.lire(), { documents: {}, candidatures: {}, fichiers: {}, groupes: {} })
  await Promise.all([...Array(20).keys()].map((i) => r.ranger([un(`d${i}`, `Dossier ${i % 3}`)])))
  assert.equal(Object.keys((await r.lire()).documents).length, 20, 'aucun ne s’est perdu')
  const avant = await r.ranger([un('d0', '  Au \n propre '), un('neuf', 'Canada'), { sorte: 'inconnue', id: 'x', nom: 'y' }, un('__proto__', 'x')])
  assert.deepEqual(avant, [un('d0', 'Dossier 0'), un('neuf', null)])
  assert.deepEqual([(await r.lire()).documents.d0, (await r.lire()).documents.neuf], ['Au propre', 'Canada'])
  await r.ranger(avant)
  assert.deepEqual([(await r.lire()).documents.d0, 'neuf' in (await r.lire()).documents], ['Dossier 0', false])
  assert.ok(readdirSync(d.chemin('.historique', 'dossiers')).length, 'celui d’avant est gardé')
  writeFileSync(d.chemin('dossiers.json'), '{ abîmé')
  assert.deepEqual((await r.lire()).documents, {}, 'les documents se voient quand même')
  await assert.rejects(r.ranger([un('d1', 'x')]), /abîmé/)
  assert.equal(readFileSync(d.chemin('dossiers.json'), 'utf8'), '{ abîmé')
})

test('le type d’un papier se devine à son nom, à son dossier, ou à ses mots ; dans le doute, rien', () => {
  const attendus = {
    identite: ['Passeport.pdf', 'CNI recto-verso.pdf', 'CARTE_IDENTITÉ.jpg', 'Permis de conduire.pdf', 'titre-de-sejour.pdf', 'Extrait de naissance n°12.pdf', 'Photo d’identité.jpg'],
    travail: ['Bulletin de paie 2024-03.pdf', 'Contrat de travail CDI.pdf', 'Certificat de travail.pdf', 'CV Camille.pdf', 'Convention de stage.pdf'], etudes: ['Diplôme bac.pdf', 'Relevé de notes L1.pdf', 'Certificat de scolarité.pdf'],
    logement: ['Bail.pdf', 'Quittance loyer janvier.pdf', 'Attestation assurance habitation.pdf', 'justificatif de domicile.pdf'], banque: ['RIB.pdf', 'Relevé de compte 03-2024.pdf', 'Avis d’imposition 2025.pdf', 'Livret A.pdf'],
    sante: ['Ordonnance.pdf', 'Attestation Carte Vitale.pdf', 'Certificat médical.pdf'], vehicule: ['Carte grise.pdf', 'Assurance auto.pdf', 'Contrôle technique.pdf'], famille: ['Livret de famille.pdf'], codes: ['Codes de la banque.txt', 'Mots de passe.txt'],
    '': ['IMG_20240101.jpg', 'scan0001.pdf', 'spinning.txt', 'Accident.pdf', 'notice machine.pdf', 'sans nom'],
  }
  for (const [genre, noms] of Object.entries(attendus)) for (const nom of noms) assert.equal(deviner({ nom }), genre, nom)
  assert.equal(deviner({ nom: 'scan.pdf', dossier: 'santé' }), 'sante')
  assert.equal(genreDuDossier('Canada'), '')
  assert.equal(deviner({ nom: 'scan.pdf', texte: 'salaire brut cotisations employeur total' }), 'travail')
  assert.equal(deviner({ nom: 'scan.pdf', texte: 'salaire net compte virement' }), '', 'trop peu, ou autant pour deux')
})

test('le coffre range plusieurs documents en une écriture, et ce qui était une pièce d’identité le reste', async () => {
  const racine = join(dossierJetable('coffre'), 'Coffre'), PHRASE = 'homard-festival-nuisible-frontal-calomnie-ruser-recolter-barque', c = new Coffre(racine, { travail: 10 })
  await c.creer(PHRASE)
  const mettre = async (nom, champs = {}) => (await c.ajouter({ nom, octets: Buffer.from(nom), ...champs })).id
  const a = await mettre('scan1.pdf', { dossier: 'Identité' }), b = await mettre('passeport.pdf'), x = await mettre('scan2.pdf', { genre: 'codes' }), v = c.etat().version
  const vu = () => Object.fromEntries(c.lister().map((d) => [d.nom, [d.dossier, d.genre, d.choisi]])), modifie = c.trouver(a).modifie
  assert.deepEqual(vu(), { 'scan1.pdf': ['Identité', 'identite', ''], 'passeport.pdf': ['', 'identite', ''], 'scan2.pdf': ['', 'codes', 'codes'] })
  const avant = await c.classer([a, b, x].map((id) => ({ id, dossier: 'Canada' })))
  assert.equal(c.etat().version, v + 1)
  assert.deepEqual(vu(), { 'scan1.pdf': ['Canada', 'identite', 'identite'], 'passeport.pdf': ['Canada', 'identite', ''], 'scan2.pdf': ['Canada', 'codes', 'codes'] })
  assert.equal(c.trouver(a).modifie, modifie, 'ranger n’est pas modifier')
  assert.deepEqual(c.lister({ demande: 'identite canada' }).map((d) => d.nom).sort(), ['passeport.pdf', 'scan1.pdf'], 'la recherche connaît le type')
  await c.classer(avant)
  assert.deepEqual(vu(), { 'scan1.pdf': ['Identité', 'identite', ''], 'passeport.pdf': ['', 'identite', ''], 'scan2.pdf': ['', 'codes', 'codes'] })
  await c.classer([{ id: b, genre: 'inventé' }])
  assert.equal(c.trouver(b).genre, '')
  await assert.rejects(c.classer([{ id: a, dossier: 'x' }, { id: 'absent', dossier: 'x' }]), /plus dans le coffre/)
  assert.equal(c.trouver(a).dossier, 'Identité', 'tout, ou rien')
  // Un coffre d'une version d'avant : ses fiches n'ont pas de type.
  delete c.trouver(b).genre
  await c.changer(() => {})
  const r = new Coffre(racine, { travail: 10 })
  await r.ouvrir(PHRASE)
  assert.equal(r.lister({ demande: 'passeport' })[0].genre, 'identite')
  await r.renouveler(PHRASE)
  assert.equal(r.lister({ demande: 'scan2' })[0].choisi, 'codes', 'changer la clé garde les types')
})
