import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { FICHE, FICHES } from '../exemples.mjs'
import { lancer, lirePdf, surFeuille } from './lancer.mjs'

let e
before(async () => {
  e = await lancer()
  await e.appeler('fiche.ecrire', FICHE)
  await e.appeler('candidatures.ecrire', { candidatures: FICHES() })
})
after(async () => { await e.fermer(); assert.deepEqual(e.erreurs, []) })

test('un courrier part d’une candidature : l’adresse est déjà là, au bon endroit', async () => {
  await e.aller('candidatures/a')
  const w = await e.ouvrant(() => e.accueil.click('.ca-fiche [data-faire=ecrire]'))
  await w.waitForSelector('.dest.win')
  assert.equal(await w.inputValue('[data-k=dst_org]'), 'Fabrique du Rhône')
  assert.equal(await w.inputValue('[data-k=exp_nom]'), 'Camille MARTIN')
  assert.match(await w.textContent('.dest.win'), /Jeanne DURANDFabrique du RhôneDirectrice technique3 quai de l’Atelier69100 VILLEURBANNE/)
  const adresse = await surFeuille(w, '.dest.win')
  assert.deepEqual([adresse.x, adresse.y], [110, 52], 'dans la fenêtre de l’enveloppe')
  assert.ok(adresse.y + adresse.h < 79)
  const plis = await w.$$eval('.fold', (l) => { const f = document.getElementById('sheet').getBoundingClientRect(); return l.map((x) => Math.round(((x.getBoundingClientRect().top - f.top) * 210) / f.width)) })
  assert.deepEqual(plis, [99, 99, 198, 198])
  assert.match(await w.textContent('#civilite'), /Madame/)
})

test('la civilité entraîne la formule d’appel ; un modèle remplit le texte', async () => {
  const w = await e.fenetre('etabli://app/outils/courriers/')
  await w.fill('[data-k=dst_attn]', 'Madame Jeanne DURAND')
  assert.match(await w.textContent('.appel'), /^Madame,$/)
  assert.match(await w.textContent('.pol'), /agréer, Madame,/)
  await w.click('summary:has-text("Modèles")')
  await w.click('[data-faire=modele]:has-text("Lettre de motivation : stage")')
  await w.waitForFunction(() => /Fabrique du Rhône/.test(document.querySelector('.corps').textContent))
  await w.fill('[data-k=corps]', 'Votre atelier me plaît : je voudrais y apprendre.\n\nDeuxième paragraphe.')
  await w.fill('[data-k=objet]', 'Demande de stage')
  await e.quand(() => existsSync(e.chemin('Courriers', 'Lettre de motivation - Camille MARTIN - Fabrique du Rhône.json')), 'l’enregistrement tout seul')
})

test('le PDF est rangé à son nom, gardé, et l’envoi se note dans la fiche', async () => {
  const w = await e.fenetre('etabli://app/outils/courriers/')
  await w.click('.at-barre [data-faire=pdf]')
  await w.click('.et-message--ouvert button:has-text("Noter l’envoi")')
  await w.waitForSelector('.et-message--ouvert:has-text("Envoi noté")')
  const { pages, taille, titre } = lirePdf(readFileSync(e.chemin('Courriers', 'Lettre de motivation - Camille MARTIN - Fabrique du Rhône.pdf')))
  assert.deepEqual([pages, taille, titre], [1, [595, 842], true])
  const { candidatures } = await e.appeler('candidatures.lire')
  assert.match(candidatures.find((c) => c.id === 'a').historique.at(-1).texte, /Lettre de motivation - Camille MARTIN - Fabrique du Rhône\.pdf/)
  await e.accueil.waitForSelector('.ca-histoire li:has-text("Courrier envoyé")')
})

