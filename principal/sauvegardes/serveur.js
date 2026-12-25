// Un serveur à la maison, par SSH. Établi a sa propre clé, qui ne peut là-bas qu'une chose : ajouter à la sauvegarde.
// Ni lire autre chose, ni ouvrir un terminal, ni supprimer : un ordinateur piraté n'effacerait pas les sauvegardes d'avant.
// La commande de liaison (paquet/serveur, publiée à l'adresse …/serveur) prépare ce côté-là.

import { execFile } from 'node:child_process'
import { chmod, mkdir, readFile, rm } from 'node:fs/promises'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { ecrireFichier, existe } from '../dossier.js'
import { SITE } from '../maj.js'

const lancer = promisify(execFile)
export const UTILISATEUR = 'etabli-sauvegardes'
const HOTE = 'etabli-serveur' // le nom sous lequel son identité est retenue, quelle que soit son adresse

const cle = (config) => join(config, 'sauvegardes', 'cle_ssh')
/** La clé d'Établi pour ce serveur, faite à la première demande. Rend sa partie publique, sur une ligne. */
export async function clePublique(config) {
  const c = cle(config)
  await mkdir(join(config, 'sauvegardes'), { recursive: true, mode: 0o700 })
  if (!(await existe(c))) {
    const machine = hostname().replace(/[^\w.-]/g, '').slice(0, 40) || 'ordinateur'
    await lancer('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', `etabli@${machine}`, '-f', c]).catch((e) => { throw new Error(e.code === 'ENOENT' ? 'ssh n’est pas installé : sudo apt install openssh-client' : 'La clé SSH d’Établi n’a pas pu être faite.') })
    await chmod(c, 0o600)
  }
  return (await readFile(`${c}.pub`, 'utf8')).trim()
}

/** Ce qu'on tape sur le serveur. Le nom du dépôt vient de la clé des sauvegardes ; il ne dit rien d'elle. */
export const commandeServeur = (depot, publique, site = SITE) => `wget -qO- ${site}/serveur | sudo bash -s -- ${depot} '${publique}'`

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

/** De quoi joindre le dépôt du serveur : une adresse et des options pour restic. */
export async function acces(config, { hote, port, identite, utilisateur = UTILISATEUR }) {
  const connus = join(config, 'sauvegardes', 'serveurs_connus')
  const voulu = `${HOTE} ${identite}\n`
  if (await readFile(connus, 'utf8').catch(() => '') !== voulu) await ecrireFichier(connus, voulu)
  // restic coupe cette ligne en mots, puis ssh lit chacun : un mot entre apostrophes pour l'un, un chemin entre guillemets pour l'autre.
  const o = (x) => `-o '${x}'`
  const ssh = ['ssh', `-p ${port}`, ...[
    `IdentityFile="${cle(config)}"`,
    'IdentitiesOnly=yes', 'IdentityAgent=none', 'BatchMode=yes', 'ForwardAgent=no', 'ClearAllForwardings=yes', `HostKeyAlias=${HOTE}`, `UserKnownHostsFile="${connus}"`,
    'GlobalKnownHostsFile=/dev/null', 'StrictHostKeyChecking=yes', 'ConnectTimeout=10', 'ServerAliveInterval=20', 'ServerAliveCountMax=3', 'ControlPath=none',
  ].map(o), `-l ${utilisateur}`, hote].join(' ')
  // Le serveur n'écoute pas ce qu'on lui demande : la clé y lance toujours la même commande, « ajouter seulement ».
  return { adresse: 'rclone:etabli', options: [`rclone.program=${ssh}`, 'rclone.args=serve'] }
}
export async function oublier(config) { for (const f of ['cle_ssh', 'cle_ssh.pub', 'serveurs_connus']) await rm(join(config, 'sauvegardes', f), { force: true }) }
