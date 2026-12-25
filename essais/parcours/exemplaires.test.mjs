import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { after, before, test } from 'node:test'
import { PDFDocument, PDFName } from '../../interface/moteur-pdf/pdf-lib.min.mjs'
import { lireCaches } from '../../interface/outils/pdf/marquer.js'
import { contenuPage, ordres, ouvrirPdf } from '../../interface/outils/pdf/objets.js'
import { CALQUE_RESTREINT, FICHES, PDF_PROTEGE, PDF_RESTREINT, courrier, dossierJetable, formulaire, pages, reimprimer } from '../exemples.mjs'
import { coffreDe, creer } from './coffre.mjs'
import { lancer } from './lancer.mjs'

// Les exemplaires, dans la vraie application : en donner, puis dire à qui est celui qu'on retrouve.

let e, c, phrase, d
const sortie = (nom) => join(d, nom), ecran = (s) => c.dans(`document.querySelector(${JSON.stringify(s)})?.innerText ?? ''`)
/** Les calendriers et les explorateurs, joués ici : aucun essai ne sort sur Internet. */
const ALICE = 'https://alice.btc.calendar.opentimestamps.org'
const reseau = (panne = false) => e.app.evaluate(({ net }, [alice, panne]) => {
  globalThis.demandes = []
  net.fetch = async (u, o = {}) => {
    globalThis.demandes.push([o.method ?? 'GET', String(u), Buffer.from(o.body ?? '').toString('hex')])
    if (panne) throw new TypeError('réseau')
    const a = Buffer.from(alice), m = Buffer.concat([Buffer.from([a.length]), a])
    return /\/digest$/.test(u) ? new Response(Buffer.concat([Buffer.from('f0041234567808', 'hex'), Buffer.from([0]), Buffer.from('83dfe30d2ef90c8e', 'hex'), Buffer.from([m.length]), m])) : new Response('Pending', { status: 404 })
  }
}, [ALICE, panne])
const ouvrir = async (doc) => { await c.ligne(doc); await c.quand('document.querySelector(".co-document [data-faire=exemplaire]")') }
/** Remplit la fenêtre « Un exemplaire pour quelqu'un », et l'enregistre. */
async function donner(pour, nom, coches = {}, { attendre = true } = {}) {
  await c.quand('document.querySelector(".co-exemplaire[open]")', 20000)
  if (pour) await c.ecrire('.co-exemplaire [name=pour]', pour)
  for (const [k, v] of Object.entries(coches)) await c.dans(`(() => { const x = document.querySelector('.co-exemplaire [name=${k}]'); if (x.checked !== ${v}) x.click() })()`)
  await c.enregistrerSous(sortie(nom))
  await c.cliquer('.co-exemplaire button[type=submit]')
  if (attendre) { await e.quand(() => existsSync(sortie(nom)), nom, 30000); await c.quand('!document.querySelector(".co-exemplaire")') }
}
/** Dépose un fichier retrouvé, et rend ce que le coffre en dit. */
const lancerRecherche = async (chemin) => { await c.dans('document.querySelector("#co-trouves").innerHTML = ""'); await c.choisir([chemin]); await c.cliquer('[data-faire=retrouver]') }
async function retrouver(chemin) {
  await lancerRecherche(chemin)
  await c.quand('document.querySelector("#co-trouves h3") && !document.querySelector("#co-trouves .co-etat")', 60000)
  return ecran('#co-trouves')
}
/** Une page d'un PDF, telle qu'une messagerie la rendrait : petite, de travers, en JPEG médiocre. */
const photographier = async (de, vers, rang = 0) => writeFileSync(sortie(vers), Buffer.from(await e.accueil.evaluate(async ([b64, rang]) => {
  const m = await import('etabli://app/outils/pdf/moteur.js'), doc = await m.ouvrir(Uint8Array.from(atob(b64), (x) => x.charCodeAt(0))), { page } = await m.mesure(doc, rang), nette = new OffscreenCanvas(1, 1), t = new OffscreenCanvas(1180, 1640), x = t.getContext('2d')
  await m.dessiner(page, nette, 1700, { intent: 'print' }).promise
  x.fillStyle = '#d8d4c8'; x.fillRect(0, 0, 1180, 1640); x.translate(60, 20); x.rotate(0.03); x.imageSmoothingQuality = 'high'; x.drawImage(nette, 0, 0, 1080, 1080 * nette.height / nette.width)
  const o = new Uint8Array(await (await t.convertToBlob({ type: 'image/jpeg', quality: 0.55 })).arrayBuffer())
  let s = ''; for (const v of o) s += String.fromCharCode(v)
  return btoa(s)
}, [readFileSync(sortie(de)).toString('base64'), rang]), 'base64'))
/** Un PDF de quelques pages écrites, puis de photos prises d'un exemplaire. */
async function numeriser(nom, photos, devant) {
  const l = await PDFDocument.create()
  for (let i = 0; i < devant; i++) l.addPage([595, 842]).drawText(`Page ${i + 1}`, { x: 60, y: 700, size: 14 })
  const images = new Map()
  for (const photo of [photos].flat()) { if (!images.has(photo)) images.set(photo, await l.embedJpg(new Uint8Array(readFileSync(sortie(photo))))); l.addPage([595, 842]).drawImage(images.get(photo), { x: 0, y: 0, width: 595, height: 842 }) }
  writeFileSync(sortie(nom), await l.save())
}
/** Répond oui à la question du dessus. */
const oui = () => c.dans(`[...document.querySelectorAll('dialog[open]')].at(-1).querySelector('button[type=submit]').click()`)
/** Fait un exemplaire d'un fichier de l'ordinateur. */
const dehors = async (nom) => { await c.choisir([sortie(nom)]); await c.cliquer('[data-faire=exemplaire-dehors]') }

