import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deplacer, disposer, enChoix, valider } from '../interface/accueil/disposition.js'

const tous = ['courriers', 'cv', 'pdf', 'a-faire'].map((id) => ({ id, titre: id, large: id === 'a-faire' ? 2 : 1 }))
const ordre = (l) => l.map((x) => `${x.id} ${x.large}`).join(', ')

test('sans choix, tout est sur l’accueil ; avec un choix, seulement lui, dans son ordre', () => {
  assert.equal(ordre(disposer(tous, null)), 'courriers 1, cv 1, pdf 1, a-faire 2')
  assert.equal(ordre(disposer(tous, [{ id: 'a-faire', large: 4 }, { id: 'cv', large: 1 }])), 'a-faire 4, cv 1')
  assert.deepEqual(disposer(tous, []), [], 'un accueil vide est un choix')
})

test('une page supprimée, un doublon ou une largeur inconnue ne cassent rien', () => {
  assert.equal(ordre(disposer(tous, [{ id: 'page:partie', large: 1 }, { id: 'cv', large: 3 }, { id: 'cv', large: 1 }])), 'cv 1')
  assert.deepEqual(valider([{ id: 'cv', large: 9 }, { id: 'cv', large: 2 }, null, { large: 1 }]), [{ id: 'cv', large: 1 }])
  assert.equal(valider('n’importe quoi'), null)
})

test('déplacer un élément garde les autres dans l’ordre', () => {
  const l = enChoix(tous)
  assert.equal(ordre(deplacer(l, 'a-faire', 'cv')), 'courriers 1, a-faire 2, cv 1, pdf 1')
  assert.equal(ordre(deplacer(l, 'courriers', null)), 'cv 1, pdf 1, a-faire 2, courriers 1')
  assert.equal(deplacer(l, 'cv', 'cv'), l)
})
