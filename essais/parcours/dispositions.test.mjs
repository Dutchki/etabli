import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { depuisTexte, normaliser, resume as resumeTexte } from '../../interface/outils/textes/modele.js'
import { resume } from '../../interface/outils/courriers/resume.js'
import { courrier, cv, dossierJetable, formulaire } from '../exemples.mjs'
import { lancer } from './lancer.mjs'

let e, w
before(async () => {
  e = await lancer()
  w = e.accueil
  const poser = (outil, champs, dossier) => e.appeler('documents.creer', outil, { ...champs, dossier })
  for (const [org, d] of [['Mairie', 'Chorale/Partitions'], ['Préfecture', 'Chorale'], ['Assurance', 'Maison']]) { const S = courrier({ dst_org: org }); await poser('courriers', { ...resume(S), donnees: S }, d) }
  await poser('cv', { titre: 'Stage atelier', donnees: { nom: 'Stage atelier', base: 'stage', cv: cv() } }, '')
  const T = normaliser({ nom: 'Liste', blocs: depuisTexte('# Départ\n\n- Passeport') })
  await poser('textes', { ...resumeTexte(T), donnees: T }, 'Chorale')
  const f = join(dossierJetable('src'), 'formulaire.pdf')
  writeFileSync(f, await formulaire())
  await e.appeler('fichiers.ajouter', [f], 'Chorale/Partitions')
  await e.aller('documents')
})
after(async () => { await e.fermer(); assert.deepEqual(e.erreurs, []) })

const tuiles = () => w.$$eval('.ex-tuile', (l) => l.map((x) => (x.dataset.dossier ? `${x.dataset.dossier}/` : x.querySelector('b').textContent)))
const attendre = async (attendu, ce) => { try { await e.quand(async () => JSON.stringify(await tuiles()) === JSON.stringify(attendu), ce, 4000) } catch { assert.deepEqual(await tuiles(), attendu, ce) } }
const dossierDe = async (titre) => { const [d, r] = [await e.appeler('documents.lister'), await e.appeler('dossiers.lire')]; return r.documents[d.find((x) => x.titre === titre).id] }

test('la grille : des dossiers qu’on ouvre l’un dans l’autre, et la première page de chacun', async () => {
  await attendre(['Chorale/', 'Maison/', 'Stage atelier'], 'la racine')
  // L'aperçu : une feuille dessinée pour un courrier, une image pour un PDF.
  await w.waitForFunction(() => document.querySelector('.ex-tuile:not(.ex-tuile--dossier) .ex-page').firstElementChild?.shadowRoot?.querySelector('.cv-name'))
  await w.click('[data-dossier=Chorale] .ex-tuile__ouvrir')
  await attendre(['Chorale/Partitions/', 'Liste', 'Préfecture'], 'dans Chorale')
  assert.match(await w.textContent('.ex-fil'), /Documents\s*\/\s*Chorale/)
  await w.keyboard.press('ArrowRight') // la main est restée sur la première tuile
  assert.equal(await w.evaluate(() => document.activeElement.textContent), 'Liste')
  await w.keyboard.press('ArrowLeft')
  await w.keyboard.press('Enter')
  await attendre(['formulaire.pdf', 'Mairie'], 'dans Partitions')
  await w.waitForSelector('.ex-tuile:has-text("formulaire") .ex-page img')
  const { l, blanc } = await w.$eval('.ex-tuile:has-text("formulaire") .ex-page img', async (i) => { await i.decode(); return { l: i.naturalWidth, blanc: getComputedStyle(i.parentElement).backgroundColor } })
  assert.deepEqual([l, blanc], [620, 'rgb(255, 255, 255)'])
  await w.keyboard.press('Backspace')
  await attendre(['Chorale/Partitions/', 'Liste', 'Préfecture'], 'remonté')
  // On y revient en repassant par ailleurs ; « Tout » montre tout, avec le dossier de chacun.
  await e.aller('accueil')
  await e.aller('documents')
  await attendre(['Chorale/Partitions/', 'Liste', 'Préfecture'], 'où l’on était')
  await w.click('#choix [data-id=tout]')
  assert.equal((await tuiles()).length, 6)
  assert.match(await w.textContent('.ex-tuile:has-text("Mairie") .ex-tuile__pied'), /dans Chorale \/ Partitions/)
  await w.click('#choix [data-id=dossiers]')
})

