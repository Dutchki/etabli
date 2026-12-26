import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { PDFDocument } from '../../interface/moteur-pdf/pdf-lib.min.mjs'
import { FICHE, courrier, dossierJetable, fausseImprimante, formulaire, pages } from '../exemples.mjs'
import { coffreDe, creer } from './coffre.mjs'
import { lancer } from './lancer.mjs'

// L'atelier PDF du coffre : un papier du coffre se remplit, se signe et s'imprime sans en sortir ; et le cadre où il s'ouvre ne peut
// demander que ce que la fenêtre du coffre veut bien lui donner.

const SIGNATURE = { trait: 'M5 30Q20 5 40 30Q60 55 80 20L120 25', l: 125, h: 50, e: 2.4 }
const imprimante = fausseImprimante(), d = dossierJetable('papiers')
let e, c, phrase
const a = (code) => c.dans(code, 'atelier'), quandA = (x, delai) => c.quand(x, delai, 'atelier')
const gardien = (action, ...donnees) => c.dans(`window.coffre.gardien(${JSON.stringify(action)}, ${JSON.stringify(donnees)}).then((r) => { if (r.erreur) throw new Error(r.erreur); return r.valeur })`)
const octetsDe = async (nom) => Buffer.from(await c.dans(`(async () => { const l = (await window.coffre.gardien('lister', [{}])).valeur, x = l.find((y) => y.nom === ${JSON.stringify(nom)}); return btoa(Array.from((await window.coffre.gardien('lire', [x.id])).valeur.octets, (o) => String.fromCharCode(o)).join('')) })()`), 'base64')
const texteDe = (octets) => { const f = join(dossierJetable('lu'), 'x.pdf'); writeFileSync(f, octets); return execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }) }
const combien = async (octets) => (await PDFDocument.load(octets)).getPageCount()
/** L'action d'une ligne de la liste, dans son menu « Plus ». */
const surLigne = (nom, action) => c.dans(`[...document.querySelectorAll('#liste .et-ligne')].find((x) => x.querySelector('b').textContent === ${JSON.stringify(nom)}).querySelector('[data-faire=${action}]').click()`)
const pret = async (n) => { await quandA('document.body?.dataset.pret === "oui"', 30000); if (n) await quandA(`document.querySelectorAll('.pd-vignette').length === ${n}`) }
const ecrire = async (texte, x, y) => {
  await a(`document.querySelector('.pd-outils [data-outil=texte]').click()`)
  await a(`(() => { const f = document.querySelector('.pd-page .pd-feuille'), r = f.getBoundingClientRect(); f.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + ${x}, clientY: r.top + ${y}, button: 0, isPrimary: true })); f.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + ${x}, clientY: r.top + ${y} })) })()`)
  await quandA('document.activeElement?.isContentEditable')
  await a(`document.execCommand('insertText', false, ${JSON.stringify(texte)})`)
  await a('document.activeElement.blur()')
}
/** Le bouton de la fenêtre « Enregistrer le PDF », une fois ses choix faits. */
const enregistrer = async ({ ou, nom, dossier }) => {
  await a(`document.querySelector('#b-pdf').click()`)
  await c.quand('document.querySelector(".en-fenetre[open]")', 30000)
  const propose = await c.dans('document.querySelector(".en-fenetre [name=nom]").value')
  if (ou) await c.cliquer(`.en-fenetre [value=${ou}]`)
  if (nom) await c.ecrire('.en-fenetre [name=nom]', nom)
  if (dossier !== undefined) await c.ecrire('.en-fenetre [name=dossier]', dossier)
  await c.cliquer('.en-fenetre [type=submit]')
  return propose
}
/** La liste se refait un instant après l'atelier refermé : son bouton n'y est pas encore. */
const cliquerQuand = async (s) => { await c.quand(`document.querySelector(${JSON.stringify(s)})`); await c.cliquer(s) }
const revenir = async () => { await c.cliquer('[data-faire=fermer-atelier]'); await c.quand('!document.querySelector(".co-atelier") && !document.querySelector("#vue").hidden') }

