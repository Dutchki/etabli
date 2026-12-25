// Des mots pour une clé : une phrase à retenir, et les 24 mots de la feuille de secours.
// mots.txt : les 2 048 mots français de BIP-39 (licence MIT), sans leurs accents. Les quatre premières lettres suffisent
// à reconnaître chacun : « abol navi » s'écrit pour « abolir navire ».

import { createHash, randomBytes, randomInt } from 'node:crypto'
import { readFileSync } from 'node:fs'

export const MOTS = readFileSync(new URL('mots.txt', import.meta.url), 'utf8').trim().split('\n')
const RANG = new Map(MOTS.map((m, i) => [m, i])), PAR_DEBUT = new Map(MOTS.map((m) => [m.slice(0, 4), m]))
const BITS = 11

const simple = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Un mot de la liste, écrit en entier ou par ses quatre premières lettres ; null sinon. */
const motDe = (t) => (RANG.has(t) ? t : t.length === 4 ? PAR_DEBUT.get(t) ?? null : null)

/** Une phrase au hasard, sans répétition. Huit mots : 88 bits, au-dessus des 80 demandés par la CNIL et l'ANSSI. */
export function tirer(combien = 8) {
  const mots = new Set()
  while (mots.size < combien) mots.add(MOTS[randomInt(MOTS.length)])
  return [...mots].join('-')
}

/**
 * La phrase telle qu'elle chiffre. Faite de mots de la liste, elle s'écrit d'une seule façon : minuscules, sans accent,
 * un tiret entre deux mots. Sinon, elle est prise à la lettre près.
 */
export function normaliser(phrase) {
  const t = String(phrase ?? '').normalize('NFC').trim(), mots = simple(t).split(/[\s,;.-]+/).filter(Boolean).map(motDe)
  return mots.length >= 4 && mots.every(Boolean) ? mots.join('-') : t
}

/**
 * Combien de bits il faudrait deviner, au plus bas. Des mots tirés dans la liste valent onze bits chacun. Une phrase
 * inventée est comptée comme si l'on connaissait la façon dont les gens inventent : dans une phrase, un mot se devine
 * souvent par les autres, et n'en vaut que sept ; une répétition ne vaut rien. Il en faut donc une douzaine. Un mot de
 * passe au hasard se compte morceau par morceau : une trentaine de caractères.
 */
export function solidite(phrase) {
  const t = normaliser(phrase), vus = new Set(), tires = /^[a-z]+(-[a-z]+)+$/.test(t) && t.split('-').every((m) => RANG.has(m))
  const valeur = (b, s) => {
    if (s.length === 1) return /\s/.test(t) ? 1 : 3 // « à » dans une phrase, ou un caractère d'un mot de passe au hasard
    if (/^\p{L}/u.test(b)) return tires ? BITS : Math.min(7, s.length * 3)
    return Math.min(6, s.length * 2.5)
  }
  let bits = 0
  for (const b of t.match(/\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+|\p{L}+|\p{N}+|[^\p{L}\p{N}\s]+/gu) ?? []) {
    const s = simple(b)
    if (b === '-' || vus.has(s) || /^(.)\1+$/u.test(s)) continue
    vus.add(s)
    bits += valeur(b, s)
  }
  return Math.floor(bits)
}
export const SOLIDE = 80

// ---------- une clé de 256 bits, en 24 mots ----------
// Comme BIP-39 : la clé, plus huit bits de contrôle. Une faute de frappe ou deux mots échangés se voient.
const controle = (cle) => createHash('sha256').update(cle).digest()[0]

export const nouvelleCle = () => randomBytes(32)
export function enMots(cle) {
  if (cle.length !== 32) throw new Error('Une clé fait 32 octets.')
  let n = (BigInt(`0x${Buffer.from(cle).toString('hex')}`) << 8n) | BigInt(controle(cle))
  const mots = []
  for (let i = 0; i < 24; i++) { mots.unshift(MOTS[Number(n & 2047n)]); n >>= 11n }
  return mots.join('-')
}
/** Vérifie 24 mots tapés, et les rend écrits d'une seule façon. Dit lequel ne va pas. */
export function verifierMots(texte) {
  const tapes = simple(texte).split(/[^a-z]+/).filter(Boolean), mots = tapes.map(motDe)
  const faux = mots.findIndex((m) => !m)
  if (faux >= 0) throw new Error(`Le mot ${faux + 1}, « ${tapes[faux]} », n’est pas dans la liste.`)
  if (mots.length !== 24) throw new Error(`Il faut 24 mots : il y en a ${mots.length}.`)
  const n = mots.reduce((t, m) => (t << 11n) | BigInt(RANG.get(m)), 0n)
  const cle = Buffer.from((n >> 8n).toString(16).padStart(64, '0'), 'hex')
  if (Number(n & 255n) !== controle(cle)) throw new Error('Ces 24 mots ne vont pas ensemble : l’un d’eux est faux, ou deux sont échangés.')
  return mots.join('-')
}

/** Coupe une clé en deux feuilles : chacune, seule, ne dit rien ; ensemble, elles la redonnent. */
export function couper(mots) {
  const cle = cleDe(mots), une = randomBytes(32)
  return [enMots(une), enMots(Buffer.from(une.map((x, i) => x ^ cle[i])))]
}
export const recoller = (une, autre) => { const a = cleDe(une), b = cleDe(autre); return enMots(Buffer.from(a.map((x, i) => x ^ b[i]))) }
function cleDe(texte) {
  const n = verifierMots(texte).split('-').reduce((t, m) => (t << 11n) | BigInt(RANG.get(m)), 0n)
  return Buffer.from((n >> 8n).toString(16).padStart(64, '0'), 'hex')
}
