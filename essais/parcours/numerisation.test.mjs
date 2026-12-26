// Du scanner au PDF, et au coffre : avec un faux scanner, dans la vraie application.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { PDFDocument } from '../../interface/moteur-pdf/pdf-lib.min.mjs'
import { fauxScanner } from '../exemples.mjs'
import { coffreDe, creer } from './coffre.mjs'
import { lancer } from './lancer.mjs'

process.env.ETABLI_COFFRE_TRAVAIL = '12'
const scanner = fauxScanner(), chemin = process.env.PATH
process.env.PATH = `${scanner.dossier}:${chemin}`
let e, phrase
before(async () => { e = await lancer() })
after(async () => { await e?.fermer(); process.env.PATH = chemin })

const fichiers = (d) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((x) => x.isFile()).map((x) => join(x.parentPath, x.name))
/** Une page numérisée ne traîne nulle part : ni ses points, ni son image. */
const enClair = () => [e.dossier, e.config].flatMap(fichiers).filter((c) => { const o = readFileSync(c); return o.includes('SANE data follows') || (o[0] === 0xff && o[1] === 0xd8) || o.includes('/DCTDecode') })
const pageFaite = (w, n) => w.waitForSelector(`.nu-mini:nth-child(${n}):not(:disabled)`, { timeout: 30000 })

test('deux feuilles deviennent un PDF, à leur taille réelle', async () => {
  await e.aller('scanner')
  assert.match(await e.accueil.textContent('#sc-la'), /Aucun scanner pour l’instant/)
  await e.accueil.click('[data-faire=chercher]')
  await e.accueil.waitForSelector('#sc-la .et-ligne:has-text("Hewlett-Packard Exemple 2100 series")')
  const w = await e.ouvrant(() => e.accueil.click('#sc-la [data-faire=numeriser]'))
  await w.waitForSelector('.nu-fenetre [data-faire=page]')
  await w.click('.nu-fenetre [data-faire=page]')
  await pageFaite(w, 1)
  // Ce qu'on lui a demandé : une feuille A4, en couleurs, assez fine pour être lue.
  const d = scanner.demandes().at(-1), de = (o) => d[d.indexOf(o) + 1]
  assert.deepEqual([de('-d'), de('--mode'), de('--resolution'), de('-x'), de('-y'), de('--format=pnm') !== undefined], ['exemple:/usb/1', 'Color', '300', '210', '297', true])
  await w.selectOption('[name=format]', 'photo')
  await w.click('.nu-fenetre [data-faire=page]')
  await pageFaite(w, 2)
  await w.click('.nu-gestes [data-faire=tourner]')
  // Retirée par erreur, elle revient telle quelle.
  await w.click('.nu-gestes [data-faire=retirer]')
  assert.equal(await w.locator('.nu-mini').count(), 1)
  await w.click('.et-message button')
  await pageFaite(w, 2)
  assert.deepEqual(enClair(), [], 'rien n’est écrit tant qu’on n’a pas terminé')
  await w.click('[data-faire=finir]')
  await w.waitForSelector('.pd-vignette:nth-child(2)', { timeout: 30000 })
  assert.match(await w.inputValue('#nom-pdf'), /^Numérisé le .+ à \d+h\d\d$/)
  await w.waitForSelector('#etat:has-text("Enregistré")')
  const [source] = fichiers(e.dossier).filter((c) => c.endsWith('.pdf')).map((c) => readFileSync(c))
  const pdf = await PDFDocument.load(source), pages = pdf.getPages().map((p) => ({ ...p.getSize(), tour: p.getRotation().angle }))
  assert.deepEqual(pages.map((p) => [Math.round(p.width / 72 * 25.4), Math.round(p.height / 72 * 25.4), p.tour]), [[210, 297, 0], [100, 150, 90]])
  assert.deepEqual(e.erreurs, [])
  await w.close()
})

