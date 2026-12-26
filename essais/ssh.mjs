// Un vrai serveur SSH, le temps d'un essai, sur un port libre de cet ordinateur.

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { dossierJetable } from './exemples.mjs'

const portLibre = () => new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)) }) })
/** `cles` : les lignes de authorized_keys ; `plus` : d'autres réglages. Rend aussi la ligne qu'afficherait paquet/serveur. */
export async function serveurSsh(t, cles, plus = []) {
  const d = dossierJetable('serveur'), port = await portLibre()
  const faireIdentite = () => { for (const f of ['hote', 'hote.pub']) rmSync(join(d, f), { force: true }); execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', join(d, 'hote')]) }
  faireIdentite()
  writeFileSync(join(d, 'cles'), `${cles}\n`, { mode: 0o600 })
  writeFileSync(join(d, 'conf'), [`Port ${port}`, 'ListenAddress 127.0.0.1', `HostKey ${join(d, 'hote')}`, `AuthorizedKeysFile ${join(d, 'cles')}`, `PidFile ${join(d, 'pid')}`, 'StrictModes no', 'UsePAM no', 'PasswordAuthentication no', 'PermitRootLogin yes', 'LogLevel ERROR', ...plus, ''].join('\n'))
  const lancer = () => { if (process.getuid() === 0) mkdirSync('/run/sshd', { recursive: true }); execFileSync('/usr/sbin/sshd', ['-f', join(d, 'conf')]) }
  const arreter = () => { try { process.kill(+readFileSync(join(d, 'pid'), 'utf8')) } catch { /* déjà arrêté */ } }
  const attendre = () => execFileSync('sleep', ['0.3'])
  lancer()
  t.after(arreter)
  const [genre, blob] = readFileSync(join(d, 'hote.pub'), 'utf8').split(' ')
  return { d, port, lancer, arreter, changerIdentite: () => { arreter(); attendre(); faireIdentite(); lancer(); attendre() }, ligne: `etabli-serveur:${port}:${genre}:${blob}` }
}
