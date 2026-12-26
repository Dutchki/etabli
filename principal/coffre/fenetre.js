// La fenêtre du coffre, et tout ce qui la verrouille.
//
//   Le gardien (gardien.js) a la clé. La fenêtre a l'écran. Le reste d'Établi n'a ni l'un ni l'autre : il ne fait que
//   les mettre en relation, choisir des fichiers, et couper.
//
// La fenêtre a sa propre session, sans disque et sans réseau, et sa propre adresse : une page HTML ajoutée, l'atelier
// PDF ou le connecteur de Claude ne peuvent pas lui parler. Chaque document s'ouvre à une adresse au hasard, à lui seul.

import { BrowserWindow, MessageChannelMain, app, dialog, ipcMain, nativeTheme, powerMonitor, screen, session, shell, utilityProcess } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { vuePropre } from '../../interface/commun/explorateur-vues.js'
import { choisirOu, imprimer } from '../fenetres.js'
import { copier, effacer } from '../presse-papiers.js'
import { servirCoffre } from '../protocole.js'
import { Coffre, provisoireDe } from './coffre.js'
import { Horodatage } from './horodatage.js'
import { fichiersDe, oublierVignettes } from './originaux.js'
import { MINUTE, Presence } from './presence.js'

const lancer = promisify(execFile)
const ADRESSE = 'etabli://coffre/coffre/index.html'
const PONT = resolve(import.meta.dirname, '..', '..', 'pont', 'coffre.cjs')
const GARDIEN = join(import.meta.dirname, 'gardien.js')
/** Ce qu'on laisse au gardien pour finir d'écrire une note avant de l'arrêter. */
const PATIENCE = 5000
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms) })
export const DELAIS = [2, 5, 10, 15, 30, 60]

export class FenetreCoffre {
  constructor({ dossier, fenetres, reglages, numerisation, prevenir, chercher }) {
    this.horodatage = new Horodatage(chercher)
    this.propositions = []
    Object.assign(this, { dossier, fenetres, reglages, numerisation, prevenir, racine: dossier.chemin('Coffre'), fenetre: null, gardien: null, deverrouille: false, reste: false, presence: new Presence(), arrets: 0, permis: new Set(), sorties: new Set() })
    // Une copie ouverte ailleurs reste en mémoire vive : /run/user/<id> n'est jamais sur le disque.
    this.voir = join(process.env.XDG_RUNTIME_DIR || join('/run/user', String(process.getuid())), 'etabli-coffre')
    ipcMain.handle('coffre', async (e, action, ...donnees) => {
      // Seule la fenêtre du coffre, et pas une page qu'elle contiendrait.
      if (e.sender !== this.fenetre?.webContents || e.senderFrame !== e.sender.mainFrame || !e.senderFrame.url.startsWith(ADRESSE)) return { erreur: 'Demande refusée.' }
      if (!Object.hasOwn(this.actions, action)) return { erreur: `Action inconnue : ${action}` }
      try { return { valeur: await this.actions[action](...donnees) } } catch (x) { return { erreur: x?.message ?? String(x) } }
    })
    ipcMain.on('coffre:depart', (e) => { e.returnValue = e.sender === this.fenetre?.webContents ? { nuit: nativeTheme.shouldUseDarkColors } : null })
    sansImage(process.pid) // ce qu'on imprime, ce qu'on copie passe par lui
    for (const quand of ['suspend', 'lock-screen', 'shutdown']) powerMonitor.on(quand, () => { this.verrouiller('L’ordinateur s’est mis en veille ou a été verrouillé.') })
    Coffre.reparer(this.racine).catch(() => {})
    this.oublierCopies()
  }

