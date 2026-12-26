// Établi : le démarrage.

import { BrowserWindow, Menu, app, nativeTheme, net, protocol, session, shell } from 'electron'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { cp, mkdir, readFile, rename, rm } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { POUR_PDF, brancherActions } from './actions.js'
import { Candidatures } from './candidatures.js'
import { FenetreCoffre } from './coffre/fenetre.js'
import { Bibliotheque } from './documents.js'
import { Dossier, HISTORIQUE, ecrireFichier, ecrireJSON, horodatage } from './dossier.js'
import { Fenetres, corriger, ouvrirDehors } from './fenetres.js'
import { Fiche } from './fiche.js'
import { creerMenu } from './menu.js'
import { Numerisation } from './numerisation.js'
import { Pages } from './pages.js'
import { effacer, reste, vide } from './presse-papiers.js'
import { SCHEMAS, servirInterface } from './protocole.js'
import { Rangement } from './rangement.js'
import { AtelierSauvegardes } from './sauvegardes/index.js'
import { veiller } from './veille.js'

// Electron ne charge de quoi servir une page qu'à la première demande. Interrompu à cet instant par un débogueur (celui des
// essais), il s'y prend les pieds, et la fenêtre reste vide. Chargé d'avance, il n'y a plus d'instant.
void [globalThis.performance, new Response()]

