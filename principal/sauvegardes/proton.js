// Proton Drive, par son outil officiel (https://proton.me/download/drive/cli/). Il garde lui-même la session, dans le
// trousseau du système : Établi ne voit ni le mot de passe, ni les clés.
//
// Un dépôt restic est fait de fichiers qui ne changent jamais, nommés par leur empreinte. Le recopier, c'est envoyer
// ceux qui n'y sont pas encore. Ce qui est déjà parti est noté ici, mais c'est le Drive qui a raison : on y regarde chaque
// jour, on le compare en entier chaque semaine, et on le redescend chaque mois.

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import { access, chmod, link, mkdir, open, readFile, readdir, rename, rm, stat } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { ecrireJSON, lireJSON } from '../dossier.js'
import { nomDepot } from './reglages.js'

/** La version essayée avec Établi, et l'empreinte que publie Proton. Un autre fichier est refusé. */
export const OUTIL = {
  version: '0.9.0',
  adresse: 'https://proton.me/download/drive/cli/0.9.0/linux-x64/proton-drive',
  sha512: '3533025ba69ae112b64e3e01fbcc1ad0688136a4043f6cf6a72886967d85fdcd9ec235479c2e113171614be5225bfba93427509a05ca5aa6071d924fa7e91ca8',
}
const PARENT = '/my-files/Etabli', MINUTE = 60 * 1000, LONG = 6 * 60 * MINUTE
/** Un lot : soixante-quatre fichiers, ou cent mégaoctets. Coupé en route, un envoi ne perd que le dernier. */
const LOT = 64, POIDS = 100 * 1024 ** 2
/** Ce que l'outil dit d'un fichier abîmé ; ses autres refus viennent du réseau, ou du service. */
const ABIME = /^(Integrity|Decryption)Error\b/
/**
 * Le dossier d'une copie : la clé et le dépôt y sont nommés, et son rang s'il a fallu en refaire une. Deux dépôts ne se
 * mélangent donc jamais, même faits avec la même clé.
 */
export const nomCopie = (cle, identite, copie = 1) => `${nomDepot(cle)}-${identite.slice(0, 16)}${copie > 1 ? `-${copie}` : ''}`
// Une version n'arrive qu'après tout ce qu'elle cite : coupée en route, la copie reste juste.
const VAGUES = [['config', 'keys', 'data'], ['index'], ['snapshots']]

const dire = (message, code) => Object.assign(new Error(message), { code })
/** Les empreintes d'un fichier, en une lecture : celle qui le nomme, et celle que Proton en retient. */
export async function empreintesDe(chemin, ...algos) { const l = algos.map((a) => createHash(a)); for await (const m of createReadStream(chemin)) for (const h of l) h.update(m); return l.map((h) => h.digest('hex')) }
export const empreinteDe = async (chemin) => (await empreintesDe(chemin, 'sha256'))[0]

export class Proton {
  /**
   * @param {{ dossier: string, outils: string, depot: string, nom: string, programme?: string }} o
   *   `dossier` : où garder ce qui est déjà parti ; `outils` : où ranger l'outil de Proton ; `depot` : le dépôt à recopier ; `nom` : celui de sa copie
   */
  constructor({ dossier, outils, depot, nom, programme = process.env.ETABLI_PROTON_DRIVE }) { Object.assign(this, { dossier, outils, depot, nom, force: programme }) }

  /** L'outil : celui d'Établi, sinon celui du système. */
  async programme() {
    const ici = join(this.outils, 'proton-drive')
    for (const c of [this.force, ici, ...(process.env.PATH ?? '').split(delimiter).map((d) => join(d, 'proton-drive'))]) if (c && await access(c, constants.X_OK).then(() => true, () => false)) return c
    return null
  }

