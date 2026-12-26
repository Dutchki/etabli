import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { MINUTE, Presence, Travail } from '../principal/coffre/presence.js'

// Qui dit que la personne est là ? Le processus principal, sur ce qu'il voit lui-même. Le temps, ici, passe quand on le dit.
const vrai = Date.now
let maintenant = 1e12
before(() => { Date.now = () => maintenant })
after(() => { Date.now = vrai })
const passer = (minutes) => { maintenant += minutes * MINUTE }
const fixe = { x: 10, y: 10 }

test('sans rien, le coffre se verrouille au bout du délai choisi', () => {
  const p = new Presence()
  passer(5)
  assert.equal(p.partie(5), 0)
  passer(0.1)
  assert.deepEqual([p.partie(5), p.partie(30)], [5, 0])
  p.evenement('mouseDown')
  assert.equal(p.partie(5), 0)
})

test('ce qu’une page annonce compte, un quart d’heure au plus après le dernier vrai geste', () => {
  const p = new Presence(), tenir = (minutes) => { for (let i = 0; i < minutes * 6; i++) { p.annonce(); if (p.partie(5)) return p.partie(5); passer(1 / 6) } return p.partie(5) }
  assert.equal(tenir(14.9), 0)
  assert.equal(tenir(2), 15, 'un document piégé qui annonce sans cesse ne tient pas le coffre ouvert')
  // Un défilement renvoyé par un cadre n'est pas un geste ; une touche en est un.
  p.evenement('gestureScrollBegin')
  assert.equal(p.partie(5), 15)
  p.evenement('rawKeyDown')
  assert.equal(tenir(14.9), 0)
  // Un délai plus long que le quart d'heure est respecté.
  passer(0.2)
  assert.deepEqual([p.partie(30), p.partie(5)], [0, 15])
})

test('un long travail garde le coffre ouvert tant qu’il avance, et pas s’il reste sur place', () => {
  const p = new Presence(), t = new Travail(true), suivre = (minutes) => { for (let i = 0; i < minutes * 6; i++) { if (t.dit() === 'long') p.geste(); if (p.partie(5)) return i / 6; passer(1 / 6) } return minutes }
  for (let i = 0; i < 12; i++) { t.avance(); assert.equal(suivre(5), 5, 'une heure de travail, un document après l’autre') }
  const tenu = suivre(60)
  assert.ok(tenu > 9 && tenu < 16, `arrêté : verrouillé au bout de ${tenu} minutes`)
  assert.equal(new Travail().dit(), 'occupe')
})

test('le curseur et l’inactivité du système disent aussi qu’elle est là, si la fenêtre du coffre a la main', () => {
  const p = new Presence(), voir = (s) => { p.annonce(); p.systeme({ devant: true, curseur: fixe, oisif: 0, ...s }); return p.partie(5) }
  voir({})
  passer(16)
  assert.equal(voir({}), 15, 'un système qui répond toujours zéro n’est pas cru')
  assert.equal(voir({ curseur: { x: 11, y: 10 }, devant: false }), 15, 'elle travaille ailleurs')
  assert.equal(voir({ curseur: { x: 12, y: 10 } }), 0, 'la souris bouge ici')
  passer(16)
  assert.equal(voir({ curseur: { x: 12, y: 10 }, oisif: 900 }), 15)
  assert.equal(voir({ curseur: { x: 12, y: 10 }, oisif: 1 }), 0, 'il a su dire qu’elle n’était pas là : on le croit quand il dit qu’elle est revenue')
})
