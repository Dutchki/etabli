import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FICHE, FICHES, courrier, cv } from '../exemples.mjs'
import { lancer } from './lancer.mjs'

// De jour comme de nuit : tout texte se lit (4,5:1), rien ne dépasse, tout bouton a un nom.
const LUISANCE = `(() => {
  const lin = (v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  const L = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  const lire = (c) => (c.match(/[\\d.]+/g) || []).map(Number)
  const fond = (e) => { for (; e; e = e.parentElement) { const c = lire(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] > 0.98) return c } return [255, 255, 255] }
  const faibles = []
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('.sheet, [disabled], svg, option, datalist') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue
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
    const e = await lancer({ nuit })
    const juger = async (page, ou) => { await page.waitForTimeout(250); const r = await page.evaluate(LUISANCE); await t.test(ou, () => assert.deepEqual(r, { faibles: [], muets: [], depasse: false })) }
    try {
      await juger(e.accueil, 'accueil vide')
      await e.appeler('fiche.ecrire', FICHE)
      await e.appeler('candidatures.ecrire', { candidatures: FICHES() })
      const c = await e.appeler('documents.creer', 'courriers', { titre: 'Fabrique', donnees: courrier(), candidature: 'a' })
      const v = await e.appeler('documents.creer', 'cv', { titre: 'Stage', donnees: { nom: 'Stage', base: 'stage', cv: cv() } })
      for (const r of ['accueil', 'candidatures', 'candidatures/a', 'documents', 'pages', 'importer', 'reglages']) {
        await e.aller(r)
        await juger(e.accueil, r)
      }
      await e.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(840, 600))
      for (const r of ['accueil', 'candidatures', 'documents', 'importer', 'reglages']) { await e.aller(r); await juger(e.accueil, `${r}, petite fenêtre`) }
      for (const [outil, id] of [['courriers', c.id], ['cv', v.id]]) {
        const w = await e.ouvrant(() => e.appeler('documents.ouvrir', outil, { id }))
        await w.waitForSelector('#sheet *')
        await w.evaluate(() => { for (const d of document.querySelectorAll('details.at-bloc:not([hidden])')) d.open = true })
        await juger(w, outil)
        await w.close()
      }
      assert.deepEqual(e.erreurs, [])
    } finally { await e.fermer() }
  })
}
