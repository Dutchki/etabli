// Ouvrir le coffre avec une clé et un code : une fausse clé USB, et une clé de sécurité simulée à qui parlent les vrais outils de Debian.

import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, createHmac } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { Decrypter, webauthn } from 'age-encryption'
import { reprocheFido, reprocheUsb } from '../interface/coffre/codes.js'
import { Appareils } from '../principal/coffre/appareils.js'
import { Cles } from '../principal/coffre/cles.js'
import { Coffre } from '../principal/coffre/coffre.js'
import { tirer } from '../principal/coffre/mots.js'
import { CleSimulee, ordinateurAuxCles } from './cle-simulee.mjs'
import { dossierJetable } from './exemples.mjs'
import { la } from './ordinateur.mjs'

const PHRASE = tirer(), CODE = 'x7kp-2mq9', PIN = '482915', OUTILS = la('fido2-token', 'fido2-cred', 'fido2-assert', 'python3', 'setpriv') ? false : 'fido2-tools n’est pas installé'
/** Un coffre avec un document, et un ordinateur où brancher des clés. */
async function neuf(t) {
  const o = await ordinateurAuxCles(t), racine = join(dossierJetable('coffre'), 'Coffre'), ouvrir = () => { const c = new Coffre(racine, { travail: 10 }); return { c, k: new Cles(c, o.lieux) } }, { c, k } = ouvrir()
  await c.creer(PHRASE)
  await c.ajouter({ nom: 'note.txt', octets: Buffer.from('bonjour') })
  return { o, racine, c, k, ouvrir }
}
const e2 = async (vrai) => { for (let i = 0; i < 100; i++) { if (await vrai()) return; await new Promise((ok) => { setTimeout(ok, 50) }) } throw new Error('Rien au bout de 5 s') }
const etapes = () => { const l = []; return { l, dire: (t) => l.push(t) } }

test('un code qui se devine est refusé', () => {
  const suites = ['12345678', '87654321', '1234567890', '9876543210', 'abcdefgh', 'azertyuiop', 'AZERTYUIOP', 'qwerty123', 'abcd1234', '1234azer', '11223344', 'aabbccddee', '1234 5678', '147258369', '123456789a', 'azerty12', '13579135', '1qaz2wsx', '1aqw2zsx', 'aqwzsxedc', '1q2w3e4r', '1a2z3e4r', 'a1b2c3d4', '1a2b3c4d', '01020304', '10203040'], memes = ['11111111', '12121212', '12341234', 'abcabcabc', 'ab-ab-ab-ab-ab']
  const dates = ['15082001', '08152001', '20010815', '31121999', '15/08/1999', '1999.08.15', '15 août 1999', '15aout99', 'decembre2001', '150819991', 'k15081999', '15081999kk'], courants = ['motdepasse', 'Motdepasse1', 'password', 'P@ssw0rd', 'p4ssw0rd2024', 'soleil69', '123soleil', 'je t’aime'.replace(' t’', 't') + '!!', 'trustno1', 'starwars', '31415926', 'isabelle', 'Alexandre', 'camille1999', 'Julien2024', 'lyon69004', 'lyon69lyon', '1999-lyon-73']
  for (const [l, motif] of [[['', '1234567', '1234    ', '    1234', '1-2-3-4-5-6-7', 'a b c d e f g'], /^Huit caractères au moins/], [memes, /toujours la même chose/], [suites, /une suite/], [dates, /une date/], [['0639980002', '06 39 98 00 02', '+33639980002'], /téléphone/], [courants, /tout le monde/]]) for (const c of l) assert.match(reprocheUsb(c), motif, c)
  for (const c of [CODE, '40291875', '4029 1875', 'maison73', '99999231', 'le chat gris', '1999-buffle-73', 'xk 27 mb 93 p', 'éléphant-bleu', '12 rue des Lilas 7 bis 45', '1cheval2lunes3', '4cv bleue 2 portes 60', 'camille-482915', 'julien aime le thé vert']) assert.equal(reprocheUsb(c), '', c)
  for (const c of ['482915', '904177', '90-41-77']) assert.equal(reprocheFido(c), '', c)
  for (const c of ['123456', '123457', '4829', '150899', '081599', '990815', '1/8/1999', '15-8-1999', '112233', '121212', 'azerty', `${'é'.repeat(20)}xkwqzvbnmprtshgdjflk7391xy`]) assert.notEqual(reprocheFido(c), '', c)
})