test('ce qui ne va pas se dit, et rien n’est perdu', async () => {
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'pdf', { nouveau: 1, numeriser: 1 }))
  await w.waitForSelector('.nu-fenetre [data-faire=page]')
  scanner.regler({ souci: 'sane_start: Scanner cover is open' })
  await w.click('.nu-fenetre [data-faire=page]')
  await w.waitForSelector('#nu-dit:has-text("Le couvercle du scanner est ouvert")')
  scanner.regler({ coupe: true })
  await w.click('.nu-fenetre [data-faire=page]')
  await pageFaite(w, 1)
  await w.waitForSelector('#nu-dit:has-text("incomplète")')
  // Arrêtée en route : cette page n'est pas gardée, l'autre si.
  scanner.regler({ lent: 100 })
  await w.click('.nu-fenetre [data-faire=page]')
  await w.waitForSelector('#nu-dit:has-text("Page 2, ")')
  await w.click('[data-faire=arreter]')
  await w.waitForSelector('#nu-dit:has-text("Arrêté")')
  assert.equal(await w.locator('.nu-mini').count(), 1)
  // Échap demande d'abord.
  await w.keyboard.press('Escape')
  await w.waitForSelector('.et-question:has-text("1 page numérisée n’est rangée nulle part")')
  await w.keyboard.press('Escape')
  await w.waitForSelector('.et-question', { state: 'detached' })
  assert.equal(await w.locator('.nu-mini').count(), 1)
  await w.keyboard.press('Escape')
  await w.click('.et-question [type=submit]')
  await w.waitForSelector('.nu-fenetre', { state: 'detached' })
  // Sans scanner : où en chercher un.
  scanner.regler({ absent: true })
  await w.click('#depot [data-faire=numeriser]')
  await w.click('.nu-fenetre [data-faire=chercher]')
  await w.waitForSelector('#nu-dit:has-text("Aucun scanner ne répond")')
  await w.click('[data-faire=relier]')
  await e.accueil.waitForSelector('#vue[data-rubrique=scanner] #sc-relier form')
  scanner.regler({})
  assert.deepEqual(e.erreurs, [])
  await w.close()
})

test('retirer une page, commencer la suivante, puis « Annuler » : elle revient à sa place', async () => {
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'pdf', { nouveau: 1, numeriser: 1 }))
  await w.waitForSelector('.nu-fenetre [data-faire=page]')
  for (const n of [1, 2]) { await w.click('.nu-fenetre [data-faire=page]'); await pageFaite(w, n) }
  const [une, deux] = await w.$$eval('.nu-mini img', (l) => l.map((x) => x.src))
  await w.click('.nu-mini:nth-child(1)')
  await w.click('.nu-gestes [data-faire=retirer]')
  scanner.regler({ lent: 40 })
  await w.click('.nu-fenetre [data-faire=page]')
  await w.waitForSelector('#nu-dit:has-text("Page 2, ")')
  await w.click('.et-message button')
  scanner.regler({})
  await pageFaite(w, 3)
  assert.deepEqual((await w.$$eval('.nu-mini img', (l) => l.map((x) => x.src))).slice(0, 2), [une, deux])
  await w.click('[data-faire=finir]')
  await w.waitForSelector('.pd-vignette:nth-child(3)', { timeout: 30000 })
  assert.deepEqual(e.erreurs, [])
  await w.close()
})

