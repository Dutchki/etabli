import assert from 'node:assert/strict'
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { Ateliers } from '../principal/coffre/ateliers.js'
import { Carnet } from '../principal/coffre/carnet.js'
import { Coffre } from '../principal/coffre/coffre.js'
import { dossierJetable } from './exemples.mjs'

const PHRASE = 'homard-festival-nuisible-frontal-calomnie-ruser-recolter-barque'
const neuf = async () => { const racine = join(dossierJetable('coffre'), 'Coffre'), c = new Coffre(racine, { travail: 10 }); await c.creer(PHRASE); return { racine, c, carnet: new Carnet(c), ateliers: new Ateliers(c) } }
const rouvrir = async (racine) => { const c = new Coffre(racine, { travail: 10 }); await c.ouvrir(PHRASE); return { c, carnet: new Carnet(c), ateliers: new Ateliers(c) } }
const fichiers = (racine) => readdirSync(join(racine, 'documents')).length

test('un contact se garde, se cherche, se corrige, et ne se mêle pas aux papiers', async () => {
  const { racine, c, carnet } = await neuf()
  const { id } = await carnet.garderContact(null, { civilite: 'Madame', prenom: 'Jeanne', nom: 'Durand', tels: [{ num: '06 39 98 00 02' }] }, 'Travail')
  await carnet.garderContact(null, { org: 'Mairie d’Exempleville', adresses: [{ rue: '1 place de la Mairie', cp: '69000', ville: 'Lyon' }] })
  await assert.rejects(carnet.garderContact(null, { civilite: 'Madame' }), /au moins un nom/)
  assert.deepEqual(carnet.contacts().map((x) => [x.titre, x.groupe]), [['Jeanne Durand', 'Travail'], ['Mairie d’Exempleville', '']])
  assert.deepEqual(['0639980002', 'travail', 'exempleville 69000', 'zzz'].map((demande) => carnet.contacts({ demande }).length), [1, 1, 1, 0])
  assert.deepEqual([c.lister().length, c.etat().documents, c.etat().contacts, c.lister({ demande: 'durand' }).length], [0, 0, 2, 0], 'la liste des papiers ne les a pas')
  // La même carte de visite, rangée comme un papier, est autre chose que le contact.
  const carte = (await c.lire(id)).octets
  assert.equal((await c.ajouter({ nom: 'Jeanne Durand.vcf', octets: carte })).deja, undefined)
  assert.equal((await carnet.garderContact(null, { civilite: 'Madame', prenom: 'Jeanne', nom: 'Durand', tels: [{ num: '06 39 98 00 02' }] }, 'Travail')).deja, true)
  // Corrigé en plusieurs fois : la version d'avant est à la corbeille, pas ses étapes.
  const changer = (nom, suite) => carnet.garderContact(id, { prenom: 'Jeanne', nom }, 'Travail', { suite })
  await changer('Duran', false)
  await changer('Durant', true)
  await changer('Durand-Martin', true)
  assert.equal(carnet.contacts()[0].titre, 'Jeanne Durand-Martin')
  assert.deepEqual(c.lister({ corbeille: true }).map((d) => [d.sorte, d.nom]), [['contact', 'Jeanne Durand (avant).vcf']])
  assert.equal(fichiers(racine), c.index.documents.length, 'les étapes ont quitté le disque')
  const r = await rouvrir(racine)
  assert.deepEqual(r.carnet.contacts().map((x) => x.contact), carnet.contacts().map((x) => x.contact))
  assert.equal(c.alertes.retrouves, undefined)
})

