import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { PDFDocument, PDFName } from '../../interface/moteur-pdf/pdf-lib.min.mjs'
import { dessiner } from '../../interface/outils/cv/qr.js'
import { dossierJetable, formulaire, pages } from '../exemples.mjs'
import { coffreDe, creer } from './coffre.mjs'
import { lancer, lirePdf } from './lancer.mjs'

// Le coffre, dans la vraie application : ce qu'il montre, ce qu'il cache, et ce qui reste quand il se verrouille.
// Le coût d'un essai de phrase est abaissé ici, sauf pour le premier essai : c'est un réglage que l'application livrée ignore.

const tous = (d) => readdirSync(d).flatMap((n) => { const c = join(d, n), s = lstatSync(c); return s.isDirectory() ? tous(c) : s.isFile() ? [c] : [] })
const vivant = (pid) => { try { process.kill(pid, 0); return !/^State:\s+Z/m.test(readFileSync(`/proc/${pid}/status`, 'utf8')) } catch { return false } }

test('créer un coffre au vrai coût, vérifier la feuille, y mettre ses papiers, les relire', { timeout: 180000 }, async (t) => {
  const travail = process.env.ETABLI_COFFRE_TRAVAIL
  delete process.env.ETABLI_COFFRE_TRAVAIL
  const e = await lancer(), c = await coffreDe(e)
  process.env.ETABLI_COFFRE_TRAVAIL = travail
  t.after(() => e.fermer())
  const { phrase, mots } = await creer(c)
  // La feuille se vérifie : un mot faux ne passe pas.
  const rangs = await c.dans('[...document.querySelectorAll("form .as-champ__libelle")].map((x) => +x.textContent.match(/\\d+/)[0])')
  for (const [i, r] of rangs.entries()) await c.ecrire(`[name=m${i}]`, i === 1 ? 'zeste' : mots.split('-')[r - 1])
  await c.cliquer('button[type=submit]')
  await c.dit('n’est pas celui-là')
  await c.ecrire('[name=m1]', mots.split('-')[rangs[1] - 1].slice(0, 4))
  await c.cliquer('button[type=submit]')
  await c.dit('Déposez ici vos papiers')

  const d = dossierJetable('originaux')
  writeFileSync(join(d, 'Pièce d’identité.pdf'), await formulaire())
  writeFileSync(join(d, 'bail.pdf'), await pages(['Contrat de location meublée', 'Fait à Exempleville']))
  writeFileSync(join(d, 'sauvegarde.zip'), Buffer.alloc(5000, 7))
  await c.choisir(readdirSync(d).map((n) => join(d, n)))
  await c.cliquer('[data-faire=ajouter]')
  await c.dit('3 documents ajoutés')
  // Le texte des PDF se lit en arrière-plan ; une recherche tapée avant la fin se complète.
  await c.ecrire('#cq', 'meublee exempleville')
  await c.quand('document.querySelectorAll("#liste .et-ligne").length === 1')
  assert.match(await c.dans('document.querySelector("#liste").innerText'), /bail\.pdf/)

  // Ouvrir : le PDF se dessine dans la visionneuse.
  await c.ligne('bail.pdf')
  await c.quand('document.querySelectorAll("#pages canvas").length === 2 && document.querySelector("#pages canvas").width > 300', 15000, true)
  await c.fermer()

  // L'écran se verrouille pendant une ouverture : elle n'aboutit pas.
  const avant = await c.programmes()
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  await c.ouvrir(phrase)
  await new Promise((ok) => { setTimeout(ok, 400) })
  const pendant = await c.programmes()
  await e.app.evaluate(({ powerMonitor }) => { powerMonitor.emit('lock-screen') })
  await e.quand(() => !vivant(pendant.gardien), 'la fin du gardien qui ouvrait')
  await c.verrouille()
  assert.notEqual(avant.gardien, pendant.gardien)
  assert.equal((await e.appeler('coffre.etat')).ouvert, false)
  // Le gardien tombe alors que le coffre est fermé : la fenêtre repart avec un autre.
  process.kill((await c.programmes()).gardien, 'SIGKILL')
  await c.dit('s’est arrêté. Recommencez')
  await c.ouvrir(phrase)
  await c.dit('bail.pdf', 60000)

  // Rien en clair : ni sur le disque des documents, ni dans la configuration.
  const secrets = ['identité', 'meublée', 'meublee', 'Exempleville', 'bail.pdf', 'sauvegarde.zip', phrase, mots, ...phrase.split('-').slice(0, 2).map((m) => `${m}-`)]
  for (const f of [...tous(e.chemin('Coffre')), ...tous(e.config)]) {
    if (f.endsWith('LISEZ-MOI.txt') || /Dictionaries|GPUCache|DawnCache/.test(f)) continue
    const o = readFileSync(f)
    for (const s of secrets) for (const codage of ['utf8', 'utf16le']) assert.ok(!o.includes(Buffer.from(s, codage)), `${f} contient « ${s} »`)
  }
  // Le gigaoctet de la phrase a été rendu.
  const { gardien } = await c.programmes()
  await e.quand(() => +/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${gardien}/status`, 'utf8'))[1] < 500000, 'la mémoire rendue')
  assert.match(readFileSync(`/proc/${gardien}/limits`, 'utf8'), /Max core file size\s+0\s+0/)
  assert.deepEqual(e.erreurs, [])
  await e.fermer()
  assert.equal(vivant(gardien), false)
})

let e, c, phrase, mots, d
before(async () => {
  process.env.ETABLI_COFFRE_TRAVAIL = '12'
  e = await lancer()
  c = await coffreDe(e);
  ({ phrase, mots } = await creer(c))
  await c.cliquer('[data-faire=plus-tard]')
  await c.dit('La feuille de secours n’est pas faite')
  d = dossierJetable('originaux')
  writeFileSync(join(d, 'passeport.pdf'), await formulaire())
  await c.choisir([join(d, 'passeport.pdf')])
  await c.cliquer('[data-faire=ajouter]')
  await c.dit('1 document ajouté')
})
after(async () => { await e?.fermer(); delete process.env.ETABLI_COFFRE_TRAVAIL })

test('la tuile de l’accueil dit s’il est ouvert, et le verrouille', async () => {
  const pied = () => e.accueil.$eval('[data-element=coffre]', (x) => x.innerText)
  await e.quand(async () => /Ouvert/.test(await pied()), 'la tuile « Ouvert »')
  await e.accueil.click('[data-element=coffre] [data-faire=verrouiller-coffre]')
  await c.verrouille()
  await e.quand(async () => /Verrouillé/.test(await pied()), 'la tuile « Verrouillé »')
  assert.ok(!/Créer/.test(await pied()))
  await c.ouvrir(phrase)
  await c.dit('passeport.pdf')
  await e.aller('outils')
  await e.accueil.waitForSelector('.ou-outil >> text=ouvert')
  await e.aller('accueil')
})

test('le coffre s’ouvre par dossier ; un type de papier est une liste, tous dossiers confondus', async () => {
  const vus = () => c.dans(`[...document.querySelectorAll('.et-dossier')].map((x) => [x.dataset.dossier, [...x.querySelectorAll('.et-ligne__texte b')].map((b) => b.textContent)])`)
  const liste = () => c.dans(`[...document.querySelectorAll('#liste .et-ligne__texte')].map((x) => x.innerText.replace(/\\s*\\n\\s*/g, ' | '))`)
  assert.deepEqual(await vus(), [['', ['passeport.pdf']]])
  // Déposer des fichiers sur un dossier les y met ; ailleurs, un dossier entier garde son nom.
  const s = join(dossierJetable('papiers'), 'Canada')
  mkdirSync(s)
  for (const n of ['permis.txt', 'relevé de compte.txt', 'IMG_2034.jpg']) writeFileSync(join(s, n), `Contenu de ${n}`)
  await c.dans(`(async () => { const l = (await window.coffre.demander('deposes', [${JSON.stringify(s)}])).valeur; for (const x of l) await window.coffre.gardien('ajouter', [x.chemin, { dossier: x.dossier }]); document.querySelector('#cq').dispatchEvent(new Event('input')) })()`)
  await e.quand(async () => (await vus()).length === 2, 'le dossier Canada')
  assert.deepEqual((await vus()).map(([n, l]) => [n, l.sort()]), [['Canada', ['IMG_2034.jpg', 'permis.txt', 'relevé de compte.txt']], ['', ['passeport.pdf']]])
  // Les pièces d'identité, où qu'elles soient.
  await c.cliquer('#choix [data-id=identite]')
  await c.quand('!document.querySelector(".et-dossier")')
  assert.deepEqual((await liste()).map((x) => x.split(' | ')[0]).sort(), ['passeport.pdf', 'permis.txt'])
  assert.match((await liste()).find((x) => x.startsWith('permis')), /dans Canada/)
  // Ce qui ne se devine pas se dit, dans la fiche ; et le type choisi reste.
  await c.cliquer('#choix [data-id=autres]')
  await c.quand('document.querySelectorAll("#liste .et-ligne").length === 1')
  await c.ligne('IMG_2034.jpg')
  assert.equal(await c.dans('document.querySelector(".co-fiche [name=genre]").selectedOptions[0].textContent'), 'Non classé')
  await c.dans(`(() => { const s = document.querySelector('.co-fiche [name=genre]'); s.value = 'identite'; s.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await c.dit('Enregistré')
  await c.fermer()
  await c.cliquer('#choix [data-id=identite]')
  await c.quand('document.querySelectorAll("#liste .et-ligne").length === 3')
  // Glisser une ligne sur un dossier, puis revenir en arrière.
  await c.cliquer('#choix [data-id=dossiers]')
  await c.quand('document.querySelectorAll(".et-dossier").length === 2')
  await c.dans(`(() => { const d = new DataTransfer(), faire = (x, quoi) => x.dispatchEvent(new DragEvent(quoi, { bubbles: true, cancelable: true, dataTransfer: d })), l = [...document.querySelectorAll('.et-ligne')].find((x) => x.innerText.includes('passeport')), s = document.querySelector('.et-dossier[data-dossier="Canada"] summary'); faire(l, 'dragstart'); faire(s, 'dragover'); faire(s, 'drop'); faire(l, 'dragend') })()`)
  await c.dit('Rangé dans « Canada »')
  await e.quand(async () => (await vus()).length === 1, 'le passeport dans Canada')
  await c.dans(`[...document.querySelectorAll('.et-message button')].find((b) => b.textContent === 'Annuler').click()`)
  await e.quand(async () => (await vus()).length === 2, 'le retour')
  // Renommer un dossier : une seule écriture de la liste, quel que soit le nombre de documents.
  const version = () => c.dans(`window.coffre.gardien('etat').then((r) => r.valeur.version)`), avant = await version()
  await c.cliquer('.et-dossier[data-dossier="Canada"] [data-faire=renommer]')
  await c.quand('document.querySelector(".et-question [name=valeur]")')
  await c.dans(`(() => { const x = document.querySelector('.et-question'); x.querySelector('input').value = 'Vancouver'; x.querySelector('button[type=submit]').click() })()`)
  await e.quand(async () => (await vus())[0][0] === 'Vancouver', 'le nouveau nom')
  assert.equal(await version(), avant + 1)
  // Rien de tout cela n'est lisible sur le disque.
  for (const f of [...tous(e.chemin('Coffre')), ...tous(e.config)]) for (const x of ['Canada', 'Vancouver', 'identite', 'permis']) assert.ok(/LISEZ-MOI|Dictionaries|GPUCache|DawnCache/.test(f) || !readFileSync(f).includes(x), `${f} contient « ${x} »`)
  await c.dans(`(async () => { const l = (await window.coffre.gardien('lister', [{}])).valeur; for (const d of l) if (d.dossier) { await window.coffre.gardien('jeter', [d.id]); await window.coffre.gardien('effacer', [d.id]) } document.querySelector('#cq').dispatchEvent(new Event('input')) })()`)
  await e.quand(async () => (await vus()).length === 1, 'un seul document')
})

test('un dossier déposé donne ses fichiers, et la fenêtre n’en reçoit pas d’autres', async () => {
  const s = join(dossierJetable('papiers'), 'Impôts')
  mkdirSync(s)
  writeFileSync(join(s, 'avis.txt'), 'Avis d’imposition')
  assert.deepEqual(await c.dans(`window.coffre.demander('deposes', [${JSON.stringify(s)}, '/etc/absent']).then((r) => r.valeur)`), [{ chemin: join(s, 'avis.txt'), dossier: 'Impôts' }])
})

test('l’original peut partir à la corbeille, et seulement lui', async () => {
  const jetes = await e.app.evaluate(({ shell }) => { globalThis.jetes = []; shell.trashItem = async (x) => { globalThis.jetes.push(x) } ; return 0 })
  assert.equal(jetes, 0)
  assert.equal(await c.dans('window.coffre.demander("jeterOriginaux", ["/etc/hostname"]).then((r) => r.valeur.jetes)'), 0, 'un fichier que la personne n’a pas choisi')
  assert.equal(await c.dans(`window.coffre.demander('jeterOriginaux', [${JSON.stringify(join(d, 'passeport.pdf'))}]).then((r) => r.valeur.jetes)`), 0, 'le verrouillage a tout oublié')
  writeFileSync(join(d, 'diplome.pdf'), await pages(['Licence']))
  await c.choisir([join(d, 'diplome.pdf')])
  await c.cliquer('[data-faire=ajouter]')
  await c.dit('1 document ajouté')
  const jeter = () => c.dans('[...document.querySelectorAll("button")].find((b) => b.textContent === "Le mettre à la corbeille").click()')
  await jeter()
  await c.dit('1 original à la corbeille du bureau')
  assert.deepEqual(await e.app.evaluate(() => globalThis.jetes), [join(d, 'diplome.pdf')])
  // Sans corbeille, il reste où il est : jamais une copie en clair ailleurs.
  await e.app.evaluate(({ shell }) => { shell.trashItem = async () => { throw new Error('pas de corbeille') } })
  await c.choisir([join(d, 'diplome.pdf')])
  await c.cliquer('[data-faire=ajouter]')
  await c.dit('Déjà dans le coffre')
  await jeter()
  await c.dit('est resté où il était')
  assert.ok(existsSync(join(d, 'diplome.pdf')) && !existsSync(e.chemin('.historique', 'corbeille')))
})

test('rien d’autre qu’elle ne parle au coffre : ni l’accueil, ni une page, ni la visionneuse, ni Claude', async () => {
  // L'accueil : ni ses fichiers, ni ses actions.
  const vu = await e.accueil.evaluate(async () => ({
    page: await fetch('etabli://coffre/coffre/index.html').then((r) => r.status, () => 'refusé'),
    voisin: await fetch('etabli://v0123456789abcdef0123456789abcdef/coffre/visionneuse.html').then((r) => r.status, () => 'refusé'),
    actions: await Promise.all(['coffre.lister', 'coffre.lire', 'coffre.secours', 'lister'].map(async (a) => (await window.etabli.appeler(a)).erreur)),
    etat: (await window.etabli.appeler('coffre.etat')).valeur,
    coffre: typeof window.coffre,
  }))
  assert.deepEqual([vu.page, vu.voisin], ['refusé', 'refusé'])
  assert.ok(vu.actions.every((x) => /inconnue/.test(x)), String(vu.actions))
  assert.deepEqual([vu.etat, vu.coffre], [{ existe: true, ouvert: true }, 'undefined'])

  // La visionneuse, où s'ouvre un PDF venu d'ailleurs : dans un autre programme, sans pont, sans réseau, sans la clé.
  await c.ligne('passeport.pdf')
  await c.quand('document.querySelector("#pages canvas")', 15000, true)
  const dedans = await c.dans(`(async () => ({
    pont: [typeof window.coffre, typeof window.etabli, typeof require],
    parent: (() => { try { return parent.document.title } catch { return 'refusé' } })(),
    dehors: await fetch('https://example.com').then(() => 'passé', () => 'refusé'),
    coffre: await fetch('etabli://coffre/coffre/coffre.js').then(() => 'passé', () => 'refusé'),
    image: await new Promise((ok) => { const i = new Image(); i.onload = () => ok('passé'); i.onerror = () => ok('refusé'); i.src = 'https://example.com/x.png' }),
    cadre: (() => { try { top.location.href = 'https://example.com'; return 'essayé' } catch { return 'refusé' } })(),
  }))()`, true)
  assert.deepEqual(dedans, { pont: ['undefined', 'undefined', 'undefined'], parent: 'refusé', dehors: 'refusé', coffre: 'refusé', image: 'refusé', cadre: 'refusé' })
  await c.quand('frames.length === 1') // le cadre caché qui lit les mots du PDF, pour la recherche, a fini
  const p = await c.programmes()
  assert.equal(p.fenetre.length, 2, 'la visionneuse est un programme à part')
  // Deux documents ouverts en même temps : deux adresses, deux programmes, et l'un ne voit pas l'autre.
  await c.dans(`(async () => { const { visionneuse } = await import('./liens.js'); globalThis.autre = visionneuse(document.body, { cache: true }); await globalThis.autre.demander({ sorte: 'theme', nuit: false }, 'theme').catch(() => {}) })()`).catch(() => {})
  await c.quand('frames.length === 2')
  const [une, deux] = await e.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('etabli://coffre')).webContents.mainFrame.frames.map((x) => ({ url: new URL(x.url).host, pid: x.osProcessId })))
  assert.ok(/^v[0-9a-f]{32}$/.test(une.url) && /^v[0-9a-f]{32}$/.test(deux.url) && une.url !== deux.url && une.pid !== deux.pid, JSON.stringify([une, deux]))
  assert.deepEqual(await c.dans(`[...Array(parent.frames.length).keys()].map((i) => { try { return parent.frames[i] === self ? 'lui' : typeof parent.frames[i].document.body } catch { return 'refusé' } }).sort()`, true), ['lui', 'refusé'])
  await c.dans('globalThis.autre.retirer()')
  // Les deux chemins qui ne passent pas par la session : WebRTC, et la recherche des noms d'avance.
  assert.deepEqual(await e.app.evaluate(({ BrowserWindow, app }) => [BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('etabli://coffre')).webContents.getWebRTCIPHandlingPolicy(), app.commandLine.getSwitchValue('blink-settings')]), ['disable_non_proxied_udp', 'dnsPrefetchingEnabled=false'])
  assert.ok(p.fenetre.every((x) => !p.reste.includes(x)))
  for (const x of p.fenetre) assert.match(readFileSync(`/proc/${x}/limits`, 'utf8'), /Max core file size\s+0\s+0/)
  await c.fermer()

  // Le connecteur de Claude ne connaît pas le coffre, et n'en lit rien.
  const { CONSIGNES, outils } = await import('../../connecteur/outils.js')
  const connus = Object.entries(outils(async () => ({})))
  assert.ok(connus.length >= 10 && !/coffre/i.test(CONSIGNES + JSON.stringify(connus.map(([nom, o]) => [nom, o.titre, o.description]))))
})

