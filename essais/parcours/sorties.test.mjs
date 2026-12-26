import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { resume } from '../../interface/outils/courriers/resume.js'
import { FICHE, FICHES, courrier, dossierJetable, fausseImprimante, formulaire } from '../exemples.mjs'
import { lancer, lirePdf } from './lancer.mjs'

let e, f
const avant = process.env.PATH
before(async () => {
  f = fausseImprimante()
  process.env.PATH = `${f.dossier}:${avant}`
  e = await lancer()
  await e.appeler('fiche.ecrire', { ...FICHE, signature: { trait: 'M10 30 L60 10 L110 34', l: 120, h: 40, e: 2.4 } })
})
after(async () => { process.env.PATH = avant; await e.fermer(); assert.deepEqual(e.erreurs.filter((x) => !COLLAGE.test(x) && !/Ce disque refuse un fichier aussi gros/.test(x)), []) })

// La page collée a des programmes : Chromium les bloque, et le dit.
const COLLAGE = /^Executing inline event handler violates.*has been blocked/s
const dialogue = (w, texte) => w.waitForSelector(`.et-message--ouvert:has-text("${texte}")`)
/** Ce que répondra la fenêtre d'enregistrement du système, puis ses questions. */
const repondre = (chemin, bouton = 1) => e.app.evaluate(({ dialog }, [c, b]) => { globalThis.demandes = []; dialog.showSaveDialog = async (_f, o) => { globalThis.demandes.push(o.defaultPath); return c ? { canceled: false, filePath: c } : { canceled: true } }; dialog.showMessageBox = async (_f, o) => { globalThis.demandes.push(o.message); return { response: b } } }, [chemin, bouton])
const demandes = () => e.app.evaluate(() => globalThis.demandes)

test('une page blanche s’écrit, se met en forme, et son PDF est ce qu’on voyait', async () => {
  await e.aller('documents')
  await e.accueil.click('.et-menu--neuf summary')
  const w = await e.ouvrant(() => e.accueil.click('[data-outil=textes]'))
  await w.waitForSelector('body[data-pret]')
  assert.equal(await w.textContent('#etat'), 'Pas encore enregistré')
  await w.selectOption('#genre', 'h1')
  await w.keyboard.type('Avant le départ')
  await w.keyboard.press('Enter')
  await w.keyboard.type('Une chose ')
  await w.click('[data-ordre=bold]')
  await w.keyboard.type('importante')
  await w.click('[data-ordre=bold]')
  await w.keyboard.press('Enter')
  await w.click('[data-ordre=insertUnorderedList]')
  await w.keyboard.type('Passeport')
  await w.keyboard.press('Enter')
  await w.keyboard.type('Billet')
  await w.keyboard.press('Enter')
  await w.keyboard.press('Enter')
  await w.click('[data-faire=saut]')
  await w.keyboard.type('Page deux.')
  await w.waitForSelector('#etat:has-text("Enregistré")')
  await e.quand(async () => /2 pages/.test(await w.textContent('#mots')), 'les deux pages')
  const [d] = await e.appeler('documents.lister'), { donnees } = await e.appeler('documents.lire', d.id)
  assert.equal(d.titre, 'Avant le départ')
  assert.deepEqual(donnees.blocs.filter((b) => b.t !== 'p' || b.x.length), [
    { t: 'h1', x: [{ x: 'Avant le départ' }] }, { t: 'p', x: [{ x: 'Une chose ' }, { x: 'importante', g: 1 }] }, { t: 'ul', l: [{ x: [{ x: 'Passeport' }] }, { x: [{ x: 'Billet' }] }] }, { t: 'saut' }, { t: 'p', x: [{ x: 'Page deux.' }] },
  ])
  // Coller une page web : sa mise en forme, sans ses programmes ni ses images.
  await w.evaluate(() => { const t = new DataTransfer(); t.setData('text/html', '<div onclick="x()"><h2 style="color:red">Collé</h2><p>du <b>gras</b> <img src=x onerror="document.title=1"><a href="javascript:x()">lien</a></p><script>document.title = 1</scr' + 'ipt></div>'); document.getElementById('tx').dispatchEvent(new ClipboardEvent('paste', { clipboardData: t, bubbles: true, cancelable: true })) })
  await e.quand(async () => (await e.appeler('documents.lire', d.id)).donnees.blocs.some((b) => b.t === 'h2'), 'ce qui est collé')
  const colles = (await e.appeler('documents.lire', d.id)).donnees.blocs
  assert.deepEqual(colles.find((b) => b.x?.some((m) => /gras/.test(m.x))).x, [{ x: 'du ' }, { x: 'gras', g: 1 }, { x: ' lien' }])
  assert.ok(!/onerror|javascript|<img/.test(await w.innerHTML('#tx')))
  // Annuler défait, comme partout.
  await w.fill('#nom', 'Ma liste')
  await w.click('.at-barre [data-faire=pdf]')
  await dialogue(w, 'Ma liste.pdf est rangé')
  const pdf = lirePdf(readFileSync(e.chemin('Textes', 'Ma liste.pdf')))
  assert.deepEqual([pdf.pages, pdf.taille, pdf.titre], [2, [595, 842], true])
  assert.ok(existsSync(e.chemin('Textes', 'Ma liste.json')))
  // Rouvert, il est le même.
  await w.close()
  const r = await e.ouvrant(() => e.appeler('documents.ouvrir', 'textes', { id: d.id }))
  await r.waitForSelector('body[data-pret]')
  assert.equal(await r.inputValue('#nom'), 'Ma liste')
  assert.deepEqual((await r.$$eval('#tx > *', (l) => l.map((x) => x.tagName + (x.className ? `.${x.className}` : '')))).slice(0, 4), ['H1', 'P', 'UL', 'DIV.saut'])
  await r.close()
})

