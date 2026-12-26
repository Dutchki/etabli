import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { PDFDocument, PDFName } from '../../interface/moteur-pdf/pdf-lib.min.mjs'
import { CALQUE_MASQUE, CALQUE_PROTEGE, FICHE, FICHES, PDF_PROTEGE, courrier, cv, dossierJetable, formulaire, pages } from '../exemples.mjs'
import { resume as resumeCourrier } from '../../interface/outils/courriers/resume.js'
import { lancer } from './lancer.mjs'

let e, w
const D = dossierJetable('fichiers'), f = (nom) => join(D, nom)
before(async () => {
  writeFileSync(f('formulaire.pdf'), await formulaire())
  writeFileSync(f('demander.pdf'), await formulaire({ demander: true }))
  writeFileSync(f('lettre.pdf'), await pages(['Une lettre inventée']))
  writeFileSync(f('paysage.pdf'), await pages(['Un diplôme'], [841.89, 595.28]))
  writeFileSync(f('protege.pdf'), PDF_PROTEGE)
  writeFileSync(f('calque.pdf'), CALQUE_MASQUE)
  writeFileSync(f('calque protege.pdf'), CALQUE_PROTEGE)
  writeFileSync(f('faux.pdf'), 'pas un PDF')
  e = await lancer()
  await e.appeler('fiche.ecrire', FICHE)
  await e.appeler('candidatures.ecrire', { candidatures: FICHES() })
  // Deux photos du recto et du verso d'une carte imaginaire, prises par l'application même.
  for (const cote of ['recto', 'verso']) {
    const octets = await e.accueil.evaluate(async (c) => {
      const t = new OffscreenCanvas(2400, 1520), d = t.getContext('2d'), p = d.createImageData(2400, 1520)
      for (let i = 0; i < p.data.length; i++) p.data[i] = i % 4 === 3 ? 255 : 170 + ((i * 7919) % 71)
      d.putImageData(p, 0, 0)
      d.font = 'bold 160px sans-serif'
      d.fillText(`Carte, ${c}`, 200, 400)
      return [...new Uint8Array(await (await t.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer())]
    }, cote)
    writeFileSync(f(`${cote}.jpg`), Uint8Array.from(octets))
  }
})
after(async () => { assert.deepEqual(e.erreurs.filter((x) => !/faux\.pdf/.test(x)), []); await e.fermer() })

const nouveau = async (params = {}) => { w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'pdf', { nouveau: 1, ...params })); await w.waitForSelector('body[data-pret]') }
const combien = (n) => w.waitForFunction((x) => document.querySelectorAll('.pd-vignette').length === x, n)
const ajouter = async (noms, n) => { const [c] = await Promise.all([w.waitForEvent('filechooser'), w.click('.at-formulaire [data-faire=ajouter]')]); await c.setFiles(noms.map(f)); if (n !== undefined) await combien(n) }
const message = async (texte) => { await w.waitForSelector(`.et-message--ouvert:has-text("${texte}")`, { timeout: 30000 }) }
const etiquettes = () => w.$$eval('.pd-page__tete span', (l) => l.map((x) => x.textContent.split(' · ')[1]))
/** Enregistre en PDF sous ce nom, et rend le fichier relu : le document, et le texte de chaque page. */
async function sortir(nom) {
  await w.fill('#nom-pdf', nom)
  await w.evaluate(() => document.querySelector('.et-message--ouvert')?.classList.remove('et-message--ouvert')) // celui du PDF d'avant
  await w.click('#b-pdf')
  await message(`${nom}.pdf est rangé`)
  const octets = readFileSync(e.chemin('PDF', `${nom}.pdf`)), doc = await PDFDocument.load(octets, { updateMetadata: false })
  const textes = await w.evaluate(async (o) => {
    const { ouvrir } = await import('./moteur.js'), d = await ouvrir(Uint8Array.fromBase64(o)), r = []
    for (let i = 1; i <= d.numPages; i++) r.push((await (await d.getPage(i)).getTextContent()).items.map((x) => x.str).join('').replace(/\s+/g, ' '))
    return r
  }, octets.toString('base64'))
  return { octets, doc, textes }
}
const clicSur = async (page, x, y) => {
  const c = w.locator('.pd-page').nth(page).locator('.pd-cadre')
  await c.evaluate((n, v) => { const s = document.getElementById('scene'), r = n.getBoundingClientRect(); s.scrollTop += r.top + v * r.height - s.getBoundingClientRect().top - 300 }, y)
  const b = await c.boundingBox()
  await w.mouse.click(b.x + x * b.width, b.y + y * b.height)
}