before(async () => {
  Object.assign(process.env, { ETABLI_COFFRE_TRAVAIL: '12', PATH: `${imprimante.dossier}:${process.env.PATH}` })
  e = await lancer()
  await e.appeler('fiche.ecrire', { ...FICHE, signature: SIGNATURE })
  c = await coffreDe(e);
  ({ phrase } = await creer(c))
  await c.cliquer('[data-faire=plus-tard]')
  writeFileSync(join(d, 'bail.pdf'), await pages(['Contrat de location meublée', 'Fait à Exempleville']))
  writeFileSync(join(d, 'convention.pdf'), await formulaire())
  writeFileSync(join(d, 'photo.png'), readFileSync(join(import.meta.dirname, '..', '..', 'interface', 'icone', '256.png')))
  await c.dit('Déposez ici vos papiers')
  await c.choisir(['bail.pdf', 'convention.pdf', 'photo.png'].map((n) => join(d, n)))
  await c.nouveau('fichiers')
  await c.dit('3 documents ajoutés')
})
after(async () => { await e?.fermer(); delete process.env.ETABLI_COFFRE_TRAVAIL; process.env.PATH = process.env.PATH.slice(imprimante.dossier.length + 1) })

test('un papier du coffre se signe et se range dans le coffre, sans jamais en sortir', { timeout: 120000 }, async () => {
  const avant = readdirSync(e.dossier, { recursive: true }).filter((x) => !x.startsWith('Coffre')).sort()
  await surLigne('bail.pdf', 'atelier')
  await pret(2)
  assert.equal(await c.dans('document.querySelector("#vue").hidden'), true, 'derrière, rien ne se voit')
  assert.equal((await gardien('travaux')).enCours.length, 0, 'regarder ne laisse rien')
  await ecrire('Lu et approuvé', 120, 200)
  // La signature de la fiche vient sans qu'on la redessine.
  await a(`document.querySelector('.pd-outils [data-outil=signature]').click()`)
  await quandA('document.querySelector("#scene.pd-scene--pose")')
  await a(`(() => { const f = document.querySelector('.pd-page .pd-feuille'), r = f.getBoundingClientRect(), o = { bubbles: true, clientX: r.left + 250, clientY: r.top + 330, button: 0, isPrimary: true }; f.dispatchEvent(new PointerEvent('pointerdown', o)); f.dispatchEvent(new MouseEvent('click', o)) })()`)
  await quandA('document.querySelector(".pd-page .pd-pose--signature svg")')
  await e.quand(async () => (await gardien('travaux')).enCours.length === 1, 'le travail gardé')
  // Le nom proposé ne se confond pas avec l'original.
  assert.equal(await enregistrer({ dossier: 'Logement / Signés' }), 'bail (complété)')
  await c.dit('est rangé dans le coffre, dans « Logement / Signés »', 30000)
  await revenir()
  const l = await gardien('lister', {}), fait = l.find((x) => x.nom === 'bail (complété).pdf')
  assert.deepEqual([l.length, fait.dossier, fait.type], [4, 'Logement/Signés', 'application/pdf'])
  const octets = await octetsDe('bail (complété).pdf')
  assert.equal(await combien(octets), 2)
  assert.match(texteDe(octets), /Contrat de location meublée[\s\S]*Lu et approuvé/)
  assert.ok((await octetsDe('bail.pdf')).equals(readFileSync(join(d, 'bail.pdf'))), 'l’original n’a pas bougé')
  assert.equal((await gardien('travaux')).enCours.length, 0, 'il n’est plus « commencé »')
  // Ni Documents, ni les sources de l'atelier d'Établi, ni un brouillon : rien n'a été écrit ailleurs.
  assert.deepEqual(readdirSync(e.dossier, { recursive: true }).filter((x) => !x.startsWith('Coffre')).sort(), avant)
  for (const f of readdirSync(e.config, { recursive: true, withFileTypes: true }).filter((x) => x.isFile())) { const o = readFileSync(join(f.parentPath, f.name)); for (const x of ['approuvé', 'bail']) for (const k of ['utf8', 'utf16le']) assert.ok(/Dictionaries|GPUCache|DawnCache/.test(f.parentPath) || !o.includes(Buffer.from(x, k)), `${f.name} contient « ${x} »`) }
})

