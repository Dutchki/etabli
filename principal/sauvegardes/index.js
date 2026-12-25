// Ce que l'interface peut demander aux sauvegardes, et ce qu'elles font pendant qu'Établi est ouvert.

import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { ecrireFichier, horodatage } from '../dossier.js'
import { DOSSIER_DISQUE, Sauvegardes, resumer, tailleDe } from './passage.js'
import { arreter, demarrer, etatMinuterie } from './minuterie.js'
import { Reglages, lieux, nomDepot } from './reglages.js'
import { present } from './restic.js'
import { Retrouver } from './retrouver.js'
import { clePublique, commandeServeur, lireAdresse, lireLigne, oublier } from './serveur.js'

const HEURE = 3600 * 1000

export class AtelierSauvegardes {
  /** `prevenir` : dire à l'interface que quelque chose a changé ; `ouvrirAdresse` : dans le navigateur ; `chercher` : télécharger. */
  constructor({ dossier, config, prevenir, ouvrirAdresse, chercher }) {
    this.reglages = new Reglages(lieux(config))
    this.s = new Sauvegardes({ reglages: this.reglages, dossier })
    this.retrouver = new Retrouver(this.s)
    Object.assign(this, { prevenir, ouvrirAdresse, chercher, enCours: null, faire: null })
  }

  async etat() {
    const r = await this.reglages.lire(), e = await this.reglages.etat()
    return { ...resumer(r, e), suspendues: !!r?.suspendues, restic: await present(), minuterie: await etatMinuterie(), enCours: this.enCours, vide: await this.retrouver.vide(), place: r ? await tailleDe(this.s.ici) : 0 }
  }
  /** Le minimum, pour l'accueil : lu à chaque affichage. */
  async bref() { const r = await this.reglages.lire(); return { ...resumer(r, await this.reglages.etat()), suspendues: !!r?.suspendues, enCours: this.enCours } }
  suivre = (x) => { this.enCours = x; const d = Date.now(); if (!x || d - (this.dit ?? 0) > 300) { this.dit = d; this.prevenir() } }

  // ---------- commencer, continuer ----------
  /** `mots` : la clé d'avant, sur un nouvel ordinateur. Rien n'est alors sauvegardé tant qu'on n'a pas retrouvé ses fichiers. */
  async commencer(mots = null) {
    if (!(await present())) throw new Error('Il manque restic, qui fait les sauvegardes. Dans un terminal : sudo apt install restic')
    await this.reglages.creer(mots)
    // Une clé neuve n'ouvre pas un dépôt d'avant : il est mis de côté, sans y toucher.
    if (!mots && await stat(this.s.ici).catch(() => null)) await rename(this.s.ici, `${this.s.ici}-avant-${horodatage()}`)
    if (mots) await this.changer((r) => { r.suspendues = true })
    else await demarrer()
    this.prevenir()
  }
  async changer(action) { const r = await this.reglages.lire(); if (!r) throw new Error('Les sauvegardes ne sont pas encore réglées.'); const x = await action(r); await this.reglages.ecrire(r); this.prevenir(); return x }
  async suspendre(oui) { await this.changer((r) => { r.suspendues = !!oui }); if (oui) await arreter(); else await demarrer(); this.prevenir() }

  /** Une sauvegarde maintenant. Une seule à la fois ; demander pendant qu'une tourne attend celle-ci. */
  maintenant(o = {}) {
    this.faire ??= (async () => {
      try {
        // Un Établi encore vide, qui attend qu'on y remette une sauvegarde, n'en devient pas la dernière version.
        if ((await this.reglages.lire())?.suspendues && await this.retrouver.vide()) return {}
        this.suivre({ endroit: '', etape: 'Préparation' })
        const b = await this.s.passer({ ...o, avance: this.suivre })
        if (!b) throw new Error('Une sauvegarde est déjà en cours : son résultat s’affichera ici.')
        return b
      } finally { this.faire = null; this.suivre(null) }
    })()
    return this.faire
  }
  /** Pendant qu'Établi est ouvert : si la minuterie du système ne passe pas, il le fait. */
  veiller() {
    const voir = async () => {
      const r = await this.reglages.lire().catch(() => null)
      if (!r || r.suspendues || !(await present())) return
      const { passage } = await this.reglages.etat()
      if (!passage || Date.now() - Date.parse(passage) > 1.5 * HEURE) await this.maintenant().catch(() => {})
      else this.prevenir()
    }
    setTimeout(voir, 60 * 1000).unref?.()
    setInterval(voir, 20 * 60 * 1000).unref?.()
  }

