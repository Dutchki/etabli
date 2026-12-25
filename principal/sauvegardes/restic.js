// restic (https://restic.net) fait les sauvegardes : chiffrées avant de partir, sans doublon, et relisibles sans Établi.
// Ici : le lancer, et dire ses erreurs en français.

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'

const dire = (message, code, plus = {}) => Object.assign(new Error(message), { code, ...plus })
// Dans l'ordre : la première qui correspond.
const ERREURS = [
  [/wrong password or no key found/i, 'cle', 'Cette clé n’ouvre pas cette sauvegarde.'],
  [/REMOTE HOST IDENTIFICATION HAS CHANGED|Host key verification failed/i, 'identite', 'Ce serveur n’est pas celui que vous aviez relié : son identité a changé. Rien ne lui a été envoyé. Si vous l’avez réinstallé, reliez-le de nouveau.'],
  [/Permission denied \(/i, 'refuse', 'Le serveur refuse la clé d’Établi. Relancez-y la commande de liaison.'],
  [/Could not resolve hostname|Connection timed out|No route to host|Network is unreachable|Connection refused|Operation timed out|Connection reset|Connection closed by/i, 'absent', 'Le serveur ne répond pas.'],
  [/rclone: .*not found|command not found/i, 'outil', 'Le serveur n’a pas rclone. Relancez-y la commande de liaison.'],
  [/no space left on device|disk quota exceeded/i, 'plein', 'Il n’y a plus de place à cet endroit.'],
  [/Is there a repository at the following location|unable to open config file|repository does not exist/i, 'vide', 'Il n’y a pas de sauvegarde à cet endroit.'],
  [/already locked/i, 'occupe', 'Une autre sauvegarde est en cours à cet endroit.'],
  [/read-only file system/i, 'lecture', 'Cet endroit est en lecture seule.'],
  [/repository contains errors|ciphertext verification failed|does not match (id|hash)|hash (mismatch|does not match)|invalid data returned|zero size, invalid repository/i, 'abime', 'Cette sauvegarde est abîmée : restic y trouve des erreurs.'],
]
/** Aucun passage ne dure une journée : au-delà, c'est que quelque chose ne répond plus. */
const LIMITE = 12 * 3600 * 1000
export function traduire(sortie, code) {
  // rclone signale à chaque fois qu'il n'a pas de configuration : c'est voulu.
  // Depuis la 0.17, restic dit aussi ses erreurs en JSON : on n'en garde que la phrase.
  const phrase = (x) => { try { const v = JSON.parse(x); return v.message ?? v.error?.message ?? '' } catch { return x } }
  // Quand il s'arrête net, il écrit aussi où il en était dans son code : cela ne dit rien à personne.
  const l = sortie.split('\n').flatMap((x) => phrase(x.trim()).split('\n')).map((x) => x.trim()).filter((x) => x && !/NOTICE: Config file|^(main|runtime|github\.com)[./]|\.(go|s):\d+$/.test(x)), propre = l.join('\n')
  for (const [motif, c, texte] of ERREURS) if (motif.test(propre)) return dire(texte, c)
  return dire(`La sauvegarde n’a pas abouti : ${(l.find((x) => /^Fatal/.test(x)) ?? l.at(-1) ?? `restic s’est arrêté (${code})`).slice(0, 300)}`, 'autre')
}

/** restic lit ses options comme une ligne de CSV : une virgule ou un guillemet dedans se protègent. */
export const enCsv = (o) => `"${o.replaceAll('"', '""')}"`

const PROGRAMME = process.env.ETABLI_RESTIC || 'restic'
export const present = () => new Promise((ok) => { const p = spawn(PROGRAMME, ['version'], { stdio: ['ignore', 'pipe', 'ignore'] }); let t = ''; p.stdout.on('data', (d) => { t += d }); p.on('error', () => ok(null)); p.on('close', (c) => ok(c === 0 ? /restic (\S+)/.exec(t)?.[1] ?? '?' : null)) })

export class Depot {
  /**
   * @param {{ adresse: string, options?: string[], cle: string, cache: string }} o
   *   `adresse` : un dossier, ou « rclone:… » derrière SSH ; `options` : ce que restic doit savoir pour y aller
   */
  constructor({ adresse, options = [], cle, cache }) { Object.assign(this, { adresse, options, cle, cache }) }
  get local() { return !this.adresse.startsWith('rclone:') }

  /** Lance restic. Rend ses lignes JSON (`avance` les reçoit à mesure ; `brut` : telles quelles), et tout ce qu'il a dit d'un bloc. */
  lancer(commande, args = [], { dossier, avance, brut = false, codes = [0] } = {}) {
    return new Promise((ok, ko) => {
      const p = spawn(PROGRAMME, ['-r', this.adresse, ...this.options.flatMap((o) => ['-o', enCsv(o)]), '--cache-dir', join(this.cache, 'restic'), '--json', commande, ...args], {
        cwd: dossier, stdio: ['ignore', 'pipe', 'pipe'],
        env: { PATH: process.env.PATH, HOME: process.env.HOME, LANG: 'C.UTF-8', TMPDIR: process.env.TMPDIR ?? '/tmp', RESTIC_PASSWORD: this.cle, RESTIC_PROGRESS_FPS: '2' },
      })
      const lignes = [], trop = setTimeout(() => p.kill(), LIMITE)
      let reste = '', erreurs = '', texte = ''
      p.stdout.setEncoding('utf8').on('data', (t) => {
        if (texte.length < 1e5) texte += t
        const l = (reste + t).split('\n')
        reste = l.pop()
        for (const x of l) lire(x)
      })
      const lire = (x) => { if (!x.trim()) return; if (brut) return lignes.push(x.trim()); let v; try { v = JSON.parse(x) } catch { return }; if (v?.message_type === 'status') avance?.(v); else lignes.push(v) }
      p.stderr.setEncoding('utf8').on('data', (t) => { erreurs = (erreurs + t).slice(-20000) })
      p.on('error', (e) => { clearTimeout(trop); ko(e.code === 'ENOENT' ? dire('restic n’est pas installé : sudo apt install restic', 'restic') : e) })
      p.on('close', (code) => { clearTimeout(trop); lire(reste); if (codes.includes(code)) ok({ code, lignes, texte }); else if (code === null) ko(dire('Cet endroit ne répond plus.', 'absent')); else ko(traduire(`${erreurs}\n${lignes.map((x) => x?.message ?? '').join('\n')}`, code)) })
    })
  }

  // Lire ne pose pas de verrou : rien n'est jamais supprimé d'un dépôt, et un disque en lecture seule se relit ainsi.

  /** L'identité du dépôt, s'il y en a un et que cette clé l'ouvre ; null s'il n'y en a pas. Deux dépôts n'ont jamais la même. */
  async identite() {
    if (this.local && !existsSync(join(this.adresse, 'config'))) return null
    let id
    // restic écrit cette réponse-ci sur plusieurs lignes.
    try { id = JSON.parse((await this.lancer('cat', ['config', '--no-lock'])).texte).id } catch (e) { if (e.code === 'vide') return null; throw e }
    if (!/^[0-9a-f]{64}$/.test(id)) throw dire('restic n’a pas dit quelle est cette sauvegarde.', 'autre')
    return id
  }
  /** Cette version y est-elle encore ? La liste vient de l'endroit même ; demandée seule, une version viendrait du cache de cet ordinateur. */
  async contient(version) {
    if (!version) return false
    if (this.local) return existsSync(join(this.adresse, 'config')) && existsSync(join(this.adresse, 'snapshots', version))
    return (await this.lancer('list', ['snapshots', '--no-lock'], { brut: true })).lignes.some((x) => x.includes(version))
  }
  async creer() { await this.lancer('init') }
  /** Un verrou laissé par un passage coupé net s'en va ; ceux des autres restent. */
  async liberer() { await this.lancer('unlock').catch((e) => { if (e.code !== 'autre') throw e }) }

  /** Sauvegarde `nom`, un dossier de `dossier`. `incomplet` : des fichiers n'ont pas pu être lus. */
  async sauvegarder(dossier, nom, avance) {
    const { code, lignes } = await this.lancer('backup', ['--ignore-ctime', '--host', hostname(), nom], { dossier, avance, codes: [0, 3] })
    const s = lignes.find((x) => x.message_type === 'summary')
    if (!s?.snapshot_id) throw dire('restic n’a pas dit ce qu’il a sauvegardé.', 'autre')
    return { version: s.snapshot_id, ajoute: s.data_added_packed ?? s.data_added ?? 0, fichiers: s.total_files_processed, incomplet: code === 3 }
  }
  /** Les versions, de la plus récente à la plus ancienne, et l'ordinateur d'où chacune vient. */
  async versions() {
    const { lignes } = await this.lancer('snapshots', ['--no-lock'])
    return (lignes.flat() ?? []).filter((x) => x?.id).map((x) => ({ id: x.id, date: x.time, machine: x.hostname ?? '' })).sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  }
  /** Les fichiers d'une version : [{ chemin, taille, date }], sans le dossier de tête. */
  async fichiers(version) {
    const { lignes } = await this.lancer('ls', ['--no-lock', version])
    return lignes.filter((x) => x.type === 'file' && x.path).map((x) => ({ chemin: x.path.split('/').slice(2).join('/'), taille: x.size ?? 0, date: x.mtime }))
  }
  /** Relit la structure, et un quart des données, chaque semaine le suivant (`quart` : de 1 à 4) ; `tout` : toutes. */
  async verifier({ tout = false, quart = 1 } = {}) { await this.lancer('check', [tout ? '--read-data' : `--read-data-subset=${quart}/4`]) }
  /** Ressort une version, ou seulement certains fichiers, dans `vers`. Rend le dossier obtenu. `neuf` : sans rien prendre au cache, comme un ordinateur neuf. */
  async restaurer(version, vers, { seulement = null, neuf = false, avance } = {}) {
    // Un nom peut contenir des caractères que restic lirait comme un motif.
    const motif = (c) => `/*/${c.replace(/[\\*?[\]]/g, '\\$&')}`
    await this.lancer('restore', ['--no-lock', ...(neuf ? ['--no-cache'] : []), version, '--target', vers, ...(seulement ?? []).flatMap((c) => ['--include', motif(c)])], { avance })
    return vers
  }
}