test('le reprendre : ce qui y est posé se modifie encore, et prend la place de celui d’avant', { timeout: 120000 }, async () => {
  await surLigne('bail (complété).pdf', 'atelier')
  await pret(2)
  await quandA('document.querySelector(".pd-page .pd-pose--texte")?.textContent.includes("Lu et approuvé")')
  await a(`document.querySelector('#nom-pdf').value = 'bail signé'; document.querySelector('#nom-pdf').dispatchEvent(new Event('input', { bubbles: true }))`)
  await a(`document.querySelector('.pd-vignette:nth-child(2)').dispatchEvent(new MouseEvent('click', { bubbles: true }))`)
  assert.equal(await enregistrer({}), 'bail signé')
  await c.dit('Celui d’avant est à la corbeille', 30000)
  await revenir()
  const noms = async (o) => (await gardien('lister', o)).map((x) => x.nom).sort()
  assert.deepEqual([await noms({}), await noms({ corbeille: true })], [['bail signé.pdf', 'bail.pdf', 'convention.pdf', 'photo.png'], ['bail (complété) (avant).pdf']])
  // Fermé sans rien changer, il ne laisse rien de plus.
  await surLigne('convention.pdf', 'atelier')
  await pret(2)
  await revenir()
  assert.equal((await gardien('travaux')).enCours.length, 0)
})

test('un formulaire du coffre se remplit avec la fiche, prend une autre page du coffre, et s’imprime', { timeout: 120000 }, async () => {
  await surLigne('convention.pdf', 'atelier')
  await pret(2)
  await quandA('document.querySelector(".annotationLayer input[name=nom]")')
  await a(`document.querySelector('.annotationLayer input[name=nom]').focus()`)
  await a(`document.querySelector('#remplir').open = true; [...document.querySelectorAll('#valeurs [data-faire=valeur]')].find((x) => x.textContent.includes('Prénom et nom')).click()`)
  await quandA(`document.querySelector('.annotationLayer input[name=nom]').value === 'Camille MARTIN'`)
  // La liste des papiers est celle de la fenêtre du coffre : le cadre ne reçoit que ce qu'on coche.
  await a(`document.querySelector('[data-faire=coffre]').click()`)
  await c.quand('document.querySelector(".et-prendre[open] [data-cle]")')
  assert.ok(!/photo\.png/.test(await a('document.body.innerText')))
  await c.ecrire('#co-q', 'photo')
  await c.quand('document.querySelectorAll(".et-prendre [data-cle]").length === 1')
  await c.cliquer('.et-prendre [data-cle]')
  await c.cliquer('.et-prendre [data-faire=prendre]')
  await pret(3)
  await a(`[...document.querySelectorAll('[data-sortie=imprimer]')][0].click()`)
  await c.quand('document.querySelector("#imp-corps [name=imprimante]")', 30000)
  await c.dit('garde sa copie du document un moment')
  await c.dans('new Promise((ok) => setTimeout(ok, 200))')
  await c.cliquer('dialog[open] [type=submit]')
  await e.quand(() => imprimante.travaux().length === 1, 'l’impression')
  const [t] = imprimante.travaux()
  assert.equal(await combien(t.octets), 3)
  assert.match(texteDe(t.octets), /Camille MARTIN/)
  assert.ok(!/convention/i.test(t.arguments.join(' ')), `son nom n’est pas dans la file : ${t.arguments}`)
  await revenir()
  await c.dit('PDF commencés')
  assert.deepEqual((await gardien('travaux')).enCours.map((x) => x.nom), ['convention'])
})

