// De quoi conduire la fenêtre du coffre, comme une personne.

/**
 * La fenêtre du coffre, jointe par Electron : au verrouillage son programme est tué, ce que Playwright prend pour une panne.
 * `vue` : la disposition où la mettre ; en liste, les essais lisent des lignes.
 */
export async function coffreDe(e, { vue = 'liste' } = {}) {
  await e.appeler('coffre.ouvrir')
  const dans = (code, cadre = false) => e.app.evaluate(async ({ BrowserWindow }, [code, cadre]) => {
    // Une autre fenêtre se ferme peut-être à cet instant.
    const { mainFrame } = BrowserWindow.getAllWindows().find((w) => w.webContents && !w.webContents.isDestroyed() && w.webContents.getURL().startsWith('etabli://coffre')).webContents
    // Le document qu'on regarde, l'atelier PDF, ou la fenêtre elle-même. Les autres cadres, cachés, dessinent des aperçus.
    const ou = cadre === 'atelier' ? mainFrame.frames.find((f) => f.url.startsWith('etabli://a')) : cadre ? mainFrame.frames.find((f) => f.name === 'papier') : mainFrame
    // Une page tuée pendant qu'on l'interroge ne répond jamais : on n'attend pas toujours.
    return Promise.race([ou.executeJavaScript(code, true), new Promise((_ok, ko) => { setTimeout(() => ko(new Error('la fenêtre du coffre ne répond pas')), 4000) })])
  }, [code, cadre])
  const quand = (condition, delai = 15000, cadre = false) => e.quand(() => dans(`!!(${condition})`, cadre).catch(() => false), condition, delai)
  /** Attend que ce qu'on vise soit là, puis agit : une liste se remplit un instant après son titre. `x` : une expression qui le trouve. */
  const des = async (x, faire) => { await quand(x); return dans(`((x) => { ${faire} })(${x})`) }, un = (s) => `document.querySelector(${JSON.stringify(s)})`
  const dit = (texte, delai) => quand(`document.body?.innerText.includes(${JSON.stringify(texte)})`, delai) // une page qui se charge n'a pas encore de corps
  const c = {
    dans, quand, dit, des,
    texte: () => dans('document.body.innerText'),
    cliquer: (s) => des(un(s), 'x.click()'),
    ecrire: (s, t) => des(un(s), `x.focus(); x.value = ${JSON.stringify(t)}; x.dispatchEvent(new Event('input', { bubbles: true }))`),
    mots: () => dans('[...document.querySelectorAll(".co-mots li")].map((x) => x.textContent).join("-")'),
    /** Ouvre un document de la liste, et attend sa fenêtre : le gardien a peut-être autre chose à finir. */
    ligne: async (nom) => { await des(`[...document.querySelectorAll('.et-ligne__texte')].find((x) => x.textContent.includes(${JSON.stringify(nom)}))`, 'x.click()'); await quand('document.querySelector(".co-document[open]")') },
    programmes: () => e.app.evaluate(({ BrowserWindow, app }) => ({
      fenetre: [...new Set(BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('etabli://coffre')).webContents.mainFrame.framesInSubtree.map((x) => x.osProcessId))],
      gardien: app.getAppMetrics().find((m) => m.type === 'Utility' && m.serviceName?.startsWith('node.'))?.pid,
      reste: BrowserWindow.getAllWindows().filter((w) => !w.webContents.getURL().startsWith('etabli://coffre')).map((w) => w.webContents.getOSProcessId()),
    })),
    choisir: (chemins) => e.app.evaluate(({ dialog }, l) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: l }) }, chemins),
    enregistrerSous: (chemin) => e.app.evaluate(({ dialog }, x) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: x }) }, chemin),
    /** « Nouveau », puis : fichiers, note, pdf, dossier, contact, secret. */
    nouveau: (quoi) => c.cliquer(`[data-faire=neuf][data-quoi=${quoi}]`),
    onglet: async (id) => { await c.cliquer(`[data-faire=onglet][data-id=${id}]`); await quand(`document.querySelector('[data-faire=onglet][data-id=${id}][aria-current]') && document.querySelector('#ecran h1')`) },
    ouvrir: async (phrase) => { await c.ecrire('[name=phrase]', phrase); await c.cliquer('button[type=submit]') },
    fermer: async () => { await dans('document.querySelector("dialog").close()'); await quand('!document.querySelector("dialog")') },
    verrouille: () => quand('document.body?.dataset.pret && document.querySelector(".co-seuil [name=phrase]")'),
  }
  await quand('document.body?.dataset.pret')
  if (vue) await dans(`window.coffre.demander('vue', ${JSON.stringify(vue)})`)
  return c
}
/** Crée un coffre : rend sa phrase et ses 24 mots, la feuille de secours étant à l'écran. */
export async function creer(c) {
  await c.cliquer('[data-faire=commencer]')
  await c.quand('document.querySelectorAll(".co-mots li").length === 8')
  const phrase = await c.mots()
  await c.ouvrir(phrase.split('-').map((m) => m.slice(0, 4)).join(' '))
  await c.quand('document.querySelectorAll(".co-mots li").length === 24', 90000)
  return { phrase, mots: await c.mots() }
}
