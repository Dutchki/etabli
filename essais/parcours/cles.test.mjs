// Ouvrir le coffre avec une clé USB, ou une clé de sécurité, et son code : dans la vraie fenêtre. Les clés sont simulées
// (essais/cle-simulee.mjs) ; le reste est vrai, outils de Debian compris.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { CleSimulee, ordinateurAuxCles } from '../cle-simulee.mjs'
import { la } from '../ordinateur.mjs'
import { coffreDe, creer } from './coffre.mjs'
import { lancer } from './lancer.mjs'

process.env.ETABLI_COFFRE_TRAVAIL = '12'
const CODE = 'x7kp-2mq9', PIN = '482915', OUTILS = la('fido2-token', 'fido2-cred', 'fido2-assert') ? false : 'fido2-tools n’est pas installé'
let e, o, c, phrase, usb, sienne
const remplir = async (champs) => { for (const [n, t] of Object.entries(champs)) await c.ecrire(`.co-cle [name=${n}]`, t) }
const securite = async () => { await c.cliquer('[data-faire=securite]'); await c.quand('document.querySelector("#co-cles [data-faire=usb]")') }

before(async () => {
  [o, e] = await Promise.all([ordinateurAuxCles(), lancer()])
  // Le gardien regarde ce que l'essai branche, et non cet ordinateur-ci. Rien, dans l'application livrée, ne permet de le demander.
  await e.app.evaluate(({ utilityProcess }, lieux) => { const f = utilityProcess.fork.bind(utilityProcess); utilityProcess.fork = (m, [a], x) => f(m, [JSON.stringify({ ...JSON.parse(a), lieux })], x) }, { ...o.lieux, patience: 0.2 })
  c = await coffreDe(e);
  ({ phrase } = await creer(c))
  await c.dans('[...document.querySelectorAll("button")].find((b) => b.textContent === "Plus tard").click()')
  await c.quand('document.querySelector("[data-faire=neuf]")')
})
after(async () => { await e?.fermer(); o?.fermer() })

test('ajouter une clé USB : elle se voit quand on la branche, et le code est vérifié', async () => {
  await securite()
  await c.cliquer('#co-cles [data-faire=usb]')
  await c.dit('Branchez une clé USB : elle apparaîtra ici')
  usb = o.usb('sdz')
  await c.quand('document.querySelector(".co-cle [name=point]:checked")')
  await remplir({ nom: 'Celle du trousseau', code: '15081999', encore: '15081999', phrase })
  await c.cliquer('.co-cle [type=submit]')
  await c.dit('ressemble à une date')
  await remplir({ code: CODE, encore: 'autre-chose' })
  await c.cliquer('.co-cle [type=submit]')
  await c.dit('ne sont pas les mêmes')
  await remplir({ encore: CODE })
  await c.cliquer('.co-cle [type=submit]')
  await c.quand('!document.querySelector(".co-cle")', 20000)
  await c.dit('« Celle du trousseau » ouvre maintenant ce coffre')
  assert.equal(readdirSync(usb.point).length, 1)
})

test('verrouillé, la clé branchée demande son code ; retirée, le coffre se verrouille', async () => {
  await e.appeler('coffre.verrouiller')
  await c.quand('document.querySelector("[data-seuil] [name=code]")')
  await c.ecrire('[name=code]', 'pas celui-là')
  await c.cliquer('[data-seuil] [type=submit]')
  await c.dit('Ce n’est pas le bon code')
  // La phrase reste à un clic, et la clé aussi.
  await c.cliquer('[data-faire=par-phrase]')
  await c.dit('Votre clé est branchée')
  await c.cliquer('[data-faire=par-cle]')
  await c.ecrire('[name=code]', CODE)
  await c.cliquer('[data-seuil] [type=submit]')
  await c.quand('document.querySelector("[data-faire=neuf]")', 20000)
  usb.retirer()
  await c.quand('document.querySelector("[data-seuil] [name=phrase]")', 8000)
  await c.dit('La clé qui avait ouvert le coffre a été retirée')
  await c.dit('Ou branchez votre clé')
  // Ce qui est en train d'être tapé n'est pas balayé par une clé qu'on branche.
  await c.ecrire('[name=phrase]', phrase.slice(0, 9))
  usb = o.usb('sdz', { point: usb.point })
  await c.dit('Ouvrir avec son code')
  assert.equal(await c.dans('document.querySelector("[name=phrase]").value'), phrase.slice(0, 9))
  await c.ecrire('[name=phrase]', '')
  await c.cliquer('[data-faire=par-cle]')
  await c.quand('document.querySelector("[data-seuil] [name=code]")')
})

