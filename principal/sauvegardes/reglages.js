// Les sauvegardes : ce qui est réglé, et ce qui s'est passé.
//
//   ~/.config/etabli/sauvegardes.json        la clé, et les endroits où sauvegarder ; l'application l'écrit
//   ~/.config/etabli/sauvegardes-etat.json   les dates, les tailles, les erreurs ; chaque passage l'écrit
//
// La clé reste sur cet ordinateur, lisible par son propriétaire seul : sans elle, rien ne se sauvegarderait tout seul.
// Elle n'ouvre que les sauvegardes. Le coffre, dedans, garde sa propre phrase.

import { createHash } from 'node:crypto'
import { open, rm, stat, utimes } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { enMots, nouvelleCle, verifierMots } from '../coffre/mots.js'
import { ecrireJSON, lireJSON } from '../dossier.js'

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

  async lire() { return lireJSON(this.chemin('sauvegardes.json')) }
  async ecrire(r) { await ecrireJSON(this.chemin('sauvegardes.json'), r); return r }
  async etat() { return { endroits: {}, ...await lireJSON(this.chemin('sauvegardes-etat.json')).catch(() => null) } }
  async noter(changer) { const e = await this.etat(); changer(e); await ecrireJSON(this.chemin('sauvegardes-etat.json'), e); return e }

  /** Les réglages d'une première fois. `mots` : la clé d'avant, quand on retrouve ses sauvegardes sur un nouvel ordinateur. */
  async creer(mots = null) {
    if (await this.lire()) throw new Error('Les sauvegardes sont déjà réglées.')
    const cle = mots ? verifierMots(mots) : enMots(nouvelleCle())
    return this.ecrire({ sauvegardes: 1, cree: new Date().toISOString(), cle, feuille: null, endroits: [{ id: 'ici', genre: 'ici', nom: 'Cet ordinateur' }] })
  }

  /**
   * Une sauvegarde à la fois, même entre l'application et la minuterie. Rend de quoi libérer ; null si une autre est en cours.
   * Un verrou qui ne bouge plus depuis trente secondes est celui d'un programme arrêté net.
   */
  async verrou() {
    const c = this.chemin('sauvegardes.verrou')
    for (let i = 0; i < 2; i++) {
      try {
        const f = await open(c, 'wx', 0o600)
        await f.close()
        const vivant = setInterval(() => { const d = new Date(); utimes(c, d, d).catch(() => {}) }, 5000)
        return async () => { clearInterval(vivant); await rm(c, { force: true }) }
      } catch (e) { if (e.code !== 'EEXIST') throw e }
      const age = await stat(c).then((s) => Math.abs(Date.now() - s.mtimeMs), () => 0)
      if (age < 30000) return null
      await rm(c, { force: true })
    }
    return null
  }
}

/** Le nom du dépôt chez les autres (serveur, Proton) : il vient de la clé, sans rien en dire. Les 24 mots suffisent donc à le retrouver. */
export const nomDepot = (cle) => createHash('sha256').update(`etabli sauvegardes ${cle}`).digest('hex').slice(0, 12)
