import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { Coffre } from '../principal/coffre/coffre.js'
import { enMots, nouvelleCle } from '../principal/coffre/mots.js'
import { instantane } from '../principal/sauvegardes/instantane.js'
import { resumer } from '../principal/sauvegardes/passage.js'
import { AtelierSauvegardes } from '../principal/sauvegardes/index.js'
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
  assert.deepEqual([...i.fichiers.keys()].map((x) => Buffer.from(x, 'latin1').toString()).sort(), ['.historique/abc/auto-1.json', 'CV/Stage.json', 'CV/à moi.tmp', 'Courriers/Fabrique [stage] *1.json', 'Courriers/Été à Lyon ?.pdf', 'Lisez-moi.txt', 'fiche.json'].sort(), 'ni verrou, ni fichier à moitié écrit, ni elle-même')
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
  try {
    for (let i = 0; i < 12; i++) {
      const image = await instantane(m.dossier)
      assert.ok(existsSync(join(image.base, 'Coffre', 'index.age')), 'le coffre manque')
      const copie = join(dossierJetable('copie'), 'Coffre')
      execFileSync('cp', ['-r', join(image.base, 'Coffre'), copie])
      const x = new Coffre(copie, { travail: 10 }), e = await x.ouvrir(PHRASE)
      assert.deepEqual([e.alertes.manquent, e.alertes.illisibles, e.alertes.index, (await x.verifier()).abimes], [undefined, undefined, undefined, []], `image ${i}`)
      await image.retirer()
    }
  } finally { fini = true; await vie } // sinon l'essai raté tournerait sans fin
})

// ---------- les réglages ----------
test('la clé reste hors des documents, lisible par son propriétaire seul ; elle seule retrouve le dépôt', async () => {
  const m = await ordinateur(), r = await m.reglages.lire(), c = join(m.lieux.config, 'sauvegardes.json')
  assert.equal(statSync(c).mode & 0o777, 0o600)
  assert.equal(r.cle.split('-').length, 24)
  assert.match(nomDepot(r.cle), /^[0-9a-f]{12}$/)
  assert.notEqual(nomDepot(r.cle), nomDepot(enMots(nouvelleCle(), 'sauvegardes')))
  const vu = JSON.stringify(resumer({ ...r, endroits: [...r.endroits, { id: 'serveur', genre: 'serveur', nom: 'Le serveur', identite: 'ssh-ed25519 AAAA' }] }, await m.reglages.etat()))
  assert.ok(!vu.includes(r.cle.split('-')[0]) && !vu.includes('AAAA'), 'ce que l’écran reçoit n’a ni la clé, ni l’identité du serveur')
  await assert.rejects(m.reglages.creer(), /déjà réglées/)
  const libre = await m.reglages.verrou()
  assert.equal(await m.reglages.verrou(), null, 'un passage à la fois')
  await libre()
  await (await m.reglages.verrou())()
  // Le verrou d'un programme mort ne bloque pas ; celui d'un programme vivant tient, même s'il date d'hier.
  const v = join(m.lieux.config, 'sauvegardes.verrou'), hier = new Date(Date.now() - 864e5)
  writeFileSync(v, '1 un-autre-demarrage/12 abcd')
  await (await m.reglages.verrou())()
  const long = await m.reglages.verrou()
  utimesSync(v, hier, hier)
  assert.equal(await m.reglages.verrou(), null, 'une longue veille au milieu d’un envoi')
  await long()
  writeFileSync(v, '1 mort/1 a')
  const deux = await Promise.all([m.reglages.verrou(), m.reglages.verrou(), m.reglages.verrou()])
  assert.ok(deux.filter(Boolean).length <= 1, 'jamais deux passages, même en se jetant sur le même verrou mort')
  for (const x of deux) await x?.()
})