  /** Télécharge l'outil chez Proton, vérifie son empreinte, et ne le rend exécutable qu'ensuite. */
  async installer(chercher = fetch, avance = () => {}, attendu = OUTIL) {
    const c = join(this.outils, 'proton-drive'), provisoire = `${c}.tmp`
    await mkdir(this.outils, { recursive: true, mode: 0o700 })
    const r = await chercher(attendu.adresse).catch(() => null)
    if (!r?.ok || !r.body) throw dire('Le site de Proton ne répond pas.', 'absent')
    const h = createHash('sha512'), f = await open(provisoire, 'w', 0o600), total = +(r.headers.get('content-length') ?? 0)
    let vu = 0
    try {
      for await (const m of r.body) { h.update(m); await f.write(m); vu += m.length; avance(total ? vu / total : null) }
      await f.sync()
    } catch (e) { await rm(provisoire, { force: true }); throw dire(`Le téléchargement s’est arrêté : ${e.message}`, 'absent') } finally { await f.close() }
    if (h.digest('hex') !== attendu.sha512) { await rm(provisoire, { force: true }); throw dire('Le fichier reçu n’est pas celui que Proton a publié pour cette version : il est refusé.', 'empreinte') }
    await chmod(provisoire, 0o700)
    await rename(provisoire, c)
    return c
  }

