// Un serveur à la maison, par SSH. Établi a sa propre clé, qui ne peut là-bas qu'une chose : ajouter à la sauvegarde.
// Ni lire autre chose, ni ouvrir un terminal, ni supprimer : un ordinateur piraté n'effacerait pas les sauvegardes d'avant.
// La commande de liaison (paquet/serveur, publiée à l'adresse …/serveur) prépare ce côté-là.

import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { SITE } from '../maj.js'
import { clePublique as cleDe, optionsSsh } from '../ssh.js'

export { lireAdresse, lireLigne } from '../ssh.js'
export const UTILISATEUR = 'etabli-sauvegardes'
const lieu = (config) => join(config, 'sauvegardes')
/** La clé d'Établi pour ce serveur, faite à la première demande. Rend sa partie publique, sur une ligne. */
export const clePublique = (config) => cleDe(lieu(config))

/** Ce qu'on tape sur le serveur. Le nom du dépôt vient de la clé des sauvegardes ; il ne dit rien d'elle. */
export const commandeServeur = (depot, publique, site = SITE) => `wget -qO- ${site}/serveur | sudo bash -s -- ${depot} '${publique}'`

/** De quoi joindre le dépôt du serveur : une adresse et des options pour restic. */
export async function acces(config, { hote, port, identite, utilisateur = UTILISATEUR }) {
  // restic coupe cette ligne en mots, puis ssh lit chacun : un mot entre apostrophes pour l'un, un chemin entre guillemets pour l'autre.
  const ssh = ['ssh', `-p ${port}`, ...(await optionsSsh(lieu(config), identite)).map((x) => `-o '${x}'`), `-l ${utilisateur}`, hote].join(' ')
  // Le serveur n'écoute pas ce qu'on lui demande : la clé y lance toujours la même commande, « ajouter seulement ».
  return { adresse: 'rclone:etabli', options: [`rclone.program=${ssh}`, 'rclone.args=serve'] }
}
export async function oublier(config) { for (const f of ['cle_ssh', 'cle_ssh.pub', 'serveurs_connus']) await rm(join(lieu(config), f), { force: true }) }
