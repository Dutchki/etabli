// Le dossier de données : ~/Documents/Etabli.
// Tout ce qui est personnel vit ici, en fichiers ordinaires (JSON et PDF) : lisibles sans
// Établi, faciles à copier. Rien de personnel n'est dans le code ni dans le dépôt.

import { copyFile, mkdir, open, readFile, readdir, rename, rm, stat } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { basename, dirname, extname, join } from 'node:path'

export const HISTORIQUE = '.historique'
const JOUR = 24 * 3600 * 1000

/** Un nom de fichier sûr, sous Linux comme sous Windows (une clé USB, une pièce jointe). */
export function nomSur(texte, max = 110) {
  const propre = String(texte ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .replace(/^[. ]+/, '')
    .replace(/[. ]+$/, '')
  return propre || 'Sans titre'
}

/** 2026-12-24T18-05-09-123 : trie bien, et passe dans un nom de fichier. */
export function horodatage(d = new Date()) {
  const n = (x, l = 2) => String(x).padStart(l, '0')
  return `${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}T${n(d.getHours())}-${n(d.getMinutes())}-${n(d.getSeconds())}-${n(d.getMilliseconds(), 3)}`
}

export async function existe(chemin) {
  try { await stat(chemin); return true } catch { return false }
}

/** « Lettre.pdf » est pris ? « Lettre (2).pdf », et ainsi de suite. */
export async function cheminLibre(dossier, nom, ext, sauf = null) {
  for (let i = 1; ; i++) {
    const chemin = join(dossier, `${nom}${i > 1 ? ` (${i})` : ''}${ext}`)
    if (chemin === sauf || !(await existe(chemin))) return chemin
  }
}

// Deux écritures du même fichier ne se croisent jamais : elles se suivent.
const files = new Map()
function chacunSonTour(chemin, action) {
  const avant = files.get(chemin) ?? Promise.resolve()
  const apres = avant.catch(() => {}).then(action)
  files.set(chemin, apres)
  apres.catch(() => {}).finally(() => { if (files.get(chemin) === apres) files.delete(chemin) })
  return apres
}

/** Écrit à côté, puis remplace d'un coup : une coupure ne laisse jamais un fichier à moitié écrit. */
export function ecrireFichier(chemin, contenu) {
  return chacunSonTour(chemin, async () => {
    await mkdir(dirname(chemin), { recursive: true })
    const provisoire = join(dirname(chemin), `.${basename(chemin).slice(0, 60)}.${randomBytes(4).toString('hex')}.tmp`)
    const f = await open(provisoire, 'w', 0o600)
    try {
      await f.writeFile(contenu)
      await f.sync()
    } finally {
      await f.close()
    }
    try {
      await rename(provisoire, chemin)
    } catch (e) {
      await rm(provisoire, { force: true })
      throw e
    }
  })
}

export const ecrireJSON = (chemin, objet) => ecrireFichier(chemin, JSON.stringify(objet, null, 1) + '\n')

/** Le contenu d'un JSON, ou `defaut` s'il n'existe pas. Un fichier abîmé est une erreur, jamais un vide. */
export async function lireJSON(chemin, defaut = null) {
  let texte
  try {
    texte = await readFile(chemin, 'utf8')
  } catch (e) {
    if (e.code === 'ENOENT') return defaut
    throw e
  }
  try {
    return JSON.parse(texte.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error(`Le fichier « ${basename(chemin)} » est abîmé : ses versions d’avant sont dans ${HISTORIQUE}.`)
  }
}

export class Dossier {
  constructor(racine) { this.racine = racine }

  chemin(...morceaux) { return join(this.racine, ...morceaux) }

  async preparer(textes = {}) {
    await mkdir(this.racine, { recursive: true, mode: 0o700 })
    for (const [nom, texte] of Object.entries(textes)) {
      if (!(await existe(this.chemin(nom)))) await ecrireFichier(this.chemin(nom), texte)
    }
  }

  /**
   * Garde une copie d'un fichier avant de le changer : une par jour au plus (sauf `toujours`),
   * et les `garder` dernières. Renvoie le chemin de la copie, ou null s'il n'y avait rien à copier.
   */
  async garderCopie(chemin, id, { toujours = false, garder = 20, motif = 'auto' } = {}) {
    if (!(await existe(chemin))) return null
    const dossier = this.chemin(HISTORIQUE, nomSur(id))
    await mkdir(dossier, { recursive: true })
    const copies = (await readdir(dossier)).filter((n) => n.startsWith(`${motif}-`)).sort()
    if (!toujours && copies.length) {
      const derniere = await stat(join(dossier, copies.at(-1)))
      if (Date.now() - derniere.mtimeMs < JOUR) return null
    }
    const copie = await cheminLibre(dossier, `${motif}-${horodatage()}`, extname(chemin))
    await copyFile(chemin, copie)
    for (const n of copies.slice(0, Math.max(0, copies.length + 1 - garder))) await rm(join(dossier, n), { force: true })
    return copie
  }
}