const paquet = JSON.parse(readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'))
const VERSION = paquet.etabli?.version ?? 'dev'

if (process.argv.includes('--version')) {
  console.log(`etabli ${VERSION}`)
  app.exit(0)
}

app.setName('Établi')
app.setPath('userData', process.env.ETABLI_CONFIG ? resolve(process.env.ETABLI_CONFIG) : join(app.getPath('appData'), 'etabli'))
// L'interface est en français, quel que soit le réglage du système : les dates aussi.
app.commandLine.appendSwitch('lang', 'fr')
// Aucun nom n'est cherché d'avance sur le réseau : un document piégé, dans le coffre, pourrait en faire sortir un mot.
app.commandLine.appendSwitch('blink-settings', 'dnsPrefetchingEnabled=false')
protocol.registerSchemesAsPrivileged(SCHEMAS)

/** Les fichiers donnés au lancement : « Ouvrir avec Établi ». */
const fichiersDe = (argv, ou = process.cwd()) => argv.slice(app.isPackaged ? 1 : 2).filter((a) => !a.startsWith('-')).map((a) => resolve(ou, a)).filter((c) => (/\.(html?|json|zip)$/i.test(c) || POUR_PDF.test(c)) && existsSync(c))

/** Le correcteur orthographique est livré avec Établi : Chromium le trouve déjà là, et ne le demande pas à Google. */
function poserDictionnaires() {
  const livres = resolve(import.meta.dirname, '..', 'dictionnaires'), place = join(app.getPath('userData'), 'Dictionaries')
  mkdirSync(place, { recursive: true })
  for (const f of readdirSync(livres).filter((n) => n.endsWith('.bdic'))) if (!existsSync(join(place, f))) copyFileSync(join(livres, f), join(place, f))
}

class Reglages {
  constructor(chemin) {
    this.chemin = chemin
    try { this.valeurs = JSON.parse(readFileSync(chemin, 'utf8')) } catch { this.valeurs = {} }
  }
  lire(cle, defaut) { return this.valeurs[cle] ?? defaut }
  async ecrire(cle, valeur) { if (this.valeurs[cle] === valeur) return; this.valeurs[cle] = valeur; await ecrireJSON(this.chemin, this.valeurs) }
}

const LISEZ_MOI = `Ce dossier est celui d'Établi. Tout ce que vous y faites est ici, en fichiers ordinaires.

Textes/         vos textes : un .json à rouvrir dans Établi, un .pdf à envoyer
Courriers/      vos courriers, de la même façon
CV/             vos CV, de la même façon
PDF/            vos PDF assemblés, remplis ou signés, de la même façon
Coffre/         vos papiers, vos contacts et vos mots de passe, si vous avez créé un coffre : rien ne s'y lit sans votre phrase
Candidatures/   le suivi des candidatures, et les fichiers joints aux fiches
Pages/          les pages HTML ajoutées, avec leurs données et leurs versions
Fichiers/       les fichiers produits par les pages, les PDF importés, et ceux que vous apportez
fiche.json      votre identité, reprise par chaque nouveau document
accueil.json    la disposition de l'accueil
dossiers.json   les dossiers où se rangent vos documents, dans Établi
.historique/    chaque PDF fait, avec son contenu exact, et les versions d'avant

Pour sauvegarder : Outils, Sauvegardes, ou copiez ce dossier. Pour changer d'ordinateur, copiez-le au même endroit.
`

let rangement = null // ce qui se range à la fermeture : on l'attend avant de quitter

if (!app.requestSingleInstanceLock()) app.quit()
else demarrer()

async function demarrer() {
  let fenetres
  app.on('second-instance', (_e, argv, ou) => { if (fenetres) recevoir(fenetres, fichiersDe(argv, ou)) })
  poserDictionnaires()
  await app.whenReady()

  const dossier = new Dossier(process.env.ETABLI_DOSSIER ? resolve(process.env.ETABLI_DOSSIER) : join(app.getPath('documents'), 'Etabli'))
  await dossier.preparer({ 'Lisez-moi.txt': LISEZ_MOI })
  // Celui d'une version d'avant est complété, sauf si vous l'avez changé : le sien n'a que des lignes de celui-ci.
  const la = await readFile(dossier.chemin('Lisez-moi.txt'), 'utf8').catch(() => ''), lignes = new Set([...LISEZ_MOI.split('\n'), 'Pour sauvegarder, copiez ce dossier. Pour changer d\'ordinateur, copiez-le au même endroit.', 'Courriers/      vos courriers : un .json à rouvrir dans Établi, un .pdf à envoyer', 'Fichiers/       les fichiers produits par les pages, et les PDF importés', 'Coffre/         vos papiers chiffrés, si vous avez créé un coffre : rien ne s\'y lit sans votre phrase'])
  if (la !== LISEZ_MOI && la.split('\n').every((l) => lignes.has(l))) await ecrireFichier(dossier.chemin('Lisez-moi.txt'), LISEZ_MOI)

  /** À la corbeille du bureau ; sans corbeille, dans l'historique du dossier. Rien n'est effacé pour de bon. */
  const jeter = async (chemin) => {
    try {
      await shell.trashItem(chemin)
    } catch {
      const secours = dossier.chemin(HISTORIQUE, 'corbeille')
      await mkdir(secours, { recursive: true })
      const la = join(secours, `${horodatage()} ${basename(chemin)}`)
      // Un autre disque : une copie, relue par le système, puis l'original part.
      await rename(chemin, la).catch(async (e) => { if (e.code !== 'EXDEV') throw e; await cp(chemin, la, { recursive: true, preserveTimestamps: true, errorOnExist: true, force: false }); await rm(chemin, { recursive: true }) })
    }
  }

  const reglages = new Reglages(join(app.getPath('userData'), 'reglages.json'))
  nativeTheme.themeSource = { jour: 'light', nuit: 'dark' }[reglages.lire('theme')] ?? 'system'
  // Le connecteur de Claude, lancé sans l'application, lit ici où sont les documents. Un dossier d'essai n'y va pas.
  if (!process.env.ETABLI_DOSSIER || process.env.ETABLI_CONFIG) await reglages.ecrire('dossier', dossier.racine)

  const bibliotheque = new Bibliotheque(dossier, jeter)
  const pages = new Pages(dossier, jeter)
  const candidatures = new Candidatures(dossier)
  const fiche = new Fiche(dossier), rangementDocs = new Rangement(dossier)
  fenetres = new Fenetres({
    reglages, pages, prevenir: (quoi) => fenetres.diffuser(quoi),
    // Un fichier apporté puis retiré : sa copie ne reste pas dans un coin du dossier.
    surFermeture: (outil) => { if (outil === 'pdf') rangement = bibliotheque.rangerSources({ age: 2 * 60 * 1000 }).catch(() => {}) },
  })

  const numerisation = new Numerisation(app.getPath('userData'))
  const coffre = new FenetreCoffre({ dossier, fenetres, reglages, numerisation, prevenir: (quoi) => fenetres.diffuser(quoi), chercher: (...x) => net.fetch(...x) })
  const sauvegardes = new AtelierSauvegardes({ dossier, config: app.getPath('userData'), prevenir: () => fenetres.diffuser('sauvegardes'), ouvrirAdresse: ouvrirDehors, chercher: (...x) => net.fetch(...x) })
  protocol.handle('etabli', servirInterface)
  corriger(session.defaultSession)
  session.defaultSession.setPermissionRequestHandler((_wc, demande, repondre) => repondre(demande === 'clipboard-sanitized-write'))
  nativeTheme.on('updated', () => fenetres.diffuser('theme', nativeTheme.shouldUseDarkColors))

  brancherActions({ dossier, bibliotheque, candidatures, rangement: rangementDocs, fiche, pages, reglages, fenetres, coffre, sauvegardes, numerisation, version: VERSION, jeter })
  fenetres.ecouterPages()
  Menu.setApplicationMenu(creerMenu(fenetres, coffre))
  recevoir(fenetres, fichiersDe(process.argv))
  sauvegardes.veiller()
  await veiller({ dossier, bibliotheque, candidatures }, (quoi) => fenetres.diffuser(quoi))
}

/** Au lancement : l'accueil ; l'assemblage si on donne des PDF ou des photos ; l'import pour le reste, qu'il vient chercher. */
function recevoir(fenetres, chemins) {
  if (chemins.length && chemins.every((c) => POUR_PDF.test(c))) return void fenetres.ouvrirPdf(chemins)
  fenetres.recus = chemins
  fenetres.ouvrirAccueil(chemins.length ? 'importer' : '')
  if (chemins.length) fenetres.diffuser('recevoir')
}

// Un mot de passe copié à l'instant : la dernière fenêtre fermée, il se colle encore, et Établi finit quand il l'a effacé, sauf si on l'a
// rouvert. « Quitter », ou la session qui se ferme, l'efface tout de suite ; le bureau a un instant pour voir que c'est vide.
let onQuitte = false
const toutEffacer = async () => { if (!reste()) return; await effacer().catch(() => {}); await new Promise((ok) => { setTimeout(ok, 200) }) }
app.on('before-quit', () => { onQuitte = true })
app.on('window-all-closed', async () => { await rangement; await (onQuitte ? toutEffacer() : vide()); if (!BrowserWindow.getAllWindows().length) app.quit() })
app.on('will-quit', (e) => { if (reste()) { e.preventDefault(); toutEffacer().finally(() => app.quit()) } })
app.on('web-contents-created', (_e, wc) => { wc.on('will-attach-webview', (e) => e.preventDefault()) })
