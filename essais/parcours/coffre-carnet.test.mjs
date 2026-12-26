import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { FICHES, courrier, dossierJetable, formulaire } from '../exemples.mjs'
import { coffreDe, creer } from './coffre.mjs'
import { lancer } from './lancer.mjs'

// Le carnet d'adresses et les mots de passe : ce qu'on en voit, ce qu'on en copie, et ce qui en sort vers un courrier.

const d = dossierJetable('carnet'), SECRET = 'Tr3s-Secret-Unique!'
let e, c, phrase
const gardien = (action, ...donnees) => c.dans(`window.coffre.gardien(${JSON.stringify(action)}, ${JSON.stringify(donnees)}).then((r) => { if (r.erreur) throw new Error(r.erreur); return r.valeur })`)
const clic = (selecteur, texte) => c.des(`[...document.querySelectorAll(${JSON.stringify(selecteur)})].find((x) => x.textContent.includes(${JSON.stringify(texte)}))`, 'x.click()')
const pressePapiers = () => e.app.evaluate(({ clipboard }) => clipboard.readText())
const noms = () => c.dans(`[...document.querySelectorAll('.ct-noms b')].map((x) => x.textContent)`)
const fermer = async () => { await c.cliquer('dialog[open] [data-faire=fermer]'); await c.quand('!document.querySelector("dialog")') }

before(async () => {
  process.env.ETABLI_COFFRE_TRAVAIL = '12'
  e = await lancer()
  await e.appeler('candidatures.ecrire', { candidatures: FICHES() })
  c = await coffreDe(e);
  ({ phrase } = await creer(c))
  await c.cliquer('[data-faire=plus-tard]')
  await c.dit('Déposez ici vos papiers')
})
after(async () => { await e?.fermer(); delete process.env.ETABLI_COFFRE_TRAVAIL })

