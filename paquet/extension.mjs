// L'extension que l'application Claude installe : elle dit seulement quel programme lancer, et ce qu'il sait faire.
//   node paquet/extension.mjs <dossier>     (paquet/deb.sh en fait etabli.mcpb)
// Le programme, lui, est dans le paquet Debian : il se met à jour avec Établi, sans réinstaller l'extension.
// Le format : https://github.com/modelcontextprotocol/mcpb/blob/main/MANIFEST.md

import { chmodSync, copyFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { outils } from '../connecteur/outils.js'

export const manifeste = (version) => ({
  manifest_version: '0.3',
  name: 'etabli',
  display_name: 'Établi',
  version: version.split('.').slice(0, 3).map(Number).join('.'),
  description: 'Vos courriers, vos CV et vos candidatures, sur cet ordinateur.',
  long_description: 'Claude cherche dans vos documents, écrit un courrier ou un CV, et tient le suivi des candidatures. Il ne peut rien supprimer ni envoyer, et Établi garde une copie avant chaque modification.\n\nCe que Claude lit entre dans la conversation. Il faut l’application Établi (https://etabli.aslak.fr), ouverte au moins une fois.',
  author: { name: 'Dutchki', url: 'https://github.com/Dutchki' },
  repository: { type: 'git', url: 'https://github.com/Dutchki/etabli' },
  homepage: 'https://etabli.aslak.fr',
  icon: 'icon.png',
  server: { type: 'binary', entry_point: 'etabli-connecteur', mcp_config: { command: '/usr/bin/etabli-connecteur', args: [], env: {} } },
  tools: Object.entries(outils()).map(([name, o]) => ({ name, description: o.description })),
  tools_generated: true, // une version plus récente d'Établi peut en offrir d'autres
  compatibility: { platforms: ['linux'] },
})

if (process.argv[1] === import.meta.filename) {
  const sortie = resolve(process.argv[2]), ici = import.meta.dirname
  writeFileSync(join(sortie, 'manifest.json'), `${JSON.stringify(manifeste(process.env.ETABLI_VERSION ?? '0.0.0'), null, 2)}\n`)
  copyFileSync(join(ici, '..', 'interface', 'icone', '512.png'), join(sortie, 'icon.png'))
  copyFileSync(join(ici, 'etabli-connecteur'), join(sortie, 'etabli-connecteur'))
  chmodSync(join(sortie, 'etabli-connecteur'), 0o755)
}