test('la fenêtre fermée au milieu : les pages déjà faites sont dans le PDF', async () => {
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'pdf', { nouveau: 1, numeriser: 1 }))
  await w.waitForSelector('.nu-fenetre [data-faire=page]')
  await w.click('.nu-fenetre [data-faire=page]')
  await pageFaite(w, 1)
  scanner.regler({ lent: 100 })
  await w.click('.nu-fenetre [data-faire=page]')
  await w.waitForSelector('#nu-dit:has-text("Page 2, ")')
  const avant = (await e.appeler('documents.lister')).filter((d) => d.outil === 'pdf').length
  const partie = w.waitForEvent('close')
  await e.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((f) => f.webContents.getURL().includes('/outils/pdf/')).close())
  await partie
  scanner.regler({})
  await e.quand(async () => (await e.appeler('documents.lister')).filter((d) => d.outil === 'pdf').length === avant + 1, 'le PDF, avec sa page')
  // Fermée juste après « Terminer », avant même que les pages ne soient à l'écran : elles y sont toutes, une seule fois.
  const y = await e.ouvrant(() => e.appeler('documents.ouvrir', 'pdf', { nouveau: 1, numeriser: 1 })), avantY = new Set((await e.appeler('documents.lister')).map((d) => d.id))
  await y.waitForSelector('.nu-fenetre [data-faire=page]')
  for (const n of [1, 2]) { await y.click('.nu-fenetre [data-faire=page]'); await pageFaite(y, n) }
  const partieY = y.waitForEvent('close')
  await y.click('[data-faire=finir]')
  await e.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((f) => f.webContents.getURL().includes('/outils/pdf/')).close())
  await partieY
  const neuf = await e.quand(async () => (await e.appeler('documents.lister')).find((d) => d.outil === 'pdf' && !avantY.has(d.id)), 'le PDF, avec ses deux pages')
  assert.equal((await e.appeler('documents.lire', neuf.id)).donnees.pages.length, 2)
  // Et le scanner est libre pour la suite.
  const x = await e.ouvrant(() => e.appeler('documents.ouvrir', 'pdf', { nouveau: 1, numeriser: 1 }))
  await x.waitForSelector('.nu-fenetre [data-faire=page]')
  await x.click('.nu-fenetre [data-faire=page]')
  await pageFaite(x, 1)
  await x.keyboard.press('Escape')
  await x.click('.et-question [type=submit]')
  await x.waitForSelector('.nu-fenetre', { state: 'detached' })
  assert.deepEqual(e.erreurs, [])
  await x.close()
})

test('numériser se voit dans la barre de titre, et ne s’arrête que de sa propre fenêtre', async () => {
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'pdf', { nouveau: 1, numeriser: 1 })), titres = () => e.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((f) => f.getTitle()))
  await w.waitForSelector('.nu-fenetre [data-faire=page]')
  assert.ok(!(await titres()).includes('Numérisation en cours'))
  scanner.regler({ lent: 40 })
  await w.click('.nu-fenetre [data-faire=page]')
  await w.waitForSelector('#nu-dit:has-text("Page 1, ")')
  await w.evaluate(() => { document.title = 'Rien à voir' })
  await e.appeler('numerisation.arreter')
  assert.ok((await titres()).includes('Numérisation en cours'))
  scanner.regler({})
  await pageFaite(w, 1)
  assert.deepEqual((await titres()).filter((t) => /Numérisation|Rien/.test(t)), ['Rien à voir'], 'la page a repris son titre')
  await w.keyboard.press('Escape')
  await w.click('.et-question [type=submit]')
  await w.waitForSelector('.nu-fenetre', { state: 'detached' })
  assert.deepEqual(e.erreurs, [])
  await w.close()
})

test('une page ouverte ailleurs ne lance pas le scanner', async () => {
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'pdf', { nouveau: 1 })), avant = scanner.demandes().length
  const demander = (a, ...x) => w.evaluate(async ([a, x]) => (await window.etabli.appeler(a, ...x)).erreur ?? '', [a, x])
  await e.app.evaluate(({ BrowserWindow }) => { for (const f of BrowserWindow.getAllWindows()) f.geste = 0 })
  const { scanners: [s] } = await e.appeler('numerisation.chercher')
  const cherche = scanner.demandes().length
  assert.match(await demander('numerisation.page', { n: 1, id: s.id }), /Cliquez sur « Numériser »/)
  // Relier un serveur, ou voir la clé d'Établi : seulement depuis l'accueil.
  for (const a of ['numerisation.commande', 'numerisation.relier', 'numerisation.delier', 'numerisation.lire']) assert.equal(await demander(a, '127.0.0.1', 'x'), 'Demande refusée.', a)
  assert.equal(scanner.demandes().length, cherche)
  assert.ok(cherche > avant)
  await w.close()
})

