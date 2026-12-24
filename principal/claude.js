// Relier Établi à l'application Claude de cet ordinateur : lui donner l'extension livrée avec le paquet,
// et savoir si elle sert. L'extension lance /usr/bin/etabli-connecteur, dans connecteur/.

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { lireJSON } from './dossier.js'

export const EXTENSION = join(process.resourcesPath ?? '', 'etabli.mcpb')
/** L'application officielle pour Linux : https://code.claude.com/docs/en/desktop-linux */
const APPLICATION = '/usr/bin/claude-desktop'

/** `vu` : la dernière fois que Claude a lancé le connecteur, qui le note à côté des réglages. */
export async function etatClaude(config) {
  const passage = await lireJSON(join(config, 'claude.json')).catch(() => null)
  return { vu: passage?.vu ?? null, extension: existsSync(EXTENSION), application: existsSync(APPLICATION) }
}

/** Donne l'extension à l'application Claude, qui propose de l'installer. Directement : xdg-open y voit parfois une archive. */
export function ajouterAClaude() {
  if (!existsSync(EXTENSION)) throw new Error('Le connecteur est livré avec le paquet : installez Établi avec apt.')
  if (!existsSync(APPLICATION)) throw new Error('L’application Claude n’est pas installée sur cet ordinateur.')
  const { CHROME_DESKTOP: _, ...env } = process.env // sinon Claude se prendrait pour Établi
  return new Promise((ok, non) => {
    const p = spawn(APPLICATION, [EXTENSION], { detached: true, stdio: 'ignore', env })
    p.on('error', () => non(new Error('L’application Claude ne s’est pas ouverte.')))
    p.on('spawn', () => { p.unref(); ok() })
  })
}