test('les erreurs se disent en français', () => {
  const vus = [['Fatal: wrong password or no key found', 'cle'], ['ssh: connect to host x port 22: Connection timed out', 'absent'], ['rclone: @ WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED! @', 'identite'], ['root@x: Permission denied (publickey).', 'refuse'], ['write /x: no space left on device', 'plein'], ['Fatal: unable to open config file: stat /x/config', 'vide'], ['{"message_type":"exit_error","code":10,"message":"Fatal: repository does not exist: unable to open config file: stat /x/config: no such file or directory\\nIs there a repository at the following location?\\n/x"}', 'vide'], ['n’importe quoi', 'autre']]
  assert.deepEqual(vus.map(([t]) => traduire(t, 1).code), vus.map(([, c]) => c))
  assert.match(traduire('NOTICE: Config file x\nFatal: chose étrange', 1).message, /chose étrange/)
  assert.match(traduire('{"message_type":"exit_error","code":1,"message":"Fatal: chose étrange"}', 1).message, /abouti : Fatal: chose étrange$/)
  const net = 'main.open\n\tgithub.com/restic/restic/cmd/restic/global.go:623\nmain.main\n\truntime/asm_amd64.s:1695'
  assert.equal(traduire(`config file has zero size, invalid repository?\n${net}`, 1).code, 'abime')
  assert.match(traduire(`chose étrange\n${net}`, 1).message, /abouti : chose étrange$/)
})

// ---------- sur cet ordinateur, sur un disque ----------
test('sauvegarder, ne rien refaire si rien n’a changé, puis ressortir un fichier d’avant', { skip: RESTIC }, async () => {
  const m = await ordinateur()
  assert.deepEqual(await m.s.passer(), { ici: { fait: 'sauvegardé' } })
  let e = (await m.reglages.etat()).endroits.ici
  assert.ok(e.essai.fichiers >= 6 && e.verifie && e.versions === 1 && e.erreur === null, 'la première fois, tout est vérifié et vraiment restauré')
  assert.deepEqual(await m.s.passer(), { ici: { fait: 'rien de nouveau' } })
  const avant = arbre(m.racine).filter(([n]) => !/\.[0-9a-f]{8}\.tmp$/.test(n))
  m.ecrire('CV/Stage.json', '{"change":true}')
  rmSync(join(m.racine, 'Courriers', 'Fabrique [stage] *1.json'))
  assert.deepEqual(await m.s.passer(), { ici: { fait: 'sauvegardé' } })
  assert.equal((await m.reglages.etat()).endroits.ici.versions, 2)
  assert.deepEqual(readdirSync(m.lieux.cache).filter((n) => n.startsWith('essai-')), [], 'la restauration d’essai ne laisse rien')

  const q = new Retrouver(m.s), { versions: v } = await q.versions('ici'), sortie = dossierJetable('sortie')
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
  const m = await ordinateur(), prise = join(dossierJetable('media'), 'CLE'), chemin = join(prise, 'Sauvegardes Etabli')
  mkdirSync(chemin, { recursive: true })
  await m.endroit({ id: 'disque-1', genre: 'disque', nom: 'Clé', chemin })
  assert.deepEqual(await m.s.passer(), { ici: { fait: 'sauvegardé' }, 'disque-1': { fait: 'sauvegardé' } })
  m.ecrire('fiche.json', '{}')
  renameSync(prise, `${prise}-ailleurs`)
  let b = await m.s.passer()
  assert.equal(b['disque-1'].code, 'absent')
  assert.equal(existsSync(prise), false)
  const depuis = (await m.reglages.etat()).endroits['disque-1'].erreur.depuis
  assert.equal(resumer(await m.reglages.lire(), await m.reglages.etat()).retard.length, 0, 'un disque débranché n’alarme pas')
  assert.equal(resumer(await m.reglages.lire(), await m.reglages.etat(), Date.now() + 31 * 864e5).retard[0].id, 'disque-1', 'sauf après un mois')
  mkdirSync(prise) // le point de montage, vide
  b = await m.s.passer()
  assert.equal(b['disque-1'].code, 'absent')
  assert.deepEqual(readdirSync(prise), [], 'rien n’est commencé dans un dossier vide')
  assert.equal((await m.reglages.etat()).endroits['disque-1'].erreur.depuis, depuis)
  rmSync(prise, { recursive: true })
  renameSync(`${prise}-ailleurs`, prise)
  assert.equal((await m.s.passer())['disque-1'].fait, 'sauvegardé')
  assert.equal((await m.reglages.etat()).endroits['disque-1'].versions, 2)
})

