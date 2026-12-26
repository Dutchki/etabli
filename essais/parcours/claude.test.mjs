import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { connecter } from '../client.mjs'
import { FICHE, FICHES } from '../exemples.mjs'
import { lancer } from './lancer.mjs'

// Établi est ouvert, et Claude travaille en même temps, dans son propre programme.
let e, claude, id
before(async () => {
  e = await lancer()
  await e.appeler('fiche.ecrire', FICHE)
  await e.appeler('candidatures.ecrire', { candidatures: FICHES() })
  claude = connecter({ config: e.config }) // Établi a noté où sont ses documents : le connecteur le lit
})
after(async () => { assert.deepEqual(e.erreurs, []); await claude.fermer(); await e.fermer() })

const lettre = () => e.fenetre('etabli://app/outils/courriers/')

test('les réglages disent quand Claude est passé', async () => {
  await e.aller('reglages')
  assert.ok(!/Dernier contact/.test(await e.accueil.textContent('#claude')))
  await claude.bonjour()
  // On revient dans la fenêtre d'Établi.
  await e.quand(async () => { await e.accueil.evaluate(() => window.dispatchEvent(new Event('focus'))); return /Dernier contact avec Claude : aujourd’hui/.test(await e.accueil.textContent('#claude')) }, 'le dernier contact')
})

test('ce que Claude écrit apparaît tout seul, et se reconnaît', async () => {
  await e.aller('accueil')
  const r = await claude.outil('ecrire_courrier', { candidature: 'c', objet: 'Demande de stage', corps: 'Un premier texte.\n\nUn deuxième paragraphe.', destinataire: { nom: 'Madame Jeanne DURAND' } })
  id = r.id
  await e.accueil.waitForSelector('.et-ligne:has-text("Atelier des Pentes"):has-text("par Claude, à relire")')
  const w = await e.ouvrant(() => e.accueil.click('.et-ligne:has-text("par Claude, à relire") [data-faire=ouvrir]'))
  await w.waitForSelector('.corps')
  assert.match(await w.textContent('.dest.win'), /Madame Jeanne DURANDAtelier des Pentes/)
  assert.equal(await w.textContent('#etat'), 'Candidature : Atelier des Pentes · Écrit par Claude, à relire')
})

test('la fenêtre ouverte suit, et on peut refuser le changement', async () => {
  const w = await lettre()
  await claude.outil('modifier_courrier', { id, corps: 'Le texte de Claude.' })
  await w.waitForSelector('.corps:has-text("Le texte de Claude.")')
  assert.equal(await w.inputValue('[data-k=corps]'), 'Le texte de Claude.')
  await w.click('.et-message--ouvert:has-text("Claude a modifié ce document") button')
  await w.waitForSelector('.corps:has-text("Un premier texte.")')
  await e.quand(async () => (await e.appeler('documents.lire', id)).donnees.corps.startsWith('Un premier texte.'), 'le retour à la version d’avant')
  assert.equal((await e.appeler('documents.lire', id)).par, undefined)
})

test('taper pendant que Claude écrit : les deux restent', async () => {
  const w = await lettre()
  // La frappe attend encore son enregistrement quand Claude écrit.
  await w.evaluate(() => { const c = document.querySelector('[data-k=objet]'); c.focus(); c.value = 'Mon objet'; c.dispatchEvent(new Event('input', { bubbles: true })); c.setSelectionRange(3, 3) })
  await claude.outil('modifier_courrier', { id, corps: 'Le corps de Claude.' })
  await w.waitForSelector('.corps:has-text("Le corps de Claude.")')
  assert.equal(await w.inputValue('[data-k=objet]'), 'Mon objet')
  assert.deepEqual(await w.evaluate(() => [document.activeElement.dataset.k, document.activeElement.selectionStart]), ['objet', 3], 'le curseur n’a pas bougé')
  await e.quand(async () => { const { donnees: d } = await e.appeler('documents.lire', id); return d.objet === 'Mon objet' && d.corps === 'Le corps de Claude.' }, 'les deux changements réunis')
  await w.close()
})

test('les versions gardées se reprennent depuis la liste', async () => {
  await e.aller('documents')
  await e.accueil.click('[data-vue=liste]')
  await e.accueil.click('.et-ligne summary')
  await e.accueil.click('[data-faire=versions]')
  const lignes = await e.accueil.$$eval('dialog .et-ligne small', (l) => l.map((x) => x.textContent))
  assert.ok(lignes.includes('Avant une modification de Claude'), lignes.join(' | '))
  await e.accueil.click('dialog .et-ligne:last-child [data-faire=reprendre]')
  await e.accueil.click('.et-question button[type=submit]')
  await e.quand(async () => (await e.appeler('documents.lire', id)).donnees.corps.startsWith('Un premier texte.'), 'la première version')
})

test('le suivi ouvert suit aussi, sans perdre ce qu’on y change', async () => {
  await e.aller('candidatures/a')
  await claude.outil('noter_candidature', { id: 'a', type: 'reponse', texte: 'Réponse notée par Claude' })
  await e.accueil.waitForSelector('.ca-histoire li:has-text("Réponse notée par Claude")')
  assert.equal(await e.accueil.inputValue('#fs'), 'echange')
  // Le formulaire est ouvert ; Claude change un autre champ de la même fiche.
  await e.accueil.click('.ca-fiche [data-faire=modifier]')
  await e.accueil.fill('.ca-fiche [name=notes]', 'Ma note')
  await claude.outil('modifier_candidature', { id: 'a', changements: { canal: 'Téléphone', prochaine: { date: '2027-01-12', texte: 'Entretien' } } })
  await e.quand(async () => (await e.accueil.textContent('#lignes tr[data-id=a]')).includes('Téléphone'), 'la liste à jour')
  await e.accueil.click('#edition [type=submit]')
  await e.quand(async () => (await e.appeler('candidatures.lire')).candidatures.find((c) => c.id === 'a').notes === 'Ma note', 'la note')
  const a = (await e.appeler('candidatures.lire')).candidatures.find((c) => c.id === 'a')
  assert.deepEqual([a.canal, a.prochaine.texte, a.historique.at(-1).texte], ['Téléphone', 'Entretien', 'Réponse notée par Claude'])
})
