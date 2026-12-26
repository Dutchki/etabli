// Un PDF fait d'images JPEG, une par page, à leur taille réelle : ce que donne un scanner. Quelques lignes suffisent, et la fenêtre
// du coffre n'a ainsi pas besoin du moteur PDF. N'affiche rien.

const PT = 72 / 25.4
const nombre = (n) => String(Math.round(n * 100) / 100)
const ETABLI = '<FEFF00C9007400610062006C0069>' // « Établi », comme un PDF écrit les accents

/**
 * @param {{ octets: Uint8Array, px: [number, number], mm: [number, number], tour?: number }[]} pages  `octets` : un JPEG en couleurs ; `tour` : de combien la page s'affiche tournée
 * @returns {Uint8Array}
 */
export function enPdf(pages) {
  const morceaux = [], places = [], encoder = new TextEncoder()
  let taille = 0
  const ecrire = (x) => { const o = typeof x === 'string' ? encoder.encode(x) : x; morceaux.push(o); taille += o.length }
  const objet = (n, ...corps) => { places[n] = taille; ecrire(`${n} 0 obj\n`); for (const x of corps) ecrire(x); ecrire('\nendobj\n') }
  const flux = (n, dict, o) => objet(n, `<< ${dict}/Length ${o.length} >>\nstream\n`, o, '\nendstream')
  ecrire('%PDF-1.7\n')
  ecrire(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])) // ce fichier n'est pas du texte
  objet(1, '<< /Type /Catalog /Pages 2 0 R >>')
  objet(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`)
  objet(3, `<< /Producer ${ETABLI} >>`) // pas de titre : un lecteur montre alors le nom du fichier, celui qu'on lui a donné
  for (const [i, { octets, px, mm, tour = 0 }] of pages.entries()) {
    const n = 4 + i * 3, [l, h] = mm.map((x) => nombre(x * PT)), t = ((Math.round(tour / 90) % 4) + 4) % 4 * 90
    objet(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${l} ${h}]${t ? ` /Rotate ${t}` : ''} /Resources << /XObject << /Im ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`)
    flux(n + 1, '', encoder.encode(`q ${l} 0 0 ${h} 0 0 cm /Im Do Q`))
    flux(n + 2, `/Type /XObject /Subtype /Image /Width ${px[0]} /Height ${px[1]} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode `, octets)
  }
  const debut = taille, combien = places.length
  ecrire(`xref\n0 ${combien}\n0000000000 65535 f \n${places.slice(1).map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`)
  ecrire(`trailer\n<< /Size ${combien} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${debut}\n%%EOF\n`)
  const r = new Uint8Array(taille)
  let i = 0
  for (const m of morceaux) { r.set(m, i); i += m.length }
  return r
}
