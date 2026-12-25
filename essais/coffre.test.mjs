import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { randomBytes } from 'node:crypto'
import { entropyToMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/french.js'
import { Coffre, typeDe } from '../principal/coffre/coffre.js'
import { MOTS, SOLIDE, couper, enMots, normaliser, nouvelleCle, recoller, solidite, tirer, verifierMots } from '../principal/coffre/mots.js'
import { fichiersDe, oublierVignettes } from '../principal/coffre/originaux.js'
import * as tar from '../principal/coffre/tar.js'
import { dossierJetable } from './exemples.mjs'

const PHRASE = 'homard-festival-nuisible-frontal-calomnie-ruser-recolter-barque'
const VITE = { travail: 10 } // le vrai coût est essayé une fois, plus bas
const lire = (c) => readFileSync(c), rejette = (p, m) => assert.rejects(p, m)
async function neuf(options = {}) {
  const d = dossierJetable('coffre'), racine = join(d, 'Coffre'), c = new Coffre(racine, { ...VITE, memoire: join(d, 'vu.json'), ...options }), { mots } = await c.creer(PHRASE)
  return { d, racine, c, mots, rouvrir: async (phrase = PHRASE) => { const r = new Coffre(racine, { ...VITE, memoire: join(d, 'vu.json') }); await r.ouvrir(phrase); return r }, blobs: () => readdirSync(join(racine, 'documents')).sort() }
}
const mettre = (c, nom, contenu, plus = {}) => c.ajouter({ nom, octets: Buffer.from(contenu), ...plus })

// ---------- les mots ----------
test('24 mots disent une clé de 256 bits, comme BIP-39, et une faute se voit', () => {
  const cle = nouvelleCle(), mots = enMots(cle)
  assert.equal(entropyToMnemonic(cle, wordlist).normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).join('-'), mots)
  assert.equal(new Set(MOTS.map((m) => m.slice(0, 4))).size, 2048)
  const l = mots.split('-')
  assert.equal(verifierMots(l.map((m) => m.slice(0, 4).toUpperCase()).join('  ')), mots, 'quatre lettres suffisent')
  assert.throws(() => verifierMots(l.slice(1).join(' ')), /il y en a 23/)
  assert.throws(() => verifierMots([...l.slice(0, 5), 'zzzz', ...l.slice(6)].join(' ')), /Le mot 6, « zzzz »/)
  let vues = 0
  for (let i = 0; i < 23; i++) { if (l[i] === l[i + 1]) continue; const e = [...l]; [e[i], e[i + 1]] = [e[i + 1], e[i]]; try { verifierMots(e.join(' ')) } catch { vues++ } }
  assert.ok(vues >= 21, `deux mots échangés : ${vues} fois vus sur 23`)
})

test('deux moitiés de feuille redonnent la clé, dans les deux sens ; une seule ne donne rien', () => {
  const mots = enMots(nouvelleCle()), [a, b] = couper(mots)
  assert.deepEqual([recoller(a, b), recoller(b, a)], [mots, mots])
  assert.ok(![a, b].includes(mots) && couper(mots)[0] !== a)
})

test('la phrase : huit mots tirés au hasard passent, les phrases faciles non', () => {
  for (let i = 0; i < 200; i++) assert.equal(solidite(tirer()), 88)
  for (const p of ['motdepasse', 'Azerty123!', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'J’aime mon chat', 'homard homard homard homard homard homard homard homard', '01/01/2000 01/01/2000', 'Tr0ub4dor&3', 'Je vais à la plage demain matin avec maman', 'Il était une fois, dans la ville de Foix, une marchande de foie', 'MonChatEstTresBeauEtIlDortBien2024!']) assert.ok(solidite(p) < SOLIDE, `${p} : ${solidite(p)}`)
  assert.ok(solidite('Le facteur mauve range ses parapluies au grenier quand la lune sent la vanille froide') >= SOLIDE, 'une longue phrase inventée')
  assert.ok(solidite('x7#Kp9$mQ2!vL5&nR8*wT4zB6(yD3') >= SOLIDE, 'un long mot de passe au hasard')
  assert.equal(normaliser('  Homard FESTIVAL, nuis fron calo ruse Récolter  barque '), PHRASE)
  assert.equal(normaliser('Ma phrase À Moi'), 'Ma phrase À Moi', 'une phrase à soi est prise à la lettre')
})

