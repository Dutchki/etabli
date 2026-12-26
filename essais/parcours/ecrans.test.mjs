import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { FICHE, FICHES, courrier, cv, dossierJetable, fausseImprimante, formulaire } from '../exemples.mjs'
import { depuisTexte, normaliser as normaliserTexte } from '../../interface/outils/textes/modele.js'
import { lancer } from './lancer.mjs'

// Pas les imprimantes de l'ordinateur où l'on essaie : il n'en a peut-être pas.
process.env.PATH = `${fausseImprimante().dossier}:${process.env.PATH}`

// De jour comme de nuit : tout texte se lit (4,5:1), rien ne dépasse, tout bouton a un nom.
const LUISANCE = `(() => {
  const lin = (v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  const L = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  const lire = (c) => (c.match(/[\\d.]+/g) || []).map(Number)
  const fond = (e) => { for (; e; e = e.parentElement) { const c = lire(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] > 0.98) return c } return [255, 255, 255] }
  const faibles = []
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('.sheet, .pd-cadre, [disabled], [inert], svg, option, datalist') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue
    const s = getComputedStyle(e)
    if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('.as-masque') || e.matches('.as-point')) continue
    const a = L(lire(s.color)), b = L(fond(e)), c = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), gros = parseFloat(s.fontSize) >= 24
    if (c < (gros ? 3 : 4.45)) faibles.push(c.toFixed(2) + ' ' + e.className + ' « ' + e.textContent.trim().slice(0, 40) + ' »')
  }
  const muets = [...document.querySelectorAll('button, a, input, select, textarea')].filter((e) => e.checkVisibility() && !(e.textContent.trim() || e.getAttribute('aria-label') || e.title || e.labels?.length)).map((e) => e.outerHTML.slice(0, 90))
  const depasse = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
  return { faibles, muets, depasse }
})()`