  /**
   * Ce que le reste d'Établi laisse prendre au coffre, sur un geste fait ici : { disponibles, prendre, fiche, donner }. Rien n'en
   * sort par là, sauf `donner` : un contact, celui sur lequel on vient de cliquer, au courrier qui l'attend.
   */
  relierA(etabli) { this.etabli = etabli }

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
    f.webContents.on('input-event', (_e, { type }) => this.presence.evenement(type))
    f.webContents.on('before-input-event', (_e, { type }) => this.presence.evenement(type))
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
  /** La fenêtre a une seconde et demie pour ranger ce qui y est tapé, davantage si elle a dit qu'il en reste (des pages numérisées, qui pèsent) ; le gardien lâche d'abord ce qui est long. Rend vrai s'il en reste. */
  async rangerAvant() {
    const f = this.fenetre
    if (!this.deverrouille || !f || f.isDestroyed()) return false
    try { this.gardien?.postMessage('presser') } catch { /* il vient de s'arrêter */ }
    this.numerisees = await new Promise((ok) => { this.sauve = ok; f.webContents.send('coffre:avant'); setTimeout(ok, this.reste ? 8000 : 1500) }) > 0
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
      if (m === 'retiree') this.verrouiller('La clé qui avait ouvert le coffre a été retirée.')
      if (m === 'occupe') this.presence.annonce()
      if (m === 'long') this.presence.geste() // ce que la personne a lancé, et qui doit finir : une nouvelle clé, une vérification
      if (m?.demande) this.porter(g, m)
      if (typeof m?.copier === 'string') copier(m.copier, { secret: m.secret }).then(() => f.webContents.send('coffre:dire', m.secret ? 'Mot de passe copié. Il s’efface du presse-papiers dans trente secondes.' : 'Copié'), () => f.webContents.send('coffre:dire', 'La copie n’a pas marché. Affichez-le, puis copiez-le vous-même.'))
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
   * Ce que le reste d'Établi propose au coffre. `sorte` dit quoi : « exemplaire », un document dont en faire un ; « ranger », un
   * document à y mettre ; « atelier », un travail à continuer dans l'atelier PDF du coffre ; « contact », quelqu'un à garder dans
   * le carnet. Ce n'est qu'une proposition : la fenêtre la montre une fois ouverte, et rien ne se fait sans qu'on le dise.
   * Plusieurs attendent leur tour ; la même (`cle`), proposée deux fois, ne l'est qu'une, dans son dernier état.
   */
  proposer(p) {
    this.propositions = [...this.propositions.filter((x) => x.sorte !== p.sorte || x.cle !== p.cle), { ...p, id: ++this.derniere, quand: Date.now() }]
    const la = this.deverrouille
    this.ouvrir()
    if (la) this.fenetre.webContents.send('coffre:proposition')
  }
  derniere = 0

  /**
   * Un document d'Établi demande un contact : le coffre s'ouvre et montre son carnet. `cle` : quel document, et `titre`, son nom ;
   * `pour` : « courrier », « valeurs » ou « candidature », ce que la fenêtre en donnera ; `recevoir` est appelé si la personne en
   * choisit un. Chaque demande garde le sien : un contact choisi pour l'un ne va jamais à un autre qui l'a demandé entre-temps.
   */
  demanderContact({ cle, pour, titre }, recevoir) {
    const la = this.propositions.find((x) => x.sorte === 'choisir-contact' && x.cle === cle)
    if (!la) return this.proposer({ sorte: 'choisir-contact', cle, pour, titre, recevoir })
    Object.assign(la, { recevoir, quand: Date.now() }) // demandé deux fois : le carnet est peut-être déjà ouvert pour lui
    this.ouvrir()
    if (this.deverrouille) this.fenetre.webContents.send('coffre:proposition')
  }

  ouvert() {
    this.deverrouille = true
    this.arrets = 0
    this.presence.geste()
    this.prevenir('coffre')
    this.retenirVeille()
    clearInterval(this.ronde)
    let tic = Date.now()
    this.ronde = setInterval(async () => {
      const saut = Date.now() - tic
      tic = Date.now()
      if (saut > 60000) return this.verrouiller('L’ordinateur s’est mis en veille.') // l'horloge a sauté : la veille est passée par là
      const f = this.fenetre
      if (f && !f.isDestroyed()) this.presence.systeme({ devant: f.isFocused(), curseur: screen.getCursorScreenPoint(), oisif: powerMonitor.getSystemIdleTime() })
      const partie = this.presence.partie(this.delai)
      if (partie) return this.verrouiller(`Verrouillé après ${partie} minutes sans activité.`)
      if (await sessionFermee()) this.verrouiller('L’écran a été verrouillé.')
    }, 3000)
  }

  /** Tant que le coffre est ouvert, une mise en veille attend qu'il se soit verrouillé (cinq secondes au plus : le système compte). */
  retenirVeille() {
    this.rendreVeille()
    const p = this.veille = spawn('systemd-inhibit', ['--what=sleep', '--mode=delay', '--who=Établi', '--why=Verrouiller le coffre', 'cat'], { stdio: ['pipe', 'ignore', 'ignore'] })
    p.on('error', () => {}) // un système sans systemd
    p.stdin?.on('error', () => {})
  }
  rendreVeille() { this.veille?.stdin?.end(); this.veille = null }

  /** Arrête le gardien : la clé n'est plus nulle part. Une note qui s'écrit a quelques secondes pour finir ; une ouverture en cours, aucune. */
  async eteindre() {
    clearInterval(this.ronde)
    if (this.numerise) this.numerisation.arreter()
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
    effacer().catch(() => {}) // un mot de passe copié part avec le reste
    if (this.enVerrouillage || !(this.gardien || this.deverrouille)) return
    this.enVerrouillage = true
    try { await this.couper(motif) } finally { this.enVerrouillage = false }
  }
  async couper(motif) {
    this.numerisees = false
    const reste = await this.rangerAvant()
    this.motif = [motif, this.numerisees && 'Les pages que vous numérisiez y sont rangées, à la date du jour.', reste && 'Vérifiez ce que vous veniez d’écrire : ce n’est peut-être pas enregistré.'].filter(Boolean).join(' ')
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
    activite: () => { this.presence.annonce() },
    /** `pages` : combien de documents numérisés il a fallu ranger pour elle. */
    sauve: (pages) => { this.sauve?.(+pages || 0) },
    /** Ce qui est tapé et pas encore rangé : y en a-t-il ? */
    reste: (oui) => { this.reste = !!oui },
    verrouiller: () => { this.verrouiller() },
    /** La disposition de la liste : un mot parmi quatre, qui ne dit rien de ce qu'elle contient. */
    vue: async (v) => { if (v) await this.reglages.ecrire('coffre.vue', vuePropre(v)); return vuePropre(this.reglages.lire('coffre.vue', 'grille')) },
    delai: async (d) => { if (DELAIS.includes(d)) await this.reglages.ecrire('coffre.delai', d); return this.delai },
    /** Des fichiers à lire. `sorte` : « contacts » (.vcf), « secrets » (.csv), « atelier » (ce qu'un PDF peut réunir), ou n'importe lesquels. */
    choisir: async (sorte = '') => {
      const [titre, nom, extensions] = { contacts: ['Des contacts à apporter', 'Contacts (vCard)', ['vcf']], secrets: ['Des mots de passe à apporter', 'Export en CSV', ['csv', 'txt']], atelier: ['Ajouter à ce PDF', 'PDF et photos', ['pdf', 'jpg', 'jpeg', 'png', 'webp']] }[sorte] ?? ['Mettre au coffre']
      const r = await dialog.showOpenDialog(this.fenetre, { title: titre, properties: ['openFile', 'multiSelections'], ...(nom ? { filters: [{ name: nom, extensions }, { name: 'Tous les fichiers', extensions: ['*'] }] } : {}) })
      for (const c of r.filePaths) this.permis.add(c)
      return r.filePaths.map((chemin) => ({ chemin }))
    },
    /** Un seul fichier, à regarder ou dont faire un exemplaire : il n'entre pas au coffre. */
    choisirUn: async (titre) => (await dialog.showOpenDialog(this.fenetre, { title: String(titre).slice(0, 80), properties: ['openFile'], filters: [{ name: 'PDF et images', extensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'avif'] }] })).filePaths[0] ?? null,
    /** La première qui attend. Vieille d'une heure, elle surprendrait : elle est oubliée. Elle reste tant que la fenêtre n'a pas dit l'avoir vue, même si le coffre se verrouille entre-temps. */
    proposition: () => {
      this.propositions = this.propositions.filter((x) => Date.now() - x.quand < 60 * MINUTE)
      const [p] = this.propositions
      if (!p) return null
      if (p.sorte === 'ranger' && p.chemin) this.permis.add(p.chemin) // un fichier de Documents : une fois chiffré, il peut aller à la corbeille
      const { quand, cle, recevoir, ...donnees } = p
      return { ...donnees, reste: this.propositions.length - 1 }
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
    /** Où enregistrer une copie en clair : { chemin, remplacer }, ou null. `sauf` : le fichier dont vient la copie, qui ne se remplace pas. */
    ou: async (nom, { sauf = null } = {}) => {
      const r = await choisirOu(this.fenetre, nom, { sauf })
      if (r) { this.permis.add(r.chemin); this.sorties.add(r.chemin) }
      return r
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
      if (jetes) this.prevenir('fichiers') // l'un d'eux était peut-être dans Documents
      return { jetes, restent }
    },
    imprimer: () => imprimer(this.fenetre.webContents),
    /** `secret` : un mot de passe affiché, puis copié à la main. Il s'efface comme les autres. */
    copier: (texte, secret = false) => copier(String(texte).slice(0, 10000), { secret: !!secret }),

    // ---------- l'atelier PDF du coffre ----------
    /**
     * Ce qui est posé sur les pages, dessiné par la fenêtre dans sa zone d'impression : un PDF, sans fond. Il ne fait que passer :
     * une fois parti, ses octets sont remis à zéro ici.
     */
    couches: async () => { const o = await this.fenetre.webContents.printToPDF({ preferCSSPageSize: true, printBackground: false }), r = new Uint8Array(o); setTimeout(() => o.fill(0), 1000); return r },
    /** Les documents d'Établi qui peuvent entrer dans ce PDF, et l'un d'eux. Ils viennent au coffre : rien ne va dans l'autre sens. */
    disponibles: () => this.etabli?.disponibles() ?? [],
    prendre: (quoi) => this.etabli.prendre(quoi),
    fiche: () => this.etabli?.fiche() ?? {},

    // ---------- le scanner ----------
    /**
     * Une page passe par ici, du scanner à la fenêtre, sans être écrite ni gardée : chaque morceau est remis à zéro une fois parti. Le
     * gardien, lui, n'a toujours pas de réseau : il ne reçoit que le document fini, à chiffrer.
     */
    scanners: () => this.numerisation.connus(),
    chercherScanners: () => this.numerisation.chercher(),
    numeriser: async ({ n, ...o }) => {
      const wc = this.fenetre.webContents, dire = (x) => { if (!wc.isDestroyed()) wc.send('coffre:numerisation', { n, ...x }) }
      if (!this.deverrouille) throw new Error('Le coffre est verrouillé.')
      this.numerise = true
      try { const r = await this.numerisation.numeriser(o, (m) => { dire({ morceau: m }); m.fill(0); this.presence.annonce() }); dire({ fin: true }); return r } finally { this.numerise = false }
    },
    arreterNumerisation: () => { if (this.numerise) this.numerisation.arreter() },
    relierScanner: () => { this.fenetres.ouvrirAccueil('scanner') },

    // ---------- le carnet ----------
    /** Le contact choisi, pour le document d'Établi dont c'était la demande (`id`) : lui seul le reçoit. La fenêtre n'y a laissé que ce qui lui sert. */
    donner: (id, contact) => { const p = this.propositions.find((x) => x.id === id && x.recevoir); if (!p) throw new Error('Plus rien n’attend ce contact : recommencez depuis le document.'); return p.recevoir(contact) },
    /** Un courrier neuf, à ce contact. */
    ecrireA: (contact) => this.etabli.ecrireA(contact),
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
