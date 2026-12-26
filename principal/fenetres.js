// Les fenêtres : l'accueil, une par document, une par page.

import { BrowserWindow, Menu, WebContentsView, app, dialog, ipcMain, nativeTheme, screen, session, shell } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { cheminLibre, ecrireFichier, ecrireJSON } from './dossier.js'
import { servirPage } from './protocole.js'

const RACINE = resolve(import.meta.dirname, '..')
const PONT = join(RACINE, 'pont', 'etabli.cjs')
const PONT_PAGE = join(RACINE, 'pont', 'page.cjs')
const ICONE = join(RACINE, 'interface', 'icone', '256.png')
const APP = 'etabli://app'
const BARRE = 52 // hauteur de la barre au-dessus d'une page

/** Un lien vers l'extérieur s'ouvre dans le navigateur ou le logiciel de courrier, jamais ici. */
export function ouvrirDehors(url) {
  if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url)
}

/** Ouvre la fenêtre d'impression du système. Rend vrai si c'est parti, faux si la personne a renoncé. */
export const imprimer = (wc) => new Promise((ok, ko) => {
  wc.print({ silent: false, printBackground: true, margins: { marginType: 'none' } }, (fait, raison) => (fait || /cancell?ed/i.test(raison) ? ok(fait) : ko(new Error('L’impression n’est pas partie. Vérifiez l’imprimante, ou recopiez les mots à la main.'))))
})

/**
 * Où enregistrer une copie hors d'Établi : { chemin, remplacer }, ou null. Le nom proposé est toujours libre. Remplacer un
 * fichier se demande ici : toutes les fenêtres d'enregistrement ne le font pas, et seul un oui permet de l'écraser.
 * `sauf` : un fichier qui ne se remplace pas, celui dont vient la copie. `ici` : le dossier de la dernière fois.
 */
export async function choisirOu(fenetre, nom, { titre = 'Enregistrer une copie', sauf = null, ici = null } = {}) {
  const n = basename(String(nom)), x = extname(n), autre = (message, detail, ...plus) => dialog.showMessageBox(fenetre, { type: 'warning', title: titre, message, detail, buttons: ['Choisir un autre nom', ...plus], defaultId: 0, cancelId: 0 })
  for (let la = ici && existsSync(ici) ? ici : app.getPath('downloads'); ;) {
    const r = await dialog.showSaveDialog(fenetre, { title: titre, defaultPath: await cheminLibre(la, n.slice(0, n.length - x.length), x), filters: x ? [{ name: x.slice(1).toUpperCase(), extensions: [x.slice(1)] }] : [] }), c = r.filePath
    if (r.canceled || !c) return null
    la = dirname(c)
    const deja = await stat(c).catch(() => null), source = sauf && deja && await stat(String(sauf)).catch(() => null)
    if (source && source.dev === deja.dev && source.ino === deja.ino) { await autre('C’est le fichier d’origine.', 'L’exemplaire prendrait sa place, et vous ne l’auriez plus. Donnez-lui un autre nom.'); continue }
    if (deja && (await autre(`« ${basename(c)} » existe déjà.`, 'Le remplacer efface ce qu’il contient.', 'Le remplacer')).response !== 1) continue
    return { chemin: c, remplacer: !!deja }
  }
}

export class Fenetres {
  /** `surFermeture` reçoit l'outil dont une fenêtre vient de se fermer. */
  constructor({ reglages, pages, prevenir, surFermeture = () => {} }) {
    this.reglages = reglages
    this.pages = pages
    this.prevenir = prevenir
    this.surFermeture = surFermeture
    this.accueil = null
    this.documents = new Map() // id du document → fenêtre
    this.vues = new Map() // id de la page → { fenetre, vue }
    this.titres = new Map() // id de la page → son titre, pour ranger ce qu'elle télécharge
    this.places = {}
    this.fichierPlaces = join(app.getPath('userData'), 'fenetres.json')
    try { this.places = JSON.parse(readFileSync(this.fichierPlaces, 'utf8')) } catch { /* première fois */ }
  }

  /** Sauf celle qui se ferme à cet instant : lui parler serait une erreur. */
  toutes() { return BrowserWindow.getAllWindows().filter((f) => !f.isDestroyed() && f.webContents && !f.webContents.isDestroyed()) }
  diffuser(evenement, donnees, sauf = null) {
    for (const f of this.toutes()) if (f.webContents.id !== sauf) f.webContents.send(`etabli:${evenement}`, donnees)
  }