// ---------- l'archive ----------
test('chaque document est une archive que « tar » ouvre, sous son vrai nom, à une taille arrondie', () => {
  const nom = `Pièce d’identité ${'très '.repeat(30)}longue – été.pdf`, corps = randomBytes(700)
  const b = Buffer.concat([tar.avant(nom, corps.length, 1.8e12), corps, tar.apres(corps.length), Buffer.alloc(9000)])
  assert.deepEqual(tar.lire(b).map((x) => [x.nom, x.contenu.equals(corps)]), [[nom, true]])
  const f = join(dossierJetable('tar'), 'x.tar')
  writeFileSync(f, b)
  assert.equal(execFileSync('tar', ['tf', f, '--quoting-style=literal'], { env: { ...process.env, LC_ALL: 'C.UTF-8' } }).toString().trim(), nom)
  assert.throws(() => tar.lire(b.subarray(0, 1600)), /abîmée/)
  for (let n = 1; n < 5e8; n = Math.ceil(n * 1.37)) { const a = tar.arrondir(n); assert.ok(a >= n && a % 512 === 0 && (n < 16384 || a <= n * 1.12 + 512), `${n} → ${a}`) }
  assert.equal(new Set(Array.from({ length: 5000 }, (_, i) => tar.arrondir(1e6 + i))).size <= 2, true, 'des tailles voisines se confondent')
})

// ---------- le coffre ----------
test('ce qu’on y met en ressort à l’identique, après l’avoir fermé', async () => {
  const { c, d, rouvrir } = await neuf(), gros = randomBytes(3 * 1024 * 1024 + 17)
  writeFileSync(join(d, 'Carte d’identité.pdf'), gros)
  const a = await c.ajouter({ chemin: join(d, 'Carte d’identité.pdf'), dossier: 'Identité', expire: '2031-05-01' })
  const b = await mettre(c, 'codes.txt', 'Code de la porte : 0000', { note: 'Immeuble' })
  assert.ok(existsSync(join(d, 'Carte d’identité.pdf')), 'l’original ne bouge pas')
  c.fermer()
  await rejette(c.lire(a.id), /verrouillé/)
  assert.throws(() => c.lister(), /verrouillé/)
  const r = await rouvrir()
  assert.ok((await r.lire(a.id)).octets.equals(gros))
  assert.equal((await r.lire(b.id)).octets.toString(), 'Code de la porte : 0000')
  assert.deepEqual(r.lister().map((x) => [x.nom, x.dossier, x.expire, x.type]), [['codes.txt', '', '', 'text/plain'], ['Carte d’identité.pdf', 'Identité', '2031-05-01', 'application/pdf']])
  assert.deepEqual(r.lister({ demande: 'immeuble' }).map((x) => x.nom), ['codes.txt'])
  assert.deepEqual(r.lister({ demande: 'IDENTITE carte' }).map((x) => x.id), [a.id])
  assert.equal(statSync(join(d, 'Coffre', 'cle.age')).mode & 0o077, 0, 'illisible pour les autres comptes')
})

test('du dehors, rien ne se lit : ni nom, ni contenu, ni taille, ni dossier', async () => {
  const { c, racine, blobs, mots } = await neuf()
  await mettre(c, 'Salaire décembre.pdf', 'SECRET-DU-DOCUMENT'.repeat(50), { dossier: 'Travail', note: 'NOTE-SECRETE' })
  await mettre(c, 'b.txt', 'x')
  const tout = (function parcourir(p) { return readdirSync(p, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? parcourir(join(p, f.name)) : [join(p, f.name)])) })(racine)
  for (const f of tout.filter((x) => !x.endsWith('LISEZ-MOI.txt'))) {
    const t = lire(f).toString('latin1')
    assert.match(t, /^age-encryption\.org\/v1\n-> scrypt \S+ \d+\n/, f)
    for (const s of ['SECRET', 'Salaire', 'Travail', 'NOTE', 'etabli.json', ...PHRASE.split('-'), ...mots.split('-').filter((m) => m.length > 6)]) assert.ok(!t.includes(s) && !f.includes(s), `${s} dans ${f}`)
  }
  const tailles = blobs().map((f) => statSync(join(racine, 'documents', f)).size)
  assert.equal(new Set(tailles).size, 1, 'un petit et un très petit document ont la même taille')
  assert.ok(blobs().every((f) => /^[0-9a-f]{32}\.age$/.test(f)))
})

