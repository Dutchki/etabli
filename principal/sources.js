// Les fichiers apportés dans un assemblage PDF : PDF/.sources/<empreinte>.pdf
// Établi en garde une copie : le fichier d'origine peut être renommé, déplacé ou supprimé sans rien casser.
// Deux assemblages qui emploient le même fichier partagent la même copie.

import { createHash } from 'node:crypto'
import { readFile, readdir, stat, utimes } from 'node:fs/promises'
import { ecrireFichier, existe, HISTORIQUE } from './dossier.js'

const CLE = /^[0-9a-f]{64}$/

export class Sources {
  constructor(dossier) { this.dossier = dossier }

  chemin(cle) {
    if (!CLE.test(cle)) throw new Error('Ce fichier n’est pas dans le dossier Établi.')
    return this.dossier.chemin('PDF', '.sources', `${cle}.pdf`)
  }

  async garder(octets) {
    const cle = createHash('sha256').update(octets).digest('hex')
    const chemin = this.chemin(cle), maintenant = new Date()
    if (await existe(chemin)) await utimes(chemin, maintenant, maintenant)
    else await ecrireFichier(chemin, octets)
    return { cle, taille: octets.length }
  }

  async lire(cle) {
    try { return await readFile(this.chemin(cle)) } catch (e) {
      if (e.code === 'ENOENT') throw new Error('Un fichier de ce PDF n’est plus dans le dossier Établi. S’il est à la corbeille, remettez-le dans PDF/.sources.')
      throw e
    }
  }

  /**
   * Les copies qu'aucun assemblage n'emploie plus, ni dans son contenu, ni dans une version gardée.
   * `age`, en millisecondes : une copie plus récente est peut-être celle d'un assemblage en train de s'enregistrer.
   */
  async inutiles(ids, { age = 0 } = {}) {
    const lus = await readdir(this.dossier.chemin('PDF')).catch(() => []), employees = new Set()
    const chemins = lus.filter((n) => n.endsWith('.json')).map((n) => this.dossier.chemin('PDF', n))
    for (const id of ids) for (const n of await readdir(this.dossier.chemin(HISTORIQUE, id)).catch(() => [])) if (n.endsWith('.json')) chemins.push(this.dossier.chemin(HISTORIQUE, id, n))
    for (const c of chemins) for (const [, cle] of (await readFile(c, 'utf8').catch(() => '')).matchAll(/"cle":\s*"([0-9a-f]{64})"/g)) employees.add(cle)
    const la = await readdir(this.dossier.chemin('PDF', '.sources')).catch(() => [])
    const seules = la.map((n) => n.replace(/\.pdf$/, '')).filter((cle) => CLE.test(cle) && !employees.has(cle))
    const ages = await Promise.all(seules.map((cle) => stat(this.chemin(cle)).then((s) => Date.now() - s.mtimeMs, () => -1)))
    return seules.filter((_, i) => ages[i] >= age)
  }
}