before(async () => {
  process.env.ETABLI_COFFRE_TRAVAIL = '12'
  e = await lancer()
  await reseau()
  c = await coffreDe(e);
  ({ phrase } = await creer(c))
  await c.cliquer('[data-faire=plus-tard]')
  await c.dit('La feuille de secours n’est pas faite')
  d = dossierJetable('exemplaires')
  writeFileSync(sortie('passeport.pdf'), await formulaire())
  writeFileSync(sortie('bail.pdf'), await pages(['Contrat de location meublée', 'Fait à Exempleville']))
  await c.choisir([sortie('passeport.pdf'), sortie('bail.pdf')])
  await c.cliquer('[data-faire=ajouter]')
  await c.dit('2 documents ajoutés')
  await c.quand('frames.length === 0', 20000) // les mots des deux PDF sont lus
})
after(async () => { await e?.fermer(); delete process.env.ETABLI_COFFRE_TRAVAIL })

test('une pièce d’identité : un filigrane fondu dans l’image, plus de texte à copier, et le nom de celui à qui on la donne', async () => {
  await ouvrir('passeport.pdf')
  await c.cliquer('.co-document [data-faire=exemplaire]')
  await c.quand('document.querySelector(".co-exemplaire[open]")')
  assert.deepEqual(await c.dans('["imprimee", "cachee", "filigrane", "signature", "date"].map((k) => document.querySelector(`.co-exemplaire [name=${k}]`).checked)'), [true, true, true, false, false], 'le filigrane est proposé pour un passeport ; la signature et la date, seulement si on les veut')
  await donner('Agence Exemple', 'passeport (Agence).pdf')
  await c.dit('L’exemplaire pour Agence Exemple est enregistré, en clair')
  await c.dit('Donné à Agence Exemple (aujourd’hui)')
  const o = readFileSync(sortie('passeport (Agence).pdf')), doc = await PDFDocument.load(o)
  assert.equal(doc.getPageCount(), 2)
  const polices = doc.context.enumerateIndirectObjects().filter(([, x]) => (x.dict ?? x).get?.(PDFName.of('Type')) === PDFName.of('Font'))
  assert.ok(!polices.length && !doc.catalog.get(PDFName.of('AcroForm')), 'ni texte ni formulaire : une image')
  assert.equal(statSync(sortie('passeport (Agence).pdf')).mode & 0o777, 0o600)
  assert.equal(doc.getTitle(), 'passeport (Agence)', 'le nom de l’exemplaire, pas celui du document dans le coffre')
  assert.equal(lireCaches(await ouvrirPdf(o)).refs.length, 1)

  // L'original, lui, sort identique.
  await c.enregistrerSous(sortie('original.pdf'))
  await c.cliquer('.co-document [data-faire=sortir]')
  await e.quand(() => existsSync(sortie('original.pdf')), 'l’original')
  assert.ok(readFileSync(sortie('original.pdf')).equals(readFileSync(sortie('passeport.pdf'))))
  await c.fermer()
  await c.cliquer('[data-faire=securite]')
  await c.dit('Exemplaire sorti pour Agence Exemple')
  await c.dit('Copie sortie')
  await c.fermer()
})