test('une mauvaise phrase n’ouvre rien ; la bonne coûte un gigaoctet de mémoire et du temps', async () => {
  const { c, racine, rouvrir } = await neuf({ travail: undefined })
  assert.match(lire(join(racine, 'cle.age')).toString('latin1'), /^age-encryption\.org\/v1\n-> scrypt \S+ 20\n/, 'le vrai coût')
  c.fermer()
  await rejette(rouvrir(PHRASE.replace('homard', 'abolir')), (e) => e.code === 'phrase')
  assert.equal((await rouvrir()).etat().documents, 0)
})

test('une phrase trop facile est refusée, à la création comme au changement', async () => {
  await rejette(new Coffre(join(dossierJetable(), 'Coffre'), VITE).creer('mon chien rex'), (e) => e.code === 'faible')
  const { c } = await neuf()
  await rejette(c.changerPhrase(PHRASE, 'azerty azerty azerty'), (e) => e.code === 'faible')
  await rejette(c.creer(PHRASE), /déjà un coffre/)
})

test('changer la phrase ; la perdre, et rouvrir avec la feuille de secours', async () => {
  const { c, mots, racine, rouvrir } = await neuf(), deux = 'barque-recolter-ruser-calomnie-frontal-nuisible-festival-homard', trois = 'abolir-navire-homard-ruser-barque-festival-nuisible-frontal'
  const { id } = await mettre(c, 'a.txt', 'contenu')
  await rejette(c.changerPhrase(deux, trois), /pas la bonne phrase/)
  await c.changerPhrase(PHRASE, deux)
  await rejette(rouvrir(), /pas la bonne phrase/)
  assert.equal((await (await rouvrir(deux)).lire(id)).octets.toString(), 'contenu')
  await rejette(c.secours(PHRASE), /pas la bonne phrase/)
  assert.equal(await c.secours(deux), mots)
  rmSync(join(racine, 'cle.age'))
  assert.ok(await Coffre.existe(racine), 'sans sa clé, c’est encore un coffre')
  await rejette(new Coffre(racine, VITE).ouvrirAvecMots(enMots(nouvelleCle()), trois), (e) => e.code === 'mots')
  assert.ok(!existsSync(join(racine, 'cle.age')))
  await new Coffre(racine, VITE).ouvrirAvecMots(mots.replaceAll('-', ' '), trois)
  assert.equal((await (await rouvrir(trois)).lire(id)).octets.toString(), 'contenu')
})

// ---------- attaques et accidents ----------
test('un octet changé, un fichier coupé, deux documents échangés : jamais un faux document', async () => {
  const { c, racine } = await neuf(), a = await mettre(c, 'a.txt', 'A'.repeat(40000)), b = await mettre(c, 'b.txt', 'B'.repeat(40000))
  const f = (id) => join(racine, 'documents', c.trouver(id).fichier), bon = lire(f(a.id))
  for (const place of [30, 120, 200, 5000, bon.length - 5]) { const x = Buffer.from(bon); x[place] ^= 1; writeFileSync(f(a.id), x); await rejette(c.lire(a.id), /abîmé/, `octet ${place}`) }
  for (const n of [bon.length - 1, bon.length - 16, 20000, 0]) { writeFileSync(f(a.id), bon.subarray(0, n)); await rejette(c.lire(a.id), /abîmé/, `coupé à ${n}`) }
  writeFileSync(f(a.id), Buffer.concat([bon, Buffer.alloc(100)]))
  await rejette(c.lire(a.id), /abîmé/, 'rallongé')
  copyFileSync(f(b.id), f(a.id))
  await rejette(c.lire(a.id), /empreinte a changé/, 'l’autre document, pourtant bien chiffré')
  assert.equal((await c.verifier()).abimes.length, 1)
  writeFileSync(f(a.id), bon)
  assert.deepEqual((await c.verifier()).abimes, [])
  assert.equal(c.etat().verifie.abimes, 0)
})

