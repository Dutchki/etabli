import assert from 'node:assert/strict'
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { Bibliotheque } from '../principal/documents.js'
import { Dossier } from '../principal/dossier.js'
import { resume } from '../interface/outils/courriers/resume.js'
import { courrier, dossierJetable, pdf } from './exemples.mjs'

const neuve = () => {
  const d = new Dossier(dossierJetable()), jetes = []
  return { d, jetes, b: new Bibliotheque(d, async (c) => { jetes.push(c); rmSync(c) }) }
}
const creer = (b, plus = {}) => { const S = courrier(plus); return b.creer('courriers', { ...resume(S), donnees: S }) }

test('un courrier est un fichier à son nom, qui se relit', async () => {
  const { d, b } = neuve()
  const doc = await creer(b)
  assert.deepEqual(readdirSync(d.chemin('Courriers')), ['Lettre de motivation - Camille MARTIN - Fabrique du Rhône.json'])
  const [l] = await b.lister()
  assert.equal(l.titre, 'Fabrique du Rhône')
  assert.equal(l.pdf, null)
  assert.ok(l.recherche.includes('atelier repare'), 'la recherche lit le texte, sans accents')
  assert.equal((await b.lire(doc.id)).donnees.dst_cp, '69100')
})

test('le fichier suit le nom du document ; deux homonymes ne se mélangent pas', async () => {
  const { d, b } = neuve()
  const un = await creer(b), deux = await creer(b)
  assert.equal(readdirSync(d.chemin('Courriers')).length, 2)
  const S = courrier({ dst_org: 'Studio Vaise' })
  await b.ecrire(deux.id, { ...resume(S), donnees: S })
  assert.deepEqual(readdirSync(d.chemin('Courriers')).sort(), ['Lettre de motivation - Camille MARTIN - Fabrique du Rhône.json', 'Lettre de motivation - Camille MARTIN - Studio Vaise.json'])
  await b.ecrire(un.id, { ...resume(courrier()), donnees: courrier() })
  assert.equal(readdirSync(d.chemin('Courriers')).length, 2, 'réenregistrer ne renomme pas')
})

test('chaque PDF est gardé avec son contenu, et on peut y revenir', async () => {
  const { d, b } = neuve()
  const { id } = await creer(b)
  const a = await b.ajouterPdf(id, pdf('un'), 'Lettre')
  const S = courrier({ corps: 'Un autre texte.' })
  await b.ecrire(id, { ...resume(S), donnees: S })
  const c = await b.ajouterPdf(id, pdf('deux'), 'Lettre')
  assert.equal(a.chemin, c.chemin, 'le même document garde le même PDF')
  assert.equal(readFileSync(d.chemin('Courriers', 'Lettre.pdf'), 'latin1').includes('deux'), true)
  const v = await b.versions(id)
  assert.equal(v.length, 2)
  assert.ok(readFileSync(await b.pdf(id, v[1].rang), 'latin1').includes('un'), 'le premier PDF est toujours là')
  const donnees = await b.reprendre(id, v[1].rang)
  assert.ok(donnees.corps.startsWith('Votre atelier'))
  assert.equal((await b.lire(id)).donnees.corps, donnees.corps)
})

test('le PDF d’un autre document n’est jamais écrasé', async () => {
  const { d, b } = neuve()
  const un = await creer(b), deux = await creer(b)
  await b.ajouterPdf(un.id, pdf('un'), 'Lettre')
  const r = await b.ajouterPdf(deux.id, pdf('deux'), 'Lettre')
  assert.equal(r.nom, 'Lettre (2).pdf')
  writeFileSync(d.chemin('Courriers', 'À moi.pdf'), 'x')
  assert.equal((await b.ajouterPdf(un.id, pdf('un'), 'À moi')).nom, 'À moi (2).pdf')
})

test('supprimer met le document et son PDF à la corbeille', async () => {
  const { b, jetes } = neuve()
  const { id } = await creer(b)
  await b.ajouterPdf(id, pdf(), 'Lettre')
  await b.supprimer(id)
  assert.equal(jetes.length, 2)
  assert.deepEqual(await b.lister(), [])
  await assert.rejects(b.lire(id), /plus dans le dossier/)
})

test('un fichier copié à la main devient un autre document ; un fichier abîmé est signalé', async () => {
  const { d, b } = neuve()
  await creer(b)
  const f = readdirSync(d.chemin('Courriers'))[0]
  copyFileSync(d.chemin('Courriers', f), d.chemin('Courriers', 'Copie.json'))
  writeFileSync(d.chemin('Courriers', 'cassé.json'), '{')
  writeFileSync(d.chemin('Courriers', 'autre chose.json'), '{"a":1}')
  const l = await b.lister()
  assert.equal(l.length, 2)
  assert.equal(new Set(l.map((x) => x.id)).size, 2)
  assert.deepEqual(b.abimes.map((x) => x.nom), ['cassé.json'])
})

test('un fichier enlevé pendant qu’on écrit est remis', async () => {
  const { d, b } = neuve()
  const { id } = await creer(b)
  rmSync(d.chemin('Courriers'), { recursive: true })
  await b.ecrire(id, { ...resume(courrier()), donnees: courrier({ corps: 'Toujours là.' }) })
  assert.equal((await b.lire(id)).donnees.corps, 'Toujours là.')
})

test('un fichier enlevé puis relu ailleurs est remis quand même', async () => {
  const { d, b } = neuve()
  const { id } = await creer(b)
  rmSync(d.chemin('Courriers'), { recursive: true })
  assert.deepEqual(await b.lister(), [], 'la liste s’est rafraîchie entre-temps')
  await b.ecrire(id, { ...resume(courrier()), donnees: courrier({ corps: 'Toujours là.' }) })
  assert.equal((await b.lire(id)).donnees.corps, 'Toujours là.')
})

test('un document changé ailleurs n’est pas écrasé', async () => {
  const { d, b } = neuve()
  const { id, modifie } = await creer(b)
  const ailleurs = new Bibliotheque(d, () => {})
  await ailleurs.ecrire(id, { ...resume(courrier({ dst_org: 'Studio Vaise' })), donnees: courrier({ dst_org: 'Studio Vaise' }) })
  const moi = { ...resume(courrier()), donnees: courrier({ objet: 'À moi' }) }
  const { conflit } = await b.ecrire(id, moi, { vu: modifie })
  assert.equal(conflit.donnees.dst_org, 'Studio Vaise')
  assert.equal(readdirSync(d.chemin('Courriers')).length, 1, 'pas de second fichier')
  await b.ecrire(id, moi, { vu: conflit.modifie })
  assert.deepEqual((await b.versions(id)).map((v) => v.nom), ['Changée ailleurs pendant que vous écriviez'])
})

test('dupliquer un CV lui donne son nom', async () => {
  const { d, b } = neuve()
  const c = await b.creer('cv', { titre: 'Stage', nomFichier: 'CV_Camille_MARTIN_Stage', donnees: { nom: 'Stage', base: 'stage', cv: {} } })
  const n = await b.dupliquer(c.id, 'Alternance')
  assert.equal(n.titre, 'Alternance')
  assert.equal(n.donnees.nom, 'Alternance')
  assert.ok(existsSync(join(d.racine, 'CV')))
  assert.equal(readdirSync(d.chemin('CV')).length, 2)
})