  // ---------- les endroits ----------
  async ajouter(endroit) {
    await this.changer((r) => { r.endroits = [...r.endroits.filter((e) => e.id !== endroit.id), endroit] })
    return endroit.id
  }
  /** Oublie un endroit. Les sauvegardes qui y sont restent. */
  async retirer(id) {
    await this.changer((r) => { const e = r.endroits.find((x) => x.id === id); if (e?.genre === 'ici') throw new Error('La sauvegarde de cet ordinateur sert de base aux autres : elle ne se retire pas.'); r.endroits = r.endroits.filter((x) => x.id !== id) })
    await this.reglages.noter((e) => { delete e.endroits[id] })
    if (id === 'serveur') await oublier(this.reglages.lieux.config)
    this.prevenir()
  }

  /** Un disque, une clé USB, un partage réseau déjà monté. */
  async ajouterDisque(choisi) {
    const ici = await stat(this.reglages.lieux.config), la = await stat(choisi)
    const chemin = basename(choisi) === DOSSIER_DISQUE ? choisi : join(choisi, DOSSIER_DISQUE)
    const essai = join(choisi, `.etabli-${process.pid}`)
    try { await writeFile(essai, ''); await rm(essai) } catch { throw new Error('Établi ne peut pas écrire à cet endroit.') }
    await mkdir(chemin, { recursive: true })
    await ecrireFichier(join(chemin, 'LISEZ-MOI.txt'), LISEZ_MOI)
    const id = `disque-${nomDepot(chemin).slice(0, 6)}`
    await this.ajouter({ id, genre: 'disque', nom: basename(basename(choisi) === DOSSIER_DISQUE ? join(choisi, '..') : choisi) || choisi, chemin })
    return { id, memeDisque: ici.dev === la.dev }
  }

  /** Ce qu'il faut taper sur le serveur. */
  async preparerServeur() { return { commande: commandeServeur(nomDepot((await this.reglages.lire()).cle), await clePublique(this.reglages.lieux.config)) } }
  /** L'adresse la plus probable, lue dans la ligne qu'il a affichée. */
  lireServeur(ligne) { const { port, proposee } = lireLigne(ligne); return { port, adresse: proposee ?? '' } }
  async relierServeur(adresse, ligne) {
    const { port, identite } = lireLigne(ligne), hote = lireAdresse(adresse), endroit = { id: 'serveur', genre: 'serveur', nom: hote, hote, port, identite }
    // Essayé avant d'être retenu.
    await (await this.s.depot(await this.reglages.lire(), endroit)).identite()
    return this.ajouter(endroit)
  }

  // ---------- Proton ----------
  async etatProton() {
    const p = await this.s.proton(await this.reglages.lire(), '00000000')
    if (!(await p.programme())) return { outil: false, connecte: false }
    try { return { outil: true, connecte: await p.connecte() } } catch (e) { return { outil: true, connecte: null, souci: e.message } }
  }
  async installerProton() {
    const p = await this.s.proton(await this.reglages.lire(), '00000000')
    try { await p.installer(this.chercher, (part) => this.suivre({ endroit: 'proton', etape: 'Téléchargement de l’outil de Proton', part })) } finally { this.suivre(null) }
  }
  async connecterProton() {
    this.connexion?.annuler()
    const p = this.connexion = await this.s.proton(await this.reglages.lire(), '00000000')
    try { await p.connecter((a) => { this.adresseProton = a; this.prevenir() }) } finally { if (this.connexion === p) this.connexion = null; this.adresseProton = null }
    await this.ajouter({ id: 'proton', genre: 'proton', nom: 'Proton Drive' })
  }
  annulerProton() { this.connexion?.annuler() }
  /** Déjà connecté (un autre usage de l'outil) : il suffit de l'ajouter. */
  async ajouterProton() { return this.ajouter({ id: 'proton', genre: 'proton', nom: 'Proton Drive' }) }
  /** Si rien ne s'ouvre tout seul. */
  ouvrirProton() { if (this.adresseProton && /^https:\/\/account\.proton\.(me|black)\//.test(this.adresseProton)) this.ouvrirAdresse(this.adresseProton) }

  // ---------- la feuille ----------
  async mots() { const r = await this.reglages.lire(); if (!r) throw new Error('Les sauvegardes ne sont pas encore réglées.'); return { mots: r.cle, depot: nomDepot(r.cle), endroits: r.endroits.map((e) => ({ genre: e.genre, nom: e.nom, chemin: e.chemin, hote: e.hote })) } }
  feuilleFaite() { return this.changer((r) => { r.feuille = new Date().toISOString() }) }
}

const LISEZ_MOI = `Ce dossier contient des sauvegardes d'Établi, chiffrées.

Avec Établi : Outils, Sauvegardes, « J'ai déjà des sauvegardes », puis les 24 mots
de votre feuille de secours.

Sans Établi, avec l'outil restic (https://restic.net, paquet « restic » de Debian) :

  restic -r <le sous-dossier d'à côté> snapshots
  restic -r <le sous-dossier d'à côté> restore latest --target retour

Il demande un mot de passe : les 24 mots, avec un tiret entre deux.
`
