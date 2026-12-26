import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Bibliotheque, OUTILS } from '../principal/documents.js'
import { Dossier } from '../principal/dossier.js'
import { cssImpression, depuisTexte, feuilleDe, lienPropre, morceaux, nomDe, nombreMots, normaliser, rendre, resume, texteBrut } from '../interface/outils/textes/modele.js'
import { dossierJetable } from './exemples.mjs'

test('un texte n’est fait que de blocs connus : rien de collé ne devient du code', () => {
  const S = normaliser({ nom: 'x'.repeat(500), fs: 900, lh: 'zz', police: 'url(x)', blocs: [
    { t: 'script', x: [{ x: '<img src=x onerror=alert(1)>' }] }, { t: 'h1', al: 'c" onclick="x', x: [{ x: 'Titre', h: 'javascript:alert(1)' }] }, { t: 'p', al: 'c', x: [{ x: 'un', g: 1 }, { x: ' deux', g: 1 }, { x: '' }, { x: ' trois' }] },
    { t: 'ul', l: [{ x: [{ x: 'a' }], l: { t: 'ol', l: [{ x: [{ x: 'b' }] }] } }, null] }, { t: 'saut' }, null, 'texte',
  ] })
  assert.deepEqual(S.blocs, [
    { t: 'p', x: [{ x: '<img src=x onerror=alert(1)>' }] }, { t: 'h1', x: [{ x: 'Titre' }] }, { t: 'p', al: 'c', x: [{ x: 'un deux', g: 1 }, { x: ' trois' }] },
    { t: 'ul', l: [{ x: [{ x: 'a' }], l: { t: 'ol', l: [{ x: [{ x: 'b' }] }] } }, { x: [] }] }, { t: 'saut' }, { t: 'p', x: [] }, { t: 'p', x: [] },
  ])
  assert.deepEqual([S.nom.length, S.fs, S.lh], [200, 24, 1.4])
  assert.notEqual(S.police, 'url(x)')
  const h = rendre(S.blocs)
  assert.ok(!/<img|onclick|javascript/.test(h), h)
  assert.match(h, /&lt;img src=x onerror=alert\(1\)&gt;/)
  assert.match(h, /<p style="text-align:center"><strong>un deux<\/strong> trois<\/p><ul><li>a<ol><li>b<\/li><\/ol><\/li><li><br><\/li><\/ul>/)
  assert.ok(feuilleDe(S).startsWith('<div class="sheet" style="padding:25mm 25mm 22mm;'))
  assert.deepEqual(['https://exemple.fr/a?b=1', 'mailto:a@exemple.fr', 'tel:+33639980001', 'file:///etc/passwd', 'data:text/html,x', 'https://a"b', 'etabli://app/'].map((x) => !!lienPropre(x)), [true, true, true, false, false, false, false])
  assert.deepEqual(morceaux([{ x: 'a', h: 'https://exemple.fr' }, { x: 'b', h: 'https://exemple.fr' }]), [{ x: 'ab', h: 'https://exemple.fr' }])
})