test('ce qui vient d’être tapé est enregistré, même si on ferme aussitôt', async () => {
  const w = await e.fenetre('etabli://app/outils/courriers/')
  await w.fill('[data-k=corps]', 'Dernière phrase, juste avant de fermer.')
  await Promise.all([w.waitForEvent('close'), w.evaluate(() => window.etabli.appeler('fenetre.fermer'))])
  const [d] = (await e.appeler('documents.lister')).filter((x) => x.outil === 'courriers')
  assert.equal((await e.appeler('documents.lire', d.id)).donnees.corps, 'Dernière phrase, juste avant de fermer.')
})

test('repartir d’un courrier garde le texte, pas le destinataire', async () => {
  await e.aller('documents')
  await e.accueil.click('[data-vue=liste]') // une ligne par document, pour cet essai et les suivants
  await e.accueil.click('.et-ligne summary')
  const w = await e.ouvrant(() => e.accueil.click('[data-faire=repartir]'))
  await w.waitForSelector('.corps')
  assert.equal(await w.inputValue('[data-k=dst_org]'), '')
  assert.equal(await w.textContent('.corps'), 'Dernière phrase, juste avant de fermer.')
  assert.ok(await w.isVisible('#adresse'), 'il manque l’adresse : c’est dit')
  await w.click('[data-faire=carnet]')
  await w.fill('#chercher', 'pentes')
  await w.click('#carnet [data-faire=prendre]')
  await w.waitForFunction(() => document.querySelector('[data-k=dst_org]').value === 'Atelier des Pentes')
  await w.waitForSelector('#etat:has-text("Enregistré")')
  await w.close()
  assert.equal((await e.appeler('documents.lister')).filter((d) => d.outil === 'courriers').length, 2)
})

test('le correcteur souligne une faute, hors connexion', async () => {
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'courriers', { nouveau: 1 }))
  await w.waitForSelector('#ltr > *')
  await e.app.evaluate(({ webContents, session }) => {
    globalThis.mots = []
    globalThis.telechargements = 0
    session.defaultSession.on('spellcheck-dictionary-download-begin', () => { globalThis.telechargements++ })
    for (const wc of webContents.getAllWebContents()) wc.on('context-menu', (_e, p) => { globalThis.mots.push(p.misspelledWord) })
  })
  await w.click('[data-k=corps]')
  await w.keyboard.type('contennt élève ', { delay: 20 })
  const place = await w.evaluate(() => { const r = document.querySelector('[data-k=corps]').getBoundingClientRect(); return { x: r.left, y: r.top + 20 } })
  const motA = async (x) => { await w.mouse.click(place.x + x, place.y, { button: 'right' }); await w.waitForTimeout(150); await w.keyboard.press('Escape'); return e.app.evaluate(() => globalThis.mots.at(-1)) }
  await e.quand(async () => (await motA(30)) === 'contennt', 'la faute')
  assert.equal(await motA(90), '', '« élève » est juste')
  assert.equal(await e.app.evaluate(() => globalThis.telechargements), 0)
  await w.close()
})

test('un texte trop long se voit, et s’ajuste à la page', async () => {
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'courriers', { nouveau: 1 }))
  await w.waitForSelector('#ltr > *')
  const phrase = 'Une phrase qui prend de la place sur la feuille, pour voir ce qui se passe quand elle déborde. '
  let texte = ''
  while (await w.textContent('#pages') === '1 page') { texte += `${phrase}\n\n`; await w.fill('[data-k=corps]', texte) }
  assert.ok(await w.isVisible('#deborde'))
  await w.click('[data-faire=ajuster]')
  assert.equal(await w.textContent('#pages'), '1 page')
  await w.waitForSelector('#etat:has-text("Enregistré")')
  await w.close()
})

