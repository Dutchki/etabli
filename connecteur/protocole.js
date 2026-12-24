// Le protocole des connecteurs de Claude (MCP), sur l'entrée et la sortie du programme : un message JSON-RPC
// par ligne. Seulement ce qu'il faut à un connecteur qui offre des outils.
// https://modelcontextprotocol.io/specification

import { createInterface } from 'node:readline'

/** De la plus récente à la plus ancienne. */
export const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

const erreur = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } })

export class Serveur {
  /**
   * @param {{ nom: string, titre: string, version: string, consignes: string, surAppel?: (client: object) => void,
   *   outils: Record<string, { titre: string, description: string, lit?: boolean, remplace?: boolean, entree: object, faire: (x: object) => Promise<unknown> }> }} o
   */
  constructor(o) { Object.assign(this, { surAppel: () => {}, client: {}, ...o }) }

  /** Un message reçu, sa réponse ; ou null si le message n'en attend pas. */
  async recevoir(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m) || m.jsonrpc !== '2.0') return erreur(null, -32600, 'Message invalide')
    if (m.id === undefined || typeof m.method !== 'string') return null // une notification, ou une réponse
    const p = m.params ?? {}
    const reponse = (result) => ({ jsonrpc: '2.0', id: m.id, result })
    switch (m.method) {
      case 'initialize':
        this.client = p.clientInfo ?? {}
        await this.surAppel(this.client)
        return reponse({
          protocolVersion: VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: { name: this.nom, title: this.titre, version: this.version },
          instructions: this.consignes,
        })
      case 'ping': return reponse({})
      case 'tools/list': return reponse({ tools: Object.entries(this.outils).map(([name, o]) => presenter(name, o)) })
      case 'tools/call': {
        if (!Object.hasOwn(this.outils, p.name)) return erreur(m.id, -32602, `Outil inconnu : ${p.name}`)
        await this.surAppel(this.client)
        return reponse(await this.appeler(this.outils[p.name], p.arguments ?? {}))
      }
      default: return erreur(m.id, -32601, `Méthode inconnue : ${m.method}`)
    }
  }

  /** Une erreur est une réponse comme une autre : Claude la lit, et corrige. */
  async appeler(outil, arguments_) {
    const dire = (texte, isError) => ({ content: [{ type: 'text', text: texte }], ...(isError ? { isError } : {}) })
    const faux = verifier(outil.entree, arguments_)
    if (faux) return dire(faux, true)
    try {
      const r = await outil.faire(arguments_)
      return dire(typeof r === 'string' ? r : JSON.stringify(r, null, 1))
    } catch (e) {
      return dire(e.message || 'Une erreur est survenue.', true)
    }
  }
}

const presenter = (name, o) => ({
  name, title: o.titre, description: o.description, inputSchema: o.entree,
  // `remplace` : change ce qui était écrit. Une copie est gardée, mais Claude doit pouvoir demander avant.
  annotations: { title: o.titre, readOnlyHint: !!o.lit, ...(o.lit ? {} : { destructiveHint: !!o.remplace, idempotentHint: !!o.remplace }), openWorldHint: false },
})

const NOMS = { string: 'un texte', object: 'un objet', array: 'une liste', boolean: 'vrai ou faux' }
const genre = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v)

/** Ce qui ne va pas dans les arguments, ou null. Les schémas n'emploient que ce qui est vérifié ici. */
export function verifier(schema, v, ou = 'arguments') {
  if (genre(v) !== schema.type) return `« ${ou} » doit être ${NOMS[schema.type]}.`
  if (schema.type === 'string') {
    if (schema.enum && !schema.enum.includes(v)) return `« ${ou} » : « ${v} » n’est pas possible. Au choix : ${schema.enum.join(', ')}.`
    if (schema.maxLength && v.length > schema.maxLength) return `« ${ou} » est trop long : ${schema.maxLength} caractères au plus.`
    if (schema.minLength && v.trim().length < schema.minLength) return `« ${ou} » est vide.`
    if (schema.pattern && !new RegExp(schema.pattern).test(v)) return `« ${ou} » n’a pas la bonne forme : ${schema.description}`
  }
  if (schema.type === 'array') {
    if (schema.maxItems && v.length > schema.maxItems) return `« ${ou} » est trop long : ${schema.maxItems} éléments au plus.`
    for (const [i, x] of v.entries()) { const faux = verifier(schema.items, x, `${ou}[${i}]`); if (faux) return faux }
  }
  if (schema.type === 'object') {
    for (const k of schema.required ?? []) if (v[k] === undefined) return `Il manque « ${k} ».`
    for (const [k, x] of Object.entries(v)) {
      if (!Object.hasOwn(schema.properties, k)) return `« ${k} » n’existe pas dans « ${ou} ». Au choix : ${Object.keys(schema.properties).join(', ')}.`
      const faux = verifier(schema.properties[k], x, k)
      if (faux) return faux
    }
  }
  return null
}

/** Lit l'entrée jusqu'à ce que Claude la ferme. */
export async function ecouter(serveur, entree = process.stdin, sortie = process.stdout) {
  const enCours = new Set()
  const envoyer = (r) => { if (r) sortie.write(`${JSON.stringify(r)}\n`) }
  for await (const ligne of createInterface({ input: entree, crlfDelay: Infinity })) {
    if (!ligne.trim()) continue
    let message
    try { message = JSON.parse(ligne) } catch { envoyer(erreur(null, -32700, 'Ce n’est pas du JSON')); continue }
    const travail = serveur.recevoir(message).then(envoyer, (e) => envoyer(erreur(message.id ?? null, -32603, e.message)))
    enCours.add(travail)
    travail.finally(() => enCours.delete(travail))
  }
  await Promise.all(enCours)
}
