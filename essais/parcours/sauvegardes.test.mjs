import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { dessiner } from '../../interface/outils/cv/qr.js'
import { enMots, nouvelleCle } from '../../principal/coffre/mots.js'
import { FICHES, courrier, dossierJetable } from '../exemples.mjs'
import { coffreDe, creer } from './coffre.mjs'
import { lancer, lirePdf } from './lancer.mjs'

// Les sauvegardes, dans la vraie application, avec le vrai restic et un faux Proton Drive (essais/faux-proton-drive.mjs).
// Le serveur, lui, est essayé avec un vrai SSH dans essais/sauvegardes.test.mjs.
const skip = spawnSync('restic', ['version']).status !== 0 && 'restic n’est pas installé'
let e, disque, telechargements, mots
const choisir = (c) => e.app.evaluate(({ dialog }, x) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [x] }) }, c)
const dit = (t, delai = 90000) => e.accueil.waitForSelector(`.et-message--ouvert:has-text("${t}")`, { timeout: delai })

before(async () => {
  if (skip) return
  const compte = dossierJetable('proton')
  mkdirSync(join(compte, 'my-files'))
  Object.assign(process.env, { ETABLI_COFFRE_TRAVAIL: '12', FAUX_PROTON: compte, ETABLI_PROTON_DRIVE: resolve(import.meta.dirname, '..', 'faux-proton-drive.mjs') })
  e = await lancer()
  disque = dossierJetable('disque')
  telechargements = dossierJetable('telechargements')
  await e.app.evaluate(({ app }, d) => app.setPath('downloads', d), telechargements)
  await e.appeler('candidatures.ecrire', { candidatures: FICHES() })
  await e.appeler('documents.creer', 'courriers', { titre: 'Fabrique', donnees: courrier(), candidature: 'a' })
})
after(async () => { await e?.fermer(); delete process.env.FAUX_PROTON; delete process.env.ETABLI_PROTON_DRIVE })