  /** `adresse` et `preferences` : pour une fenêtre qui n'est pas celle de l'interface (le coffre). */
  nouvelle(cle, chemin, { largeur = 1240, hauteur = 860, min = [820, 560], decalage = 0, adresse = `${APP}/${chemin}`, preferences = {} } = {}) {
    const p = this.places[cle] ?? {}
    const visible = p.x !== undefined && screen.getAllDisplays().some(({ workArea: a }) => p.x < a.x + a.width - 80 && p.x + p.width > a.x + 80 && p.y >= a.y - 10 && p.y < a.y + a.height - 80)
    const ecran = screen.getPrimaryDisplay().workAreaSize
    const f = new BrowserWindow({
      width: Math.min(p.width ?? largeur, ecran.width), height: Math.min(p.height ?? hauteur, ecran.height),
      ...(visible ? { x: p.x + decalage, y: p.y + decalage } : {}),
      minWidth: min[0], minHeight: min[1], show: false, title: 'Établi', icon: ICONE, autoHideMenuBar: true,
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#14181F' : '#FFFFFF',
      webPreferences: { preload: PONT, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, ...preferences },
    })
    if (p.maximisee) f.maximize()
    afficherPrete(f)
    const retenir = () => {
      if (f.isDestroyed() || f.isMinimized()) return
      this.places[cle] = { ...f.getNormalBounds(), maximisee: f.isMaximized() }
      clearTimeout(this.minuteur)
      this.minuteur = setTimeout(() => ecrireJSON(this.fichierPlaces, this.places).catch(() => {}), 500)
    }
    f.on('resize', retenir)
    f.on('move', retenir)
    f.webContents.setWindowOpenHandler(({ url }) => { ouvrirDehors(url); return { action: 'deny' } })
    const maison = new URL(adresse).host
    f.webContents.on('will-navigate', (e) => { if (!e.url.startsWith(`etabli://${maison}/`)) { e.preventDefault(); ouvrirDehors(e.url) } })
    menuContextuel(f.webContents)
    // Un vrai geste, vu d'ici : une page ne peut pas l'inventer.
    f.webContents.on('input-event', (_e, { type }) => { if (['mouseDown', 'rawKeyDown', 'keyDown', 'gestureTap'].includes(type)) f.geste = Date.now() })
    f.loadURL(adresse)
    return f
  }
  montrer(f) { montrer(f); return f }