test('signé et daté : une seule empreinte par serveur sort de l’ordinateur, et le fichier porte la signature', async () => {
  await ouvrir('bail.pdf')
  await c.cliquer('.co-document [data-faire=exemplaire]')
  await donner('Monsieur Exemple', 'bail signé.pdf', { signature: true, date: true }, { attendre: false })
  // La première fois, la signature se crée.
  await c.quand('document.querySelectorAll("dialog[open]").length === 3')
  await c.dans(`(() => { const x = [...document.querySelectorAll('dialog[open]')].at(-1); x.querySelector('[name=valeur]').value = 'Camille MARTIN'; x.querySelector('button[type=submit]').click() })()`)
  await c.dit('La preuve de sa date se complète en quelques heures', 30000)
  const o = readFileSync(sortie('bail signé.pdf')).toString('latin1'), [, , , reste] = /\/ByteRange \[ 0 (\d+) (\d+) (\d+)/.exec(o), demandes = await e.app.evaluate(() => globalThis.demandes)
  assert.ok(/ETSI\.CAdES\.detached/.test(o) && +reste > 0 && o.includes('Contrat de location') === false)
  assert.equal(demandes.length, 4)
  for (const [m, u, corps] of demandes) { assert.equal(m, 'POST'); assert.match(u, /^https:\/\/[^/]+\/digest$/); assert.match(corps, /^[0-9a-f]{64}$/) }
  assert.equal(new Set(demandes.map(([, , x]) => x)).size, 1)
  // Le suivant ne reprend ni la signature, ni la date : elles tiennent au papier. Le réseau tombe, il est fait quand même.
  await reseau(true)
  await c.cliquer('.co-document [data-faire=exemplaire]')
  await c.quand('document.querySelector(".co-exemplaire[open]")')
  assert.deepEqual(await c.dans('["imprimee", "cachee", "filigrane", "signature", "date"].map((k) => document.querySelector(`.co-exemplaire [name=${k}]`).checked)'), [true, true, false, false, false])
  // Un endroit où rien ne s'écrit : cela se dit, et on recommence dans la même fenêtre. Rien n'est au registre pour autant.
  await c.ecrire('.co-exemplaire [name=pour]', 'Agence du Parc')
  await c.enregistrerSous('/proc/impossible.pdf')
  await c.cliquer('.co-exemplaire button[type=submit]')
  await c.quand('document.querySelector(".co-exemplaire .co-etat--faux")', 20000)
  assert.equal(await c.dans('document.querySelector(".co-exemplaire [role=status]").checkVisibility()'), true)
  assert.equal(await c.dans('(await window.coffre.gardien("exemplaires", [{}])).valeur.length'.replace(/^/, '(async () => ').concat(')()')), 2)
  await donner('Agence du Parc', 'bail parc.pdf', { cachee: false, date: true })
  await c.dit('mais sa date n’a pas pu être prouvée')
  await reseau()
  await c.fermer()
})

test('à qui est cet exemplaire ? le fichier, une page, une photo, ses chiffres', async () => {
  await c.cliquer('#choix [data-id=exemplaires]')
  await c.quand('document.querySelector("#co-tape")')
  assert.equal(await c.dans('document.querySelectorAll("#liste > .et-liste .et-ligne").length'), 3)
  assert.match(await retrouver(sortie('bail signé.pdf')), /Donné à Monsieur Exemple[^]*exactement celui/)
  // Une page, tirée de l'exemplaire et mise dans un autre PDF.
  const doc = await PDFDocument.create()
  doc.addPage((await doc.copyPages(await PDFDocument.load(readFileSync(sortie('bail signé.pdf'))), [1]))[0])
  writeFileSync(sortie('une page.pdf'), await doc.save())
  assert.match(await retrouver(sortie('une page.pdf')), /Donné à Monsieur Exemple[^]*référence cachée/)
  // Une photo : rien n'est caché dans celui-ci, il ne reste que la petite marque.
  await photographier('bail parc.pdf', 'photo.jpg')
  assert.match(await retrouver(sortie('photo.jpg')), /Donné à Agence du Parc[^]*marque imprimée/)
  assert.match(await retrouver(sortie('bail.pdf')), /l’original, et non un exemplaire/)
  writeFileSync(sortie('autre.pdf'), await pages(['Rien à voir']))
  assert.match(await retrouver(sortie('autre.pdf')), /Rien ici ne lui correspond/)
  writeFileSync(sortie('abîmé.pdf'), '%PDF-1.4 cassé')
  assert.match(await retrouver(sortie('abîmé.pdf')), /ne s’ouvre pas/)

  // Les chiffres, avec deux qui ne se lisent pas.
  const ref = await c.dans('[...document.querySelectorAll("#liste > .et-liste .et-ligne")].find((x) => x.innerText.includes("Agence Exemple")).querySelector(".co-reference").innerText')
  await c.ecrire('#co-tape', `${ref[0]}?${ref.slice(2, 8)}?${ref.slice(9)}`)
  await c.quand('/Donné à Agence Exemple/.test(document.querySelector("#co-trouves").innerText)')
  await c.ecrire('#co-tape', '')

  // Sa fiche : on corrige le nom, on le jette, on le retrouve quand même, on le remet.
  await c.dans('[...document.querySelectorAll("#liste > .et-liste .et-ligne__texte")].find((x) => x.innerText.includes("Agence du Parc")).click()')
  await c.quand('document.querySelector(".co-document[open] [name=pour]")')
  await c.quand('document.querySelectorAll("#pages canvas").length === 2', 15000, true)
  await c.dans('(() => { const x = document.querySelector("[name=pour]"); x.value = "Agence du Lac"; for (const y of ["input", "change"]) x.dispatchEvent(new Event(y, { bubbles: true })) })()')
  await c.quand('/Agence du Lac/.test(document.querySelector("#liste").innerText)')
  await c.cliquer('.co-document [data-faire=jeter]')
  await c.quand('document.querySelectorAll("dialog[open]").length === 2')
  await c.dans(`[...document.querySelectorAll('dialog[open]')].at(-1).querySelector('button[type=submit]').click()`)
  await c.quand('document.querySelectorAll("#liste > .et-liste .et-ligne").length === 2')
  assert.match(await retrouver(sortie('photo.jpg')), /Agence du Lac[^]*dans la corbeille/)
  await c.cliquer('#co-trouves [data-faire=ouvrir-exemplaire]')
  await c.quand('document.querySelector(".co-document[open] [data-faire=remettre]")')
  await c.cliquer('.co-document [data-faire=remettre]')
  await c.quand('document.querySelectorAll("#liste > .et-liste .et-ligne").length === 3')
  assert.deepEqual(e.erreurs, [])
})

test('un fichier de l’ordinateur, qui interdit d’être modifié : son exemplaire se fait quand même, et garde son texte', async () => {
  writeFileSync(sortie('relevé.pdf'), PDF_RESTREINT)
  await c.cliquer('#choix [data-id=exemplaires]')
  await c.quand('document.querySelector("[data-faire=exemplaire-dehors]")')
  await c.choisir([sortie('relevé.pdf')])
  await c.cliquer('[data-faire=exemplaire-dehors]')
  await donner('Banque Exemple', 'relevé banque.pdf', { cachee: true, signature: false, date: false })
  const doc = await ouvrirPdf(readFileSync(sortie('relevé banque.pdf')))
  assert.equal(doc.getPageCount(), 1)
  assert.equal(lireCaches(doc).refs.length, 1)
  assert.ok([...ordres(contenuPage(doc.getPage(0)))].some(([o]) => o === 'Tj'), 'il n’est pas devenu une image')
  await c.quand('document.querySelectorAll("#liste > .et-liste .et-ligne").length === 4')
  assert.equal((await c.dans('window.coffre.gardien("etat", [])')).valeur.documents, 2, 'l’original n’est pas entré au coffre')
})

test('une affiche de cinq mètres a sa marque ; une étiquette plus petite qu’elle le dit, et garde la référence cachée', async () => {
  const une = async (nom, l, h) => { const x = await PDFDocument.create(); x.addPage([l, h]); writeFileSync(sortie(nom), await x.save()); await c.choisir([sortie(nom)]); await c.cliquer('[data-faire=exemplaire-dehors]') }
  await une('affiche.pdf', 14400, 120)
  await donner('Imprimerie Exemple', 'affiche pour.pdf', { cachee: true })
  await une('étiquette.pdf', 30, 12)
  await donner('Imprimerie Exemple', 'étiquette pour.pdf', { imprimee: true }, { attendre: false })
  await c.quand('/La page 1 est trop petite pour porter la marque/.test(document.querySelector(".co-exemplaire [role=status]").innerText)')
  await donner(null, 'étiquette pour.pdf', { imprimee: false })
  assert.equal(lireCaches(await ouvrirPdf(readFileSync(sortie('étiquette pour.pdf')))).refs.length, 1)
})

test('le nom proposé dit à qui il est, et reste libre ; ni l’original, ni un autre fichier n’est remplacé sans qu’on l’ait dit', async () => {
  const original = await pages(['Convention'])
  writeFileSync(sortie('convention.pdf'), original)
  writeFileSync(sortie('occupé.pdf'), 'ne pas toucher')
  // La personne choisit d'abord le fichier d'origine, puis un autre qui existe, puis garde le nom proposé.
  await e.app.evaluate(({ app, dialog }, [d, choix]) => {
    app.setPath('downloads', d)
    globalThis.vus = []
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [choix[0]] })
    dialog.showSaveDialog = async (_f, o) => { globalThis.vus.push(o.defaultPath); return { canceled: false, filePath: choix.shift() ?? o.defaultPath } }
    dialog.showMessageBox = async (_f, o) => { globalThis.vus.push(o.message); return { response: 0 } }
  }, [d, [sortie('convention.pdf'), sortie('occupé.pdf')]])
  const donnerA = async (pour, coches) => {
    await c.cliquer('[data-faire=exemplaire-dehors]')
    await c.quand('document.querySelector(".co-exemplaire[open]")', 20000)
    await c.ecrire('.co-exemplaire [name=pour]', pour)
    for (const [k, v] of Object.entries(coches)) await c.dans(`(() => { const x = document.querySelector('.co-exemplaire [name=${k}]'); if (x.checked !== ${v}) x.click() })()`)
    await c.cliquer('.co-exemplaire button[type=submit]')
    await c.quand('!document.querySelector(".co-exemplaire")', 30000)
    return e.app.evaluate(() => globalThis.vus.splice(0))
  }
  const coches = { imprimee: true, cachee: true, filigrane: true, signature: false, date: false }
  assert.deepEqual((await donnerA('Alice', coches)).map((x) => (x.startsWith('/') ? basename(x) : x)), ['convention - Alice.pdf', 'C’est le fichier d’origine.', 'convention - Alice.pdf', '« occupé.pdf » existe déjà.', 'convention - Alice.pdf'])
  assert.ok(readFileSync(sortie('convention.pdf')).equals(original) && readFileSync(sortie('occupé.pdf'), 'utf8') === 'ne pas toucher')
  assert.equal((await PDFDocument.load(readFileSync(sortie('convention - Alice.pdf')))).getTitle(), 'convention', 'à qui il est ne s’écrit pas dedans')
  await e.app.evaluate(({ dialog }, x) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [x] }) }, sortie('convention.pdf'))
  assert.deepEqual((await donnerA('Alice', coches)).map((x) => basename(x)), ['convention - Alice (2).pdf'])
})