  /** Lance l'outil ; rend ce qu'il écrit. */
  async lancer(args, { surSortie, codes = [0], delai = 0 } = {}) {
    const programme = await this.programme()
    if (!programme) throw dire('L’outil de Proton n’est pas installé.', 'outil')
    return new Promise((ok, ko) => {
      const p = spawn(programme, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } })
      this.enCours = p
      const trop = delai && setTimeout(() => p.kill(), delai)
      let sortie = '', erreurs = ''
      p.stdout.setEncoding('utf8').on('data', (t) => { sortie += t; surSortie?.(sortie) })
      p.stderr.setEncoding('utf8').on('data', (t) => { erreurs = (erreurs + t).slice(-20000) })
      p.on('error', (e) => ko(dire(`L’outil de Proton ne démarre pas : ${e.message}`, 'outil')))
      p.on('close', (code, signal) => {
        this.enCours = null
        clearTimeout(trop)
        if (signal === 'SIGILL') return ko(dire('L’outil de Proton ne marche pas sur ce processeur : il lui faut les instructions AVX2.', 'outil'))
        if (code === null && trop) return ko(dire('Proton Drive ne répond pas.', 'absent'))
        if (codes.includes(code)) return ok({ code, sortie, erreurs })
        const t = `${erreurs}\n${sortie}`
        if (/need to login first|session.*(expired|invalid)|invalid.*session/i.test(t)) return ko(dire('La connexion à Proton est à refaire.', 'connexion'))
        if (/not enough|quota|storage (is )?full|insufficient/i.test(t)) return ko(dire('Il n’y a plus de place sur Proton Drive.', 'plein'))
        if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network|offline|unable to connect|socket/i.test(t)) return ko(dire('Proton Drive ne répond pas.', 'absent'))
        if (/node not found/i.test(t)) return ko(dire('Ce dossier n’est pas sur Proton Drive.', 'introuvable'))
        if (/secret|keychain|keyring|kwallet|org\.freedesktop\.secrets/i.test(t)) return ko(dire('Le trousseau du système est fermé, ou il manque le paquet libsecret-1-0 : Proton n’y trouve pas sa session.', 'trousseau'))
        ko(dire(`Proton Drive : ${(erreurs.trim().split('\n').at(-1) || `l’outil s’est arrêté (${code})`).slice(0, 300)}`, 'autre'))
      })
    })
  }
  async connecte() { try { await this.lancer(['filesystem', 'info', '--json', '/my-files'], { delai: MINUTE }); return true } catch (e) { if (e.code === 'connexion') return false; throw e } }
  /** Ouvre la page de connexion de Proton dans le navigateur, et attend. `surAdresse` : pour l'ouvrir soi-même si rien ne s'ouvre. */
  async connecter(surAdresse) {
    let dite = false
    await this.toutOublier() // peut-être un autre compte
    await this.lancer(['auth', 'login', '--json'], { surSortie: (t) => { const a = /"signInUrl":"(https:\/\/[^"]+)"/.exec(t)?.[1]; if (a && !dite) { dite = true; surAdresse?.(a) } } })
  }
  async deconnecter() { await this.lancer(['auth', 'logout']).catch(() => {}) }
  annuler() { this.enCours?.kill() }

  // ---------- envoyer ----------
  get memoire() { return join(this.dossier, `proton-${this.nom}.json`) }
  /** Ce qu'on croit là-bas, avec son empreinte SHA-1 ; `remplacer` : ce qui y est, mais différent ; `rates` : ce que Proton n'a pas rendu, et combien d'essais de suite. */
  async retenu() { return { envoyes: {}, remplacer: [], rates: {}, ...await lireJSON(this.memoire).catch(() => null) } }
  async retenir(m) { await ecrireJSON(this.memoire, m) }
  /** Le prochain envoi repasse sur tout, sans renvoyer ce qui est déjà là-bas. */
  async oublier() { await rm(this.memoire, { force: true }) }
  async toutOublier() { for (const n of await readdir(this.dossier).catch(() => [])) if (/^proton-.*\.json$/.test(n)) await rm(join(this.dossier, n), { force: true }) }

  /** Les fichiers du dépôt, par leur place : « data/ab/ab12… ». Les verrous n'en sont pas. */
  async fichiers() {
    const l = []
    const voir = async (d) => { for (const e of await readdir(join(this.depot, d), { withFileTypes: true }).catch(() => [])) { const c = join(d, e.name); if (e.isDirectory()) await voir(c); else if (e.isFile() && !/tmp/i.test(e.name)) l.push(c) } }
    for (const d of ['keys', 'data', 'index', 'snapshots']) await voir(d)
    return ['config', ...l]
  }

  /**
   * Envoie ce qui manque là-bas, un lot après l'autre, jusqu'à ce que `assez` le dise : le reste attend le passage suivant,
   * et ne retient pas les autres endroits. Rend le nombre de fichiers et d'octets partis, et combien il en reste.
   */
  async envoyer(avance = () => {}, assez = () => false) {
    const m = await this.retenu(), depot = await this.fichiers(), tous = depot.filter((c) => !(c in m.envoyes))
    if (!tous.length) return { fichiers: 0, octets: 0, reste: 0 }
    await this.parent()
    let fichiers = 0, octets = 0
    for (const vague of VAGUES) {
      for (const remplacer of [true, false]) {
        const l = tous.filter((c) => vague.includes(c.split('/')[0]) && m.remplacer.includes(c) === remplacer)
        for (const lot of await this.lots(l)) {
          if (fichiers && assez()) return { fichiers, octets, reste: tous.length - fichiers }
          avance({ fait: depot.length - tous.length + fichiers, total: depot.length })
          const r = await this.pousser(lot, remplacer)
          octets += r.octets
          fichiers += lot.length
          Object.assign(m.envoyes, r.sommes)
          m.remplacer = m.remplacer.filter((c) => !lot.includes(c))
          await this.retenir(m)
        }
      }
    }
    return { fichiers, octets, reste: 0 }
  }
  async lots(fichiers) {
    const r = []
    let lot = [], poids = 0
    for (const c of fichiers) {
      const { size } = await stat(join(this.depot, c))
      if (lot.length === LOT || (lot.length && poids + size > POIDS)) { r.push(lot); lot = []; poids = 0 }
      lot.push(c)
      poids += size
    }
    return lot.length ? [...r, lot] : r
  }
  async parent() {
    try { await this.lancer(['filesystem', 'info', '--json', PARENT], { delai: 2 * MINUTE }) } catch (e) {
      if (e.code !== 'introuvable') throw e
      await this.lancer(['filesystem', 'create-folder', '--json', '/my-files', PARENT.split('/').at(-1)], { delai: 2 * MINUTE })
    }
  }
  /**
   * Un lot, dans une arborescence de liens que l'outil envoie d'un coup, en la réunissant avec ce qui est déjà là-bas.
   * `remplacer` : ce que le Drive a sous ce nom n'est pas le bon ; il va dans la corbeille de Proton.
   */
  async pousser(lot, remplacer) {
    const scene = join(this.depot, '..', '.vers-proton'), racine = join(scene, this.nom), sommes = {}
    await rm(scene, { recursive: true, force: true })
    let octets = 0
    try {
      for (const c of lot) {
        const de = join(this.depot, c), [sha256, sha1] = await empreintesDe(de, 'sha256', 'sha1')
        // Un fichier abîmé ici n'ira pas remplacer l'espoir qu'il soit bon ailleurs.
        if (c !== 'config' && sha256 !== c.split('/').at(-1)) throw dire('Un fichier de la sauvegarde de cet ordinateur est abîmé : il n’a pas été envoyé.', 'abime')
        await mkdir(dirname(join(racine, c)), { recursive: true })
        await link(de, join(racine, c))
        sommes[c] = sha1
        octets += (await stat(de)).size
      }
      const { code, sortie, erreurs } = await this.lancer(['filesystem', 'upload', '--json', '--skip-thumbnails', '--file-conflict-strategy', remplacer ? 'replace' : 'skip', '--folder-conflict-strategy', 'merge', racine, PARENT], { codes: [0, 1], delai: LONG })
      const r = resume(sortie)
      if (code === 0 && r && !r.failedItems) return { octets, sommes }
      const pourquoi = r?.failures?.[0]?.error ?? erreurs.trim().split('\n').at(-1) ?? ''
      if (/need to login first/i.test(erreurs)) throw dire('La connexion à Proton est à refaire.', 'connexion')
      throw dire(/quota|storage|space/i.test(pourquoi) ? 'Il n’y a plus de place sur Proton Drive.' : `Proton Drive n’a pas tout reçu : ${pourquoi.slice(0, 200)}`, /quota|storage|space/i.test(pourquoi) ? 'plein' : 'absent')
    } finally { await rm(scene, { recursive: true, force: true }) }
  }

  // ---------- comparer ----------
  /** Un dossier là-bas : Map nom → { dossier, sha1, date } ; vide s'il n'existe pas. `ou` : dans une copie, la nôtre par défaut. */
  async lister(ou = '', copie = this.nom) {
    const { sortie } = await this.lancer(['filesystem', 'list', '--json', [PARENT, copie, ou].filter(Boolean).join('/')], { delai: 5 * MINUTE }).catch((e) => { if (e.code !== 'introuvable') throw e; return { sortie: '[]' } })
    return new Map(tableau(sortie).filter((x) => x?.name?.ok).map((x) => [x.name.value, { dossier: x.type === 'folder', sha1: x.activeRevision?.claimedDigests?.sha1 ?? null, date: x.modificationTime ?? x.creationTime ?? '' }]))
  }
  /** Notre copie est-elle toujours sur ce compte ? Supprimée, ou sur un autre : tout repartira. */
  async reconnaitre() {
    const attendus = new Set(Object.keys((await this.retenu()).envoyes).map((c) => c.split('/')[0]))
    if (!attendus.size) return
    const la = await this.lister()
    if (![...attendus].every((n) => la.has(n))) await this.oublier()
  }
  /** Compare toute la copie avec ce qu'on croit y avoir mis, sans rien télécharger. Ce qui manque ou diffère repart au prochain envoi. */
  async controler(avance = () => {}) {
    const m = await this.retenu(), dossiers = [...new Set(Object.keys(m.envoyes).map((c) => c.split('/').slice(0, -1).join('/')))]
    let change = false
    for (const [i, d] of dossiers.entries()) {
      avance(i / dossiers.length)
      const la = await this.lister(d)
      for (const c of Object.keys(m.envoyes).filter((x) => x.split('/').slice(0, -1).join('/') === d)) {
        const x = la.get(c.split('/').at(-1))
        if (x && !x.dossier && (!x.sha1 || x.sha1 === m.envoyes[c])) continue
        if (x) m.remplacer.push(c)
        delete m.envoyes[c]
        change = true
      }
    }
    if (change) await this.retenir(m)
  }

  // ---------- reprendre ----------
  /**
   * Les copies que cette clé a faites : [{ nom, date, versions }], celles qui ont au moins une version d'abord, la dernière
   * servie en tête. Une copie sans version est un envoi qui n'est pas arrivé au bout.
   */
  async copies(cle) {
    const l = []
    for (const [nom, x] of await this.lister('', '')) {
      if (!x.dossier || !nom.startsWith(`${nomDepot(cle)}-`)) continue
      const dates = [...(await this.lister('snapshots', nom)).values()].map((v) => v.date).sort((a, b) => Date.parse(b) - Date.parse(a))
      l.push({ nom, date: dates[0] ?? x.date, versions: dates.length })
    }
    return l.sort((a, b) => !!b.versions - !!a.versions || Date.parse(b.date) - Date.parse(a.date))
  }
  /**
   * Télécharge toute une copie dans `vers` ; ce qui n'est pas venu est redemandé une fois. Rend le dossier du dépôt obtenu,
   * combien de fichiers manquent (`rates`), et le nom de ceux que l'outil dit abîmés (`abimes`).
   */
  async telecharger(vers, nom = this.nom) {
    await mkdir(vers, { recursive: true, mode: 0o700 })
    let r
    for (let i = 0; i < 2 && (!r || r.failedItems); i++) {
      const { sortie, erreurs } = await this.lancer(['filesystem', 'download', '--json', '--file-conflict-strategy', 'skip', '--folder-conflict-strategy', 'merge', `${PARENT}/${nom}`, vers], { codes: [0, 1], delai: LONG })
      r = resume(sortie)
      if (!r) throw dire(/need to login first/i.test(erreurs) ? 'La connexion à Proton est à refaire.' : 'Proton Drive n’a pas rendu la sauvegarde : réessayez.', /need to login first/i.test(erreurs) ? 'connexion' : 'absent')
    }
    return { copie: join(vers, nom), rates: r.failedItems ?? 0, abimes: new Set((r.failures ?? []).filter((x) => ABIME.test(x.error)).map((x) => x.name)) }
  }
  /**
   * La copie reçue est-elle bonne ? null, ou combien de fichiers sont abîmés. Chacun a pour nom l'empreinte de son contenu :
   * il se vérifie sans rien demander à personne. Un fichier que Proton n'a pas rendu n'est pas abîmé pour autant : c'est
   * presque toujours le réseau. On le redemande chaque jour ; au bout de cinq, on le dit.
   */
  async verifier(copie, { rates = 0, abimes = new Set() } = {}) {
    const m = await this.retenu(), absents = [], nomDe = (c) => c.split('/').at(-1)
    let casses = 0
    for (const c of (await this.fichiers()).filter((x) => x in m.envoyes)) {
      const recu = join(copie, c), la = await stat(recu).catch(() => null)
      if (!la && !abimes.has(nomDe(c))) absents.push(c)
      else if (!la || (c === 'config' ? !(await readFile(recu)).equals(await readFile(join(this.depot, c))) : await empreinteDe(recu) !== nomDe(c))) casses++
    }
    m.rates = Object.fromEntries(absents.map((c) => [c, (m.rates[c] ?? 0) + 1]))
    const jamais = absents.filter((c) => m.rates[c] >= 5).length
    if (absents.length && !rates) for (const c of absents) delete m.envoyes[c] // l'outil n'a rien refusé : ils n'y sont plus, et repartiront
    await this.retenir(m)
    if (casses) return casses > 1 ? `${casses} fichiers` : 'un fichier'
    if (jamais && rates) throw dire(`Depuis cinq jours, Proton Drive ne rend pas ${jamais > 1 ? `${jamais} fichiers` : 'un fichier'} de cette copie : elle ne suffirait peut-être pas à tout retrouver.`, 'rendu')
    if (absents.length) throw dire(rates ? 'Proton Drive n’a pas tout rendu. L’essai sera refait demain.' : 'Il manquait des fichiers sur Proton Drive : ils repartent au prochain passage.', 'absent')
    return null
  }
}
/** Le tableau JSON que l'outil écrit ligne après ligne. */
const tableau = (sortie) => JSON.parse(sortie.slice(sortie.indexOf('['), sortie.lastIndexOf(']') + 1) || '[]')
function resume(sortie) { for (const l of sortie.trim().split('\n').reverse()) { try { const v = JSON.parse(l); if ('transferredItems' in v) return v } catch { /* pas cette ligne */ } } return null }