  // ---------- l'accueil ----------
  ouvrirAccueil(ou = '') {
    if (this.accueil && !this.accueil.isDestroyed()) {
      montrer(this.accueil)
      if (ou) this.accueil.webContents.send('etabli:aller', ou)
      return this.accueil
    }
    const f = this.nouvelle('accueil', `index.html${ou ? `#${ou}` : ''}`)
    this.accueil = f
    fermerProprement(f)
    f.on('closed', () => { this.accueil = null })
    return f
  }

  // ---------- un document ----------
  /** `params` : { id } pour un document existant, ou de quoi en commencer un : { nouveau, candidature, modele, base }. */
  ouvrirDocument(outil, params) {
    const deja = params.id && this.documents.get(params.id)
    if (deja && !deja.isDestroyed()) { montrer(deja); if (params.faire) deja.webContents.send('etabli:faire', params.faire); return deja }
    const requete = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== ''))
    const f = this.nouvelle(outil, `outils/${outil}/index.html?${requete}`, { largeur: 1360, hauteur: 920, min: [900, 600], decalage: (this.documents.size % 5) * 28 })
    f.documentId = params.id ?? null
    if (params.id) this.documents.set(params.id, f)
    fermerProprement(f, outil === 'pdf' ? 15000 : undefined)
    f.on('closed', () => { if (f.documentId) this.documents.delete(f.documentId); this.surFermeture(outil) })
    return f
  }

  /** Des PDF ou des photos donnés à Établi : une fenêtre d'assemblage, qui vient les chercher. */
  ouvrirPdf(chemins, params = {}) {
    const f = this.ouvrirDocument('pdf', { nouveau: 1, recus: chemins.length || null, ...params })
    f.recus = chemins
    return f
  }

  /** Un nouveau document vient d'être créé dans cette fenêtre : elle est maintenant la sienne. */
  adopter(webContents, id) {
    const f = BrowserWindow.fromWebContents(webContents)
    if (!f || f === this.accueil) return
    f.documentId = id
    this.documents.set(id, f)
  }

  // ---------- une page ----------
  async ouvrirPage(id) {
    const deja = this.vues.get(id)
    if (deja && !deja.fenetre.isDestroyed()) { montrer(deja.fenetre); return deja.fenetre }
    this.titres.set(id, (await this.pages.lire(id)).titre)
    const f = this.nouvelle(`page-${id}`, `page/index.html?id=${encodeURIComponent(id)}`, { largeur: 1200, hauteur: 860, min: [420, 480] })
    const espace = this.session(id)
    const vue = new WebContentsView({ webPreferences: { session: espace, preload: PONT_PAGE, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true } })
    this.vues.set(id, { fenetre: f, vue })
    f.contentView.addChildView(vue)
    const caler = () => { const [w, h] = f.getContentSize(); vue.setBounds({ x: 0, y: BARRE, width: w, height: Math.max(0, h - BARRE) }) }
    caler()
    f.on('resize', caler)
    f.on('enter-full-screen', caler)
    f.on('leave-full-screen', caler)
    vue.webContents.setWindowOpenHandler(({ url }) => { ouvrirDehors(url); return { action: 'deny' } })
    vue.webContents.on('will-navigate', (e) => { if (!e.url.startsWith(`page://${id}/`)) { e.preventDefault(); ouvrirDehors(e.url) } })
    vue.webContents.on('will-prevent-unload', (e) => e.preventDefault()) // « Quitter la page ? » : les données sont gardées
    menuContextuel(vue.webContents)
    raccourcisPage(vue.webContents, f)
    vue.webContents.loadURL(`page://${id}/`)
    f.on('focus', () => vue.webContents.focus())
    f.on('close', () => { vue.webContents.close({ waitForBeforeUnload: false }) })
    f.on('closed', () => { this.vues.delete(id) })
    return f
  }

  session(id) {
    const s = session.fromPartition(`persist:page-${id}`)
    if (s.etabliPrete) return s
    s.etabliPrete = true
    s.protocol.handle('page', servirPage(id, () => this.pages.html(id)))
    corriger(s)
    const permis = ['clipboard-sanitized-write', 'clipboard-read', 'fullscreen', 'notifications']
    s.setPermissionRequestHandler((_wc, demande, repondre) => repondre(permis.includes(demande)))
    s.on('will-download', (_e, element) => {
      // Tout de suite, sans attendre : sinon Electron ouvre sa propre fenêtre d'enregistrement.
      const nom = element.getFilename() || 'fichier', ext = extname(nom)
      const chemin = this.pages.placePourFichier(this.titres.get(id) ?? id, basename(nom, ext), ext)
      element.setSavePath(chemin)
      element.once('done', (_ev, etat) => { if (etat === 'completed') this.fichierRange(id, chemin) })
    })
    return s
  }

  fichierRange(id, chemin) {
    const v = this.vues.get(id)
    if (v && !v.fenetre.isDestroyed()) v.fenetre.webContents.send('etabli:fichier', { nom: basename(chemin), chemin })
    this.prevenir('fichiers')
  }

  idDeVue(webContents) {
    for (const [id, { vue }] of this.vues) if (vue.webContents === webContents) return id
    return null
  }

  /** Le PDF de la page telle qu'elle est, rangé avec ses fichiers. */
  async pdfPage(id) {
    const v = this.vues.get(id)
    if (!v) throw new Error('Cette page n’est pas ouverte.')
    const octets = await v.vue.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true })
    const p = await this.pages.lire(id)
    const chemin = this.pages.placePourFichier(p.titre, v.vue.webContents.getTitle() || p.titre, '.pdf')
    await ecrireFichier(chemin, octets)
    this.fichierRange(id, chemin)
    return chemin
  }

  recharger(id) { this.vues.get(id)?.vue.webContents.loadURL(`page://${id}/`) }
  fermerPage(id) { const v = this.vues.get(id); if (v && !v.fenetre.isDestroyed()) v.fenetre.destroy() }

  /** Ce que les pages ont le droit de demander. */
  ecouterPages() {
    ipcMain.on('page:donnees', async (e) => {
      const id = this.idDeVue(e.sender)
      e.returnValue = id ? await this.pages.donnees(id) : null
    })
    ipcMain.on('page:garder', (e, texte) => {
      const id = this.idDeVue(e.sender)
      if (id) this.pages.garder(id, texte).catch(() => {})
    })
    ipcMain.on('page:imprimer', (e) => {
      const id = this.idDeVue(e.sender)
      if (id) this.pdfPage(id).then((chemin) => shell.openPath(chemin)).catch(() => {})
    })
    ipcMain.on('page:demander', async (e, texte, defaut) => {
      const id = this.idDeVue(e.sender)
      e.returnValue = id ? await this.demander(this.vues.get(id).fenetre, String(texte).slice(0, 500), String(defaut).slice(0, 2000)) : null
    })
  }

  demander(parent, texte, defaut) {
    return new Promise((repondre) => {
      const f = new BrowserWindow({ parent, modal: true, width: 460, height: 230, resizable: false, minimizable: false, show: false, autoHideMenuBar: true, title: 'Établi', webPreferences: { preload: PONT, contextIsolation: true, sandbox: true } })
      let reponse = null
      this.reponses ??= new Map()
      this.reponses.set(f.webContents.id, (r) => { reponse = r; f.close() })
      afficherPrete(f)
      f.on('closed', () => repondre(reponse))
      f.loadURL(`${APP}/page/demander.html?${new URLSearchParams({ texte, defaut })}`)
    })
  }
}