// ---------- « À jour » ne se dit que quand c'est vrai ----------
const octetsDe = (d) => readdirSync(join(d, 'data')).flatMap((x) => readdirSync(join(d, 'data', x)).map((n) => join(d, 'data', x, n)))
const etatDe = async (m, id = 'ici') => (await m.reglages.etat()).endroits[id]
const vu = async (m, quand) => resumer(await m.reglages.lire(), await m.reglages.etat(), quand)
/** Fait vieillir ce qui est noté d'un endroit, comme si le temps avait passé. */
const vieillir = (m, jours, id = 'ici') => m.reglages.noter((e) => { const x = e.endroits[id]; for (const k of ['verifie', 'rate', 'report', 'vu']) if (x[k]) x[k] = new Date(Date.parse(x[k]) - jours * 864e5).toISOString(); if (x.essai) x.essai.date = new Date(Date.parse(x.essai.date) - jours * 864e5).toISOString() })

test('une sauvegarde abîmée se voit, et ne se fait pas oublier', { skip: RESTIC }, async () => {
  const m = await ordinateur(), data = () => octetsDe(join(m.lieux.depot, 'depot')), retourner = (l) => { for (const x of l) { chmodSync(x, 0o600); const o = readFileSync(x); o[o.length >> 1] ^= 1; writeFileSync(x, o) } }
  m.ecrire('gros.bin', 'x'.repeat(50000))
  await m.s.passer()
  const abimes = data()
  retourner(abimes)
  assert.equal((await m.s.passer({ essayer: true })).ici.code, 'controle', 'l’essai le dit')
  assert.deepEqual([(await vu(m)).retard.length, (await etatDe(m)).essai], [1, null], 'et l’accueil tout de suite')
  // Une version de plus, saine, ne rend pas les autres : l'erreur reste jusqu'à une vérification réussie.
  m.ecrire('fiche.json', '{}')
  assert.equal((await m.s.passer()).ici.code, 'controle')
  assert.equal((await vu(m)).endroits[0].aJour, false)
  await vieillir(m, 2)
  assert.equal((await m.s.passer()).ici.code, 'controle', 'refaite le lendemain, elle échoue encore')
  retourner(abimes)
  await vieillir(m, 2)
  assert.equal((await m.s.passer()).ici.fait, 'vérifié')
  assert.deepEqual([(await vu(m)).retard, (await vu(m)).endroits[0].aJour, !!(await etatDe(m)).essai], [[], true, true])
})

test('un dossier vidé ne devient pas la dernière version', { skip: RESTIC }, async () => {
  const m = await ordinateur()
  await m.s.passer()
  for (const n of ['Courriers', 'CV']) rmSync(join(m.racine, n), { recursive: true })
  await assert.rejects(m.s.passer(), (e) => e.code === 'vide-ici')
  const r = await vu(m)
  assert.deepEqual([r.souci.code, r.retard[0].id, r.endroits[0].aJour, (await new Retrouver(m.s).versions('ici')).versions.length], ['vide-ici', null, false, 1])
  await m.reglages.noter((e) => { e.rempli = false; e.souci = null }) // « C'est voulu »
  assert.equal((await m.s.passer()).ici.fait, 'sauvegardé')
})

test('tout ce qui est là est sauvegardé : des noms étranges, un dossier relié ; et le reste est dit', { skip: RESTIC }, async () => {
  const m = await ordinateur(), ailleurs = dossierJetable('ailleurs'), nom = Buffer.concat([Buffer.from(join(m.racine, 'Courriers/')), Buffer.from('R\xe9sum\xe9.pdf', 'latin1')])
  writeFileSync(nom, 'latin1') // une vieille archive ZIP laisse des noms qui ne sont pas de l'UTF-8
  writeFileSync(join(ailleurs, 'page.html'), 'ailleurs')
  symlinkSync(ailleurs, join(m.racine, 'Fichiers'))
  symlinkSync(ailleurs, join(m.racine, 'CV', 'raccourci'))
  assert.equal((await m.s.passer()).ici.fait, 'sauvegardé')
  assert.deepEqual((await vu(m)).liens, ['CV/raccourci'])
  const q = new Retrouver(m.s), tout = await q.ressortir('ici', (await q.versions('ici')).versions[0].id, null, dossierJetable('sortie'))
  assert.equal(readFileSync(Buffer.concat([Buffer.from(join(tout, 'Courriers/')), Buffer.from('R\xe9sum\xe9.pdf', 'latin1')]), 'utf8'), 'latin1')
  assert.deepEqual([readFileSync(join(tout, 'Fichiers', 'page.html'), 'utf8'), readFileSync(join(tout, 'CV', 'à moi.tmp'), 'utf8')], ['ailleurs', 'à garder'])
})