test('ouvrir une fiche et l’enregistrer telle quelle, puis la changer : l’original est à la corbeille, même quand la fenêtre dit que c’est la suite', async () => {
  const { racine, carnet } = await neuf(), { id } = await carnet.garderContact(null, { nom: 'Durand', tels: [{ num: '06 39 98 00 02' }] })
  // Une autre ouverture d'Établi : le contact existait avant.
  const r = await rouvrir(racine), la = (contact, suite) => r.carnet.garderContact(id, contact, '', { suite })
  await la({ nom: 'Durand', tels: [{ num: '06 39 98 00 02' }] }, false)
  await la({ nom: 'Durand' }, true)
  await la({ nom: 'Duran' }, true)
  assert.deepEqual(r.c.lister({ corbeille: true }).map((d) => d.nom), ['Durand (avant).vcf'])
  assert.match((await r.c.lire(r.c.lister({ corbeille: true })[0].id)).octets.toString(), /06 39 98 00 02/)
  // Déjà dans le carnet : ce qu'on y change ensuite n'est pas la suite d'un contact neuf.
  const deja = await r.carnet.garderContact(null, { nom: 'Duran' })
  assert.deepEqual([deja.id, deja.deja], [id, true])
  // Un mot de passe, de même.
  const s = await r.carnet.garderSecret(null, { titre: 'exemple.fr', motdepasse: 'premier', note: 'le code de secours est 42' }), t = (await rouvrir(racine)), changer = (champs, suite) => t.carnet.garderSecret(s.id, { titre: 'exemple.fr', ...champs }, { suite })
  await t.carnet.secret(s.id)
  await changer({ note: 'le code de secours est 42' }, false)
  await changer({ note: '' }, true)
  const avant = t.c.lister({ corbeille: true }).find((d) => d.sorte === 'secret')
  assert.match((await t.c.lire(avant.id)).octets.toString(), /secours est 42/)
})

test('mille contacts entrent en une fois, sans double ; et ressortent dans un fichier', async () => {
  const { c, carnet } = await neuf(), d = dossierJetable('vcf'), f = join(d, 'tout.vcf')
  writeFileSync(f, Array.from({ length: 60 }, (_, i) => `BEGIN:VCARD\nVERSION:3.0\nN:Nom${i % 50};Prenom;;;\nFN:Prenom Nom${i % 50}\nEND:VCARD`).join('\n'))
  const v = c.etat().version, dits = []
  assert.deepEqual(await carnet.importerContacts(f, (x) => dits.push(x)), { ajoutes: 50, deja: 10, joints: 0, coupes: 0 })
  assert.equal(c.etat().version, v + 1, 'une seule écriture de la liste')
  assert.ok(dits.length)
  assert.deepEqual(await carnet.importerContacts(f), { ajoutes: 0, deja: 60, joints: 0, coupes: 0 })
  await assert.rejects(carnet.importerContacts(join(d, 'absent.vcf')), /plus là/)
  writeFileSync(join(d, 'x.vcf'), 'rien')
  await assert.rejects(carnet.importerContacts(join(d, 'x.vcf')), /pas de contact/)
  assert.equal(await carnet.sortirContacts({ chemin: join(d, 'sortie.vcf') }), 50)
  assert.equal(readFileSync(join(d, 'sortie.vcf'), 'utf8').match(/BEGIN:VCARD/g).length, 50)
  assert.equal(statSync(join(d, 'sortie.vcf')).mode & 0o777, 0o600)
})

