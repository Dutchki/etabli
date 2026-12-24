import assert from 'node:assert/strict'
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { test } from 'node:test'
import { Dossier } from '../principal/dossier.js'
import { Pages } from '../principal/pages.js'
import { derniereVersion, plusRecente } from '../principal/maj.js'
import { servirInterface } from '../principal/protocole.js'
import { dossierJetable, page } from './exemples.mjs'

const neuves = () => { const d = new Dossier(dossierJetable()); return { d, p: new Pages(d, async (c) => rmSync(c, { recursive: true })) } }
const B = (t) => Buffer.from(t)

test('une nouvelle version prend la place, la précédente reste, et on y revient', async () => {
  const { p } = neuves()
  const a = await p.ajouter(B(page('Quiz', 1)), { nom: 'quiz.html', date: new Date('2026-10-01') })
  assert.equal(a.id, 'quiz')
  assert.equal((await p.remplacer('quiz', B(page('Quiz', 1)), {})).identique, true)
  await p.remplacer('quiz', B(page('Quiz', 2)), { nom: 'quiz(1).html', date: new Date('2026-11-01') })
  assert.match(String(await p.html('quiz')), /Version 2/)
  const { versions } = await p.lire('quiz')
  assert.equal(versions.length, 1)
  await p.reprendre('quiz', versions[0].fichier)
  assert.match(String(await p.html('quiz')), /Version 1/)
  assert.equal((await p.lire('quiz')).versions.length, 1, 'l’autre est gardée à son tour')
})

test('deux pages du même titre sont la même page ; sinon, deux dossiers', async () => {
  const { p } = neuves()
  await p.ajouter(B(page('Quiz : réseaux')), {})
  assert.equal((await p.jumelle('quiz réseaux')).id, 'quiz-reseaux')
  assert.equal(await p.jumelle('Quiz'), null)
  assert.equal((await p.ajouter(B(page('Quiz : réseaux')), {})).id, 'quiz-reseaux-2')
  assert.equal((await p.ajouter(B('<html></html>'), { nom: 'sans titre.html' })).titre, 'sans titre')
})

test('ses fichiers portent son titre, et le suivent quand on la renomme', async () => {
  const { d, p } = neuves()
  const { id } = await p.ajouter(B(page('Notes / 2026')), {})
  writeFileSync(p.placePourFichier('Notes / 2026', 'export: a', '.csv'), 'a')
  assert.match(p.placePourFichier('Notes / 2026', 'export: a', '.csv'), /export a \(2\)\.csv$/)
  await p.renommer(id, 'Carnet')
  assert.deepEqual(readdirSync(d.chemin('Fichiers')), ['Carnet'])
  assert.equal((await p.fichiers('Carnet')).length, 1)
  await p.supprimer(id)
  assert.ok(existsSync(d.chemin('Fichiers', 'Carnet')), 'les fichiers produits restent')
  assert.deepEqual(await p.lister(), [])
})

test('ses données sont gardées, et rien d’autre ne s’écrit', async () => {
  const { d, p } = neuves()
  const { id } = await p.ajouter(B(page()), {})
  await p.garder(id, '{}')
  assert.equal(await p.donnees(id), null, 'pas de fichier pour rien')
  await p.garder(id, '{"n":"3"}')
  assert.deepEqual(await p.donnees(id), { n: '3' })
  await assert.rejects(p.garder('../../ailleurs', '{"n":1}'), /n’existe pas/)
  await assert.rejects(p.garder(id, 'pas du json'))
  assert.ok(!existsSync(d.chemin('..', 'ailleurs')))
})

test('l’interface ne sert que l’interface', async () => {
  const lire = async (u) => (await servirInterface(new Request(u))).status
  assert.equal(await lire('etabli://app/index.html'), 200)
  for (const u of ['etabli://app/../package.json', 'etabli://app/%2e%2e/package.json', 'etabli://app/..%2fprincipal/index.js', 'etabli://autre/index.html', 'etabli://app/', 'etabli://app/%E0%A4%A']) assert.equal(await lire(u), 404, u)
  assert.match((await servirInterface(new Request('etabli://app/index.html'))).headers.get('content-security-policy'), /default-src 'none'/)
})

test('la mise à jour : une version plus récente, ou rien', async () => {
  const site = (corps, ok = true) => async () => ({ ok, json: async () => corps })
  assert.deepEqual(await derniereVersion(site({ version: '2026.12.25.0800', apt: true })), { version: '2026.12.25.0800', commande: 'sudo apt update && sudo apt install --only-upgrade etabli' })
  assert.match((await derniereVersion(site({ version: '2026.12.25.0800' }))).commande, /^wget .*etabli\.deb && sudo apt install/)
  assert.equal(await derniereVersion(site({ version: '<script>' })), null)
  assert.equal(await derniereVersion(site({}, false)), null)
  assert.equal(await derniereVersion(async () => { throw new Error('hors connexion') }), null)
  assert.ok(plusRecente('2026.12.25.0800', '2026.12.24.2359'))
  assert.ok(!plusRecente('2026.12.24.2359', '2026.12.24.2359'))
  assert.ok(!plusRecente('2026.12.25.0800', 'dev'))
})
