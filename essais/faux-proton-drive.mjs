#!/usr/bin/env node
// Un faux « proton-drive » pour les essais : les mêmes commandes, les mêmes réponses et les mêmes codes que l'outil
// officiel 0.9.0 (d'après sa source, https://github.com/ProtonDriveApps/sdk, dossier cli/), sur un dossier au lieu d'un compte.
//   FAUX_PROTON : le dossier qui tient lieu de compte ; « .connecte » y dit si l'on est connecté, « .sommes » ce que
//   l'envoi a déclaré de chaque fichier : comme l'outil, un téléchargement refuse un fichier qui ne correspond plus
//   Pour les pannes : FAUX_PROTON_PANNE (hors ligne), _PLACE (combien de fichiers entrent), _COUPE (ce qui ne descend pas :
//   un motif), _AVEUGLE (l'outil ne compare plus rien)

import { createHash } from 'node:crypto'
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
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
const local = (p) => { if (!/^\/my-files(\/|$)/.test(p)) sortir(`Path "${p}" is not supported`); const c = join(COMPTE, 'my-files', p.slice(9)); if (!existsSync(c)) sortir(`ValidationError: Node not found: ${basename(c)}`); return c }
const sha1 = (c) => createHash('sha1').update(readFileSync(c)).digest('hex'), fiche = (c) => join(COMPTE, '.sommes', createHash('md5').update(c).digest('hex')), declare = (c) => { try { return readFileSync(fiche(c), 'utf8') } catch { return undefined } }
const noeud = (c) => ({ uid: createHash('md5').update(c).digest('hex'), name: { ok: true, value: basename(c) }, type: statSync(c).isDirectory() ? 'folder' : 'file', creationTime: statSync(c).birthtime, modificationTime: statSync(c).mtime, ...(statSync(c).isFile() ? { activeRevision: { claimedDigests: { sha1: declare(c) } } } : {}) })
const r = { transferredItems: 0, transferredBytes: 0, skippedItems: 0, failedItems: 0, failures: [] }, envoi = commande === 'upload', choix = o['file-conflict-strategy']
/** Recopie comme l'outil : « merge » réunit les dossiers ; un fichier du même nom et de la même empreinte est passé, sinon « skip » le laisse, et « replace » met celui d'avant à la corbeille. */
function copier(de, vers, limite = Infinity) {
  if (statSync(de).isDirectory()) { mkdirSync(vers, { recursive: true }); for (const n of readdirSync(de)) copier(join(de, n), join(vers, n), limite); return }
  if (existsSync(vers) && (!envoi || choix === 'skip' || declare(vers) === sha1(de))) { r.skippedItems++; return }
  if (r.transferredItems >= limite) { r.failedItems++; r.failures.push({ name: basename(de), error: 'APIHTTPError: Storage quota exceeded' }); return }
  if (!envoi && process.env.FAUX_PROTON_COUPE && new RegExp(process.env.FAUX_PROTON_COUPE).test(de)) { r.failedItems++; r.failures.push({ name: basename(de), error: 'ConnectionError: Connection lost' }); return }
  if (!envoi && !process.env.FAUX_PROTON_AVEUGLE && declare(de) !== sha1(de)) { r.failedItems++; r.failures.push({ name: basename(de), error: 'IntegrityError: Data integrity check failed' }); return }
  if (envoi && existsSync(vers)) { mkdirSync(join(COMPTE, '.corbeille'), { recursive: true }); renameSync(vers, join(COMPTE, '.corbeille', `${Date.now()}-${basename(vers)}`)) }
  cpSync(de, vers)
  chmodSync(vers, 0o600) // un Drive ne garde pas les droits d'un fichier
  if (envoi) { mkdirSync(join(COMPTE, '.sommes'), { recursive: true }); writeFileSync(fiche(vers), sha1(de)) }
  r.transferredItems++
  r.transferredBytes += statSync(de).size
}
if (groupe === 'filesystem' && commande === 'info') console.log(JSON.stringify(noeud(local(args[0]))))
else if (groupe === 'filesystem' && commande === 'list') { const c = local(args[0]); process.stdout.write('[\n'); process.stdout.write(readdirSync(c).map((n) => JSON.stringify(noeud(join(c, n)))).join(',\n')); process.stdout.write('\n]\n') }
else if (groupe === 'filesystem' && commande === 'create-folder') { const c = join(local(args[0]), args[1]); if (existsSync(c)) sortir('A file or folder with that name already exists'); mkdirSync(c); console.log(JSON.stringify(noeud(c))) }
else if (groupe === 'filesystem' && (commande === 'upload' || commande === 'download')) {
  if (o['folder-conflict-strategy'] !== 'merge' || !['skip', envoi && 'replace'].includes(choix) || !o.json) sortir('Name conflict already exists')
  const vers = args.pop()
  for (const de of args) copier(envoi ? de : local(de), join(envoi ? local(vers) : vers, basename(de)), envoi ? +(process.env.FAUX_PROTON_PLACE ?? Infinity) : Infinity)
  console.log(JSON.stringify(r))
  if (r.failedItems) sortir(`${r.failedItems} item(s) failed to ${commande}`)
} else sortir(`Command not found: ${groupe} ${commande}`)