test('un exemplaire fait d’après celui d’un autre : on est prévenu, et c’est bien lui qu’on retrouve', async () => {
  await c.choisir([sortie('convention - Alice.pdf')])
  await c.cliquer('[data-faire=exemplaire-dehors]')
  await c.quand('document.querySelector("#co-deja:not([hidden])")', 30000)
  assert.match(await ecran('#co-deja'), /déjà l’exemplaire de quelqu’un : Alice/)
  await donner('Bob', 'bob.pdf', { imprimee: true, cachee: false }, { attendre: false })
  await c.quand('document.querySelectorAll("dialog[open]").length === 2')
  await c.dans(`[...document.querySelectorAll('dialog[open]')].at(-1).querySelector('button[type=submit]').click()`)
  await c.quand('!document.querySelector(".co-exemplaire")', 30000)
  await photographier('bob.pdf', 'bob.jpg')
  const dit = await retrouver(sortie('bob.jpg'))
  assert.ok(/Donné à Bob/.test(dit) && !/Donné à Alice/.test(dit), dit)
  assert.match(await retrouver(sortie('convention - Alice.pdf')), /Donné à Alice[^]*exactement celui/)
  // L'exemplaire d'Alice n'est qu'une photo, en deuxième page d'un dossier : toutes les pages comptent.
  await photographier('convention - Alice.pdf', 'alice.jpg')
  await numeriser('dossier.pdf', 'alice.jpg', 1)
  await c.choisir([sortie('dossier.pdf')])
  await c.cliquer('[data-faire=exemplaire-dehors]')
  await donner('Emma', 'emma.pdf', {}, { attendre: false }) // sans attendre l'avertissement : enregistrer attend la vérification
  await c.quand('document.querySelectorAll("dialog[open]").length === 2', 30000)
  assert.match(await c.dans(`[...document.querySelectorAll('dialog[open]')].at(-1).innerText`), /déjà la marque de celui donné à Alice/)
  await c.dans(`[...document.querySelectorAll('dialog[open]')].at(-1).querySelector('button[type=submit]').click()`)
  await c.quand('!document.querySelector(".co-exemplaire")', 30000)
  await photographier('emma.pdf', 'emma.jpg', 1)
  const elle = await retrouver(sortie('emma.jpg'))
  assert.ok(/Donné à Emma/.test(elle) && !/Donné à Alice/.test(elle), elle)
})