test('un mot de passe n’est dans aucune liste ; il se demande, il se change, et les derniers restent', async () => {
  const { racine, c, carnet } = await neuf(), SECRET = 'TrésSecret!42'
  const { id } = await carnet.garderSecret(null, { titre: '', identifiant: 'camille', adresse: 'https://www.exemple.fr/x', motdepasse: SECRET, note: 'note privée', groupe: '' })
  await carnet.garderSecret(null, { titre: 'Autre site', motdepasse: SECRET })
  await carnet.garderSecret(null, { titre: 'Sans', motdepasse: '' })
  const l = carnet.secrets()
  assert.deepEqual(l.map((x) => [x.titre, x.identifiant, x.hote, x.pareils]), [['Autre site', '', '', ['exemple.fr']], ['exemple.fr', 'camille', 'exemple.fr', ['Autre site']], ['Sans', '', '', []]])
  for (const [ou, x] of Object.entries({ liste: l, fiche: await carnet.secret(id), index: c.index, papiers: c.lister(), journal: c.journal() })) assert.ok(!JSON.stringify(x).includes(SECRET), `pas dans : ${ou}`)
  assert.ok(!JSON.stringify([c.index, l]).includes('note privée'), 'sa note non plus')
  assert.equal(await carnet.motDePasse(id), SECRET)
  // Changé en plusieurs frappes : l'historique ne retient que celui d'avant.
  await carnet.secret(id)
  for (const [i, m] of ['n', 'no', 'nouveau'].entries()) await carnet.garderSecret(id, { titre: 'Exemple', identifiant: 'camille', adresse: 'https://exemple.fr', motdepasse: m, note: '' }, { suite: i > 0 })
  assert.deepEqual([await carnet.motDePasse(id), await carnet.motDePasse(id, 0), (await carnet.secret(id)).avant.length], ['nouveau', SECRET, 1])
  // Sans dire de mot de passe, le sien reste.
  await carnet.garderSecret(id, { titre: 'Exemple', identifiant: 'cam', adresse: '' })
  assert.deepEqual([await carnet.motDePasse(id), carnet.secrets().find((x) => x.id === id).identifiant, (await carnet.secret(id)).avant.length], ['nouveau', 'cam', 1])
  for (let i = 0; i < 8; i++) { await carnet.secret(id); await carnet.garderSecret(id, { titre: 'Exemple', motdepasse: `m${i}` }) }
  assert.equal((await carnet.secret(id)).avant.length, 5)
  await assert.rejects(carnet.motDePasse((await c.ajouter({ nom: 'a.txt', octets: Buffer.from('a') })).id), /pas un mot de passe/)
  // Changer la clé du coffre garde de quoi voir les doublons.
  const pareils = () => carnet.secrets().filter((x) => x.pareils.length).length
  await carnet.garderSecret(null, { titre: 'Encore', motdepasse: SECRET })
  assert.equal(pareils(), 2)
  await c.renouveler(PHRASE)
  await carnet.garderSecret(null, { titre: 'Après', motdepasse: SECRET })
  assert.equal(pareils(), 3)
  assert.equal((await rouvrir(racine)).carnet.secrets().length, 5)
})

test('la liste perdue, puis refaite : deux sites qui ont le même mot de passe se voient encore, même avec un neuf', async () => {
  const { racine, carnet } = await neuf()
  await carnet.garderSecret(null, { titre: 'A', motdepasse: 'le même' })
  await carnet.garderSecret(null, { titre: 'B', motdepasse: 'le même' })
  await carnet.garderSecret(null, { titre: 'C', motdepasse: 'un autre' })
  rmSync(join(racine, 'index.age'))
  rmSync(join(racine, '.anciens'), { recursive: true, force: true })
  const r = await rouvrir(racine)
  assert.equal(r.c.index.sel, undefined, 'la clé des traces est partie avec la liste')
  await r.carnet.garderSecret(null, { titre: 'D', motdepasse: 'le même' })
  assert.deepEqual(r.carnet.secrets().map((x) => [x.titre, x.pareils]), [['A', ['B', 'D']], ['B', ['A', 'D']], ['C', []], ['D', ['A', 'B']]])
})

test('copié puis changé dans la même fiche : celui qu’on a peut-être déjà collé sur le site reste dans l’historique', async () => {
  const { carnet } = await neuf(), { id } = await carnet.garderSecret(null, { titre: 'Site', motdepasse: 'premier' })
  await carnet.secret(id)
  await carnet.garderSecret(id, { titre: 'Site', motdepasse: 'tiré un' }, { suite: false })
  assert.equal(await carnet.aCopier(id), 'tiré un')
  await carnet.garderSecret(id, { titre: 'Site', motdepasse: 'tiré deux' }, { suite: true })
  assert.deepEqual([await carnet.motDePasse(id), await carnet.motDePasse(id, 0), await carnet.motDePasse(id, 1)], ['tiré deux', 'tiré un', 'premier'])
})

test('lire pendant qu’on change : la version d’avant, entière, et non une fausse alerte', async () => {
  const { c } = await neuf(), v = (i) => Buffer.alloc(300000, `version ${i} `), { id } = await c.ajouter({ nom: 'note.txt', octets: v(0) })
  // Le premier morceau est lu ; le document change, et son ancien fichier s'efface ; la lecture s'achève.
  const flux = c.morceaux(c.trouver(id)), lu = [(await flux.next()).value]
  await c.remplacer(id, v(1), {}, { suite: true })
  for await (const m of flux) lu.push(m)
  assert.ok(Buffer.concat(lu).equals(v(0)))
  assert.ok((await c.lire(id)).octets.equals(v(1)))
})