test('le scanner d’un autre ordinateur, relié depuis Établi', async () => {
  // Le vrai SSH est essayé dans essais/numerisation.test.mjs : ici, un faux, qui lance ce que paquet/serveur pose là-bas.
  const la = (nom, t) => writeFileSync(join(scanner.dossier, nom), t, { mode: 0o755 })
  la('la-bas', execFileSync('bash', ['-c', `source <(sed '$d' "$1"); outil_scanner "$2"`, '_', resolve('paquet', 'serveur'), join(scanner.dossier, 'vus')]))
  la('ssh', `#!/bin/bash\nprintf '%s\\n' "$*" >> "${scanner.dossier}/ssh.txt"\nSSH_ORIGINAL_COMMAND="\${!#}" exec "${scanner.dossier}/la-bas"\n`)
  await e.aller('outils')
  await e.aller('scanner')
  assert.match(await e.accueil.textContent('.sa-commande code'), /^wget -qO- https:\/\/etabli\.aslak\.fr\/serveur \| sudo bash -s -- scanner 'ssh-ed25519 [A-Za-z0-9+/=]+ etabli@\S+'$/)
  const avant = await e.accueil.textContent('.sa-commande code')
  await e.accueil.fill('[name=ligne]', `etabli-serveur:2222:ssh-ed25519:${'A'.repeat(68)}@192.0.2.7`)
  await e.accueil.waitForFunction(() => document.querySelector('[name=adresse]').value === '192.0.2.7')
  await e.accueil.fill('[name=adresse]', 'autre.exemple.fr')
  await e.accueil.click('#sc-relier [type=submit]')
  await e.accueil.waitForSelector('#sc-relier:has-text("Établi est relié au serveur")', { timeout: 20000 })
  await e.accueil.waitForSelector('#sc-la:has-text("Sur le serveur autre.exemple.fr")')
  assert.match(readFileSync(join(scanner.dossier, 'ssh.txt'), 'utf8'), /^-T -p 2222 .*StrictHostKeyChecking=yes.* -l etabli-scanner -- autre\.exemple\.fr scanners\n$/)
  // Une page, de là-bas.
  const w = await e.ouvrant(() => e.accueil.click('#sc-la [data-faire=numeriser]'))
  await w.waitForSelector('.nu-fenetre [name=scanner]')
  await w.selectOption('.nu-fenetre [name=scanner]', { label: 'Hewlett-Packard Exemple 2100 series, sur le serveur de la maison' })
  await w.selectOption('.nu-fenetre [name=finesse]', '150')
  await w.selectOption('.nu-fenetre [name=format]', 'a4')
  await w.click('.nu-fenetre [data-faire=page]')
  await pageFaite(w, 1)
  await w.click('[data-faire=finir]')
  await w.waitForSelector('.pd-vignette', { timeout: 30000 })
  assert.match(readFileSync(join(scanner.dossier, 'ssh.txt'), 'utf8'), /numeriser\|Color\|150\|210\|297\|\|exemple:\/usb\/1\n$/)
  await w.close()
  await e.accueil.click('[data-faire=delier]')
  await e.accueil.click('.et-question [type=submit]')
  await e.accueil.waitForSelector('#sc-relier form')
  // La clé est oubliée : la ligne à taper en porte une autre, celle dont Établi se servira.
  const ligne = await e.accueil.textContent('.sa-commande code')
  assert.equal(ligne, (await e.appeler('numerisation.commande')).commande)
  assert.notEqual(ligne, avant)
  assert.deepEqual(e.erreurs, [])
})