test('l’aperçu est la feuille de l’atelier, au dixième de millimètre', async () => {
  const mesurer = (racine) => {
    const f = racine.querySelector('.sheet'), r = f.getBoundingClientRect(), k = 210 / r.width
    return [...f.querySelectorAll('*')].filter((x) => !x.closest('svg, [class*=guide], .scr') && x.className !== 'tx' && x.getClientRects().length).map((x) => { const b = x.getBoundingClientRect(); return [x.className || x.tagName, ...[b.left - r.left, b.top - r.top, b.width, b.height].map((n) => Math.round(n * k * 10) / 10)] })
  }
  await w.click('#choix [data-id=tout]')
  for (const [outil, titre] of [['cv', 'Stage atelier'], ['courriers', 'Mairie'], ['textes', 'Liste']]) {
    const { id } = (await e.appeler('documents.lister')).find((d) => d.titre === titre), hote = `[data-vignette$="${id}"]`
    await w.waitForFunction((s) => document.querySelector(s)?.firstElementChild?.shadowRoot, hote)
    const a = await e.ouvrant(() => e.appeler('documents.ouvrir', outil, { id }))
    await a.waitForFunction(() => document.querySelector('.sheet')?.childElementCount && document.fonts.status === 'loaded')
    const vrai = await a.evaluate(`(${mesurer})(document)`)
    await a.close()
    assert.ok(vrai.length > 2)
    assert.deepEqual(await w.evaluate(`(${mesurer})(document.querySelector(${JSON.stringify(hote)}).firstElementChild.shadowRoot)`), vrai, titre)
  }
  await w.click('#choix [data-id=dossiers]')
})

test('ce qu’on crée se range là où l’on est', async () => {
  await w.click('.et-menu--neuf summary')
  const t = await e.ouvrant(() => w.click('[data-outil=textes]'))
  await t.waitForSelector('body[data-pret]')
  await t.keyboard.type('Écrit dans Chorale')
  await t.waitForSelector('#etat:has-text("Enregistré")')
  await t.close()
  await e.quand(async () => (await dossierDe('Écrit dans Chorale')) === 'Chorale', 'le texte, dans Chorale')
  await w.click('.et-menu--neuf summary')
  await w.click('.et-menu--neuf [data-faire=dossier-neuf]')
  assert.match(await w.textContent('.et-question h2'), /dans « Chorale »/)
  await w.fill('.et-question [name=valeur]', 'Vide / Dedans')
  await w.click('.et-question [type=submit]')
  await w.waitForSelector('[data-dossier="Chorale/Vide"]')
  assert.match(await w.textContent('[data-dossier="Chorale/Vide"]'), /Vide/)
  assert.deepEqual(Object.keys((await e.appeler('dossiers.lire')).crees), ['Chorale/Partitions', 'Chorale/Vide/Dedans'])
  // Un dossier vidé par un déplacement reste : c'est à la personne de le supprimer.
  await w.click('.ex-fil button')
  await w.dragAndDrop('[data-dossier=Maison]', '[data-dossier=Chorale]')
  await attendre(['Chorale/', 'Stage atelier'], 'Maison est dans Chorale')
  assert.equal(await dossierDe('Assurance'), 'Chorale/Maison')
  await w.click('.et-message--ouvert button:has-text("Annuler")')
  await attendre(['Chorale/', 'Maison/', 'Stage atelier'], 'défait')
  await w.dragAndDrop('.ex-tuile:has-text("Stage atelier")', '[data-dossier=Maison]')
  await attendre(['Chorale/', 'Maison/'], 'le CV est rangé')
  assert.equal(await dossierDe('Stage atelier'), 'Maison')
})

test('renommer, déplacer, supprimer un dossier : tout ce qu’il contient suit, rien ne se perd', async () => {
  const faire = async (dossier, quoi) => { await w.click(`[data-dossier="${dossier}"] summary`); await w.click(`[data-dossier="${dossier}"] [data-faire=${quoi}]`) }
  await faire('Chorale', 'renommer-dossier')
  await w.fill('.et-question [name=valeur]', 'Départ')
  await w.click('.et-question [type=submit]')
  await attendre(['Départ/', 'Maison/'], 'le nouveau nom')
  assert.deepEqual([await dossierDe('Mairie'), await dossierDe('Préfecture'), Object.keys((await e.appeler('dossiers.lire')).crees).sort()], ['Départ/Partitions', 'Départ', ['Départ', 'Départ/Partitions', 'Départ/Vide/Dedans', 'Maison']])
  await faire('Maison', 'deplacer-dossier')
  await w.click('.et-question [data-valeur="Départ/Partitions"]')
  await attendre(['Départ/'], 'déplacé')
  assert.equal(await dossierDe('Assurance'), 'Départ/Partitions/Maison')
  // Supprimer un dossier ne supprime rien d'autre : ses documents remontent d'un cran.
  await w.click('[data-dossier="Départ"] .ex-tuile__ouvrir')
  await faire('Départ/Partitions', 'defaire-dossier')
  assert.match(await w.textContent('.et-question'), /4 documents.*Rien n’est supprimé.*dans « Départ »/s)
  await w.click('.et-question [type=submit]')
  await w.waitForSelector('[data-dossier="Départ/Maison"]')
  assert.deepEqual([await dossierDe('Mairie'), await dossierDe('Assurance')], ['Départ', 'Départ/Maison'])
  await w.click('.et-message--ouvert button:has-text("Annuler")')
  await w.waitForSelector('[data-dossier="Départ/Partitions"]')
  assert.equal(await dossierDe('Assurance'), 'Départ/Partitions/Maison')
  // Un dossier vide part sans question.
  await faire('Départ/Vide', 'defaire-dossier')
  await e.quand(async () => !Object.keys((await e.appeler('dossiers.lire')).crees).includes('Départ/Vide/Dedans'), 'le dossier vide')
})

