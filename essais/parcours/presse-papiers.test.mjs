import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { coffreDe, creer } from './coffre.mjs'
import { lancer } from './lancer.mjs'

// Un mot de passe copié, puis tout fermé : GNOME retient ce que contenait le presse-papiers quand un programme finit. Établi ne
// finit donc qu'une fois ce mot de passe effacé, et se rouvre entre-temps sans rien perdre.

const SECRET = 'Tr3s-Secret-Unique!'
let e, c
before(async () => { process.env.ETABLI_COFFRE_TRAVAIL = '12'; e = await lancer() })
after(async () => { await e?.fermer().catch(() => {}); delete process.env.ETABLI_COFFRE_TRAVAIL })
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms) })
const pressePapiers = () => e.app.evaluate(({ clipboard }) => clipboard.readText())
const copier = async () => {
  await c.onglet('secrets')
  await c.cliquer('#liste [data-faire=copier][data-quoi=motdepasse]')
  await e.quand(async () => await pressePapiers() === SECRET, 'la copie')
}
const toutFermer = () => e.app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) w.close() })
const combien = () => e.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)

test('tout fermé, le mot de passe se colle encore, puis s’efface, et alors seulement Établi finit', { timeout: 90000 }, async () => {
  c = await coffreDe(e)
  const { phrase } = await creer(c)
  await c.cliquer('[data-faire=plus-tard]')
  await c.dit('Déposez ici vos papiers')
  await c.dans(`window.coffre.gardien('garderSecret', [null, { titre: 'Exemple', identifiant: 'camille', adresse: '', motdepasse: ${JSON.stringify(SECRET)}, note: '' }, {}])`)
  // Trente secondes en valent quatre, ici.
  await e.app.evaluate(() => { const vrai = setTimeout; globalThis.setTimeout = (f, ms, ...x) => vrai(f, ms === 30000 ? 4000 : ms, ...x) })
  await copier()
  await toutFermer()
  await e.quand(async () => await combien() === 0, 'plus de fenêtre')
  assert.equal(await pressePapiers(), SECRET, 'il se colle encore')
  // Relancé pendant ce temps : la même application rouvre son accueil, et reste ouverte une fois le mot de passe effacé.
  await e.app.evaluate(({ app }) => { app.emit('second-instance', {}, ['etabli'], '/') })
  await e.quand(async () => await combien() === 1, 'l’accueil rouvert')
  await e.quand(async () => await pressePapiers() === '', 'le mot de passe effacé')
  await pause(500)
  assert.equal(await combien(), 1)
  // Refermé pour de bon.
  const accueil = await e.fenetre('etabli://app/index.html')
  await accueil.evaluate(() => window.etabli.appeler('coffre.ouvrir'))
  await c.quand('document.body?.dataset.pret')
  await c.ouvrir(phrase)
  await c.dit('Se verrouille après')
  await copier()
  const p = e.app.process(), fini = new Promise((ok) => { p.once('exit', () => ok(Date.now())) }), depart = Date.now()
  await toutFermer()
  const duree = await fini - depart
  assert.ok(duree > 2000 && duree < 15000, `fini au bout de ${duree} ms`)
})

test('« Quitter » l’efface tout de suite, même le coffre ouvert', { timeout: 60000 }, async () => {
  e = await lancer()
  c = await coffreDe(e)
  await creer(c)
  await c.cliquer('[data-faire=plus-tard]')
  await c.dit('Déposez ici vos papiers')
  await c.dans(`window.coffre.gardien('garderSecret', [null, { titre: 'Exemple', identifiant: '', adresse: '', motdepasse: ${JSON.stringify(SECRET)}, note: '' }, {}])`)
  await copier()
  await e.app.evaluate(({ clipboard }) => { const vrai = clipboard.clear.bind(clipboard); clipboard.clear = (...x) => { console.log('presse-papiers vidé'); return vrai(...x) } })
  const p = e.app.process(), dit = []
  p.stdout.on('data', (x) => dit.push(String(x)))
  const fini = new Promise((ok) => { p.once('exit', () => ok(Date.now())) }), depart = Date.now()
  e.app.evaluate(({ app }) => { setTimeout(() => app.quit(), 10) }).catch(() => {})
  const duree = await fini - depart
  assert.ok(duree < 10000, `fini au bout de ${duree} ms`)
  assert.match(dit.join(''), /presse-papiers vidé/)
})