test('réunir : des PDF et des photos deviennent des pages, dans l’ordre voulu', async () => {
  await nouveau()
  assert.ok(await w.isDisabled('#b-pdf'))
  await ajouter(['formulaire.pdf', 'lettre.pdf', 'paysage.pdf', 'recto.jpg'], 5)
  assert.equal(await w.inputValue('#nom-pdf'), 'formulaire', 'le nom du premier fichier')
  await w.locator('.pd-vignette').nth(2).dragTo(w.locator('.pd-vignette').nth(0), { targetPosition: { x: 5, y: 60 } })
  await w.waitForFunction(() => /lettre/.test(document.querySelector('.pd-page__tete span').textContent))
  assert.deepEqual(await etiquettes(), ['lettre', 'formulaire', 'formulaire', 'paysage', 'recto'])
  await w.locator('.pd-vignette').nth(3).click()
  await w.click('[data-faire=droite]')
  await w.waitForFunction(() => document.querySelectorAll('.pd-vignette')[3].querySelector('.pd-cadre').dataset.tour === '90')
  await e.quand(() => existsSync(e.chemin('PDF', 'formulaire.json')), 'l’enregistrement tout seul')
})

test('remplir, écrire, signer : tout se retrouve dans le PDF, et plus rien ne s’y modifie', async () => {
  const champs = w.locator('.annotationLayer .textWidgetAnnotation input')
  await champs.nth(0).fill('MARTIN Zoé, œuvres & Cie (12 €)')
  await w.locator('.annotationLayer .checkBox input').check()
  await w.locator('.annotationLayer .radioButton input').nth(1).check()
  await w.locator('.annotationLayer select').selectOption('3 mois')
  await w.click('[data-outil=texte]')
  await clicSur(1, 0.15, 0.7)
  await w.keyboard.type('Fait à Lyon : العربية, Łódź')
  await w.keyboard.press('Escape')
  await w.click('[data-outil=signature]')
  const b = await w.locator('.pd-signer canvas').boundingBox()
  await w.mouse.move(b.x + 80, b.y + 120)
  await w.mouse.down()
  for (let i = 0; i < 20; i++) await w.mouse.move(b.x + 80 + i * 12, b.y + 120 + 40 * Math.sin(i / 2))
  await w.mouse.up()
  await w.click('#pd-prendre-signature')
  await w.waitForSelector('[data-outil=signature][aria-pressed=true]')
  await clicSur(1, 0.7, 0.8)
  await w.waitForSelector('.pd-page .pd-pose--signature')
  const { doc, textes } = await sortir('Convention')
  assert.deepEqual(doc.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight()), p.getRotation().angle]), [[595, 842, 0], [595, 842, 0], [595, 842, 0], [842, 595, 90], [842, 595, 0]])
  assert.equal(doc.catalog.lookup(PDFName.of('AcroForm')), undefined, 'les réponses sont figées')
  assert.match(textes[0], /Une lettre inventée/)
  for (const t of ['MARTIN Zoé, œuvres & Cie (12 €)', '3 mois', 'Fait à Lyon', 'Łódź']) assert.ok(textes[1].includes(t), `${t} dans « ${textes[1]} »`)
  assert.ok((await e.appeler('fiche.lire')).signature.trait, 'la signature reste dans la fiche')
})

test('un formulaire qui laisse le lecteur dessiner : les réponses sont là quand même', async () => {
  await w.close()
  await nouveau()
  await ajouter(['demander.pdf'], 2)
  await w.locator('.annotationLayer .textWidgetAnnotation input').nth(0).fill('Łukasz')
  await w.locator('.annotationLayer .textWidgetAnnotation input').nth(1).fill('Fabrique du Rhône')
  const { doc, textes } = await sortir('Demandé')
  assert.equal(doc.catalog.lookup(PDFName.of('AcroForm')), undefined)
  assert.match(textes[0], /Łukasz/)
  assert.match(textes[0], /Fabrique du Rhône/)
  await w.close()
})

test('annuler, rétablir : une page, une réponse, un geste à la fois ; rouvert, tout est là', async () => {
  await nouveau()
  await ajouter(['formulaire.pdf'], 2)
  const champ = () => w.locator('.annotationLayer .textWidgetAnnotation input').nth(0)
  await champ().fill('Une réponse')
  await w.locator('.pd-vignette').nth(1).focus()
  await w.keyboard.press('Delete')
  await combien(1)
  await w.keyboard.press('Control+z')
  await combien(2)
  assert.equal(await champ().inputValue(), 'Une réponse')
  await w.keyboard.press('Control+z')
  await w.waitForFunction(() => document.querySelector('.annotationLayer .textWidgetAnnotation input')?.value === '')
  await w.keyboard.press('Control+Shift+Z')
  await w.waitForFunction(() => document.querySelector('.annotationLayer .textWidgetAnnotation input')?.value === 'Une réponse')
  await w.fill('#nom-pdf', 'À reprendre')
  await w.waitForSelector('#etat:has-text("Enregistré")')
  await w.close()
  const { id } = (await e.appeler('documents.lister')).find((d) => d.titre === 'À reprendre')
  w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'pdf', { id }))
  await combien(2)
  await champ().waitFor()
  assert.equal(await champ().inputValue(), 'Une réponse')
  await w.close()
})