test('un texte tapé ailleurs garde ses titres, ses listes et son gras ; et il se rend de même', () => {
  const t = '# Départ\n\nCe qu’il faut **avant** de *partir*, à 2 * 3 heures.\nDeux lignes.\n\n## Papiers\n\n- Passeport\n- [Site](https://exemple.fr/a)\n\n1. Un\n2. Deux\n\n> Une citation\n\n---\n\n\\pagebreak\n\nFin.'
  const l = depuisTexte(t)
  assert.deepEqual(l.map((b) => b.t), ['h1', 'p', 'h2', 'ul', 'ol', 'citation', 'trait', 'saut', 'p'])
  assert.deepEqual(l[1].x, [{ x: 'Ce qu’il faut ' }, { x: 'avant', g: 1 }, { x: ' de ' }, { x: 'partir', i: 1 }, { x: ', à 2 * 3 heures.\nDeux lignes.' }])
  assert.deepEqual(l[3].l[1].x, [{ x: 'Site', h: 'https://exemple.fr/a' }])
  assert.equal(texteBrut({ blocs: l }, { signes: true }), t)
  assert.deepEqual(depuisTexte(texteBrut({ blocs: l }, { signes: true })), l)
  assert.ok(!/[*#]/.test(texteBrut({ blocs: l }).replace('2 * 3', '')), 'sans les signes, le texte seul')
  assert.equal(nombreMots({ blocs: depuisTexte('L’eau est-elle à 20 °C ?') }), 5)
})

test('le nom d’un texte est celui qu’on lui donne ; sinon son titre, ou ses premiers mots', () => {
  const de = (t, plus = {}) => normaliser({ blocs: depuisTexte(t), ...plus })
  assert.equal(nomDe(de('')), 'Texte sans titre')
  assert.equal(nomDe(de('Bonjour à tous\n\n# Le titre')), 'Le titre')
  assert.equal(nomDe(de('- premier point\n- deuxième')), 'premier point')
  assert.equal(nomDe(de('Une phrase si longue qu’elle ne tiendrait pas dans la liste des documents, ni ailleurs')), 'Une phrase si longue qu’elle ne tiendrait pas dans la liste…')
  assert.deepEqual(resume(de('# Un\n\ndeux mots', { nom: 'À moi' })), { titre: 'À moi', sousTitre: '3 mots', nomFichier: 'À moi' })
  assert.equal(resume(de('x', { nom: 'A', pdf_nom: 'B' })).nomFichier, 'B')
  assert.match(cssImpression(de('x'), 2), /counter\(page\)/)
  assert.ok(!/counter/.test(cssImpression(de('x'), 1) + cssImpression(de('x', { numeros: false }), 3)), 'une page seule n’a pas de numéro')
})

test('un texte se range, se duplique sous un autre nom, et se retrouve par ses mots', async () => {
  const d = new Dossier(dossierJetable()), b = new Bibliotheque(d, async () => {}), S = normaliser({ nom: 'Notes', pdf_nom: 'Autre', blocs: depuisTexte('Un mot rare : héliotrope.') })
  const { id } = await b.creer('textes', { ...resume(S), donnees: S })
  assert.equal(OUTILS.textes.dossier, 'Textes')
  const [x] = await b.lister()
  assert.deepEqual([x.titre, x.outil, x.recherche.includes('heliotrope')], ['Notes', 'textes', true])
  const copie = await b.dupliquer(id, 'Notes de mai')
  assert.deepEqual([copie.titre, copie.donnees.nom, copie.donnees.pdf_nom, (await b.lister()).length], ['Notes de mai', 'Notes de mai', '', 2])
})

test('une longue liste, ou très enfoncée, ne perd pas une ligne', () => {
  const longue = normaliser({ blocs: [{ t: 'ul', l: Array.from({ length: 5000 }, (_, i) => ({ x: [{ x: `ligne ${i}` }] })) }, ...Array.from({ length: 30000 }, () => ({ t: 'p', x: [{ x: 'a' }] }))] })
  assert.deepEqual([longue.blocs[0].l.length, longue.blocs.length], [5000, 30001])
  // Mille niveaux : les huit premiers restent, les autres suivent au dernier.
  let l = null
  for (let i = 999; i >= 0; i--) l = { t: i % 2 ? 'ol' : 'ul', l: [{ x: [{ x: `niveau ${i}` }], ...(l ? { l } : {}) }] }
  const S = normaliser({ blocs: [l] }), dits = texteBrut(S).match(/niveau \d+/g)
  assert.deepEqual([dits.length, dits[0], dits.at(-1)], [1000, 'niveau 0', 'niveau 999'])
  let n = 0
  for (let b = S.blocs[0]; b; b = b.l[0].l) n++
  assert.equal(n, 8)
  assert.deepEqual(normaliser(S).blocs, S.blocs, 'relu, il ne change plus')
})