test('phrase oubliée, clé branchée : son code permet d’en mettre une autre', async () => {
  await c.ecrire('[name=code]', CODE)
  await c.cliquer('[data-seuil] [type=submit]')
  await c.quand('document.querySelector("[data-faire=neuf]")', 20000)
  await securite()
  await c.cliquer('.co-securite [data-faire=phrase]')
  await c.dit('Je l’ai oubliée : prendre le code de la clé USB « SDZ »')
  await c.cliquer('.et-question [data-valeur="0"]')
  await c.dit('LE CODE DE LA CLÉ USB « SDZ »')
  await c.ecrire('.et-question [name=valeur]', CODE)
  await c.cliquer('.et-question [type=submit]')
  await c.quand('document.querySelectorAll(".et-question .co-mots li").length === 8')
  const neuve = await c.mots()
  await c.ecrire('.et-question [name=phrase]', neuve)
  await c.cliquer('.et-question [type=submit]')
  await c.dit('Votre phrase est changée')
  phrase = neuve
  await e.appeler('coffre.verrouiller')
  await c.quand('document.querySelector("[data-seuil] [name=code]")')
})

test('une clé USB qui ne répond plus : c’est dit, et la phrase ouvre', async () => {
  usb.figer()
  usb.ejecter() // le coffre l'avait vue : on la remet, et elle ne dit plus rien
  await c.quand('document.querySelector("[data-seuil] [name=phrase]")', 8000)
  usb.monter()
  await c.dit('Une clé USB ne répond pas', 12000)
  await c.ouvrir(phrase)
  await c.quand('document.querySelector("[data-faire=neuf]")', 20000)
  await securite()
  await c.cliquer('#co-cles [data-faire=usb]')
  await c.dit('Elle ne répond pas. Si aucune copie n’est en cours', 12000)
  assert.equal(await c.dans('!!document.querySelector(".co-cle [name=point]")'), false)
  const autre = o.usb('sdy')
  await c.quand('document.querySelector(".co-cle [name=point]:checked")?.value.endsWith("SDY")')
  autre.retirer()
  usb.figer(false)
  await c.cliquer('.co-cle [data-faire=fermer]')
  await c.quand('!document.querySelector(".co-cle")')
  usb.retirer()
  await e.appeler('coffre.verrouiller')
  usb = o.usb('sdz', { point: usb.point })
  await c.quand('document.querySelector("[data-seuil] [name=code]")', 40000)
})

test('sans y être obligé : une case, et la clé peut repartir', async () => {
  await c.ecrire('[name=code]', CODE)
  await c.cliquer('[data-seuil] [type=submit]')
  await c.quand('document.querySelector("[data-faire=neuf]")', 20000)
  await securite()
  await c.cliquer('#co-cles [data-retrait]')
  await c.quand('window.coffre.gardien("cles", []).then((r) => r.valeur.retrait === false)')
  usb.retirer()
  await new Promise((ok) => { setTimeout(ok, 2500) })
  assert.equal(await c.dans('!!document.querySelector("#co-cles")'), true, 'toujours ouvert')
  await c.cliquer('#co-cles [data-retrait]')
  await c.fermer()
})

test('une clé de sécurité neuve : son code, trois touches ; puis elle ouvre', { skip: OUTILS }, async () => {
  const cle = sienne = new CleSimulee(), autre = new CleSimulee()
  await securite()
  await c.cliquer('#co-cles [data-faire=fido]')
  await c.dit('Branchez-la : elle apparaîtra ici')
  const x = await o.fido(autre, 'hidraw4')
  await c.quand('document.querySelector(".co-cle [name=encore]")').catch(async (err) => { throw new Error(await c.texte(), { cause: err }) })
  x.retirer()
  await c.dit('Branchez-la : elle apparaîtra ici')
  const b = await o.fido(cle)
  await c.quand('document.querySelector(".co-cle [name=encore]")')
  Object.assign(cle, { touchee: false, patience: 20000 })
  await remplir({ nom: 'YubiKey', code: PIN, encore: PIN, phrase })
  await c.cliquer('.co-cle [type=submit]')
  await c.dit('une fois sur trois')
  cle.touchee = true
  await c.quand('!document.querySelector(".co-cle")', 20000)
  await c.dit('« YubiKey » ouvre maintenant ce coffre')
  assert.equal(cle.touches, 3)
  await e.appeler('coffre.verrouiller')
  await c.dit('Une clé de sécurité est branchée')
  cle.touchee = false
  await c.ecrire('[name=code]', '000111')
  await c.cliquer('[data-seuil] [type=submit]')
  await c.dit('Encore 7 essais')
  await c.ecrire('[name=code]', PIN)
  await c.cliquer('[data-seuil] [type=submit]')
  await c.dit('Touchez votre clé : son voyant clignote')
  cle.touchee = true
  await c.quand('document.querySelector("[data-faire=neuf]")', 20000)
  b.retirer()
  await c.quand('document.querySelector("[data-seuil] [name=phrase]")', 8000)
})