test('l’arbre se déplie au clavier, et reste comme on l’a laissé', async () => {
  await w.click('[data-vue=arbre]')
  const vus = () => w.$$eval('.ex-branche__nom', (l) => l.map((x) => (x.querySelector('b') ?? x.querySelector('span')).textContent))
  assert.deepEqual((await vus()).slice(0, 3), ['Départ', 'Dedans', 'Partitions'])
  await w.focus('[data-dossier="Départ/Partitions"] .ex-branche__nom')
  await w.keyboard.press('ArrowLeft')
  assert.equal(await w.getAttribute('[data-dossier="Départ/Partitions"]', 'aria-expanded'), 'false')
  assert.ok(!(await vus()).includes('Mairie'))
  await w.keyboard.press('ArrowLeft') // déjà replié : au-dessus
  assert.equal(await w.evaluate(() => document.activeElement.closest('li').dataset.dossier), 'Départ')
  await e.aller('accueil')
  await e.aller('documents')
  assert.equal(await w.getAttribute('[data-dossier="Départ/Partitions"]', 'aria-expanded'), 'false', 'la disposition et ce qui est replié restent')
  await w.fill('#dq', 'mairie')
  await w.waitForSelector('.ex-arbre [data-doc]:has-text("Mairie")')
  assert.deepEqual(await vus(), ['Départ', 'Partitions', 'Mairie'], 'une recherche déplie ce qu’il faut')
  await w.fill('#dq', '')
  await w.dragAndDrop('.ex-arbre [data-doc]:has-text("Préfecture") .ex-branche', '[data-dossier="Départ/Partitions"] .ex-branche')
  await e.quand(async () => (await dossierDe('Préfecture')) === 'Départ/Partitions', 'glissé dans l’arbre')
})

test('les colonnes : un dossier par colonne, l’aperçu et les actions à droite', async () => {
  await w.click('[data-vue=colonnes]')
  await w.click('.ex-colonne:nth-child(1) >> text=Départ')
  await w.click('.ex-colonne:nth-child(2) >> text=Partitions')
  assert.equal(await w.locator('.ex-colonne').count(), 3)
  await w.click('.ex-colonne:nth-child(3) >> text=formulaire.pdf')
  await w.waitForSelector('.ex-fiche .ex-page img')
  assert.deepEqual((await w.$$eval('.ex-fiche__actions button', (l) => l.map((b) => b.textContent))).slice(0, 3), ['Modifier', 'Ouvrir dans une autre application', 'Imprimer'])
  await w.keyboard.press('ArrowDown')
  await w.waitForSelector('.ex-fiche h2:has-text("Mairie"), .ex-fiche h2:has-text("Préfecture")')
  await w.keyboard.press('ArrowLeft')
  assert.equal(await w.locator('.ex-colonne').count(), 2)
  assert.equal(await w.evaluate(() => document.activeElement.textContent), 'Partitions5')
  // Le modifier depuis là ouvre son atelier.
  await w.keyboard.press('ArrowRight')
  await w.click('.ex-colonne:nth-child(3) >> text=Mairie')
  const c = await e.ouvrant(() => w.click('.ex-fiche [data-faire=ouvrir].as-bouton'))
  await c.waitForSelector('.corps')
  await c.close()
})

test('des fichiers lâchés sur un dossier y entrent, avec leurs sous-dossiers ; l’original ne bouge pas', async () => {
  const src = join(dossierJetable('bureau'), 'Impôts')
  mkdirSync(join(src, '2026'), { recursive: true })
  writeFileSync(join(src, 'avis.txt'), 'avis')
  writeFileSync(join(src, '2026', 'avis.txt'), 'avis 2026')
  await w.click('[data-vue=grille]')
  await w.click('.ex-fil button')
  await e.appeler('fichiers.ajouter', [src], 'Départ')
  const r = (await e.appeler('dossiers.lire')).fichiers
  assert.deepEqual([r['Apportés/avis.txt'], r['Apportés/avis (2).txt']].sort(), ['Départ/Impôts', 'Départ/Impôts/2026'])
  assert.ok(existsSync(join(src, 'avis.txt')))
  assert.deepEqual(['avis.txt', 'avis (2).txt'].map((n) => readFileSync(e.chemin('Fichiers', 'Apportés', n), 'utf8')).sort(), ['avis', 'avis 2026'])
  assert.match((await e.appeler('fichiers.ajouter', [e.chemin('Fichiers', 'Apportés', 'avis.txt')], '')).rates[0], /déjà dans Établi/)
  // Un texte sans aperçu dit ce qu'il est.
  await w.click('[data-dossier="Départ"] .ex-tuile__ouvrir')
  await w.click('[data-dossier="Départ/Impôts"] .ex-tuile__ouvrir')
  await e.quand(async () => (await w.textContent('.ex-tuile:has-text("avis") .ex-page')) === 'TXT', 'son genre')
})