test('un vieux coffre remis à la place du dernier est signalé', async () => {
  const { c, racine, d, rouvrir } = await neuf()
  await mettre(c, 'a.txt', 'un')
  cpSync(racine, join(d, 'vieux'), { recursive: true })
  await mettre(c, 'b.txt', 'deux')
  await mettre(c, 'c.txt', 'trois')
  c.fermer()
  rmSync(racine, { recursive: true })
  renameSync(join(d, 'vieux'), racine)
  const r = await rouvrir()
  assert.ok(r.alertes.ancien.version > 0)
  assert.equal(r.etat().documents, 1)
  assert.equal((await rouvrir()).alertes.ancien, undefined, 'dit une fois')
})

test('liste perdue ou abîmée : l’avant-dernière, puis les documents eux-mêmes', async () => {
  const { c, racine, rouvrir } = await neuf()
  await mettre(c, 'Diplôme.pdf', 'le diplôme', { dossier: 'Études', note: 'original chez les parents' })
  await mettre(c, 'b.txt', 'deux')
  c.fermer()
  writeFileSync(join(racine, 'index.age'), 'n’importe quoi')
  const gardees = () => readdirSync(join(racine, '.anciens')).filter((n) => n.startsWith('index-')).map((n) => [n, readFileSync(join(racine, '.anciens', n)).toString('hex')]), avant = gardees()
  let r = await rouvrir()
  assert.match(r.alertes.index, /abîmée/)
  assert.deepEqual(r.lister().map((x) => x.nom).sort(), ['Diplôme.pdf', 'b.txt'])
  assert.deepEqual(gardees(), avant, 'les bonnes listes d’avant n’ont pas été remplacées par l’abîmée')
  assert.equal(readdirSync(join(racine, '.anciens')).filter((n) => n.startsWith('abimee-')).length, 1, 'gardée à part')
  assert.equal((await rouvrir()).alertes.index, undefined, 'dit une fois')
  r.fermer()
  rmSync(join(racine, 'index.age'))
  rmSync(join(racine, '.anciens'), { recursive: true })
  r = await rouvrir()
  assert.equal(r.alertes.retrouves, 2)
  assert.deepEqual(r.lister({ demande: 'diplome' }).map((x) => [x.nom, x.dossier, x.note]), [['Diplôme.pdf', 'Études', 'original chez les parents']])
})

test('une panne juste avant d’écrire la liste ne perd pas le document', async () => {
  const { c, rouvrir, blobs } = await neuf()
  c.ecrireIndex = async () => { throw new Error('panne') }
  await rejette(mettre(c, 'presque.txt', 'perdu ?'), /panne/)
  assert.equal(c.lister().length, 0)
  const r = await rouvrir()
  assert.deepEqual([r.lister().map((x) => x.nom), blobs().length], [['presque.txt'], 1])
})

test('le coffre changé ailleurs pendant qu’il est ouvert : rien n’est écrasé', async () => {
  const { c, rouvrir } = await neuf(), autre = await rouvrir()
  await rejette(mettre(c, 'a.txt', 'a'), (e) => e.code === 'change')
  await mettre(autre, 'b.txt', 'b')
  assert.deepEqual((await rouvrir()).lister().map((x) => x.nom).sort(), ['a.txt', 'b.txt'], 'les deux sont là')
})