test('commencer : une première sauvegarde, puis la feuille de secours', { skip, timeout: 120000 }, async () => {
  await e.aller('accueil')
  assert.match(await e.accueil.innerText('[data-element=sauvegardes]'), /Rien n’est sauvegardé/)
  await e.accueil.click('[data-element=sauvegardes] a:has-text("Commencer")')
  await e.accueil.click('[data-faire=commencer]')
  await e.accueil.waitForSelector('dialog .co-mots li:nth-child(24)', { timeout: 90000 })
  mots = (await e.accueil.$$eval('dialog .co-mots li', (l) => l.map((x) => x.textContent))).join('-')
  await e.app.evaluate(({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows()[0].webContents
    wc.print = async (_o, fini) => { globalThis.qr = await wc.executeJavaScript('document.querySelector("#feuille svg").outerHTML'); globalThis.feuille = (await wc.printToPDF({ preferCSSPageSize: true, printBackground: true })).toString('base64'); fini(true, '') }
  })
  await e.accueil.click('dialog [data-faire=imprimer]')
  await e.accueil.click('.et-question button:has-text("je la range")')
  await dit('Notée')
  assert.deepEqual([lirePdf(Buffer.from(await e.app.evaluate(() => globalThis.feuille), 'base64')).pages, (await e.app.evaluate(() => globalThis.qr)).match(/ d="([^"]+)"/)[1]], [1, dessiner(mots).match(/ d="([^"]+)"/)[1]])
  assert.equal(await e.accueil.$('#feuille, link[href*="feuille-secours"]'), null, 'rien n’en reste')
  assert.match(await e.accueil.innerText('[data-id=ici]'), /À jour[\s\S]*Restauration d’essai réussie/)
  assert.ok(!(await e.accueil.content()).includes(mots.split('-').slice(0, 3).join('-')))
})

test('un disque, puis Proton Drive : chacun reçoit la sauvegarde', { skip, timeout: 240000 }, async () => {
  await choisir(disque)
  await e.accueil.click('[data-faire=disque]')
  await dit('C’est sauvegardé')
  assert.deepEqual(readdirSync(join(disque, 'Sauvegardes Etabli')).length, 2, 'le dépôt, et comment s’en servir')
  await e.accueil.click('[data-faire=proton]')
  await e.accueil.click('dialog [data-faire=connecter]')
  await e.accueil.waitForSelector('dialog b:has-text("dans votre navigateur")')
  await e.accueil.waitForSelector('dialog', { state: 'detached', timeout: 20000 })
  await e.accueil.waitForFunction(() => /À jour[\s\S]*Restauration d’essai réussie/.test(document.querySelector('[data-id=proton]')?.innerText), null, { timeout: 90000 })
  // Le serveur : la commande a la clé publique, et la ligne collée remplit l'adresse.
  await e.accueil.click('[data-faire=serveur]')
  assert.match(await e.accueil.innerText('dialog .sa-commande'), /^wget -qO- \S+\/serveur \| sudo bash -s -- [0-9a-f]{12} 'ssh-ed25519 [A-Za-z0-9+/=]+ etabli@\S+'$/)
  await e.accueil.fill('dialog [name=ligne]', `etabli-serveur:22:ssh-ed25519:${'A'.repeat(68)}@127.0.0.1`)
  await e.accueil.waitForFunction(() => document.querySelector('dialog [name=adresse]').value === '127.0.0.1')
  await e.accueil.keyboard.press('Escape')
})

test('retrouver un fichier effacé, dans un dossier à part', { skip, timeout: 120000 }, async () => {
  const [doc] = await e.appeler('documents.lister')
  await e.app.evaluate(({ shell }) => { shell.trashItem = async () => {} })
  await e.accueil.evaluate(() => { location.hash = 'sauvegardes/retrouver/ici' })
  await e.accueil.waitForSelector('.sa-fichiers label', { timeout: 60000 })
  await e.accueil.fill('#sa-q', 'fabrique json')
  await e.accueil.waitForFunction(() => document.querySelectorAll('.sa-fichiers label').length === 1)
  await e.accueil.click('.sa-fichiers label')
  await e.accueil.click('[data-faire=ressortir]')
  await dit('C’est dans')
  const [d] = readdirSync(telechargements)
  assert.match(d, /^Établi du \d+ \S+ \d{4} à \d\dh\d\d$/)
  assert.equal(JSON.parse(readFileSync(join(telechargements, d, 'Courriers', 'Fabrique.json'))).id, doc.id)
})

test('la clé des sauvegardes ne sort que sur l’accueil', { skip }, async () => {
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'pdf', { nouveau: 1 }))
  await w.waitForSelector('body[data-pret]')
  assert.deepEqual(await w.evaluate(async () => Promise.all(['sauvegardes.mots', 'sauvegardes.etat', 'coffre.etat'].map(async (a) => (await window.etabli.appeler(a)).erreur))), Array(3).fill('Demande refusée.'))
  await w.close()
})

test('un document effacé du coffre revient d’une sauvegarde', { skip, timeout: 180000 }, async () => {
  const c = await coffreDe(e)
  await creer(c)
  await c.cliquer('[data-faire=plus-tard]')
  await c.dit('Déposez ici vos papiers')
  const d = join(dossierJetable('originaux'), 'Diplôme.txt')
  writeFileSync(d, 'Licence')
  await choisir(d)
  await c.cliquer('[data-faire=ajouter]')
  await c.dit('1 document ajouté')
  await e.appeler('sauvegardes.maintenant')
  // Effacé pour de bon, corbeille comprise.
  await c.dans('window.coffre.gardien("lister", [{}]).then(async (r) => { await window.coffre.gardien("jeter", [r.valeur[0].id]); await window.coffre.gardien("effacer", [null]) })')
  assert.equal(await c.dans('window.coffre.gardien("etat").then((r) => r.valeur.documents + r.valeur.corbeille)'), 0)
  await e.aller('accueil')
  await e.accueil.evaluate(() => { location.hash = 'sauvegardes/retrouver/ici' })
  await e.accueil.click('.sa-fichiers label:has-text("Le coffre, en entier")', { timeout: 60000 })
  await e.accueil.click('[data-faire=ressortir]')
  const revenu = await e.quand(() => readdirSync(telechargements).filter((n) => !n.startsWith('.')).map((n) => join(telechargements, n)).find((x) => existsSync(join(x, 'Coffre'))), 'le coffre ressorti', 60000)
  await choisir(revenu)
  await c.cliquer('[data-faire=securite]')
  await c.quand('document.querySelector(".co-securite[open]")')
  await c.cliquer('[data-faire=ancien]')
  await c.dit('1 document qui n’est plus ici')
  await c.dans('[...document.querySelectorAll("dialog[open] button[type=submit]")].at(-1).click()')
  await c.dit('1 document remis dans le coffre')
  assert.match(await c.dans('document.querySelector("#liste").innerText'), /Diplôme\.txt/)
  await e.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('etabli://coffre')).close() })
})