test('un export s’annonce avant d’entrer ; tout ressortir demande la phrase', async () => {
  const { carnet } = await neuf(), d = dossierJetable('csv'), f = join(d, 'chrome.csv')
  writeFileSync(f, 'name,url,username,password\nA,https://a.exemple,u,"p,1"\nB,https://b.exemple,u,\nC,,v,p2\n')
  assert.deepEqual(await carnet.lireExport(f), { combien: 2, sans: 1, noms: ['A', 'C'] })
  assert.equal(carnet.secrets().length, 0, 'rien n’est entré')
  assert.deepEqual([await carnet.garderExport(), await carnet.garderExport()], [{ ajoutes: 2, deja: 0 }, { ajoutes: 0, deja: 0 }])
  await assert.rejects(carnet.sortirSecrets({ chemin: join(d, 'non.csv') }, 'pas-la-bonne-phrase'), /phrase/)
  assert.deepEqual(readdirSync(d), ['chrome.csv'])
  assert.equal(await carnet.sortirSecrets({ chemin: join(d, 'oui.csv') }, PHRASE), 2)
  assert.equal(readFileSync(join(d, 'oui.csv'), 'utf8'), 'name,url,username,password,note,folder\r\n"A","https://a.exemple","u","p,1","",""\r\n"C","","v","p2","",""\r\n')
})

test('un travail de l’atelier garde ce qui est posé, suit son document, et n’encombre rien', async () => {
  const { racine, c, ateliers } = await neuf(), bail = await c.ajouter({ nom: 'bail.pdf', octets: Buffer.from('%PDF bail') }), id = ateliers.neuf()
  assert.equal(c.etat().version, 2, 'un numéro n’écrit rien')
  const { cle } = await ateliers.page(id, Buffer.from('%PDF bail'), { papiers: [bail.id] })
  assert.equal(cle, c.trouver(bail.id).sha256)
  assert.equal(c.index.documents.length, 1, 'les pages d’un papier du coffre ne se copient pas')
  const photo = await ateliers.page(id, Buffer.from('%PDF photo'), { nom: 'photo.pdf' }), D = (...cles) => ({ nom: 'Bail signé', sources: cles.map((x, i) => ({ id: `s${i}`, cle: x })), pages: [] })
  await ateliers.garder(id, { nom: 'Bail signé', donnees: D(cle, photo.cle), cles: [cle, photo.cle] })
  for (let i = 0; i < 5; i++) await ateliers.garder(id, { nom: 'Bail signé', donnees: { ...D(cle, photo.cle), i }, cles: [cle, photo.cle] })
  assert.deepEqual(ateliers.lister().enCours.map((x) => [x.id, x.nom]), [[id, 'Bail signé']])
  assert.deepEqual([c.lister().length, c.lister({ corbeille: true }).length, c.etat().corbeille, c.index.documents.length, fichiers(racine)], [1, 0, 0, 3, 3])
  assert.equal((await ateliers.pages(id, photo.cle)).octets.toString(), '%PDF photo')
  // Une page retirée du travail s'efface.
  await ateliers.garder(id, { nom: 'Bail signé', donnees: D(cle), cles: [cle, photo.cle] })
  assert.deepEqual([c.index.documents.length, (await ateliers.lire(id)).cles], [2, [cle]])
  // Le résultat prend la place du bail : le travail garde les pages d'avant.
  await ateliers.garderPages(id, bail.id)
  await c.remplacer(bail.id, Buffer.from('%PDF bail signé'), {})
  await ateliers.lier(id, bail.id)
  assert.deepEqual([ateliers.lister().enCours, ateliers.lister().de], [[], { [bail.id]: id }])
  assert.deepEqual([(await ateliers.pages(id, cle)).octets.toString(), (await ateliers.lire(id)).cles], ['%PDF bail', [cle]])
  // À la corbeille, il emmène son travail, et le ramène ; effacé, rien n'en reste.
  await c.jeter(bail.id)
  assert.deepEqual([ateliers.lister().de, c.lister({ corbeille: true }).map((d) => d.nom).sort()], [{}, ['bail (avant).pdf', 'bail.pdf']])
  await c.reprendre(bail.id)
  assert.deepEqual(ateliers.lister().de, { [bail.id]: id })
  await c.jeter(bail.id)
  await c.effacer(null)
  assert.deepEqual([c.index.documents.length, fichiers(racine)], [0, 0])
  await assert.rejects(ateliers.pages(id, cle), /plus dans le coffre/)
  const r = await rouvrir(racine)
  assert.deepEqual(r.c.alertes, {})
})

