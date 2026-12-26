import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { ancienCV, ancienSuivi, courrier, dossierJetable, page, pdf, poserFichiers, versionCV } from '../exemples.mjs'
import { lancer } from './lancer.mjs'

const sources = dossierJetable('anciens')
let e
before(async () => {
  poserFichiers(sources, {
    'suivi.html': ancienSuivi(), 'CV.html': ancienCV([versionCV('a', 'Stage'), versionCV('b', 'Emploi', 'it')]), 'Lettre.json': JSON.stringify(courrier()),
    'Lettre_Fabrique.pdf': pdf(), 'outil.html': page(),
  })
  // « Ouvrir avec Établi » : les fichiers donnés au lancement arrivent dans l'import.
  e = await lancer({ fichiers: readdirSync(sources).map((f) => join(sources, f)) })
})
after(async () => { await e.fermer(); assert.deepEqual(e.erreurs, []) })

test('les anciens fichiers sont montrés, puis repris', async () => {
  await e.accueil.waitForSelector('.im-pied')
  assert.equal(await e.accueil.locator('.im-liste input:checked').count(), 5)
  await e.accueil.click('[data-faire=importer]')
  await e.accueil.waitForSelector('text=C’est dans Établi')
  assert.match(await e.accueil.textContent('#suite'), /4 candidatures, 1 courrier, 2 CV, 1 page, 1 PDF/)
  assert.equal(await e.accueil.locator('.im-ecartes li').count(), 5, 'la liste de ce qui peut être supprimé')
  assert.equal(readdirSync(sources).length, 5, 'rien n’a bougé')
})

test('l’accueil montre un outil, une tuile ; et ce qu’il y a à faire', async () => {
  await e.aller('accueil')
  assert.deepEqual(await e.accueil.locator('.et-tuile h3').allTextContents(), ['Textes', 'Courriers', 'CV', 'PDF', 'Coffre', 'Scanner', 'Sauvegardes', 'Suivi des candidatures', 'Petit outil : essai'])
  await e.accueil.waitForSelector('.et-ligne:has-text("Appel de relance")')
})

test('le PDF cité s’ouvre depuis sa fiche', async () => {
  await e.aller('candidatures/a')
  await e.accueil.click('.ca-fiche [data-faire=fichier]')
  await e.quand(async () => (await e.ouverts()).some((x) => x.endsWith('Lettre_Fabrique.pdf')), 'l’ouverture du PDF')
  await e.accueil.keyboard.press('Escape')
})

test('une page garde ses données, range ses fichiers, et ne voit rien d’Établi', async () => {
  await e.aller('pages')
  await e.accueil.click('.et-tuile[data-id] h3 button')
  const p = await e.fenetre('page://petit-outil-essai/')
  await p.waitForSelector('#acces')
  assert.equal(await p.textContent('#acces'), 'undefined undefined undefined')
  await p.click('#plus')
  await p.waitForFunction(() => document.getElementById('n').textContent === '1')
  await p.click('#telecharger')
  await e.quand(() => existsSync(e.chemin('Fichiers', 'Petit outil essai', 'export.csv')), 'le fichier téléchargé')
  await p.click('#imprimer')
  await e.quand(() => existsSync(e.chemin('Fichiers', 'Petit outil essai', 'Petit outil essai.pdf')), 'le PDF de la page')
  const reponse = p.click('#demander', { noWaitAfter: true }).catch(() => {})
  const question = await e.fenetre('etabli://app/page/demander.html')
  await question.waitForSelector('#texte:has-text("Votre nom ?")')
  await question.fill('[name=valeur]', 'Zoé')
  await question.press('[name=valeur]', 'Enter').catch(() => {})
  await reponse
  await p.waitForFunction(() => document.getElementById('reponse').textContent === 'Zoé')
  await e.quand(() => existsSync(e.chemin('Pages', 'petit-outil-essai', 'donnees.json')), 'la copie des données')
  assert.deepEqual(JSON.parse(readFileSync(e.chemin('Pages', 'petit-outil-essai', 'donnees.json'))), { n: '1' })
})

test('une page du même titre est sa nouvelle version, et retrouve ses données', async () => {
  const v2 = join(sources, 'outil(1).html')
  writeFileSync(v2, page('Petit outil : essai', 2))
  await e.aller('pages')
  // Comme un fichier lâché sur la rubrique Pages.
  await e.accueil.evaluate(async (c) => { (await import('./page/vue.js')).ajouter([c]) }, v2)
  await e.accueil.click('.et-question button[type=submit]')
  await e.accueil.waitForSelector('.et-message--ouvert:has-text("est à jour")')
  const p = await e.fenetre('page://petit-outil-essai/')
  await p.waitForSelector('h1:has-text("Version 2")')
  assert.equal(await p.textContent('#n'), '1')
  await e.accueil.waitForSelector('.et-tuile:has-text("1 version gardée")')
})

test('sur un autre ordinateur, le dossier copié suffit', async () => {
  await e.quand(() => existsSync(e.chemin('fiche.json')), 'la fiche')
  const autre = await lancer({ dossier: e.dossier })
  try {
    await autre.appeler('pages.ouvrir', 'petit-outil-essai')
    const p = await autre.fenetre('page://petit-outil-essai/')
    await p.waitForFunction(() => document.getElementById('n').textContent === '1')
    assert.equal((await autre.appeler('documents.lister')).length, 3)
  } finally { await autre.fermer() }
})