for (const nuit of [false, true]) {
  test(nuit ? 'la nuit' : 'le jour', async (t) => {
    process.env.ETABLI_COFFRE_TRAVAIL = '12' // un essai de phrase moins cher : l'application livrée l'ignore
    const e = await lancer({ nuit })
    const juger = async (page, ou) => { await page.waitForTimeout(250); const r = await page.evaluate(LUISANCE); await t.test(ou, () => assert.deepEqual(r, { faibles: [], muets: [], depasse: false })) }
    try {
      await juger(e.accueil, 'accueil vide')
      await e.appeler('fiche.ecrire', FICHE)
      await e.appeler('candidatures.ecrire', { candidatures: FICHES() })
      const c = await e.appeler('documents.creer', 'courriers', { titre: 'Fabrique', donnees: courrier(), candidature: 'a' })
      const v = await e.appeler('documents.creer', 'cv', { titre: 'Stage', donnees: { nom: 'Stage', base: 'stage', cv: cv() } })
      for (const r of ['accueil', 'outils', 'candidatures', 'candidatures/a', 'documents', 'pages', 'importer', 'reglages', 'accueil/modifier']) {
        await e.aller(r)
        await juger(e.accueil, r)
      }
      // Les quatre dispositions, avec des dossiers l'un dans l'autre, et « Nouveau ».
      const T = normaliserTexte({ nom: 'Notes', blocs: depuisTexte('# Une liste\n\nCe qu’il faut.\n\n- Un\n- Deux') }), x = await e.appeler('documents.creer', 'textes', { titre: 'Notes', donnees: T })
      await e.appeler('dossiers.ranger', [{ sorte: 'documents', id: x.id, nom: 'Chorale/Partitions' }, { sorte: 'crees', id: 'À classer', nom: 'À classer' }])
      await e.aller('documents')
      for (const vue of ['arbre', 'colonnes', 'liste', 'grille']) { await e.accueil.click(`[data-vue=${vue}]`); if (vue === 'colonnes') await e.accueil.click('.ex-colonne >> text=Chorale'); await juger(e.accueil, `documents, ${vue}`) }
      await e.accueil.click('.et-tete .et-menu--neuf summary')
      await juger(e.accueil, 'documents, nouveau')
      await e.accueil.keyboard.press('Escape')
      await e.accueil.click('[data-vue=liste]')
      await e.aller('documents/tout')
      await e.accueil.click('.et-ligne:has-text("Stage") summary')
      await juger(e.accueil, 'documents, tout, un menu ouvert')
      await e.accueil.click('.et-ligne:has-text("Stage") [data-faire=ranger]')
      await e.accueil.waitForSelector('.et-question .et-choix button')
      await juger(e.accueil, 'documents, ranger')
      await e.accueil.keyboard.press('Escape')
      await e.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(840, 600))
      for (const r of ['outils', 'candidatures', 'documents', 'importer', 'reglages', 'accueil/modifier', 'pages', 'accueil']) { await e.aller(r); await juger(e.accueil, `${r}, petite fenêtre`) }
      for (const [outil, id] of [['courriers', c.id], ['cv', v.id], ['textes', x.id]]) {
        const w = await e.ouvrant(() => e.appeler('documents.ouvrir', outil, { id }))
        await w.waitForSelector(outil === 'textes' ? 'body[data-pret]' : '#sheet *')
        await w.evaluate(() => { for (const d of document.querySelectorAll('details.at-bloc:not([hidden])')) d.open = true })
        await juger(w, outil)
        if (outil === 'textes') {
          for (const [sortie, attendu] of [['enregistrerSous', '.en-fenetre[open]'], ['imprimer', '#imp-corps [name=imprimante]']]) {
            await w.click(`[data-sortie=${sortie}]`)
            await w.waitForSelector(attendu)
            await juger(w, `${sortie === 'imprimer' ? 'imprimer' : 'enregistrer sous'}`)
            await w.keyboard.press('Escape')
            await w.waitForSelector('dialog', { state: 'detached' })
          }
        }
        await e.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((f) => !f.webContents.getURL().includes('/index.html#')).setContentSize(900, 620))
        await juger(w, `${outil}, petite fenêtre`)
        await w.close()
      }
      // Les sauvegardes : avant, réglées avec un souci, et chaque fenêtre. L'état est écrit à la main : rien n'est lancé.
      const conf = (n, x) => writeFileSync(join(e.config, n), JSON.stringify(x)), il = (j) => new Date(Date.now() - j * 864e5).toISOString()
      await e.aller('sauvegardes')
      await juger(e.accueil, 'sauvegardes, à commencer')
      const endroits = [{ id: 'ici', genre: 'ici', nom: 'Cet ordinateur' }, { id: 'disque-1', genre: 'disque', nom: 'Clé', chemin: '/media/clé/Sauvegardes Etabli' }, { id: 'serveur', genre: 'serveur', nom: '192.0.2.1', hote: '192.0.2.1', port: 2222, identite: 'ssh-ed25519 AAAA' }, { id: 'proton', genre: 'proton', nom: 'Proton Drive' }]
      conf('sauvegardes.json', { sauvegardes: 1, cle: Array(24).fill('abaisser').join('-'), feuille: null, suspendues: true, endroits: endroits.slice(0, 3) })
      const bien = { dernier: il(0), empreinte: 'x', versions: 12, essai: { date: il(3), fichiers: 214, octets: 1 }, erreur: null }
      conf('sauvegardes-etat.json', { passage: il(0), empreinte: 'x', endroits: { ici: bien, 'disque-1': { ...bien, erreur: { code: 'absent', dit: 'Ce disque n’est pas branché.', date: il(0), depuis: il(2) } }, serveur: { ...bien, erreur: { code: 'refuse', dit: 'Le serveur refuse la clé d’Établi. Relancez-y la commande de liaison.', date: il(0), depuis: il(1) } } } })
      await e.aller('accueil')
      await e.aller('sauvegardes')
      await juger(e.accueil, 'sauvegardes, suspendues, avec un souci')
      conf('sauvegardes.json', { sauvegardes: 1, cle: Array(24).fill('abaisser').join('-'), feuille: il(4), endroits })
      await e.aller('accueil')
      await e.accueil.waitForSelector('.et-note:has-text("Une sauvegarde à regarder")')
      await juger(e.accueil, 'accueil, une sauvegarde à regarder')
      await e.aller('sauvegardes')
      await juger(e.accueil, 'sauvegardes, partout')
      // Tout ce qui peut aller mal, d'un coup.
      const mal = (code, dit) => ({ ...bien, erreur: { code, dit, date: il(0), depuis: il(1) } })
      conf('sauvegardes-etat.json', { debut: il(1), passage: il(5), empreinte: 'x', liens: ['CV/raccourci'], souci: { code: 'vide-ici', dit: 'Le dossier d’Établi est vide, alors qu’il ne l’était pas à la dernière sauvegarde. Rien n’a été sauvegardé.', date: il(0), depuis: il(1) }, endroits: { ici: bien, 'disque-1': mal('vide', 'Les sauvegardes qui étaient sur ce disque n’y sont plus.'), serveur: mal('controle', 'Cette sauvegarde est abîmée : restic y trouve des erreurs.'), proton: { ...bien, empreinte: 'y', attend: il(20) } } })
      await e.aller('accueil')
      await e.accueil.waitForSelector('.et-note:has-text("Les sauvegardes ne se font plus")')
      await juger(e.accueil, 'accueil, les sauvegardes arrêtées')
      await e.aller('sauvegardes')
      await e.accueil.waitForSelector('[data-id=serveur] [data-faire=recommencer]')
      await juger(e.accueil, 'sauvegardes, tout va mal')
      for (const [faire, attendu] of [['feuille', 'dialog .co-mots'], ['proton', 'dialog #sa-proton button'], ['serveur', 'dialog form']]) {
        if (faire === 'proton') { conf('sauvegardes.json', { sauvegardes: 1, cle: Array(24).fill('abaisser').join('-'), feuille: il(4), endroits: endroits.slice(0, 2) }); await e.aller('accueil'); await e.aller('sauvegardes') }
        await e.accueil.click(`[data-faire=${faire}]`)
        await e.accueil.waitForSelector(attendu)
        await juger(e.accueil, `sauvegardes, la fenêtre « ${faire} »`)
        await e.accueil.keyboard.press('Escape')
        await e.accueil.waitForSelector('dialog', { state: 'detached' })
      }

      const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'pdf', { nouveau: 1 }))
      await w.waitForSelector('body[data-pret]')
      await juger(w, 'PDF vide')
      await w.evaluate(async (o) => { const { octets } = o, d = new DataTransfer(); d.items.add(new File([new Uint8Array(octets)], 'formulaire.pdf', { type: 'application/pdf' })); document.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })) }, { octets: [...await formulaire()] })
      await w.waitForSelector('.pd-vignette:nth-child(2)')
      await w.evaluate(() => { for (const d of document.querySelectorAll('details.at-bloc:not([hidden])')) d.open = true })
      await w.click('.pd-vignette')
      await juger(w, 'PDF')
      await w.click('[data-outil=date]')
      await juger(w, 'PDF, où cliquer')
      await w.click('.pd-page .pd-cadre')
      await juger(w, 'PDF, une date posée')
      await w.click('#remplir summary')
      await juger(w, 'PDF, remplir')
      await w.keyboard.press('Escape')
      await w.click('[data-outil=signature]')
      await w.waitForSelector('.pd-signer canvas')
      await juger(w, 'PDF, la signature')
      await w.keyboard.press('Escape')
      await w.click('[data-faire=etabli]')
      await w.waitForSelector('.et-prendre[open]')
      await juger(w, 'PDF, prendre dans Établi')
      await w.keyboard.press('Escape')
      await w.close()

      // Le coffre
      let k = await e.ouvrant(() => e.appeler('coffre.ouvrir'))
      await k.waitForSelector('body[data-pret]')
      await k.evaluate(() => window.coffre.demander('vue', 'liste'))
      await juger(k, 'coffre, à créer')
      await k.click('[data-faire=commencer]')
      await k.waitForSelector('.co-mots')
      await juger(k, 'coffre, la phrase')
      const phrase = (await k.$$eval('.co-mots li', (l) => l.map((x) => x.textContent))).join(' ')
      await k.fill('[name=phrase]', phrase)
      await k.click('button[type=submit]')
      await k.waitForSelector('[data-faire=imprimer-feuille]', { timeout: 60000 })
      await juger(k, 'coffre, la feuille de secours')
      await k.click('[data-faire=plus-tard]')
      await k.waitForSelector('.co-vide')
      await juger(k, 'coffre vide')
      await k.evaluate(async () => {
        const t = new TextEncoder(), mettre = (nom, champs) => window.coffre.gardien('ecrire', [nom, t.encode(nom), champs])
        const dans = (j) => new Date(Date.now() + j * 864e5).toISOString().slice(0, 10)
        await mettre('Passeport.txt', { dossier: 'Identité', expire: dans(40), note: 'Au nom de Camille' })
        await mettre('Assurance.txt', { dossier: 'Logement', expire: dans(-3) })
        const { valeur } = await mettre('Vieux contrat.txt', {})
        await window.coffre.gardien('jeter', [valeur.id])
        await window.coffre.gardien('ecrire', ['archive.zip', new Uint8Array(50), {}])
      })
      await k.fill('#cq', 'p')
      await k.fill('#cq', '')
      await k.waitForSelector('.et-ligne')
      await juger(k, 'coffre, les dossiers')
      await k.click('#choix [data-id=identite]')
      await juger(k, 'coffre, un type de papier')
      await k.click('#choix [data-id=tout]')
      await k.click('.et-ligne__texte >> text=Passeport')
      await k.waitForSelector('.co-vue textarea')
      await juger(k, 'coffre, une note')
      await k.keyboard.press('Escape')
      await k.click('.et-ligne__texte >> text=archive')
      await k.waitForSelector('.co-vue__rien')
      await juger(k, 'coffre, un autre format')
      await k.keyboard.press('Escape')
      await k.click('#choix [data-id=corbeille]')
      await k.waitForSelector('[data-faire=vider]')
      await juger(k, 'coffre, sa corbeille')
      // Les exemplaires : en faire un, le retrouver, revoir sa fiche ; et dans la plus petite fenêtre.
      await k.click('#choix [data-id=exemplaires]')
      await k.waitForSelector('#co-tape')
      await juger(k, 'coffre, aucun exemplaire')
      const petite = (oui) => e.app.evaluate(({ BrowserWindow }, t) => BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().startsWith('etabli://coffre')).setContentSize(...t), oui ? [760, 560] : [1180, 820])
      await k.evaluate(async (o) => { await window.coffre.gardien('ecrire', ['bail.pdf', new Uint8Array(o), { genre: 'logement' }]); await window.coffre.gardien('creerSignature', [{ nom: 'Camille MARTIN' }]) }, [...await formulaire()])
      const sorti = join(dossierJetable('sortie'), 'bail.pdf')
      await e.app.evaluate(({ dialog }, x) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: x }); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [x] }) }, sorti)
      await k.click('#choix [data-id=tout]')
      await k.click('.et-ligne__texte >> text=bail')
      await k.click('.co-document [data-faire=exemplaire]')
      await k.waitForSelector('.co-exemplaire[open]')
      for (const x of ['filigrane', 'signature']) await k.check(`.co-exemplaire [name=${x}]`)
      await k.fill('.co-exemplaire [name=pour]', 'Agence immobilière d’Exempleville, au nom beaucoup trop long pour tenir sur une ligne')
      await juger(k, 'coffre, un exemplaire à faire')
      await petite(true)
      await juger(k, 'coffre, un exemplaire à faire, petite fenêtre')
      await petite(false)
      for (const x of ['imprimee', 'cachee', 'filigrane']) await k.uncheck(`.co-exemplaire [name=${x}]`)
      await juger(k, 'coffre, un exemplaire sans marque')
      for (const x of ['imprimee', 'cachee']) await k.check(`.co-exemplaire [name=${x}]`)
      await k.click('.co-exemplaire [type=submit]')
      await k.waitForSelector('#co-donnes:has-text("Agence")', { timeout: 30000 })
      await juger(k, 'coffre, un document déjà donné')
      await k.keyboard.press('Escape')
      await k.click('#choix [data-id=exemplaires]')
      await k.click('[data-faire=retrouver]')
      await k.waitForSelector('#co-trouves .et-ligne')
      await juger(k, 'coffre, un exemplaire retrouvé')
      await k.click('#liste > .et-liste [data-faire=ouvrir-exemplaire]')
      await k.waitForSelector('.co-document[open] .co-details')
      await juger(k, 'coffre, la fiche d’un exemplaire')
      await k.keyboard.press('Escape')
      // Les dispositions, le carnet, les mots de passe, l'atelier PDF ; et chacun dans la plus petite fenêtre.
      await k.evaluate(async () => {
        const g = async (...x) => (await window.coffre.gardien(x[0], x.slice(1))).valeur
        await g('ranger', { documents: [{ id: (await g('lister', {})).find((y) => y.nom === 'archive.zip').id, dossier: 'Chorale/Partitions' }], dossiers: ['Chorale/Vide'] })
        await g('garderContact', null, { civilite: 'Madame', prenom: 'Jeanne', nom: 'DURAND', org: 'Fabrique du Rhône', tels: [{ num: '06 39 98 00 02', genre: 'mobile' }], adresses: [{ rue: '3 quai de l’Atelier', cp: '69100', ville: 'Villeurbanne' }], note: 'Rappeler' }, 'Travail')
        await g('garderContact', null, { org: 'Mairie d’Exempleville, service au nom beaucoup trop long pour tenir' }, '')
        for (const t of ['Exemple', 'Boutique']) await g('garderSecret', null, { titre: t, identifiant: 'camille@exemple.fr', adresse: `${t}.exemple`, motdepasse: 'le même', groupe: 'Achats' })
      })
      await k.click('#choix [data-id=dossiers]')
      for (const vue of ['grille', 'arbre', 'colonnes']) { await k.click(`[data-vue=${vue}]`); if (vue === 'colonnes') await k.click('.ex-colonne >> text=Chorale'); await juger(k, `coffre, ${vue}`); await petite(true); await juger(k, `coffre, ${vue}, petite fenêtre`); await petite(false) }
      await k.click('.et-menu--neuf summary')
      await juger(k, 'coffre, nouveau')
      await k.keyboard.press('Escape')
      for (const [onglet, ouvrir, attendu] of [['contacts', '#carte [data-faire=modifier]', '.ct-fiche[open]'], ['secrets', '.et-ligne__texte', '.se-fiche[open]']]) {
        await k.click(`[data-faire=onglet][data-id=${onglet}]`)
        await k.waitForSelector(ouvrir)
        await juger(k, `coffre, ${onglet}`)
        await petite(true)
        await juger(k, `coffre, ${onglet}, petite fenêtre`)
        await k.click(ouvrir)
        await k.waitForSelector(attendu)
        await juger(k, `coffre, ${onglet}, une fiche`)
        await petite(false)
        await k.keyboard.press('Escape')
        await k.waitForSelector('dialog', { state: 'detached' })
      }
      await k.click('[data-faire=onglet][data-id=papiers]')
      await k.click('.et-menu--neuf summary')
      await k.click('[data-quoi=pdf]')
      const cadre = await e.quand(() => k.frames().find((f) => f.url().startsWith('etabli://a')), 'le cadre de l’atelier')
      await cadre.waitForSelector('body[data-pret]')
      await juger(k, 'coffre, la barre de l’atelier')
      const jugerCadre = async (ou) => { const r = await cadre.evaluate(LUISANCE); await t.test(ou, () => assert.deepEqual(r, { faibles: [], muets: [], depasse: false })) }
      await jugerCadre('coffre, l’atelier vide')
      await petite(true)
      await jugerCadre('coffre, l’atelier vide, petite fenêtre')
      await petite(false)
      await cadre.click('.pd-depot [data-faire=coffre]')
      await k.waitForSelector('.et-prendre[open] [data-cle]')
      await juger(k, 'coffre, prendre un papier')
      await k.waitForTimeout(600) // elle s'ouvre à la demande de l'atelier : un clic trop prompt n'y compte pas
      await k.click('.et-prendre [data-cle]')
      await k.click('.et-prendre [data-faire=prendre]')
      await cadre.waitForSelector('.pd-vignette')
      await cadre.evaluate(() => { for (const d of document.querySelectorAll('details.at-bloc:not([hidden])')) d.open = true })
      await jugerCadre('coffre, l’atelier')
      await cadre.click('#b-pdf')
      await k.waitForSelector('.en-fenetre[open]')
      await juger(k, 'coffre, enregistrer le PDF')
      await k.keyboard.press('Escape')
      await k.click('[data-faire=fermer-atelier]')
      await k.waitForSelector('.co-encours')
      await juger(k, 'coffre, un PDF commencé')
      await k.click('[data-faire=securite]')
      await k.waitForSelector('.co-securite[open]')
      await juger(k, 'coffre, la sécurité')
      await k.click('[data-faire=cle]')
      await k.fill('.et-question [name=valeur]', phrase)
      await k.click('.et-question [type=submit]')
      await k.waitForSelector('#co-nouvelle')
      await juger(k, 'coffre, une nouvelle phrase')
      await k.close()
      k = await e.ouvrant(() => e.appeler('coffre.ouvrir'))
      await k.waitForSelector('.co-seuil form')
      await juger(k, 'coffre verrouillé')
      await k.click('[data-faire=secours]')
      await k.waitForSelector('[name=mots]')
      await juger(k, 'coffre, avec la feuille')
      // Un coffre qui n'a pas la clé de celui d'avant.
      conf('coffre.json', { cle: 'une autre', cree: il(90), version: 40, documents: 9, date: il(2) })
      await k.click('[data-faire=seuil]')
      await k.fill('[name=phrase]', phrase)
      await k.click('button[type=submit]')
      await k.waitForSelector('[data-faire=admettre]', { timeout: 60000 })
      await juger(k, 'coffre, un doute')
      await k.close()
      assert.deepEqual(e.erreurs, [])
    } finally { await e.fermer() }
  })
}
