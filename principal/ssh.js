// Joindre un serveur à la maison, par SSH : pour les sauvegardes, pour un scanner. Établi a une clé pour chaque usage, qui ne peut
// là-bas qu'une chose (paquet/serveur). L'identité du serveur est retenue la première fois : un autre à sa place est refusé.

import { execFile } from 'node:child_process'
import { chmod, mkdir, readFile } from 'node:fs/promises'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { ecrireFichier, existe } from './dossier.js'

const lancer = promisify(execFile)
const HOTE = 'etabli-serveur' // le nom sous lequel son identité est retenue, quelle que soit son adresse

/** La clé d'Établi, dans `dossier`, faite à la première demande. Rend sa partie publique, sur une ligne. */
export async function clePublique(dossier) {
  const c = join(dossier, 'cle_ssh')
  await mkdir(dossier, { recursive: true, mode: 0o700 })
  if (!(await existe(c))) {
    const machine = hostname().replace(/[^\w.-]/g, '').slice(0, 40) || 'ordinateur'
    await lancer('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', `etabli@${machine}`, '-f', c]).catch((e) => { throw new Error(e.code === 'ENOENT' ? 'ssh n’est pas installé : sudo apt install openssh-client' : 'La clé SSH d’Établi n’a pas pu être faite.') })
    await chmod(c, 0o600)
  }
  return (await readFile(`${c}.pub`, 'utf8')).trim()
}

/** La ligne que la commande affiche à la fin : le port, l'identité du serveur, et son adresse la plus probable. */
export function lireLigne(texte) {
  const m = /etabli-serveur:(\d{1,5}):(ssh-ed25519|ecdsa-sha2-nistp256|ssh-rsa):([A-Za-z0-9+/=]{40,800})(?:@([\d.]{7,15}))?/.exec(String(texte ?? '').replace(/\s+/g, ''))
  if (!m || +m[1] < 1 || +m[1] > 65535) throw new Error('Ce n’est pas la ligne affichée par le serveur : elle commence par « etabli-serveur: ».')
  return { port: +m[1], identite: `${m[2]} ${m[3]}`, ...(m[4] ? { proposee: m[4] } : {}) }
}
export function lireAdresse(texte) {
  const t = String(texte ?? '').trim().replace(/^ssh:\/\//, '').replace(/^[^@\s]+@/, '').replace(/\/+$/, '')
  if (!/^(\[?[0-9a-f:]+\]?|[a-z0-9]([a-z0-9._-]*[a-z0-9])?)$/i.test(t) || t.length > 253) throw new Error('Cette adresse ne ressemble pas à celle d’un serveur : un nom, ou une adresse comme 192.168.1.20.')
  return t.replace(/^\[|\]$/g, '')
}

/** Les options de ssh, « cle=valeur », pour cette clé et ce serveur, et aucun autre. Un chemin est entre guillemets : ssh les lit. */
export async function optionsSsh(dossier, identite) {
  const connus = join(dossier, 'serveurs_connus'), voulu = `${HOTE} ${identite}\n`
  if (await readFile(connus, 'utf8').catch(() => '') !== voulu) await ecrireFichier(connus, voulu)
  return [
    `IdentityFile="${join(dossier, 'cle_ssh')}"`,
    'IdentitiesOnly=yes', 'IdentityAgent=none', 'BatchMode=yes', 'ForwardAgent=no', 'ClearAllForwardings=yes', `HostKeyAlias=${HOTE}`, `UserKnownHostsFile="${connus}"`,
    'GlobalKnownHostsFile=/dev/null', 'StrictHostKeyChecking=yes', 'ConnectTimeout=10', 'ServerAliveInterval=20', 'ServerAliveCountMax=3', 'ControlPath=none',
  ]
}
