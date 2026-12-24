import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FICHE, FICHES, courrier, cv, formulaire } from '../exemples.mjs'
import { lancer } from './lancer.mjs'

// De jour comme de nuit : tout texte se lit (4,5:1), rien ne dépasse, tout bouton a un nom.
const LUISANCE = `(() => {
  const lin = (v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  const L = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  const lire = (c) => (c.match(/[\\d.]+/g) || []).map(Number)
  const fond = (e) => { for (; e; e = e.parentElement) { const c = lire(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] > 0.98) return c } return [255, 255, 255] }
  const faibles = []
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('.sheet, .pd-cadre, [disabled], svg, option, datalist') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue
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
      for (const r of ['accueil', 'outils', 'candidatures', 'candidatures/a', 'documents', 'pages', 'importer', 'reglages', 'accueil/modifier']) {
        await e.aller(r)
        await juger(e.accueil, r)
      }
      await e.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(840, 600))
      for (const r of ['outils', 'candidatures', 'documents', 'importer', 'reglages', 'accueil/modifier', 'pages', 'accueil']) { await e.aller(r); await juger(e.accueil, `${r}, petite fenêtre`) }
      for (const [outil, id] of [['courriers', c.id], ['cv', v.id]]) {
        const w = await e.ouvrant(() => e.appeler('documents.ouvrir', outil, { id }))
        await w.waitForSelector('#sheet *')
        await w.evaluate(() => { for (const d of document.querySelectorAll('details.at-bloc:not([hidden])')) d.open = true })
        await juger(w, outil)
        await w.close()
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
      await w.click('[data-outil=signature]')
      await w.waitForSelector('.pd-signer canvas')
      await juger(w, 'PDF, la signature')
      await w.keyboard.press('Escape')
      await w.click('[data-faire=etabli]')
      await w.waitForSelector('.pd-prendre[open]')
      await juger(w, 'PDF, prendre dans Établi')
      await w.keyboard.press('Escape')
      await w.close()
      assert.deepEqual(e.erreurs, [])
    } finally { await e.fermer() }
  })
}
