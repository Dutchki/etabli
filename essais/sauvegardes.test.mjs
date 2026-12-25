import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { Coffre } from '../principal/coffre/coffre.js'
import { enMots, nouvelleCle } from '../principal/coffre/mots.js'
import { instantane } from '../principal/sauvegardes/instantane.js'
import { resumer } from '../principal/sauvegardes/passage.js'
import { nomDepot } from '../principal/sauvegardes/reglages.js'
import { traduire } from '../principal/sauvegardes/restic.js'
import { Retrouver } from '../principal/sauvegardes/retrouver.js'
import { dossierJetable } from './exemples.mjs'
import { SANS_RESTIC as RESTIC, arbre, ordinateur } from './ordinateur.mjs'

const PHRASE = 'homard-festival-nuisible-frontal-calomnie-ruser-recolter-barque'

// ---------- l'image du dossier ----------
test('l’image du dossier garde ce qui était là, pendant que le dossier continue de vivre', async () => {
  const m = await ordinateur(), i = await instantane(m.dossier)
  await m.dossier.seul(async () => {})
  renameSync(join(m.racine, 'CV', 'Stage.json'), join(m.racine, 'CV', 'Autre.json'))
  writeFileSync(join(m.racine, 'neuf.txt'), 'après')
  assert.deepEqual([...i.fichiers.keys()].sort(), ['.historique/abc/auto-1.json', 'CV/Stage.json', 'Courriers/Fabrique [stage] *1.json', 'Courriers/Été à Lyon ?.pdf', 'Lisez-moi.txt', 'fiche.json'].sort(), 'ni verrou, ni fichier à moitié écrit, ni elle-même')
  await i.retirer()
  assert.equal(existsSync(join(m.racine, '.historique', '.instantane')), false)
  const a = await instantane(m.dossier), b = (await a.retirer(), await instantane(m.dossier))
  assert.equal(a.empreinte, b.empreinte, 'rien n’a changé : la même empreinte')
  await b.retirer()
})

test('le coffre y est toujours entier, même s’il change au même moment', async () => {
  const m = await ordinateur(), c = new Coffre(join(m.racine, 'Coffre'), { travail: 10 })
  await c.creer(PHRASE)
  let fini = false
  const vie = (async () => { for (let i = 0; !fini; i++) { const { id } = await c.ajouter({ nom: `d${i}.txt`, octets: Buffer.from(`document ${i}`) }); if (i % 2) { await c.jeter(id); await c.effacer(id) } if (i === 6) await c.renouveler(PHRASE) } })()
  for (let i = 0; i < 12; i++) {
    const image = await instantane(m.dossier)
    if (existsSync(join(image.base, 'Coffre', 'index.age'))) {
      const copie = join(dossierJetable('copie'), 'Coffre')
      execFileSync('cp', ['-r', join(image.base, 'Coffre'), copie])
      const x = new Coffre(copie, { travail: 10 }), e = await x.ouvrir(PHRASE)
      assert.deepEqual([e.alertes.manquent, e.alertes.illisibles, (await x.verifier()).abimes], [undefined, undefined, []], `image ${i}`)
    } else assert.fail('le coffre manque')
    await image.retirer()
  }
  fini = true
  await vie
})

// ---------- les réglages ----------
test('la clé reste hors des documents, lisible par son propriétaire seul ; elle seule retrouve le dépôt', async () => {
  const m = await ordinateur(), r = await m.reglages.lire(), c = join(m.lieux.config, 'sauvegardes.json')
  assert.equal(statSync(c).mode & 0o777, 0o600)
  assert.equal(r.cle.split('-').length, 24)
  assert.match(nomDepot(r.cle), /^[0-9a-f]{12}$/)
  assert.notEqual(nomDepot(r.cle), nomDepot(enMots(nouvelleCle())))
  const vu = JSON.stringify(resumer({ ...r, endroits: [...r.endroits, { id: 'serveur', genre: 'serveur', nom: 'Le serveur', identite: 'ssh-ed25519 AAAA' }] }, await m.reglages.etat()))
  assert.ok(!vu.includes(r.cle.split('-')[0]) && !vu.includes('AAAA'), 'ce que l’écran reçoit n’a ni la clé, ni l’identité du serveur')
  await assert.rejects(m.reglages.creer(), /déjà réglées/)
  const libre = await m.reglages.verrou()
  assert.equal(await m.reglages.verrou(), null, 'un passage à la fois')
  await libre()
  await (await m.reglages.verrou())()
})

