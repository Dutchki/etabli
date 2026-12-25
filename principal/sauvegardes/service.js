// Ce que lance la minuterie du système, une fois par heure : /usr/bin/etabli-sauvegarde.
// Dans un terminal, il dit ce qu'il fait ; aucun nom de fichier ne va dans le journal du système.
//
//   etabli-sauvegarde              sauvegarde partout où quelque chose a changé
//   etabli-sauvegarde --essayer    vérifie tout, et refait une vraie restauration de chaque endroit
//   etabli-sauvegarde --etat       où on en est

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Dossier, existe, lireJSON } from '../dossier.js'
import { Sauvegardes, resumer } from './passage.js'
import { Reglages } from './reglages.js'

const a = process.argv.slice(2)
if (a.includes('--version')) {
  console.log(`etabli-sauvegarde ${JSON.parse(readFileSync(resolve(import.meta.dirname, '..', '..', 'package.json'), 'utf8')).etabli?.version ?? 'dev'}`)
  process.exit(0)
}
const reglages = new Reglages(), r = await reglages.lire()
if (!r) { console.log('Les sauvegardes ne sont pas réglées : ouvrez Établi, Outils, Sauvegardes.'); process.exit(0) }
if (r.suspendues && !a.includes('--etat')) { console.log('Les sauvegardes sont suspendues.'); process.exit(0) }
if (a.includes('--etat')) {
  for (const e of resumer(r, await reglages.etat()).endroits) console.log(`${e.nom} : ${e.erreur ? e.erreur.dit : e.dernier ? `sauvegardé le ${new Date(e.dernier).toLocaleString('fr-FR')}` : 'pas encore'}`)
  process.exit(0)
}
const racine = process.env.ETABLI_DOSSIER || (await lireJSON(reglages.chemin('reglages.json')))?.dossier
if (!racine || !(await existe(racine))) { console.error('Le dossier d’Établi est introuvable : rien n’a été sauvegardé.'); process.exit(1) }

let bilan
try { bilan = await new Sauvegardes({ reglages, dossier: new Dossier(racine) }).passer({ essayer: a.includes('--essayer') }) } catch (e) { console.error(`Rien n’a été sauvegardé (${e.code ?? 'erreur'}). Établi en dit plus, dans Sauvegardes.`); process.exit(1) }
if (!bilan) { console.log('Une sauvegarde est déjà en cours.'); process.exit(0) }
let rate = false
for (const e of r.endroits) { const b = bilan[e.id]; if (!b) continue; console.log(`${e.nom} : ${b.erreur ?? b.fait}`); if (b.erreur && b.code !== 'absent') rate = true }
process.exit(rate ? 1 : 0)
