// Une image du dossier à un instant : des liens vers les fichiers, faits en quelques millisecondes, sans rien copier.
// On la sauvegarde pendant que le vrai dossier continue de vivre. Établi remplace ses fichiers au lieu de les réécrire :
// un lien garde donc l'ancien contenu.
//
// Un nom de fichier est une suite d'octets, pas toujours de l'UTF-8 (une vieille archive ZIP en laisse d'autres). Tout se
// fait donc en octets ; comme clé, un nom est écrit octet par octet (« latin1 »), et enOctets le rend.

import { createHash } from 'node:crypto'
import { access, constants, copyFile, link, lstat, mkdir, readdir, readlink, rm, stat, symlink, utimes } from 'node:fs/promises'
import { join } from 'node:path'
import { PREPARE, REMPLACE } from '../coffre/coffre.js'
import { HISTORIQUE } from '../dossier.js'

const ICI = '.instantane', COFFRE = 'Coffre'
/** Les dossiers où Établi range vos documents. Tous vides : il est neuf, ou il est arrivé quelque chose. */
export const REMPLIS = ['Courriers', 'CV', 'PDF', 'Candidatures', 'Pages', 'Fichiers', COFFRE]

export const enOctets = (cle) => Buffer.from(cle, 'latin1')
const cleDe = (octets) => octets.toString('latin1'), lisible = (cle) => enOctets(cle).toString('utf8')
/** Un chemin dans un dossier, en octets. */
export const dans = (dossier, octets) => Buffer.concat([Buffer.from(dossier), Buffer.from('/'), octets])

// Ce qui ne se sauvegarde pas : l'image elle-même, le verrou, un coffre qui change de clé, et ce qu'Établi écrit à moitié.
// Un fichier « .tmp » de la personne, lui, se sauvegarde.
const PASSER = new Set([join(HISTORIQUE, ICI), join(HISTORIQUE, '.verrou'), PREPARE, REMPLACE])
const AMOITIE = /(^|\/)\.[^/]*\.([0-9a-f]{8}\.tmp|etabli-coffre)$|^Coffre\/documents\/[0-9a-f]{32}\.age\.tmp$/

/**
 * @param {import('../dossier.js').Dossier} dossier
 * @returns {Promise<{ base: string, fichiers: Map<string, number>, octets: number, empreinte: string, vide: boolean, illisibles: string[], liens: string[], retirer: () => Promise<void> }>}
 *   `base` : le dossier à sauvegarder, toujours au même endroit ; `fichiers` : chacun, par ses octets, avec sa taille ;
 *   `empreinte` : la même tant que rien n'a changé ; `illisibles` : ce qui n'a pas pu être lu ; `liens` : ceux qui mènent
 *   à un autre dossier, dont le contenu n'est pas sauvegardé
 */
export async function instantane(dossier) {
  const ici = dossier.chemin(HISTORIQUE, ICI), base = join(ici, 'Etabli'), suivi = { illisibles: [], liens: [] }
  await rm(ici, { recursive: true, force: true })
  await mkdir(base, { recursive: true, mode: 0o700 })
  const retirer = () => rm(ici, { recursive: true, force: true })
  try {
    // L'application et le connecteur attendent leur tour ; le coffre, lui, a le sien.
    await dossier.seul(async () => { await relier(dossier.racine, base, '', suivi, (rel) => rel === COFFRE); await relierCoffre(dossier.chemin(COFFRE), join(base, COFFRE), suivi) })
    const compte = await compter(base)
    return { base, ...compte, vide: ![...compte.fichiers.keys()].some((k) => REMPLIS.includes(k.split('/')[0])), illisibles: suivi.illisibles.map(lisible), liens: suivi.liens.map(lisible), retirer }
  } catch (e) { await retirer(); throw e }
}