test('une sauvegarde qui échoue se voit dès l’accueil', { skip, timeout: 120000 }, async () => {
  const depot = join(disque, 'Sauvegardes Etabli', readdirSync(join(disque, 'Sauvegardes Etabli')).find((n) => /^[0-9a-f]{12}$/.test(n)))
  renameSync(join(depot, 'keys'), join(depot, 'perdues'))
  await e.appeler('documents.creer', 'courriers', { titre: 'Neuf', donnees: courrier() })
  await e.aller('accueil')
  await e.accueil.click('[data-element=sauvegardes] [data-faire=sauvegarder]')
  await e.accueil.waitForSelector('.et-note:has-text("Une sauvegarde à regarder")', { timeout: 90000 })
  await e.quand(async () => !(await e.appeler('sauvegardes.bref')).enCours, 'la fin du passage', 60000)
  renameSync(join(depot, 'perdues'), join(depot, 'keys'))
  await e.accueil.click('[data-element=sauvegardes] [data-faire=sauvegarder]')
  await e.accueil.waitForFunction(() => !document.body.innerText.includes('sauvegarde à regarder') && /endroits/.test(document.querySelector('[data-element=sauvegardes]').innerText), null, { timeout: 90000 })

  // Le disque a été effacé : dit tout de suite, et « Recommencer ici » y refait une sauvegarde.
  rmSync(join(disque, 'Sauvegardes Etabli'), { recursive: true })
  await e.accueil.click('[data-element=sauvegardes] [data-faire=sauvegarder]')
  await e.accueil.click('.et-note:has-text("n’y sont plus") a:has-text("Voir")', { timeout: 90000 })
  await e.accueil.click('[data-id^=disque] [data-faire=recommencer]')
  await e.accueil.click('.et-question button:has-text("Recommencer")')
  await dit('C’est sauvegardé')
  assert.equal(readdirSync(join(disque, 'Sauvegardes Etabli')).filter((n) => /^[0-9a-f]{12}$/.test(n)).length, 1)

  // Le dossier d'Établi se vide d'un coup : rien ne remplace la bonne version, et l'accueil le dit.
  const ailleurs = dossierJetable('ailleurs'), partis = ['Courriers', 'Candidatures', 'CV', 'PDF', 'Pages', 'Fichiers', 'Coffre'].filter((n) => existsSync(e.chemin(n)))
  for (const n of partis) renameSync(e.chemin(n), join(ailleurs, n))
  await e.appeler('sauvegardes.maintenant').catch(() => {})
  await e.aller('accueil')
  await e.accueil.click('.et-note:has-text("Les sauvegardes ne se font plus") a:has-text("Voir")')
  await e.accueil.waitForSelector('.et-note:has-text("Les versions d’avant sont toujours là") a:has-text("Retrouver")')
  for (const n of partis) { rmSync(e.chemin(n), { recursive: true, force: true }); renameSync(join(ailleurs, n), e.chemin(n)) }
  await e.appeler('sauvegardes.maintenant')
  assert.equal((await e.appeler('sauvegardes.bref')).souci, null)
  assert.deepEqual(e.erreurs, [])
})

