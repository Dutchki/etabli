// Régénère dictionnaires/ : le correcteur orthographique, en français et en anglais.
//   npm run dictionnaires   (après un changement de version d'Electron)
// Electron les publie avec chaque version. Livrés avec Établi, ils marchent hors connexion,
// et l'application n'a rien à demander à un serveur.

import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const RACINE = resolve(import.meta.dirname, '..'), SORTIE = join(RACINE, 'dictionnaires')
const { version } = JSON.parse(readFileSync(join(RACINE, 'node_modules', 'electron', 'package.json'), 'utf8'))
const d = mkdtempSync(join(tmpdir(), 'dictionnaires-'))
execFileSync('curl', ['-fsSL', '-o', join(d, 'd.zip'), `https://github.com/electron/electron/releases/download/v${version}/hunspell_dictionaries.zip`])
execFileSync('unzip', ['-q', join(d, 'd.zip'), '-d', d])

rmSync(SORTIE, { recursive: true, force: true })
mkdirSync(SORTIE)
for (const f of readdirSync(d).filter((n) => /^(fr-FR|en-US)-[\d-]+\.bdic$/.test(n))) copyFileSync(join(d, f), join(SORTIE, f))
copyFileSync(join(d, 'LICENSE'), join(SORTIE, 'LICENCES.txt'))
writeFileSync(join(SORTIE, 'VERSION'), `${version}\n`)
console.log(readdirSync(SORTIE).join(', '))