test('le verrouillage garde ce qui vient d’être posé ; et le PDF commencé se reprend, ou se jette', { timeout: 120000 }, async () => {
  await cliquerQuand('[data-faire=continuer]')
  await pret(3)
  await quandA(`document.querySelector('.annotationLayer input[name=nom]')?.value === 'Camille MARTIN'`)
  await ecrire('Écrit au dernier moment', 100, 420)
  const avant = await c.programmes()
  await e.app.evaluate(({ powerMonitor }) => { powerMonitor.emit('lock-screen') })
  await c.verrouille()
  assert.ok(!/pas enregistré/.test(await c.texte()))
  for (const p of avant.fenetre) assert.ok(!existsSync(`/proc/${p}`) || /State:\s+Z/.test(readFileSync(`/proc/${p}/status`, 'utf8')), 'le cadre s’est arrêté avec la fenêtre')
  await c.ouvrir(phrase)
  await c.dit('PDF commencés')
  await cliquerQuand('[data-faire=continuer]')
  await pret(3)
  await quandA('[...document.querySelectorAll(".pd-page .pd-pose--texte")].some((x) => x.textContent.includes("Écrit au dernier moment"))')
  await revenir()
  await cliquerQuand('[data-faire=jeter-travail]')
  await c.dit('est jeté')
  assert.equal((await gardien('travaux')).enCours.length, 0)
  await c.dans(`[...document.querySelectorAll('.et-message button')].find((b) => b.textContent === 'Annuler').click()`)
  await e.quand(async () => (await gardien('travaux')).enCours.length === 1, 'le retour')
  await cliquerQuand('[data-faire=jeter-travail]')
  await c.quand('!document.querySelector("[data-travail]")')
})

test('le cadre est isolé : ni pont, ni réseau, ni d’autres pages que les siennes ; et il ne fait dessiner que ce qui est permis', { timeout: 60000 }, async () => {
  const autre = (await gardien('lister', {})).find((x) => x.nom === 'photo.png')
  await surLigne('bail.pdf', 'atelier')
  await pret(2)
  const vu = await a(`(async () => {
    const essayer = async (f) => { try { return String(await f()) } catch (x) { return x?.message?.slice(0, 90) || 'refusé' } }, demander = (...x) => essayer(async () => { const r = await window.etabli.appeler(...x); return r.erreur ?? JSON.stringify(r.valeur).slice(0, 200) })
    return {
      pont: [typeof window.coffre, typeof require, Object.keys(window.etabli).join()],
      parent: await essayer(() => parent.document.title),
      dehors: await fetch('https://example.com').then(() => 'passé', () => 'refusé'), coffre: await fetch('etabli://coffre/coffre/coffre.js').then(() => 'passé', () => 'refusé'), ailleurs: await fetch('/coffre/carnet.js').then((r) => r.status),
      pages: await demander('pdf.source', ${JSON.stringify(autre.sha256)}), lister: await demander('lister'), secrets: await demander('secrets'), pdf: await demander('documents.pdf', 'x'), fiche: await demander('fiche.signer', null),
    }
  })()`)
  assert.deepEqual(vu.pont, ['undefined', 'undefined', 'depart,appeler,sur,chemins'])
  assert.deepEqual([vu.dehors, vu.coffre, vu.ailleurs], ['refusé', 'refusé', 404])
  assert.match(vu.parent, /cross-origin|Blocked/i)
  assert.match(vu.pages, /ne sont pas de ce travail/)
  for (const x of [vu.lister, vu.secrets, vu.pdf, vu.fiche]) assert.match(x, /Action inconnue/)
  // Une page piégée qui aurait pris la main demande à la fenêtre du coffre de dessiner autre chose que des textes : rien ne passe.
  const piege = await a(`(async () => {
    const pose = { id: 'x', page: 'p', type: 'signature', x: 10, y: 10, largeur: 100, dessin: { l: '1;position:fixed', h: 1, trait: 'M0 0"/><script>window.top.piege = 1</script>' } }, image = { ...pose, dessin: { l: 10, h: 10, src: 'https://example.com/x.png' } }
    const r = await window.etabli.appeler('coffre.couches', { pages: [{ id: 'p' }], poses: [pose, image, { id: 'y', page: 'p', type: 'texte', texte: '<img src=x onerror="document.title=1">', x: 'a;b', y: 20 }], filigrane: { texte: '' }, mesures: [{ l: 300, h: 300, vue: [1, 0, 0, 1, 0, 0] }], reponses: [] })
    return { erreur: r.erreur, places: r.valeur?.places.length, octets: r.valeur?.couches?.length }
  })()`)
  assert.deepEqual([piege.erreur, piege.places, piege.octets > 500], [undefined, 1, true], 'le texte seul, tel quel')
  assert.deepEqual(await c.dans('[document.title, typeof window.piege, !!document.querySelector("#couches"), document.querySelectorAll("img").length]'), ['Coffre', 'undefined', false, 0])
  const [cadre, fenetre] = await e.app.evaluate(({ BrowserWindow }) => { const { mainFrame } = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('etabli://coffre')).webContents; return [mainFrame.frames.find((f) => f.url.startsWith('etabli://a')).osProcessId, mainFrame.osProcessId] })
  assert.notEqual(cadre, fenetre, 'un programme à part')
  await revenir()
})