test('une copie marquée sort sans texte, l’original sort identique, et les deux sont notés', async () => {
  const marquee = join(dossierJetable('sortie'), 'passeport (copie).pdf')
  await c.enregistrerSous(marquee)
  await c.ligne('passeport.pdf')
  await c.quand('document.querySelector("#pages canvas")', 15000, true)
  await c.cliquer('[data-faire=marquer]')
  await c.quand('document.querySelectorAll("dialog[open]").length === 2')
  await c.dans(`(() => { const x = [...document.querySelectorAll('dialog[open]')].at(-1), i = x.querySelector('input'); i.value = 'Agence Exemple'; i.dispatchEvent(new Event('input', { bubbles: true })); x.querySelector('button[type=submit]').click() })()`)
  await c.dit('est sorti du coffre, en clair', 30000)
  const doc = await PDFDocument.load(readFileSync(marquee))
  assert.equal(doc.getPageCount(), 2)
  const polices = doc.context.enumerateIndirectObjects().filter(([, o]) => (o.dict ?? o).get?.(PDFName.of('Type')) === PDFName.of('Font'))
  assert.ok(!polices.length && !doc.catalog.get(PDFName.of('AcroForm')), 'ni texte ni formulaire : une image')
  assert.equal(statSync(marquee).mode & 0o777, 0o600)
  assert.equal(doc.getTitle(), 'passeport (copie)', 'le nom de la copie, pas celui du document dans le coffre')

  const original = join(dossierJetable('sortie'), 'passeport.pdf')
  await c.enregistrerSous(original)
  await c.cliquer('[data-faire=sortir]')
  await e.quand(() => existsSync(original), original)
  assert.ok(readFileSync(original).equals(readFileSync(join(d, 'passeport.pdf'))))
  await c.fermer()
  await c.cliquer('[data-faire=securite]')
  await c.dit('Copie marquée sortie : Copie réservée à Agence Exemple')
  await c.dit('Copie sortie')
  await c.fermer()
})