test('deux clés branchées : on choisit ; et l’on peut renoncer pendant qu’une attend d’être touchée', { skip: OUTILS }, async () => {
  const cle = new CleSimulee({ code: PIN, touchee: false })
  cle.patience = 30000
  usb = o.usb('sdz', { point: usb.point })
  await c.quand('document.querySelector("[data-seuil] [name=code]")')
  const b = await o.fido(cle)
  await c.quand('document.querySelector("[data-faire=autre-cle]")')
  await c.dit('Votre clé USB « SDZ » est branchée')
  await c.cliquer('[data-faire=autre-cle]')
  await c.dit('Une clé de sécurité est branchée')
  await c.ecrire('[name=code]', PIN)
  await c.cliquer('[data-seuil] [type=submit]')
  // Ce n'est pas une de celles de ce coffre : elle le dit sans qu'on la touche.
  await c.dit('n’est pas une de celles de ce coffre')
  b.retirer()
  await c.dit('Votre clé USB « SDZ » est branchée')
  usb.retirer()
  await c.quand('document.querySelector("[data-seuil] [name=phrase]")')
  // La bonne, qui attend qu'on la touche : on change d'avis, et plus rien n'attend.
  Object.assign(sienne, { touchee: false, patience: 30000 })
  const d = await o.fido(sienne)
  await c.dit('Une clé de sécurité est branchée')
  await c.ecrire('[name=code]', PIN)
  await c.cliquer('[data-seuil] [type=submit]')
  await c.dit('Touchez votre clé')
  const attendent = () => { try { return execFileSync('pgrep', ['-f', `^/usr/bin/fido2-assert .*${d.noeud}`], { encoding: 'utf8' }).trim().split('\n').length } catch { return 0 } }
  await e.quand(async () => attendent() === 1, 'l’outil qui attend')
  await c.cliquer('[data-faire=par-phrase]')
  await c.quand('document.querySelector("[data-seuil] [name=phrase]")')
  await e.quand(async () => attendent() === 0, 'l’outil arrêté')
  // Et si le coffre se ferme pendant qu'elle attend, l'outil, qui a le code, s'arrête avec le gardien.
  await c.cliquer('[data-faire=par-cle]')
  await c.ecrire('[name=code]', PIN)
  await c.cliquer('[data-seuil] [type=submit]')
  await e.quand(async () => attendent() === 1, 'l’outil qui attend')
  process.kill((await c.programmes()).gardien, 'SIGKILL')
  await e.quand(async () => attendent() === 0, 'l’outil arrêté avec le gardien')
  await c.quand('document.querySelector("[data-seuil] [name=code]:not(:disabled)")')
  d.retirer()
  await c.quand('document.querySelector("[data-seuil] [name=phrase]")')
})

test('retirer une clé : elle n’ouvre plus rien, et la phrase ouvre toujours', async () => {
  usb = o.usb('sdz', { point: usb.point })
  await c.quand('document.querySelector("[data-seuil] [name=code]")')
  await c.cliquer('[data-faire=par-phrase]')
  await c.ouvrir(phrase)
  await c.quand('document.querySelector("[data-faire=neuf]")', 20000)
  await securite()
  await c.dans('[...document.querySelectorAll("#co-cles [data-faire=retirer]")].find((b) => b.getAttribute("aria-label").includes("trousseau")).click()')
  await c.dit('Elle n’ouvrira plus ce coffre')
  assert.ok(!/C’est la seule/.test(await c.texte()), 'l’autre ouvre encore')
  await c.cliquer('.et-question [type=submit]')
  await c.dit('La clé est retirée')
  assert.deepEqual(readdirSync(usb.point), [], 'son fichier est parti aussi')
  assert.equal(readdirSync(join(e.dossier, 'Coffre', 'cles')).filter((n) => n.startsWith('usb-')).length, 0)
  if (!OUTILS) {
    await c.cliquer('#co-cles [data-faire=retirer]')
    await c.dit('C’est la seule. Il ne s’ouvrira plus qu’avec votre phrase ou la feuille de secours')
    await c.cliquer('.et-question [type=submit]')
    await c.quand('!document.querySelector("#co-cles [data-faire=retirer]")')
  }
  await e.appeler('coffre.verrouiller')
  await c.quand('document.querySelector("[data-seuil] [name=phrase]")')
  assert.deepEqual(e.erreurs, [])
})