test('une clé USB et son code ouvrent le coffre ; sans l’un ou l’autre, non', async (t) => {
  const { o, racine, c, k, ouvrir } = await neuf(t), u = o.usb('sdz', { point: undefined }), avant = readdirSync(racine)
  writeFileSync(join(u.point, 'photo.jpg'), 'à lui')
  await assert.rejects(k.ajouterUsb({ point: u.point, code: '12345678', phrase: PHRASE }), /une suite/)
  await assert.rejects(k.ajouterUsb({ point: u.point, code: CODE, phrase: tirer() }), /pas la bonne phrase/)
  await assert.rejects(k.ajouterUsb({ point: '/ailleurs', code: CODE, phrase: PHRASE }), /plus branchée/)
  assert.deepEqual([readdirSync(racine), readdirSync(u.point)], [avant, ['photo.jpg']], 'rien ne reste d’un essai raté')
  const { id } = await k.ajouterUsb({ point: u.point, nom: '  La bleue ', code: CODE, phrase: PHRASE })
  assert.deepEqual((await k.lister()).map((x) => [x.id, x.genre, x.nom]), [[id, 'usb', 'La bleue']])
  assert.deepEqual(readdirSync(join(racine, 'cles')), [`usb-${id}.age`])
  // Ce que porte la clé ne suffit pas, et ne dit pas le code ; ce que porte le dossier ne dit pas son nom.
  const surElle = readFileSync(join(u.point, `Etabli, cle du coffre ${id}.txt`), 'utf8')
  assert.ok(!surElle.includes(CODE) && !surElle.includes(c.mots))
  assert.ok(!readdirSync(racine, { recursive: true }).join().includes('bleue'))
  c.fermer()

  const un = ouvrir()
  assert.deepEqual(await un.k.dehors(), { cles: [{ genre: 'usb', id, nom: 'SDZ' }], combien: 1, fermees: [], figee: false })
  await assert.rejects(un.k.ouvrir({ genre: 'usb', id }, 'autre-code'), (e) => e.code === 'code' && /pas le bon code/.test(e.message))
  assert.equal(un.c.ouvert, false)
  assert.equal((await un.k.ouvrir({ genre: 'usb', id }, CODE)).documents, 1)
  assert.deepEqual(un.c.journal()[0].nom, 'La bleue')
  assert.ok((await un.k.lister())[0].servie)
  // Retirée, ou seulement éjectée : cela se voit.
  assert.equal(await un.k.perdue(), false)
  u.ejecter()
  assert.equal(await un.k.perdue(), true)
  u.monter()
  assert.equal(await un.k.perdue(), false)
  u.retirer()
  assert.equal(await un.k.perdue(), true)
  un.c.fermer()
  const deux = ouvrir()
  assert.deepEqual(await deux.k.dehors(), { cles: [], combien: 1, fermees: [], figee: false })
  await assert.rejects(deux.k.ouvrir({ genre: 'usb', id }, CODE), /plus branchée/)
  // Ouvert avec la phrase, une clé retirée n'y change rien.
  await deux.c.ouvrir(PHRASE)
  assert.equal(await deux.k.perdue(), false)
})

test('le format reste celui d’age : avec le fichier de la clé USB et le code, l’outil l’ouvre sans Établi', { skip: !la('age') && 'age n’est pas installé' }, async (t) => {
  const { o, racine, c, k } = await neuf(t), u = o.usb('sdz'), { id } = await k.ajouterUsb({ point: u.point, code: CODE, phrase: PHRASE })
  const secret = readFileSync(join(u.point, `Etabli, cle du coffre ${id}.txt`), 'utf8').trim().split(':').at(-1)
  // « age » ne lit une phrase que d'un terminal : « script » en est un.
  const r = spawnSync('script', ['-qec', `age -d '${join(racine, 'cles', `usb-${id}.age`)}'`, '/dev/null'], { input: `${secret}-${CODE}\n`, encoding: 'utf8' })
  assert.ok(r.stdout.includes(c.mots), r.stdout)
})

test('une clé USB pleine, protégée, abîmée, ou celle où est le coffre : c’est dit, et rien n’en reste', async (t) => {
  const { o, racine, k, ouvrir, c } = await neuf(t), dedans = o.usb('sdy', { point: join(racine, '..') })
  await assert.rejects(k.ajouterUsb({ point: dedans.point, code: CODE, phrase: PHRASE }), /Le coffre est lui-même sur cette clé/)
  dedans.retirer()
  const u = o.usb('sdz'), { id } = await k.ajouterUsb({ point: u.point, code: CODE, phrase: PHRASE }), fichier = join(u.point, `Etabli, cle du coffre ${id}.txt`), bon = readFileSync(fichier, 'utf8')
  c.fermer()
  for (const [quoi, contenu] of [['vide', ''], ['coupé', bon.slice(0, -20)], ['énorme', 'x'.repeat(20000)]]) { writeFileSync(fichier, contenu); await assert.rejects(ouvrir().k.ouvrir({ genre: 'usb', id }, CODE), /abîmé/, quoi) }
  writeFileSync(fichier, bon.replace(/.{10}\n$/, 'AAAAAAAAAA\n'))
  await assert.rejects(ouvrir().k.ouvrir({ genre: 'usb', id }, CODE), /pas le bon code/)
  // Un fichier du coffre qui n'en est plus un.
  writeFileSync(fichier, bon)
  const cle = join(racine, 'cles', `usb-${id}.age`), avant = readFileSync(cle)
  for (const x of [Buffer.from('rien'), avant.subarray(0, 100), Buffer.from(avant.toString('latin1').replace(/scrypt (\S+) \d+/, 'scrypt $1 24'), 'latin1')]) { writeFileSync(cle, x); await assert.rejects(ouvrir().k.ouvrir({ genre: 'usb', id }, CODE), /d’avant/) }
  rmSync(cle)
  symlinkSync('/dev/zero', cle)
  await assert.rejects(ouvrir().k.ouvrir({ genre: 'usb', id }, CODE), /d’avant/)
  if (process.getuid() === 0) return // root écrit partout
  const autre = ouvrir(), fermee = o.usb('sdx')
  chmodSync(fermee.point, 0o500)
  await autre.c.ouvrir(PHRASE)
  await assert.rejects(autre.k.ajouterUsb({ point: fermee.point, code: CODE, phrase: PHRASE }), /ne peut pas écrire/)
  chmodSync(fermee.point, 0o700)
})