test('un nouveau CV reprend la fiche, tient sur une page, et son PDF aussi', async () => {
  await e.aller('accueil')
  await e.accueil.click('[data-faire=nouveau-cv]')
  const w = await e.ouvrant(() => e.accueil.click('[data-base=stage]'))
  await w.waitForSelector('.cv-name')
  assert.match(await w.textContent('.cv-name'), /Camille MARTIN/)
  await w.fill('#nom-cv', 'Stage atelier')
  await w.fill('[data-lie="ident.titre"]', 'Réparatrice en formation')
  await w.click('[data-rubrique=langues] > summary')
  await w.click('[data-l=langues][data-faire=ajouter]')
  await w.keyboard.type('Espagnol')
  await w.waitForFunction(() => /Espagnol/.test(document.getElementById('sheet').textContent))
  assert.equal(await w.textContent('#pages'), 'Tient sur 1 page')
  await w.click('.at-barre [data-faire=pdf]')
  await w.click('.et-question button[type=submit]') // des passages restent entre crochets : c'est dit avant
  await w.waitForSelector('.et-message--ouvert:has-text("est rangé")')
  assert.deepEqual(lirePdf(readFileSync(e.chemin('CV', 'CV_Camille_MARTIN_Stage_atelier.pdf'))).pages, 1)
  await w.selectOption('#theme', 'bandeau')
  await w.waitForSelector('.sheet.t-bandeau')
  await w.waitForSelector('#etat:has-text("Enregistré")')
  await w.close()
})

test('le parcours canadien : le trou est trouvé, puis comblé', async () => {
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'cv', { nouveau: 1, base: 'canada' }))
  await w.waitForSelector('#parcours .et-note')
  await w.fill('[data-lie="pvt.debut"]', '01/2024')
  await w.click('[data-rubrique=exp] > summary')
  await w.click('[data-liste=exp] .cv-entree > summary b')
  await w.fill('[data-liste=exp] [data-champ=dates]', '01/2024 – 06/2024')
  await w.click('[data-faire=combler]')
  await w.waitForFunction(() => /Aucun trou/.test(document.getElementById('parcours').textContent))
  assert.ok(await w.isHidden('.cv-photo'))
  await w.close()
})

test('la recherche trouve un mot du texte, et l’ouvre', async () => {
  await e.aller('accueil')
  await e.accueil.fill('#q', 'juste avant fermer')
  await e.accueil.waitForSelector('#contenu .et-ligne:has-text("Fabrique du Rhône")')
  await e.accueil.fill('#q', 'zzz')
  await e.accueil.waitForSelector('text=Rien ne correspond')
})

