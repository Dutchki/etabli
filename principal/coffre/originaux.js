// Les originaux d'où viennent les documents du coffre : les trouver, et ne pas en laisser d'image derrière.

import { createHash } from 'node:crypto'
import { readdir, rm, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Un fichier, ou ceux d'un dossier et de ses sous-dossiers, rangés sous les mêmes noms : « Maison/Factures ». Les fichiers cachés sont passés. S'arrête après `max`. */
export async function fichiersDe(chemin, max = 500) {
  const s = await stat(chemin).catch(() => null), l = []
  if (s?.isFile()) return [{ chemin, dossier: '' }]
  if (!s?.isDirectory()) return []
  const voir = async (d, dossier) => {
    for (const e of (await readdir(d, { withFileTypes: true }).catch(() => [])).filter((x) => !x.name.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name, 'fr'))) {
      const c = join(d, e.name)
      if (l.length > max) return
      // Un lien vers un dossier n'est pas suivi : il peut mener à lui-même.
      if (e.isDirectory()) await voir(c, `${dossier}/${e.name}`)
      else if (e.isFile() || (e.isSymbolicLink() && (await stat(c).catch(() => null))?.isFile())) l.push({ chemin: c, dossier })
    }
  }
  await voir(chemin, basename(chemin))
  return l
}

/**
 * Le gestionnaire de fichiers garde une vignette de chaque photo et de chaque PDF qu'il a montré : elle part avec l'original.
 * Son nom vient de l'adresse du fichier : https://specifications.freedesktop.org/thumbnail-spec/latest/
 */
export async function oublierVignettes(chemin, cache = join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'thumbnails')) {
  const u = pathToFileURL(chemin).href, adresses = new Set([u, u.replace(/[[\]|^]/g, (x) => `%${x.charCodeAt(0).toString(16).toUpperCase()}`)])
  for (const a of adresses) {
    const nom = `${createHash('md5').update(a).digest('hex')}.png`
    for (const taille of ['normal', 'large', 'x-large', 'xx-large']) await rm(join(cache, taille, nom), { force: true }).catch(() => {})
  }
}