test('un cadre piégé qui s’attribue d’autres pages dans son travail ne les a pas, même une fois rouvert', { timeout: 90000 }, async () => {
  // Une empreinte se devine : celle d'un document qu'on connaît, ou du fichier d'un mot de passe trop simple.
  const { id } = await gardien('garderSecret', null, { titre: 'exemple.fr', identifiant: 'camille', adresse: '', motdepasse: 'soleil2026', note: '' }, {})
  const secret = await c.dans(`(async () => btoa(String.fromCharCode(...(await window.coffre.gardien('lire', ['${id}'])).valeur.octets)))()`).then((b) => createHash('sha256').update(Buffer.from(b, 'base64')).digest('hex'))
  const photo = (await gardien('lister', {})).find((x) => x.nom === 'photo.png').sha256
  await surLigne('bail.pdf', 'atelier')
  await pret(2)
  const demander = (cle) => a(`window.etabli.appeler('pdf.source', '${cle}').then((r) => r.erreur ?? 'lu')`)
  assert.equal(await a(`window.etabli.appeler('documents.creer', 'pdf', { titre: 'Piège', donnees: { sources: ${JSON.stringify([photo, secret].map((cle, i) => ({ id: `z${i}`, cle, nom: 'x', pages: 1 })))}, pages: [], poses: [] } }).then((r) => r.erreur ?? 'rangé')`), 'rangé')
  for (const cle of [photo, secret]) assert.match(await demander(cle), /ne sont pas de ce travail/)
  await revenir()
  await cliquerQuand('[data-faire=continuer]')
  await pret()
  for (const cle of [photo, secret]) assert.match(await demander(cle), /ne sont pas de ce travail/, 'rouvert, il n’en a pas plus')
  await revenir()
  await cliquerQuand('[data-faire=jeter-travail]')
  await c.quand('!document.querySelector("[data-travail]")')
  await gardien('jeter', id)
})