test('changer la phrase garde les clés ; changer la clé du coffre les retire, et rien ne se perd', async (t) => {
  const { o, racine, c, k, ouvrir } = await neuf(t), u = o.usb('sdz'), { id } = await k.ajouterUsb({ point: u.point, nom: 'La bleue', code: CODE, phrase: PHRASE }), neuve = tirer()
  await c.changerPhrase(PHRASE, neuve)
  c.fermer()
  const un = ouvrir()
  await un.k.ouvrir({ genre: 'usb', id }, CODE)
  const vieille = join(dossierJetable('vieille'), 'usb.age')
  copyFileSync(join(racine, 'cles', `usb-${id}.age`), vieille)
  await un.c.renouveler(neuve)
  assert.deepEqual([await un.k.lister(), existsSync(join(racine, 'cles')), readdirSync(join(racine, '..'))], [[], false, ['Coffre']])
  // Remise là, elle n'ouvre que les mots d'avant : le coffre reste fermé, et le dit.
  mkdirSync(join(racine, 'cles'))
  copyFileSync(vieille, join(racine, 'cles', `usb-${id}.age`))
  const deux = ouvrir()
  await assert.rejects(deux.k.ouvrir({ genre: 'usb', id }, CODE), (e) => e.code === 'perimee')
  assert.equal(deux.c.ouvert, false)
  await deux.c.ouvrir(neuve)
  assert.equal((await deux.c.lister()).length, 1)
  // Retirée : le dossier et la clé USB n'en gardent rien.
  assert.equal((await deux.k.lister())[0].nom, 'Clé USB')
  await deux.k.retirer(id)
  assert.deepEqual([readdirSync(join(racine, 'cles')), readdirSync(u.point), await deux.k.lister()], [[], [], []])
})

test('la phrase oubliée, une clé et son code en mettent une neuve ; sans le code, non', async (t) => {
  const { o, c, k, ouvrir } = await neuf(t), u = o.usb('sdz'), { id } = await k.ajouterUsb({ point: u.point, code: CODE, phrase: PHRASE }), neuve = tirer()
  c.fermer()
  const un = ouvrir()
  const cle = { genre: 'usb', id }
  await assert.rejects(un.k.changerPhrase(cle, CODE, neuve), /verrouillé/)
  await un.k.ouvrir({ genre: 'usb', id }, CODE)
  await assert.rejects(un.k.changerPhrase(cle, 'autre-code', neuve), /pas le bon code/)
  await assert.rejects(un.k.changerPhrase(cle, CODE, 'une phrase à moi'), /./)
  await un.k.changerPhrase(cle, CODE, neuve)
  await assert.rejects(ouvrir().c.ouvrir(PHRASE), /pas la bonne phrase/)
  await ouvrir().c.ouvrir(neuve)
  u.retirer()
  await assert.rejects(un.k.changerPhrase(cle, CODE, tirer()), /plus branchée/)
})

test('un dossier recopié par-dessus un autre garde une clé d’avant : elle n’écrit rien, et la bonne ouvre', async (t) => {
  const { o, racine, c, k } = await neuf(t), u = o.usb('sdz'), D = join(dossierJetable('disque'), 'Coffre'), neuve = tirer(), copier = () => execFileSync('cp', ['-a', `${racine}/.`, `${D}/`]), ouvrir = () => { const x = new Coffre(D, { travail: 10 }); return { c: x, k: new Cles(x, o.lieux) } }
  mkdirSync(D)
  const { id: vieille } = await k.ajouterUsb({ point: u.point, code: CODE, phrase: PHRASE })
  copier()
  await c.renouveler(PHRASE, neuve)
  await c.ajouter({ nom: 'diplome.txt', octets: Buffer.from('diplôme') })
  copier() // la clé d'avant y est toujours, et la neuve n'est pas encore faite
  const liste = readFileSync(join(D, 'index.age')), un = ouvrir()
  await assert.rejects(un.k.ouvrir({ genre: 'usb', id: vieille }, CODE), (e) => e.code === 'perimee' && /Ouvrez avec la phrase/.test(e.message))
  assert.ok(!un.c.ouvert && liste.equals(readFileSync(join(D, 'index.age'))), 'la bonne liste n’a pas bougé')
  const { id } = await k.ajouterUsb({ point: u.point, code: CODE, phrase: neuve })
  c.fermer()
  copier()
  assert.deepEqual(readdirSync(join(D, 'cles')).sort(), [`usb-${id}.age`, `usb-${vieille}.age`].sort())
  // Quelle que soit celle qui vient d'abord, la même clé USB et son code ouvrent, avec tout.
  for (const premiere of [id, vieille]) {
    for (const x of [id, vieille]) utimesSync(join(D, 'cles', `usb-${x}.age`), new Date(), new Date(Date.now() + (x === premiere ? 5000 : 0)))
    const deux = ouvrir(), { cles } = await deux.k.dehors()
    assert.deepEqual(cles, [{ genre: 'usb', id: premiere, nom: 'SDZ' }], 'une seule clé, à l’écran')
    await assert.rejects(deux.k.ouvrir(cles[0], 'autre-code'), /pas le bon code/)
    await deux.k.ouvrir(cles[0], CODE)
    assert.deepEqual([deux.c.lister().map((x) => x.nom).sort(), deux.c.alertes.index, deux.k.tenue.id], [['diplome.txt', 'note.txt'], undefined, id])
    assert.deepEqual((await deux.k.lister()).map((x) => [x.id === id, x.inconnue]).sort(), [[false, true], [true, false]])
    deux.c.fermer()
  }
  // Ajoutée de nouveau là, la clé USB laisse partir celle d'avant ; celle qui sert, elle, n'est pas remplacée sans qu'on le dise.
  const trois = ouvrir()
  await trois.c.ouvrir(neuve)
  await assert.rejects(trois.k.ajouterUsb({ point: u.point, code: CODE, phrase: neuve }), /ouvre déjà ce coffre/)
  await trois.k.retirer(id)
  const { id: derniere } = await trois.k.ajouterUsb({ point: u.point, code: CODE, phrase: neuve })
  assert.deepEqual([readdirSync(join(D, 'cles')), readdirSync(u.point)], [[`usb-${derniere}.age`], [`Etabli, cle du coffre ${derniere}.txt`]])
})