test('dans le coffre : du scanner au document chiffré, et rien en clair', async () => {
  const c = await coffreDe(e), avant = enClair().length;
  ({ phrase } = await creer(c))
  await c.dans('[...document.querySelectorAll("button")].find((b) => b.textContent === "Plus tard").click()')
  await c.quand('document.querySelector("[data-quoi=numerisation]")')
  await c.nouveau('numerisation')
  await c.quand('document.querySelector(".nu-fenetre [data-faire=page]")')
  await c.cliquer('.nu-fenetre [data-faire=page]')
  await c.quand('document.querySelector(".nu-mini:not(:disabled)")', 30000)
  await c.cliquer('[data-faire=finir]')
  await c.quand('document.querySelector(".co-document[open]")', 20000)
  assert.equal(await c.dans('document.activeElement.name'), 'nom')
  await c.dit('Rangé dans le coffre')
  await c.cliquer('.co-document [data-faire=fermer]')
  await c.quand('!document.querySelector(".co-document")')
  // Verrouillé au milieu : les pages déjà faites sont dans le coffre à la prochaine ouverture.
  await c.nouveau('numerisation')
  await c.quand('document.querySelector(".nu-fenetre [data-faire=page]")')
  await c.cliquer('.nu-fenetre [data-faire=page]')
  await c.quand('document.querySelector(".nu-mini:not(:disabled)")', 30000)
  scanner.regler({ lent: 100 })
  await c.cliquer('.nu-fenetre [data-faire=page]')
  await c.dit('Page 2, ')
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  scanner.regler({})
  assert.match(await c.texte(), /Les pages que vous numérisiez y sont rangées/)
  assert.doesNotMatch(await c.texte(), /pas enregistré/)
  await c.ouvrir(phrase)
  await c.quand('document.querySelectorAll(".et-ligne__texte").length === 2', 30000)
  assert.equal(enClair().length, avant)
})

test('l’atelier PDF du coffre numérise par la fenêtre du coffre', async () => {
  const c = await coffreDe(e)
  await c.nouveau('pdf')
  await c.quand('document.body?.dataset.pret === "oui"', 20000, 'atelier')
  await c.dans('document.querySelector("#depot [data-faire=numeriser]").click()', 'atelier')
  await c.quand('document.querySelector(".nu-fenetre [data-faire=page]")')
  // Lui-même n'a rien du scanner : ni la fenêtre, ni les pages.
  assert.equal(await c.dans('!!document.querySelector(".nu-fenetre")', 'atelier'), false)
  await new Promise((ok) => { setTimeout(ok, 700) }) // la fenêtre s'est ouverte d'elle-même : un clic trop rapide n'y compte pas
  await c.cliquer('.nu-fenetre [data-faire=page]')
  await c.quand('document.querySelector(".nu-mini:not(:disabled)")', 30000)
  await c.cliquer('[data-faire=finir]')
  await c.quand('document.querySelectorAll(".pd-vignette").length === 1', 30000, 'atelier')
  await c.quand('document.querySelector("#etat")?.textContent.includes("Enregistré")', 20000, 'atelier')
  // Verrouillé juste après « Terminer » : les pages sont dans ce travail, ou à côté, et nulle part en clair.
  const avant = enClair().length, gardien = (action, ...donnees) => c.dans(`window.coffre.gardien(${JSON.stringify(action)}, ${JSON.stringify(donnees)}).then((r) => r.valeur)`), combien = async () => { const [p] = (await gardien('travaux')).enCours; return [(await gardien('travail', p.id)).donnees.pages.length, (await gardien('lister', {})).length] }
  const [pages, papiers] = await combien()
  await c.dans('document.querySelector("[data-faire=numeriser]").click()', 'atelier')
  await c.quand('document.querySelector(".nu-fenetre [data-faire=page]")')
  await new Promise((ok) => { setTimeout(ok, 700) })
  for (const n of [1, 2]) { await c.cliquer('.nu-fenetre [data-faire=page]'); await c.quand(`document.querySelectorAll(".nu-mini:not(:disabled)").length === ${n}`, 30000) }
  await c.cliquer('[data-faire=finir]')
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  assert.doesNotMatch(await c.texte(), /pas enregistré/)
  await c.ouvrir(phrase)
  await c.dit('PDF commencés', 30000)
  const [pages2, papiers2] = await combien()
  assert.ok(pages2 === pages + 2 || papiers2 === papiers + 1, `${pages2} pages, ${papiers2} documents`)
  assert.equal(enClair().length, avant)
  // L'atelier n'arrive pas à les prendre : elles vont dans le coffre, à côté, et on le dit.
  await c.nouveau('pdf')
  await c.quand('document.body?.dataset.pret === "oui"', 20000, 'atelier')
  await c.dans('window.Worker = class { constructor() { throw new Error("pas de place") } }; document.querySelector("#depot [data-faire=numeriser]").click()', 'atelier')
  await c.quand('document.querySelector(".nu-fenetre [data-faire=page]")')
  await new Promise((ok) => { setTimeout(ok, 700) })
  await c.cliquer('.nu-fenetre [data-faire=page]')
  await c.quand('document.querySelector(".nu-mini:not(:disabled)")', 30000)
  await c.cliquer('[data-faire=finir]')
  await c.quand('document.querySelector("dialog[open]")?.innerText.includes("n’a pas pu être ajouté")', 20000, 'atelier')
  await c.cliquer('[data-faire=fermer-atelier]')
  await c.dit('Les pages numérisées n’étaient pas encore dans ce PDF. Elles sont dans le coffre', 20000)
  assert.equal((await gardien('lister', {})).length, papiers2 + 1)
  assert.deepEqual(e.erreurs.splice(0).filter((x) => !/pas de place|abîmé|pas pu entrer/.test(x)), [])
})

