// La fenêtre du coffre, et tout ce qui la verrouille.
//
//   Le gardien (gardien.js) a la clé. La fenêtre a l'écran. Le reste d'Établi n'a ni l'un ni l'autre : il ne fait que
//   les mettre en relation, choisir des fichiers, et couper.
//
// La fenêtre a sa propre session, sans disque et sans réseau, et sa propre adresse : une page HTML ajoutée, l'atelier
// PDF ou le connecteur de Claude ne peuvent pas lui parler. Chaque document s'ouvre à une adresse au hasard, à lui seul.

import { BrowserWindow, MessageChannelMain, app, dialog, ipcMain, nativeTheme, powerMonitor, session, shell, utilityProcess } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { imprimer } from '../fenetres.js'
import { servirCoffre } from '../protocole.js'
import { Coffre, provisoireDe } from './coffre.js'
import { cheminLibre } from '../dossier.js'
import { Horodatage } from './horodatage.js'
import { fichiersDe, oublierVignettes } from './originaux.js'

const lancer = promisify(execFile)
const ADRESSE = 'etabli://coffre/coffre/index.html'
const PONT = resolve(import.meta.dirname, '..', '..', 'pont', 'coffre.cjs')
const GARDIEN = join(import.meta.dirname, 'gardien.js')
const MINUTE = 60 * 1000
/** Ce qu'on laisse au gardien pour finir d'écrire une note avant de l'arrêter. */
const PATIENCE = 5000
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms) })
export const DELAIS = [2, 5, 10, 15, 30, 60]

export class FenetreCoffre {
  constructor({ dossier, fenetres, reglages, prevenir, chercher }) {
    this.horodatage = new Horodatage(chercher)
    this.propositions = []
    Object.assign(this, { dossier, fenetres, reglages, prevenir, racine: dossier.chemin('Coffre'), fenetre: null, gardien: null, deverrouille: false, reste: false, dernier: 0, arrets: 0, permis: new Set(), sorties: new Set() })
    // Une copie ouverte ailleurs reste en mémoire vive : /run/user/<id> n'est jamais sur le disque.
    this.voir = join(process.env.XDG_RUNTIME_DIR || join('/run/user', String(process.getuid())), 'etabli-coffre')
    ipcMain.handle('coffre', async (e, action, ...donnees) => {
      // Seule la fenêtre du coffre, et pas une page qu'elle contiendrait.
      if (e.sender !== this.fenetre?.webContents || e.senderFrame !== e.sender.mainFrame || !e.senderFrame.url.startsWith(ADRESSE)) return { erreur: 'Demande refusée.' }
      if (!Object.hasOwn(this.actions, action)) return { erreur: `Action inconnue : ${action}` }
      try { return { valeur: await this.actions[action](...donnees) } } catch (x) { return { erreur: x?.message ?? String(x) } }
    })
    ipcMain.on('coffre:depart', (e) => { e.returnValue = e.sender === this.fenetre?.webContents ? { nuit: nativeTheme.shouldUseDarkColors } : null })
    for (const quand of ['suspend', 'lock-screen', 'shutdown']) powerMonitor.on(quand, () => this.verrouiller('L’ordinateur s’est mis en veille ou a été verrouillé.'))
    Coffre.reparer(this.racine).catch(() => {})
    this.oublierCopies()
  }

  get delai() { const d = this.reglages.lire('coffre.delai', 5); return DELAIS.includes(d) ? d : 5 }
  /** Ce que le reste d'Établi peut savoir : s'il y a un coffre, et s'il est ouvert. */
  async etat() { return { existe: await Coffre.existe(this.racine), ouvert: this.deverrouille } }

