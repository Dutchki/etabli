import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { randomBytes } from 'node:crypto'
import { entropyToMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/french.js'
import { Coffre, LISEZ_MOI, PREPARE, REMPLACE, provisoireDe, typeDe } from '../principal/coffre/coffre.js'
import { MOTS, couper, enMots, estTiree, normaliser, nouvelleCle, recoller, tirer, verifierMots } from '../principal/coffre/mots.js'
import { fichiersDe, oublierVignettes } from '../principal/coffre/originaux.js'
import { lireTexte } from '../interface/coffre/document.js'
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
/** Un fichier du coffre, abîmé d'un octet. */
const abimer = (f) => { const b = readFileSync(f); b[b.length - 40] ^= 1; writeFileSync(f, b) }
const fichierDe = (c, id) => c.chemin('documents', c.trouver(id).fichier)
/** Le coffre est connu de cet ordinateur depuis longtemps. */
const vieillir = (d) => { const f = join(d, 'vu.json'); writeFileSync(f, JSON.stringify({ ...JSON.parse(lire(f)), depuis: new Date(Date.now() - 45 * 864e5).toISOString() })) }
const DEUX = 'barque-recolter-ruser-calomnie-frontal-nuisible-festival-homard'
const plein = () => Object.assign(new Error('Le disque est plein : rien n’a été enregistré.'), { code: 'ENOSPC' })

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
  assert.ok(vues >= 18, `deux mots échangés : ${vues} fois vus sur 23`) // une fois sur 256, la somme tombe juste quand même
})

test('deux moitiés de feuille redonnent la clé, dans les deux sens ; une seule ne donne rien', () => {
  const mots = enMots(nouvelleCle()), [a, b] = couper(mots)
  assert.deepEqual([recoller(a, b), recoller(b, a)], [mots, mots])
  assert.ok(![a, b].includes(mots) && couper(mots)[0] !== a)
})

test('la phrase : huit mots tirés au hasard, et rien d’autre', () => {
  for (let i = 0; i < 200; i++) assert.ok(estTiree(tirer()))
  for (const p of ['', 'motdepasse', 'Tr0ub4dor&3', 'x7#Kp9$mQ2!vL5&nR8*wT4zB6(yD3', 'janvier février mars avril mai juin juillet août septembre octobre novembre décembre', 'homard homard homard homard homard homard homard homard', tirer(7)]) assert.ok(!estTiree(p), p)
  assert.equal(normaliser('  Homard FESTIVAL, nuis fron calo ruse Récolter  barque '), PHRASE)
  assert.equal(normaliser('Ma phrase À Moi'), 'Ma phrase À Moi', 'ce qui n’est pas fait de mots de la liste reste tel quel')
})

