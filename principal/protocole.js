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

export const servirPage = (id, lire) => async (requete) => {
  const url = new URL(requete.url)
  if (url.host !== id || (url.pathname !== '/' && url.pathname !== '/index.html')) return introuvable()
  try {
    return new Response(await lire(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
  } catch {
    return introuvable()
  }
}