test('réimprimé par un autre programme, l’exemplaire de quelqu’un se reconnaît encore : le fichier, et ce qu’on en fait', async () => {
  writeFileSync(sortie('alice réimprimée.pdf'), await reimprimer(readFileSync(sortie('convention - Alice.pdf'))))
  assert.deepEqual(lireCaches(await ouvrirPdf(readFileSync(sortie('alice réimprimée.pdf')))), { numeros: [], refs: [] })
  assert.match(await retrouver(sortie('alice réimprimée.pdf')), /Donné à Alice[^]*marque imprimée/)
  // Fait en papier, elle porte un filigrane : c'est une image. Celle-ci est restée du texte, avec sa marque tracée.
  writeFileSync(sortie('mandat.pdf'), await pages(['Mandat de vente', 'Suite']))
  await dehors('mandat.pdf')
  await donner('Alice', 'mandat alice.pdf', { imprimee: true, cachee: true, filigrane: false })
  writeFileSync(sortie('mandat réimprimé.pdf'), await reimprimer(readFileSync(sortie('mandat alice.pdf'))))
  await dehors('mandat réimprimé.pdf')
  await c.quand('/déjà l’exemplaire de quelqu’un : Alice/.test(document.querySelector("#co-deja:not([hidden])")?.innerText)', 30000)
  await donner('Zoé', 'mandat zoé.pdf', { imprimee: true, cachee: false }, { attendre: false })
  await c.quand('document.querySelectorAll("dialog[open]").length === 2')
  await oui()
  await c.quand('!document.querySelector(".co-exemplaire")', 30000)
  await photographier('mandat zoé.pdf', 'zoé.jpg')
  const dit = await retrouver(sortie('zoé.jpg'))
  assert.ok(/Donné à Zoé/.test(dit) && !/Donné à Alice/.test(dit), dit)

  // Trois de suite : Alice, Zoé, puis Claire d'après celui de Zoé. Le scan n'a la marque de Zoé que sur une page.
  await dehors('mandat zoé.pdf')
  await donner('Claire', 'mandat claire.pdf', {}, { attendre: false })
  await c.quand('document.querySelectorAll("dialog[open]").length === 2', 30000)
  await oui()
  await c.quand('!document.querySelector(".co-exemplaire")', 30000)
  await photographier('mandat alice.pdf', 'mandat alice.jpg')
  await numeriser('chaîne.pdf', ['mandat alice.jpg', 'zoé.jpg'], 0)
  const chaine = await retrouver(sortie('chaîne.pdf'))
  assert.ok(/Donné à Zoé[^]*Ou l’un de ceux faits d’après lui : Claire/.test(chaine) && !/Donné à Alice/.test(chaine), chaine)
})