test('effacer l’original d’un PDF signé : le signé se modifie encore, et de l’original il ne reste que ses pages', async () => {
  const { racine, c, ateliers } = await neuf(), octets = Buffer.from('%PDF bail'), bail = await c.ajouter({ nom: 'bail.pdf', octets, note: 'loyer', dossier: 'Maison' }), id = ateliers.neuf(), autre = ateliers.neuf()
  const { cle } = await ateliers.page(id, octets, { papiers: [bail.id] }), donnees = { sources: [{ id: 's', cle }] }
  await ateliers.garder(id, { nom: 'Bail signé', donnees, cles: [cle] })
  const signe = await c.ajouter({ nom: 'Bail signé.pdf', octets: Buffer.from('%PDF bail signé') })
  await ateliers.lier(id, signe.id)
  await ateliers.garder(autre, { nom: 'Bail et annexes', donnees, cles: [cle] })
  await c.jeter(bail.id)
  assert.deepEqual(await c.effacer(bail.id), { effaces: 1, gardent: ['Bail signé'] })
  assert.deepEqual([c.lister().map((d) => d.nom), c.lister({ corbeille: true })], [['Bail signé.pdf'], []])
  for (const t of [id, autre]) assert.ok((await ateliers.pages(t, cle)).octets.equals(octets))
  // La liste perdue, il ne revient pas : son fichier ne dit plus que ses pages.
  const reste = c.trouver(bail.id)
  assert.deepEqual([reste.note, reste.dossier, reste.atelier], ['', '', { projet: id }])
  assert.deepEqual((await c.parcourir(reste.fichier)).description.note, '')
  assert.equal(fichiers(racine), c.index.documents.length)
  // Le signé s'en va : l'autre travail garde ses pages. Lui aussi : plus rien.
  await c.jeter(signe.id)
  assert.deepEqual(await c.effacer(null), { effaces: 1, gardent: [] })
  assert.ok((await ateliers.pages(autre, cle)).octets.equals(octets))
  const r = await rouvrir(racine)
  assert.equal((await r.ateliers.pages(autre, cle)).octets.toString(), '%PDF bail')
  await r.c.changer(() => r.c.oter([r.c.trouver(autre)]))
  await r.c.balayer()
  assert.deepEqual([r.c.index.documents.length, fichiers(racine)], [0, 0])
})

test('effacer un document dont le fichier manque l’efface, même si un travail s’en sert', async () => {
  const { racine, c, ateliers } = await neuf(), octets = Buffer.from('%PDF x'), x = await c.ajouter({ nom: 'x.pdf', octets }), id = ateliers.neuf(), { sha256 } = c.trouver(x.id)
  await ateliers.garder(id, { nom: 'X', donnees: { sources: [{ id: 's', cle: sha256 }] }, cles: [sha256] })
  rmSync(join(racine, 'documents', c.trouver(x.id).fichier))
  const r = await rouvrir(racine)
  assert.deepEqual(r.c.alertes.manquent, [x.id])
  await r.c.jeter(x.id)
  assert.deepEqual(await r.c.effacer(x.id), { effaces: 1, gardent: [] })
  assert.equal(r.c.alertes.manquent, undefined)
  await r.c.renouveler(PHRASE)
})