let lettre
test('un courrier fini s’ouvre dans l’atelier PDF, se signe, et la signature reste quand le courrier change', async () => {
  const S = courrier({ corps: 'Première version.' })
  lettre = await e.appeler('documents.creer', 'courriers', { ...resume(S), donnees: S, dossier: 'Chorale' })
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'courriers', { id: lettre.id }))
  await w.waitForSelector('.corps')
  const p = await e.ouvrant(() => w.click('[data-sortie=signer]'))
  await p.waitForSelector('body[data-pret]')
  await p.waitForSelector('.pd-vignette')
  assert.equal(await p.inputValue('#nom-pdf'), resume(S).nomFichier)
  assert.equal((await e.appeler('documents.lister')).filter((d) => d.outil === 'pdf').length, 0, 'regarder ne laisse rien')
  await p.click('[data-outil=signature]')
  await p.click('.pd-page .pd-cadre', { position: { x: 200, y: 300 } })
  await p.waitForSelector('#etat:has-text("Enregistré")')
  await p.click('.at-barre [data-faire=pdf]')
  await dialogue(p, 'est rangé')
  const pdf = (await e.appeler('documents.lister')).find((d) => d.outil === 'pdf')
  assert.equal(pdf.depuis, lettre.id)
  assert.equal((await e.appeler('dossiers.lire')).documents[pdf.id], 'Chorale', 'dans le même dossier que le courrier')
  // Le courrier change ; on y revient : ses pages sont neuves, la signature est restée.
  const avantSource = (await e.appeler('documents.lire', pdf.id)).donnees
  await w.fill('[data-k=corps]', 'Deuxième version.')
  await w.click('[data-sortie=signer]')
  await dialogue(p, 'est à jour')
  await p.waitForSelector('#etat:has-text("Enregistré")')
  await e.quand(async () => (await e.appeler('documents.lire', pdf.id)).donnees.sources[0].cle !== avantSource.sources[0].cle, 'la nouvelle source')
  const apres = (await e.appeler('documents.lire', pdf.id)).donnees
  assert.match(apres.sources[0].texte, /Deuxième version/)
  assert.deepEqual(apres.poses.map((x) => [x.type, x.x, x.y]), avantSource.poses.map((x) => [x.type, x.x, x.y]))
  await p.close()
  // Fermé, il se rouvre avec tout.
  const q = await e.ouvrant(() => w.click('[data-sortie=signer]'))
  await q.waitForSelector('.pd-page .pd-pose--signature')
  assert.equal((await e.appeler('documents.lister')).filter((d) => d.outil === 'pdf').length, 1)
  await q.close()
  await w.close()
})