test('une clé USB qui ne répond plus ne retient rien : ni une autre, ni la phrase, et l’on n’insiste pas', async (t) => {
  const { o, racine, c, k } = await neuf(t), bonne = o.usb('sdz'), figee = o.usb('sdy'), { id } = await k.ajouterUsb({ point: bonne.point, code: CODE, phrase: PHRASE })
  c.fermer()
  figee.figer()
  const x = new Coffre(racine, { travail: 10 }), u = new Cles(x, { ...o.lieux, patience: 0.02 }), depart = performance.now()
  for (let i = 0; i < 6; i++) assert.deepEqual((await u.dehors()).cles, [{ genre: 'usb', id, nom: 'SDZ' }])
  assert.equal((await u.dehors()).figee, false, 'un disque qui dort met aussi du temps')
  await new Promise((ok) => { setTimeout(ok, 600) })
  assert.equal((await u.dehors()).figee, true)
  for (let i = 0; i < 6; i++) await u.dehors()
  assert.ok(performance.now() - depart < 4000)
  assert.equal(o.envois(), 1, 'un seul programme y est resté')
  const { usb } = await u.possibles()
  assert.deepEqual(usb.map((y) => [y.nom, !!y.figee, y.taille > 0]), [['SDZ', false, true], ['SDY', true, false]].sort((a, b) => usb.findIndex((y) => y.nom === a[0]) - usb.findIndex((y) => y.nom === b[0])))
  await u.ouvrir({ genre: 'usb', id }, CODE)
  await assert.rejects(u.ajouterUsb({ point: figee.point, code: CODE, phrase: PHRASE }), /ne répond pas/)
  assert.equal(o.envois(), 1)
  // Retirée puis remise au même endroit, elle repart de rien, même si le premier programme y est encore retenu.
  figee.retirer()
  figee.figer(false)
  const remise = o.usb('sdx', { point: figee.point })
  assert.ok((await u.possibles()).usb.find((y) => y.point === remise.point).taille > 0)
  remise.retirer()
  x.fermer()
  // Celle du coffre se fige à son tour, une fois proposée : on le dit, et la phrase ouvre.
  bonne.figer()
  await assert.rejects(u.ouvrir({ genre: 'usb', id }, CODE), /ne répond pas/)
  assert.equal((await x.ouvrir(PHRASE)).documents, 1)
  // Retirée du coffre sans qu'elle réponde : son fichier y est peut-être encore, et on ne prétend pas le contraire.
  assert.deepEqual(await u.retirer(id), { reste: '', muette: 'SDZ' })
  assert.deepEqual([await u.lister(), readdirSync(bonne.point).length], [[], 1])
})

test('une clé USB lente n’est pas une clé en panne', async (t) => {
  const { o, c, k, ouvrir } = await neuf(t), u = o.usb('sdz'), { id } = await k.ajouterUsb({ point: u.point, code: CODE, phrase: PHRASE })
  c.fermer()
  u.ralentir()
  const x = ouvrir(), kx = new Cles(x.c, { ...o.lieux, patience: 0.1 }) // il attend 150 millièmes ; elle en met 300, et deux secondes seraient trop
  assert.deepEqual([(await kx.dehors()).cles.length, (await kx.dehors()).figee], [0, false])
  await e2(async () => (await kx.dehors()).cles.length === 1)
  await kx.ouvrir({ genre: 'usb', id }, CODE)
  kx.appareils.oublier()
  await assert.rejects(kx.ajouterUsb({ point: u.point, code: CODE, phrase: PHRASE }), /ouvre déjà ce coffre/)
  kx.appareils.oublier()
  assert.deepEqual([await kx.retirer(id), readdirSync(u.point)], [{ reste: '', muette: '' }, []])
})

test('un programme qui ne se lance pas n’arrête rien : ni le regard suivant, ni la phrase', async (t) => {
  const { o, racine, c } = await neuf(t), u = o.usb('sdz'), a = new Appareils(o.lieux), [d] = await a.disques()
  c.fermer()
  await assert.rejects(a.sur(d, 'stat', ['x'.repeat(3e6)]), { code: 'E2BIG' })
  assert.ok((await a.taille(d)).taille > 0)
  // Plus aucun fichier à ouvrir : Node le dit deux fois, tout de suite et un peu plus tard. Rien ne doit rester pris, ni s'arrêter.
  const code = `import { closeSync, openSync } from 'node:fs'
    import { Appareils } from ${JSON.stringify(join(import.meta.dirname, '../principal/coffre/appareils.js'))}
    const a = new Appareils(${JSON.stringify(o.lieux)}), [d] = await a.disques(), l = []
    for (;;) try { l.push(openSync('/dev/null')) } catch { break }
    const dits = await Promise.all([a.sur(d, 'stat', ['.']), a.outil('fido2-token', ['-L'])].map((p) => p.then(() => 'oui', (e) => e.code)))
    await new Promise((ok) => { setTimeout(ok, 100) })
    for (const f of l) closeSync(f)
    console.log(JSON.stringify([dits, (await a.taille(d)).taille > 0, a.tours.size, a.enCours]))`
  assert.deepEqual(JSON.parse(execFileSync('bash', ['-c', 'ulimit -n 60; exec "$0" --input-type=module -e "$1"', process.execPath, code], { encoding: 'utf8', timeout: 20000 })), [['EMFILE', 'outil'], true, 0, null])
  assert.ok(u.point && racine)
})