test('une note s’écrit, et le verrouillage l’enregistre avant de couper', async () => {
  await c.cliquer('[data-faire=note]')
  await c.quand('document.querySelector("dialog[open] input")')
  await c.dans(`(() => { const x = document.querySelector('dialog[open]'); x.querySelector('input').value = 'Codes de la banque'; x.querySelector('button[type=submit]').click() })()`)
  await c.quand('document.querySelector(".co-vue textarea")')
  await c.dans(`(() => { const t = document.querySelector('.co-vue textarea'); t.focus(); t.value = 'Code de secours : 1234 5678'; t.dispatchEvent(new Event('input', { bubbles: true })) })()`)

  const avant = await c.programmes()
  assert.ok(vivant(avant.gardien))
  await e.app.evaluate(({ powerMonitor }) => { powerMonitor.emit('lock-screen') })
  await c.verrouille()
  // La clé, la liste, les documents affichés : les programmes qui les avaient ne sont plus là.
  for (const p of [avant.gardien, ...avant.fenetre]) await e.quand(() => !vivant(p), `la fin du programme ${p}`)
  assert.ok(!/passeport|banque/i.test(await c.dans('document.documentElement.outerHTML')))
  assert.match(await c.texte(), /mis en veille ou a été verrouillé/)
  assert.deepEqual((await e.appeler('coffre.etat')), { existe: true, ouvert: false })

  await c.ouvrir('une phrase au hasard mais fausse')
  await c.dit('Ce n’est pas la bonne phrase')
  await c.ouvrir(phrase)
  await c.dit('Codes de la banque')
  await c.ligne('Codes de la banque')
  await c.quand('document.querySelector(".co-vue textarea")?.value === "Code de secours : 1234 5678"')

  // Un champ tapé, et la fenêtre fermée aussitôt ; un autre, et le verrouillage aussitôt : rien ne se perd.
  await c.ecrire('.co-fiche [name=dossier]', 'Codes')
  await c.cliquer('.co-document [data-faire=fermer]')
  await c.quand('!document.querySelector("dialog")')
  await c.quand('/codes · /i.test(document.querySelector("#liste").innerText)')
  await c.ligne('Codes de la banque')
  await c.quand('document.querySelector(".co-vue textarea")')
  await c.ecrire('.co-fiche [name=note]', 'dans le tiroir')
  await c.ecrire('.co-vue textarea', 'Code de secours : 9999')
  await c.dans('document.querySelector(".co-vue textarea").blur()')
  await e.app.evaluate(({ powerMonitor }) => { powerMonitor.emit('lock-screen') })
  await c.verrouille()
  await c.ouvrir(phrase)
  await c.dit('dans le tiroir')
  await c.ligne('Codes de la banque')
  await c.quand('document.querySelector(".co-vue textarea")?.value === "Code de secours : 9999"')
  await c.fermer()
})