test('un fichier illisible n’arrête pas le reste, et se dit partout', { skip: RESTIC || (process.getuid() === 0 && 'l’administrateur lit tout') }, async () => {
  const m = await ordinateur()
  await m.endroit({ id: 'disque-1', genre: 'disque', nom: 'Clé', chemin: dossierJetable('disque') })
  chmodSync(join(m.racine, 'CV', 'Stage.json'), 0)
  const b = await m.s.passer()
  assert.deepEqual([b.ici.code, b['disque-1'].code], ['incomplet', 'incomplet'])
  assert.match(b.ici.erreur, /CV\/Stage\.json/)
  assert.ok((await etatDe(m)).dernier && (await vu(m)).retard.length === 2)
  chmodSync(join(m.racine, 'CV', 'Stage.json'), 0o600)
  assert.equal((await m.s.passer()).ici.fait, 'sauvegardé')
})

test('un passage coupé en route ne laisse aucun endroit se dire à jour', { skip: RESTIC }, async () => {
  const m = await ordinateur(), disque = dossierJetable('disque'), vrai = m.s.versDepot
  await m.endroit({ id: 'disque-1', genre: 'disque', nom: 'Clé', chemin: disque })
  await m.s.passer()
  m.ecrire('fiche.json', '{"nom":"Neuf"}')
  m.s.versDepot = async function (r, e, ...a) { if (e.genre === 'disque') throw new Error('coupé'); return vrai.call(this, r, e, ...a) }
  m.s.un = ((un) => async function (r, e, ...a) { if (e.genre === 'disque') throw new Error('coupé net'); return un.call(this, r, e, ...a) })(m.s.un)
  await assert.rejects(m.s.passer(), /coupé net/)
  const r = await vu(m)
  assert.deepEqual(r.endroits.map((e) => [e.id, e.aJour]), [['ici', true], ['disque-1', false]])
  assert.deepEqual([r.bloque, (await vu(m, Date.now() + 4 * 864e5)).bloque], [false, true])
  assert.ok((await vu(m, Date.now() + 31 * 864e5)).endroits[1].enRetard, 'et au bout d’un mois sans rien recevoir, cela se dit')
})

test('l’horloge avait de l’avance : les vérifications ne s’arrêtent pas pour autant', { skip: RESTIC }, async () => {
  const m = await ordinateur()
  await m.s.passer()
  await vieillir(m, -400)
  await m.s.passer()
  assert.ok(Date.parse((await etatDe(m)).essai.date) < Date.now() + 1000)
  // Un endroit qui ne répond plus depuis une date à venir : on ne sait pas depuis quand, donc on le dit.
  const plusTard = new Date(Date.now() + 3650 * 864e5).toISOString()
  assert.equal(resumer({ endroits: [{ id: 'd', genre: 'disque', nom: 'Clé' }] }, { endroits: { d: { attend: plusTard, erreur: { code: 'absent', dit: 'Ce disque n’est pas branché.', depuis: plusTard } } } }).retard.length, 1)
})

test('un disque effacé ou remplacé, un dépôt perdu : dit tout de suite, et on peut recommencer', { skip: RESTIC }, async () => {
  const m = await ordinateur(), prise = dossierJetable('cle'), a = new AtelierSauvegardes({ dossier: m.dossier, config: m.lieux.config, prevenir: () => {} })
  Object.assign(a.reglages, { lieux: m.lieux })
  const { id } = await a.ajouterDisque(prise)
  assert.equal((await a.maintenant({ seulement: [id] }))[id].fait, 'sauvegardé')
  rmSync(join(prise, 'Sauvegardes Etabli'), { recursive: true })
  assert.equal((await a.maintenant())[id].code, 'vide', 'même si rien n’a changé dans Établi')
  assert.ok((await a.bref()).retard.some((x) => x.id === id))
  await a.ajouterDisque(prise) // choisi de nouveau : il repart de zéro
  assert.equal((await a.maintenant())[id].fait, 'sauvegardé')
  assert.equal(readdirSync(join(prise, 'Sauvegardes Etabli')).length, 2)
  // Le dépôt de cet ordinateur disparaît : on recommence, et ce qui restait est mis de côté.
  rmSync(join(m.lieux.depot, 'depot', 'config'), { force: true })
  assert.equal((await a.maintenant()).ici.code, 'vide')
  await a.recommencer('ici')
  assert.equal((await a.maintenant()).ici.fait, 'sauvegardé')
  assert.ok(readdirSync(m.lieux.depot).some((n) => n.startsWith('depot-avant-')))
  await assert.rejects(a.ajouterDisque(join(m.racine, 'CV')), /grossirait sans fin/)
})

