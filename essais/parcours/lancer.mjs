// Lance la vraie application, dans un dossier jetable, et la conduit comme une personne.
//   npm run parcours                 (avec un écran)
//   xvfb-run -a npm run parcours     (sans écran)
//   bash outils/sous-wayland.sh npm run parcours     (sans écran, comme sous GNOME et KDE)

import { _electron } from 'playwright-core'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { dossierJetable } from '../exemples.mjs'

const RACINE = resolve(import.meta.dirname, '..', '..')
const executablePath = process.env.ETABLI_BINAIRE || createRequire(import.meta.url)('electron')

export async function lancer({ dossier = dossierJetable('donnees'), config = dossierJetable('config'), fichiers = [], nuit = false } = {}) {
  const app = await _electron.launch({
    executablePath,
    cwd: RACINE,
    args: [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), ...(process.env.ETABLI_BINAIRE ? [] : ['.']), ...fichiers],
    env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: '', ETABLI_DOSSIER: dossier, ETABLI_CONFIG: config },
  })
  const erreurs = []
  const ecouter = (p) => {
    p.on('pageerror', (e) => erreurs.push(e.stack))
    p.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()) })
  }
  app.on('window', ecouter)
  // Rien ne s'ouvre vraiment pendant un essai : on note ce qui l'aurait été.
  await app.evaluate(({ shell }) => {
    globalThis.ouverts = []
    shell.openPath = async (c) => { globalThis.ouverts.push(c); return '' }
    shell.showItemInFolder = (c) => { globalThis.ouverts.push(c) }
    shell.openExternal = async (u) => { globalThis.ouverts.push(u) }
  })

  const quand = async (action, ce, delai = 10000) => {
    const fin = Date.now() + delai
    for (;;) {
      const r = await action()
      if (r) return r
      if (Date.now() > fin) throw new Error(`Rien au bout de ${delai / 1000} s : ${ce}`)
      await new Promise((ok) => { setTimeout(ok, 50) })
    }
  }
  // Une fenêtre chargée mais cachée ne sert à personne : sous Wayland, « ready-to-show » n'arrive pas.
  const affichees = () => quand(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().every((f) => f.isVisible())), 'l’affichage de chaque fenêtre')
  const fenetre = async (debut, delai) => {
    const p = await quand(() => app.context().pages().find((x) => x.url().startsWith(debut)), debut, delai)
    await affichees()
    return p
  }
  const accueil = await fenetre('etabli://app/index.html', 40000) // une machine chargée met du temps à lancer Chromium
  ecouter(accueil)
  await accueil.waitForSelector('#vue > *')
  // Une fois l'application prête : elle lit son propre réglage en démarrant, et remettrait le jour.
  if (nuit) { await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'dark' }); await accueil.waitForFunction(() => document.documentElement.dataset.theme === 'nuit') }

  return {
    app, accueil, dossier, config, erreurs, fenetre, quand,
    aller: async (ou) => { await accueil.evaluate((x) => { location.hash = x }, ou); await accueil.waitForSelector(`#vue[data-rubrique="${ou.split('/')[0]}"] > *`) },
    appeler: (...a) => accueil.evaluate(async (x) => { const r = await window.etabli.appeler(...x); if (r.erreur) throw new Error(r.erreur); return r.valeur }, a),
    /** Une nouvelle fenêtre s'ouvre quand on fait `action`. */
    ouvrant: async (action) => { const [w] = await Promise.all([app.waitForEvent('window'), action()]); await w.waitForLoadState('load'); await affichees(); return w },
    ouverts: () => app.evaluate(() => globalThis.ouverts),
    fermer: async () => { await app.close() },
    chemin: (...x) => join(dossier, ...x),
  }
}

/** La place d'un élément sur la feuille, en millimètres, sans dépendre du zoom. */
export const surFeuille = (page, selecteur) => page.evaluate((s) => {
  const f = document.getElementById('sheet').getBoundingClientRect(), e = document.querySelector(s).getBoundingClientRect(), k = 210 / f.width
  const mm = (x) => Math.round(x * k * 10) / 10
  return { x: mm(e.left - f.left), y: mm(e.top - f.top), l: mm(e.width), h: mm(e.height) }
}, selecteur)

/** Combien de pages dans un PDF, et leur taille en points. */
export function lirePdf(octets) {
  const t = octets.toString('latin1')
  return { pages: (t.match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length, taille: /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(t)?.slice(1).map((x) => Math.round(+x)), titre: /\/Title/.test(t) }
}