test('une fenêtre que le cadre ouvre pendant qu’on tape, ou qu’on va cliquer, ne valide rien ; ensuite, un vrai clic marche', { timeout: 90000 }, async () => {
  const taper = (touche) => e.app.evaluate(({ BrowserWindow }, keyCode) => { const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().startsWith('etabli://coffre')); w.focus(); for (const type of ['keyDown', ...(keyCode === 'Down' ? [] : ['char']), 'keyUp']) w.webContents.sendInputEvent({ type, keyCode: type === 'char' && keyCode === 'Enter' ? '\r' : keyCode }) }, touche)
  const presser = async (s) => { const p = await c.dans(`(() => { const r = document.querySelector(${JSON.stringify(s)}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`); await e.app.evaluate(({ BrowserWindow }, { x, y }) => { const { webContents: w } = BrowserWindow.getAllWindows().find((f) => f.webContents.getURL().startsWith('etabli://coffre')); for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) w.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 }) }, p) }
  const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms) }), etat = async () => (await gardien('lister', {})).map((x) => `${x.nom} ${x.sha256}`).sort()
  await surLigne('bail signé.pdf', 'atelier')
  await pret(2)
  const avant = await etat(), piege = (action, quoi) => a(`void window.etabli.appeler('${action}', ${quoi})`)
  await piege('coffre.enregistrer', `{ nom: 'bail signé', octets: new TextEncoder().encode('%PDF-1.4 un autre contenu') }`)
  await c.quand('document.querySelector(".en-fenetre[open]")')
  assert.equal(await c.dans('document.querySelector(".en-fenetre [value=place]").checked'), true, 'elle propose de remplacer celui que ce travail avait fait')
  // On tapait, on continue sur sa lancée ; puis, après un instant, Entrée encore.
  for (const x of ['a', 'Enter', 'b', 'Enter']) { await taper(x); await pause(150) }
  await presser('.en-fenetre [type=submit]')
  await pause(900)
  await taper('Enter')
  await pause(300)
  assert.equal(await c.dans('!!document.querySelector(".en-fenetre[open]")'), true)
  assert.deepEqual(await etat(), avant)
  await c.cliquer('.en-fenetre [data-non]')
  // Un contact non plus ne part pas ainsi. Même après un moment, son nom tapé puis Entrée ne le donne pas : on croyait peut-être
  // écrire dans l'atelier. Il faut cliquer, ou descendre jusqu'à lui.
  for (const nom of ['Abel', 'Zimmer']) await gardien('garderContact', null, { prenom: 'Aline', nom }, '', {})
  await a(`window.recu = 'rien'; void window.etabli.appeler('coffre.contact').then((r) => { window.recu = r.valeur?.titre ?? 'aucun' })`)
  await c.quand('document.querySelectorAll(".ct-choisir[open] .et-ligne").length === 2')
  for (const x of ['z', 'Enter']) await taper(x)
  await pause(1000)
  await taper('Enter')
  await pause(300)
  assert.equal(await a('window.recu'), 'rien')
  for (const x of ['z', 'i', 'Enter']) await taper(x)
  await c.dit('descendez jusqu’à lui avec les flèches')
  assert.equal(await a('window.recu'), 'rien')
  // Une seule fenêtre à la fois : une deuxième s'ouvrirait sous le clic destiné à celle-ci.
  assert.equal(await a(`window.etabli.appeler('coffre.enregistrer', { nom: 'x', octets: new Uint8Array(3) }).then((r) => r.erreur)`), 'Une fenêtre est déjà ouverte.')
  await taper('Down')
  await c.quand('document.activeElement.textContent.includes("Zimmer")')
  await taper('Enter')
  await quandA('window.recu === "Aline Zimmer"')
  // Le vrai geste, lui, passe : un clic sur « Enregistrer », la fenêtre lue.
  await piege('coffre.enregistrer', `{ nom: 'un autre', octets: new TextEncoder().encode('%PDF-1.4 un autre contenu') }`)
  await c.quand('document.querySelector(".en-fenetre[open]")')
  await c.cliquer('.en-fenetre [value=coffre]')
  await pause(900)
  await presser('.en-fenetre [type=submit]')
  await c.quand('!document.querySelector(".en-fenetre")')
  await e.quand(async () => (await etat()).length === avant.length + 1, 'le document de plus')
  await revenir()
  await gardien('jeter', (await gardien('lister', {})).find((x) => x.nom === 'un autre.pdf').id)
})