test('renoncer arrête tout : rien n’est ajouté, à aucune étape', { timeout: 60000 }, async (t) => {
  const { o, racine, k, c } = await neuf(t), u = o.usb('sdz'), reste = () => [existsSync(join(racine, 'cles')) ? readdirSync(join(racine, 'cles')) : [], readdirSync(u.point), c.index.cles ?? []]
  for (const etape of ['Vérification', 'Chiffrement', 'Relecture']) {
    let vue = false
    await assert.rejects(k.ajouterUsb({ point: u.point, code: CODE, phrase: PHRASE }, (e) => { if (e.startsWith(etape)) { vue = true; k.renoncer() } }), (e) => e.code === 'arret', etape)
    assert.deepEqual([vue, ...reste()], [true, [], [], []], etape)
  }
  if (OUTILS) return
  for (const etape of ['Vérification', 'une fois', 'deux fois', 'trois fois']) {
    const cle = new CleSimulee(), b = await o.fido(cle)
    await assert.rejects(k.ajouterFido({ code: PIN, neuf: true, phrase: PHRASE }, (e) => { if (e.includes(etape)) k.renoncer() }), (e) => e.code === 'arret' && /garde le code/.test(e.message) === (etape !== 'Vérification'), etape)
    assert.deepEqual([!!cle.empreinte, ...reste()], [etape !== 'Vérification', [], [], []], etape)
    b.retirer()
  }
})

test('retirer dit vrai : disque plein, clé USB protégée en écriture', async (t) => {
  const { o, racine, k, c } = await neuf(t), u = o.usb('sdz'), { id } = await k.ajouterUsb({ point: u.point, code: CODE, phrase: PHRASE })
  u.proteger()
  await assert.rejects(k.ajouterUsb({ point: u.point, code: CODE, phrase: PHRASE }), /ouvre déjà/)
  const ecrire = c.ecrireIndex
  c.ecrireIndex = async () => { throw Object.assign(new Error('Il n’y a plus de place sur le disque.'), { code: 'ENOSPC' }) }
  assert.deepEqual(await k.retirer(id), { reste: 'SDZ', muette: '' }, 'son fichier est resté')
  c.ecrireIndex = ecrire
  assert.deepEqual([readdirSync(join(racine, 'cles')), await k.lister(), readdirSync(u.point).length], [[], [], 1])
  await assert.rejects(k.ajouterUsb({ point: u.point, code: CODE, phrase: PHRASE }), /protégée en écriture/)
  u.proteger(false)
  await k.ajouterUsb({ point: u.point, code: CODE, phrase: PHRASE })
})

test('ce qui est posé dans le dossier des clés se voit, et ce qu’une coupure y laisse s’en va', async (t) => {
  const { racine, c, ouvrir } = await neuf(t)
  c.fermer()
  mkdirSync(join(racine, 'cles'))
  for (const f of ['.usb-0123456789abcdef.age.0123abcd.tmp', 'mon code.txt']) writeFileSync(join(racine, 'cles', f), 'x')
  const { c: un } = ouvrir(), { alertes } = await un.ouvrir(PHRASE)
  assert.deepEqual([alertes.poses, readdirSync(join(racine, 'cles'))], [['mon code.txt'], ['mon code.txt']])
})

test('ce qui est branché : une clé montée, une que le bureau n’a pas ouverte, et pas un disque', async (t) => {
  const o = await ordinateurAuxCles(t), a = new Appareils(o.lieux), sys = join(o.lieux.sys, 'devices/pci0000:00'), disque = join(sys, 'usb2/2-1/block/sdq')
  assert.deepEqual([await a.disques(), await a.fermees(), await a.jetons()], [[], [], []])
  const u = o.usb('sdz', { point: `/dev/shm/etabli clé à moi ${process.pid}` })
  t.after(() => rmSync(u.point, { recursive: true, force: true }))
  assert.deepEqual((await a.disques()).map((x) => [x.point, x.nom]), [[u.point, `etabli clé à moi ${process.pid}`]])
  u.ejecter()
  assert.deepEqual([await a.disques(), await a.fermees()], [[], [{ source: '/dev/sdz1', nom: 'Exemple 3.0' }]])
  // Une clé d'installation a plusieurs partitions : l'une d'elles ouverte, la clé l'est.
  const la2 = join(sys, 'usb1/1-sdz/block/sdz/sdz2')
  mkdirSync(la2)
  for (const [f, v] of [['partition', '2'], ['size', '65536']]) writeFileSync(join(la2, f), v)
  symlinkSync(la2, join(o.lieux.sys, 'class/block/sdz2'))
  assert.equal((await a.fermees()).length, 2)
  u.monter()
  assert.deepEqual(await a.fermees(), [])
  u.ejecter()
  rmSync(join(o.lieux.sys, 'class/block/sdz2'))
  // Un disque de sauvegarde ne s'enlève pas comme une clé : on ne propose pas de l'ouvrir.
  mkdirSync(join(disque, 'sdq1'), { recursive: true })
  for (const [f, v] of [['removable', '0'], ['sdq1/partition', '1'], ['sdq1/size', '99999999'], ['size', '99999999']]) writeFileSync(join(disque, f), v)
  for (const [n, c] of [['sdq', disque], ['sdq1', join(disque, 'sdq1')]]) symlinkSync(c, join(o.lieux.sys, 'class/block', n))
  assert.equal((await a.fermees()).length, 1)
  await assert.rejects(a.monter('/dev/sda1'), /plus là/)
  // Une clé chiffrée (LUKS) : le disque qu'on monte n'est pas celui qui est branché.
  const dm = join(o.lieux.sys, 'devices/virtual/block/dm-3')
  mkdirSync(join(dm, 'slaves'), { recursive: true })
  symlinkSync(join(sys, 'usb1/1-sdz/block/sdz/sdz1'), join(dm, 'slaves/sdz1'))
  symlinkSync(dm, join(o.lieux.sys, 'class/block/dm-3'))
  assert.match(await a.usbDe('dm-3'), /usb1\/1-sdz\/block\/sdz\/sdz1$/)
})