test('ce qui est tapé au dernier moment est gardé, ou dit perdu', { timeout: 120000 }, async () => {
  const note = () => c.dans(`window.coffre.gardien('lister', [{}]).then((r) => window.coffre.gardien('lire', [r.valeur.find((x) => x.nom.startsWith('Codes de la banque')).id])).then((r) => new TextDecoder().decode(r.valeur.octets))`)
  const ouvrirNote = async () => { await c.ligne('Codes de la banque'); await c.quand('document.querySelector(".co-vue textarea")') }
  const plein = async (oui) => execFileSync('prlimit', ['--pid', String((await c.programmes()).gardien), `--fsize=${oui ? 0 : 'unlimited'}:`])
  // Un double clic n'ouvre qu'une fenêtre : la seconde remettrait ce que la première vient de changer.
  await c.dans(`(() => { const b = [...document.querySelectorAll('.et-ligne__texte')].find((x) => x.textContent.includes('Codes de la banque')); b.click(); b.click() })()`)
  await c.quand('document.querySelector(".co-vue textarea")')
  await new Promise((ok) => { setTimeout(ok, 500) })
  assert.equal(await c.dans('document.querySelectorAll("dialog[open]").length'), 1)
  // Un gros fichier entre, un premier enregistrement attend derrière lui ; on tape encore, et l'écran se verrouille.
  const gros = join(d, 'gros.bin')
  writeFileSync(gros, Buffer.alloc(300 * 1024 * 1024, 'x'))
  await c.dans(`void window.coffre.gardien('ajouter', [${JSON.stringify(gros)}, {}])`)
  await c.ecrire('.co-vue textarea', 'première partie')
  await c.dans('document.querySelector(".co-vue textarea").dispatchEvent(new Event("blur"))')
  await c.ecrire('.co-vue textarea', 'première partie, puis la suite')
  await e.app.evaluate(({ powerMonitor }) => { powerMonitor.emit('lock-screen') })
  await c.verrouille()
  rmSync(gros) // Debian 13 garde /tmp en mémoire vive
  assert.ok(!/pas enregistré/.test(await c.texte()))
  await c.ouvrir(phrase)
  await c.dit('Codes de la banque')
  assert.equal(await note(), 'première partie, puis la suite')
  // Le programme qui a la clé s'arrête : ce qui restait à ranger est perdu, et la fenêtre le dit.
  await ouvrirNote()
  await c.ecrire('.co-vue textarea', 'jamais rangé')
  process.kill((await c.programmes()).gardien, 'SIGKILL')
  await c.verrouille()
  assert.match(await c.texte(), /Vérifiez ce que vous veniez d’écrire/)
  await c.ouvrir(phrase)
  await c.dit('Codes de la banque')
  // Le disque refuse, et on ferme la fenêtre : elle demande d'abord, et ce qui est tapé y est toujours.
  await ouvrirNote()
  await c.ecrire('.co-vue textarea', 'tapé sur un disque plein')
  await plein(true)
  await e.app.evaluate(({ BrowserWindow, dialog }) => {
    dialog.showMessageBox = async (_f, o) => { globalThis.question = o.message; return { response: 0 } }
    BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('etabli://coffre')).close()
  })
  await e.quand(() => e.app.evaluate(() => globalThis.question), 'la question')
  assert.equal(await c.dans('document.querySelector(".co-vue textarea").value'), 'tapé sur un disque plein')
  await plein(false)
  await c.dans('document.querySelector(".co-vue textarea").dispatchEvent(new Event("blur"))')
  await c.quand('document.querySelector(".co-etat").textContent === "Enregistré"')
  assert.equal(await note(), 'tapé sur un disque plein')
  await c.fermer()
})