  // ---------- la fenêtre ----------
  ouvrir() {
    if (this.fenetre && !this.fenetre.isDestroyed()) return this.fenetres.montrer(this.fenetre)
    const s = session.fromPartition('coffre') // sans « persist: » : rien n'en est écrit sur le disque
    if (!s.etabliPrete) {
      s.etabliPrete = true
      s.protocol.handle('etabli', servirCoffre)
      s.setPermissionRequestHandler((_wc, _d, repondre) => repondre(false))
      s.setPermissionCheckHandler(() => false)
      s.webRequest.onBeforeRequest(({ url }, repondre) => repondre({ cancel: !/^(etabli|blob|data|devtools):/.test(url) }))
      s.setProxy({ mode: 'fixed_servers', proxyRules: 'socks5://127.0.0.1:9', proxyBypassRules: '<-loopback>' }) // une porte qui ne mène nulle part
      s.on('will-download', (e) => e.preventDefault())
    }
    const f = this.fenetres.nouvelle('coffre', '', { largeur: 1180, hauteur: 820, min: [760, 560], adresse: ADRESSE, preferences: { session: s, preload: PONT, spellcheck: false, devTools: !app.isPackaged } })
    this.fenetre = f
    f.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp') // le seul chemin qui ne passe pas par la session
    f.webContents.on('did-finish-load', () => { f.webContents.navigationHistory.clear(); this.relier() })
    f.webContents.on('render-process-gone', () => { if (!this.arret) this.verrouiller('La fenêtre du coffre s’est arrêtée.') })
    // Si l'un de ces programmes plantait, le système ne doit pas écrire sa mémoire sur le disque.
    f.webContents.on('did-frame-finish-load', () => { for (const p of this.programmes()) sansImage(p) })
    f.on('close', (e) => { if (this.gardien) { e.preventDefault(); this.fermerBien(f) } })
    f.on('closed', () => { this.fenetre = null; this.eteindre() })
    return f
  }

  /** Fermer, une fois rangé ce qui y est tapé. Si le disque le refuse, c'est à la personne de dire. */
  async fermerBien(f) {
    if (this.enFermeture) return
    this.enFermeture = true
    try {
      if (await this.rangerAvant()) {
        const { response } = await dialog.showMessageBox(f, { type: 'warning', title: 'Coffre', message: 'Ce que vous veniez d’écrire n’est pas enregistré.', detail: 'Revenez au coffre pour le copier ailleurs, ou faire de la place sur le disque.', buttons: ['Revenir', 'Fermer quand même'], defaultId: 0, cancelId: 0 })
        if (response === 0) return this.gardien?.postMessage('relacher')
      }
      await this.eteindre()
      if (!f.isDestroyed()) f.destroy()
    } finally { this.enFermeture = false }
  }
  /** La fenêtre a une seconde et demie pour ranger ce qui y est tapé ; le gardien lâche d'abord ce qui est long. Rend vrai s'il en reste. */
  async rangerAvant() {
    const f = this.fenetre
    if (!this.deverrouille || !f || f.isDestroyed()) return false
    try { this.gardien?.postMessage('presser') } catch { /* il vient de s'arrêter */ }
    await new Promise((ok) => { this.sauve = ok; f.webContents.send('coffre:avant'); setTimeout(ok, 1500) })
    return this.reste
  }

  /** Lance un gardien neuf, et met la fenêtre en relation avec lui. */
  relier() {
    const f = this.fenetre
    if (!f || f.isDestroyed()) return
    this.reste = false
    this.gardien?.kill()
    const g = this.gardien = utilityProcess.fork(GARDIEN, [JSON.stringify({ racine: this.racine, memoire: join(app.getPath('userData'), 'coffre.json'), voir: this.voir, ...(process.env.ETABLI_COFFRE_TRAVAIL && !app.isPackaged ? { travail: +process.env.ETABLI_COFFRE_TRAVAIL } : {}) })], { serviceName: 'Établi, coffre', stdio: 'ignore' })
    g.once('spawn', () => sansImage(g.pid))
    g.on('message', (m) => {
      if (this.gardien !== g) return // verrouillé entre-temps
      if (m === 'ouvert') this.ouvert()
      if (m === 'occupe') this.dernier = Date.now()
      if (m?.demande) this.porter(g, m)
      if (m?.montrer) shell.openPath(m.montrer).then((e) => { if (e) f.webContents.send('coffre:dire', 'Aucune application n’ouvre ce genre de fichier.') })
    })
    g.once('exit', () => {
      if (this.gardien !== g) return
      this.gardien = null
      if (this.deverrouille) return this.verrouiller('Le coffre s’est arrêté.')
      // Fermé, il n'y a rien à perdre : la fenêtre repart avec un autre, sauf s'il ne tient jamais debout.
      if (++this.arrets > 3) { dialog.showErrorBox('Le coffre ne démarre pas', 'Son programme s’arrête aussitôt lancé. Vos documents n’ont pas bougé. Redémarrez l’ordinateur, puis réessayez.'); return f.destroy() }
      this.motif = 'Le programme du coffre s’est arrêté. Recommencez.'
      this.recharger()
    })
    const { port1, port2 } = new MessageChannelMain()
    g.postMessage('port', [port1])
    f.webContents.postMessage('coffre:port', { delai: this.delai, motif: this.motif ?? '' }, [port2])
    this.motif = ''
  }

