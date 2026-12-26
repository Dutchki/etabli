import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { extname, join, relative, resolve } from 'node:path'
import { test } from 'node:test'

// Ce dépôt est public : ces essais empêchent d'y laisser entrer une donnée personnelle,
// ou de s'écarter du système de design.

const RACINE = resolve(import.meta.dirname, '..')
const IGNORES = new Set(['node_modules', '.git', 'sortie', 'site'])
const fichiers = (d = RACINE) => readdirSync(d).filter((n) => !IGNORES.has(n)).flatMap((n) => { const c = join(d, n); return statSync(c).isDirectory() ? fichiers(c) : [c] })
const TEXTE = ['.js', '.mjs', '.cjs', '.css', '.html', '.md', '.json', '.sh', '.yml', '.desktop', '.txt', '']
// Le moteur PDF est pris tel quel chez Mozilla et pdf-lib : du code en une ligne, où des lettres au hasard ressemblent à une adresse.
const AILLEURS = join('interface', 'moteur-pdf')
const textes = fichiers().filter((f) => TEXTE.includes(extname(f)) && !relative(RACINE, f).startsWith(AILLEURS)).map((f) => ({ nom: relative(RACINE, f), t: readFileSync(f, 'utf8') }))
const interface_ = textes.filter((f) => f.nom.startsWith('interface/') && !f.nom.startsWith('interface/asalas/'))

test('aucun numéro de téléphone réel', () => {
  // Les plages réservées à la fiction par l'Arcep, et le numéro d'exemple des formulaires.
  const inventes = ['63998', '46571', '19900', '612345678']
  for (const { nom, t } of textes.filter((f) => f.nom !== 'package-lock.json')) {
    for (const m of t.matchAll(/(?<![\w.,-])(?:\+33 ?|0)([1-9](?:[ .]?\d{2}){4})(?![\w-])/g)) assert.ok(inventes.some((x) => m[1].replace(/\D/g, '').startsWith(x)), `${nom} : ${m[0]}`)
  }
})

test('aucune adresse e-mail réelle', () => {
  for (const { nom, t } of textes.filter((f) => f.nom !== 'package-lock.json' && !f.nom.endsWith('LICENCES.txt'))) {
    for (const m of t.matchAll(/[\w.+-]+@([\w-]+\.)+[a-z]{2,}/gi)) assert.match(m[0], /@(exemple\.fr|users\.noreply\.github\.com)$/, `${nom} : ${m[0]}`)
  }
})

test('aucune photo, aucun document : seulement les images du projet', () => {
  const autres = fichiers().map((f) => relative(RACINE, f)).filter((f) => /\.(pdf|jpe?g|png|webp|gif|zip|docx?|xlsx?)$/i.test(f) && !f.startsWith('interface/icone/') && !['docs/apercu.png', 'docs/documents.png'].includes(f))
  assert.deepEqual(autres, [])
})

test('l’interface ne charge rien d’Internet', () => {
  for (const { nom, t } of interface_.filter((f) => /\.(html|css)$/.test(f.nom))) assert.ok(!/(?:src|href)="https?:|url\(['"]?https?:|@import/.test(t), nom)
})

test('le système ASALAS : ni dégradé, ni flou, ni arrondi, ni ombre hors des jetons', () => {
  // Les feuilles A4 (feuille.css) sont celles des documents : elles gardent leur propre dessin.
  for (const { nom, t } of interface_.filter((f) => f.nom.endsWith('.css') && !f.nom.endsWith('feuille.css') && !f.nom.endsWith('polices.css'))) {
    const css = t.replace(/\/\*[\s\S]*?\*\//g, '')
    assert.ok(!/gradient\(|blur\(/.test(css), `${nom} : dégradé ou flou`)
    for (const m of css.matchAll(/border-radius:\s*([^;]+);/g)) assert.match(m[1], /^(var\(--rayon-[\w-]+\)|0)$/, `${nom} : ${m[0]}`)
    for (const m of css.matchAll(/box-shadow:\s*([^;]+);/g)) assert.match(m[1], /^(none|(var\(--ombre-[\w-]+\)(, )?)?(0 0 0 1px var\(--line-hairline\))?)$/, `${nom} : ${m[0]}`)
    for (const m of css.matchAll(/#[0-9a-f]{3,8}\b/gi)) assert.fail(`${nom} : la couleur ${m[0]} n’est pas un jeton`)
  }
})

test('les dictionnaires sont ceux de la version d’Electron', () => {
  const { packages } = JSON.parse(readFileSync(join(RACINE, 'package-lock.json'), 'utf8'))
  assert.equal(readFileSync(join(RACINE, 'dictionnaires', 'VERSION'), 'utf8').trim(), packages['node_modules/electron'].version, 'refaire : npm run dictionnaires')
})

test('le moteur PDF est celui des versions choisies, licences comprises', () => {
  const { packages } = JSON.parse(readFileSync(join(RACINE, 'package-lock.json'), 'utf8')), d = join(RACINE, AILLEURS)
  assert.equal(readFileSync(join(d, 'VERSIONS'), 'utf8'), ['pdfjs-dist', 'pdf-lib'].map((n) => `${n} ${packages[`node_modules/${n}`].version}\n`).join(''), 'refaire : npm run pdf')
  for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) assert.ok(readFileSync(join(d, f), 'utf8').includes(packages['node_modules/pdfjs-dist'].version), f)
  assert.match(readFileSync(join(d, 'LICENCES.txt'), 'utf8'), /Apache License[\s\S]*MIT License/)
})

test('chaque écran est en français, et porte un titre', () => {
  for (const { nom, t } of interface_.filter((f) => f.nom.endsWith('.html'))) {
    assert.match(t, /<html lang="fr">/, nom)
    assert.match(t, /<title>[^<]+<\/title>/, nom)
  }
})

test('chaque fichier demandé par l’interface existe', () => {
  const noms = new Set(fichiers().map((f) => relative(RACINE, f)))
  for (const { nom, t } of interface_) {
    const liens = nom.endsWith('.html') ? [...t.matchAll(/(?:src|href)="([^"#:]+)"/g)] : nom.endsWith('.js') ? [...t.matchAll(/(?:from|import\()\s*'(\.[^']+)'/g)] : nom.endsWith('.css') ? [...t.matchAll(/url\('([^']+)'\)/g)] : []
    for (const [, l] of liens) assert.ok(noms.has(join(nom, '..', l)), `${nom} demande ${l}`)
  }
})
