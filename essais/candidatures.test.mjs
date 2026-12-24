import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Candidatures } from '../principal/candidatures.js'
import { Dossier } from '../principal/dossier.js'
import * as m from '../interface/outils/candidatures/modele.js'
import { FICHES, dossierJetable, fiche } from './exemples.mjs'

const AUJ = '2026-12-24'
const l = () => m.normaliser({ candidatures: FICHES() }).candidatures

test('les chiffres se calculent sur les fiches', () => {
  const s = m.chiffres(l(), AUJ)
  assert.deepEqual({ ...s, discussion: s.discussion.length, entretiens: s.entretiens.length }, { contactees: 3, recentes: 2, relances: 0, relancees: 0, reponses: 2, refus: 1, discussion: 1, entretiens: 0, sansReponse: 1, vieilles: 0, retard: 1 })
})

test('à faire : aujourd’hui, en retard, à venir, sans date ; jamais une fiche close', () => {
  const g = m.aFaire([...l(), fiche('e', 'Close', { statut: 'acceptee' })], AUJ)
  assert.deepEqual([g.jour, g.retard, g.venir, g.sans].map((x) => x.map((y) => y.c.org)), [['Atelier des Pentes'], ['Fabrique du Rhône'], [], ['Musée imaginaire']])
  assert.equal(g.total, 3)
})

test('le statut suit ce qui se passe', () => {
  const c = m.ficheVide({ org: 'X' })
  assert.equal(m.ajouterEvenement(c, { date: AUJ, type: 'envoi', texte: '' }), 'envoyee')
  assert.equal(c.envoi, AUJ)
  assert.equal(m.ajouterEvenement(c, { date: AUJ, type: 'appel', texte: '' }), 'relancee')
  assert.equal(m.ajouterEvenement(c, { date: AUJ, type: 'note', texte: '' }), null)
  assert.equal(m.ajouterEvenement(c, { date: AUJ, type: 'reponse', texte: '' }), 'echange')
  assert.equal(m.ajouterEvenement(c, { date: AUJ, type: 'refus', texte: '' }, false), null, 'sauf si on ne le veut pas')
  assert.equal(m.ajouterEvenement(c, { date: AUJ, type: 'refus', texte: '' }), 'refusee')
})

test('les dates, comme on les écrit', () => {
  assert.equal(m.dateCourte('2026-08-01', { auj: AUJ }), '1er août')
  assert.equal(m.dateCourte('2027-01-05', { auj: AUJ }), '5 janv. 2027')
  assert.equal(m.dateJour('2026-12-24'), 'jeudi 24 décembre 2026')
  assert.equal(m.relatif('2026-12-25', AUJ), 'demain')
  assert.equal(m.plusJours('2026-12-28', 7), '2027-01-04')
  assert.equal(m.plusJours('2026-03-27', 7), '2026-04-03', 'le changement d’heure ne décale rien')
  assert.equal(m.dateCourte('pas une date'), '')
})

test('reporter : le prochain jour ouvré, après les fêtes', () => {
  assert.equal(m.prochainJourOuvre('2026-12-24'), '2027-01-05')
  assert.equal(m.prochainJourOuvre('2026-11-06'), '2026-11-09')
  assert.equal(m.prochainJourOuvre('2026-11-10'), '2026-11-11')
})

test('une adresse devient celle d’un courrier', () => {
  assert.deepEqual(m.decouperAdresse('Immeuble Exemple\n3 quai de l’Atelier\n69100 Villeurbanne'), { adresse: 'Immeuble Exemple\n3 quai de l’Atelier', cp: '69100', ville: 'Villeurbanne' })
  assert.deepEqual(m.decouperAdresse('Quelque part'), { adresse: 'Quelque part', cp: '', ville: '' })
  const c = m.versCourrier(l()[0])
  assert.deepEqual([c.dst_org, c.dst_attn, c.dst_service, c.dst_cp], ['Fabrique du Rhône', 'Jeanne DURAND', 'Directrice technique', '69100'])
})

test('un courrier retrouve sa fiche, sans deviner', () => {
  const f = l()
  assert.equal(m.ficheDe(f, 'fabrique du rhone')?.id, 'a')
  assert.equal(m.ficheDe(f, 'Studio Vaise Lyon')?.id, 'b')
  assert.equal(m.ficheDe(f, 'Studio'), f[1])
  assert.equal(m.ficheDe(f, 'Inconnue'), null)
  assert.equal(m.ficheDe([...f, fiche('f', 'Studio Vaise')], 'Studio Vaise'), null, 'deux fiches du même nom : on ne choisit pas')
})

test('un nom en capitales s’affiche comme un nom', () => {
  assert.equal(m.nomPropre('Jeanne DURAND'), 'Jeanne Durand')
  assert.equal(m.nomPropre('Marie-Noëlle ÉTIENNE-DUPRÉ'), 'Marie-Noëlle Étienne-Dupré')
  assert.equal(m.nomPropre('Éric de la TOUR'), 'Éric de la Tour')
})

test('l’état des lieux et le tableau CSV', () => {
  const etat = m.normaliser({ candidatures: FICHES(), recherche: { titre: 'T', precision: 'Six semaines' }, bilan: { difficultes: 'Peu de réponses' } })
  const t = m.texteBilan(etat, { signature: 'Camille MARTIN', champs: true, auj: AUJ })
  assert.match(t, /^État des lieux de ma recherche, au jeudi 24 décembre 2026\nCamille MARTIN · Six semaines\n/)
  assert.match(t, /• Candidatures envoyées : 3 structures/)
  assert.match(t, /Principales difficultés :\nPeu de réponses/)
  const csv = m.versCSV(etat.candidatures).split('\r\n')
  assert.equal(csv.length, 5)
  assert.ok(csv[0].startsWith('\ufeffCode;Structure'))
  assert.ok(m.versCSV([m.normaliserFiche({ org: 'A "b"; c' })]).includes('"A ""b""; c"'))
})

test('noter un envoi depuis un courrier, sans se marcher dessus', async () => {
  const c = new Candidatures(new Dossier(dossierJetable()))
  await c.ecrire({ candidatures: FICHES() })
  await Promise.all(Array.from({ length: 8 }, (_, i) => c.noterEnvoi('d', { texte: `Envoi ${i}`, date: AUJ })))
  const d = (await c.lire()).candidatures.find((x) => x.id === 'd')
  assert.equal(d.historique.length, 8)
  assert.equal(d.statut, 'envoyee')
  await assert.rejects(c.noterEnvoi('absente', { texte: '' }), /plus dans le suivi/)
  await assert.rejects(c.fichier('a', '../../fiche.json'), /plus dans le dossier/)
})
