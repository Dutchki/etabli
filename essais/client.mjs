// Parle au connecteur comme l'application Claude : un programme lancé avec presque rien dans son environnement.

import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { dossierJetable } from './exemples.mjs'

const RACINE = resolve(import.meta.dirname, '..')

/** `dossier` : celui qu'Établi a noté dans ses réglages ; null s'il n'a jamais été ouvert. */
export function connecter({ dossier, config = dossierJetable('config') }) {
  mkdirSync(config, { recursive: true })
  if (dossier) writeFileSync(join(config, 'reglages.json'), JSON.stringify({ dossier }))
  const [commande, ...suite] = process.env.ETABLI_BINAIRE ? [`${process.env.ETABLI_BINAIRE}-connecteur`] : [process.execPath, join(RACINE, 'connecteur', 'serveur.js')]
  const p = spawn(commande, suite, { env: { PATH: process.env.PATH, HOME: config, ETABLI_CONFIG: config }, stdio: ['pipe', 'pipe', 'inherit'] })
  const attente = new Map(), recus = []
  let n = 0
  createInterface({ input: p.stdout }).on('line', (l) => { const m = JSON.parse(l); recus.push(m); attente.get(m.id)?.(m); attente.delete(m.id) })
  const envoyer = (texte) => { p.stdin.write(`${texte}\n`) }
  const demander = (method, params) => new Promise((ok) => { const id = ++n; attente.set(id, ok); envoyer(JSON.stringify({ jsonrpc: '2.0', id, method, params })) })
  return {
    config, recus, envoyer, demander,
    bonjour: (version = '2025-11-25') => demander('initialize', { protocolVersion: version, capabilities: {}, clientInfo: { name: 'essai', version: '1' } }),
    /** Appelle un outil : ce qu'il rend, ou son erreur. */
    outil: async (name, arguments_ = {}) => {
      const { result, error } = await demander('tools/call', { name, arguments: arguments_ })
      if (error) throw new Error(error.message)
      const texte = result.content[0].text
      if (result.isError) throw new Error(texte)
      try { return JSON.parse(texte) } catch { return texte }
    },
    fermer: () => new Promise((ok) => { p.on('exit', ok); p.stdin.end() }),
  }
}
