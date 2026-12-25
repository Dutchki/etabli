// Une image du dossier à un instant : des liens vers les fichiers, faits en quelques millisecondes, sans rien copier.
// On la sauvegarde pendant que le vrai dossier continue de vivre. Établi remplace ses fichiers au lieu de les réécrire :
// un lien garde donc l'ancien contenu.
//
// Un lien ne va pas d'un disque à l'autre. Un dossier d'Établi posé sur un autre disque se recopie donc, mais seulement
// quand une sauvegarde en a besoin (« completer »), et une fois le vrai dossier rendu à l'application.
//
// Un nom de fichier est une suite d'octets, pas toujours de l'UTF-8 (une vieille archive ZIP en laisse d'autres). Tout se
// fait donc en octets ; comme clé, un nom est écrit octet par octet (« latin1 »), et enOctets le rend.

import { createHash } from 'node:crypto'
import { access, constants, copyFile, link, lstat, mkdir, readdir, readlink, rm, stat, statfs, symlink, utimes } from 'node:fs/promises'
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
/** Ce qu'on laisse libre sur le disque en y recopiant des fichiers. */
const MARGE = 200 * 1024 ** 2

/**
 * @param {import('../dossier.js').Dossier} dossier
 * @returns {Promise<{ base: string, fichiers: Map<string, number>, octets: number, empreinte: string, vide: boolean, illisibles: string[], liens: string[], absents: { nom: string, pourquoi: 'disque' | 'place' }[], completer: () => Promise<void>, retirer: () => Promise<void> }>}
 *   `base` : le dossier à sauvegarder, toujours au même endroit ; `fichiers` : chacun, par ses octets, avec sa taille ;
 *   `empreinte` : la même tant que rien n'a changé ; `illisibles` : ce qui n'a pas pu être lu ; `liens` : ceux qui mènent
 *   à un autre dossier, dont le contenu n'est pas sauvegardé ; `absents` : les dossiers d'Établi posés sur un disque qui
 *   n'est pas là, ou trop gros pour être recopiés ; `completer` : à attendre avant de lire `base`
 */
export async function instantane(dossier) {
  const ici = dossier.chemin(HISTORIQUE, ICI), base = join(ici, 'Etabli'), suivi = { illisibles: [], liens: [], absents: [], aCopier: [] }
  await rm(ici, { recursive: true, force: true })
  await mkdir(base, { recursive: true, mode: 0o700 })
  const retirer = () => rm(ici, { recursive: true, force: true })
  try {
    // L'application et le connecteur attendent leur tour ; le coffre, lui, a le sien.
    await dossier.seul(() => relier(dossier.racine, base, '', suivi, (rel) => rel === COFFRE))
    await relierCoffre(dossier.chemin(COFFRE), join(base, COFFRE), suivi)
    const image = { base, ...await compter(base, suivi.aCopier), illisibles: suivi.illisibles.map(lisible), liens: suivi.liens.map(lisible), absents: suivi.absents.map((r) => ({ nom: lisible(r), pourquoi: 'disque' })), retirer }
    image.vide = ![...image.fichiers.keys()].some((k) => REMPLIS.includes(k.split('/')[0]))
    let fait = null
    image.completer = () => (fait ??= recopier(image, suivi.aCopier, dossier.chemin(COFFRE)))
    return image
  } catch (e) { await retirer(); throw e }
}

/** Un dossier après l'autre, tant qu'il y a la place. Celui qui n'y tient pas manque dans la sauvegarde, et c'est dit. */
async function recopier(image, aCopier, coffre) {
  const copier = async (x) => {
    try { await copyFile(x.c, x.v, constants.COPYFILE_FICLONE) } catch (e) { if (e.code !== 'ENOENT') throw e; image.fichiers.delete(x.rel); return } // parti entre-temps
    image.fichiers.set(x.rel, (await lstat(x.v)).size)
    if (x.date) await utimes(x.v, x.date, x.date)
  }
  for (const [tete, l] of Map.groupBy(aCopier, (x) => x.rel.split('/')[0])) {
    const { bavail, bsize } = await statfs(image.base)
    try {
      if (l.reduce((t, x) => t + x.taille, 0) + MARGE > bavail * bsize) throw Object.assign(new Error('place'), { code: 'ENOSPC' })
      for (const x of l) await copier(x)
      // Le coffre a pu recevoir un document depuis : sa liste, recopiée la première, le cite peut-être déjà.
      if (tete === COFFRE) for (const n of await documentsDe(coffre)) { const rel = `${COFFRE}/documents/${n}`; if (!image.fichiers.has(rel)) { const x = { c: join(coffre, 'documents', n), v: join(image.base, rel), rel }; l.push(x); await copier(x) } }
    } catch (e) {
      if (e.code !== 'ENOSPC' && e.code !== 'EDQUOT') throw e
      for (const x of l) { image.fichiers.delete(x.rel); await rm(x.v, { force: true }) }
      image.absents.push({ nom: lisible(tete), pourquoi: 'place' })
    }
  }
  image.octets = [...image.fichiers.values()].reduce((t, n) => t + n, 0)
}