  /** Le gardien n'a pas de réseau. Il ne peut faire sortir d'ici que des empreintes, vers les serveurs qui les datent. */
  async porter(g, { demande, quoi, donnees }) {
    let r
    try { if (!['envoyer', 'suite', 'bloc'].includes(quoi)) throw new Error('Demande inconnue.'); r = { valeur: await this.horodatage[quoi](...donnees) } } catch (e) { r = { erreur: e?.message ?? String(e) } }
    try { g.postMessage({ reponse: demande, ...r }) } catch { /* verrouillé entre-temps */ }
  }

  /**
   * Un document d'Établi dont on veut un exemplaire : { nom, chemin, octets, pour }. Ce n'est qu'une proposition : la fenêtre la
   * montre une fois ouverte, et rien ne se fait sans qu'on le dise. Plusieurs attendent leur tour ; un document proposé deux
   * fois ne l'est qu'une, dans son dernier état.
   */
  proposer(p) {
    this.propositions = [...this.propositions.filter((x) => x.chemin !== p.chemin), { ...p, id: ++this.derniere, quand: Date.now() }]
    const la = this.deverrouille
    this.ouvrir()
    if (la) this.fenetre.webContents.send('coffre:proposition')
  }
  derniere = 0

  ouvert() {
    this.deverrouille = true
    this.arrets = 0
    this.dernier = Date.now()
    this.prevenir('coffre')
    this.retenirVeille()
    clearInterval(this.ronde)
    let tic = Date.now()
    this.ronde = setInterval(async () => {
      const saut = Date.now() - tic
      tic = Date.now()
      if (saut > 60000) return this.verrouiller('L’ordinateur s’est mis en veille.') // l'horloge a sauté : la veille est passée par là
      if (Date.now() - this.dernier > this.delai * MINUTE) return this.verrouiller(`Verrouillé après ${this.delai} minutes sans activité.`)
      if (await sessionFermee()) this.verrouiller('L’écran a été verrouillé.')
    }, 3000)
  }

  /** Tant que le coffre est ouvert, une mise en veille attend qu'il se soit verrouillé (cinq secondes au plus : le système compte). */
  retenirVeille() {
    this.rendreVeille()
    const p = this.veille = spawn('systemd-inhibit', ['--what=sleep', '--mode=delay', '--who=Établi', '--why=Verrouiller le coffre', 'cat'], { stdio: ['pipe', 'ignore', 'ignore'] })
    p.on('error', () => {}) // un système sans systemd
    p.stdin.on('error', () => {})
  }
  rendreVeille() { this.veille?.stdin.end(); this.veille = null }

  /** Arrête le gardien : la clé n'est plus nulle part. Une note qui s'écrit a quelques secondes pour finir ; une ouverture en cours, aucune. */
  async eteindre() {
    clearInterval(this.ronde)
    const g = this.gardien, etait = this.deverrouille
    this.gardien = null
    this.deverrouille = false
    this.permis.clear()
    if (g) {
      const mort = new Promise((ok) => { g.once('exit', ok) })
      if (etait) { g.postMessage('finir'); await Promise.race([mort, pause(PATIENCE)]) }
      try { process.kill(g.pid, 'SIGKILL') } catch { g.kill() }
      await Promise.race([mort, pause(2000)])
    }
    this.rendreVeille()
    await this.oublierCopies()
    if (etait) this.prevenir('coffre')
  }