test('sur un ordinateur neuf : les 24 mots, le disque, et tout reprend sa place', { skip, timeout: 180000 }, async () => {
  const n = await lancer(), p = n.accueil
  try {
    await n.aller('sauvegardes')
    await p.click('[data-faire=reprendre]')
    // La feuille du coffre à la place de celle des sauvegardes : dit, et rien n'en est gardé.
    await p.fill('dialog [name=mots]', enMots(nouvelleCle()).replaceAll('-', ' '))
    await p.click('dialog [type=submit]')
    await p.waitForSelector('.et-message--ouvert:has-text("feuille du coffre")')
    await p.fill('dialog [name=mots]', mots.replaceAll('-', ' '))
    await p.click('dialog [type=submit]')
    await p.waitForSelector('.et-note:has-text("Établi est vide")')
    assert.equal(existsSync(join(n.config, 'sauvegardes.json')), false, 'tapés, mais pas encore vérifiés')
    await n.app.evaluate(({ dialog }, x) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [x] }) }, disque)
    const avant = (await e.appeler('sauvegardes.versions', (await e.appeler('sauvegardes.bref')).endroits.find((x) => x.genre === 'disque').id)).versions.length
    await p.click('[data-faire=disque]')
    await p.waitForSelector('.et-message--ouvert:has-text("Ajouté")')
    await n.appeler('sauvegardes.maintenant')
    await p.click(`[data-id^=disque] a:has-text("Retrouver")`)
    await p.waitForSelector('#sa-version')
    assert.equal(await p.locator('#sa-version option').count(), avant, 'un Établi vide ne devient pas la dernière version')
    await p.click('[data-faire=remettre]', { timeout: 60000 })
    await p.waitForSelector('#vue[data-rubrique=accueil] .et-ligne:has-text("Fabrique")', { timeout: 90000 })
    assert.ok(existsSync(n.chemin('Courriers', 'Fabrique.json')) && existsSync(n.chemin('Candidatures', 'candidatures.json')))
    assert.equal((await n.appeler('sauvegardes.bref')).suspendues, false)
    assert.deepEqual(n.erreurs.filter((x) => !/feuille du coffre/.test(x)), [])
  } finally { await n.fermer() }
})

test('sur un ordinateur neuf, par Proton Drive : l’envoi jamais fini ne barre pas la route', { skip, timeout: 240000 }, async () => {
  // L'ancien ordinateur est mort en commençant une seconde copie.
  const la = join(process.env.FAUX_PROTON, 'my-files', 'Etabli'), [nom] = readdirSync(la)
  mkdirSync(join(la, `${nom}-2`))
  writeFileSync(join(la, `${nom}-2`, 'config'), readFileSync(join(la, nom, 'config')))
  const n = await lancer(), p = n.accueil, copies = () => p.$$eval('#sa-copie option', (l) => l.map((o) => [o.value, o.selected, /envoi jamais fini/.test(o.textContent)]))
  try {
    await n.aller('sauvegardes')
    await p.click('[data-faire=reprendre]')
    await p.fill('dialog [name=mots]', mots.replaceAll('-', ' '))
    await p.click('dialog [type=submit]')
    await p.waitForSelector('.et-note:has-text("Établi est vide")')
    await p.click('[data-faire=proton]')
    await p.click('dialog [data-faire=ajouter]')
    await p.click('[data-id=proton] a:has-text("Retrouver")')
    await p.waitForSelector('#sa-version', { timeout: 60000 })
    assert.deepEqual(await copies(), [[nom, true, false], [`${nom}-2`, false, true]])
    // L'autre ne s'ouvre pas : c'est dit, et on revient à la bonne.
    await p.selectOption('#sa-copie', `${nom}-2`)
    await p.waitForSelector('#sa-zone .et-note--appui, #sa-zone .et-vide', { timeout: 60000 })
    assert.equal((await copies()).length, 2)
    await p.selectOption('#sa-copie', nom)
    await p.click('[data-faire=remettre]', { timeout: 60000 })
    await p.waitForSelector('#vue[data-rubrique=accueil] .et-ligne:has-text("Fabrique")', { timeout: 90000 })
    assert.equal((await n.appeler('sauvegardes.bref')).suspendues, false)
    // Suspendues et oubliées, plus rien ne serait sauvegardé : l'accueil le dit.
    await n.appeler('sauvegardes.suspendre', true)
    await p.waitForSelector('.et-note:has-text("Les sauvegardes sont suspendues")')
    assert.deepEqual(n.erreurs, [])
  } finally { await n.fermer() }
})
