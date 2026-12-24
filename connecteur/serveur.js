// Le connecteur de Claude : l'application Claude de cet ordinateur lance ce programme, et lui parle.
//   /usr/bin/etabli-connecteur      dans le paquet
//   node connecteur/serveur.js      depuis le dépôt
// Il travaille sur les fichiers, sans ouvrir Établi ; si Établi est ouvert, ses écrans suivent (principal/veille.js).
// La sortie est réservée au protocole : un message pour nous va dans process.stderr.

import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { Candidatures } from '../principal/candidatures.js'
import { Bibliotheque } from '../principal/documents.js'
import { Dossier, ecrireJSON, existe, lireJSON } from '../principal/dossier.js'
import { Fiche } from '../principal/fiche.js'
import { CONSIGNES, outils } from './outils.js'
import { Serveur, ecouter } from './protocole.js'

const VERSION = JSON.parse(readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8')).etabli?.version ?? 'dev'
if (process.argv.includes('--version')) {
  console.log(`etabli-connecteur ${VERSION}`)
  process.exit(0)
}

/** Le dossier des réglages d'Établi, comme dans principal/index.js. */
const CONFIG = process.env.ETABLI_CONFIG ? resolve(process.env.ETABLI_CONFIG) : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'etabli')

let ouverts = null
const services = () => (ouverts ??= ouvrir().catch((e) => { ouverts = null; throw e }))
async function ouvrir() {
  // Établi note l'emplacement de ses documents à chaque lancement.
  const racine = process.env.ETABLI_DOSSIER || (await lireJSON(join(CONFIG, 'reglages.json')))?.dossier
  if (!racine || !(await existe(racine))) throw new Error('Établi n’a pas encore de dossier de documents : il faut ouvrir l’application Établi une première fois.')
  const dossier = new Dossier(racine)
  const bibliotheque = new Bibliotheque(dossier, () => { throw new Error('Le connecteur ne supprime rien.') })
  return { bibliotheque, candidatures: new Candidatures(dossier), fiche: new Fiche(dossier) }
}

await ecouter(new Serveur({
  nom: 'etabli', titre: 'Établi', version: VERSION, consignes: CONSIGNES, outils: outils(services),
  // Les réglages d'Établi montrent quand Claude s'en est servi pour la dernière fois.
  surAppel: (client) => ecrireJSON(join(CONFIG, 'claude.json'), { vu: new Date().toISOString(), client: String(client.name ?? '').slice(0, 80) }).catch(() => {}),
}))
