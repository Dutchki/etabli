// Ce que l'interface peut demander aux sauvegardes, et ce qu'elles font pendant qu'Établi est ouvert.

import { mkdir, realpath, rename, rm, stat, statfs, writeFile } from 'node:fs/promises'
import { basename, join, sep } from 'node:path'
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
    Object.assign(this, { prevenir, ouvrirAdresse, chercher, enCours: null, file: Promise.resolve(), attendus: new Map() })
  }

  async etat() {
    const r = await this.reglages.lire()
    return { ...await this.bref(r), restic: await present(), minuterie: await etatMinuterie(), place: r ? await tailleDe(this.s.ici) : 0 }
  }
  /** Le minimum, pour l'accueil : lu à chaque affichage. */
  async bref(lus = null) {
    const r = lus ?? await this.reglages.lire(), x = resumer(r, await this.reglages.etat())
    // Sur un disque plein, même l'erreur ne pourrait pas s'écrire : c'est ici qu'elle se voit.
    const { bavail, bsize } = await statfs(this.reglages.lieux.config).catch(() => ({ bavail: 1, bsize: 1e12 })), plein = !!r && bavail * bsize < 50 * 1024 ** 2
    if (plein) x.retard.unshift({ id: null, dit: 'Il n’y a presque plus de place sur cet ordinateur : elles ne peuvent plus se faire.' })
    return { ...x, plein, suspendues: !!r?.suspendues, vide: await this.retrouver.vide(), aConfirmer: !!this.reglages.essai, enCours: this.enCours }
  }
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
  async suspendre(oui) {
    if (!oui && this.reglages.essai) throw new Error('Retrouvez d’abord une sauvegarde avec ces 24 mots : tant qu’aucune ne s’est ouverte, ce ne sont peut-être pas les bons.')
    await this.changer((r) => { r.suspendues = !!oui })
    if (oui) await arreter()
    else await demarrer()
    this.prevenir()
  }

  /**
   * Une sauvegarde maintenant. Chacune attend la précédente : celle qui tourne a déjà pris son image, et ne répond pas à ce
   * qu'on demande après elle. Deux demandes pareilles qui attendent n'en font qu'une.
   */
  maintenant({ seulement = null, essayer = false } = {}) {
    const cle = JSON.stringify([seulement, essayer])
    if (!this.attendus.has(cle)) {
      const p = this.file.then(async () => {
        this.attendus.delete(cle)
        // Un Établi encore vide, qui attend qu'on y remette une sauvegarde, n'en devient pas la dernière version.
        if ((await this.reglages.lire())?.suspendues && await this.retrouver.vide()) return {}
        try {
          this.suivre({ endroit: '', etape: 'Préparation' })
          // La minuterie du système est peut-être en train d'en faire une : on attend qu'elle ait fini.
          let bilan = null
          for (let i = 0; i < 1200; i++) {
            const presse = () => this.attendus.size > 0, b = await this.s.passer({ ...(bilan ? {} : { seulement, essayer }), avance: this.suivre, presse })
            if (b) bilan = { ...bilan, ...b }
            // Un long envoi vers Proton s'arrête en route, pour les autres endroits ou pour une autre demande. Il continue ici tant qu'Établi est ouvert.
            if (bilan && (presse() || (b ?? bilan).proton?.code !== 'envoi')) return bilan
            if (b) continue
            this.suivre({ endroit: '', etape: 'Une autre sauvegarde se termine' })
            await new Promise((ok) => { setTimeout(ok, 3000) })
          }
          throw new Error('Une sauvegarde est en cours depuis longtemps : son résultat s’affichera ici.')
        } finally { this.suivre(null) }
      })
      this.attendus.set(cle, p)
      this.file = p.catch(() => {})
    }
    return this.attendus.get(cle)
  }
  /** Pendant qu'Établi est ouvert : si la minuterie du système ne passe pas, il le fait. */
  veiller() {
    const voir = async () => {
      const r = await this.reglages.lire().catch(() => null)
      if (!r || r.suspendues || this.enCours || !(await present())) return
      const { passage } = await this.reglages.etat(), age = Date.now() - Date.parse(passage ?? '')
      if (!(age >= -HEURE && age <= 1.5 * HEURE)) await this.maintenant().catch(() => {})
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
  /** Avant d'ajouter un endroit relié de nouveau : s'il est vide (disque reformaté, serveur réinstallé), ce qu'on savait de lui ne vaut plus. */
  async accueillir(endroit) {
    const la = await (await this.s.depot(await this.reglages.lire(), endroit)).identite()
    if (this.reglages.essai) { if (la) await this.reglages.retenir(); else throw new Error('Il n’y a pas de sauvegarde à cet endroit pour ces 24 mots. Vérifiez l’endroit, ou les mots.') }
    if (!la) await this.reglages.noter((e) => { delete e.endroits[endroit.id] })
    return this.ajouter(endroit)
  }
  /** Oublie un endroit. Les sauvegardes qui y sont restent. */
  async retirer(id) {
    await this.changer((r) => { const e = r.endroits.find((x) => x.id === id); if (e?.genre === 'ici') throw new Error('La sauvegarde de cet ordinateur sert de base aux autres : elle ne se retire pas.'); r.endroits = r.endroits.filter((x) => x.id !== id) })
    await this.reglages.noter((e) => { delete e.endroits[id] })
    if (id === 'serveur') await oublier(this.reglages.lieux.config)
    if (id === 'proton') await (await this.s.proton(await this.reglages.lire(), '0')).toutOublier()
    this.prevenir()
  }
  /** Sa sauvegarde a disparu, ou s'est abîmée : il repart avec une neuve, et l'ancienne est mise de côté. */
  async recommencer(id) {
    await this.s.recommencer(id)
    const { chemin } = (await this.reglages.lire()).endroits.find((e) => e.id === id)
    if (chemin) await ecrireFichier(join(chemin, 'LISEZ-MOI.txt'), LISEZ_MOI)
    this.prevenir()
  }
  /** Le dossier est vide, et c'est voulu : la prochaine sauvegarde se fait quand même. */
  async admettreVide() { await this.reglages.noter((e) => { e.rempli = false; e.souci = null }); this.prevenir() }

  /** Un disque, une clé USB, un partage réseau déjà monté. */
  async ajouterDisque(choisi) {
    const dedans = async (d) => { const [a, b] = await Promise.all([realpath(choisi), realpath(d).catch(() => null)]); return !!b && (a === b || a.startsWith(b + sep)) }
    if (await dedans(this.s.dossier.racine) || await dedans(this.reglages.lieux.depot)) throw new Error('Cet endroit est dans le dossier d’Établi : une sauvegarde rangée dans ce qu’elle sauvegarde grossirait sans fin.')
    const ici = await stat(this.reglages.lieux.config), la = await stat(choisi), memeDisque = ici.dev === la.dev
    const chemin = basename(choisi) === DOSSIER_DISQUE ? choisi : join(choisi, DOSSIER_DISQUE)
    const essai = join(choisi, `.etabli-${process.pid}`)
    try { await writeFile(essai, ''); await rm(essai) } catch { throw new Error('Établi ne peut pas écrire à cet endroit.') }
    const id = `disque-${nomDepot(chemin).slice(0, 6)}`
    await this.accueillir({ id, genre: 'disque', nom: basename(basename(choisi) === DOSSIER_DISQUE ? join(choisi, '..') : choisi) || choisi, chemin, memeDisque })
    await mkdir(chemin, { recursive: true })
    await ecrireFichier(join(chemin, 'LISEZ-MOI.txt'), LISEZ_MOI)
    return { id, memeDisque }
  }

  /** Ce qu'il faut taper sur le serveur. */
  async preparerServeur() { return { commande: commandeServeur(nomDepot((await this.reglages.lire()).cle), await clePublique(this.reglages.lieux.config)) } }
  /** L'adresse la plus probable, lue dans la ligne qu'il a affichée. */
  lireServeur(ligne) { const { port, proposee } = lireLigne(ligne); return { port, adresse: proposee ?? '' } }
  async relierServeur(adresse, ligne) {
    const { port, identite } = lireLigne(ligne), hote = lireAdresse(adresse)
    return this.accueillir({ id: 'serveur', genre: 'serveur', nom: hote, hote, port, identite }) // essayé avant d'être retenu
  }

  /** Le serveur déjà relié, s'il y en a un : { hote, port, identite }. */
  async serveurRelie() { const e = (await this.reglages.lire())?.endroits?.find((x) => x.genre === 'serveur'); return e ? { hote: e.hote, port: e.port, identite: e.identite } : null }

  // ---------- Proton ----------
  async etatProton() {
    const p = await this.s.proton(await this.reglages.lire(), '0')
    if (!(await p.programme())) return { outil: false, connecte: false }
    try { return { outil: true, connecte: await p.connecte() } } catch (e) { return { outil: true, connecte: null, souci: e.message } }
  }
  async installerProton() {
    const p = await this.s.proton(await this.reglages.lire(), '0')
    try { await p.installer(this.chercher, (part) => this.suivre({ endroit: 'proton', etape: 'Téléchargement de l’outil de Proton', part })) } finally { this.suivre(null) }
  }
  async connecterProton() {
    this.connexion?.annuler()
    const p = this.connexion = await this.s.proton(await this.reglages.lire(), '0')
    try { await p.connecter((a) => { this.adresseProton = a; this.prevenir() }) } finally { if (this.connexion === p) this.connexion = null; this.adresseProton = null }
    await this.ajouterProton()
  }
  annulerProton() { this.connexion?.annuler() }
  /** Une fois l'outil connecté, par Établi ou par un autre usage. */
  async ajouterProton() {
    if (this.reglages.essai) {
      const r = await this.reglages.lire()
      if (!(await (await this.s.proton(r, '0')).copies(r.cle)).length) throw new Error('Il n’y a pas de sauvegarde sur ce compte Proton pour ces 24 mots. Vérifiez le compte, ou les mots.')
      await this.reglages.retenir()
    }
    return this.ajouter({ id: 'proton', genre: 'proton', nom: 'Proton Drive' })
  }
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
