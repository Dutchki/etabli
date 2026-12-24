import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fusionner } from '../interface/commun/fusion.js'

test('ce qui n’a changé que d’un côté est repris', () => {
  const base = { objet: 'Stage', corps: 'Un.', ville: 'Lyon' }
  assert.deepEqual(fusionner(base, { ...base, objet: 'Demande de stage' }, { ...base, corps: 'Un. Deux.' }), { objet: 'Demande de stage', corps: 'Un. Deux.', ville: 'Lyon' })
  assert.deepEqual(fusionner(base, base, { objet: 'Stage', corps: 'Un.' }), { objet: 'Stage', corps: 'Un.' }, 'une case enlevée là-bas')
  assert.equal(fusionner('a', 'ici', 'là'), 'ici', 'le même texte changé des deux côtés : l’écran l’emporte')
})

test('des fiches se réunissent une par une', () => {
  const f = (id, x = {}) => ({ id, statut: 'envoyee', historique: [{ t: 'envoi' }], ...x })
  const base = [f('a'), f('b'), f('c')]
  const ici = [f('a', { statut: 'relancee' }), f('b'), f('n')] // « c » supprimée, « n » ajoutée
  const la = [f('a', { historique: [{ t: 'envoi' }, { t: 'appel' }] }), f('b', { statut: 'echange' }), f('c'), f('m')]
  assert.deepEqual(fusionner(base, ici, la), [f('a', { statut: 'relancee', historique: [{ t: 'envoi' }, { t: 'appel' }] }), f('b', { statut: 'echange' }), f('n'), f('m')])
  assert.deepEqual(fusionner(base, [f('b')], [f('a', { statut: 'echange' }), f('b'), f('c')]).map((x) => x.id), ['b', 'a'], 'supprimée ici mais changée là-bas : gardée')
})

test('deux ajouts au même historique restent tous les deux', () => {
  const e = (t) => ({ date: '2026-12-24', texte: t })
  assert.deepEqual(fusionner([e('1')], [e('1'), e('ici')], [e('1'), e('là')]), [e('1'), e('ici'), e('là')])
  assert.deepEqual(fusionner([e('1'), e('2')], [e('1'), e('2'), e('ici')], [e('2')]), [e('2'), e('ici')], 'un retrait là-bas, un ajout ici')
})

test('des lignes changées chacune de leur côté gardent leur ordre', () => {
  const base = [{ poste: 'A', details: '' }, { poste: 'B', details: '' }, { poste: 'C', details: '' }]
  const ici = structuredClone(base), la = structuredClone(base)
  ici[0].details = 'ici'
  la[1].details = 'là'
  assert.deepEqual(fusionner(base, ici, la).map((x) => x.poste + x.details), ['Aici', 'Blà', 'C'])
})