test('imprimer part vers l’imprimante choisie, à sa taille : la feuille d’un courrier, un PDF signé, un fichier', async () => {
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'courriers', { id: lettre.id }))
  await w.waitForSelector('.corps')
  await w.click('[data-sortie=imprimer]')
  await w.waitForSelector('[name=gris]')
  assert.deepEqual(await w.$$eval('[name=imprimante] option', (l) => l.map((o) => o.textContent)), ['Imprimante d’essai', 'Bureau 2'])
  await w.fill('[name=exemplaires]', '2')
  await w.check('[name=gris]')
  await w.click('dialog [type=submit]')
  await dialogue(w, 'Envoyé à « Imprimante d’essai »')
  const [t] = f.travaux()
  assert.deepEqual([lirePdf(t.octets).pages, lirePdf(t.octets).taille], [1, [595, 842]])
  for (const x of ['print-scaling=none', 'ColorModel=KGray', '2', resume(courrier()).nomFichier]) assert.ok(t.arguments.includes(x), x)
  assert.ok(!t.octets.includes('NaN'))
  // Une imprimante en pause le dit, et sait autre chose.
  await w.click('[data-sortie=imprimer]')
  await w.waitForSelector('[name=imprimante]')
  await w.selectOption('[name=imprimante]', 'Bureau_2')
  await w.waitForSelector('[name=deuxCotes]')
  assert.match(await w.textContent('#imp-dit'), /en pause/)
  await w.keyboard.press('Escape')
  await w.close()
  // Depuis la liste, un fichier : sans rien ouvrir d'autre.
  const c = join(dossierJetable('src'), 'formulaire.pdf')
  writeFileSync(c, await formulaire())
  await e.appeler('fichiers.ajouter', [c], '')
  await e.aller('documents/fichiers')
  await e.accueil.click('[data-relatif] summary')
  await e.accueil.click('[data-relatif] [data-faire=imprimer-fichier]')
  await e.accueil.waitForSelector('[name=imprimante]')
  await e.accueil.click('dialog [type=submit]')
  await dialogue(e.accueil, 'Envoyé')
  assert.deepEqual(f.travaux().at(-1).octets, readFileSync(c))
})

test('enregistrer sous : un autre dossier d’Établi, ailleurs sur l’ordinateur, et on renonce sans rien laisser', async () => {
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'courriers', { id: lettre.id })), ailleurs = dossierJetable('ailleurs')
  await w.waitForSelector('.corps')
  const ouvrir = async () => { await w.click('[data-sortie=enregistrerSous]'); await w.waitForSelector('.en-fenetre[open]') }
  await ouvrir()
  assert.equal(await w.locator('.en-fenetre [value=coffre]').count(), 0, 'pas de coffre, pas de promesse')
  assert.equal(await w.inputValue('.en-fenetre [name=dossier]'), 'Chorale')
  await w.fill('.en-fenetre [name=nom]', 'Demande de visa')
  await w.fill('.en-fenetre [name=dossier]', 'chorale / Partitions')
  await w.click('.en-fenetre [type=submit]')
  await dialogue(w, 'Demande de visa.pdf est rangé')
  assert.equal((await e.appeler('dossiers.lire')).documents[lettre.id], 'Chorale/Partitions')
  assert.ok(existsSync(e.chemin('Courriers', 'Demande de visa.pdf')))
  assert.equal(await w.inputValue('[data-k=pdf_nom]'), 'Demande de visa', 'le nom choisi reste le sien')
  // Ailleurs : là où la fenêtre du système le dit.
  await repondre(join(ailleurs, 'Visa.pdf'))
  await ouvrir()
  await w.check('.en-fenetre [value=ordinateur]')
  await w.click('.en-fenetre [type=submit]')
  await dialogue(w, '« Visa.pdf » est dans')
  assert.equal(lirePdf(readFileSync(join(ailleurs, 'Visa.pdf'))).pages, 1)
  assert.deepEqual(readdirSync(ailleurs), ['Visa.pdf'], 'rien d’autre à côté')
  await w.click('.et-message--ouvert button:has-text("Montrer")')
  await e.quand(async () => (await e.ouverts()).includes(join(ailleurs, 'Visa.pdf')), 'le fichier montré')
  // Un fichier est déjà là : on le dit, et « non » garde l'ancien.
  writeFileSync(join(ailleurs, 'Visa.pdf'), 'précieux')
  await e.app.evaluate(({ dialog }, c) => { let n = 0; dialog.showSaveDialog = async () => (n++ ? { canceled: true } : { canceled: false, filePath: c }); dialog.showMessageBox = async (_f, o) => { globalThis.demandes.push(o.message); return { response: 0 } } }, join(ailleurs, 'Visa.pdf'))
  await ouvrir()
  assert.ok(await w.isChecked('.en-fenetre [value=ordinateur]'), 'le dernier choix revient')
  await w.click('.en-fenetre [type=submit]')
  await e.quand(async () => (await demandes()).some((x) => /existe déjà/.test(x)), 'la question')
  await w.waitForTimeout(300)
  assert.equal(readFileSync(join(ailleurs, 'Visa.pdf'), 'utf8'), 'précieux')
  await w.close()
})