test('la corbeille : on en ressort, on la vide, et le fichier quitte le disque', async () => {
  const { c, rouvrir, blobs } = await neuf(), a = await mettre(c, 'a.txt', 'a'), b = await mettre(c, 'b.txt', 'b')
  await c.jeter(a.id)
  await c.jeter(b.id)
  await c.reprendre(b.id)
  assert.deepEqual([c.lister().length, c.lister({ corbeille: true }).map((x) => x.nom), blobs().length], [1, ['a.txt'], 2])
  assert.equal(await c.effacer(), 1)
  assert.equal(blobs().length, 1)
  await c.jeter(b.id)
  c.trouver(b.id).supprime = new Date(Date.now() - 31 * 864e5).toISOString()
  await c.changer(() => {})
  assert.deepEqual([(await rouvrir()).lister({ corbeille: true }).length, blobs().length], [0, 1], 'après trente jours, la liste l’oublie')
  await rouvrir()
  assert.equal(blobs().length, 0)
})

test('le même document deux fois n’en fait qu’un ; une note modifiée garde celle d’avant', async () => {
  const { c, blobs } = await neuf(), a = await mettre(c, 'note.txt', 'un')
  assert.deepEqual(await mettre(c, 'copie.txt', 'un'), { id: a.id, nom: 'note.txt', deja: true })
  assert.equal(blobs().length, 1)
  await c.remplacer(a.id, Buffer.from('deux'), { nom: 'Ma note.txt' })
  assert.equal((await c.lire(a.id)).octets.toString(), 'deux')
  const [avant] = c.lister({ corbeille: true })
  assert.equal((await c.lire(avant.id)).octets.toString(), 'un')
  await c.modifier(a.id, { texte: 'mots retrouvés', dossier: 'Divers' })
  assert.equal(c.lister({ demande: 'retrouves' }).length, 1)
})

test('une nouvelle clé : l’ancienne feuille n’ouvre plus rien, et rien ne manque', async () => {
  const { c, d, racine, mots, rouvrir } = await neuf(), gros = randomBytes(200000), a = await mettre(c, 'a.bin', gros, { note: 'n' })
  await c.jeter((await mettre(c, 'b.txt', 'b')).id)
  const vieux = readdirSync(join(racine, 'documents'))
  await rejette(c.renouveler('barque-recolter-ruser-calomnie-frontal-nuisible-festival-homard'), /pas la bonne phrase/)
  const { mots: neufs } = await c.renouveler(PHRASE)
  assert.notEqual(neufs, mots)
  assert.ok((await c.lire(a.id)).octets.equals(gros), 'le coffre reste ouvert')
  assert.ok(!readdirSync(join(racine, 'documents')).some((f) => vieux.includes(f)))
  assert.deepEqual(readdirSync(d).sort(), ['Coffre', 'vu.json'], 'aucun reste de l’ancien')
  await rejette(new Coffre(racine, VITE).ouvrirAvecMots(mots, PHRASE), (e) => e.code === 'mots')
  const r = await rouvrir()
  assert.deepEqual([r.lister().map((x) => [x.nom, x.note]), r.lister({ corbeille: true }).length, r.alertes], [[['a.bin', 'n']], 1, {}])
})

test('un changement de clé coupé net se répare au lancement', async () => {
  for (const cas of ['avant', 'pendant', 'apres']) {
    const { c, racine, rouvrir } = await neuf()
    await mettre(c, 'a.txt', 'là')
    c.fermer()
    if (cas === 'avant') mkdirSync(`${racine}.nouveau`)
    if (cas === 'pendant') { cpSync(racine, `${racine}.nouveau`, { recursive: true }); renameSync(racine, `${racine}.ancien`) }
    if (cas === 'apres') cpSync(racine, `${racine}.ancien`, { recursive: true })
    await Coffre.reparer(racine)
    assert.deepEqual([existsSync(`${racine}.nouveau`), existsSync(`${racine}.ancien`)], [false, false], cas)
    assert.equal((await rouvrir()).lister().length, 1, cas)
  }
})