// ---------- l'archive ----------
test('chaque document est une archive que « tar » ouvre, sous son vrai nom, à une taille arrondie', async () => {
  const nom = `Pièce d’identité ${'très '.repeat(30)}longue – été.pdf`, corps = randomBytes(700)
  const b = Buffer.concat([tar.avant(nom, corps.length, 1.8e12), corps, tar.apres(corps.length), Buffer.alloc(9000)])
  // Lue par morceaux, quelle que soit leur coupe.
  const lue = async (octets, pas) => { const l = []; for await (const x of tar.derouler((async function* () { for (let i = 0; i < octets.length; i += pas) yield octets.subarray(i, i + pas) }()))) { if (Buffer.isBuffer(x)) l.at(-1).contenu.push(x); else l.push({ ...x, contenu: [] }) } return l.map((x) => [x.nom, x.taille, Buffer.concat(x.contenu).equals(corps)]) }
  for (const pas of [1, 511, 512, 513, 4096, 1e6]) assert.deepEqual(await lue(b, pas), [[nom, 700, true]], `par ${pas}`)
  const f = join(dossierJetable('tar'), 'x.tar')
  writeFileSync(f, b)
  assert.equal(execFileSync('tar', ['tf', f, '--quoting-style=literal'], { env: { ...process.env, LC_ALL: 'C.UTF-8' } }).toString().trim(), nom)
  for (const n of [100, 1600, 2000]) await assert.rejects(lue(b.subarray(0, n), 512), /abîmée/, `coupée à ${n}`)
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

test('la feuille d’avant un changement de clé ne prend pas la place de la bonne', async () => {
  const { c, d, racine, mots, rouvrir } = await neuf(), blobs = (r) => readdirSync(join(r, 'documents'))
  for (const n of ['passeport', 'bail', 'diplôme']) await mettre(c, `${n}.pdf`, n)
  cpSync(racine, join(d, 'sauvegarde'), { recursive: true })
  const { mots: neufs } = await c.renouveler(PHRASE, DEUX)
  await mettre(c, 'après.pdf', 'après')
  c.fermer()
  // Un document repris à la main dans une vieille sauvegarde, puis la vieille feuille, tapée par erreur : elle l'ouvre, lui seul.
  const reprendre = (n) => { for (const f of blobs(join(d, 'sauvegarde')).slice(0, n)) copyFileSync(join(d, 'sauvegarde', 'documents', f), join(racine, 'documents', f)) }
  reprendre(1)
  const cle = lire(join(racine, 'cle.age'))
  await rejette(new Coffre(racine, VITE).ouvrirAvecMots(mots, PHRASE), (e) => e.code === 'mots' && /que 1 fichier sur/.test(e.message))
  assert.ok(lire(join(racine, 'cle.age')).equals(cle))
  assert.deepEqual([(await rouvrir(DEUX)).lister().length], [4])
  // Deux coffres mêlés, où les vieux documents sont les plus nombreux : la clé remplacée reste, à part, et suit un changement de clé.
  reprendre(3)
  for (const f of blobs(racine).filter((f) => !blobs(join(d, 'sauvegarde')).includes(f)).slice(0, 2)) rmSync(join(racine, 'documents', f))
  for (const x of ['index.age', '.anciens']) rmSync(join(racine, x), { recursive: true })
  const r = new Coffre(racine, VITE)
  await r.ouvrirAvecMots(mots, PHRASE)
  assert.deepEqual([r.lister().length, r.alertes.illisibles.length], [3, 2])
  await r.renouveler(PHRASE)
  const [gardee] = readdirSync(join(racine, '.anciens')).filter((n) => n.startsWith('cle-')), vieille = new Coffre(join(d, 'vieille'), VITE)
  mkdirSync(join(d, 'vieille'))
  copyFileSync(join(racine, '.anciens', gardee), join(d, 'vieille', 'cle.age'))
  assert.equal(await vieille.motsAvec(DEUX), neufs)
})

test('une mauvaise phrase n’ouvre rien ; la bonne coûte un gigaoctet de mémoire et du temps', async () => {
  const { c, racine, rouvrir } = await neuf({ travail: undefined })
  assert.match(lire(join(racine, 'cle.age')).toString('latin1'), /^age-encryption\.org\/v1\n-> scrypt \S+ 20\n/, 'le vrai coût')
  c.fermer()
  await rejette(rouvrir(PHRASE.replace('homard', 'abolir')), (e) => e.code === 'phrase')
  assert.equal((await rouvrir()).etat().documents, 0)
})

test('une phrase inventée est refusée, à la création comme au changement', async () => {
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

test('la feuille d’un autre coffre n’ouvre rien, même quand la liste est abîmée, et ne touche pas à la clé', async () => {
  for (const vide of [false, true]) {
    const { c, racine, rouvrir, mots } = await neuf(), avant = lire(join(racine, 'cle.age'))
    if (!vide) await mettre(c, 'a.txt', 'a')
    writeFileSync(join(racine, 'index.age'), 'abîmée')
    rmSync(join(racine, '.anciens'), { recursive: true, force: true })
    await rejette(new Coffre(racine, VITE).ouvrirAvecMots(enMots(nouvelleCle()), tirer()), (e) => e.code === 'mots')
    assert.ok(lire(join(racine, 'cle.age')).equals(avant))
    if (!vide) await new Coffre(racine, VITE).ouvrirAvecMots(mots, PHRASE) // la bonne, elle, retrouve tout
    assert.equal((await rouvrir()).lister().length, vide ? 0 : 1)
  }
})

test('un coffre qui revient d’une sauvegarde garde sa corbeille, même vieille', async () => {
  const { c, d, racine, rouvrir } = await neuf(), { id } = await mettre(c, 'effacé trop vite.txt', 'x')
  await c.jeter(id)
  c.trouver(id).supprime = new Date(Date.now() - 45 * 864e5).toISOString()
  await c.changer(() => {})
  cpSync(racine, join(d, 'sauvegarde'), { recursive: true })
  await mettre(c, 'b.txt', 'b')
  c.fermer()
  rmSync(racine, { recursive: true })
  renameSync(join(d, 'sauvegarde'), racine)
  const r = await rouvrir()
  assert.deepEqual([r.alertes.doute?.quoi, r.lister({ corbeille: true }).length], ['version', 1])
  await r.admettre()
  assert.equal((await rouvrir()).lister({ corbeille: true }).length, 1, 'trente jours de plus pour y chercher')
  vieillir(d)
  const s = await rouvrir()
  assert.deepEqual([s.lister({ corbeille: true }).length, s.journal()[0].quoi], [0, 'Effacé après trente jours de corbeille'], 'ensuite, elle se vide, et le journal le dit')
  // Sur un ordinateur neuf, qui n'a jamais vu ce coffre, de même.
  const { c: e, racine: la } = await neuf(), x = await mettre(e, 'x.txt', 'x')
  await e.jeter(x.id)
  e.trouver(x.id).supprime = new Date(Date.now() - 45 * 864e5).toISOString()
  await e.changer(() => {})
  for (let i = 0; i < 2; i++) { const n = new Coffre(la, { ...VITE, memoire: join(d, 'neuf.json') }); await n.ouvrir(PHRASE); assert.equal(n.lister({ corbeille: true }).length, 1) }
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
  for (let i = 0; i < 2; i++) {
    const r = await rouvrir()
    assert.equal(r.alertes.doute?.quoi, 'version', 'dit à chaque ouverture, jusqu’à ce qu’on réponde')
    assert.equal(r.etat().documents, 1)
    if (i) await r.admettre()
  }
  assert.equal((await rouvrir()).alertes.doute, undefined)
})

test('un coffre remplacé par un autre, ou dont un document a disparu avec la liste, se voit', async () => {
  // L'ancienne clé, l'ancienne feuille : quelqu'un remet le coffre d'avant pour lire ce qu'on y mettra.
  const { c, racine, d, rouvrir } = await neuf()
  await mettre(c, 'a.txt', 'un')
  cpSync(racine, join(d, 'vieux'), { recursive: true })
  await c.renouveler(PHRASE)
  c.fermer()
  rmSync(racine, { recursive: true })
  renameSync(join(d, 'vieux'), racine)
  let r = await rouvrir()
  assert.equal(r.alertes.doute?.quoi, 'cle')
  await rejette(mettre(r, 'salaire.pdf', 'x'), (e) => e.code === 'doute')
  await r.admettre()
  await mettre(r, 'salaire.pdf', 'x')
  r = await rouvrir()
  assert.deepEqual([r.alertes, r.lister().length], [{}, 2])
  // La liste et un document disparaissent ensemble : le compte n'y est plus.
  for (let i = 0; i < 3; i++) await mettre(r, `${i}.txt`, `${i}`)
  rmSync(fichierDe(r, r.lister()[0].id))
  r.fermer()
  rmSync(join(racine, 'index.age'))
  rmSync(join(racine, '.anciens'), { recursive: true })
  r = await rouvrir()
  assert.deepEqual([r.alertes.doute?.quoi, r.alertes.doute?.avait, r.alertes.doute?.a, r.alertes.doute?.manquent], ['nombre', 5, 4, 1])
})

test('un document retiré se voit, même quand le compte y est', async () => {
  // Qui peut écrire dans le dossier, sans aucun secret, retire un document et la liste, et en copie un autre pour faire le nombre.
  const { c, racine, rouvrir } = await neuf(), [a, b] = [await mettre(c, 'testament.pdf', 'T'), await mettre(c, 'b.pdf', 'B')], [cible, autre] = [fichierDe(c, a.id), fichierDe(c, b.id)]
  c.fermer()
  copyFileSync(autre, join(racine, 'documents', `${'a'.repeat(32)}.age`))
  for (const x of [cible, join(racine, 'index.age'), join(racine, '.anciens')]) rmSync(x, { recursive: true })
  assert.deepEqual([(await rouvrir()).alertes.doute].map((x) => [x?.quoi, x?.manquent]), [['nombre', 1]])
  // Ou remet un vieux dossier, sans sa liste.
  const { c: e, d, racine: la, rouvrir: encore } = await neuf(), v = await mettre(e, 'vieux.pdf', 'V')
  cpSync(la, join(d, 'vieux'), { recursive: true })
  await e.jeter(v.id)
  await e.effacer()
  await mettre(e, 'testament.pdf', 'T')
  e.fermer()
  rmSync(la, { recursive: true })
  renameSync(join(d, 'vieux'), la)
  for (const x of ['index.age', '.anciens']) rmSync(join(la, x), { recursive: true })
  assert.equal((await encore()).alertes.doute?.quoi, 'nombre')
})

test('un coffre qui n’a pas la bonne clé ne reçoit ni document, ni note, ni autre clé', async () => {
  const { c, d, racine, rouvrir } = await neuf(), { id } = await mettre(c, 'carte.pdf', 'C')
  cpSync(racine, join(d, 'vieux'), { recursive: true })
  await c.renouveler(PHRASE)
  c.fermer()
  rmSync(racine, { recursive: true })
  renameSync(join(d, 'vieux'), racine)
  const r = await rouvrir(), refuse = (p) => rejette(p, (e) => e.code === 'doute')
  await refuse(mettre(r, 'n.txt', 'n'))
  await refuse(r.modifier(id, { note: 'PIN : 4242' }))
  await refuse(r.remplacer(id, Buffer.from('PIN')))
  await refuse(r.renouveler(PHRASE))
  await r.modifier(id, { texte: 'les mots du document, pour la recherche' })
  await r.admettre()
  await r.modifier(id, { note: 'PIN : 4242' })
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
  assert.equal(r.alertes.doute, undefined, 'tout est là')
})

test('une note datée, et une panne juste avant la liste : la version prouvée reste, et pas à la corbeille', async () => {
  const { c, d, racine } = await neuf(), { id } = await mettre(c, 'testament.txt', 'daté'), coupe = join(d, 'coupé')
  await c.changer((index) => { index.documents[0].preuve = { ots: 'AAAA', demandee: '2026-12-25T10:00:00.000Z' } })
  cpSync(racine, coupe, { recursive: true })
  await c.remplacer(id, Buffer.from('modifié'))
  cpSync(join(racine, 'documents'), join(coupe, 'documents'), { recursive: true }) // la liste d'avant, les fichiers d'après
  const r = new Coffre(coupe, VITE)
  await r.ouvrir(PHRASE)
  assert.deepEqual(r.lister().map((x) => [x.nom, !!x.preuve]).sort(), [['testament (version du 25 décembre 2026).txt', true], ['testament.txt', false]])
  assert.equal(r.etat().corbeille, 0)
})

test('une preuve de date perdue ici se reprend d’un coffre d’avant qui l’a', async () => {
  const { c, d, racine } = await neuf(), vieux = join(d, 'avant', 'Coffre'), { id } = await mettre(c, 'testament.txt', 'daté'), preuve = (bloc) => c.changer((index) => { const x = index.documents.find((y) => y.id === id); if (bloc === null) delete x.preuve; else x.preuve = { ots: 'AAAA', demandee: '2026-12-25T10:00:00.000Z', ...(bloc ? { bloc } : {}) } })
  await preuve({ hauteur: 981549, date: '2026-12-25T11:52:22.000Z', temoins: 2 })
  mkdirSync(join(d, 'avant'))
  cpSync(racine, vieux, { recursive: true })
  assert.deepEqual(await c.manquants(vieux), [], 'la même preuve est ici')
  for (const etat of [null, undefined]) { // perdue, ou redemandée depuis et encore en attente
    await preuve(etat)
    const l = await c.manquants(vieux)
    assert.deepEqual(l.map((x) => [x.nom, x.preuve]), [['testament.txt', true]])
    assert.equal(await c.reprendreDe(vieux, [l[0].id]), 1)
    assert.deepEqual([c.lister().length, c.lister()[0].preuve.etat, c.lister()[0].preuve.hauteur], [1, 'faite', 981549])
  }
})

test('un dossier disparu, un nom pris : une phrase, et rien d’écrasé', async () => {
  const { c, d } = await neuf(), { id } = await mettre(c, 'a.txt', 'a'), la = join(d, 'pris.txt')
  writeFileSync(la, 'déjà là')
  await assert.rejects(c.exporter(id, join(d, 'clé USB', 'a.txt')), /Ce dossier n’est plus là/)
  await assert.rejects(c.exporter(id, join(la, 'a.txt')), /Ce dossier n’est plus là/)
  await assert.rejects(c.exporter(id, la), /vient de prendre ce nom/)
  assert.equal(readFileSync(la, 'utf8'), 'déjà là')
  await c.exporter(id, la, { remplacer: true })
  assert.equal(readFileSync(la, 'utf8'), 'a')
})

test('la liste perdue, une note garde sa dernière version, et toutes les autres vont à la corbeille', async () => {
  for (let essai = 0; essai < 6; essai++) { // les noms de fichiers sont au hasard, l'ordre où on les retrouve aussi
    const { c, racine, rouvrir } = await neuf(), { id } = await mettre(c, 'codes.txt', 'version 0')
    for (let i = 1; i < 4; i++) { await new Promise((ok) => { setTimeout(ok, 3) }); await c.remplacer(id, Buffer.from(`version ${i}`)) }
    c.fermer()
    rmSync(join(racine, 'index.age'))
    rmSync(join(racine, '.anciens'), { recursive: true })
    const r = await rouvrir(), lire = async (x) => (await r.lire(x.id)).octets.toString()
    assert.deepEqual([await Promise.all(r.lister().map(lire)), (await Promise.all(r.lister({ corbeille: true }).map(lire))).sort()], [['version 3'], ['version 0', 'version 1', 'version 2']])
    assert.ok(r.lister({ corbeille: true }).every((x) => x.nom === 'codes (avant).txt'))
  }
})

test('une panne juste avant d’écrire la liste ne perd pas le document', async () => {
  const { c, rouvrir, blobs } = await neuf()
  c.ecrireIndex = async () => { throw new Error('panne') }
  await rejette(mettre(c, 'presque.txt', 'perdu ?'), /panne/)
  assert.equal(c.lister().length, 0)
  // Et ce qu'elle a laissé d'à moitié écrit s'en va.
  const restes = [['documents', `${'a'.repeat(32)}.age.tmp`], ['.', '.cle.age.0123abcd.tmp'], ['.', '.index.age.0123abcd.tmp'], ['.anciens', '.index-000000001.age.0123abcd.tmp']]
  mkdirSync(c.chemin('.anciens'), { recursive: true })
  for (const x of restes) writeFileSync(c.chemin(...x), 'à moitié')
  const r = await rouvrir()
  assert.deepEqual([r.lister().map((x) => x.nom), blobs().length, restes.filter((x) => existsSync(c.chemin(...x)))], [['presque.txt'], 1, []])
})

test('le coffre changé ailleurs pendant qu’il est ouvert : rien n’est écrasé', async () => {
  const { c, rouvrir } = await neuf(), autre = await rouvrir()
  await rejette(mettre(c, 'a.txt', 'a'), (e) => e.code === 'change')
  await mettre(autre, 'b.txt', 'b')
  assert.deepEqual((await rouvrir()).lister().map((x) => x.nom).sort(), ['a.txt', 'b.txt'], 'les deux sont là')
})

test('« rien n’est perdu » : une note qui n’a pas pu entrer dans la liste revient avec son nouveau texte', async () => {
  const { c, rouvrir } = await neuf(), { id } = await mettre(c, 'note.txt', 'avant'), autre = await rouvrir()
  await mettre(autre, 'b.txt', 'b')
  await rejette(c.remplacer(id, Buffer.from('après')), (e) => e.code === 'change')
  const r = await rouvrir()
  assert.equal((await r.lire(id)).octets.toString(), 'après')
  assert.deepEqual(await Promise.all(r.lister({ corbeille: true }).map(async (x) => (await r.lire(x.id)).octets.toString())), ['avant'])
})

test('la corbeille : on en ressort, on la vide, et le fichier quitte le disque', async () => {
  const { c, d, rouvrir, blobs } = await neuf(), a = await mettre(c, 'a.txt', 'a'), b = await mettre(c, 'b.txt', 'b')
  await c.jeter(a.id)
  await c.jeter(b.id)
  await c.reprendre(b.id)
  assert.deepEqual([c.lister().length, c.lister({ corbeille: true }).map((x) => x.nom), blobs().length], [1, ['a.txt'], 2])
  assert.deepEqual(await c.effacer(), { effaces: 1, gardent: [] })
  assert.equal(blobs().length, 1)
  await c.jeter(b.id)
  c.trouver(b.id).supprime = new Date(Date.now() - 31 * 864e5).toISOString()
  await c.changer(() => {})
  vieillir(d)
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

test('remettre l’original d’un document abîmé ou absent le répare', async () => {
  for (const mal of [abimer, rmSync]) {
    const { c, rouvrir, blobs } = await neuf(), { id } = await mettre(c, 'Diplôme.pdf', 'licence', { note: 'original' })
    mal(fichierDe(c, id))
    const r = await rouvrir()
    assert.deepEqual(await mettre(r, 'copie.pdf', 'licence'), { id, nom: 'Diplôme.pdf', repare: true })
    assert.deepEqual([(await r.lire(id)).octets.toString(), r.lister()[0].note, blobs().length, r.alertes.manquent], ['licence', 'original', 1, undefined])
    assert.deepEqual((await rouvrir()).alertes, {})
  }
})

test('un document qui ne se relit pas une fois écrit n’est pas dit rangé', async () => {
  const { c, blobs } = await neuf(), vrai = c.parcourir
  c.parcourir = async function (...a) { return { ...await vrai.apply(this, a), sha256: 'autre' } }
  await rejette(mettre(c, 'a.txt', 'a'), /ne se relit pas/)
  assert.deepEqual([c.lister().length, blobs().length], [0, 0])
})

test('ce qui arrive pendant un changement de clé attend son tour, et rien ne se perd', async () => {
  const { c, rouvrir } = await neuf(), { id } = await mettre(c, 'note.txt', 'avant'), deux = 'barque-recolter-ruser-calomnie-frontal-nuisible-festival-homard'
  for (let i = 0; i < 5; i++) await mettre(c, `${i}.bin`, randomBytes(150000))
  const changement = c.renouveler(PHRASE), ajouts = [], notes = []
  for (let i = 0; i < 12; i++) { ajouts.push(mettre(c, `pendant ${i}.txt`, `pendant ${i}`)); notes.push(c.remplacer(id, Buffer.from(`note ${i}`))); await new Promise((ok) => { setTimeout(ok, 8) }) }
  await Promise.all([changement, ...ajouts, ...notes, c.changerPhrase(PHRASE, deux)])
  await rejette(rouvrir(PHRASE), /pas la bonne phrase/)
  const r = await rouvrir(deux)
  assert.deepEqual([r.alertes, r.lister().length, (await r.verifier()).abimes], [{}, 18, []])
  assert.equal((await r.lire(id)).octets.toString(), 'note 11')
})

test('changer la clé parce que la phrase a été vue : elle n’ouvre plus rien', async () => {
  const { c, rouvrir } = await neuf(), neuve = tirer()
  await mettre(c, 'a.txt', 'a')
  await rejette(c.renouveler(PHRASE, 'ma phrase à moi'), (e) => e.code === 'faible')
  await c.renouveler(PHRASE, neuve)
  await rejette(rouvrir(), /pas la bonne phrase/)
  assert.equal((await rouvrir(neuve)).lister().length, 1)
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

test('un changement de clé coupé net se répare au lancement, sans jamais toucher un dossier qui n’est pas à lui', async () => {
  const cote = (racine, n) => join(racine, '..', n), marque = (d) => writeFileSync(join(d, '.etabli-changement-de-cle'), '')
  for (const cas of ['préparation', 'échange', 'échange sans le neuf', 'après']) {
    const { c, racine, rouvrir } = await neuf(), neuf_ = cote(racine, PREPARE), vieux = cote(racine, REMPLACE)
    await mettre(c, 'a.txt', 'là')
    c.fermer()
    if (cas === 'préparation') { mkdirSync(neuf_); marque(neuf_) }
    if (cas.startsWith('échange')) { if (cas === 'échange') { cpSync(racine, neuf_, { recursive: true }); marque(neuf_) } marque(racine); renameSync(racine, vieux) }
    if (cas === 'après') { cpSync(racine, vieux, { recursive: true }); marque(vieux) }
    await Coffre.reparer(racine)
    assert.equal((await rouvrir()).lister().length, 1, cas)
    assert.deepEqual([existsSync(neuf_), existsSync(vieux)], [false, false], `${cas} : rien ne reste, une fois le coffre ouvert`)
  }
  // Un coffre mis de côté à la main, sous le nom qu'on veut : on n'y touche pas.
  const { d, racine, rouvrir } = await neuf()
  for (const n of ['Coffre.ancien', 'Coffre.nouveau', REMPLACE]) cpSync(racine, join(d, n), { recursive: true })
  await Coffre.reparer(racine)
  await rouvrir()
  assert.ok(['Coffre.ancien', 'Coffre.nouveau', REMPLACE].every((n) => existsSync(join(d, n, 'cle.age'))))
})

test('ce qui est posé à la main dans le dossier du coffre se dit, et n’est jamais effacé', async () => {
  const { c, d, racine, rouvrir } = await neuf(), poses = ['Passeport.pdf', 'Impôts/2026/avis.pdf', 'documents/contrat.pdf', '.directory', '.anciens/x.txt'], poser = () => { mkdirSync(join(racine, 'Impôts', '2026'), { recursive: true }); for (const p of poses) writeFileSync(join(racine, p), p) }
  const { id } = await mettre(c, 'a.txt', 'a'), garde = join(d, 'garde.age')
  copyFileSync(fichierDe(c, id), garde)
  c.fermer()
  poser()
  const r = await rouvrir()
  assert.deepEqual(r.alertes.poses.sort(), ['Impôts', 'Passeport.pdf', 'contrat.pdf'])
  // Pendant le changement aussi ; et un fichier du coffre, remis là depuis l'ouverture, en fait partie.
  await r.effacer((await r.jeter(id)).id)
  copyFileSync(garde, join(racine, 'documents', `${'b'.repeat(32)}.age`))
  await r.renouveler(PHRASE, null, (t) => { if (t === 'Relecture') { writeFileSync(join(racine, 'tard.pdf'), 'tard'); writeFileSync(join(racine, 'documents', `${'c'.repeat(32)}.age`), 'abîmé') } })
  for (const p of [...poses, 'tard.pdf']) assert.ok(existsSync(join(racine, p)), p)
  assert.deepEqual(readdirSync(d).sort(), ['Coffre', 'garde.age', 'vu.json'], 'et rien ne reste à côté')
  const s = await rouvrir()
  assert.deepEqual([s.lister().map((x) => x.nom), s.alertes.doute, s.alertes.manquent, s.alertes.poses.length], [['a.txt'], undefined, undefined, 4])
})

test('un changement de clé coupé pendant le ménage : pas de fausse alerte, et le ménage reprend', async () => {
  const { c, d, racine, mots, rouvrir } = await neuf(), vu = join(d, 'vu.json'), vieux = join(d, REMPLACE)
  for (let i = 0; i < 4; i++) await mettre(c, `${i}.txt`, `${i}`)
  cpSync(racine, join(d, 'avant'), { recursive: true })
  const avant = JSON.parse(lire(vu))
  await c.renouveler(PHRASE, DEUX)
  c.fermer()
  // L'instant d'après l'échange : l'ancien coffre à moitié retiré, avec un papier posé là à la main ; la mémoire annonce le nouveau.
  writeFileSync(vu, JSON.stringify({ ...avant, ensuite: JSON.parse(lire(vu)) }))
  renameSync(join(d, 'avant'), vieux)
  writeFileSync(join(vieux, '.etabli-changement-de-cle'), '')
  writeFileSync(join(vieux, 'Bail.pdf'), 'en clair')
  rmSync(join(vieux, 'documents', readdirSync(join(vieux, 'documents'))[0]))
  // Un fichier illisible ailleurs dans le coffre n'empêche pas le ménage.
  writeFileSync(join(racine, 'documents', `${'e'.repeat(32)}.age`), 'x')
  await Coffre.reparer(racine)
  const r = await rouvrir(DEUX)
  assert.deepEqual([r.alertes.doute, r.lister().length, existsSync(vieux), readFileSync(join(racine, 'Bail.pdf'), 'utf8')], [undefined, 4, false, 'en clair'])
  await rejette(new Coffre(racine, VITE).ouvrirAvecMots(mots, PHRASE), (e) => e.code === 'mots')
  // Coupé avant même la marque : un dossier vide, ou la marque à moitié écrite, ne gêne pas le suivant.
  mkdirSync(join(d, PREPARE))
  writeFileSync(join(d, PREPARE, '..etabli-changement-de-cle.0a1b2c3d.tmp'), '')
  await r.renouveler(DEUX, PHRASE)
  assert.equal(existsSync(join(d, PREPARE)), false)
})

test('un changement de clé s’arrête quand on le demande, et ne laisse rien', async () => {
  const { c, d, racine, rouvrir } = await neuf()
  for (let i = 0; i < 4; i++) await mettre(c, `${i}.bin`, randomBytes(300000))
  const inconnu = join(racine, 'documents', `${'f'.repeat(32)}.age`), p = c.renouveler(PHRASE, null, (t) => { if (/3 sur/.test(t)) c.arreter() })
  await rejette(p, (e) => e.code === 'arret')
  assert.deepEqual([readdirSync(d).sort(), (await c.verifier()).abimes], [['Coffre', 'vu.json'], []])
  // Demandé avant même que la phrase soit vérifiée : de même. Et l'arrêt de l'un ne vaut pas pour le suivant.
  const tout = c.renouveler(PHRASE, DEUX)
  c.arreter()
  await rejette(tout, (e) => e.code === 'arret')
  c.arreter()
  await rouvrir()
  // Un fichier qui n'est pas à nous suit le changement, tel quel.
  writeFileSync(inconnu, 'venu d’ailleurs')
  const r = await rouvrir()
  await r.renouveler(PHRASE)
  assert.equal(readFileSync(inconnu, 'utf8'), 'venu d’ailleurs')
  assert.deepEqual((await rouvrir()).alertes, { illisibles: [`${'f'.repeat(32)}.age`] })
  // Un lien à la place du dossier : l'échanger laisserait l'ancien coffre au bout du lien.
  renameSync(racine, join(d, 'ailleurs'))
  symlinkSync(join(d, 'ailleurs'), racine)
  await rejette((await rouvrir()).renouveler(PHRASE), /est un lien/)
})

test('une ouverture qui échoue ne laisse ni clé ni liste ; un disque plein laisse lire', async () => {
  const { c, d, racine } = await neuf(), { id } = await mettre(c, 'a.txt', 'a'), r = new Coffre(racine, VITE)
  r.ecrireIndex = async () => { throw new Error('panne') }
  await rejette(r.ouvrir(PHRASE), /panne/)
  assert.deepEqual([r.ouvert, r.mots], [false, null])
  await rejette(r.ouvrirAvecMots('homard', PHRASE), /24 mots/)
  assert.equal(r.mots, null)
  r.ecrireIndex = async () => { throw plein() }
  assert.match((await r.ouvrir(PHRASE)).alertes.ecriture, /disque est plein/)
  assert.equal((await r.lire(id)).octets.toString(), 'a')
  await r.exporter(id, join(d, 'sorti.txt')) // sur un autre disque, par exemple : le journal n'a pas pu l'écrire, la copie est là
  assert.equal(readFileSync(join(d, 'sorti.txt'), 'utf8'), 'a')
  await rejette(r.jeter(id), /disque est plein/)
  delete r.ecrireIndex
  await r.jeter(id)
  assert.equal(r.alertes.ecriture, undefined)
})

test('la phrase changée est dite changée, même si le journal n’a pas pu l’écrire', async () => {
  const { c, rouvrir } = await neuf(), neuve = tirer()
  c.ecrireIndex = async () => { throw plein() }
  await c.changerPhrase(PHRASE, neuve)
  await rejette(rouvrir(), /pas la bonne phrase/)
  await rouvrir(neuve)
})

test('verrouiller pendant une sortie n’en laisse pas de morceau en clair ; une note, elle, finit de s’écrire', async () => {
  const { c, d, rouvrir } = await neuf(), gros = randomBytes(12 * 1024 * 1024), { id } = await mettre(c, 'scan.tif', gros), note = await mettre(c, 'note.txt', 'avant'), vers = join(d, 'sorti.tif')
  // Ce que la fenêtre range en dernier : une note, et un document qui y est déjà.
  const sortie = assert.rejects(c.exporter(id, vers), (e) => e.code === 'arret'), ecrite = Promise.all([c.ajouter({ nom: 'encore.txt', octets: Buffer.from('avant'), type: 'text/plain' }), c.remplacer(note.id, Buffer.from('après'))])
  for (const fin = Date.now() + 3000; !existsSync(provisoireDe(vers)) && Date.now() < fin;) await new Promise((ok) => { setTimeout(ok, 1) })
  await c.finir()
  await Promise.all([sortie, ecrite])
  assert.deepEqual([existsSync(vers), existsSync(provisoireDe(vers)), c.mots], [false, false, null])
  assert.equal((await (await rouvrir()).lire(note.id)).octets.toString(), 'après')
})

test('un dossier piégé n’empêche ni d’ouvrir, ni de lire le reste', async () => {
  const { racine, c, rouvrir } = await neuf(), { id } = await mettre(c, 'a.txt', 'bon'), doc = (n) => join(racine, 'documents', `${n.repeat(32)}.age`)
  symlinkSync('/dev/zero', doc('a')) // une lecture sans fin
  writeFileSync(doc('b'), 'age-encryption.org/v1\n-> scrypt AAAAAAAAAAAAAAAAAAAAAA 20\nAAAA\n--- AAAA\n') // un gigaoctet et trois secondes, pour rien
  writeFileSync(doc('c'), '')
  truncateSync(doc('c'), 5 * 1024 ** 3) // cinq gigaoctets de vide, qui n'occupent rien
  mkdirSync(doc('d'))
  execFileSync('mkfifo', [doc('e')]) // un tube où personne n'écrit : une attente sans fin
  mkdirSync(join(racine, 'documents', `${'f'.repeat(32)}.age.tmp`))
  // Un lien à la place des listes d'avant : le ménage des vieilles listes ne doit pas le suivre.
  const ailleurs = dossierJetable('ailleurs')
  for (let i = 0; i < 30; i++) for (const n of [`index-${String(i).padStart(9, '0')}.age`, `photo-${i}.age`]) writeFileSync(join(ailleurs, n), 'à moi')
  rmSync(join(racine, '.anciens'), { recursive: true })
  symlinkSync(ailleurs, join(racine, '.anciens'))
  const debut = Date.now(), r = await rouvrir()
  assert.ok(Date.now() - debut < 1500, `${Date.now() - debut} ms`)
  assert.equal(r.etat().alertes.illisibles.length, 5)
  assert.equal(readdirSync(ailleurs).length, 60)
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

test('la boucle du LISEZ-MOI sort chaque document à part, même s’ils ont le même nom', async () => {
  const { c, racine, mots } = await neuf(), d = dossierJetable('boucle'), boucle = LISEZ_MOI.split('\n').find((l) => l.startsWith('  for f in'))
  for (const t of ['un', 'deux', 'trois']) await mettre(c, 'scan.pdf', t)
  // Le greffon « batchpass » n'est pas partout : à sa place, un « age » d'essai qui prend les mêmes options.
  writeFileSync(join(d, 'age'), `#!${process.execPath}
const { readFileSync } = require('node:fs'), [, , ...a] = process.argv
if (a.slice(0, 3).join(' ') !== '-d -j batchpass') process.exit(1)
import(${JSON.stringify(import.meta.resolve('age-encryption'))}).then(async ({ Decrypter }) => { const x = new Decrypter(); x.addPassphrase(process.env.AGE_PASSPHRASE); process.stdout.write(await x.decrypt(new Uint8Array(readFileSync(a[3])))) })
`, { mode: 0o755 })
  execFileSync('bash', ['-c', boucle], { cwd: racine, env: { ...process.env, PATH: `${d}:${process.env.PATH}`, AGE_PASSPHRASE: mots } })
  const sortis = readdirSync(join(racine, 'sortie')).map((x) => readFileSync(join(racine, 'sortie', x, 'scan.pdf'), 'utf8'))
  assert.deepEqual(sortis.sort(), ['deux', 'trois', 'un'])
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

test('un fichier qui manque, ou abîmé, se reprend aussi dans un coffre d’avant', async () => {
  for (const mal of ['absent', 'abîmé']) {
    const { c, d, racine, rouvrir } = await neuf(), avant = join(d, 'sauvegarde'), { id } = await mettre(c, 'Bail.pdf', 'bail', { note: 'signé' })
    await mettre(c, 'b.txt', 'b')
    cpSync(racine, avant, { recursive: true })
    c.fermer()
    const r = await rouvrir()
    if (mal === 'absent') rmSync(fichierDe(r, id)); else abimer(fichierDe(r, id))
    r.fermer()
    const s = await rouvrir()
    if (mal === 'absent') {
      await rejette(s.renouveler(PHRASE), (e) => e.code === 'manque')
      assert.equal(existsSync(fichierDe(s, s.lister({ demande: 'b.txt' })[0].id)), true)
    } else assert.equal((await s.verifier()).abimes.length, 1)
    const l = await s.manquants(avant)
    assert.deepEqual(l.map((x) => x.nom), ['Bail.pdf'], mal)
    assert.equal(await s.reprendreDe(avant, l.map((x) => x.id)), 1)
    assert.deepEqual([s.lister().length, s.alertes.manquent, (await s.lire(id)).octets.toString(), s.lister({ demande: 'bail' })[0].note, (await s.verifier()).abimes], [2, undefined, 'bail', 'signé', []])
    await s.renouveler(PHRASE)
  }
  // Ou bien on y renonce : effacé de la liste, il n'empêche plus rien.
  const { c, rouvrir } = await neuf(), { id } = await mettre(c, 'perdu.txt', 'x')
  rmSync(fichierDe(c, id))
  const r = await rouvrir()
  await r.jeter(id)
  await r.effacer(id)
  await r.renouveler(PHRASE)
  assert.deepEqual((await rouvrir()).alertes, {})
})

// ---------- autour des documents ----------
test('la recherche garde les mots d’un document, pas son texte', async () => {
  const { c } = await neuf(), { id } = await mettre(c, 'bail.pdf', 'x')
  await c.modifier(id, { texte: `${'Le loyer est dû le 5. '.repeat(3000)} Réf. AB-1234/7, « l’Échéance » FR76 3000 6000` })
  assert.ok(c.trouver(id).texte.length < 120, c.trouver(id).texte)
  for (const q of ['loyer 5', 'ab-1234/7', 'echeance', 'fr76 6000', 'BAIL']) assert.equal(c.lister({ demande: q }).length, 1, q)
  assert.equal(c.lister({ demande: 'loyer caution' }).length, 0)
})

test('un texte revient tel quel, ou ne se modifie pas', () => {
  const octets = (t, codage = 'utf8') => new Uint8Array(Buffer.from(t, codage))
  for (const t of ['été\nà la mer\n', 'une\r\ndeux\r\n', '\uFEFFavec sa marque\n', '', 'sans fin de ligne']) {
    const { texte, rendre, fige } = lireTexte(octets(t))
    assert.ok(!fige && !texte.includes('\r'), JSON.stringify(t))
    assert.deepEqual(Buffer.from(rendre(texte)).toString(), t)
  }
  for (const [o, m] of [[octets('Libellé;Été\r\n', 'latin1'), /UTF-8/], [octets('a\r\nb\nc'), /mêlées/], [octets('a\rb'), /mêlées/], [octets('a\0b'), /que du texte/]]) { const l = lireTexte(o); assert.match(l.fige, m); assert.equal(l.rendre, undefined) }
  assert.match(lireTexte(octets('Libellé;Été\r\n', 'latin1')).texte, /Libellé;Été/, 'il se lit quand même')
})

test('un dossier donne ses fichiers, rangés sous les mêmes noms, sans les fichiers cachés', async () => {
  const d = dossierJetable('papiers'), s = join(d, 'Impôts')
  mkdirSync(join(s, '2025'), { recursive: true })
  for (const f of ['avis.pdf', '.cache', join('2025', 'avis 2025.pdf')]) writeFileSync(join(s, f), 'x')
  for (const [n, vers] of [['encore', s], ['toujours', '.'], ['perdu', '/nulle/part']]) symlinkSync(vers, join(s, '2025', n)) // des liens qui tournent en rond
  writeFileSync(join(d, 'seul.pdf'), 'x')
  assert.deepEqual(await fichiersDe(s), [{ chemin: join(s, '2025', 'avis 2025.pdf'), dossier: 'Impôts/2025' }, { chemin: join(s, 'avis.pdf'), dossier: 'Impôts' }])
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