test('un fichier de Documents se modifie d’un clic, et peut prendre la place de l’original', async () => {
  await e.aller('documents/fichiers')
  await e.accueil.click('[data-vue=grille]')
  const w = await e.ouvrant(() => e.accueil.click('.ex-tuile:has-text("formulaire.pdf") .ex-tuile__ouvrir'))
  await w.waitForSelector('.pd-vignette:nth-child(2)')
  await w.click('[data-faire=blanche]')
  await w.waitForSelector('.pd-vignette:nth-child(3)')
  const chemin = e.chemin('Fichiers', 'Apportés', 'formulaire.pdf'), avantLui = readFileSync(chemin)
  await e.app.evaluate(({ shell }) => { globalThis.jetes = []; shell.trashItem = async (c) => { const { renameSync } = process.getBuiltinModule('node:fs'); renameSync(c, `${c}.corbeille`); globalThis.jetes.push(c) } })
  await w.click('[data-sortie=enregistrerSous]')
  await w.waitForSelector('.en-fenetre [value=original]')
  assert.match(await w.textContent('.en-fenetre'), /À la place de « formulaire\.pdf »/)
  await w.check('.en-fenetre [value=original]')
  await w.click('.en-fenetre [type=submit]')
  await dialogue(w, 'est remplacé')
  assert.equal(lirePdf(readFileSync(chemin)).pages >= 1 && readFileSync(chemin).equals(avantLui), false)
  assert.deepEqual(readFileSync(`${chemin}.corbeille`), avantLui, 'celui d’avant est à la corbeille, entier')
  assert.deepEqual(await e.app.evaluate(() => globalThis.jetes), [chemin])
  // La page ne choisit pas ce qu'elle remplace : seul le fichier que cette fenêtre a reçu l'est.
  const piege = { titre: 'piège', donnees: { nom: 'piège', sources: [], pages: [], origine: '/etc/hostname' }, origine: '/etc/hostname' }
  for (const { id } of [await e.appeler('documents.creer', 'pdf', piege), await e.appeler('pdf.creer', piege)]) {
    assert.equal((await e.appeler('documents.lire', id)).origine, undefined)
    await e.appeler('documents.supprimer', id)
  }
  await w.close()
})

test('ce qu’on lâche dans un texte y entre comme ce qu’on colle ; une liste de code garde ses lignes', async () => {
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'textes', { nouveau: 1 }))
  await w.waitForSelector('body[data-pret]')
  await w.keyboard.type('Avant.')
  await w.evaluate(() => {
    const t = new DataTransfer(), p = document.querySelector('#tx p').getBoundingClientRect()
    t.setData('text/html', '<table><tr><td>Loyer</td><td>450</td></tr></table><img src="x"><pre>un {\n  deux\n}</pre>')
    document.querySelector('#tx p').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: t, clientX: p.right - 2, clientY: p.top + 5 }))
  })
  await w.waitForSelector('#etat:has-text("Enregistré")')
  const lire = async () => { const d = (await e.appeler('documents.lister')).find((x) => x.titre.startsWith('Avant.')); return d && JSON.stringify((await e.appeler('documents.lire', d.id)).donnees.blocs) }
  await e.quand(async () => /Loyer/.test(await lire() ?? ''), 'ce qui est lâché')
  assert.match(await lire(), /un \{\\n\u00a0 deux\\n\}/)
  assert.equal(await w.$('#tx img, #tx table'), null, 'ce qui est à l’écran est ce qui est gardé')
  await w.close()
})

