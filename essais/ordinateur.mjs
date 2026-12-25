// Pour essayer les sauvegardes : un ordinateur avec un peu de tout dans Établi, et ce qu'il faut pour savoir si l'on peut.

import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Dossier } from '../principal/dossier.js'
import { Sauvegardes } from '../principal/sauvegardes/passage.js'
import { Reglages } from '../principal/sauvegardes/reglages.js'
import { dossierJetable } from './exemples.mjs'

export const la = (...c) => c.every((x) => spawnSync('which', [x]).status === 0)
/** À donner à `skip` : pourquoi l'essai ne peut pas tourner ici, ou faux. */
export const SANS_RESTIC = !la('restic') && 'restic n’est pas installé'

/** Un ordinateur : un dossier Établi avec un peu de tout, un coffre, et ses réglages. */
export async function ordinateur({ vide = false, mots = null } = {}) {
  const d = dossierJetable('machine à moi'), racine = join(d, 'Documents', 'Etabli'), dossier = new Dossier(racine)
  await dossier.preparer({ 'Lisez-moi.txt': 'Bonjour' })
  const lieux = { config: join(d, 'config'), depot: join(d, 'depots'), cache: join(d, 'cache') }
  mkdirSync(lieux.config, { recursive: true })
  const reglages = new Reglages(lieux), s = new Sauvegardes({ reglages, dossier })
  if (!vide) {
    for (const [c, t] of [['Courriers/Fabrique [stage] *1.json', '{"a":1}'], ['Courriers/Été à Lyon ?.pdf', 'pdf'], ['CV/Stage.json', '{}'], ['.historique/abc/auto-1.json', 'avant'], ['fiche.json', '{"nom":"Exemple"}']]) { mkdirSync(join(racine, c, '..'), { recursive: true }); writeFileSync(join(racine, c), t) }
    writeFileSync(join(racine, 'CV', '.Stage.json.0123abcd.tmp'), 'à moitié écrit par Établi')
    writeFileSync(join(racine, 'CV', 'à moi.tmp'), 'à garder')
  }
  await reglages.creer(mots)
  return { d, racine, dossier, reglages, s, lieux, ecrire: (n, t) => writeFileSync(join(racine, n), t), endroit: async (e) => { const r = await reglages.lire(); r.endroits.push(e); await reglages.ecrire(r) } }
}
/** Tous les fichiers d'un dossier, avec leur contenu. */
export const arbre = (d, r = '') => readdirSync(join(d, r)).sort().flatMap((n) => { const c = join(r, n); return statSync(join(d, c)).isDirectory() ? arbre(d, c) : [[c, readFileSync(join(d, c), 'latin1')]] })
