// Imprimer un PDF avec CUPS, le service d'impression des distributions Linux. Le document part par un tube, et n'est écrit
// nulle part ici. Sans Electron : le gardien du coffre s'en sert aussi, et rien de ce qu'il imprime ne passe ailleurs.

import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'

const lancer = promisify(execFile)
// Ces programmes parlent la langue du système : on leur demande l'anglais, pour les comprendre partout.
const OPTIONS = () => ({ timeout: 8000, env: { ...process.env, LC_ALL: 'C', LANG: 'C', LANGUAGE: '' } })
const lire = (programme, ...a) => lancer(programme, a, OPTIONS()).then(({ stdout }) => stdout, (e) => { if (e.code === 'ENOENT') throw Object.assign(new Error('Il manque de quoi imprimer sur cet ordinateur. Dans un terminal : sudo apt install cups-client'), { code: 'absent' }); return e.stdout ?? '' })

/** « printer-info='Bureau du fond' printer-is-accepting-jobs=true » : chaque réglage, sans ses guillemets. */
function reglages(ligne) {
  const r = {}
  for (const [, cle, a, b] of ligne.matchAll(/([\w-]+)=(?:'((?:\\.|[^'\\])*)'|(\S+))/g)) r[cle] = (a ?? b).replace(/\\(.)/g, '$1')
  return r
}

/** Les imprimantes de cet ordinateur, celles du réseau comprises : [{ nom, titre, defaut, arretee }]. */
export async function imprimantes() {
  const [noms, defaut, etats] = await Promise.all([lire('lpstat', '-e'), lire('lpstat', '-d'), lire('lpstat', '-p')])
  const d = /:\s*(\S+)\s*$/.exec(defaut.trim())?.[1] ?? ''
  return Promise.all(noms.split('\n').map((x) => x.trim()).filter((x) => /^[^\s/#]+$/.test(x)).slice(0, 40).map(async (nom) => {
    const r = reglages(await lire('lpoptions', '-p', nom))
    return { nom, titre: r['printer-info'] || nom.replaceAll('_', ' '), defaut: nom === d, arretee: new RegExp(`^printer ${nom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} disabled`, 'm').test(etats) }
  }))
}

/** Ce que sait faire une imprimante : des deux côtés, en noir seulement. */
export async function capacites(nom) {
  const l = new Map((await lire('lpoptions', '-p', String(nom), '-l')).split('\n').map((x) => /^(\w+)\/[^:]*:\s*(.*)$/.exec(x)).filter(Boolean).map(([, cle, valeurs]) => [cle, valeurs.split(/\s+/).map((v) => v.replace(/^\*/, ''))]))
  const deux = [...l].find(([cle, v]) => /duplex/i.test(cle) && v.some((x) => /NoTumble|^DuplexTumble$/.test(x)))
  const gris = l.get('ColorModel')?.find((v) => /^(gray|grayscale|k?gray|black)/i.test(v)), couleur = l.get('ColorModel')?.some((v) => /rgb|cmy|color/i.test(v))
  return { deuxCotes: !!deux, gris: couleur && gris ? gris : null }
}

const PAGES = /^\s*\d{1,4}(\s*-\s*\d{1,4})?(\s*,\s*\d{1,4}(\s*-\s*\d{1,4})?)*\s*$/

/**
 * Imprime un PDF. `titre` se lit dans la file d'impression et son journal : celui d'un document du coffre n'y va pas.
 * @param {Uint8Array} octets
 * @param {{ imprimante: string, exemplaires?: number, pages?: string, deuxCotes?: boolean, gris?: string | null, reelle?: boolean, titre?: string }} o
 * @returns {Promise<string>}  le numéro du travail : « Salon-12 »
 */
export async function imprimer(octets, { imprimante, exemplaires = 1, pages = '', deuxCotes = false, gris = null, reelle = true, titre = 'Établi' }) {
  if (!(await imprimantes()).some((i) => i.nom === imprimante)) throw new Error('Cette imprimante n’est plus là. Vérifiez qu’elle est allumée, puis réessayez.')
  if (pages && !PAGES.test(pages)) throw new Error('Écrivez les pages comme ceci : 1-3, 5.')
  const n = Math.min(99, Math.max(1, Math.trunc(+exemplaires) || 1))
  const a = ['-d', imprimante, '-n', String(n), '-t', String(titre).slice(0, 120), '-o', 'collate=true', '-o', 'media=A4', '-o', `print-scaling=${reelle ? 'none' : 'fit'}`, '-o', `sides=${deuxCotes ? 'two-sided-long-edge' : 'one-sided'}`]
  if (gris) a.push('-o', `ColorModel=${String(gris).replace(/[^\w.-]/g, '')}`, '-o', 'print-color-mode=monochrome')
  if (pages) a.push('-P', pages.replace(/\s+/g, ''))
  return new Promise((ok, ko) => {
    const p = spawn('lp', [...a, '--', '-'], { ...OPTIONS(), stdio: ['pipe', 'pipe', 'pipe'], timeout: 120000 })
    let dit = '', plainte = ''
    p.on('error', () => ko(new Error('Le programme d’impression ne répond pas.')))
    if (!p.stdout) return // il n'a pas pu être lancé : « error » le dira
    p.stdout.on('data', (x) => { dit += x })
    p.stderr.on('data', (x) => { plainte += x })
    p.on('close', (code) => { const id = /request id is (\S+)/.exec(dit)?.[1]; if (code === 0 && id) ok(id); else ko(new Error(`L’imprimante a refusé ce document${plainte.trim() ? ` : ${plainte.trim().replace(/^lp:\s*/, '').slice(0, 160)}` : '.'}`)) })
    p.stdin.on('error', () => {}) // il s'est arrêté avant la fin : « close » dira pourquoi
    p.stdin.end(octets)
  })
}