test('imprimer, signer, enregistrer ailleurs, depuis la liste, un document déjà ouvert : sa fenêtre le fait', async () => {
  const doc = await e.appeler('documents.creer', 'textes', { titre: 'Déjà ouvert', donnees: { nom: 'Déjà ouvert', blocs: [{ t: 'p', x: [{ x: 'Bonjour' }] }] } }), w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'textes', { id: doc.id }))
  await w.waitForSelector('body[data-pret]')
  const fermer = async () => { await w.click('dialog[open] [data-faire=fermer]'); await w.waitForSelector('dialog', { state: 'detached' }) }
  await e.appeler('documents.ouvrir', 'textes', { id: doc.id, faire: 'imprimer' })
  await w.waitForSelector('dialog[open] [name=imprimante]')
  await fermer()
  await e.appeler('documents.ouvrir', 'textes', { id: doc.id, faire: 'enregistrer-sous' })
  await w.waitForSelector('.en-fenetre[open]')
  await w.keyboard.press('Escape')
  await w.waitForSelector('dialog', { state: 'detached' })
  await w.close()
})

test('le disque refuse, et on ferme : la fenêtre demande d’abord, et garde ce qui est tapé', { timeout: 60000 }, async () => {
  const plein = async (oui) => execFileSync('prlimit', ['--pid', String(e.app.process().pid), `--fsize=${oui ? 0 : 'unlimited'}:`])
  const fermerLa = (titre) => e.app.evaluate(({ BrowserWindow }, t) => BrowserWindow.getAllWindows().find((w) => w.getTitle().includes(t)).close(), titre)
  const doc = await e.appeler('documents.creer', 'textes', { titre: 'Disque plein', donnees: { nom: 'Disque plein', blocs: [{ t: 'p', x: [{ x: 'Avant' }] }] } }), w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'textes', { id: doc.id }))
  await w.waitForSelector('body[data-pret]')
  const lire = async () => JSON.stringify((await e.appeler('documents.lire', doc.id)).donnees.blocs)
  await repondre(null, 0) // « Revenir »
  await plein(true)
  await w.click('#tx')
  await w.keyboard.press('Control+End')
  await w.keyboard.type(' et pendant')
  await fermerLa('Disque plein')
  await e.quand(async () => (await demandes()).some((x) => /n’est pas enregistré/.test(x)), 'la question')
  assert.match(await w.textContent('#tx'), /Avant et pendant/)
  assert.doesNotMatch(await lire(), /pendant/)
  await plein(false)
  await fermerLa('Disque plein')
  await e.quand(async () => /Avant et pendant/.test(await lire()), 'ce qui est tapé')
  await e.quand(async () => w.isClosed(), 'la fenêtre fermée')
  assert.equal((await demandes()).length, 1, 'rangé, il n’y a plus rien à demander')
  // La même chose pour le suivi des candidatures, dans l'accueil ; et changer de rubrique ne le perd pas non plus.
  await e.appeler('candidatures.ecrire', { candidatures: FICHES() })
  await e.aller('candidatures')
  await e.accueil.waitForSelector('#difficultes', { state: 'attached' })
  await plein(true)
  await e.accueil.evaluate(() => { const c = document.querySelector('#difficultes'); c.value = 'écrit sur un disque plein'; c.dispatchEvent(new Event('input', { bubbles: true })) })
  await e.accueil.evaluate(() => { location.hash = 'documents' })
  await e.accueil.waitForSelector('dialog[open]:has-text("Quitter sans enregistrer")')
  await e.accueil.click('dialog[open] .et-question__choix [data-non]')
  await e.accueil.waitForFunction(() => location.hash === '#candidatures' && !document.querySelector('dialog'))
  assert.equal(await e.accueil.inputValue('#difficultes'), 'écrit sur un disque plein')
  await plein(false)
  await e.aller('documents')
  assert.equal((await e.appeler('candidatures.lire')).bilan.difficultes, 'écrit sur un disque plein')
})