test('verrouiller pendant qu’un document sort n’en laisse pas de morceau en clair', async () => {
  const s = dossierJetable('sortie'), gros = join(d, 'scan.tif')
  writeFileSync(gros, Buffer.alloc(150 * 1024 * 1024, 'x'))
  await c.choisir([gros])
  await c.cliquer('[data-faire=ajouter]')
  await c.dit('scan.tif', 60000)
  await c.enregistrerSous(join(s, 'scan.tif'))
  await c.ligne('scan.tif')
  await c.cliquer('[data-faire=sortir]')
  await e.quand(() => readdirSync(s).length, 'le début de la sortie')
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  const reste = readdirSync(s)
  assert.ok(!reste.length || (reste.length === 1 && reste[0] === 'scan.tif' && statSync(join(s, 'scan.tif')).size === 150 * 1024 * 1024), `tout ou rien : ${reste}`)
  for (const x of [gros, join(s, 'scan.tif')]) rmSync(x, { force: true })
  await c.ouvrir(phrase)
  await c.dit('passeport.pdf')
})

test('le journal du système, la veille : il se verrouille aussi sans rien demander', { timeout: 90000 }, async () => {
  assert.equal(await c.dans('window.coffre.demander("delai", 2).then((r) => r.valeur)'), 2)
  await c.ligne('passeport.pdf')
  await c.quand('document.querySelector("#pages canvas")', 15000, true)
  // Le temps passe par bonds de quarante secondes : moins qu'une veille, assez pour deux minutes d'inactivité.
  await e.app.evaluate(() => { const vrai = Date.now.bind(Date); let plus = 0; Date.now = () => vrai() + plus; globalThis.pas = setInterval(() => { plus += 40000 }, 3000); globalThis.remettre = () => { clearInterval(globalThis.pas); Date.now = vrai } })
  // Faire défiler le document, c'est être là : cinq bonds, et le coffre reste ouvert.
  for (let i = 0; i < 9; i++) { await c.dans('dispatchEvent(new WheelEvent("wheel"))', true); await new Promise((ok) => { setTimeout(ok, 1750) }) }
  assert.equal((await e.appeler('coffre.etat')).ouvert, true)
  await e.quand(async () => !(await e.appeler('coffre.etat')).ouvert, 'le verrouillage après deux minutes', 30000)
  await e.app.evaluate(() => globalThis.remettre())
  await c.verrouille()
  assert.match(await c.texte(), /Verrouillé après 2 minutes sans activité/)
  await c.ouvrir(phrase)
  await c.dit('passeport.pdf')
  // L'horloge saute de dix minutes d'un coup : l'ordinateur dormait.
  await e.app.evaluate(() => { const vrai = Date.now.bind(Date); Date.now = () => vrai() + 600000; globalThis.remettre = () => { Date.now = vrai } })
  await e.quand(async () => !(await e.appeler('coffre.etat')).ouvert, 'le verrouillage après la veille')
  await e.app.evaluate(() => globalThis.remettre())
  await c.verrouille()
})