test('un contact se crée, se complète, se retrouve à une ville ou à un numéro', async () => {
  await c.nouveau('contact')
  await c.quand('document.querySelector(".ct-fiche[open]")')
  assert.equal(await c.dans('document.querySelector("[data-faire=onglet][aria-current]").textContent'), 'Contacts', '« Nouveau » mène au bon onglet')
  // Rien d'écrit, rien de gardé.
  await fermer()
  assert.equal((await gardien('contacts')).length, 0)
  await c.nouveau('contact')
  await c.quand('document.querySelector(".ct-fiche[open]")')
  for (const [n, v] of [['prenom', 'Jeanne'], ['nom', 'DURAND'], ['org', 'Fabrique du Rhône'], ['num', '06 39 98 00 02'], ['rue', '3 quai de l’Atelier'], ['cp', '69100'], ['ville', 'Villeurbanne'], ['anniversaire', '24/06'], ['groupe', 'Travail'], ['note', 'Rappeler le matin']]) await c.ecrire(`.ct-fiche [name=${n}]`, v)
  await c.dans(`(() => { const s = document.querySelector('.ct-fiche [name=civilite]'); s.value = 'Madame'; s.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  // Une autre adresse, ajoutée puis remplie.
  await c.cliquer('.ct-fiche [data-faire=ajouter-ligne][data-nom=adresses]')
  await c.dans(`(() => { const l = [...document.querySelectorAll('.ct-ligne--adresse')].at(-1); for (const [n, v] of [['rue', '8 rue Verte'], ['cp', '38000'], ['ville', 'Grenoble'], ['genre', 'domicile']]) l.querySelector('[name=' + n + ']').value = v; l.querySelector('[name=rue]').dispatchEvent(new Event('input', { bubbles: true })) })()`)
  assert.equal((await gardien('contacts')).length, 0, 'neuve, elle ne s’enregistre qu’en entier')
  await c.cliquer('.ct-fiche [type=submit]')
  await c.quand('!document.querySelector("dialog")')
  const [x] = await gardien('contacts')
  assert.deepEqual([x.titre, x.groupe, x.contact.adresses.map((y) => y.ville), x.contact.anniversaire], ['Jeanne DURAND', 'Travail', ['Villeurbanne', 'Grenoble'], '--06-24'])
  await c.dit('Rappeler le matin')
  // Une fiche qui existe s'enregistre à mesure ; l'ancienne version est à la corbeille, une seule fois.
  await c.cliquer('#carte [data-faire=modifier]')
  await c.quand('document.querySelector(".ct-fiche[open]")')
  await c.ecrire('.ct-fiche [name=fonction]', 'Directrice')
  await c.dit('Enregistré')
  await c.ecrire('.ct-fiche [name=fonction]', 'Directrice technique')
  await e.quand(async () => (await gardien('contacts'))[0].contact.fonction === 'Directrice technique', 'la fonction')
  await fermer()
  assert.deepEqual((await gardien('lister', { corbeille: true })).map((y) => [y.sorte, y.nom]), [['contact', 'Jeanne DURAND (avant).vcf']])
  // Un carnet entier, d'un téléphone.
  writeFileSync(join(d, 'tel.vcf'), ['MARTIN;Paul|69000|Lyon', 'BENALI;Nadia|13001|Marseille'].map((l) => { const [n, cp, v] = l.split('|'); return `BEGIN:VCARD\nVERSION:3.0\nN:${n};;;\nADR:;;1 rue X;${v};;${cp};\nEND:VCARD` }).join('\n'))
  await c.choisir([join(d, 'tel.vcf')])
  await c.cliquer('[data-faire=apporter]')
  await c.dit('2 contacts ajoutés. Ce fichier est encore en clair')
  assert.deepEqual(await noms(), ['Nadia BENALI', 'Jeanne DURAND', 'Paul MARTIN'])
  for (const [q, n] of [['grenoble', ['Jeanne DURAND']], ['0639980002', ['Jeanne DURAND']], ['zzz', []], ['', ['Nadia BENALI', 'Jeanne DURAND', 'Paul MARTIN']]]) { await c.ecrire('#cq', q); await e.quand(async () => JSON.stringify(await noms()) === JSON.stringify(n), q) }
  // Ses valeurs se copient d'un clic ; sa carte sort, si on le dit.
  await clic('.ct-noms button', 'Jeanne')
  await clic('#carte dd', '3 quai')
  await c.des(`[...document.querySelectorAll('#carte dd')].find((x) => x.textContent.includes('3 quai'))?.querySelector('[data-faire=copier]')`, 'x.click()')
  await e.quand(async () => await pressePapiers() === '3 quai de l’Atelier\n69100 Villeurbanne', 'l’adresse copiée')
  await c.enregistrerSous(join(d, 'jeanne.vcf'))
  await c.cliquer('#carte [data-faire=sortir]')
  await c.dit('est sorti du coffre, en clair')
  assert.match(readFileSync(join(d, 'jeanne.vcf'), 'utf8'), /FN:Jeanne DURAND\r\n[\s\S]*TITLE:Directrice technique/)
})

test('un courrier prend une adresse dans le carnet, et n’en reçoit rien de plus ; il peut aussi en donner une', { timeout: 90000 }, async () => {
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'courriers', { nouveau: 1 }))
  await w.waitForSelector('#sheet *')
  await w.click('[data-faire=contact]')
  await c.ouvrir(phrase)
  await c.quand('document.querySelector(".ct-choisir[open] [data-faire=prendre]")', 60000)
  await c.dit('reçoit son nom et son adresse, rien d’autre')
  // Deux adresses : deux lignes.
  assert.equal(await c.dans(`[...document.querySelectorAll('.ct-choisir [data-faire=prendre]')].filter((x) => x.textContent.includes('Jeanne')).length`), 2)
  await w.evaluate(() => { window.recu = null; window.etabli.sur('contact', (x) => { window.recu = x }) })
  await clic('.ct-choisir [data-faire=prendre]', 'Grenoble')
  await w.waitForFunction(() => document.querySelector('[data-k=dst_ville]').value === 'Grenoble')
  assert.deepEqual(await w.evaluate(() => window.recu), { dst_org: 'Fabrique du Rhône', dst_service: 'Directrice technique', dst_attn: 'Madame Jeanne DURAND', dst_adresse: '8 rue Verte', dst_cp: '38000', dst_ville: 'Grenoble', numero: 0 })
  assert.equal(await w.evaluate(() => document.querySelector('#appel').selectedOptions[0].textContent), 'Madame,', 'la formule suit la civilité')
  await w.click('.et-message button:has-text("Annuler")')
  await w.waitForFunction(() => document.querySelector('[data-k=dst_ville]').value === '')
  // On renonce : le courrier ne reçoit rien, et le coffre n'attend plus.
  await w.click('[data-faire=contact]')
  await c.quand('document.querySelector(".ct-choisir[open]")')
  await fermer()
  assert.match((await c.dans('window.coffre.demander("donner", 1, { dst_org: "x" })')).erreur, /Plus rien n’attend/)

  // Dans l'autre sens : le destinataire tapé, proposé au carnet ; rien n'est gardé sans qu'on le dise.
  for (const [k, v] of [['dst_org', 'Mairie d’Exempleville'], ['dst_attn', 'Monsieur Paul LEBLANC'], ['dst_adresse', '1 place de la Mairie'], ['dst_cp', '69000'], ['dst_ville', 'Lyon']]) await w.fill(`[data-k=${k}]`, v)
  await w.click('[data-faire=au-carnet]')
  await c.quand('document.querySelector(".ct-fiche[open]")')
  assert.deepEqual(await c.dans(`['civilite', 'prenom', 'nom', 'org', 'ville'].map((n) => document.querySelector('.ct-fiche [name=' + n + ']').value)`), ['Monsieur', 'Paul', 'LEBLANC', 'Mairie d’Exempleville', 'Lyon'])
  await fermer()
  assert.equal((await gardien('contacts')).length, 3)
  await w.click('[data-faire=au-carnet]')
  await c.quand('document.querySelector(".ct-fiche[open]")')
  await c.cliquer('.ct-fiche [type=submit]')
  await e.quand(async () => (await gardien('contacts')).length === 4, 'le contact gardé')
  await w.close()
  // Depuis la carte, un courrier neuf à cette adresse.
  await c.dit('Paul LEBLANC')
  await clic('.ct-noms button', 'Paul LEBLANC')
  const n = await e.ouvrant(() => c.cliquer('#carte [data-faire=ecrire]'))
  await n.waitForFunction(() => document.querySelector('[data-k=dst_attn]')?.value === 'Monsieur Paul LEBLANC')
  await n.close()
})

test('deux courriers demandent chacun un contact : chacun reçoit le sien', { timeout: 60000 }, async () => {
  const ouvrir = async (org) => { const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'courriers', { nouveau: 1 })); await w.waitForSelector('#sheet *'); await w.fill('[data-k=dst_org]', org); return w }
  const un = await ouvrir('Premier'), deux = await ouvrir('Second'), choisir = async (pour, qui) => { await c.quand(`document.querySelector('.ct-choisir[open]')?.innerText.includes(${JSON.stringify(pour)})`); await clic('.ct-choisir [data-faire=prendre]', qui) }
  await un.click('[data-faire=contact]')
  await c.quand('document.querySelector(".ct-choisir[open]")')
  await deux.click('[data-faire=contact]')
  // Demandé deux fois par le même : une seule fois à choisir.
  await un.click('[data-faire=contact]')
  await choisir('Premier', 'Paul LEBLANC')
  await choisir('Second', 'Grenoble')
  const nom = (w) => w.inputValue('[data-k=dst_attn]')
  await e.quand(async () => await nom(un) === 'Monsieur Paul LEBLANC' && await nom(deux) === 'Madame Jeanne DURAND', 'chacun le sien')
  await c.quand('!document.querySelector("dialog")')
  await un.close()
  await deux.close()
})

test('une candidature et l’atelier PDF se servent aussi du carnet', { timeout: 90000 }, async () => {
  const w = e.accueil
  await e.aller('candidatures/d')
  // Demandé depuis un formulaire qu'on a refermé : un autre, ouvert depuis, ne le reçoit pas.
  await w.click('[data-faire=modifier]')
  await w.click('#edition [data-faire=contact]')
  await c.quand('document.querySelector(".ct-choisir[open] [data-faire=prendre]")')
  await w.click('[data-faire=annuler-edition]')
  await w.click('[data-faire=modifier]')
  const avant = await w.inputValue('#edition [name=nom]')
  await clic('.ct-choisir [data-faire=prendre]', 'Paul')
  await w.waitForSelector('.et-message--ouvert:has-text("Le formulaire qui attendait ce contact est fermé")')
  assert.equal(await w.inputValue('#edition [name=nom]'), avant)
  await w.click('#edition [data-faire=contact]')
  await c.quand('document.querySelector(".ct-choisir[open] [data-faire=prendre]")')
  await clic('.ct-choisir [data-faire=prendre]', 'Villeurbanne')
  await w.waitForFunction(() => document.querySelector('#edition [name=nom]').value === 'Madame Jeanne DURAND')
  assert.deepEqual(await w.evaluate(() => ['adresse', 'fonction', 'org'].map((k) => document.querySelector(`#edition [name=${k}]`).value)), ['3 quai de l’Atelier\n69100 Villeurbanne', 'Directrice technique', 'Musée imaginaire'], 'le nom de la structure reste')
  await w.click('#edition [type=submit]')
  await w.click('.ca-fiche [data-faire=au-carnet]')
  await c.quand('document.querySelector(".ct-fiche[open]")')
  await c.dit('Il y a déjà un contact à ce nom, chez Fabrique du Rhône')
  await fermer()
  await w.click('.ca-fiche [data-faire=fermer]')
  // L'atelier PDF : les valeurs d'un contact, dans une case ou sur la page.
  mkdirSync(join(e.dossier, 'Fichiers', 'Apportés'), { recursive: true })
  writeFileSync(join(e.dossier, 'Fichiers', 'Apportés', 'convention.pdf'), await formulaire())
  const p = await e.ouvrant(() => e.appeler('fichiers.modifier', 'Apportés/convention.pdf'))
  await p.waitForSelector('.annotationLayer input[name=nom]')
  await p.click('#remplir summary')
  await p.click('#remplir [data-faire=contact]')
  await c.quand('document.querySelector(".ct-choisir[open] [data-faire=prendre]")')
  await p.evaluate(() => { window.recu = null; window.etabli.sur('contact', (x) => { window.recu = x }) })
  await clic('.ct-choisir [data-faire=prendre]', 'Jeanne')
  await p.waitForFunction(() => window.recu)
  const recu = await p.evaluate(() => window.recu)
  assert.equal(recu.titre, 'Jeanne DURAND')
  assert.ok(!JSON.stringify(recu).includes('Rappeler le matin'), 'la note ne sort pas')
  // Une valeur prise, puis un clic dans une case : elle s'y écrit. La case où l'on est déjà la reçoit tout de suite.
  await p.click('#valeurs [data-valeur="Jeanne DURAND"]')
  await p.click('.annotationLayer input[name=nom]')
  assert.equal(await p.inputValue('.annotationLayer input[name=nom]'), 'Jeanne DURAND')
  assert.equal(await p.isVisible('#astuce'), false, 'l’outil est rangé')
  await p.click('.annotationLayer input[name=entreprise]')
  await p.click('#remplir summary')
  await p.click('#valeurs [data-valeur="Fabrique du Rhône"]')
  assert.equal(await p.inputValue('.annotationLayer input[name=entreprise]'), 'Fabrique du Rhône')
  // Ailleurs, elle se pose sur la page.
  await p.click('#remplir summary')
  await p.click('#valeurs [data-valeur="38000 Grenoble"]')
  await p.click('.pd-page .pd-cadre', { position: { x: 90, y: 620 } })
  assert.equal(await p.textContent('.pd-page .pd-pose--texte'), '38000 Grenoble')
  await p.close()
})

test('un mot de passe se tire au hasard, se copie sans se montrer, et quitte le presse-papiers', { timeout: 90000 }, async () => {
  await c.nouveau('secret')
  await c.quand('document.querySelector(".se-fiche[open]")')
  await c.ecrire('.se-fiche [name=titre]', 'Exemple')
  await c.ecrire('.se-fiche [name=identifiant]', 'camille@exemple.fr')
  await c.cliquer('.se-fiche [data-faire=tirer]')
  await c.quand('document.querySelector(".se-mot").value.length === 20 && document.querySelector(".se-mot").type === "text"')
  const tire = await c.dans('document.querySelector(".se-mot").value')
  // Copier vaut enregistrer.
  await c.cliquer('.se-fiche [data-faire=copier][data-quoi=motdepasse]')
  await c.dit('Il s’efface du presse-papiers dans trente secondes')
  assert.equal(await pressePapiers(), tire)
  const [x] = await gardien('secrets')
  assert.equal(await gardien('motDePasse', x.id), tire)
  await c.ecrire('.se-mot', SECRET)
  await e.quand(async () => await gardien('motDePasse', x.id) === SECRET, 'le nouveau')
  await fermer()
  // Rouvert : la page ne l'a pas, tant qu'on ne le demande pas. Montré, il se cache tout seul.
  await clic('#liste .et-ligne__texte', 'Exemple')
  await c.quand('document.querySelector(".se-fiche[open]")')
  assert.deepEqual(await c.dans(`[document.querySelector('.se-mot').value, document.documentElement.outerHTML.includes(${JSON.stringify(SECRET)})]`), ['', false])
  await c.cliquer('.se-fiche [data-faire=montrer]')
  await c.quand(`document.querySelector('.se-mot').value === ${JSON.stringify(SECRET)}`)
  await c.cliquer('.se-fiche [data-faire=montrer]')
  assert.equal(await c.dans('document.querySelector(".se-mot").value'), '')
  assert.equal(await gardien('motDePasse', x.id), SECRET, 'le cacher ne l’efface pas')
  // Celui qu'on avait copié avant d'en taper un autre est peut-être déjà sur le site : l'historique l'a.
  assert.equal(await gardien('motDePasse', x.id, 0), tire)
  // Affiché, puis copié à la main : il s'efface comme avec le bouton.
  await c.cliquer('.se-fiche [data-faire=montrer]')
  await c.quand(`document.querySelector('.se-mot').value === ${JSON.stringify(SECRET)}`)
  await c.dans('(() => { const m = document.querySelector(".se-mot"); m.focus(); m.select(); return document.execCommand("copy") })()')
  await e.quand(async () => await pressePapiers() === SECRET, 'la copie faite à la main')
  await c.dit('Copié. Il s’efface du presse-papiers dans trente secondes')
  await fermer()
  await e.appeler('coffre.verrouiller')
  await e.quand(async () => await pressePapiers() === '', 'le presse-papiers vidé')
  await c.verrouille()
  await c.ouvrir(phrase)
  await c.dit('Se verrouille après')
  await c.onglet('secrets')
  // Depuis la liste : copié, puis le presse-papiers se vide quand on verrouille, l'écran ou le coffre ; ce qu'on a copié depuis y reste.
  for (const verrouiller of [() => e.app.evaluate(({ powerMonitor }) => { powerMonitor.emit('lock-screen') }), () => e.appeler('coffre.verrouiller')]) {
    await c.cliquer('#liste [data-faire=copier][data-quoi=motdepasse]')
    await e.quand(async () => await pressePapiers() === SECRET, 'la copie')
    await verrouiller()
    await e.quand(async () => await pressePapiers() === '', 'le presse-papiers vidé')
    await c.verrouille()
    await c.ouvrir(phrase)
    await c.dit('Se verrouille après')
    await c.onglet('secrets')
  }
  await c.cliquer('#liste [data-faire=copier][data-quoi=motdepasse]')
  await e.quand(async () => await pressePapiers() === SECRET, 'la copie')
  await e.app.evaluate(({ clipboard }) => clipboard.writeText('autre chose'))
  await e.app.evaluate(({ powerMonitor }) => { powerMonitor.emit('lock-screen') })
  await c.verrouille()
  assert.equal(await pressePapiers(), 'autre chose')
  await c.ouvrir(phrase)
  await c.dit('Se verrouille après')
})

test('l’export d’un navigateur entre au coffre ; tout ressortir demande la phrase ; et rien n’est en clair sur le disque', { timeout: 90000 }, async () => {
  await c.onglet('secrets')
  writeFileSync(join(d, 'export.csv'), `name,url,username,password\nBoutique,https://boutique.exemple,camille,${SECRET}\nVide,https://vide.exemple,x,\n`)
  await c.choisir([join(d, 'export.csv')])
  await c.cliquer('[data-faire=apporter]')
  await c.quand('document.querySelector("dialog[open]")')
  await c.dit('Apporter 1 mot de passe')
  await c.cliquer('dialog[open] [type=submit]')
  await c.dit('le même que')
  await c.enregistrerSous(join(d, 'sortie.csv'))
  const sortir = async (tape) => {
    await c.cliquer('[data-faire=sortir-tout]')
    await c.quand('document.querySelector("dialog[open]")')
    await c.cliquer('dialog[open] [type=submit]')
    await c.quand('document.querySelector("dialog[open] [name=valeur][type=password]")')
    await c.dans(`(() => { const x = document.querySelector('dialog[open]'); x.querySelector('[name=valeur]').value = ${JSON.stringify(tape)}; x.querySelector('[type=submit]').click() })()`)
  }
  await sortir('ce n’est pas elle')
  await c.dit('Ce n’est pas la bonne phrase')
  assert.ok(!readdirSync(d).includes('sortie.csv'))
  await sortir(phrase)
  await c.dit('2 mots de passe, est sorti du coffre, en clair')
  assert.equal(readFileSync(join(d, 'sortie.csv'), 'utf8').split(SECRET).length, 3)
  await e.appeler('coffre.verrouiller')
  await c.verrouille()
  const tous = (x) => readdirSync(x, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name))
  for (const f of [...tous(e.chemin('Coffre')), ...tous(e.config)]) {
    if (/LISEZ-MOI|Dictionaries|GPUCache|DawnCache/.test(f)) continue
    const o = readFileSync(f)
    for (const s of [SECRET, 'Jeanne', 'DURAND', 'Boutique', 'camille@']) for (const k of ['utf8', 'utf16le']) assert.ok(!o.includes(Buffer.from(s, k)), `${f} contient « ${s} »`)
  }
  assert.deepEqual(e.erreurs.filter((x) => !/Ce n’est pas la bonne phrase/.test(x)), [])
})