test('protégé, faux : c’est dit, et rien ne se casse', async () => {
  await nouveau()
  await ajouter(['faux.pdf'])
  await w.waitForSelector('.et-question:has-text("n’est ni un PDF, ni une image")')
  await w.click('.et-question [type=submit]')
  await ajouter(['protege.pdf'])
  await w.fill('.et-question [name=valeur]', 'faux')
  await w.keyboard.press('Enter')
  await w.waitForSelector('.et-question:has-text("Ce n’est pas le bon")')
  await w.fill('.et-question [name=valeur]', 'secret')
  await w.keyboard.press('Enter')
  await combien(1)
  const { octets, textes } = await sortir('Ouvert')
  assert.ok(!octets.includes('/Encrypt'))
  assert.match(textes[0], /Une page sous mot de passe/)
})

test('un fichier qui n’en finit pas : le moteur se coupe et repart, et on peut y renoncer', async () => {
  const avant = w // l'essai suivant s'en sert encore
  await nouveau()
  const vu = await w.evaluate(async () => {
    const { Moteur, moteur, ouvrir } = await import('./moteur.js'), jamais = () => new Promise(() => {}), avant = moteur()
    const [code, voisin] = await Promise.all([avant.borner(jamais, 100).catch((x) => x.code), avant.borner(jamais).catch((x) => x.code)])
    const seul = new Moteur()
    seul.couper()
    return { code, voisin, neuf: moteur() !== avant, garde: moteur() === moteur(), marche: typeof ouvrir }
  })
  assert.deepEqual(vu, { code: 'muet', voisin: 'muet', neuf: true, garde: true, marche: 'function' }, 'celui qu’il bloquait le sait aussi')
  const demander = (rang) => w.evaluate(async (n) => { const { renoncable } = await import('../../commun/dialogue.js'); window[`r${n}`] = 'attend'; renoncable((abandon) => new Promise((ok) => { abandon.then(() => ok('renoncé')); window[`finir${n}`] = () => ok('lu') }), { titre: `Long ${n}`, texte: 'x', apres: 50 }).then((r) => { window[`r${n}`] = r }) }, rang)
  await demander(1)
  await w.click('.et-question:has-text("Long 1") .et-question__choix [data-non]')
  await w.waitForFunction(() => window.r1 === 'renoncé')
  // Il finit pendant qu'on demande : la fenêtre se ferme d'elle-même.
  await demander(2)
  await w.waitForSelector('.et-question:has-text("Long 2")')
  await w.evaluate(() => window.finir2())
  await w.waitForFunction(() => window.r2 === 'lu' && !document.querySelector('.et-question'))
  await w.close()
  w = avant
})

test('une carte sur une feuille, marquée pour une seule entreprise, sous la limite d’un site', async () => {
  await ajouter(['recto.jpg', 'verso.jpg'], 3)
  await w.locator('.pd-vignette').nth(1).click()
  await w.locator('.pd-vignette').nth(2).click({ modifiers: ['Shift'] })
  await w.click('[data-faire=planche]')
  await combien(2)
  await message('sur une même feuille')
  await w.click('summary:has-text("Filigrane")')
  await w.click('[data-faire=filigrane-choisies]')
  await w.fill('#f-texte', 'Copie réservée à la Fabrique du Rhône')
  const entier = await sortir('Carte marquée')
  assert.deepEqual(entier.textes.map((t) => /Fabrique/.test(t)), [false, false], 'fondu : le filigrane est dans l’image, pas du texte qu’on efface')
  assert.match(entier.textes[0], /Une page sous mot de passe/, 'les autres pages restent du texte')
  await w.click('#f-fondre')
  assert.match((await sortir('Carte marquée')).textes[1], /Copie réservée à la Fabrique/)
  await w.fill('#f-texte', '')
  const lourd = await sortir('Carte'), avant = lourd.octets.length
  assert.ok(avant > 1.2e6, `${avant}`)
  await w.click('summary:has-text("Taille du fichier")')
  await w.selectOption('#limite', '1')
  const leger = await sortir('Carte')
  assert.ok(leger.octets.length <= 1e6, `${leger.octets.length}`)
  assert.equal(leger.doc.getPageCount(), 2)
  await w.close()
})