test('« À jour » veut dire que la dernière version est là, pas seulement une sauvegarde', { skip: RESTIC }, async () => {
  // Deux clés USB du même nom, branchées à tour de rôle au même endroit.
  const m = await ordinateur(), media = dossierJetable('media'), prise = join(media, 'CLE'), chemin = join(prise, 'Sauvegardes Etabli'), changer = (de, vers) => { if (existsSync(prise)) renameSync(prise, join(media, de)); if (existsSync(join(media, vers))) renameSync(join(media, vers), prise); else mkdirSync(chemin, { recursive: true }) }
  changer('', 'une')
  await m.endroit({ id: 'disque-1', genre: 'disque', nom: 'CLE', chemin })
  await m.s.passer()
  changer('une', 'deux')
  await m.reglages.noter((e) => { delete e.endroits['disque-1'] })
  m.ecrire('fiche.json', '{"nom":"Mardi"}')
  await m.s.passer()
  changer('deux', 'une')
  assert.equal((await m.s.passer())['disque-1'].fait, 'sauvegardé', 'rien n’a changé dans Établi, mais cette clé-ci n’a que lundi')
  const q = new Retrouver(m.s), ou = await q.ressortir('disque-1', (await q.versions('disque-1')).versions[0].id, null, dossierJetable('sortie'))
  assert.equal(readFileSync(join(ou, 'fiche.json'), 'utf8'), '{"nom":"Mardi"}')
  assert.equal((await m.s.passer())['disque-1'].fait, 'rien de nouveau')
})

test('un dossier rangé sur un disque absent, ou trop gros pour être recopié : dit, et le reste est sauvegardé', { skip: RESTIC }, async () => {
  const m = await ordinateur(), grand = join(dossierJetable('grand'), 'f'), lien = join(m.racine, 'Fichiers'), ici = async (o) => (await m.s.passer(o)).ici
  mkdirSync(grand)
  writeFileSync(join(grand, 'Diplôme.pdf'), 'diplôme')
  symlinkSync(grand, lien)
  assert.equal((await ici()).fait, 'sauvegardé')
  renameSync(grand, `${grand}-débranché`)
  m.ecrire('fiche.json', '{"n":2}')
  for (let i = 0; i < 2; i++) assert.deepEqual([(await ici()).code, /« Fichiers » est rangé sur un disque qui n’est pas branché/.test((await etatDe(m)).erreur.dit), (await vu(m)).retard.length], ['incomplet', true, 1], 'à chaque passage')
  assert.equal((await etatDe(m)).versions, 2, 'le reste y est, une seule fois')
  renameSync(`${grand}-débranché`, grand)
  assert.deepEqual([(await ici()).fait, (await vu(m)).endroits[0].aJour], ['sauvegardé', true])
  // Sur un autre disque, un lien ne suffit plus : ses fichiers sont recopiés, mais seulement quand on en a besoin.
  if (!existsSync('/dev/shm') || statSync('/dev/shm').dev === statSync(m.racine).dev) return
  const autre = mkdtempSync('/dev/shm/etabli-essai-')
  try {
    writeFileSync(join(autre, 'page.html'), 'ailleurs')
    rmSync(lien)
    symlinkSync(autre, lien)
    const image = await instantane(m.dossier), copie = join(image.base, 'Fichiers', 'page.html')
    assert.deepEqual([existsSync(copie), image.fichiers.get('Fichiers/page.html')], [false, 8])
    await image.completer()
    assert.equal(readFileSync(copie, 'utf8'), 'ailleurs')
    await image.retirer()
    assert.equal((await ici({ essayer: true })).fait, 'sauvegardé')
    assert.equal((await ici()).fait, 'rien de nouveau')
    // Un fichier qui se dit énorme : il n'y a pas la place de le recopier. Le reste passe, et on le réessaie à chaque passage.
    writeFileSync(join(autre, 'film.bin'), '')
    truncateSync(join(autre, 'film.bin'), 2 ** 42)
    m.ecrire('fiche.json', '{"n":3}')
    const { versions } = await etatDe(m)
    for (let i = 0; i < 2; i++) assert.deepEqual([(await ici()).code, /n’a pas la place de le recopier/.test((await etatDe(m)).erreur.dit), (await etatDe(m)).versions], ['incomplet', true, versions + 1])
    rmSync(join(autre, 'film.bin'))
    assert.equal((await ici()).fait, 'sauvegardé')
  } finally { rmSync(autre, { recursive: true, force: true }) }
})

