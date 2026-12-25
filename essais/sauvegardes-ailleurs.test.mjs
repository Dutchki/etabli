import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { userInfo } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { resumer } from '../principal/sauvegardes/passage.js'
import { Proton } from '../principal/sauvegardes/proton.js'
import { enCsv } from '../principal/sauvegardes/restic.js'
import { Retrouver } from '../principal/sauvegardes/retrouver.js'
import { clePublique, commandeServeur, lireAdresse, lireLigne } from '../principal/sauvegardes/serveur.js'
import { dossierJetable } from './exemples.mjs'
import { SANS_RESTIC as RESTIC, arbre, la, ordinateur } from './ordinateur.mjs'

// Les sauvegardes hors de cet ordinateur : un vrai serveur SSH, avec la commande forcée de paquet/serveur, et un faux Proton Drive.
const SSHD = existsSync('/usr/sbin/sshd') && la('rclone', 'ssh', 'ssh-keygen') ? false : 'sshd ou rclone n’est pas installé'
const FAUX = resolve(import.meta.dirname, 'faux-proton-drive.mjs')

test('les adresses et la ligne du serveur : ce qui passe, ce qui est refusé', () => {
  assert.deepEqual(['ssh://moi@exemple.fr/', '192.168.1.20', 'fe80::1', '[fe80::1]', 'pi'].map(lireAdresse), ['exemple.fr', '192.168.1.20', 'fe80::1', 'fe80::1', 'pi'])
  for (const x of ['', '-oProxyCommand=rm', 'a b', 'x"; rm', '$(id)', '-']) assert.throws(() => lireAdresse(x), /ne ressemble pas/, x)
  const b = 'AAAAC3NzaC1lZDI1NTE5AAAAIJ1bXnW0c0q8b1n8mJ3m1e5m0y4oX9Z8bq7m2nQ5r1tK'
  assert.deepEqual(lireLigne(`  etabli-serveur:2222:ssh-ed25519:${b.slice(0, 30)}\n  ${b.slice(30)}  `), { port: 2222, identite: `ssh-ed25519 ${b}` })
  assert.equal(lireLigne(`etabli-serveur:22:ssh-ed25519:${b}@192.168.1.20`).proposee, '192.168.1.20')
  for (const x of ['bonjour', 'etabli-serveur:0:ssh-ed25519:' + b, 'etabli-serveur:22:ssh-dss:' + b]) assert.throws(() => lireLigne(x), /Ce n’est pas la ligne/)
  assert.equal(commandeServeur('3fa9c1d20b77', 'ssh-ed25519 AAAA etabli@pc', 'https://exemple.fr'), "wget -qO- https://exemple.fr/serveur | sudo bash -s -- 3fa9c1d20b77 'ssh-ed25519 AAAA etabli@pc'")
})