test('la feuille de secours s’imprime sur une page, et elle rouvre le coffre', async () => {
  await c.ouvrir(phrase)
  await c.dit('passeport.pdf')
  await e.app.evaluate(({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('etabli://coffre')).webContents
    globalThis.feuilles = []
    wc.print = async (_o, fini) => { globalThis.qr = await wc.executeJavaScript('document.querySelector("#feuille svg").outerHTML'); globalThis.feuilles.push((await wc.printToPDF({ preferCSSPageSize: true, printBackground: true })).toString('base64')); fini(true, '') }
  })
  const imprimer = async (quoi) => {
    await c.cliquer('[data-faire=securite]')
    await c.quand('document.querySelector(".co-securite[open]")')
    await c.cliquer(`[data-faire=${quoi}]`)
    await c.quand('document.querySelectorAll("dialog[open]").length === 2')
    assert.equal(await c.dans('[...document.querySelectorAll("dialog[open]")].at(-1).querySelector("input").type'), 'password')
    await c.dans(`(() => { const x = [...document.querySelectorAll('dialog[open]')].at(-1); x.querySelector('input').value = ${JSON.stringify(phrase)}; x.querySelector('button[type=submit]').click() })()`)
    await c.dit('Vérifiez que les 24 mots se lisent tous')
    await c.dans(`[...document.querySelectorAll('dialog[open] button')].find((b) => /je la range/.test(b.textContent)).click()`)
    await c.quand('!document.querySelector("dialog[open]")')
    return Buffer.from((await e.app.evaluate(() => globalThis.feuilles.at(-1))), 'base64')
  }
  const texteDe = (pdf) => { const f = join(dossierJetable('feuille'), 'f.pdf'); writeFileSync(f, pdf); return execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }) }
  const une = await imprimer('feuille')
  assert.deepEqual([lirePdf(une).pages, lirePdf(une).taille], [1, [595, 842]])
  assert.equal((await e.app.evaluate(() => globalThis.qr)).match(/ d="([^"]+)"/)[1], dessiner(mots).match(/ d="([^"]+)"/)[1], 'le QR code porte les 24 mots')
  assert.equal(await c.dans('document.querySelector("#feuille")'), null, 'rien ne reste dans la fenêtre')
  const deux = await imprimer('moities')
  assert.equal(lirePdf(deux).pages, 2)
  if (existsSync('/usr/bin/pdftotext')) {
    const lus = [...texteDe(une).matchAll(/(\d{1,2}) ([a-z]{4,8})\b/g)].filter((x) => x[2] !== 'mots').sort((a, b) => a[1] - b[1]).map((x) => x[2])
    assert.equal(lus.slice(0, 24).join('-'), mots)
    assert.ok(!texteDe(deux).includes(mots.split('-').slice(0, 4).join(' ')))
  }

  // Phrase oubliée : les 24 mots, et une nouvelle phrase.
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  await c.cliquer('[data-faire=secours]')
  await c.quand('document.querySelector("[name=mots]")')
  const premiere = await c.mots()
  await c.cliquer('[data-tirer]')
  await c.quand(`[...document.querySelectorAll(".co-mots li")].map((x) => x.textContent).join("-") !== ${JSON.stringify(premiere)}`)
  const neuve = await c.mots()
  await c.ecrire('[name=mots]', mots.replaceAll('-', '\n'))
  await c.ouvrir(premiere)
  await c.dit('Ce n’est pas la même phrase')
  await c.ouvrir(neuve)
  await c.dit('passeport.pdf')
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  await c.ouvrir(phrase)
  await c.dit('Ce n’est pas la bonne phrase')
  await c.ouvrir(neuve)
  await c.dit('passeport.pdf')
  phrase = neuve
})

