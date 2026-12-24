// Refait docs/apercu.png et docs/courrier.png : les images du README et du site, avec des données inventées.
//   npm run apercu   (sans écran : xvfb-run -a -s "-screen 0 1600x1000x24" npm run apercu)

import { join, resolve } from 'node:path'
import { FICHE, courrier, cv, fiche, page } from '../essais/exemples.mjs'
import { lancer } from '../essais/parcours/lancer.mjs'
import { iso, plusJours } from '../interface/outils/candidatures/modele.js'
import { resume as resumeCourrier } from '../interface/outils/courriers/resume.js'
import { resume as resumeCV } from '../interface/outils/cv/resume.js'
import { writeFileSync } from 'node:fs'
import { dossierJetable } from '../essais/exemples.mjs'

const DOCS = resolve(import.meta.dirname, '..', 'docs')
const auj = iso(new Date()), jour = (n) => plusJours(auj, n)
const e = await lancer()
await e.appeler('app.theme', 'jour')
await e.appeler('fiche.ecrire', FICHE)
await e.appeler('candidatures.ecrire', {
  recherche: { titre: 'Recherche de stage', precision: 'Six semaines au printemps' },
  candidatures: [
    fiche('a', 'Atelier des Pentes', { statut: 'echange', prochaine: { date: auj, texte: 'Appeler Jeanne Durand à 10h00' } }),
    fiche('b', 'Fabrique du Rhône', { prochaine: { date: jour(2), texte: 'Appel de relance' } }),
    fiche('c', 'Studio Vaise', { prochaine: { date: jour(5), texte: 'Envoyer le portfolio' } }),
    fiche('d', 'Musée imaginaire', { statut: 'piste', prochaine: { date: jour(8), texte: 'Trouver un contact au service technique' } }),
    fiche('e', 'Imprimerie du Parc', { prochaine: { date: jour(12), texte: 'Appel de relance' } }),
  ],
})
const pages = dossierJetable('pages')
for (const [nom, titre] of [['quiz.html', 'Quiz de réseaux']]) {
  writeFileSync(join(pages, nom), page(titre))
  await e.appeler('pages.ajouter', join(pages, nom))
}
const poser = (o, d, plus = {}) => e.appeler('documents.creer', o, { ...d, ...plus })
await poser('cv', { ...resumeCV('Emploi', cv('it')), donnees: { nom: 'Emploi', base: 'it', cv: cv('it') } })
await poser('cv', { ...resumeCV('Stage', cv()), donnees: { nom: 'Stage', base: 'stage', cv: cv() } })
for (const org of ['Imprimerie du Parc', 'Studio Vaise', 'Fabrique du Rhône']) { const S = courrier({ dst_org: org, date: auj }); await poser('courriers', { ...resumeCourrier(S), donnees: S }) }
const { id } = await poser('courriers', { ...resumeCourrier(courrier({ dst_org: 'Atelier des Pentes', date: auj })), donnees: courrier({ dst_org: 'Atelier des Pentes', date: auj }) }, { candidature: 'a' })

await e.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 860))
await e.aller('candidatures')
await e.aller('accueil')
await e.accueil.waitForTimeout(500)
await e.accueil.screenshot({ path: join(DOCS, 'apercu.png') })
const w = await e.ouvrant(() => e.appeler('documents.ouvrir', 'courriers', { id }))
await e.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 860))
await w.waitForTimeout(700)
await w.screenshot({ path: join(DOCS, 'courrier.png') })
await e.fermer()
console.log('docs/apercu.png et docs/courrier.png')