test('les erreurs se disent en français', () => {
  const vus = [['Fatal: wrong password or no key found', 'cle'], ['ssh: connect to host x port 22: Connection timed out', 'absent'], ['rclone: @ WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED! @', 'identite'], ['root@x: Permission denied (publickey).', 'refuse'], ['write /x: no space left on device', 'plein'], ['Fatal: unable to open config file: stat /x/config', 'vide'], ['{"message_type":"exit_error","code":10,"message":"Fatal: repository does not exist: unable to open config file: stat /x/config: no such file or directory\\nIs there a repository at the following location?\\n/x"}', 'vide'], ['n’importe quoi', 'autre']]
  assert.deepEqual(vus.map(([t]) => traduire(t, 1).code), vus.map(([, c]) => c))
  assert.match(traduire('NOTICE: Config file x\nFatal: chose étrange', 1).message, /chose étrange/)
  assert.match(traduire('{"message_type":"exit_error","code":1,"message":"Fatal: chose étrange"}', 1).message, /abouti : Fatal: chose étrange$/)
})

// ---------- sur cet ordinateur, sur un disque ----------
test('sauvegarder, ne rien refaire si rien n’a changé, puis ressortir un fichier d’avant', { skip: RESTIC }, async () => {
  const m = await ordinateur()
  assert.deepEqual(await m.s.passer(), { ici: { fait: 'sauvegardé' } })
  let e = (await m.reglages.etat()).endroits.ici
  assert.ok(e.essai.fichiers >= 6 && e.verifie && e.versions === 1 && e.erreur === null, 'la première fois, tout est vérifié et vraiment restauré')
  assert.deepEqual(await m.s.passer(), { ici: { fait: 'rien de nouveau' } })
  const avant = arbre(m.racine).filter(([n]) => !/\.tmp$/.test(n))
  m.ecrire('CV/Stage.json', '{"change":true}')
  rmSync(join(m.racine, 'Courriers', 'Fabrique [stage] *1.json'))
  assert.deepEqual(await m.s.passer(), { ici: { fait: 'sauvegardé' } })
  assert.equal((await m.reglages.etat()).endroits.ici.versions, 2)
  assert.deepEqual(readdirSync(m.lieux.cache).filter((n) => n.startsWith('essai-')), [], 'la restauration d’essai ne laisse rien')

  const q = new Retrouver(m.s), v = await q.versions('ici'), sortie = dossierJetable('sortie')
  assert.equal(v.length, 2)
  const l = await q.fichiers('ici', v[1].id)
  assert.ok(l.some((f) => f.chemin === 'Courriers/Fabrique [stage] *1.json' && f.taille === 7))
  const un = await q.ressortir('ici', v[1].id, ['Courriers/Fabrique [stage] *1.json'], sortie)
  assert.deepEqual(arbre(un), [['Courriers/Fabrique [stage] *1.json', '{"a":1}']])
  const tout = await q.ressortir('ici', v[1].id, null, sortie)
  assert.notEqual(tout, un, 'jamais par-dessus')
  assert.deepEqual(arbre(tout), avant)
  await assert.rejects(q.ressortir('ici', v[1].id, ['absent.txt'], sortie), /Rien n’est revenu/)
  assert.deepEqual(readdirSync(sortie).filter((n) => n.startsWith('.')), [])
  await assert.rejects(q.remettreEnPlace('ici', v[1].id), /a déjà des documents/)
})