test('dans l’atelier d’Établi, la fenêtre du scanner garde les pages qui n’ont pas pu entrer dans le PDF', async () => {
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'pdf', { nouveau: 1, numeriser: 1 }))
  await w.waitForSelector('.nu-fenetre [data-faire=page]')
  await w.evaluate(() => { window.Bon = window.Worker; window.Worker = class { constructor() { throw new Error('pas de place') } } })
  await w.click('.nu-fenetre [data-faire=page]')
  await pageFaite(w, 1)
  await w.click('[data-faire=finir]')
  await w.waitForSelector('.et-question:has-text("n’a pas pu être ajouté")')
  await w.click('.et-question [type=submit]')
  assert.equal(await w.locator('.nu-mini').count(), 1)
  await w.evaluate(() => { window.Worker = window.Bon })
  await w.click('[data-faire=finir]')
  await w.waitForSelector('.pd-vignette', { timeout: 30000 })
  await w.waitForSelector('.nu-fenetre', { state: 'detached' })
  assert.equal(await w.locator('.pd-vignette').count(), 1)
  assert.deepEqual(e.erreurs.splice(0).filter((x) => !/pas de place|abîmé|pas pu entrer/.test(x)), [])
  await w.close()
})

test('un coffre qu’on ne reconnaît pas le dit avant de numériser, pas après', async () => {
  const c = await coffreDe(e), memoire = join(e.config, 'coffre.json')
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  writeFileSync(memoire, JSON.stringify({ ...JSON.parse(readFileSync(memoire, 'utf8')), cle: 'f'.repeat(32) }))
  await c.ouvrir(phrase)
  await c.quand('document.querySelector("[data-faire=admettre]")', 30000)
  await c.nouveau('numerisation')
  await c.dit('Dites d’abord, en haut de la liste, si c’est voulu')
  assert.equal(await c.dans('!!document.querySelector(".nu-fenetre")'), false)
  await c.cliquer('[data-faire=admettre]')
  await c.quand('!document.querySelector("[data-faire=admettre]")')
  await c.nouveau('numerisation')
  await c.quand('document.querySelector(".nu-fenetre [data-faire=page]")')
  await c.cliquer('.nu-fenetre [data-faire=fermer]')
  await c.quand('!document.querySelector(".nu-fenetre")')
  assert.deepEqual(e.erreurs.splice(0).filter((x) => !/Dites d’abord/.test(x)), [])
})
