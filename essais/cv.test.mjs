import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MODELES, POLICES, THEMES, normaliser, nouveauCV, squelette, telInternational } from '../interface/outils/cv/donnees.js'
import { poserCV } from '../interface/outils/cv/etat.js'
import { comblerTrou, duree, ecrireMois, lireMois, lirePeriode, trierParDate, verifier } from '../interface/outils/cv/parcours.js'
import { encoder } from '../interface/outils/cv/qr.js'
import { adresseDe, rendre, texteBrut } from '../interface/outils/cv/rendu.js'
import { resume } from '../interface/outils/cv/resume.js'
import { FICHE, cv } from './exemples.mjs'

const AUJ = 2026 * 12 + 11

test('un CV enregistré se relit sans rien perdre, et deux fois pareil', () => {
  for (const { base } of MODELES) {
    const c = cv(base), n = normaliser(c, base)
    assert.deepEqual(normaliser(n, base), n, base)
    assert.equal(n.profil, c.profil)
    assert.equal(n.exp[0].poste, 'Vendeuse')
    assert.equal(n.sections.length, squelette(base).sections.length)
  }
})

test('un CV incomplet ou abîmé retrouve une forme, sans texte inventé', () => {
  const n = normaliser({ ident: { nom: 'X' }, theme: 'inconnu', font: 'Comic', density: 99, sections: [{ key: 'profil', on: false }, { key: 'faux' }], zones: { side: { size: 9999 } } }, 'it')
  assert.equal(n.theme, 'colonne')
  assert.ok(POLICES.some(([p]) => p === n.font))
  assert.equal(n.density, 5)
  assert.equal(n.zones.side.size, 125)
  assert.deepEqual([n.sections[0].key, n.sections[0].on], ['profil', false])
  assert.ok(!JSON.stringify(n).includes('['.concat('Poste')), 'aucun exemple à compléter')
  assert.deepEqual(n.exp, [])
})

test('un nouveau CV reprend la fiche ; le reste est entre crochets', () => {
  const c = nouveauCV('stage', FICHE)
  assert.deepEqual([c.ident.prenom, c.contact.email, c.contact.ville], ['Camille', 'camille@exemple.fr', 'Lyon'])
  assert.equal(nouveauCV('canada', FICHE).contact.tel, '+33 6 39 98 00 01')
  poserCV(nouveauCV('stage', {}), 'stage')
  assert.ok(rendre().aCompleter > 5)
})

test('les quatre mises en page portent tout le contenu', () => {
  for (const [theme] of THEMES) for (const cols of [1, 2]) {
    poserCV(normaliser(cv('stage', { theme, cols }), 'stage'), 'stage')
    const { html } = rendre()
    for (const x of ['Camille', 'Vendeuse', 'Baccalauréat', 'TCP/IP', 'Un petit serveur', 'Français', 'mailto:camille@exemple.fr']) assert.ok(html.includes(x), `${theme} ${cols} : ${x}`)
  }
})

test('ce qui est tapé ne devient jamais du HTML', () => {
  const c = cv('stage', { profil: '<img src=x onerror=1>', interets: '<script>' })
  c.ident.nom = '"><b>'
  c.contact.site = 'https://exemple.fr/"onmouseover="x'
  c.photo = { src: '"><script>', shape: '"x', zoom: '1"', x: 1, y: 1 }
  poserCV(normaliser(c, 'stage'), 'stage')
  assert.ok(!/<img src=x|<script|"onmouseover="|"x"/.test(rendre().html))
})

test('au Canada : ni photo, ni QR code', () => {
  const c = cv('canada')
  c.photo.src = 'data:image/png;base64,AAAA'
  c.contact.site = 'exemple.fr'
  poserCV(normaliser(c, 'canada'), 'canada')
  assert.ok(!/class="ph|class="qr/.test(rendre().html))
})

test('les liens du CV s’ouvrent', () => {
  assert.equal(adresseDe('tel', '06 39 98 00 01'), 'tel:+33639980001')
  assert.equal(adresseDe('site', 'exemple.fr/moi'), 'https://exemple.fr/moi')
  assert.equal(adresseDe('site', 'pas un site'), '')
  assert.equal(adresseDe('email', 'camille@'), '')
  assert.equal(telInternational('06.39.98.00.01'), '+33 6 39 98 00 01')
})

test('le QR code a la bonne taille, et ses trois repères', () => {
  const q = encoder('https://exemple.fr')
  assert.equal(q.size, 25)
  const repere = (x, y) => Array.from({ length: 7 }, (_, i) => q.modules[y][x + i]).every(Boolean) && q.modules[y + 3][x + 3]
  assert.ok(repere(0, 0) && repere(18, 0) && repere(0, 18))
  assert.equal(encoder('x'.repeat(4000)), null, 'trop long : rien, plutôt qu’un code faux')
})

test('les dates du parcours se lisent comme on les écrit', () => {
  const p = (t) => { const x = lirePeriode(t, AUJ); return x.erreur ?? `${ecrireMois(x.debut)}-${ecrireMois(x.fin)}${x.doute && ` ${x.doute}`}` }
  assert.equal(p('09/2022 – 10/2026'), '09/2022-10/2026')
  assert.equal(p('sept. 2022 – aujourd’hui'), '09/2022-12/2026')
  assert.equal(p('depuis mars 2023'), '03/2023-12/2026')
  assert.equal(p('2020 – 2022'), '01/2020-12/2022 annee')
  assert.equal(p('12/2022 – 01/2022'), 'ordre')
  assert.equal(p('[dates]'), 'crochets')
  assert.equal(p('13/2022 – 01/2023'), 'illisible')
  assert.deepEqual(lireMois('06/2020'), { mois: 2020 * 12 + 5 })
  assert.equal(duree(27), '2 ans et 3 mois')
})

test('les trous du parcours sont trouvés, puis comblés', () => {
  const c = normaliser({ ...cv('canada'), pvt: { debut: '09/2019' } }, 'canada')
  let v = verifier(c, AUJ)
  assert.deepEqual(v.trous.map((t) => [ecrireMois(t.debut), ecrireMois(t.fin)]), [['09/2024', '12/2026']])
  comblerTrou(c.autres, v.trous[0].debut, v.trous[0].fin)
  v = verifier(c, AUJ)
  assert.deepEqual(v.trous, [])
  assert.equal(v.infos[0].dit, 'intitulé, ville, pays à compléter')
  assert.deepEqual(trierParDate([{ dates: '2020' }, { dates: '' }, { dates: '2024' }], AUJ).map((x) => x.dates), ['2024', '2020', ''])
})

test('le nom du fichier et le texte brut', () => {
  assert.equal(resume('PVT Canada (EIC)', cv()).nomFichier, 'CV_Camille_MARTIN_PVT_Canada_EIC')
  poserCV(normaliser(cv(), 'stage'), 'stage')
  assert.match(texteBrut(), /^Camille MARTIN\nTechnicienne en formation[\s\S]*EXPÉRIENCE PROFESSIONNELLE\nVendeuse — Librairie des Brotteaux, Lyon, France \(09\/2022 – 08\/2024\)\n- Conseil aux clients/)
})