test('d’une candidature au dossier envoyé : la lettre et le CV sont déjà cochés', async () => {
  const L = courrier(), { id } = await e.appeler('documents.creer', 'courriers', { ...resumeCourrier(L), donnees: L, candidature: 'a' })
  const c = await e.appeler('documents.creer', 'cv', { titre: 'Stage', donnees: { nom: 'Stage', base: 'stage', cv: cv() } })
  const enPdf = async (outil, d, avant) => { const x = await e.ouvrant(() => e.appeler('documents.ouvrir', outil, { id: d })); await x.waitForSelector('#sheet *'); await avant?.(x); await x.click('.at-barre [data-faire=pdf]'); await x.waitForSelector('.et-message--ouvert:has-text("est rangé")'); await x.close() }
  await enPdf('courriers', id)
  await enPdf('cv', c.id)
  await e.aller('candidatures/a')
  w = await e.ouvrant(() => e.accueil.click('[data-faire=reunir]'))
  await w.waitForSelector('.et-prendre[open]')
  assert.equal(await w.textContent('#pd-ok'), 'Ajouter 2 documents')
  await w.click('#pd-ok')
  await combien(2)
  const nom = 'Candidature - Camille MARTIN - Fabrique du Rhône'
  assert.equal(await w.inputValue('#nom-pdf'), nom)
  const { textes } = await sortir(nom)
  assert.match(textes[0], /Votre atelier répare/)
  assert.match(textes[1], /Réseaux/)
  await w.click('.et-message--ouvert button:has-text("Noter l’envoi")')
  await message('Envoi noté')
  await e.accueil.waitForSelector(`.ca-joints .et-ligne:has-text("${nom}")`)
  assert.match((await e.appeler('candidatures.lire')).candidatures.find((x) => x.id === 'a').historique.at(-1).texte, /Dossier envoyé/)
  // La lettre change : le dossier le dit, et prend la nouvelle.
  await enPdf('courriers', id, (x) => x.fill('[data-k=corps]', 'Un texte tout neuf.'))
  await w.click('[data-faire=mettre-a-jour]')
  await message('est à jour')
  assert.match((await sortir(nom)).textes[0], /Un texte tout neuf/)
  await w.close()
})

test('un PDF donné à Établi s’ouvre ici ; regardé seulement, il ne laisse rien', async () => {
  const avant = readdirSync(e.chemin('PDF', '.sources')).length
  w = await e.ouvrant(() => e.appeler('pdf.ouvrir', [f('lettre.pdf'), f('paysage.pdf')]))
  await combien(2)
  await w.close()
  assert.equal(readdirSync(e.chemin('PDF', '.sources')).length, avant)
  assert.equal((await e.appeler('documents.lister')).filter((d) => d.titre === 'lettre').length, 0)
})

test('un calque masqué le reste : réuni à d’autres, sorti de son mot de passe, ou son filigrane fondu', async () => {
  /** Combien de points rouges montre chaque page : le calque masqué est un grand carré rouge. */
  const rouges = async (nom) => {
    const { octets } = await sortir(nom)
    return w.evaluate(async (o) => {
      const { dessiner, mesure, ouvrir } = await import('./moteur.js'), d = await ouvrir(Uint8Array.fromBase64(o)), r = []
      for (let n = 0; n < d.numPages; n++) {
        const t = new OffscreenCanvas(1, 1)
        await dessiner((await mesure(d, n)).page, t, 300).promise
        const p = t.getContext('2d').getImageData(0, 0, t.width, t.height).data
        let rouge = 0, bleu = 0
        for (let i = 0; i < p.length; i += 4) { if (p[i] > 200 && p[i + 1] < 70 && p[i + 2] < 70) rouge++; if (p[i] < 70 && p[i + 1] < 70 && p[i + 2] > 200) bleu++ }
        r.push([rouge, bleu > 500])
      }
      return r
    }, octets.toString('base64'))
  }
  await nouveau()
  await ajouter(['calque.pdf'], 1)
  await ajouter(['calque protege.pdf'])
  await w.fill('.et-question [name=valeur]', 'secret')
  await w.keyboard.press('Enter')
  await combien(2)
  assert.deepEqual(await rouges('Calques'), [[0, true], [0, true]])
  await w.locator('.pd-vignette').nth(0).click()
  await w.click('summary:has-text("Filigrane")')
  await w.click('[data-faire=filigrane-choisies]')
  await w.fill('#f-texte', 'Copie')
  assert.deepEqual(await rouges('Calques fondus'), [[0, true], [0, true]], 'une page en image, l’autre telle quelle')
  await w.close()
})