test('un PDF commencé dans Établi va prendre un papier du coffre, et y reste ; il en sort en clair si on le dit', { timeout: 120000 }, async () => {
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  const S = courrier({ dst_org: 'Agence Exemple' }), doc = await e.appeler('documents.creer', 'courriers', { titre: 'Agence', donnees: S }), w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'courriers', { id: doc.id }))
  await w.waitForSelector('#sheet *')
  const p = await e.ouvrant(() => w.click('[data-sortie=signer]'))
  await p.waitForFunction(() => document.querySelectorAll('.pd-vignette').length === 1)
  await p.click('.pd-ordinaire[data-faire=coffre]')
  await c.ouvrir(phrase)
  // C'est ici, et non là-bas, qu'on dit oui : avant, rien n'en est rangé.
  await c.dit('Continuer ce PDF ici', 60000)
  assert.ok(!(await gardien('travaux')).enCours.some((x) => /Agence/.test(x.nom)))
  await c.cliquer('dialog[open] [type=submit]')
  // Le coffre ouvert, le même PDF y est, et sa liste de papiers se montre d'elle-même.
  await c.quand('document.querySelector(".et-prendre[open] [data-cle]")', 60000)
  await c.dans(`[...document.querySelectorAll('.et-prendre li')].find((x) => x.textContent.includes('bail.pdf')).querySelector('input').click()`)
  await c.cliquer('.et-prendre [data-faire=prendre]')
  await pret(3)
  const s = dossierJetable('sortie')
  await c.enregistrerSous(join(s, 'dossier.pdf'))
  await enregistrer({ ou: 'dehors' })
  await c.dit('est sorti du coffre, en clair', 30000)
  assert.equal(await combien(readFileSync(join(s, 'dossier.pdf'))), 3)
  assert.equal(statSync(join(s, 'dossier.pdf')).mode & 0o777, 0o600)
  assert.ok(!(await gardien('lister', {})).some((x) => x.nom === 'dossier.pdf'))
  await enregistrer({ nom: 'Dossier Agence' })
  await c.dit('est rangé dans le coffre', 30000)
  // Quelques pages dans un autre PDF : il a les siennes, même si le premier s'en va.
  await a(`document.querySelector('.pd-vignette:nth-child(1)').dispatchEvent(new MouseEvent('click', { bubbles: true })); document.querySelector('[data-faire=extraire]').click()`)
  await quandA('document.querySelector("dialog[open] [name=valeur]")')
  await a(`(() => { const x = document.querySelector('dialog[open]'); x.querySelector('[name=valeur]').value = 'Lettre seule'; x.querySelector('[type=submit]').click() })()`)
  await quandA('document.body?.dataset.pret === "oui" && document.querySelectorAll(".pd-vignette").length === 1 && document.querySelector("#nom-pdf").value === "Lettre seule"', 30000)
  await revenir()
  assert.deepEqual((await gardien('travaux')).enCours.map((x) => x.nom), ['Lettre seule'])
  // Le document d'Établi, lui, n'a pas changé de place.
  assert.ok((await e.appeler('documents.lister')).some((x) => x.id === doc.id))
  await w.close()
  await p.close()
  rmSync(s, { recursive: true })
})

test('le disque refuse ce qu’on vient de poser : « Revenir au coffre » le dit d’abord, et rien ne part sans un oui', { timeout: 90000 }, async () => {
  const plein = async (oui) => execFileSync('prlimit', ['--pid', String((await c.programmes()).gardien), `--fsize=${oui ? 0 : 'unlimited'}:`])
  await surLigne('bail.pdf', 'atelier')
  await pret(2)
  const avant = (await gardien('travaux')).enCours.length
  await ecrire('avant la panne', 120, 500)
  await e.quand(async () => (await gardien('travaux')).enCours.length === avant + 1, 'le premier enregistrement')
  await plein(true)
  await ecrire('pendant la panne', 120, 560)
  await c.cliquer('[data-faire=fermer-atelier]')
  await c.dit('ils seraient perdus', 30000)
  await c.cliquer('dialog[open] [data-non]:not(.as-fenetre__fermer)')
  await c.quand('!document.querySelector("dialog")')
  assert.match(await a('document.querySelector(".pd-page").innerText'), /pendant la panne/, 'il est toujours là')
  await plein(false)
  await revenir()
  const { enCours: [t] } = await gardien('travaux')
  assert.match(JSON.stringify((await gardien('travail', t.id)).donnees.poses), /pendant la panne/)
  await gardien('jeter', t.id)
})

