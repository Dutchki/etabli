// Proton Drive, par son outil officiel (https://proton.me/download/drive/cli/). Il garde lui-même la session, dans le
// trousseau du système : Établi ne voit ni le mot de passe, ni les clés.
//
// Un dépôt restic est fait de fichiers qui ne changent jamais, nommés par leur empreinte. Le recopier, c'est envoyer
// ceux qui n'y sont pas encore. Rien n'est jamais remplacé ni supprimé là-bas.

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
const PARENT = '/my-files/Etabli', LOT = 64, MINUTE = 60 * 1000
/** Le dossier d'une copie : la clé et le dépôt y sont nommés. Deux dépôts ne se mélangent donc jamais, même faits avec la même clé. */
export const nomCopie = (cle, identite) => `${nomDepot(cle)}-${identite.slice(0, 8)}`
// Une version n'arrive qu'après tout ce qu'elle cite : coupée en route, la copie reste juste.
const VAGUES = [['config', 'keys', 'data'], ['index'], ['snapshots']]

const dire = (message, code) => Object.assign(new Error(message), { code })
export async function empreinteDe(chemin, algo = 'sha256') { const h = createHash(algo); for await (const m of createReadStream(chemin)) h.update(m); return h.digest('hex') }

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
        if (/secret|keychain|keyring|kwallet|org\.freedesktop\.secrets/i.test(t)) return ko(dire('Le trousseau du système est fermé, ou il manque le paquet libsecret-1-0 : Proton n’y trouve pas sa session.', 'trousseau'))
        ko(dire(`Proton Drive : ${(erreurs.trim().split('\n').at(-1) || `l’outil s’est arrêté (${code})`).slice(0, 300)}`, 'autre'))
      })
    })
  }
  async connecte() { try { await this.lancer(['filesystem', 'info', '--json', '/my-files'], { delai: MINUTE }); return true } catch (e) { if (e.code === 'connexion') return false; throw e } }
  /** Ouvre la page de connexion de Proton dans le navigateur, et attend. `surAdresse` : pour l'ouvrir soi-même si rien ne s'ouvre. */
  async connecter(surAdresse) {
    let dite = false
    await this.lancer(['auth', 'login', '--json'], { surSortie: (t) => { const a = /"signInUrl":"(https:\/\/[^"]+)"/.exec(t)?.[1]; if (a && !dite) { dite = true; surAdresse?.(a) } } })
  }
  async deconnecter() { await this.lancer(['auth', 'logout']).catch(() => {}) }
  annuler() { this.enCours?.kill() }

  // ---------- envoyer ----------
  get memoire() { return join(this.dossier, `proton-${this.nom}.json`) }
  /** Les fichiers du dépôt, par leur place : « data/ab/ab12… ». Les verrous n'en sont pas. */
  async fichiers() {
    const l = []
    const voir = async (d) => { for (const e of await readdir(join(this.depot, d), { withFileTypes: true }).catch(() => [])) { const c = join(d, e.name); if (e.isDirectory()) await voir(c); else if (e.isFile() && !/tmp/i.test(e.name)) l.push(c) } }
    for (const d of ['keys', 'data', 'index', 'snapshots']) await voir(d)
    return ['config', ...l]
  }

  /** Envoie ce qui manque là-bas. Rend le nombre de fichiers et d'octets partis. */
  async envoyer(avance = () => {}) {
    const deja = new Set((await lireJSON(this.memoire).catch(() => null))?.envoyes ?? []), tous = (await this.fichiers()).filter((c) => !deja.has(c))
    if (!tous.length) return { fichiers: 0, octets: 0 }
    await this.parent()
    let fichiers = 0, octets = 0
    for (const vague of VAGUES) {
      const l = tous.filter((c) => vague.includes(c.split('/')[0]))
      for (let i = 0; i < l.length; i += LOT) {
        const lot = l.slice(i, i + LOT)
        avance({ fait: fichiers, total: tous.length })
        octets += await this.pousser(lot)
        fichiers += lot.length
        for (const c of lot) deja.add(c)
        await ecrireJSON(this.memoire, { envoyes: [...deja].sort() })
      }
    }
    return { fichiers, octets }
  }
  async parent() {
    try { await this.lancer(['filesystem', 'info', '--json', PARENT], { delai: 2 * MINUTE }) } catch (e) {
      if (e.code !== 'autre') throw e
      await this.lancer(['filesystem', 'create-folder', '--json', '/my-files', PARENT.split('/').at(-1)])
    }
  }
  /** Un lot, dans une arborescence de liens que l'outil envoie d'un coup, en la réunissant avec ce qui est déjà là-bas. */
  async pousser(lot) {
    const scene = join(this.depot, '..', '.vers-proton'), racine = join(scene, this.nom)
    await rm(scene, { recursive: true, force: true })
    let octets = 0
    try {
      for (const c of lot) {
        const de = join(this.depot, c), nom = c.split('/').at(-1)
        // Un fichier abîmé ici n'ira pas remplacer l'espoir qu'il soit bon ailleurs.
        if (c !== 'config' && await empreinteDe(de) !== nom) throw dire('Un fichier de la sauvegarde de cet ordinateur est abîmé : il n’a pas été envoyé.', 'abime')
        await mkdir(dirname(join(racine, c)), { recursive: true })
        await link(de, join(racine, c))
        octets += (await stat(de)).size
      }
      const { code, sortie, erreurs } = await this.lancer(['filesystem', 'upload', '--json', '--skip-thumbnails', '--file-conflict-strategy', 'skip', '--folder-conflict-strategy', 'merge', racine, PARENT], { codes: [0, 1] })
      const r = resume(sortie)
      if (code === 0 && r && !r.failedItems) return octets
      const pourquoi = r?.failures?.[0]?.error ?? erreurs.trim().split('\n').at(-1) ?? ''
      if (/need to login first/i.test(erreurs)) throw dire('La connexion à Proton est à refaire.', 'connexion')
      throw dire(/quota|storage|space/i.test(pourquoi) ? 'Il n’y a plus de place sur Proton Drive.' : `Proton Drive n’a pas tout reçu : ${pourquoi.slice(0, 200)}`, /quota|storage|space/i.test(pourquoi) ? 'plein' : 'absent')
    } finally { await rm(scene, { recursive: true, force: true }) }
  }

  // ---------- reprendre ----------
  /** Les copies que cette clé a faites, la plus récente d'abord : [{ nom, date }]. */
  async copies(cle) {
    let sortie
    try { ({ sortie } = await this.lancer(['filesystem', 'list', '--json', PARENT], { delai: 2 * MINUTE })) } catch (e) { if (e.code === 'autre') return []; throw e }
    const l = JSON.parse(sortie.slice(sortie.indexOf('['), sortie.lastIndexOf(']') + 1) || '[]')
    return l.filter((x) => x?.type === 'folder' && x.name?.ok && x.name.value.startsWith(`${nomDepot(cle)}-`)).map((x) => ({ nom: x.name.value, date: x.modificationTime ?? x.creationTime ?? '' })).sort((a, b) => (a.date < b.date ? 1 : -1))
  }
  /** Télécharge toute la copie dans `vers`. Rend le dossier du dépôt obtenu. */
  async telecharger(vers, nom = this.nom) {
    await mkdir(vers, { recursive: true, mode: 0o700 })
    const { sortie } = await this.lancer(['filesystem', 'download', '--json', '--file-conflict-strategy', 'skip', '--folder-conflict-strategy', 'merge', `${PARENT}/${nom}`, vers])
    const r = resume(sortie)
    if (!r || r.failedItems) throw dire('Proton Drive n’a pas tout rendu : réessayez.', 'absent')
    return join(vers, nom)
  }
  /** Chaque fichier a pour nom l'empreinte de son contenu : la copie reçue se vérifie sans rien demander à personne. */
  async verifier(copie) {
    const ici = await this.fichiers(), attendus = new Set((await lireJSON(this.memoire).catch(() => null))?.envoyes ?? [])
    for (const c of ici.filter((x) => attendus.has(x))) {
      const recu = join(copie, c)
      if (!(await stat(recu).catch(() => null))) return `il manque ${c.split('/')[0]}/${c.split('/').at(-1).slice(0, 8)}`
      if (c === 'config' ? !(await readFile(recu)).equals(await readFile(join(this.depot, c))) : await empreinteDe(recu) !== c.split('/').at(-1)) return `${c.split('/')[0]}/${c.split('/').at(-1).slice(0, 8)} est abîmé`
    }
    return null
  }
  /** Oublie ce qui est parti : le prochain envoi repasse sur tout, sans renvoyer ce qui est déjà là-bas. */
  async oublier() { await rm(this.memoire, { force: true }) }
}
function resume(sortie) { for (const l of sortie.trim().split('\n').reverse()) { try { const v = JSON.parse(l); if ('transferredItems' in v) return v } catch { /* pas cette ligne */ } } return null }