// ---------- un serveur ----------
const portLibre = () => new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)) }) })
/** Un vrai serveur SSH, avec la même commande forcée que celle de paquet/serveur. */
async function serveur(publique, t) {
  const d = dossierJetable('serveur'), port = await portLibre(), depots = join(d, 'depot')
  mkdirSync(depots)
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', join(d, 'hote')])
  writeFileSync(join(d, 'cles'), `restrict,command="rclone serve restic --stdio --append-only ${depots}" ${publique}\n`, { mode: 0o600 })
  writeFileSync(join(d, 'conf'), [`Port ${port}`, 'ListenAddress 127.0.0.1', `HostKey ${join(d, 'hote')}`, `AuthorizedKeysFile ${join(d, 'cles')}`, `PidFile ${join(d, 'pid')}`, 'StrictModes no', 'UsePAM no', 'PasswordAuthentication no', 'PermitRootLogin yes', 'LogLevel ERROR', ''].join('\n'))
  const lancer = () => { if (process.getuid() === 0) mkdirSync('/run/sshd', { recursive: true }); execFileSync('/usr/sbin/sshd', ['-f', join(d, 'conf')]) }
  const arreter = () => { try { process.kill(+readFileSync(join(d, 'pid'), 'utf8')) } catch { /* déjà arrêté */ } }
  lancer()
  t.after(arreter)
  const [genre, blob] = readFileSync(join(d, 'hote.pub'), 'utf8').split(' ')
  return { d, port, depots, lancer, arreter, ligne: `etabli-serveur:${port}:${genre}:${blob}` }
}
test('un serveur : tout y va, et rien ne peut en être supprimé d’ici', { skip: RESTIC || SSHD, timeout: 180000 }, async (t) => {
  const m = await ordinateur(), publique = await clePublique(m.lieux.config), srv = await serveur(publique, t)
  assert.equal(await clePublique(m.lieux.config), publique, 'une seule clé')
  assert.equal(statSync(join(m.lieux.config, 'sauvegardes', 'cle_ssh')).mode & 0o777, 0o600)
  const endroit = { id: 'serveur', genre: 'serveur', nom: 'Le serveur', hote: '127.0.0.1', utilisateur: userInfo().username, ...lireLigne(srv.ligne) }
  await m.endroit(endroit)
  assert.deepEqual((await m.s.passer()).serveur, { fait: 'sauvegardé' })
  m.ecrire('fiche.json', '{"nom":"Autre"}')
  assert.equal((await m.s.passer()).serveur.fait, 'sauvegardé')
  const depot = await m.s.depot(await m.reglages.lire(), endroit)
  assert.equal((await depot.versions()).length, 2)

  // Un ordinateur piraté a la clé SSH et celle des sauvegardes : il ne peut toujours pas effacer.
  const ssh = depot.options[0].slice('rclone.program='.length)
  const essai = spawnSync('timeout', ['25', 'restic', '-r', depot.adresse, ...depot.options.flatMap((o) => ['-o', enCsv(o)]), '--no-cache', 'forget', 'latest', '--prune'], { env: { ...process.env, RESTIC_PASSWORD: depot.cle } })
  assert.notEqual(essai.status, 0)
  assert.equal((await depot.versions()).length, 2)
  const ailleurs = spawnSync('sh', ['-c', `${ssh} 'cat /etc/hostname; touch ${srv.d}/passe'`], { input: '', timeout: 15000 })
  assert.ok(!ailleurs.stdout.toString().includes(readFileSync('/etc/hostname', 'utf8').trim() || '\0'), 'pas de terminal')
  assert.equal(existsSync(join(srv.d, 'passe')), false)

  // Le serveur éteint : on attend. Un autre à sa place : on refuse.
  srv.arreter()
  await new Promise((ok) => { setTimeout(ok, 300) })
  m.ecrire('fiche.json', '{"nom":"Encore"}')
  assert.equal((await m.s.passer({ seulement: ['serveur'] })).serveur.code, 'absent')
  rmSync(join(srv.d, 'hote')); rmSync(join(srv.d, 'hote.pub'))
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', join(srv.d, 'hote')])
  srv.lancer()
  await new Promise((ok) => { setTimeout(ok, 300) })
  const b = await m.s.passer({ seulement: ['serveur'] })
  assert.deepEqual([b.serveur.code, /n’est pas celui que vous aviez relié/.test(b.serveur.erreur)], ['identite', true])
})

// ---------- Proton Drive, avec un faux outil ----------
/** Un compte Proton, et l'outil qui y mène. */
function compte(t) {
  const c = dossierJetable('proton')
  mkdirSync(join(c, 'my-files'))
  Object.assign(process.env, { FAUX_PROTON: c, ETABLI_PROTON_DRIVE: FAUX })
  t.after(() => { for (const k of ['FAUX_PROTON', 'ETABLI_PROTON_DRIVE', 'FAUX_PROTON_PLACE', 'FAUX_PROTON_PANNE', 'FAUX_PROTON_AVEUGLE']) delete process.env[k] })
  return c
}
const PROTON = { id: 'proton', genre: 'proton', nom: 'Proton Drive' }
const etatDe = async (m) => (await m.reglages.etat()).endroits.proton
const aJour = async (m) => resumer(await m.reglages.lire(), await m.reglages.etat()).endroits.find((e) => e.id === 'proton').aJour
const copies = (c) => readdirSync(join(c, 'my-files', 'Etabli')).sort()
/** Une copie se restaure-t-elle, comme sur un ordinateur neuf ? Rend le texte de fiche.json. */
async function relire(mots, nom = null) {
  const n = await ordinateur({ vide: true, mots }), q = new Retrouver(n.s)
  await n.endroit(PROTON)
  const { versions, souci } = await q.versions('proton', nom), ou = await q.ressortir('proton', versions[0].id, null, dossierJetable('sortie'))
  assert.equal(souci, null)
  await q.oublier()
  return readFileSync(join(ou, 'fiche.json'), 'utf8')
}

