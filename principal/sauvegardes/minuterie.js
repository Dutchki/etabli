// La minuterie : systemd lance une sauvegarde par heure, Établi ouvert ou non, et rattrape celles manquées ordinateur éteint.
// Les unités sont livrées avec le paquet (paquet/systemd/) ; chacun les met en route pour son compte.

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const lancer = promisify(execFile), UNITE = 'etabli-sauvegarde.timer'
const systemctl = (...a) => lancer('systemctl', ['--user', ...a], { timeout: 15000 })

/** « active », « arretee », ou « absente » quand ce système n'a pas systemd ou qu'Établi vient du dépôt. */
export async function etatMinuterie() {
  if (process.env.ETABLI_CONFIG) return 'absente' // des réglages d'essai ne touchent pas à la vraie
  try { const { stdout } = await systemctl('show', UNITE, '--property=LoadState,ActiveState'); return /LoadState=loaded/.test(stdout) ? (/ActiveState=active/.test(stdout) ? 'active' : 'arretee') : 'absente' } catch { return 'absente' }
}
export async function demarrer() { if (await etatMinuterie() === 'arretee') await systemctl('enable', '--now', UNITE).catch(() => {}); return etatMinuterie() }
export async function arreter() { if (await etatMinuterie() === 'active') await systemctl('disable', '--now', UNITE).catch(() => {}); return etatMinuterie() }