async function relier(de, vers, rel, suivi, passer = () => false) {
  let noms
  try { noms = await readdir(de, { withFileTypes: true, encoding: 'buffer' }) } catch (e) { if (e.code !== 'EACCES' || !rel) throw e; suivi.illisibles.push(rel); return }
  for (const e of noms) {
    const c = dans(de, e.name), v = dans(vers, e.name), r = rel ? `${rel}/${cleDe(e.name)}` : cleDe(e.name)
    if (PASSER.has(r) || AMOITIE.test(r) || passer(r)) continue
    // Un dossier d'Établi posé sur un autre disque, et relié d'ici, est suivi. Un autre lien est gardé tel quel, et dit.
    const lien = e.isSymbolicLink(), ailleurs = lien && (await stat(c).catch(() => null))?.isDirectory()
    if (lien && !ailleurs && REMPLIS.includes(r)) suivi.absents.push(r)
    else if (e.isDirectory() || (ailleurs && REMPLIS.includes(r))) { await mkdir(v, { mode: 0o700 }); await relier(c, v, r, suivi) }
    else if (lien) { if (ailleurs) suivi.liens.push(r); await symlink(await readlink(c, { encoding: 'buffer' }), v) }
    else if (e.isFile()) await lier(c, v, r, suivi)
  }
}

/** Un lien ; ou une copie, plus tard, là où le disque n'en fait pas (autre disque, clé USB, partage réseau, fichier d'un autre compte). */
async function lier(c, v, rel, suivi) {
  try { await access(c, constants.R_OK) } catch (e) { if (e.code !== 'ENOENT') suivi.illisibles.push(rel); return } // illisible ; ou parti entre-temps
  try { await link(c, v) } catch (x) {
    if (x.code === 'ENOENT') return
    if (!['EPERM', 'EOPNOTSUPP', 'ENOTSUP', 'ENOSYS', 'EXDEV', 'EMLINK'].includes(x.code)) throw x
    const s = await stat(c).catch(() => null)
    if (s) suivi.aCopier.push({ c, v, rel, taille: s.size, date: s.mtime })
  }
}

const documentsDe = async (coffre) => (await readdir(join(coffre, 'documents')).catch(() => [])).filter((n) => /^[0-9a-f]{32}\.age$/.test(n))
/**
 * Le coffre n'attend personne : il peut changer pendant ce temps. Il écrit un document avant la liste qui le cite, et ne
 * l'efface qu'après une liste qui ne le cite plus. La liste d'abord, les documents ensuite : tout ce qu'elle cite y est,
 * sauf si l'un d'eux a été effacé entre-temps. Cela se voit, et l'image du coffre se refait.
 */
async function relierCoffre(coffre, vers, suivi) {
  const la = (c) => stat(c).then((s) => s.ino, () => null), documents = join(coffre, 'documents')
  for (let i = 0; ; i++) {
    const place = await la(coffre), avant = await documentsDe(coffre), notes = { illisibles: [], liens: [], absents: [], aCopier: [] }
    if (!place && (await lstat(coffre).catch(() => null))?.isSymbolicLink()) return suivi.absents.push(COFFRE) // posé sur un disque qui n'est pas là
    // Le dossier manque un instant pendant un changement de clé : son remplaçant est juste à côté.
    if (!place && !(await la(join(coffre, '..', REMPLACE)))) return
    if (place) {
      try {
        await mkdir(vers, { mode: 0o700 })
        await relier(coffre, vers, COFFRE, notes, (rel) => rel === `${COFFRE}/documents`)
        await mkdir(join(vers, 'documents'), { mode: 0o700 })
        if (await la(documents)) await relier(documents, join(vers, 'documents'), `${COFFRE}/documents`, notes)
        const pris = new Set([...await readdir(join(vers, 'documents')), ...notes.aCopier.map((x) => x.rel.split('/').at(-1))])
        // Vingt fois de suite, c'est quelqu'un qui vide sa corbeille : ce qui manque est ce qu'il efface.
        if (await la(coffre) === place && (i === 20 || avant.every((n) => pris.has(n)))) { for (const quoi of ['illisibles', 'liens', 'aCopier']) suivi[quoi].push(...notes[quoi]); return }
      } catch (e) { if (e.code !== 'ENOENT') throw e }
    }
    await rm(vers, { recursive: true, force: true })
    if (i > 40) throw new Error('le coffre change de place sans arrêt.')
    await new Promise((ok) => { setTimeout(ok, 20 + 20 * i) })
  }
}

async function compter(base, aCopier) {
  const fichiers = new Map(aCopier.map((x) => [x.rel, x.taille])), lignes = aCopier.map((x) => `${x.rel}\0${x.taille}\0${Math.round(x.date.getTime())}\0`)
  let octets = aCopier.reduce((t, x) => t + x.taille, 0)
  const voir = async (d, rel) => {
    for (const n of (await readdir(d, { encoding: 'buffer' })).sort(Buffer.compare)) {
      const c = dans(d, n), s = await lstat(c), r = rel ? `${rel}/${cleDe(n)}` : cleDe(n)
      if (s.isDirectory()) await voir(c, r)
      else { lignes.push(`${r}\0${s.size}\0${Math.round(s.mtimeMs)}\0${s.nlink > 1 ? s.ino : ''}`); if (s.isFile()) { fichiers.set(r, s.size); octets += s.size } }
    }
  }
  await voir(base, '')
  return { fichiers, octets, empreinte: createHash('sha256').update(lignes.sort().join('\n')).digest('hex') }
}