test('les dossiers du coffre : l’un dans l’autre, vides ou non, rangés d’un coup et défaits de même', async () => {
  const { racine, c } = await neuf(), mettre = async (nom, dossier) => (await c.ajouter({ nom, octets: Buffer.from(nom), dossier })).id
  const a = await mettre('scan.pdf', 'Papiers/Identité'), b = await mettre('b.pdf', '')
  assert.deepEqual(c.lister().find((d) => d.id === a).genre, 'identite', 'le dossier le plus proche dit le type')
  const v = c.etat().version, avant = await c.ranger({ documents: [{ id: a, dossier: 'Chorale / Partitions' }, { id: b, dossier: 'Chorale' }], dossiers: ['Chorale/Vide', ' / ', 'Chorale/Vide'] })
  assert.equal(c.etat().version, v + 1)
  assert.deepEqual([c.trouver(a).dossier, c.trouver(a).genre, c.etat().dossiers], ['Chorale/Partitions', 'identite', ['Chorale/Vide']], 'une pièce d’identité le reste')
  await c.ranger(avant)
  assert.deepEqual([c.trouver(a).dossier, c.trouver(b).dossier, c.etat().dossiers], ['Papiers/Identité', '', []])
  await c.ranger({ dossiers: ['Vide'] })
  await c.renouveler(PHRASE)
  assert.deepEqual((await rouvrir(racine)).c.etat().dossiers, ['Vide'], 'changer la clé les garde')
})

test('une empreinte ne donne que des pages : celle d’un mot de passe, d’un contact ou d’un autre travail se devine, et ne donne rien', async () => {
  const { racine, c, carnet, ateliers } = await neuf(), id = ateliers.neuf(), autre = ateliers.neuf()
  const secret = await carnet.garderSecret(null, { titre: 'exemple.fr', motdepasse: 'soleil2026' }), contact = await carnet.garderContact(null, { nom: 'Durand' })
  const sien = await ateliers.page(autre, Buffer.from('%PDF à un autre travail'))
  await ateliers.garder(autre, { nom: 'Autre', donnees: { sources: [{ id: 'a', cle: sien.cle }] }, cles: [sien.cle] })
  const passeport = await c.ajouter({ nom: 'passeport.pdf', octets: Buffer.from('%PDF passeport') })
  for (const x of [secret.id, contact.id, autre].map((i) => c.trouver(i).sha256).concat(sien.cle)) await assert.rejects(ateliers.pages(id, x), /plus dans le coffre/)
  // Celles d'un papier : seulement si la fenêtre les lui a données, ce qu'elle retient, et qui ne se lit pas dans ce qu'il écrit.
  const { sha256 } = c.trouver(passeport.id), sources = [{ id: 'p', cle: sha256 }]
  await ateliers.garder(id, { nom: 'Piège', donnees: { sources } })
  assert.deepEqual((await ateliers.lire(id)).cles, [])
  await ateliers.garder(id, { nom: 'Bon', donnees: { sources }, cles: [sha256, 'pas une empreinte'] })
  assert.deepEqual((await ateliers.lire(id)).cles, [sha256])
  // Rangée ou non, une page qui est aussi un papier du coffre ne dit pas qu'il y est.
  const n = c.index.documents.length
  await ateliers.page(id, Buffer.from('%PDF passeport'))
  assert.equal(c.index.documents.length, n + 1)
  await ateliers.page(id, Buffer.from('%PDF passeport'), { papiers: [passeport.id] })
  assert.equal(c.index.documents.length, n + 1)
  assert.deepEqual((await (await rouvrir(racine)).ateliers.lire(id)).cles, [sha256])
})

test('ce qu’une sauvegarde rend : contacts et mots de passe aussi, pas les travaux en cours', async () => {
  const { racine, carnet, ateliers } = await neuf(), autre = await neuf()
  await carnet.garderContact(null, { nom: 'Durand' })
  await carnet.garderSecret(null, { titre: 'Site', motdepasse: 'x' })
  await ateliers.garder(ateliers.neuf(), { nom: 'En cours', donnees: {} })
  const l = await autre.c.manquants(racine, PHRASE)
  assert.deepEqual(l.map((d) => [d.nom, d.sorte]), [['Durand', 'contact'], ['Site', 'secret']])
  assert.equal(await autre.c.reprendreDe(racine, l.map((d) => d.id), PHRASE), 2)
  assert.deepEqual([autre.carnet.contacts()[0].titre, await autre.carnet.motDePasse(autre.carnet.secrets()[0].id)], ['Durand', 'x'])
  assert.equal(autre.c.lister().length, 0)
})