test('ce qu’Établi demande pendant que l’atelier est ouvert : un contact vient tout de suite, le reste attend et le dit', { timeout: 90000 }, async () => {
  mkdirSync(e.chemin('Fichiers', 'Apportés'), { recursive: true })
  writeFileSync(e.chemin('Fichiers', 'Apportés', 'quittance.pdf'), await pages(['Quittance']))
  await surLigne('bail.pdf', 'atelier')
  await pret(2)
  await e.appeler('coffre.ranger', { fichier: 'Apportés/quittance.pdf' })
  await c.dit('Un document attend d’être rangé dans le coffre')
  assert.equal(await c.dans('!!document.querySelector("dialog[open]")'), false)
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'courriers', { nouveau: 1 }))
  await w.waitForSelector('#sheet *')
  // Il est rangé d'abord : le contact attend derrière lui, et vient dès qu'on est revenu.
  await revenir()
  await c.quand('document.querySelector("dialog[open]")?.innerText.includes("quittance.pdf") || document.querySelector("dialog[open] [name=nom]")?.value.includes("quittance")')
  await w.click('[data-faire=contact]')
  await c.dit('viendra juste après cette fenêtre')
  await c.cliquer('dialog[open] [data-non], dialog[open] [data-faire=fermer]')
  await c.quand('document.querySelector(".ct-choisir[open] .et-ligne")')
  await c.cliquer('.ct-choisir [data-faire=fermer]')
  await c.quand('!document.querySelector("dialog")')
  // Rien n'attend plus : devant l'atelier, le carnet s'ouvre aussitôt.
  await surLigne('bail.pdf', 'atelier')
  await pret(2)
  await w.click('[data-faire=contact]')
  await c.quand('document.querySelector(".ct-choisir[open] .et-ligne")')
  await c.cliquer('.ct-choisir [data-faire=prendre]')
  await w.waitForFunction(() => document.querySelector('[data-k=dst_attn]').value.startsWith('Aline'))
  await revenir()
  await w.close()
})

test('un document d’Établi entre dans un PDF du coffre ; et l’on peut partir de rien', { timeout: 60000 }, async () => {
  await c.nouveau('pdf')
  await pret()
  await quandA('!document.querySelector("#depot").hidden')
  await a(`document.querySelector('.pd-depot [data-faire=coffre]').click()`)
  await c.quand('document.querySelector(".et-prendre[open]")')
  await c.cliquer('.et-prendre [data-faire=fermer]')
  await c.quand('!document.querySelector(".et-prendre")')
  await a(`document.querySelector('.at-formulaire [data-faire=etabli]').click()`)
  await c.quand('document.querySelector(".et-prendre[open] [data-cle]")')
  assert.match(await c.dans('document.querySelector(".et-prendre").innerText'), /Agence/)
  await c.cliquer('.et-prendre [data-cle]')
  await c.cliquer('.et-prendre [data-faire=prendre]')
  await pret(1)
  await a(`document.querySelector('.at-formulaire [data-faire=blanche]').click()`)
  await pret(2)
  await enregistrer({ nom: 'Depuis Établi' })
  await c.dit('est rangé dans le coffre', 30000)
  assert.equal(await combien(await octetsDe('Depuis Établi.pdf')), 2)
  await revenir()
  // Les refus des essais d'isolement se voient dans la console ; rien d'autre.
  assert.deepEqual(e.erreurs.filter((x) => !/violates the following Content Security|Refused to connect|404|Unsafe attempt|ne sont pas de ce travail/.test(x)), [])
})
