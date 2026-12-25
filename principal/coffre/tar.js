// Une archive tar, le format le plus lisible qui soit : dans vingt ans, « tar x » l'ouvrira encore.
// Chaque document du coffre en est une : sa description, puis le fichier sous son vrai nom, puis des zéros qui cachent sa taille.

const BLOC = 512
const octets = (t) => Buffer.from(t, 'utf8')

function entete(nom, taille, type, date) {
  const b = Buffer.alloc(BLOC), octal = (v, place, long) => b.write(`${v.toString(8).padStart(long - 1, '0')}\0`, place, 'latin1')
  octets(nom).copy(b, 0, 0, 100)
  octal(0o600, 100, 8); octal(0, 108, 8); octal(0, 116, 8); octal(taille, 124, 12); octal(Math.floor(date / 1000), 136, 12)
  b.fill(' ', 148, 156)
  b.write(type, 156, 'latin1')
  b.write('ustar\0' + '00', 257, 'latin1')
  let somme = 0
  for (const x of b) somme += x
  b.write(`${somme.toString(8).padStart(6, '0')}\0 `, 148, 'latin1')
  return b
}
/** Une ligne « 27 path=Pièce d'identité.pdf\n » : son propre nombre de caractères est compris. */
function pax(cle, valeur) {
  const corps = octets(` ${cle}=${valeur}\n`)
  let n = corps.length + 1
  while (String(n).length + corps.length !== n) n = String(n).length + corps.length
  return Buffer.concat([octets(String(n)), corps])
}
const bourre = (n) => Buffer.alloc((BLOC - (n % BLOC)) % BLOC)

/** Ce qui précède un fichier dans l'archive : son nom (dans toutes les écritures), sa taille. */
export function avant(nom, taille, date = 0) {
  const lignes = Buffer.concat([pax('path', nom), ...(taille >= 8 ** 11 ? [pax('size', taille)] : [])])
  const court = nom.normalize('NFD').replace(/[^\x20-\x7e]/g, '').slice(-90) || 'document'
  return Buffer.concat([entete('pax', lignes.length, 'x', date), lignes, bourre(lignes.length), entete(court, taille >= 8 ** 11 ? 0 : taille, '0', date)])
}
export const apres = (taille) => bourre(taille)

/** La taille à laquelle arrondir : elle ne dit que l'ordre de grandeur, pour 12 % de plus au pire (Padmé, 2019). */
export function arrondir(n) {
  n = Math.max(n, 16 * 1024)
  const e = Math.floor(Math.log2(n)), s = Math.floor(Math.log2(e)) + 1, pas = 2 ** Math.max(0, e - s)
  return Math.ceil(n / Math.max(pas, BLOC)) * Math.max(pas, BLOC)
}

/**
 * Déroule une archive au fil de l'eau, sans la garder en mémoire : pour chaque fichier { nom, taille }, puis son contenu,
 * par morceaux (des Buffer). Le flux est lu jusqu'au bout, zéros de la fin compris : c'est son dernier morceau qui prouve
 * que rien n'en a été coupé.
 */
export async function* derouler(flux) {
  const source = flux[Symbol.asyncIterator](), abimee = () => new Error('Cette archive est abîmée.')
  let b = Buffer.alloc(0), nom = null
  const suite = async () => { const { done, value } = await source.next(); return done ? null : Buffer.from(value.buffer, value.byteOffset, value.byteLength) }
  const avoir = async (n) => { while (b.length < n) { const m = await suite(); if (!m) throw abimee(); b = b.length ? Buffer.concat([b, m]) : m } }
  const prendre = async (n) => { await avoir(n); const x = b.subarray(0, n); b = b.subarray(n); return x }
  try {
    for (;;) {
      await avoir(BLOC)
      if (b[0] === 0) break
      const e = await prendre(BLOC), texte = (a, z) => e.toString('utf8', a, z).replace(/\0.*$/s, ''), type = texte(156, 157), taille = parseInt(texte(124, 136).trim() || '0', 8)
      if (texte(257, 262) !== 'ustar' || !Number.isSafeInteger(taille) || taille < 0 || (type === 'x' && taille > 65536)) throw abimee()
      const reste = (BLOC - (taille % BLOC)) % BLOC
      if (type === 'x') { nom = lignesPax(await prendre(taille)).get('path') ?? null; await prendre(reste); continue }
      yield { nom: nom ?? texte(0, 100), taille }
      nom = null
      for (let n = taille; n > 0;) {
        if (!b.length) await avoir(1)
        const m = b.subarray(0, Math.min(n, b.length))
        b = b.subarray(m.length)
        n -= m.length
        yield m
      }
      await prendre(reste)
    }
    while (await suite()) { /* des zéros */ }
  } finally { await source.return?.() } // celui qui s'arrête en route referme le fichier
}
function lignesPax(b) {
  const r = new Map()
  for (let i = 0; i < b.length;) {
    const fin = b.indexOf(0x20, i), n = parseInt(b.toString('latin1', i, fin), 10)
    if (fin < 0 || !(n > 0) || i + n > b.length) break
    const ligne = b.toString('utf8', fin + 1, i + n - 1), k = ligne.indexOf('=')
    r.set(ligne.slice(0, k), ligne.slice(k + 1))
    i += n
  }
  return r
}
