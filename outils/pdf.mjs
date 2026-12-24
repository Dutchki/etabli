// Régénère interface/moteur-pdf/ : ce qui lit, dessine et assemble les PDF.
//   npm run pdf
// PDF.js, le moteur de Firefox, ouvre, dessine, remplit et réunit (licence Apache 2.0).
// pdf-lib pose ce qu'on ajoute sur les pages et réécrit le fichier (licence MIT).

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const RACINE = resolve(import.meta.dirname, '..')
const SORTIE = join(RACINE, 'interface', 'moteur-pdf')
const JS = join(RACINE, 'node_modules', 'pdfjs-dist'), LIB = join(RACINE, 'node_modules', 'pdf-lib')
const version = (d) => JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')).version

rmSync(SORTIE, { recursive: true, force: true })
mkdirSync(SORTIE, { recursive: true })
const copier = (de, vers) => cpSync(de, join(SORTIE, vers), { recursive: true })
const sansCarte = (chemin, vers) => writeFileSync(join(SORTIE, vers), readFileSync(chemin, 'utf8').replace(/\n?\/\/# sourceMappingURL=.*\s*$/, '\n'))
sansCarte(join(JS, 'build', 'pdf.min.mjs'), 'pdf.min.mjs')
sansCarte(join(JS, 'build', 'pdf.worker.min.mjs'), 'pdf.worker.min.mjs')
sansCarte(join(LIB, 'dist', 'pdf-lib.esm.min.js'), 'pdf-lib.min.mjs')
// Les décodeurs d'images rares, les polices de base quand un PDF ne les apporte pas, et les tables des langues d'Asie.
for (const f of ['jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm']) copier(join(JS, 'wasm', f), join('wasm', f))
for (const d of ['iccs', 'standard_fonts', 'cmaps']) copier(join(JS, d), d)
for (const d of ['iccs', 'standard_fonts', 'cmaps']) for (const f of readdirSync(join(SORTIE, d))) if (/^LICENSE/.test(f)) rmSync(join(SORTIE, d, f))

const licence = (titre, chemin) => `${'='.repeat(78)}\n${titre}\n${'='.repeat(78)}\n${readFileSync(chemin, 'utf8').replace(/\r\n?/g, '\n').trim()}\n\n`
writeFileSync(join(SORTIE, 'LICENCES.txt'), [
  licence(`PDF.js ${version(JS)}, Mozilla : https://github.com/mozilla/pdf.js`, join(JS, 'LICENSE')),
  licence(`pdf-lib ${version(LIB)}, Andrew Dillon : https://github.com/Hopding/pdf-lib`, join(LIB, 'LICENSE.md')),
  ...['@pdf-lib/standard-fonts', '@pdf-lib/upng', 'pako', 'tslib'].flatMap((d) => {
    const dossier = [join(LIB, 'node_modules', d), join(RACINE, 'node_modules', d)].find((x) => existsSync(x)), f = readdirSync(dossier).find((n) => /^LICEN[CS]E/i.test(n))
    return f ? [licence(`Dans pdf-lib : ${d} ${version(dossier)}`, join(dossier, f))] : []
  }),
  ...readdirSync(join(JS, 'wasm')).filter((f) => /^LICENSE/.test(f) && !/QUICKJS/.test(f)).map((f) => licence(`PDF.js, décodeurs d’images : ${f}`, join(JS, 'wasm', f))),
  ...['iccs', 'standard_fonts', 'cmaps'].flatMap((d) => readdirSync(join(JS, d)).filter((f) => /^LICENSE/.test(f)).map((f) => licence(`PDF.js, ${d} : ${f}`, join(JS, d, f)))),
].join(''))
writeFileSync(join(SORTIE, 'VERSIONS'), `pdfjs-dist ${version(JS)}\npdf-lib ${version(LIB)}\n`)

const poids = (d) => readdirSync(d, { withFileTypes: true }).reduce((n, f) => n + (f.isDirectory() ? poids(join(d, f.name)) : statSync(join(d, f.name)).size), 0)
console.log(`interface/moteur-pdf : ${(poids(SORTIE) / 1e6).toFixed(1)} Mo`)