test('un dossier piégé n’empêche ni d’ouvrir, ni de lire le reste', async () => {
  const { racine, c, rouvrir } = await neuf(), { id } = await mettre(c, 'a.txt', 'bon'), doc = (n) => join(racine, 'documents', `${n.repeat(32)}.age`)
  symlinkSync('/dev/zero', doc('a')) // une lecture sans fin
  writeFileSync(doc('b'), 'age-encryption.org/v1\n-> scrypt AAAAAAAAAAAAAAAAAAAAAA 20\nAAAA\n--- AAAA\n') // un gigaoctet et trois secondes, pour rien
  writeFileSync(doc('c'), '')
  truncateSync(doc('c'), 5 * 1024 ** 3) // cinq gigaoctets de vide, qui n'occupent rien
  mkdirSync(doc('d'))
  const debut = Date.now(), r = await rouvrir()
  assert.ok(Date.now() - debut < 1500, `${Date.now() - debut} ms`)
  assert.equal(r.etat().alertes.illisibles.length, 4)
  assert.equal((await r.lire(id)).octets.toString(), 'bon')
  assert.ok(existsSync(doc('b')), 'rien n’y a été touché')
})

test('un nom piégé reste un nom', async () => {
  const { c } = await neuf()
  await mettre(c, '../../../etc/passwd\n\u0000', 'x')
  const [x] = c.lister()
  assert.ok(!/[/\\\n\0]/.test(x.nom), x.nom)
  assert.deepEqual(['a.PDF', 'b.jpeg', 'c.html', 'd.svg', 'e'].map(typeDe), ['application/pdf', 'image/jpeg', 'text/plain', 'application/octet-stream', 'application/octet-stream'])
})

// ---------- sans Établi ----------
test('l’outil « age » ouvre tout, sans Établi', { skip: spawnSync('age', ['--version']).status !== 0 && 'age n’est pas installé' }, async () => {
  const { c, racine, mots } = await neuf()
  const { id } = await mettre(c, 'Lettre à garder.txt', 'Dans vingt ans, encore lisible.')
  // « age » lit la phrase sur un vrai terminal : « script » en fait un.
  const ouvrir = (fichier, secret, vers) => { const r = spawnSync('python3', ['-I', '-c', TERMINAL, 'age', '-d', '-o', vers, fichier], { input: secret }); assert.equal(r.status, 0, r.stdout.toString() + r.stderr) }
  const d = dossierJetable('age')
  ouvrir(join(racine, 'cle.age'), PHRASE, join(d, 'cle'))
  assert.equal(lire(join(d, 'cle')).toString().trim(), mots)
  ouvrir(join(racine, 'documents', c.trouver(id).fichier), mots, join(d, 'x.tar'))
  execFileSync('tar', ['xf', join(d, 'x.tar'), '-C', d])
  assert.equal(lire(join(d, 'Lettre à garder.txt')).toString(), 'Dans vingt ans, encore lisible.')
  ouvrir(join(racine, 'index.age'), mots, join(d, 'index'))
  assert.equal(JSON.parse(lire(join(d, 'index')).toString()).documents[0].nom, 'Lettre à garder.txt')
})
const TERMINAL = `
import os, pty, sys, time
secret = sys.stdin.buffer.read()
pid, fd = pty.fork()
if pid == 0: os.execvp(sys.argv[1], sys.argv[1:])
vu = b''
while b'passphrase' not in vu: vu += os.read(fd, 1024)
time.sleep(0.2); os.write(fd, secret + b'\\n')
try:
    while True:
        x = os.read(fd, 1024)
        if not x: break
        vu += x
except OSError: pass
code = os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])
sys.stdout.buffer.write(vu); sys.exit(code)
`