test('Proton Drive : la copie suit, reprend où elle s’était arrêtée, et se restaure', { skip: RESTIC }, async (t) => {
  const c = compte(t), m = await ordinateur()
  await m.endroit(PROTON)
  assert.equal((await m.s.passer()).proton.code, 'connexion')
  const p = await m.s.proton(await m.reglages.lire())
  assert.match(p.nom, /^[0-9a-f]{12}-[0-9a-f]{16}$/)
  assert.equal(await p.connecte(), false)
  let adresse
  await p.connecter((a) => { adresse = a })
  assert.match(adresse, /^https:\/\/account\.proton\.me\//)
  assert.equal(await p.connecte(), true)

  // La place manque en route : ce qui est parti l'est, et la version n'est pas encore annoncée là-bas.
  process.env.FAUX_PROTON_PLACE = '1'
  assert.equal((await m.s.passer()).proton.code, 'plein')
  const copie = join(c, 'my-files', 'Etabli', p.nom)
  assert.equal(existsSync(join(copie, 'snapshots')), false)
  delete process.env.FAUX_PROTON_PLACE
  assert.equal((await m.s.passer()).proton.fait, 'sauvegardé')
  assert.ok((await etatDe(m)).essai.fichiers >= 6 && (await etatDe(m)).erreur === null, 'restaurée depuis là-bas, et comparée')
  const tous = () => arbre(copie).map(([n]) => n)
  assert.ok(tous().includes('config') && !tous().some((n) => n.startsWith('locks')))

  process.env.FAUX_PROTON_PANNE = '1'
  m.ecrire('fiche.json', '{}')
  assert.equal((await m.s.passer()).proton.code, 'absent')
  delete process.env.FAUX_PROTON_PANNE
  assert.equal((await m.s.passer()).proton.fait, 'sauvegardé')

  // L'ordinateur est perdu : les 24 mots et le compte suffisent. La suite continue dans la même copie.
  const n = await ordinateur({ vide: true, mots: (await m.reglages.lire()).cle }), q = new Retrouver(n.s)
  await n.endroit(PROTON)
  const { versions } = await q.versions('proton')
  assert.equal(versions.length, 2)
  await q.remettreEnPlace('proton', versions[0].id)
  await q.oublier()
  assert.equal(readFileSync(join(n.racine, 'fiche.json'), 'utf8'), '{}')
  const b = await n.s.passer()
  assert.deepEqual([b.ici.fait, b.proton.fait], ['sauvegardé', 'sauvegardé'], JSON.stringify(b))
  assert.deepEqual(copies(c), [p.nom], 'une seule copie, pas deux mélangées')
  assert.equal((await n.reglages.etat()).endroits.ici.versions, 3)
})

test('Proton Drive : deux ordinateurs avec la même clé ont chacun leur copie, et les deux se rouvrent', { skip: RESTIC }, async (t) => {
  const c = compte(t), disque = dossierJetable('disque'), m = await ordinateur()
  writeFileSync(join(c, '.connecte'), '')
  for (const e of [PROTON, { id: 'disque-1', genre: 'disque', nom: 'Clé', chemin: disque }]) await m.endroit(e)
  await m.s.passer()
  const { cle } = await m.reglages.lire(), [ancienne] = copies(c)
  // Le premier est perdu. Le second reprend depuis le disque, puis sauvegarde aussi sur Proton.
  const n = await ordinateur({ vide: true, mots: cle }), q = new Retrouver(n.s)
  await n.endroit({ id: 'disque-1', genre: 'disque', nom: 'Clé', chemin: disque })
  await q.remettreEnPlace('disque-1', (await q.versions('disque-1')).versions[0].id)
  await n.endroit(PROTON)
  n.ecrire('fiche.json', '{"nom":"Second"}')
  assert.equal((await n.s.passer()).proton.fait, 'sauvegardé')
  assert.equal(copies(c).length, 2)
  assert.deepEqual([await relire(cle, ancienne), await relire(cle, copies(c).find((x) => x !== ancienne))], ['{"nom":"Exemple"}', '{"nom":"Second"}'])
})

test('Proton Drive : c’est le Drive qui a raison, pas ce qu’on croit y avoir mis', { skip: RESTIC }, async (t) => {
  const c = compte(t), m = await ordinateur(), { cle } = await m.reglages.lire(), changer = (x) => m.ecrire('fiche.json', `{"nom":"${x}"}`)
  writeFileSync(join(c, '.connecte'), '')
  await m.endroit(PROTON)
  await m.s.passer()
  const [nom] = copies(c), copie = join(c, 'my-files', 'Etabli', nom), data = () => arbre(copie).map(([n]) => n).find((n) => n.startsWith('data'))
  const vieillir = (jours) => m.reglages.noter((e) => { const x = e.endroits.proton; for (const k of ['verifie', 'rate', 'report', 'vu']) if (x[k]) x[k] = new Date(Date.parse(x[k]) - jours * 864e5).toISOString() })

  // La sauvegarde de cet ordinateur échoue : Proton n'a pas la dernière, et ne le prétend pas.
  const vrai = m.s.versDepot
  m.s.versDepot = async () => { throw Object.assign(new Error('Il n’y a plus de place à cet endroit.'), { code: 'plein' }) }
  changer('Contrat')
  assert.deepEqual([(await m.s.passer()).proton.code, await aJour(m)], ['ici', false])
  m.s.versDepot = vrai
  assert.deepEqual([(await m.s.passer()).proton.fait, await aJour(m)], ['sauvegardé', true])

  // Le dossier est supprimé du Drive : tout repart, au prochain changement ou le lendemain.
  rmSync(join(c, 'my-files', 'Etabli'), { recursive: true })
  await vieillir(2)
  await m.s.passer()
  assert.equal(await relire(cle), '{"nom":"Contrat"}')
  // Un autre compte : de même.
  const autre = dossierJetable('proton-2')
  mkdirSync(join(autre, 'my-files'))
  writeFileSync(join(autre, '.connecte'), '')
  process.env.FAUX_PROTON = autre
  changer('Ailleurs')
  assert.equal((await m.s.passer()).proton.fait, 'sauvegardé')
  assert.equal(await relire(cle), '{"nom":"Ailleurs"}')
  process.env.FAUX_PROTON = c

  // Un fichier perdu, un autre qui n'est plus le bon : vus à la comparaison de la semaine, et remis.
  await m.s.passer()
  const perdu = data()
  rmSync(join(copie, perdu))
  const faux = arbre(copie).map(([n]) => n).find((n) => n.startsWith('index'))
  writeFileSync(join(copie, faux), 'autre chose')
  writeFileSync(join(c, '.sommes', createHash('md5').update(join(copie, faux)).digest('hex')), createHash('sha1').update('autre chose').digest('hex'))
  await vieillir(8)
  await m.s.passer()
  assert.ok(existsSync(join(copie, perdu)))
  assert.equal(readdirSync(join(c, '.corbeille')).length, 1, 'le mauvais est dans la corbeille de Proton, pas effacé')
  assert.equal(await relire(cle), '{"nom":"Ailleurs"}')
})

test('Proton Drive : une copie abîmée là-bas est remplacée par une neuve, à côté', { skip: RESTIC }, async (t) => {
  for (const aveugle of [false, true]) {
    const c = compte(t), m = await ordinateur(), { cle } = await m.reglages.lire()
    if (aveugle) process.env.FAUX_PROTON_AVEUGLE = '1'
    writeFileSync(join(c, '.connecte'), '')
    await m.endroit(PROTON)
    await m.s.passer()
    const [nom] = copies(c), copie = join(c, 'my-files', 'Etabli', nom), f = join(copie, arbre(copie).map(([n]) => n).find((n) => n.startsWith('data'))), o = readFileSync(f)
    o[o.length >> 1] ^= 1
    writeFileSync(f, o)
    // Une fois, c'est peut-être le réseau ; deux fois le même, il est abîmé. Si l'outil n'a rien dit, l'empreinte suffit.
    if (!aveugle) assert.equal((await m.s.passer({ essayer: true })).proton.code, 'absent')
    const b = await m.s.passer({ essayer: true })
    assert.deepEqual([b.proton.code, /est abîmée/.test(b.proton.erreur), await aJour(m)], ['controle', true, false])
    await m.s.passer()
    assert.deepEqual([copies(c), await aJour(m)], [[nom, `${nom}-2`], false], 'pas à jour tant qu’elle n’a pas été relue')
    assert.equal((await m.s.passer({ essayer: true })).proton.fait, 'vérifié')
    assert.deepEqual([await aJour(m), await relire(cle)], [true, '{"nom":"Exemple"}'])
  }
})

test('l’outil de Proton n’est gardé que si son empreinte est la bonne', async () => {
  const d = dossierJetable('outil'), p = new Proton({ dossier: d, outils: join(d, 'outils'), depot: d, nom: 'x' }), octets = Buffer.from('#!/bin/sh\necho ok\n')
  const servir = async () => new Response(octets, { headers: { 'content-length': String(octets.length) } })
  await assert.rejects(p.installer(servir), /n’est pas celui que Proton a publié/)
  assert.deepEqual(readdirSync(join(d, 'outils')), [])
  const parts = []
  const c = await p.installer(servir, (x) => parts.push(x), { adresse: 'x', sha512: createHash('sha512').update(octets).digest('hex') })
  assert.deepEqual([statSync(c).mode & 0o777, parts.at(-1)], [0o700, 1])
  await assert.rejects(p.installer(async () => { throw new Error('hors ligne') }), /ne répond pas/)
})