test('en liste, Documents s’ouvre par dossier ; chaque genre est une liste, tous dossiers confondus', async () => {
  const w = e.accueil, dossiers = () => w.$$eval('.et-dossier', (l) => l.map((d) => [d.dataset.dossier, [...d.querySelectorAll('.et-ligne__texte b')].map((b) => b.textContent)]))
  await e.aller('documents')
  assert.deepEqual((await dossiers()).map(([n, l]) => [n, l.length]), [['Atelier des Pentes', 1], ['Fabrique du Rhône', 1], ['', 2]], 'le courrier d’une candidature est sous le nom de l’entreprise ; le reste, à la fin')
  // Ranger par le menu, dans un dossier neuf.
  const menu = async (ligne, faire) => { await w.click(`.et-ligne:has-text("${ligne}") summary`); await w.click(`.et-ligne:has-text("${ligne}") [data-faire=${faire}]`) }
  await menu('Stage atelier', 'ranger')
  await w.fill('.et-question [name=valeur]', 'Chorale')
  await w.click('.et-question [type=submit]')
  await w.waitForSelector('.et-dossier[data-dossier="Chorale"] .et-ligne:has-text("Stage atelier")')
  // Un nom qui existe, à la casse près, est le même dossier ; un clic sur le sien suffit aussi.
  await menu('Atelier des Pentes', 'ranger')
  await w.fill('.et-question [name=valeur]', 'chorale')
  await w.click('.et-question [type=submit]')
  await e.quand(async () => (await dossiers()).find(([n]) => n === 'Chorale')?.[1].length === 2, 'le deuxième document de Chorale')
  // Glisser, à la souris ; puis revenir en arrière.
  await w.dragAndDrop('.et-dossier[data-dossier="Chorale"] .et-ligne:has-text("Atelier des Pentes")', '.et-dossier[data-dossier="Fabrique du Rhône"] summary')
  await e.quand(async () => (await dossiers()).find(([n]) => n === 'Fabrique du Rhône')?.[1].length === 2, 'le courrier glissé')
  await w.click('.et-message--ouvert button:has-text("Annuler")')
  await e.quand(async () => (await dossiers()).find(([n]) => n === 'Chorale')?.[1].length === 2, 'le retour')
  // Renommer le dossier d'une candidature : son prochain courrier ira au même endroit.
  await w.click('.et-dossier[data-dossier="Fabrique du Rhône"] [data-faire=renommer-dossier]')
  await w.fill('.et-question [name=valeur]', 'Stage de mai')
  await w.click('.et-question [type=submit]')
  await w.waitForSelector('.et-dossier[data-dossier="Stage de mai"]')
  const neuf = await e.appeler('documents.creer', 'courriers', { titre: 'Encore la Fabrique', donnees: {}, candidature: 'a' })
  await w.waitForSelector('.et-dossier[data-dossier="Stage de mai"] .et-ligne:has-text("Encore la Fabrique")')
  await e.appeler('documents.supprimer', neuf.id)
  // Replié, il le reste quand on revient ; une recherche le rouvre, le temps de trouver.
  await w.click('.et-dossier[data-dossier="Chorale"] summary b')
  await w.waitForSelector('.et-dossier[data-dossier="Chorale"]:not([open])')
  await e.aller('accueil')
  await e.aller('documents')
  await w.waitForSelector('.et-dossier[data-dossier="Chorale"]:not([open])')
  await w.fill('#dq', 'chorale atelier')
  await e.quand(async () => JSON.stringify(await dossiers()) === JSON.stringify([['Chorale', (await dossiers())[0][1]]]) && await w.isVisible('.et-dossier[data-dossier="Chorale"] .et-ligne'), 'la recherche, dans le dossier')
  await w.fill('#dq', '')
  // Un genre : une seule liste, avec le nom du dossier de chacun.
  await w.click('#choix [data-id=cv]')
  assert.equal(await w.locator('.et-dossier').count(), 0)
  assert.match(await w.textContent('.et-ligne:has-text("Stage atelier")'), /dans Chorale/)
  await w.click('#choix [data-id=tout]')
  const toutes = await w.locator('#liste .et-ligne').count()
  assert.equal(toutes, (await e.appeler('documents.lister')).length + (await e.appeler('fichiers.lister')).length)
  // Ranger ne change ni le document, ni sa date.
  const cv = (await e.appeler('documents.lister')).find((d) => d.titre === 'Stage atelier')
  assert.ok(!JSON.stringify(await e.appeler('documents.lire', cv.id)).includes('Chorale'))
  assert.equal(JSON.parse(readFileSync(e.chemin('dossiers.json'), 'utf8')).documents[cv.id], 'Chorale')
})

test('supprimer passe par une question, et par la corbeille', async () => {
  await e.aller('documents/cv')
  const avant = (await e.appeler('documents.lister')).length
  await e.accueil.click('.et-ligne:has-text("Stage atelier") summary')
  await e.accueil.click('.et-ligne:has-text("Stage atelier") [data-faire=supprimer]')
  await e.accueil.click('.et-question button[type=submit]')
  await e.accueil.waitForSelector('.et-message--ouvert:has-text("corbeille")')
  assert.equal((await e.appeler('documents.lister')).length, avant - 1)
  assert.ok(!existsSync(e.chemin('CV', 'CV_Camille_MARTIN_Stage_atelier.json')))
  assert.ok(readdirSync(e.chemin('.historique')).length > 0)
})