test('un dépôt abîmé, ou commencé et jamais fini : on peut toujours en sortir', { skip: RESTIC }, async () => {
  for (const quoi of ['config', 'keys']) {
    const m = await ordinateur(), d = join(m.lieux.depot, 'depot')
    await m.s.passer()
    const f = quoi === 'config' ? join(d, 'config') : join(d, 'keys', readdirSync(join(d, 'keys'))[0]), o = readFileSync(f)
    o[o.length >> 1] ^= 1
    chmodSync(f, 0o600)
    writeFileSync(f, o)
    m.ecrire('fiche.json', '{"n":2}')
    await m.s.passer()
    const [ici] = (await vu(m)).endroits
    assert.deepEqual([ici.aJour, ici.enRetard, ici.aRefaire], [false, true, true], `${quoi} : ${ici.erreur.code}`)
    await m.s.recommencer('ici')
    assert.equal((await m.s.passer()).ici.fait, 'sauvegardé')
    assert.equal(readdirSync(m.lieux.depot).filter((n) => n.startsWith('depot-avant-')).length, 1, 'l’ancien est à côté')
  }
  // Coupé entre la clé et le reste : ce début ne s'ouvrirait jamais.
  const m = await ordinateur(), d = join(m.lieux.depot, 'depot')
  await m.s.passer()
  rmSync(join(d, 'config'))
  await m.reglages.noter((e) => { e.endroits = {} })
  for (let i = 0; i < 2; i++) { m.ecrire('fiche.json', `{"n":${i}}`); assert.equal((await m.s.passer()).ici.fait, 'sauvegardé') }
  // Ce qui vient d'ailleurs, ou du dossier, ne propose pas de recommencer.
  const dit = (code) => resumer({ endroits: [{ id: 'ici', genre: 'ici' }] }, { endroits: { ici: { erreur: { code, dit: 'x', depuis: new Date().toISOString() } } } }).endroits[0].aRefaire
  assert.deepEqual(['absent', 'plein', 'incomplet', 'identite', 'vide', 'abime', 'controle', 'cle'].map(dit), [false, false, false, false, true, true, true, true])
})

test('une faute s’oublie quand elle est réparée, pas quand son disque est débranché', { skip: RESTIC }, async () => {
  const m = await ordinateur(), prise = join(dossierJetable('media'), 'CLE'), chemin = join(prise, 'Sauvegardes Etabli'), un = async (o) => (await m.s.passer(o))['disque-1']
  mkdirSync(chemin, { recursive: true })
  m.ecrire('gros.bin', 'x'.repeat(50000))
  await m.endroit({ id: 'disque-1', genre: 'disque', nom: 'CLE', chemin })
  await un()
  // Le réseau coupe une fois pendant la vérification de la semaine : le lendemain, tout va bien, et c'est fini.
  const { controler } = m.s
  await vieillir(m, 8, 'disque-1')
  m.s.controler = async () => { throw Object.assign(new Error('Cet endroit ne répond plus.'), { code: 'absent', controle: true }) }
  assert.equal((await un()).code, 'absent')
  m.s.controler = controler
  await vieillir(m, 2, 'disque-1')
  assert.equal((await un()).fait, 'rien de nouveau')
  assert.deepEqual([(await vu(m)).endroits[1].erreur, (await vu(m)).endroits[1].aJour], [null, true])
  // Chaque semaine, le quart suivant.
  const { quart } = await etatDe(m, 'disque-1')
  await vieillir(m, 8, 'disque-1')
  await un()
  assert.equal((await etatDe(m, 'disque-1')).quart, (quart % 4) + 1)
  // Abîmée, puis débranchée : l'accueil le dit encore.
  for (const f of octetsDe(join(chemin, readdirSync(chemin)[0]))) { chmodSync(f, 0o600); const o = readFileSync(f); o[o.length >> 1] ^= 1; writeFileSync(f, o) }
  assert.equal((await un({ essayer: true })).code, 'controle')
  renameSync(prise, `${prise}-ailleurs`)
  m.ecrire('fiche.json', '{"n":2}')
  assert.equal((await un()).code, 'absent')
  const e = (await vu(m)).endroits[1]
  assert.deepEqual([e.erreur.code, e.enRetard, (await vu(m)).retard.length], ['controle', true, 1])
})

