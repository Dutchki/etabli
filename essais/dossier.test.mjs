import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, readdirSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { Dossier, cheminLibre, ecrireFichier, ecrireJSON, lireJSON, nomSur } from '../principal/dossier.js'
import { dossierJetable } from './exemples.mjs'

test('un nom de fichier passe partout', () => {
  assert.equal(nomSur('Relance : dossier n° 12/B ?'), 'Relance dossier n° 12 B')
  assert.equal(nomSur('../../etc/passwd'), 'etc passwd')
  assert.equal(nomSur('.caché'), 'caché')
  assert.equal(nomSur('   '), 'Sans titre')
  assert.equal(nomSur('fin.  '), 'fin')
  assert.ok(nomSur('é'.repeat(300)).length <= 110)
})

test('écrire remplace d’un coup, et ne laisse rien derrière', async () => {
  const d = dossierJetable(), f = join(d, 'sous', 'x.json')
  await Promise.all(Array.from({ length: 20 }, (_, i) => ecrireJSON(f, { i })))
  assert.deepEqual(await lireJSON(f), { i: 19 })
  assert.deepEqual(readdirSync(join(d, 'sous')), ['x.json'])
})

test('un fichier abîmé est signalé, jamais pris pour un vide', async () => {
  const d = dossierJetable()
  writeFileSync(join(d, 'x.json'), '{"a": 1')
  await assert.rejects(lireJSON(join(d, 'x.json')), /abîmé/)
  assert.equal(await lireJSON(join(d, 'absent.json')), null)
})

test('un nom déjà pris reçoit un numéro', async () => {
  const d = dossierJetable()
  await ecrireFichier(join(d, 'Lettre.pdf'), 'a')
  assert.equal(await cheminLibre(d, 'Lettre', '.pdf'), join(d, 'Lettre (2).pdf'))
  assert.equal(await cheminLibre(d, 'Lettre', '.pdf', join(d, 'Lettre.pdf')), join(d, 'Lettre.pdf'))
})

test('une copie par jour, et les plus vieilles s’effacent', async () => {
  const d = new Dossier(dossierJetable()), f = d.chemin('x.json')
  assert.equal(await d.garderCopie(f, 'x'), null)
  await ecrireJSON(f, { v: 1 })
  const copie = await d.garderCopie(f, 'x')
  assert.deepEqual(JSON.parse(readFileSync(copie)), { v: 1 })
  assert.equal(await d.garderCopie(f, 'x'), null, 'pas deux le même jour')
  const hier = new Date(Date.now() - 25 * 3600e3)
  utimesSync(copie, hier, hier)
  assert.ok(await d.garderCopie(f, 'x'))
  for (let i = 0; i < 5; i++) await d.garderCopie(f, 'x', { toujours: true, garder: 3 })
  assert.equal(readdirSync(d.chemin('.historique', 'x')).length, 3)
})

test('une seule écriture à la fois, et un verrou oublié ne bloque pas', async () => {
  const d = new Dossier(dossierJetable()), autre = new Dossier(d.racine), verrou = d.chemin('.historique', '.verrou')
  let dedans = 0
  const action = async () => { assert.equal(++dedans, 1); await new Promise((ok) => { setTimeout(ok, 2) }); dedans-- }
  await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? d : autre).seul(action)))
  await assert.rejects(d.seul(async () => { throw new Error('raté') }), /raté/)
  assert.equal(existsSync(verrou), false, 'rien ne reste après une erreur')
  mkdirSync(d.chemin('.historique'), { recursive: true })
  writeFileSync(verrou, '')
  utimesSync(verrou, new Date(Date.now() - 60000), new Date(Date.now() - 60000))
  assert.equal(await d.seul(async () => 'passé'), 'passé')
})
