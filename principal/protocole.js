// Deux adresses internes :
//   etabli://app/…     l'interface d'Établi, livrée avec l'application
//   page://<id>/       une page ajoutée, dans sa propre session : elle ne voit ni Établi, ni les autres pages

import { readFile } from 'node:fs/promises'
import { extname, normalize, resolve, sep } from 'node:path'

export const INTERFACE = resolve(import.meta.dirname, '..', 'interface')

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm', '.bcmap': 'application/octet-stream', '.pfb': 'application/octet-stream', '.icc': 'application/octet-stream',
}
const REGLES = ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' data: blob:", "connect-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"].join('; ')

// Le moteur PDF a trois décodeurs d'images compilés (WebAssembly). Eux seuls ont ce droit ; aucun texte n'est jamais lancé comme du code.
const REGLES_PDF = REGLES.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'")
const AU_PDF = [resolve(INTERFACE, 'outils', 'pdf') + sep, resolve(INTERFACE, 'moteur-pdf') + sep]

export const SCHEMAS = [
  { scheme: 'etabli', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'page', privileges: { standard: true, secure: true, supportFetchAPI: true, allowServiceWorkers: false } },
]

const introuvable = () => new Response('Introuvable', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } })

/** Répond pour l'interface, et seulement pour elle : aucun chemin ne sort du dossier. */
export async function servirInterface(requete) {
  const url = new URL(requete.url)
  if (url.host !== 'app') return introuvable()
  let chemin
  try { chemin = normalize(resolve(INTERFACE, `.${decodeURIComponent(url.pathname)}`)) } catch { return introuvable() }
  const type = TYPES[extname(chemin)]
  if (!chemin.startsWith(INTERFACE + sep) || !type) return introuvable()
  try {
    return new Response(await readFile(chemin), { headers: { 'content-type': type, 'content-security-policy': AU_PDF.some((d) => chemin.startsWith(d)) ? REGLES_PDF : REGLES, 'cache-control': 'no-cache' } })
  } catch {
    return introuvable()
  }
}

// Le coffre a ses adresses, dans une session à part. La visionneuse ouvre les documents, qui peuvent être piégés : elle ne
// voit ni la liste, ni la clé, ni le pont. Il y en a une par document, chacune à une adresse au hasard (« v » et 32
// chiffres) : pour Chromium, ce sont des sites différents, et ils ne se voient pas entre eux. L'atelier PDF du coffre est
// isolé de la même façon (« a » et 32 chiffres). Rien ne sort d'ici.
const CADRE = ["default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'", 'img-src blob: data:', "connect-src 'self'", "base-uri 'none'", "form-action 'none'", 'frame-ancestors etabli://coffre'].join('; ')
const ADRESSES = {
  // De l'atelier PDF, elle n'a que de quoi dessiner ce qui est posé sur les pages.
  coffre: { dossiers: ['coffre', 'commun', 'asalas', 'polices', 'outils/cv/qr.js', 'outils/pdf/poses.js', 'outils/pdf/poses.css', 'outils/pdf/donnees.js'], regles: ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' data: blob:", 'frame-src etabli:', "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"].join('; ') },
  visionneuse: { dossiers: ['coffre', 'moteur-pdf', 'outils/pdf', 'commun/html.js'], regles: CADRE },
  atelier: { dossiers: ['outils/pdf', 'moteur-pdf', 'commun', 'asalas', 'polices', 'coffre/marque.js'], regles: CADRE },
}
const adresseDe = (hote) => (hote === 'coffre' ? ADRESSES.coffre : /^[av][0-9a-f]{32}$/.test(hote) ? ADRESSES[hote[0] === 'a' ? 'atelier' : 'visionneuse'] : null)
export async function servirCoffre(requete) {
  const url = new URL(requete.url), adresse = adresseDe(url.host)
  if (!adresse) return introuvable()
  let chemin
  try { chemin = normalize(resolve(INTERFACE, `.${decodeURIComponent(url.pathname)}`)) } catch { return introuvable() }
  const type = TYPES[extname(chemin)]
  if (!type || !adresse.dossiers.some((d) => { const permis = resolve(INTERFACE, d); return chemin === permis || chemin.startsWith(permis + sep) })) return introuvable()
  try {
    return new Response(await readFile(chemin), { headers: { 'content-type': type, 'content-security-policy': adresse.regles, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' } })
  } catch { return introuvable() }
}

export const servirPage = (id, lire) => async (requete) => {
  const url = new URL(requete.url)
  if (url.host !== id || (url.pathname !== '/' && url.pathname !== '/index.html')) return introuvable()
  try {
    return new Response(await lire(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
  } catch {
    return introuvable()
  }
}