test('changer la clé : une autre phrase, rien d’autre pendant ce temps, et l’ancienne n’ouvre plus', async () => {
  const dernier = (code) => c.dans(`(() => { const x = [...document.querySelectorAll('dialog[open]')].at(-1); return ${code} })()`)
  const combien = (n) => c.quand(`document.querySelectorAll('dialog[open]').length === ${n}`)
  await c.cliquer('[data-faire=securite]')
  await combien(1)
  await c.cliquer('[data-faire=cle]')
  await combien(2)
  await dernier(`(x.querySelector('input').value = ${JSON.stringify(phrase)}, x.querySelector('button[type=submit]').click())`)
  await c.quand('document.querySelector("#co-nouvelle")')
  const neuve = await dernier(`[...x.querySelectorAll('.co-mots li')].map((y) => y.textContent).join('-')`)
  assert.equal(neuve.split('-').length, 8)
  await dernier(`(x.querySelector('input').value = ${JSON.stringify(neuve)}, x.querySelector('button[type=submit]').click())`)
  await c.quand('document.querySelector("#co-avance")')
  // Échap ne ferme pas l'avancement, et rien ne s'ajoute derrière.
  await dernier(`x.dispatchEvent(new Event('cancel', { cancelable: true }))`)
  await c.dit('La clé est changée', 60000)
  await c.dit('La feuille de secours n’est pas faite')
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  await c.ouvrir(phrase)
  await c.dit('Ce n’est pas la bonne phrase')
  await c.ouvrir(neuve)
  await c.dit('passeport.pdf')
  phrase = neuve
})

test('fermer la fenêtre éteint tout ; la rouvrir redemande la phrase', async () => {
  const { gardien, fenetre } = await c.programmes()
  await e.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('etabli://coffre')).close() })
  for (const p of [gardien, ...fenetre]) await e.quand(() => !vivant(p), `la fin du programme ${p}`)
  const c2 = await coffreDe(e)
  await c2.verrouille()
  assert.ok(!/passeport/.test(await c2.texte()))
  // Les refus de l'essai d'isolement se voient dans la console ; rien d'autre.
  assert.deepEqual(e.erreurs.filter((x) => !/violates the following Content Security|Refused to connect|Unsafe attempt/.test(x)), [])
})