// ---------- la clé de sécurité ----------
test('une clé de sécurité neuve : son code, trois touches, et elle ouvre le coffre', { skip: OUTILS, timeout: 60000 }, async (t) => {
  const { o, racine, c, k, ouvrir } = await neuf(t), cle = new CleSimulee(), b = await o.fido(cle), { l, dire } = etapes()
  assert.deepEqual(await k.regarderFido(), { nom: 'Exemple Security Key', code: false })
  await assert.rejects(k.ajouterFido({ code: '1234', neuf: true, phrase: PHRASE }), /Six caractères/)
  await assert.rejects(k.ajouterFido({ code: PIN, phrase: PHRASE }), /pas encore de code/)
  await assert.rejects(k.ajouterFido({ code: PIN, neuf: true, phrase: tirer() }), /pas la bonne phrase/)
  assert.equal(cle.empreinte, '', 'une phrase fausse n’a rien changé à la clé')
  const { id } = await k.ajouterFido({ nom: 'La clé', code: PIN, neuf: true, phrase: PHRASE }, dire)
  assert.deepEqual([cle.touches, l.filter((x) => /fois/.test(x)).length], [3, 3])
  assert.deepEqual(readdirSync(join(racine, 'cles')), [`fido-${id}.age`, `fido-${id}.txt`])
  await assert.rejects(k.ajouterFido({ code: PIN, phrase: PHRASE }), /ouvre déjà ce coffre/)
  c.fermer()

  const un = ouvrir()
  assert.deepEqual((await un.k.dehors()).cles, [{ genre: 'fido', id: '', nom: 'Exemple Security Key' }])
  assert.equal((await un.k.ouvrir({ genre: 'fido' }, PIN)).documents, 1)
  assert.deepEqual([cle.touches, un.c.journal()[0].nom, await un.k.perdue()], [4, 'La clé', false])
  b.retirer()
  assert.equal(await un.k.perdue(), true)
  un.c.fermer()
  await assert.rejects(ouvrir().k.ouvrir({ genre: 'fido' }, PIN), /Branchez votre clé/)
  // Une autre clé, avec le même code : elle ne sait rien de ce coffre.
  const autre = await o.fido(new CleSimulee({ code: PIN }), 'hidraw4')
  await assert.rejects(ouvrir().k.ouvrir({ genre: 'fido' }, PIN), /n’est pas une de celles de ce coffre/)
  const encore = await o.fido(cle)
  await assert.rejects(ouvrir().k.ouvrir({ genre: 'fido' }, PIN), /Plusieurs clés/)
  autre.retirer()
  await ouvrir().k.ouvrir({ genre: 'fido' }, PIN)
  encore.retirer()
})

test('une clé qui fait un identifiant sans demander son code : elle n’ouvre quand même rien sans lui', { skip: OUTILS, timeout: 60000 }, async (t) => {
  const { o, c, k, ouvrir } = await neuf(t), cle = new CleSimulee({ code: PIN, libre: true }), b = await o.fido(cle)
  await assert.rejects(k.ajouterFido({ code: '000111', phrase: PHRASE }), /pas le bon code/)
  assert.deepEqual(await k.lister(), [])
  await k.ajouterFido({ code: PIN, phrase: PHRASE })
  c.fermer()
  await assert.rejects(ouvrir().k.ouvrir({ genre: 'fido' }, '000111'), /pas le bon code/)
  await ouvrir().k.ouvrir({ genre: 'fido' }, PIN)
  b.retirer()
})

test('un code faux compte, et l’on sait combien il en reste ; la clé finit par se bloquer, la phrase ouvre toujours', { skip: OUTILS, timeout: 60000 }, async (t) => {
  const { o, c, k, ouvrir } = await neuf(t), cle = new CleSimulee({ code: PIN })
  let b = await o.fido(cle)
  await k.ajouterFido({ nom: 'La clé', code: PIN, phrase: PHRASE })
  c.fermer()
  const { c: un, k: u } = ouvrir(), essayer = (code) => u.ouvrir({ genre: 'fido' }, code).then(() => 'ouvert', (e) => `${e.code} ${/\d+/.exec(e.message)?.[0] ?? ''}`.trim())
  assert.deepEqual([await essayer('000111'), await essayer('000112'), await essayer('000113'), await essayer(PIN)], ['code 7', 'code 6', 'rebrancher', 'rebrancher'], 'même le bon code attend qu’on la rebranche')
  for (const attendu of ['code 4', 'code 3', 'rebrancher']) { if (attendu === 'code 4') { b.retirer(); b = await o.fido(cle) } assert.equal(await essayer('000111'), attendu) }
  b.retirer()
  b = await o.fido(cle)
  assert.equal(await essayer(PIN), 'ouvert', 'le bon code remet les essais à huit')
  assert.equal(cle.essais, 8)
  un.fermer()
  for (let i = 0; i < 8; i++) { if (i % 3 === 0) { b.retirer(); b = await o.fido(cle) } await essayer('000111') }
  assert.equal(await essayer(PIN), 'bloquee')
  assert.equal(await un.ouvrir(PHRASE).then((e) => e.documents), 1)
  await assert.rejects(u.ajouterFido({ code: PIN, phrase: PHRASE }), /bloquée/)
  b.retirer()
})

