import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAUTS, POSTE, aCompleter, adresseDepasse, cssImpression, feuilleDe, normaliser, nouveauCourrier, rendre, styleFeuille, textePolitesse, texteBrut, typoFR, villePostale } from '../interface/outils/courriers/lettre.js'
import { dateFR, nomPdf, phrasesCoupees, recoller, resume } from '../interface/outils/courriers/resume.js'
import { APPELS, MODELES, POLITESSES } from '../interface/outils/courriers/textes.js'
import { courrier } from './exemples.mjs'

test('la typographie française, sans toucher à ce qui est tapé', () => {
  assert.equal(typoFR('Bonjour : "oui" ! L\'heure ; n° 12 ?'), 'Bonjour\u00a0: «\u00a0oui\u00a0»\u202f! L’heure\u202f; n°\u00a012\u202f?')
  assert.equal(typoFR(typoFR('Quoi ? « Rien » : voilà !')), typoFR('Quoi ? « Rien » : voilà !'), 'deux fois ne change rien')
  assert.equal(typoFR('https://exemple.fr'), 'https://exemple.fr')
})

test('la dernière ligne de l’adresse suit la norme postale', () => {
  assert.equal(villePostale('Saint-Étienne'), 'SAINT-ETIENNE')
  assert.match(rendre(normaliser(courrier())).html, /69100 VILLEURBANNE/)
  assert.match(rendre(normaliser(courrier({ envoi: 'pdf' }))).html, /69100 Villeurbanne/)
})