async function relier(de, vers, rel, suivi, passer = () => false) {
  let noms
  try { noms = await readdir(de, { withFileTypes: true, encoding: 'buffer' }) } catch (e) { if (e.code !== 'EACCES' || !rel) throw e; suivi.illisibles.push(rel); return }
  for (const e of noms) {
    const c = dans(de, e.name), v = dans(vers, e.name), r = rel ? `${rel}/${cleDe(e.name)}` : cleDe(e.name)
    if (PASSER.has(r) || AMOITIE.test(r) || passer(r)) continue
    // Un dossier d'Établi posé sur un autre disque, et relié d'ici, est suivi. Un autre lien est gardé tel quel, et dit.
    const lien = e.isSymbolicLink(), ailleurs = lien && (await stat(c).catch(() => null))?.isDirectory()
    if (e.isDirectory() || (ailleurs && REMPLIS.includes(r))) { await mkdir(v, { mode: 0o700 }); await relier(c, v, r, suivi) }
    else if (lien) { if (ailleurs) suivi.liens.push(r); await symlink(await readlink(c, { encoding: 'buffer' }), v) }
    else if (e.isFile()) await lier(c, v, r, suivi)
  }
}

/** Un lien ; ou une copie, là où le disque n'en fait pas (clé USB, partage réseau, fichier d'un autre compte). */
async function lier(c, v, rel, suivi) {
  try { await access(c, constants.R_OK) } catch (e) { if (e.code !== 'ENOENT') suivi.illisibles.push(rel); return } // illisible ; ou parti entre-temps
  try { await link(c, v) } catch (x) {
    if (x.code === 'ENOENT') return
    if (!['EPERM', 'EOPNOTSUPP', 'ENOTSUP', 'ENOSYS', 'EXDEV', 'EMLINK'].includes(x.code)) throw x
    const s = await stat(c)
    await copyFile(c, v, constants.COPYFILE_FICLONE)
    await utimes(v, s.atime, s.mtime)
  }
}

/**
 * Le coffre n'attend personne : il peut changer pendant ce temps. Il écrit un document avant la liste qui le cite, et ne
 * l'efface qu'après une liste qui ne le cite plus. La liste d'abord, les documents ensuite : tout ce qu'elle cite y est,
 * sauf si l'un d'eux a été effacé entre-temps. Cela se voit, et l'image du coffre se refait.
 */
async function relierCoffre(coffre, vers, suivi) {
  const la = (c) => stat(c).then((s) => s.ino, () => null), documents = join(coffre, 'documents')
  const presents = async () => (await readdir(documents).catch(() => [])).filter((n) => /^[0-9a-f]{32}\.age$/.test(n))
  for (let i = 0; ; i++) {
    const place = await la(coffre), avant = await presents(), notes = { illisibles: [], liens: [] }
    // Le dossier manque un instant pendant un changement de clé : son remplaçant est juste à côté.
    if (!place && !(await la(join(coffre, '..', REMPLACE)))) return
    if (place) {
      try {
        await mkdir(vers, { mode: 0o700 })
        await relier(coffre, vers, COFFRE, notes, (rel) => rel === `${COFFRE}/documents`)
        await mkdir(join(vers, 'documents'), { mode: 0o700 })
        if (await la(documents)) await relier(documents, join(vers, 'documents'), `${COFFRE}/documents`, notes)
        const pris = new Set(await readdir(join(vers, 'documents')))
        // Vingt fois de suite, c'est quelqu'un qui vide sa corbeille : ce qui manque est ce qu'il efface.
        if (await la(coffre) === place && (i === 20 || avant.every((n) => pris.has(n)))) { suivi.illisibles.push(...notes.illisibles); suivi.liens.push(...notes.liens); return }
      } catch (e) { if (e.code !== 'ENOENT') throw e }
    }
    await rm(vers, { recursive: true, force: true })
    if (i > 40) throw new Error('le coffre change de place sans arrêt.')
    await new Promise((ok) => { setTimeout(ok, 20 + 20 * i) })
  }
}

async function compter(base) {
  const fichiers = new Map(), lignes = []
  let octets = 0
  const voir = async (d, rel) => {
    for (const n of (await readdir(d, { encoding: 'buffer' })).sort(Buffer.compare)) {
      const c = dans(d, n), s = await lstat(c), r = rel ? `${rel}/${cleDe(n)}` : cleDe(n)
      if (s.isDirectory()) await voir(c, r)
      else { lignes.push(`${r}\0${s.size}\0${Math.round(s.mtimeMs)}\0${s.nlink > 1 ? s.ino : ''}`); if (s.isFile()) { fichiers.set(r, s.size); octets += s.size } }
    }
  }
  await voir(base, '')
  return { fichiers, octets, empreinte: createHash('sha256').update(lignes.join('\n')).digest('hex') }
}
