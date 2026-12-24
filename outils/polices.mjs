// Régénère interface/polices/ : les polices des courriers et des CV, prises dans @fontsource (licence SIL OFL).
//   npm run polices
// Le nom attendu par les documents (« Times New Roman ») désigne la vraie police si elle est installée,
// sinon son équivalent libre, de mêmes dimensions : le document ne bouge pas d'un ordinateur à l'autre.

import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const RACINE = resolve(import.meta.dirname, '..')
const SORTIE = join(RACINE, 'interface', 'polices')
const PLAGES = {
  latin: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
  'latin-ext': 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF',
}
const FAMILLES = [
  { paquet: 'tinos', noms: ['Times New Roman'], poste: 'TimesNewRomanPS' },
  { paquet: 'arimo', noms: ['Arial'], poste: 'Arial' },
  { paquet: 'gelasio', noms: ['Georgia'], poste: 'Georgia' },
  { paquet: 'caladea', noms: ['Cambria'], poste: 'Cambria' },
  { paquet: 'carlito', noms: ['Calibri', 'Carlito'], poste: 'Calibri' },
  { paquet: 'eb-garamond', noms: ['Garamond'], poste: 'Garamond' },
  { paquet: 'lato', noms: ['Lato'] },
  { paquet: 'pt-sans', noms: ['PT Sans'] },
]
const STYLES = [[400, 'normal', ''], [400, 'italic', ' Italic'], [700, 'normal', ' Bold'], [700, 'italic', ' Bold Italic']]

mkdirSync(SORTIE, { recursive: true })
for (const f of readdirSync(SORTIE)) rmSync(join(SORTIE, f))

let css = '/* Généré par outils/polices.mjs : ne pas modifier à la main. */\n', licences = ''
for (const { paquet, noms, poste } of FAMILLES) {
  const base = join(RACINE, 'node_modules', '@fontsource', paquet)
  const { version } = JSON.parse(readFileSync(join(base, 'package.json'), 'utf8'))
  licences += `${'='.repeat(78)}\n${noms.join(', ')} : ${paquet}, @fontsource/${paquet} ${version}\n${'='.repeat(78)}\n${readFileSync(join(base, 'LICENSE'), 'utf8').trim()}\n\n`
  for (const [graisse, style, suffixe] of STYLES) {
    for (const [sous, plage] of Object.entries(PLAGES)) {
      const fichier = `${paquet}-${sous}-${graisse}-${style}.woff2`
      copyFileSync(join(base, 'files', fichier), join(SORTIE, fichier))
      for (const nom of noms) {
        // La vraie police d'abord, si l'ordinateur l'a (sauf Carlito, qui est libre et livrée ici).
        const local = poste && nom !== 'Carlito' ? `local('${nom}${suffixe}'), ` : ''
        css += `@font-face { font-family: '${nom}'; font-style: ${style}; font-weight: ${graisse}; font-display: block; src: ${local}url('${fichier}') format('woff2'); unicode-range: ${plage}; }\n`
      }
    }
  }
}
writeFileSync(join(SORTIE, 'polices.css'), css)
writeFileSync(join(SORTIE, 'LICENCES.txt'), licences)
console.log(`${readdirSync(SORTIE).length} fichiers dans interface/polices`)