test('l’adresse, les plis et les marges sont aux bons millimètres', () => {
  const { html, lignesAdresse } = rendre(normaliser(courrier({ mx: 20, mt: 25 })))
  assert.match(html, /class="dest win" style="left:90mm;top:27mm/, '110 et 52 mm depuis le coin de la feuille')
  assert.equal([...html.matchAll(/class="fold"/g)].length, 4)
  assert.ok(html.includes(`top:${POSTE.pli1 - 25}mm`) && html.includes(`top:${POSTE.pli2 - 25}mm`))
  assert.equal(lignesAdresse, 5)
  assert.ok(!rendre(normaliser(courrier({ envoi: 'pdf' }))).html.includes('fold'), 'sans pliage, sans repère')
  assert.equal(cssImpression({ mt: 25, mb: 20, mx: 20 }), '@media print{@page{size:A4;margin:25mm 0 20mm 0}#sheet{padding:0 20mm !important}}')
})

test('ce qui est tapé ne devient jamais du HTML', () => {
  const { html } = rendre(normaliser(courrier({ corps: '<img src=x onerror=alert(1)>', dst_org: '<b>', objet: '"><script>', exp_mail: '<i>' })))
  assert.ok(!/<img|<script|<i>/.test(html))
})

test('les formules gardent leur rang : les courriers enregistrés les désignent ainsi', () => {
  assert.equal(APPELS[2], 'Monsieur,')
  assert.equal(APPELS[12], 'Docteur,')
  assert.ok(POLITESSES[0].startsWith('Je vous prie d’agréer') && POLITESSES[9].startsWith('Je me tiens à votre disposition') && POLITESSES[10].startsWith('Dans l’espoir'))
  assert.equal(textePolitesse(normaliser(courrier())), 'Veuillez agréer, Madame, mes salutations distinguées.')
  assert.equal(textePolitesse(normaliser(courrier({ appel_idx: 'custom', appel_custom: 'Chère Jeanne,', pol_idx: 'custom', pol_custom: 'Bien à vous, {appel}.' }))), 'Bien à vous, Chère Jeanne.')
})

test('les modèles se complètent, et rien n’y est personnel', () => {
  for (const x of MODELES) {
    assert.ok(POLITESSES[x.politesse], x.nom)
    assert.ok(aCompleter({ ...DEFAUTS, objet: x.objet, corps: x.corps }).length > 0, x.nom)
  }
})

test('le nom du PDF, la date et le résumé', () => {
  assert.equal(nomPdf(courrier()), 'Lettre de motivation - Camille MARTIN - Fabrique du Rhône')
  assert.equal(nomPdf(courrier({ pdf_nom: 'Mon nom' })), 'Mon nom')
  assert.equal(nomPdf(courrier({ kind: 'courrier', objet: 'Résiliation' })), 'Courrier - Camille MARTIN - Fabrique du Rhône')
  assert.equal(dateFR('2027-03-01'), '1er mars 2027')
  assert.deepEqual(resume(courrier()).titre, 'Fabrique du Rhône')
})

test('une phrase coupée par un copier-coller se recolle, un paragraphe reste', () => {
  const t = 'Je range l’atelier\nchaque soir.\n\nDeuxième paragraphe :\n– un point\n– un autre'
  assert.equal(phrasesCoupees(t), 1)
  assert.equal(recoller(t), 'Je range l’atelier chaque soir.\n\nDeuxième paragraphe :\n– un point\n– un autre')
})

test('le texte brut, dans l’ordre d’une lettre', () => {
  const t = texteBrut(normaliser(courrier()))
  const ordre = ['Camille MARTIN', 'Madame Jeanne DURAND', 'Lyon, le 5 décembre 2026', 'Objet : Demande de stage', 'Madame,', 'Votre atelier', 'Veuillez agréer'].map((x) => t.indexOf(x))
  assert.deepEqual(ordre, [...ordre].sort((a, b) => a - b))
  assert.ok(ordre.every((i) => i >= 0))
})

test('une adresse de cinq lignes tient dans la fenêtre ; de six, seulement si on la remonte', () => {
  const S = normaliser(courrier())
  assert.deepEqual([adresseDepasse(S, 5), adresseDepasse(S, 6), adresseDepasse({ ...S, win_y: 50 }, 6), adresseDepasse({ ...S, envoi: 'pdf' }, 9)], [false, true, false, false])
})

test('ce qu’un fichier reçu met à la place d’un nombre, d’un mot ou d’une police n’entre pas dans la feuille', () => {
  const PIEGE = '20mm"><img src=x onerror=alert(1)><i style="', CSS = 'serif;position:fixed;inset:0;background:red'
  const S = normaliser(courrier({ ...Object.fromEntries(['win_x', 'win_y', 'sig_space', 'fs', 'lh', 'dx', 'mt', 'mb', 'mx'].map((k) => [k, PIEGE])), envoi: PIEGE, datepos: PIEGE, font: CSS, pj: [PIEGE, 3, null, {}], dst_org: { x: 1 }, corps: 12, appel_idx: 'constructor', pol_idx: -1 }))
  const { html } = rendre(S), feuille = feuilleDe(S)
  for (const t of [html, feuille, cssImpression(S), JSON.stringify(styleFeuille(S))]) { assert.ok(!t.includes('<img') && !t.includes('position:fixed') && !t.includes('onerror=alert(1)><')); assert.ok(!t.includes('NaN') && !t.includes('undefined')) }
  assert.deepEqual([S.mx, S.mt, S.font, S.envoi, S.appel_idx, S.pol_idx, S.dst_org, S.corps, S.pj.length], [20, 20, DEFAUTS.font, 'fenetre', 0, 0, '', '12', 4])
  // Ce qui est hors des curseurs, mais possible, reste ; ce qui ne l'est pas s'arrête au bord.
  assert.deepEqual([normaliser({ mx: 12, fs: '10.5' }).mx, normaliser({ mx: 12, fs: '10.5' }).fs, normaliser({ mt: 1e9 }).mt, normaliser({ mt: -5 }).mt], [12, 10.5, 120, 0])
  for (const x of [null, undefined, 3, 'texte', []]) assert.deepEqual(normaliser(x), DEFAUTS)
  // Les habitudes du dernier courrier passent par le même filtre.
  assert.equal(nouveauCourrier({ fiche: {}, dernier: { mx: PIEGE, win_x: PIEGE, font: CSS }, date: '2026-01-01' }).font, DEFAUTS.font)
})