test('un long scan : la place se choisit pendant que ses pages se lisent, et l’on peut ne pas les attendre toutes', async () => {
  await numeriser('acte.pdf', Array(40).fill('mandat alice.jpg'), 0)
  await dehors('acte.pdf')
  await c.quand('document.querySelector(".co-exemplaire[open]")', 20000)
  await e.app.evaluate(({ dialog }, ou) => { globalThis.demandee = 0; dialog.showSaveDialog = async () => { globalThis.demandee++; return { canceled: false, filePath: ou } } }, sortie('acte notaire.pdf'))
  await c.ecrire('.co-exemplaire [name=pour]', 'Notaire')
  await c.cliquer('.co-exemplaire button[type=submit]')
  await c.quand('/[1-9]\\d? pages? vues? sur 40/.test(document.querySelector("#co-verif")?.innerText)', 30000)
  assert.equal(await e.app.evaluate(() => globalThis.demandee), 1, 'la place est déjà choisie')
  assert.deepEqual(await c.dans('[...document.querySelectorAll(".co-exemplaire form :is(input, button)")].filter((x) => !x.disabled).map((x) => x.innerText)'), ['Ne pas attendre'])
  await c.cliquer('.co-exemplaire [data-faire=passer]')
  // Ce qu'on savait déjà se dit quand même.
  await c.quand('document.querySelectorAll("dialog[open]").length === 2', 5000)
  assert.match(await c.dans(`[...document.querySelectorAll('dialog[open]')].at(-1).innerText`), /déjà la marque de celui donné à Alice/)
  await oui()
  await e.quand(() => existsSync(sortie('acte notaire.pdf')), 'l’exemplaire du notaire', 90000)
  await c.quand('!document.querySelector(".co-exemplaire")')
  await photographier('acte notaire.pdf', 'acte notaire.jpg', 20)
  const dit = await retrouver(sortie('acte notaire.jpg'))
  assert.ok(/Donné à Notaire/.test(dit) && !/Donné à Alice/.test(dit), dit)
})

test('donné tel quel, sans aucune marque : rien ne distingue deux personnes, et le document reste le même', async () => {
  writeFileSync(sortie('plaquette.pdf'), await pages(['Plaquette']))
  for (const pour of ['Hugo', 'Inès']) {
    await dehors('plaquette.pdf')
    await donner(pour, `plaquette ${pour}.pdf`, { imprimee: false, cachee: false, filigrane: false })
  }
  assert.ok(readFileSync(sortie('plaquette Hugo.pdf')).equals(readFileSync(sortie('plaquette Inès.pdf'))))
  const tel = /tel quel à plusieurs personnes : sans marque, rien ne les distingue[^]*Donné à (Hugo[^]*Donné à Inès|Inès[^]*Donné à Hugo)/
  assert.match(await retrouver(sortie('plaquette Hugo.pdf')), tel)
  writeFileSync(sortie('plaquette suite.pdf'), Buffer.concat([readFileSync(sortie('plaquette Inès.pdf')), Buffer.from('\n% et autre chose\n')]))
  assert.match(await retrouver(sortie('plaquette suite.pdf')), tel)
  // En refaire un, marqué cette fois : personne n'a encore sa marque dessus.
  await dehors('plaquette Hugo.pdf')
  await donner('Jeanne', 'plaquette Jeanne.pdf', { imprimee: true, cachee: true })
  await c.dit('L’exemplaire pour Jeanne est enregistré')
})

test('une fuite rangée au coffre comme preuve se reconnaît encore ; elle n’est pas « l’original »', async () => {
  const x = await PDFDocument.load(readFileSync(sortie('relevé banque.pdf')), { updateMetadata: false })
  writeFileSync(sortie('trouvé en ligne.pdf'), await x.save())
  await c.cliquer('#choix [data-id=tout]')
  await c.choisir([sortie('trouvé en ligne.pdf')])
  await c.cliquer('[data-faire=ajouter]')
  await c.dit('1 document ajouté')
  await c.cliquer('#choix [data-id=exemplaires]')
  await c.quand('document.querySelector("#co-trouves")')
  const dit = await retrouver(sortie('trouvé en ligne.pdf'))
  assert.ok(/aussi dans le coffre, sous le nom « trouvé en ligne\.pdf »/.test(dit) && /Donné à Banque Exemple/.test(dit) && !/l’original/.test(dit), dit)
  // La réponse reste là quand on va voir autre chose.
  await c.cliquer('#choix [data-id=tout]')
  await c.cliquer('#choix [data-id=exemplaires]')
  await c.quand('/Donné à Banque Exemple/.test(document.querySelector("#co-trouves")?.innerText)')
})

test('un calque masqué dans un PDF protégé le reste dans son exemplaire', async () => {
  writeFileSync(sortie('plan.pdf'), CALQUE_RESTREINT)
  await c.choisir([sortie('plan.pdf')])
  await c.cliquer('[data-faire=exemplaire-dehors]')
  await donner('Architecte', 'plan architecte.pdf', { imprimee: true, cachee: true })
  const points = await e.accueil.evaluate(async (b64) => {
    const m = await import('etabli://app/outils/pdf/moteur.js'), doc = await m.ouvrir(Uint8Array.fromBase64(b64)), t = new OffscreenCanvas(1, 1)
    await m.dessiner((await m.mesure(doc, 0)).page, t, 400).promise
    const p = t.getContext('2d').getImageData(0, 0, t.width, t.height).data, n = { rouge: 0, bleu: 0 }
    for (let i = 0; i < p.length; i += 4) { if (p[i] > 200 && p[i + 1] < 70 && p[i + 2] < 70) n.rouge++; if (p[i] < 70 && p[i + 1] < 70 && p[i + 2] > 200) n.bleu++ }
    return n
  }, readFileSync(sortie('plan architecte.pdf')).toString('base64'))
  assert.ok(points.rouge === 0 && points.bleu > 1000, JSON.stringify(points))
})