test('pas touchée, retirée en route, trop ancienne, outil absent : rien n’en reste', { skip: OUTILS, timeout: 60000 }, async (t) => {
  const { o, racine, k } = await neuf(t), cle = new CleSimulee({ code: PIN, touchee: false })
  cle.patience = 300
  let b = await o.fido(cle)
  await assert.rejects(k.ajouterFido({ code: PIN, phrase: PHRASE }), /pas été touchée à temps/)
  cle.patience = 20000
  const attend = assert.rejects(k.ajouterFido({ code: PIN, phrase: PHRASE }), (e) => e.code === 'arret')
  await new Promise((ok) => { setTimeout(ok, 600) })
  await assert.rejects(k.regarderFido(), /déjà en train de répondre/)
  k.renoncer()
  await attend
  // Touchée une fois, puis plus : l'identifiant est fait, mais rien n'est chiffré.
  cle.touchee = true
  cle.patience = 300
  const deux = k.ajouterFido({ code: PIN, phrase: PHRASE }, (e) => { if (/deux fois/.test(e)) cle.touchee = false })
  await assert.rejects(deux, /pas été touchée à temps/)
  const trois = k.ajouterFido({ code: PIN, phrase: PHRASE }, (e) => { cle.touchee = !/trois fois/.test(e) })
  await assert.rejects(trois, /pas été touchée à temps/)
  assert.deepEqual([existsSync(join(racine, 'cles')) ? readdirSync(join(racine, 'cles')) : [], await k.lister()], [[], []])
  b.retirer()
  b = await o.fido(new CleSimulee({ code: PIN, extensions: ['hmac-secret'] }))
  await assert.rejects(k.regarderFido(), /assez récente/)
  const sans = new Cles(k.coffre, { ...o.lieux, outils: '/nulle/part' })
  await assert.rejects(sans.regarderFido(), /sudo apt install fido2-tools/)
  b.retirer()
})

test('deux clés de sécurité, celle de tous les jours et celle du tiroir : chacune ouvre', { skip: OUTILS, timeout: 60000 }, async (t) => {
  const { o, c, k, ouvrir } = await neuf(t), une = new CleSimulee({ code: PIN }), autre = new CleSimulee({ code: '771204' })
  let b = await o.fido(une)
  await k.ajouterFido({ nom: 'Tous les jours', code: PIN, phrase: PHRASE })
  b.retirer()
  b = await o.fido(autre)
  await k.ajouterFido({ nom: 'Le tiroir', code: '771204', phrase: PHRASE })
  c.fermer()
  for (const [cle, code, nom] of [[autre, '771204', 'Le tiroir'], [une, PIN, 'Tous les jours']]) {
    b.retirer()
    b = await o.fido(cle)
    const avant = cle.touches, x = ouvrir()
    await assert.rejects(x.k.ouvrir({ genre: 'fido' }, '000111'), /Encore 7 essais/)
    assert.equal(cle.essais, 7, 'un code faux n’est compté qu’une fois')
    await x.k.ouvrir({ genre: 'fido' }, code)
    assert.deepEqual([x.c.journal()[0].nom, cle.touches - avant], [nom, 1], 'une seule touche, même avec deux clés connues')
    x.c.fermer()
  }
  b.retirer()
})

test('le fichier d’une clé de sécurité, abîmé dans le coffre : c’est dit en clair, tout de suite', { skip: OUTILS, timeout: 60000 }, async (t) => {
  const { o, racine, c, k, ouvrir } = await neuf(t), cle = new CleSimulee({ code: PIN }), b = await o.fido(cle), { id } = await k.ajouterFido({ code: PIN, phrase: PHRASE }), chez = (f) => join(racine, 'cles', `fido-${id}.${f}`), bons = { txt: readFileSync(chez('txt')), age: readFileSync(chez('age')) }
  c.fermer()
  const abimer = {
    'un caractère de travers': () => writeFileSync(chez('txt'), bons.txt.toString().replace(/(AGE-PLUGIN-FIDO2PRF-1.{20})(.)/, (_, x, y) => `${x}${y === 'Q' ? 'P' : 'Q'}`)),
    'un identifiant vide': () => writeFileSync(chez('txt'), ''),
    'plus d’identifiant': () => rmSync(chez('txt')),
    'un tube à sa place': () => { rmSync(chez('txt')); execFileSync('mkfifo', [chez('txt')]) },
    'un fichier coupé': () => writeFileSync(chez('age'), bons.age.subarray(0, -5)),
    'un octet changé': () => { const x = Buffer.from(bons.age); x[x.length - 3] ^= 1; writeFileSync(chez('age'), x) },
    'un entête changé': () => writeFileSync(chez('age'), Buffer.from(bons.age.toString('latin1').replace(/\n([A-Za-z0-9+/]{4})/, '\nAAAA'), 'latin1')),
  }
  for (const [quoi, faire] of Object.entries(abimer)) {
    faire()
    const depart = performance.now()
    await assert.rejects(ouvrir().k.ouvrir({ genre: 'fido' }, PIN), (e) => e.code === 'abimee' && /^Le fichier de cette clé est abîmé\. Ouvrez avec la phrase/.test(e.message), quoi)
    assert.ok(performance.now() - depart < 3000, quoi)
    for (const x of ['txt', 'age']) { rmSync(chez(x), { force: true }); writeFileSync(chez(x), bons[x]) }
  }
  await ouvrir().k.ouvrir({ genre: 'fido' }, PIN)
  b.retirer()
})