test('un disque : sauvegardé quand il est là, attendu quand il manque, jamais recommencé ailleurs', { skip: RESTIC }, async () => {
  const m = await ordinateur(), disque = join(dossierJetable('disque'), 'Sauvegardes Etabli')
  mkdirSync(disque)
  await m.endroit({ id: 'disque-1', genre: 'disque', nom: 'Clé', chemin: disque })
  assert.deepEqual(await m.s.passer(), { ici: { fait: 'sauvegardé' }, 'disque-1': { fait: 'sauvegardé' } })
  m.ecrire('fiche.json', '{}')
  renameSync(disque, `${disque}-ailleurs`)
  let b = await m.s.passer()
  assert.equal(b['disque-1'].code, 'absent')
  assert.equal(existsSync(disque), false)
  const depuis = (await m.reglages.etat()).endroits['disque-1'].erreur.depuis
  assert.equal(resumer(await m.reglages.lire(), await m.reglages.etat()).retard.length, 0, 'un disque débranché n’alarme pas')
  assert.equal(resumer(await m.reglages.lire(), await m.reglages.etat(), Date.now() + 31 * 864e5).retard[0].id, 'disque-1', 'sauf après un mois')
  mkdirSync(disque) // le point de montage, vide
  b = await m.s.passer()
  assert.equal(b['disque-1'].code, 'absent')
  assert.deepEqual(readdirSync(disque), [], 'rien n’est commencé dans un dossier vide')
  assert.equal((await m.reglages.etat()).endroits['disque-1'].erreur.depuis, depuis)
  rmSync(disque, { recursive: true })
  renameSync(`${disque}-ailleurs`, disque)
  assert.equal((await m.s.passer())['disque-1'].fait, 'sauvegardé')
  assert.equal((await m.reglages.etat()).endroits['disque-1'].versions, 2)
})

test('une sauvegarde abîmée se voit', { skip: RESTIC }, async () => {
  const m = await ordinateur()
  m.ecrire('gros.bin', 'x'.repeat(50000))
  await m.s.passer()
  const data = join(m.lieux.depot, 'depot', 'data'), f = readdirSync(data).flatMap((d) => readdirSync(join(data, d)).map((n) => join(data, d, n)))
  for (const x of f) { chmodSync(x, 0o600); const o = readFileSync(x); o[o.length >> 1] ^= 1; writeFileSync(x, o) }
  const b = await m.s.passer({ essayer: true })
  assert.ok(b.ici.erreur, 'l’essai le dit')
  assert.equal(resumer(await m.reglages.lire(), await m.reglages.etat()).retard.length, 1, 'et l’accueil tout de suite')
})

test('sur un ordinateur neuf, les 24 mots et le disque remettent tout en place, coffre compris', { skip: RESTIC }, async () => {
  const m = await ordinateur(), c = new Coffre(join(m.racine, 'Coffre'), { travail: 10 }), disque = dossierJetable('disque')
  await c.creer(PHRASE)
  const { id } = await c.ajouter({ nom: 'Passeport.txt', octets: Buffer.from('papiers') })
  await m.endroit({ id: 'disque-1', genre: 'disque', nom: 'Clé', chemin: disque })
  await m.s.passer()
  const cle = (await m.reglages.lire()).cle

  const n = await ordinateur({ vide: true, mots: cle.split('-').map((x) => x.slice(0, 4)).join(' ') }), q = new Retrouver(n.s)
  await n.endroit({ id: 'disque-1', genre: 'disque', nom: 'Clé', chemin: disque })
  const [v] = await q.versions('disque-1')
  assert.equal((await q.fichiers('disque-1', v.id)).filter((f) => f.coffre).length, 1, 'le coffre compte pour un')
  await q.remettreEnPlace('disque-1', v.id)
  const sans = (d) => arbre(d).filter(([x]) => !/\.tmp$|avant-retour|Lisez-moi/.test(x))
  assert.deepEqual(sans(n.racine), sans(m.racine))
  assert.ok(readdirSync(join(n.racine, '.historique')).some((x) => x.startsWith('avant-retour')), 'ce qui était là est gardé')
  const x = new Coffre(join(n.racine, 'Coffre'), { travail: 10 })
  await x.ouvrir(PHRASE)
  assert.equal((await x.lire(id)).octets.toString(), 'papiers')
  assert.equal((await n.s.passer())['disque-1'].fait, 'sauvegardé', 'et la suite s’ajoute au même endroit')
  const autre = await ordinateur({ vide: true })
  await autre.endroit({ id: 'disque-1', genre: 'disque', nom: 'Clé', chemin: disque })
  await assert.rejects(new Retrouver(autre.s).versions('disque-1'), /Il n’y a pas de sauvegarde/, 'une autre clé ne voit même pas qu’il y en a')
})
