// Une image du dossier à un instant : des liens vers les fichiers, faits en quelques millisecondes, sans rien copier.
// On la sauvegarde pendant que le vrai dossier continue de vivre. Établi remplace ses fichiers au lieu de les réécrire :
// un lien garde donc l'ancien contenu.

import { createHash } from 'node:crypto'
import { constants, copyFile, link, lstat, mkdir, readdir, readlink, rm, stat, symlink, utimes } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { HISTORIQUE } from '../dossier.js'

const ICI = '.instantane'
// Ce qui ne se sauvegarde pas : l'instantané lui-même, le verrou, un fichier à moitié écrit, un coffre qui change de clé.
const PASSER = (rel) => rel === join(HISTORIQUE, ICI) || rel === join(HISTORIQUE, '.verrou') || /\.tmp$/.test(rel) || rel === 'Coffre.nouveau' || rel === 'Coffre.ancien'
const COFFRE = 'Coffre'

/**
 * @param {import('../dossier.js').Dossier} dossier
 * @returns {Promise<{ base: string, fichiers: Map<string, number>, octets: number, empreinte: string, retirer: () => Promise<void> }>}
 *   `base` : le dossier à sauvegarder, toujours au même endroit ; `fichiers` : chacun, avec sa taille ; `empreinte` : la même tant que rien n'a changé
 */
export async function instantane(dossier) {
  const ici = dossier.chemin(HISTORIQUE, ICI), base = join(ici, 'Etabli')
  await rm(ici, { recursive: true, force: true })
  await mkdir(base, { recursive: true, mode: 0o700 })
  const retirer = () => rm(ici, { recursive: true, force: true })
  try {
    // L'application et le connecteur attendent leur tour ; le coffre, lui, a le sien.
    await dossier.seul(async () => { await relier(dossier.racine, base, dossier.racine, (rel) => PASSER(rel) || rel === COFFRE); await relierCoffre(dossier.chemin(COFFRE), join(base, COFFRE)) })
    return { base, ...await compter(base), retirer }
  } catch (e) { await retirer(); throw e }
}

async function relier(de, vers, racine, passer) {
  for (const e of await readdir(de, { withFileTypes: true })) {
    const c = join(de, e.name), rel = relative(racine, c), v = join(vers, e.name)
    if (passer(rel)) continue
    if (e.isDirectory()) { await mkdir(v, { mode: 0o700 }); await relier(c, v, racine, passer) }
    else if (e.isSymbolicLink()) await symlink(await readlink(c), v)
    else if (e.isFile()) await lier(c, v)
  }
}

/** Un lien ; ou une copie, là où le disque n'en fait pas (clé USB, partage réseau, fichier d'un autre compte). */
async function lier(c, v) {
  try { await link(c, v) } catch (x) {
    if (x.code === 'ENOENT') return // parti entre-temps : il n'est plus à sauvegarder
    if (!['EPERM', 'EOPNOTSUPP', 'ENOTSUP', 'ENOSYS', 'EXDEV', 'EMLINK'].includes(x.code)) throw x
    const s = await stat(c)
    await copyFile(c, v, constants.COPYFILE_FICLONE)
    await utimes(v, s.atime, s.mtime)
  }
}

/** Le coffre écrit sa liste avant d'effacer un document : si la liste n'a pas bougé pendant les liens, tout ce qu'elle cite y est. */
async function relierCoffre(coffre, vers) {
  const marque = () => stat(join(coffre, 'index.age')).then((s) => `${s.ino} ${s.mtimeMs}`, () => null)
  for (let i = 0; ; i++) {
    const avant = await marque()
    // Le dossier manque un instant pendant un changement de clé : son remplaçant est juste à côté.
    if (avant === null && !(await stat(`${coffre}.ancien`).catch(() => null)) && !(await stat(coffre).catch(() => null))) return
    try {
      await mkdir(vers, { mode: 0o700 })
      await relier(coffre, vers, coffre, (rel) => /\.tmp$/.test(rel))
      if (await marque() === avant) return
    } catch (e) { if (e.code !== 'ENOENT') throw e }
    await rm(vers, { recursive: true, force: true })
    if (i === 20) throw new Error('Le coffre change sans arrêt : la sauvegarde se refera plus tard.')
    await new Promise((ok) => { setTimeout(ok, 50 + 50 * i) })
  }
}

async function compter(base) {
  const fichiers = new Map(), lignes = []
  let octets = 0
  const voir = async (d) => {
    for (const n of (await readdir(d)).sort()) {
      const c = join(d, n), s = await lstat(c), rel = relative(base, c)
      if (s.isDirectory()) await voir(c)
      else { lignes.push(`${rel}\0${s.size}\0${Math.round(s.mtimeMs)}\0${s.nlink > 1 ? s.ino : ''}`); if (s.isFile()) { fichiers.set(rel, s.size); octets += s.size } }
    }
  }
  await voir(base)
  return { fichiers, octets, empreinte: createHash('sha256').update(lignes.join('\n')).digest('hex') }
}