test('un long scan se lit jusqu’au bout, et s’arrête quand on le demande ; un fichier changé après coup n’est pas dit intact', async () => {
  // Tel quel dans un autre PDF, sa marque se lit d'un coup ; en photo, il faut regarder les pages.
  const autre = await PDFDocument.create()
  for (const n of [0, 1]) autre.addPage([595, 842]).drawText(`Page ${n}`, { x: 60, y: 700, size: 14 })
  autre.addPage((await autre.copyPages(await PDFDocument.load(readFileSync(sortie('bail parc.pdf'))), [0]))[0])
  writeFileSync(sortie('réuni.pdf'), await autre.save())
  assert.match(await retrouver(sortie('réuni.pdf')), /Donné à Agence du Lac[^]*marque imprimée le dit\./)
  await numeriser('douze.pdf', 'photo.jpg', 11)
  assert.match(await retrouver(sortie('douze.pdf')), /Donné à Agence du Lac[^]*marque imprimée le dit, page 12/)
  await numeriser('long.pdf', 'photo.jpg', 80)
  await lancerRecherche(sortie('long.pdf'))
  await c.quand('/page [2-9] sur 81/.test(document.querySelector("#co-trouves").innerText)', 60000)
  await c.cliquer('[data-faire=arreter-recherche]')
  await c.quand('/Arrêté\\. \\d+ pages? lues? sur 81\\. Rien ne lui correspond jusque-là/.test(document.querySelector("#co-trouves").innerText)', 20000)
  // Ce qu'on ajoute à la fin d'un PDF peut remplacer ce qui s'affiche.
  writeFileSync(sortie('suite.pdf'), Buffer.concat([readFileSync(sortie('bail signé.pdf')), Buffer.from('\n% et autre chose\n')]))
  const dit = await retrouver(sortie('suite.pdf'))
  assert.ok(/peut changer ce qui s’affiche/.test(dit) && !/intact/.test(dit), dit)
  // Protégé après coup, un exemplaire garde sa référence cachée.
  if (!spawnSync('qpdf', ['--version']).error) {
    spawnSync('qpdf', ['--encrypt', '', 'proprio', '256', '--', sortie('relevé banque.pdf'), sortie('protégé.pdf')])
    assert.match(await retrouver(sortie('protégé.pdf')), /Donné à Banque Exemple[^]*référence cachée/)
  }
})

test('la fiche d’un exemplaire : une seule à la fois, et ce qui vient d’être tapé survit au verrouillage', async () => {
  const ligne = (pour) => c.dans(`(() => { const b = [...document.querySelectorAll('#liste > .et-liste .et-ligne__texte')].find((x) => x.innerText.includes(${JSON.stringify(pour)})); b.click(); b.click() })()`)
  await ligne('Banque Exemple')
  await c.quand('document.querySelector(".co-document[open] [name=note]")')
  assert.equal(await c.dans('document.querySelectorAll(".co-document").length'), 1)
  await c.ecrire('.co-document [name=note]', 'Remis en main propre')
  await c.ecrire('.co-document [name=pour]', 'Banque du Rhône')
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  await c.ouvrir(phrase)
  await c.quand('document.querySelector("#choix [data-id=exemplaires]")', 60000)
  await c.cliquer('#choix [data-id=exemplaires]')
  await c.quand('/Banque du Rhône[^]*Remis en main propre/.test(document.querySelector("#liste").innerText)')
  assert.deepEqual(e.erreurs, [])

  // Le disque refuse, et deux Échap d'affilée, de vraies touches : la fiche reste, avec ce qu'on y a tapé.
  const echap = (n) => e.app.evaluate(async ({ BrowserWindow }, n) => { const f = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('etabli://coffre')); f.focus(); f.webContents.focus(); for (let i = 0; i < n; i++) { for (const type of ['keyDown', 'keyUp']) f.webContents.sendInputEvent({ type, keyCode: 'Escape' }); await new Promise((ok) => { setTimeout(ok, 60) }) } }, n)
  await ligne('Banque du Rhône')
  await c.quand('document.querySelector(".co-document[open] [name=note]")')
  await c.ecrire('.co-document [name=note]', 'Remis en main propre, contre signature')
  const liste = e.chemin('Coffre', 'index.age'), bonne = readFileSync(liste)
  writeFileSync(liste, Buffer.concat([bonne, Buffer.from('x')]))
  await echap(2)
  await new Promise((ok) => { setTimeout(ok, 800) })
  assert.equal(await c.dans('document.querySelector(".co-document[open] [name=note]")?.value'), 'Remis en main propre, contre signature')
  writeFileSync(liste, bonne)
  // Une fois pour la question du premier essai, si elle est encore là ; une fois pour la fiche.
  for (let i = 0; i < 3 && await c.dans('!!document.querySelector("dialog[open]")'); i++) { await echap(1); await new Promise((ok) => { setTimeout(ok, 600) }) }
  assert.equal(await c.dans('document.querySelectorAll("dialog[open]").length'), 0)
  await c.quand('/contre signature/.test(document.querySelector("#liste").innerText)')
  e.erreurs.length = 0 // le refus du disque
})

