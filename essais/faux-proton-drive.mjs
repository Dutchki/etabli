#!/usr/bin/env node
// Un faux « proton-drive » pour les essais : les mêmes commandes, les mêmes réponses et les mêmes codes que l'outil
// officiel 0.9.0 (d'après sa source, https://github.com/ProtonDriveApps/sdk, dossier cli/), sur un dossier au lieu d'un compte.
//   FAUX_PROTON : le dossier qui tient lieu de compte ; « .connecte » y dit si l'on est connecté

import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const COMPTE = process.env.FAUX_PROTON, sortir = (t) => { console.error(t); process.exit(1) }
const [groupe, commande, ...reste] = process.argv.slice(2), args = [], o = {}
for (let i = 0; i < reste.length; i++) { const a = reste[i]; if (/^--(json|skip-thumbnails)$/.test(a)) o[a.slice(2)] = true; else if (a.startsWith('--')) o[a.slice(2)] = reste[++i]; else args.push(a) }
if (groupe === 'auth' && commande === 'login') {
  console.log(JSON.stringify({ signInUrl: 'https://account.proton.me/desktop/login?app=drive#payload=essai' }))
  await new Promise((ok) => { setTimeout(ok, 300) })
  writeFileSync(join(COMPTE, '.connecte'), '')
  process.exit(0)
}
if (!existsSync(join(COMPTE, '.connecte'))) sortir('You need to login first')
if (process.env.FAUX_PROTON_PANNE) sortir('fetch failed')
const local = (p) => { if (!/^\/my-files(\/|$)/.test(p)) sortir(`Path "${p}" is not supported`); const c = join(COMPTE, 'my-files', p.slice(9)); if (!existsSync(c)) sortir('Node not found'); return c }
const noeud = (c) => ({ uid: createHash('md5').update(c).digest('hex'), name: { ok: true, value: basename(c) }, type: statSync(c).isDirectory() ? 'folder' : 'file', creationTime: statSync(c).birthtime, modificationTime: statSync(c).mtime })
const sha1 = (c) => createHash('sha1').update(readFileSync(c)).digest('hex'), r = { transferredItems: 0, transferredBytes: 0, skippedItems: 0, failedItems: 0, failures: [] }
/** Recopie comme l'outil : « merge » réunit les dossiers, « skip » laisse un fichier du même nom. */
function copier(de, vers, limite = Infinity) {
  if (statSync(de).isDirectory()) { mkdirSync(vers, { recursive: true }); for (const n of readdirSync(de)) copier(join(de, n), join(vers, n), limite); return }
  if (existsSync(vers)) { r.skippedItems++; return void sha1(vers) }
  if (r.transferredItems >= limite) { r.failedItems++; r.failures.push({ name: basename(de), error: 'APIHTTPError: Storage quota exceeded' }); return }
  cpSync(de, vers)
  r.transferredItems++
  r.transferredBytes += statSync(de).size
}
if (groupe === 'filesystem' && commande === 'info') console.log(JSON.stringify(noeud(local(args[0]))))
else if (groupe === 'filesystem' && commande === 'list') { const c = local(args[0]); process.stdout.write('[\n'); process.stdout.write(readdirSync(c).map((n) => JSON.stringify(noeud(join(c, n)))).join(',\n')); process.stdout.write('\n]\n') }
else if (groupe === 'filesystem' && commande === 'create-folder') { const c = join(local(args[0]), args[1]); if (existsSync(c)) sortir('A file or folder with that name already exists'); mkdirSync(c); console.log(JSON.stringify(noeud(c))) }
else if (groupe === 'filesystem' && (commande === 'upload' || commande === 'download')) {
  if (o['folder-conflict-strategy'] !== 'merge' || o['file-conflict-strategy'] !== 'skip' || !o.json) sortir('Name conflict already exists')
  const vers = args.pop(), envoi = commande === 'upload'
  for (const de of args) copier(envoi ? de : local(de), join(envoi ? local(vers) : vers, basename(de)), envoi ? +(process.env.FAUX_PROTON_PLACE ?? Infinity) : Infinity)
  console.log(JSON.stringify(r))
  if (r.failedItems) sortir(`${r.failedItems} item(s) failed to ${commande}`)
} else sortir(`Command not found: ${groupe} ${commande}`)