// ---------- un coffre d'avant ----------
test('un document effacé se reprend dans un coffre d’avant, sans rien y changer, même si la clé a changé depuis', async () => {
  const { d, racine, c, blobs } = await neuf(), avant = join(d, 'Retrouvé', 'Coffre')
  const { id } = await mettre(c, 'Diplôme.pdf', 'licence', { dossier: 'Études', note: 'original chez mes parents', expire: '2030-01-02' })
  await mettre(c, 'Bail.pdf', 'bail')
  cpSync(racine, avant, { recursive: true })
  const image = () => readdirSync(avant, { recursive: true }).sort().map((n) => [n, statSync(join(avant, n)).mtimeMs]), copie = image()
  await c.jeter(id)
  await c.effacer()
  assert.equal(blobs().length, 1)
  const l = await c.manquants(avant)
  assert.deepEqual(l.map((x) => [x.nom, x.corbeille]), [['Diplôme.pdf', false]])
  assert.equal(await c.reprendreDe(avant, l.map((x) => x.id)), 1)
  const [r] = c.lister({ demande: 'diplome' })
  assert.deepEqual([r.dossier, r.note, r.expire, (await c.lire(r.id)).octets.toString()], ['Études', 'original chez mes parents', '2030-01-02', 'licence'])
  assert.deepEqual(await c.manquants(avant), [])
  // Une nouvelle clé, une nouvelle phrase : l'ancien coffre s'ouvre avec la phrase de son temps.
  await c.renouveler(PHRASE)
  await c.changerPhrase(PHRASE, 'abriter-bambin-cadeau-daigner-ecarter-fabuleux-galaxie-habitude')
  await c.jeter(c.lister({ demande: 'bail' })[0].id)
  await rejette(c.manquants(avant), (e) => e.code === 'phrase' && /autre clé/.test(e.message))
  await rejette(c.manquants(avant, 'ce n’est pas la bonne phrase'), /pas la bonne phrase/)
  assert.deepEqual((await c.manquants(avant, PHRASE)).map((x) => x.nom), ['Bail.pdf'])
  assert.equal(await c.reprendreDe(avant, (await c.manquants(avant, PHRASE)).map((x) => x.id), PHRASE), 1)
  await rejette(c.manquants(d), /pas de coffre dans ce dossier/)
  assert.deepEqual(image(), copie, 'l’ancien coffre n’a pas bougé')
})

// ---------- autour des documents ----------
test('la recherche garde les mots d’un document, pas son texte', async () => {
  const { c } = await neuf(), { id } = await mettre(c, 'bail.pdf', 'x')
  await c.modifier(id, { texte: `${'Le loyer est dû le 5. '.repeat(3000)} Réf. AB-1234/7, « l’Échéance » FR76 3000 6000` })
  assert.ok(c.trouver(id).texte.length < 120, c.trouver(id).texte)
  for (const q of ['loyer 5', 'ab-1234/7', 'echeance', 'fr76 6000', 'BAIL']) assert.equal(c.lister({ demande: q }).length, 1, q)
  assert.equal(c.lister({ demande: 'loyer caution' }).length, 0)
})

test('un dossier donne ses fichiers, rangés sous son nom, sans les fichiers cachés', async () => {
  const d = dossierJetable('papiers'), s = join(d, 'Impôts')
  mkdirSync(join(s, '2025'), { recursive: true })
  for (const f of ['avis.pdf', '.cache', join('2025', 'avis 2025.pdf')]) writeFileSync(join(s, f), 'x')
  writeFileSync(join(d, 'seul.pdf'), 'x')
  assert.deepEqual(await fichiersDe(s), [{ chemin: join(s, '2025', 'avis 2025.pdf'), dossier: 'Impôts' }, { chemin: join(s, 'avis.pdf'), dossier: 'Impôts' }])
  assert.deepEqual(await fichiersDe(join(d, 'seul.pdf')), [{ chemin: join(d, 'seul.pdf'), dossier: '' }])
  assert.deepEqual(await fichiersDe(join(d, 'absent')), [])
})

test('la vignette d’un original part avec lui', async () => {
  // L'exemple de la norme : file:///home/jens/photos/me.png donne ce nom.
  const cache = dossierJetable('vignettes'), nom = 'c6ee772d9e49320e97ec29a7eb5b1697.png'
  for (const t of ['normal', 'large']) { mkdirSync(join(cache, t)); for (const n of [nom, 'autre.png']) writeFileSync(join(cache, t, n), 'x') }
  await oublierVignettes('/home/jens/photos/me.png', cache)
  assert.deepEqual([readdirSync(join(cache, 'normal')), readdirSync(join(cache, 'large'))], [['autre.png'], ['autre.png']])
})