test('repartir avec une autre clé, comme la documentation le dit', { skip: RESTIC }, async () => {
  const m = await ordinateur(), a = new AtelierSauvegardes({ dossier: m.dossier, config: m.lieux.config, prevenir: () => {} })
  Object.assign(a.reglages, { lieux: m.lieux })
  await a.maintenant()
  renameSync(m.reglages.chemin('sauvegardes.json'), m.reglages.chemin('sauvegardes-vieux.json'))
  renameSync(m.lieux.depot, `${m.lieux.depot}-vieux`)
  await a.reglages.creer()
  assert.equal((await a.maintenant()).ici.fait, 'sauvegardé')
  assert.deepEqual((await a.bref()).retard, [])
})

test('ce qu’on demande pendant un passage attend son tour, et reçoit sa réponse à soi', { skip: RESTIC }, async () => {
  const m = await ordinateur(), a = new AtelierSauvegardes({ dossier: m.dossier, config: m.lieux.config, prevenir: () => {} }), prise = dossierJetable('cle')
  Object.assign(a.reglages, { lieux: m.lieux })
  await a.maintenant()
  m.ecrire('fiche.json', '{}')
  const premier = a.maintenant(), { id } = await a.ajouterDisque(prise), sien = a.maintenant({ seulement: [id] }), essai = a.maintenant({ seulement: ['ici'], essayer: true })
  assert.equal(a.maintenant({ seulement: [id] }), sien, 'la même demande n’attend pas deux fois')
  assert.deepEqual([(await premier).ici.fait, (await sien)[id].fait, (await essai).ici.fait], ['sauvegardé', 'sauvegardé', 'vérifié'])
})

test('les 24 mots tapés ne vont sur le disque qu’une fois qu’ils ont ouvert quelque chose', { skip: RESTIC }, async () => {
  const m = await ordinateur(), prise = dossierJetable('cle'), config = join(dossierJetable('neuf'), 'config')
  const vieux = new AtelierSauvegardes({ dossier: m.dossier, config: m.lieux.config, prevenir: () => {} })
  Object.assign(vieux.reglages, { lieux: m.lieux })
  await vieux.ajouterDisque(prise)
  await vieux.maintenant()
  const n = await ordinateur({ vide: true }), a = new AtelierSauvegardes({ dossier: n.dossier, config, prevenir: () => {} }), ecrit = () => existsSync(join(config, 'sauvegardes.json'))
  mkdirSync(config)
  await assert.rejects(a.commencer(enMots(nouvelleCle())), /feuille du coffre/, 'ceux du coffre sont reconnus, et refusés')
  await a.commencer(enMots(nouvelleCle(), 'sauvegardes'))
  await assert.rejects(a.ajouterDisque(prise), /pas de sauvegarde à cet endroit pour ces 24 mots/)
  await assert.rejects(a.suspendre(false), /ce ne sont peut-être pas les bons/)
  assert.deepEqual([ecrit(), (await a.bref()).aConfirmer], [false, true])
  await a.commencer((await m.reglages.lire()).cle) // on retape
  await a.ajouterDisque(prise)
  assert.deepEqual([ecrit(), (await a.bref()).aConfirmer], [true, false])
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
  const { versions: [v] } = await q.versions('disque-1')
  assert.equal((await q.fichiers('disque-1', v.id)).filter((f) => f.coffre).length, 1, 'le coffre compte pour un')
  await q.remettreEnPlace('disque-1', v.id)
  const sans = (d) => arbre(d).filter(([x]) => !/\.[0-9a-f]{8}\.tmp$|avant-retour|Lisez-moi/.test(x))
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
