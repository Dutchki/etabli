import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { FICHES, dossierJetable, page } from '../exemples.mjs'
import { lancer } from './lancer.mjs'

let e
before(async () => { e = await lancer(); await e.appeler('candidatures.ecrire', { candidatures: FICHES() }); await e.aller('accueil') })
after(async () => { await e.fermer(); assert.deepEqual(e.erreurs, []) })
const titres = () => e.accueil.$$eval('.et-bureau [data-element]', (l) => l.map((x) => x.dataset.element))
const modifiables = () => e.accueil.$$eval('[data-case]', (l) => l.map((x) => `${x.dataset.case} ${x.style.getPropertyValue('--large')}`))

test('la barre : les outils ont leur rubrique, le suivi est une page', async () => {
  assert.deepEqual(await e.accueil.locator('.as-barre__liens a').allTextContents(), ['Accueil', 'Outils', 'Pages', 'Documents', 'Importer', 'Réglages'])
  await e.aller('outils')
  assert.deepEqual(await e.accueil.$$eval('.ou-outil h2', (l) => l.map((x) => x.firstChild.textContent.trim())), ['Textes', 'Courriers', 'CV', 'PDF', 'Coffre', 'Scanner', 'Sauvegardes'])
  await e.aller('pages')
  await e.accueil.click('.et-tuile:has-text("Suivi des candidatures") h3 button')
  await e.accueil.waitForSelector('#vue[data-rubrique=candidatures] h1')
  assert.equal(await e.accueil.textContent('.as-barre__liens [aria-current]'), 'Pages')
})

test('l’accueil se range : retirer, élargir, déplacer, et tout reste au retour', async () => {
  await e.aller('accueil')
  assert.deepEqual(await titres(), ['textes', 'courriers', 'cv', 'pdf', 'coffre', 'scanner', 'sauvegardes', 'candidatures', 'a-faire', 'derniers'])
  await e.accueil.click('[data-faire=modifier]')
  await e.accueil.click('[data-case=cv] [data-faire=retirer]')
  await e.accueil.waitForSelector('[data-faire=mettre][data-element=cv]')
  for (const x of ['textes', 'coffre', 'scanner', 'sauvegardes']) {
    await e.accueil.click(`[data-case=${x}] [data-faire=retirer]`)
    await e.accueil.waitForSelector(`[data-faire=mettre][data-element=${x}]`)
  }
  await e.accueil.click('[data-case=derniers] [data-large="4"]')
  await e.accueil.waitForSelector('[data-case=derniers] [data-large="4"][aria-pressed=true]')
  await e.accueil.locator('[data-case=candidatures]').focus()
  await e.accueil.keyboard.press('Alt+ArrowLeft')
  await e.accueil.waitForFunction(() => document.querySelectorAll('[data-case]')[1].dataset.case === 'candidatures' && document.activeElement.dataset.case === 'candidatures')
  await e.accueil.locator('[data-case=pdf]').dragTo(e.accueil.locator('[data-case=courriers]'), { sourcePosition: { x: 150, y: 15 }, targetPosition: { x: 8, y: 60 } })
  await e.accueil.waitForFunction(() => document.querySelector('[data-case]').dataset.case === 'pdf')
  assert.deepEqual(await modifiables(), ['pdf 1', 'courriers 1', 'candidatures 1', 'a-faire 2', 'derniers 4'])
  await e.accueil.click('[data-faire=terminer]')
  await e.aller('documents')
  await e.aller('accueil')
  assert.deepEqual(await titres(), ['pdf', 'courriers', 'candidatures', 'a-faire', 'derniers'])
  assert.equal(JSON.parse(readFileSync(e.chemin('accueil.json'))).elements.length, 5, 'avec les documents, pas dans les réglages')
})

test('une page ajoutée ne dérange pas un accueil rangé : Établi propose', async () => {
  const f = join(dossierJetable('page'), 'outil.html')
  writeFileSync(f, page())
  await e.aller('pages')
  await e.app.evaluate(({ dialog }, c) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [c] }) }, f)
  await e.accueil.click('.et-tete [data-faire=ajouter]')
  await e.accueil.click('.et-message--ouvert button:has-text("Mettre sur l’accueil")')
  await e.accueil.waitForSelector('.et-message--ouvert:has-text("Sa tuile est sur l’accueil")')
  await e.aller('accueil')
  assert.equal((await titres()).at(-1), 'page:petit-outil-essai')
  await e.accueil.click('[data-faire=modifier]')
  await e.accueil.click('[data-faire=origine]')
  await e.accueil.click('.et-question button:has-text("Remettre")')
  await e.accueil.waitForFunction(() => document.querySelectorAll('[data-case]').length === 11)
})