  /** Verrouille : le gardien s'arrête, et la fenêtre aussi, avec tout ce qu'elle montrait. Une neuve la remplace. Même pendant une ouverture. */
  async verrouiller(motif = '') {
    if (this.enVerrouillage || !(this.gardien || this.deverrouille)) return
    this.enVerrouillage = true
    try { await this.couper(motif) } finally { this.enVerrouillage = false }
  }
  async couper(motif) {
    this.motif = await this.rangerAvant() ? `${motif} Vérifiez ce que vous veniez d’écrire : ce n’est peut-être pas enregistré.`.trim() : motif
    await Promise.all([this.eteindre(), this.arreterFenetre()])
    this.recharger()
  }
  /** Une page neuve, à une adresse neuve : Chromium remet sinon dans ses champs ce qui y était tapé. L'historique est vidé une fois chargée. */
  recharger() { if (this.fenetre && !this.fenetre.isDestroyed()) this.fenetre.loadURL(`${ADRESSE}?${Date.now()}`) }
  /** Arrête les programmes qui dessinent la fenêtre et la visionneuse. SIGKILL : le système n'en garde pas l'image. */
  async arreterFenetre() {
    const wc = this.fenetre && !this.fenetre.isDestroyed() ? this.fenetre.webContents : null
    if (!wc || wc.isCrashed()) return
    const programmes = this.programmes()
    await new Promise((ok) => {
      this.arret = true
      wc.once('render-process-gone', ok)
      for (const p of programmes) try { process.kill(p, 'SIGKILL') } catch { /* déjà fini */ }
      setTimeout(ok, 3000)
    })
    this.arret = false
  }
  programmes() { try { return [...new Set(this.fenetre.webContents.mainFrame.framesInSubtree.map((x) => x.osProcessId))].filter((p) => p > 1) } catch { return [] } }

  /** Les copies en mémoire vive ; et ce qu'une sortie coupée net aurait laissé à côté du fichier demandé. */
  async oublierCopies() {
    await rm(this.voir, { recursive: true, force: true }).catch(() => {})
    for (const c of this.sorties) await rm(provisoireDe(c), { force: true }).catch(() => {})
    this.sorties.clear()
  }

  // ---------- ce que la fenêtre peut demander ici ----------
  actions = {
    activite: () => { this.dernier = Date.now() },
    sauve: () => { this.sauve?.() },
    /** Ce qui est tapé et pas encore rangé : y en a-t-il ? */
    reste: (oui) => { this.reste = !!oui },
    verrouiller: () => { this.verrouiller() },
    delai: async (d) => { if (DELAIS.includes(d)) await this.reglages.ecrire('coffre.delai', d); return this.delai },
    choisir: async () => {
      const r = await dialog.showOpenDialog(this.fenetre, { title: 'Mettre au coffre', properties: ['openFile', 'multiSelections'] })
      for (const c of r.filePaths) this.permis.add(c)
      return r.filePaths.map((chemin) => ({ chemin }))
    },
    /** Un seul fichier, à regarder ou dont faire un exemplaire : il n'entre pas au coffre. */
    choisirUn: async (titre) => (await dialog.showOpenDialog(this.fenetre, { title: String(titre).slice(0, 80), properties: ['openFile'], filters: [{ name: 'PDF et images', extensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'avif'] }] })).filePaths[0] ?? null,
    /** La première qui attend. Vieille d'une heure, elle surprendrait : elle est oubliée. Elle reste tant que la fenêtre n'a pas dit l'avoir vue, même si le coffre se verrouille entre-temps. */
    proposition: () => {
      this.propositions = this.propositions.filter((x) => Date.now() - x.quand < 60 * MINUTE)
      const [p] = this.propositions
      return p ? { id: p.id, nom: p.nom, chemin: p.chemin, octets: p.octets, pour: p.pour, reste: this.propositions.length - 1 } : null
    },
    propositionVue: (id) => { this.propositions = this.propositions.filter((x) => x.id !== id) },
    /** Un coffre d'avant, sorti d'une sauvegarde : son dossier, ou celui qui le contient. */
    choisirCoffre: async () => {
      const r = await dialog.showOpenDialog(this.fenetre, { title: 'Le dossier du coffre d’avant', buttonLabel: 'Choisir', defaultPath: app.getPath('downloads'), properties: ['openDirectory'] }), d = r.filePaths[0]
      if (!d) return null
      return existsSync(join(d, 'Coffre', 'index.age')) ? join(d, 'Coffre') : d
    },
    /** Des fichiers déposés. Un dossier donne les siens, rangés sous son nom. */
    deposes: async (chemins) => {
      const l = (await Promise.all(chemins.map(async (c) => fichiersDe(String(c))))).flat()
      if (l.length > 500) throw new Error('Il y a plus de 500 fichiers là-dedans : déposez-les en plusieurs fois.')
      for (const { chemin } of l) this.permis.add(chemin)
      return l
    },
    /**
     * Où enregistrer une copie en clair : { chemin, remplacer }, ou null. Le nom proposé est toujours libre. Remplacer un fichier
     * se demande ici : toutes les fenêtres d'enregistrement ne le font pas, et seul un oui permet de l'écraser. `sauf` : le
     * fichier dont vient la copie, qui ne se remplace pas.
     */
    ou: async (nom, { sauf = null } = {}) => {
      const n = basename(String(nom)), x = extname(n), autre = (message, detail, ...plus) => dialog.showMessageBox(this.fenetre, { type: 'warning', title: 'Coffre', message, detail, buttons: ['Choisir un autre nom', ...plus], defaultId: 0, cancelId: 0 })
      for (let ici = app.getPath('downloads'); ;) {
        const r = await dialog.showSaveDialog(this.fenetre, { title: 'Enregistrer une copie', defaultPath: await cheminLibre(ici, n.slice(0, n.length - x.length), x), filters: x ? [{ name: x.slice(1).toUpperCase(), extensions: [x.slice(1)] }] : [] }), c = r.filePath
        if (r.canceled || !c) return null
        ici = dirname(c)
        const la = await stat(c).catch(() => null), source = sauf && la && await stat(String(sauf)).catch(() => null)
        if (source && source.dev === la.dev && source.ino === la.ino) { await autre('C’est le fichier d’origine.', 'L’exemplaire prendrait sa place, et vous ne l’auriez plus. Donnez-lui un autre nom.'); continue }
        if (la && (await autre(`« ${basename(c)} » existe déjà.`, 'Le remplacer efface ce qu’il contient.', 'Le remplacer')).response !== 1) continue
        this.permis.add(c)
        this.sorties.add(c)
        return { chemin: c, remplacer: !!la }
      }
    },
    montrer: (chemin) => { if (this.permis.has(chemin)) shell.showItemInFolder(chemin) },
    /** Les originaux restés en clair sur le disque : à la corbeille du bureau, seulement ceux qu'on vient d'ajouter. Sans corbeille, ils restent où ils sont. */
    jeterOriginaux: async (chemins) => {
      let jetes = 0, restent = 0
      for (const c of chemins) {
        if (!this.permis.has(c)) continue
        try { await shell.trashItem(c) } catch { restent++; continue }
        await oublierVignettes(c)
        this.permis.delete(c)
        jetes++
      }
      return { jetes, restent }
    },
    imprimer: () => imprimer(this.fenetre.webContents),
    ordinateur: () => etatOrdinateur(this.racine),
  }
}

