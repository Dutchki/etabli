// Les sauvegardes : ce qui est réglé, et ce qui s'est passé.
//
//   ~/.config/etabli/sauvegardes.json        la clé, et les endroits où sauvegarder ; l'application l'écrit
//   ~/.config/etabli/sauvegardes-etat.json   les dates, les tailles, les erreurs ; chaque passage l'écrit
//
// La clé reste sur cet ordinateur, lisible par son propriétaire seul : sans elle, rien ne se sauvegarderait tout seul.
// Elle n'ouvre que les sauvegardes. Le coffre, dedans, garde sa propre phrase.

import { createHash, randomBytes } from 'node:crypto'
import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { enMots, nouvelleCle, verifierMots } from '../coffre/mots.js'
import { ecrireJSON, horodatage, lireJSON } from '../dossier.js'

/** L'instant où un programme a démarré, tel que le système le note ; null s'il n'existe plus. Deux programmes n'ont jamais le même. */
const naissance = async (pid) => { try { const t = await readFile(`/proc/${pid}/stat`, 'latin1'); return `${(await readFile('/proc/sys/kernel/random/boot_id', 'latin1')).trim()}/${t.slice(t.lastIndexOf(')') + 2).split(' ')[19]}` } catch { return null } }
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms) })
const xdg = (nom, ...sinon) => process.env[nom] || join(homedir(), ...sinon)
/** Où vont la configuration, le dépôt de cet ordinateur, et ce qui peut se refaire. */
export const lieux = (config = process.env.ETABLI_CONFIG || join(xdg('XDG_CONFIG_HOME', '.config'), 'etabli')) => ({
  config,
  // Des réglages d'essai gardent tout chez eux.
  depot: process.env.ETABLI_CONFIG ? join(process.env.ETABLI_CONFIG, 'depots') : join(xdg('XDG_DATA_HOME', '.local', 'share'), 'etabli', 'sauvegardes'),
  cache: process.env.ETABLI_CONFIG ? join(process.env.ETABLI_CONFIG, 'cache') : join(xdg('XDG_CACHE_HOME', '.cache'), 'etabli'),
})

export class Reglages {
  constructor(ou = lieux()) { this.lieux = ou }
  chemin(...m) { return join(this.lieux.config, ...m) }

  // Des mots tapés sur un ordinateur neuf restent en mémoire (`essai`) tant qu'aucune sauvegarde ne s'est ouverte avec eux :
  // d'autres mots, tapés là par erreur, n'iraient pas sur le disque.
  async lire() { return this.essai ?? lireJSON(this.chemin('sauvegardes.json')) }
  async ecrire(r) { if (this.essai) this.essai = r; else await ecrireJSON(this.chemin('sauvegardes.json'), r); return r }
  async retenir() { const r = this.essai; if (!r) return; this.essai = null; await this.ecrire(r) }
  async etat() { return { endroits: {}, ...await lireJSON(this.chemin('sauvegardes-etat.json')).catch(() => null) } }
  async noter(changer) { const e = await this.etat(); changer(e); await ecrireJSON(this.chemin('sauvegardes-etat.json'), e); return e }

  /** Les réglages d'une première fois. `mots` : la clé d'avant, quand on retrouve ses sauvegardes sur un nouvel ordinateur. */
  async creer(mots = null) {
    if (!this.essai && await this.lire()) throw new Error('Les sauvegardes sont déjà réglées.')
    const cle = mots ? verifierMots(mots, 'sauvegardes') : enMots(nouvelleCle(), 'sauvegardes')
    this.essai = mots ? {} : null
    // Ce qu'on savait d'une autre clé ne vaut rien pour celle-ci.
    await rename(this.chemin('sauvegardes-etat.json'), this.chemin(`sauvegardes-etat-avant-${horodatage()}.json`)).catch(() => {})
    return this.ecrire({ sauvegardes: 1, cree: new Date().toISOString(), cle, feuille: null, endroits: [{ id: 'ici', genre: 'ici', nom: 'Cet ordinateur' }] })
  }

  /**
   * Une sauvegarde à la fois, même entre l'application et la minuterie. Rend de quoi libérer ; null si une autre est en cours.
   * Le verrou dit quel programme le tient. S'il n'existe plus, le verrou ne vaut plus rien ; s'il existe encore, il tient,
   * même après une nuit de veille au milieu d'un envoi.
   */
  async verrou() {
    const c = this.chemin('sauvegardes.verrou'), lire = () => readFile(c, 'utf8').catch(() => ''), moi = `${process.pid} ${await naissance(process.pid)} ${randomBytes(4).toString('hex')}`
    for (let i = 0; i < 2; i++) {
      try {
        await writeFile(c, moi, { flag: 'wx', mode: 0o600 })
        await pause(50) // deux programmes ont pu retirer le même verrou mort : le dernier écrit l'emporte
        return await lire() === moi ? async () => { if (await lire() === moi) await rm(c, { force: true }) } : null
      } catch (e) { if (e.code !== 'EEXIST') throw e }
      const [pid, ne] = (await lire()).split(' ')
      if (ne ? await naissance(pid) === ne : await stat(c).then((s) => Math.abs(Date.now() - s.mtimeMs) < 10000, () => false)) return null
      await rm(c, { force: true })
    }
    return null
  }
}

/** Le nom du dépôt chez les autres (serveur, Proton) : il vient de la clé, sans rien en dire. Les 24 mots suffisent donc à le retrouver. */
export const nomDepot = (cle) => createHash('sha256').update(`etabli sauvegardes ${cle}`).digest('hex').slice(0, 12)
