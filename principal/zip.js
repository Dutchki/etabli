// Lire une archive .zip, sans dépendance : juste ce qu'il faut pour importer des fichiers rangés ensemble.

import { inflateRawSync } from 'node:zlib'

const TROP = 60 * 1024 * 1024

/** @returns {{ nom: string, octets: Buffer, date: Date }[]} */
export function ouvrirZip(b) {
  let fin = b.length - 22
  while (fin >= 0 && b.readUInt32LE(fin) !== 0x06054b50) fin--
  if (fin < 0) throw new Error('Cette archive .zip est illisible.')
  const nombre = b.readUInt16LE(fin + 10)
  let p = b.readUInt32LE(fin + 16), total = 0
  const sortie = []
  for (let i = 0; i < nombre; i++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('Cette archive .zip est abîmée.')
    const drapeaux = b.readUInt16LE(p + 8), methode = b.readUInt16LE(p + 10)
    const heure = b.readUInt16LE(p + 12), jour = b.readUInt16LE(p + 14)
    const compresse = b.readUInt32LE(p + 20), taille = b.readUInt32LE(p + 24)
    const n = b.readUInt16LE(p + 28), m = b.readUInt16LE(p + 30), k = b.readUInt16LE(p + 32), local = b.readUInt32LE(p + 42)
    const nom = b.toString(drapeaux & 0x800 ? 'utf8' : 'latin1', p + 46, p + 46 + n)
    p += 46 + n + m + k
    if (nom.endsWith('/') || drapeaux & 1) continue
    if ((total += taille) > TROP) throw new Error('Cette archive .zip est trop grosse.')
    const debut = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28)
    const brut = b.subarray(debut, debut + compresse)
    if (methode !== 0 && methode !== 8) continue
    const octets = methode === 0 ? Buffer.from(brut) : inflateRawSync(brut, { maxOutputLength: taille + 1 })
    if (octets.length !== taille) throw new Error('Cette archive .zip est abîmée.')
    const date = new Date((jour >> 9) + 1980, ((jour >> 5) & 15) - 1, jour & 31, heure >> 11, (heure >> 5) & 63, (heure & 31) * 2)
    sortie.push({ nom, octets, date })
  }
  return sortie
}