/** Interdit au système d'écrire la mémoire d'un programme sur le disque (« core dump »), et de la donner à qui la ramasse. */
const sansImage = (pid) => { lancer('prlimit', ['--pid', String(pid), '--core=0:0']).catch(() => {}); writeFile(`/proc/${pid}/coredump_filter`, '0').catch(() => {}) }

/** L'écran de session est-il verrouillé ? KDE, GNOME et les autres répondent à la même question. */
let sansReponse = false
async function sessionFermee() {
  if (powerMonitor.getSystemIdleState(3600) === 'locked') return true
  if (sansReponse) return false
  try {
    const { stdout } = await lancer('busctl', ['--user', '--timeout=1', 'call', 'org.freedesktop.ScreenSaver', '/ScreenSaver', 'org.freedesktop.ScreenSaver', 'GetActive'], { timeout: 1500 })
    return /true/.test(stdout)
  } catch { sansReponse = true; return false }
}

/** Le disque et la mémoire d'échange sont-ils chiffrés ? Le coffre l'est ; l'original d'un document, lui, est passé par là. */
export async function etatOrdinateur(dossier) {
  const chiffre = async (source) => {
    if (/zram/.test(source)) return true // de la mémoire vive compressée, pas un disque
    const { stdout } = await lancer('lsblk', ['-s', '-n', '-o', 'TYPE', source.replace(/\[.*\]$/, '')], { timeout: 3000 })
    return /\bcrypt\b/.test(stdout)
  }
  let disque = null, echange = null
  try {
    let d = dossier
    while (!existsSync(d)) d = join(d, '..')
    disque = await chiffre((await lancer('findmnt', ['-n', '-o', 'SOURCE', '--target', d], { timeout: 3000 })).stdout.trim().split('\n')[0])
  } catch { /* un disque réseau, un conteneur : on ne sait pas */ }
  try {
    const l = (await lancer('/usr/sbin/swapon', ['--show=NAME', '--noheadings', '--raw'], { timeout: 3000 })).stdout.trim().split('\n').filter(Boolean)
    echange = !l.length || (await Promise.all(l.map(async (x) => { if (x.startsWith('/dev/')) return chiffre(x); return disque })))
      .every(Boolean)
  } catch { /* de même */ }
  return { disque, echange }
}
