// Recopie le système de design ASALAS dans interface/asalas/, depuis un clone de son dépôt (privé).
//   npm run asalas -- ../asalas-desgin-system
// Les commentaires restent là-bas : ici, seulement ce qui s'affiche.

import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const source = process.argv[2]
if (!source) { console.error('Usage : npm run asalas -- <dossier du système ASALAS>'); process.exit(1) }
const SORTIE = resolve(import.meta.dirname, '..', 'interface', 'asalas')
const { version } = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'))
const css = readFileSync(join(source, 'dist', 'asalas.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n').trim()

rmSync(SORTIE, { recursive: true, force: true })
mkdirSync(join(SORTIE, 'css'), { recursive: true })
mkdirSync(join(SORTIE, 'polices'))
writeFileSync(join(SORTIE, 'css', 'asalas.css'), `/* ASALAS ${version} : copie faite par outils/asalas.mjs. Ne pas modifier ici. Nom et logotype réservés. */\n${css}\n`)
for (const f of readdirSync(join(source, 'polices'))) copyFileSync(join(source, 'polices', f), join(SORTIE, 'polices', f))
console.log(`ASALAS ${version}`)