test('un courrier suivi : son PDF est rangé, puis le coffre, même verrouillé, en fait un pour son destinataire', async () => {
  await e.appeler('candidatures.ecrire', { candidatures: FICHES() })
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  const doc = await e.appeler('documents.creer', 'courriers', { titre: 'Fabrique', donnees: courrier({ dst_org: 'Fabrique du Rhône' }) })
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'courriers', { id: doc.id }))
  await w.waitForSelector('#sheet *')
  assert.equal(await w.isChecked('#suivi'), false)
  await w.check('#suivi')
  await w.click('[data-faire=pdf]')
  await w.waitForSelector('.et-message:has-text("est rangé")')
  assert.equal((await c.texte()).includes('Fabrique du Rhône'), false, 'fermé, le coffre ne dit rien')
  await c.ouvrir(phrase)
  await c.quand('document.querySelector(".co-exemplaire[open]")', 60000)
  assert.equal(await c.dans('document.querySelector(".co-exemplaire [name=pour]").value'), 'Fabrique du Rhône')
  await donner(null, 'lettre.pdf', { cachee: true, date: false })
  assert.equal(lireCaches(await ouvrirPdf(readFileSync(sortie('lettre.pdf')))).refs.length, 1)
  // Le choix reste, d'un document à l'autre ; sans lui, le coffre n'est pas dérangé.
  await w.reload()
  await w.waitForSelector('#suivi')
  assert.equal(await w.isChecked('#suivi'), true)
  await w.uncheck('#suivi')
  await w.click('[data-faire=pdf]')
  await w.waitForSelector('.et-message:has-text("est rangé")')
  await new Promise((ok) => { setTimeout(ok, 500) })
  assert.equal(await c.dans('!!document.querySelector(".co-exemplaire")'), false)
  await w.close()
  // De même depuis Documents ; et si quelque chose est déjà ouvert dans le coffre, cela attend.
  await c.cliquer('#choix [data-id=dossiers]')
  await c.ligne('bail.pdf')
  await e.aller('documents/tout')
  await e.accueil.click(`[data-doc="${doc.id}"] summary`)
  await e.accueil.click(`[data-doc="${doc.id}"] [data-faire=exemplaire]`)
  await new Promise((ok) => { setTimeout(ok, 500) })
  assert.equal(await c.dans('!!document.querySelector(".co-exemplaire")'), false)
  await c.fermer()
  await c.quand('document.querySelector(".co-exemplaire[open]")')
  await c.cliquer('.co-exemplaire [data-faire=fermer]')

  // Le courrier change après son PDF : l'un dirait un nom, l'autre un autre.
  await e.appeler('documents.ecrire', doc.id, { titre: 'Atelier', donnees: courrier({ dst_org: 'Atelier des Pentes' }) })
  await assert.rejects(e.appeler('coffre.exemplaire', doc.id), /a changé depuis son dernier PDF/)

  // Deux courriers suivis pendant que le coffre est fermé : les deux attendent leur tour, même si on le referme entre-temps.
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  for (const org of ['Première Maison', 'Seconde Maison']) {
    const x = await e.appeler('documents.creer', 'courriers', { titre: org, donnees: courrier({ dst_org: org }) }), f = await e.ouvrant(() => e.appeler('documents.ouvrir', 'courriers', { id: x.id }))
    await f.waitForSelector('#sheet *')
    await f.check('#suivi')
    await f.click('[data-faire=pdf]')
    await f.waitForSelector('.et-message:has-text("vous attend dans le coffre")')
    await f.uncheck('#suivi')
    await f.close()
  }
  const liste = await Promise.all((await e.appeler('documents.lister')).map((x) => e.appeler('documents.lire', x.id)))
  const propose = async (org) => { await c.quand('document.querySelector(".co-exemplaire[open]")', 60000); assert.equal(await c.dans('document.querySelector(".co-exemplaire [name=pour]").value'), org) }
  await c.ouvrir(phrase)
  await propose('Première Maison')
  assert.match(await ecran('.co-exemplaire'), /Encore 1 document ensuite/)
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  await c.ouvrir(phrase)
  await propose('Première Maison')
  await donner(null, 'première.pdf')
  await propose('Seconde Maison')
  await c.cliquer('.co-exemplaire [data-faire=fermer]')
  await new Promise((ok) => { setTimeout(ok, 400) })
  assert.equal(await c.dans('!!document.querySelector(".co-exemplaire")'), false)
  assert.deepEqual(e.erreurs, [])

  // Le PDF du premier ne s'ouvre plus : cela se dit, et le second est proposé quand même.
  const [un, deux] = ['Première Maison', 'Seconde Maison'].map((t) => liste.find((x) => x.titre === t)), pdf = e.chemin(un.exports.at(-1).fichier)
  writeFileSync(pdf, PDF_PROTEGE)
  await e.appeler('coffre.exemplaire', un.id)
  await e.appeler('coffre.exemplaire', deux.id)
  await propose('Seconde Maison')
  await c.quand('/son propre mot de passe/.test(document.querySelector(".co-exemplaire .et-message--ouvert")?.innerText)')
  await c.cliquer('.co-exemplaire [data-faire=fermer]')
})