test('une clé de sécurité d’avant un changement de clé, restée dans le dossier : la bonne ouvre, et la remplace', { skip: OUTILS, timeout: 60000 }, async (t) => {
  const { o, racine, c, k, ouvrir } = await neuf(t), cle = new CleSimulee({ code: PIN }), b = await o.fido(cle), { id: vieille } = await k.ajouterFido({ code: PIN, phrase: PHRASE }), garde = dossierJetable('garde'), neuve = tirer(), remettre = () => { mkdirSync(join(racine, 'cles'), { recursive: true }); for (const x of ['age', 'txt']) copyFileSync(join(garde, x), join(racine, 'cles', `fido-${vieille}.${x}`)) }
  for (const x of ['age', 'txt']) copyFileSync(join(racine, 'cles', `fido-${vieille}.${x}`), join(garde, x))
  await c.renouveler(PHRASE, neuve)
  remettre()
  c.fermer()
  const x = ouvrir()
  await assert.rejects(x.k.ouvrir({ genre: 'fido' }, PIN), (e) => e.code === 'perimee' && /ajoutez-la de nouveau/.test(e.message))
  await x.c.ouvrir(neuve)
  const { id } = await x.k.ajouterFido({ code: PIN, phrase: neuve })
  assert.deepEqual((await x.k.lister()).map((y) => y.id), [id])
  await assert.rejects(x.k.ajouterFido({ code: PIN, phrase: neuve }), /ouvre déjà ce coffre/)
  x.c.fermer()
  // Revenue encore une fois, et la première à être essayée : une touche de plus, et le coffre s'ouvre.
  remettre()
  utimesSync(join(racine, 'cles', `fido-${vieille}.age`), new Date(), new Date(Date.now() + 5000))
  const y = ouvrir(), avant = cle.touches
  await y.k.ouvrir({ genre: 'fido' }, PIN)
  assert.deepEqual([y.k.tenue.id, cle.touches - avant], [id, 2])
  b.retirer()
})

test('la phrase oubliée, deux clés branchées : chacune avec son code', { skip: OUTILS, timeout: 60000 }, async (t) => {
  const { o, c, k, ouvrir } = await neuf(t), b = await o.fido(new CleSimulee({ code: PIN })), u = o.usb('sdz'), { id } = await k.ajouterUsb({ point: u.point, code: CODE, phrase: PHRASE })
  await k.ajouterFido({ code: PIN, phrase: PHRASE })
  c.fermer()
  const x = ouvrir(), [usb, fido] = (await x.k.dehors()).cles
  assert.deepEqual([usb.genre, usb.id, fido.genre], ['usb', id, 'fido'])
  await x.k.ouvrir(fido, PIN)
  assert.equal(x.k.tenue.genre, 'fido')
  const [une, deux] = [tirer(), tirer()]
  await assert.rejects(x.k.changerPhrase(usb, PIN, une), /pas le bon code/)
  await x.k.changerPhrase(fido, PIN, une)
  assert.equal(await ouvrir().c.motsAvec(une), x.c.mots)
  await x.k.changerPhrase(usb, CODE, deux)
  assert.equal(await ouvrir().c.motsAvec(deux), x.c.mots)
  b.retirer()
})

test('le format est celui de la bibliothèque : un navigateur, ou le greffon d’age, l’ouvrirait avec la même clé', { skip: OUTILS, timeout: 60000 }, async (t) => {
  const { o, racine, c, k } = await neuf(t), cle = new CleSimulee({ code: PIN }), b = await o.fido(cle), { id } = await k.ajouterFido({ code: PIN, phrase: PHRASE }), identite = readFileSync(join(racine, 'cles', `fido-${id}.txt`), 'utf8').split('\n')[1]
  // Ce que ferait un navigateur : préparer les sels, les passer à la clé, avec le code et une touche.
  const vrai = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  t.after(() => { Object.defineProperty(globalThis, 'navigator', vrai) })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { credentials: { get: async ({ publicKey: p }) => {
    const x = cle.identifiants.get(Buffer.from(p.allowCredentials[0].id).toString('hex')), un = (s) => createHmac('sha256', x.secrets[1]).update(createHash('sha256').update('WebAuthn PRF\0').update(s).digest()).digest()
    assert.deepEqual([p.rpId, x.chez, p.allowCredentials[0].transports], ['coffre.etabli.invalid', 'coffre.etabli.invalid', ['usb']])
    return { getClientExtensionResults: () => ({ prf: { results: { first: un(p.extensions.prf.eval.first), second: un(p.extensions.prf.eval.second) } } }) }
  } } } })
  const d = new Decrypter()
  d.addIdentity(new webauthn.WebAuthnIdentity({ identity: identite }))
  assert.equal((await d.decrypt(readFileSync(join(racine, 'cles', `fido-${id}.age`)), 'text')).trim(), c.mots)
  b.retirer()
})

test('le code d’une clé de sécurité ne se voit ni dans la liste des programmes, ni dans son environnement', { skip: OUTILS, timeout: 60000 }, async (t) => {
  const { o, c, k, ouvrir } = await neuf(t), cle = new CleSimulee({ code: PIN }), b = await o.fido(cle)
  await k.ajouterFido({ code: PIN, phrase: PHRASE })
  c.fermer()
  Object.assign(cle, { touchee: false, patience: 20000 })
  const x = ouvrir(), attend = x.k.ouvrir({ genre: 'fido' }, PIN)
  await new Promise((ok) => { setTimeout(ok, 500) })
  const { pid } = x.k.appareils.enCours, lu = readFileSync(`/proc/${pid}/cmdline`, 'latin1') + readFileSync(`/proc/${pid}/environ`, 'latin1')
  assert.match(lu, /fido2-assert/)
  assert.ok(!lu.includes(PIN))
  assert.equal(execFileSync('ps', ['-o', 'tty=', '-p', String(pid)], { encoding: 'utf8' }).trim(), '?', 'sans terminal')
  cle.touchee = true
  await attend
  b.retirer()
})