/** Montrer la fenêtre une fois dessinée. Sous Wayland, « ready-to-show » n'arrive jamais tant qu'elle est cachée : la fin du chargement le remplace. */
function afficherPrete(f) {
  const montrerUneFois = () => { if (!f.isDestroyed() && !f.isVisible()) f.show() }
  f.once('ready-to-show', montrerUneFois)
  f.webContents.once('did-finish-load', montrerUneFois)
}

function montrer(f) {
  if (f.isMinimized()) f.restore()
  f.show()
  f.focus()
}

/**
 * Avant de fermer, l'interface finit d'enregistrer ce qui vient d'être tapé, et ce qu'elle est en train de sortir. Si le disque refuse,
 * ou si elle ne dit rien pendant `delai`, la personne choisit : ce qu'elle a tapé n'est peut-être que dans cette fenêtre.
 */
function fermerProprement(f, delai = 5000) {
  let oui = false, attente = null, question = null
  const demander = async (o) => {
    question = new AbortController()
    const { signal } = question, { response } = await dialog.showMessageBox(f, { type: 'warning', title: 'Établi', defaultId: 0, cancelId: 0, signal, ...o })
    if (signal.aborted) return null // elle vient de répondre
    question = null
    return response === 1
  }
  const fermer = () => { oui = true; question?.abort(); if (!f.isDestroyed()) f.close() }
  const attendre = () => {
    attente = setTimeout(async () => {
      const r = await demander({ message: 'Établi n’a pas fini d’enregistrer cette fenêtre.', detail: 'Le disque est lent, ou la fenêtre ne répond plus.', buttons: ['Attendre', 'Fermer quand même'] })
      if (r) fermer()
      else if (r === false) attendre()
    }, delai)
  }
  /** Elle a fini. `souci` : pourquoi ce qui y est tapé n'est pas sur le disque. */
  f.fini = async (souci = '') => {
    if (oui || !attente) return
    clearTimeout(attente)
    if (!souci) return fermer()
    question?.abort()
    if (await demander({ message: 'Ce que vous venez d’écrire n’est pas enregistré.', detail: `${souci}\n\nRevenez à la fenêtre pour le copier ailleurs, ou faites de la place sur le disque.`, buttons: ['Revenir', 'Fermer quand même'] })) return fermer()
    attente = null
  }
  f.on('close', (e) => {
    if (oui || f.webContents.isCrashed()) return
    e.preventDefault()
    if (attente) return
    attendre()
    f.webContents.send('etabli:avant-fermeture')
  })
}

/** Le correcteur : français et anglais, avec les dictionnaires livrés. Jamais un autre serveur. */
export function corriger(s) {
  s.setSpellCheckerDictionaryDownloadURL('https://dictionnaires.invalid/')
  s.setSpellCheckerLanguages(['fr', 'en-US'].filter((l) => s.availableSpellCheckerLanguages.includes(l)))
}

function raccourcisPage(wc, f) {
  wc.on('before-input-event', (e, t) => {
    if (t.type !== 'keyDown' || !t.control) return
    if (t.key.toLowerCase() === 'w') { e.preventDefault(); f.close() }
    if (t.key.toLowerCase() === 'r') { e.preventDefault(); wc.reload() }
  })
}

/** Clic droit : corriger, couper, copier, coller. Electron n'en fournit pas. */
function menuContextuel(wc) {
  wc.on('context-menu', (_e, p) => {
    const m = []
    for (const mot of p.dictionarySuggestions.slice(0, 5)) m.push({ label: mot, click: () => wc.replaceMisspelling(mot) })
    if (p.misspelledWord) m.push({ label: 'Ajouter au dictionnaire', click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: 'separator' })
    if (p.linkURL && /^(https?|mailto):/.test(p.linkURL)) m.push({ label: 'Ouvrir le lien', click: () => ouvrirDehors(p.linkURL) }, { type: 'separator' })
    if (p.isEditable) m.push({ label: 'Annuler', role: 'undo', enabled: p.editFlags.canUndo }, { type: 'separator' }, { label: 'Couper', role: 'cut', enabled: p.editFlags.canCut })
    if (p.isEditable || p.selectionText) m.push({ label: 'Copier', role: 'copy', enabled: p.editFlags.canCopy })
    if (p.isEditable) m.push({ label: 'Coller', role: 'paste', enabled: p.editFlags.canPaste }, { label: 'Tout sélectionner', role: 'selectAll' })
    while (m.at(-1)?.type === 'separator') m.pop()
    if (m.length) Menu.buildFromTemplate(m).popup()
  })
}
