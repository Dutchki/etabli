import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { ancienCV, ancienSuivi, courrier, dossierJetable, page, pdf, versionCV } from '../exemples.mjs'
import { lancer } from './lancer.mjs'

// Un dossier personnel comme un vrai : Téléchargements, Bureau, Documents, et beaucoup de choses sans rapport.
const maison = dossierJetable('maison')
const poser = (chemin, contenu) => { const c = join(maison, chemin); mkdirSync(resolve(c, '..'), { recursive: true }); writeFileSync(c, contenu) }
poser('.config/user-dirs.dirs', 'XDG_DESKTOP_DIR="$HOME/Bureau"\nXDG_DOWNLOAD_DIR="$HOME/Téléchargements"\nXDG_DOCUMENTS_DIR="$HOME/Documents"\n')
poser('Bureau/CV.html', ancienCV([versionCV('a', 'Stage')], 9000))
poser('Téléchargements/CV(1).html', ancienCV([versionCV('a', 'Stage', 'stage', { profil: 'Un texte plus ancien.' })], 1000))
poser('Téléchargements/suivi.html', ancienSuivi())
poser('Téléchargements/lettres/Lettre.json', JSON.stringify(courrier()))
poser('Téléchargements/lettres/Lettre_Fabrique.pdf', pdf())
poser('Téléchargements/facture.pdf', pdf('privé'))
poser('Téléchargements/outil.html', page())
poser('Téléchargements/reglages.json', '{"a":1}')
poser('Documents/projet/.git/HEAD', 'ref')
poser('Documents/projet/index.html', page('Un site en cours'))
poser('Documents/.caché/x.html', page('Caché'))

test('chercher trouve les outils, et laisse le reste tranquille', async () => {
  const avant = process.env.HOME
  Object.assign(process.env, { HOME: maison, XDG_CONFIG_HOME: join(maison, '.config') })
  const e = await lancer()
  Object.assign(process.env, { HOME: avant })
  delete process.env.XDG_CONFIG_HOME
  try {
    await e.aller('importer')
    await e.accueil.click('[data-faire=chercher]')
    await e.accueil.waitForSelector('.im-pied')
    const lignes = await e.accueil.$$eval('.im-liste label', (l) => l.map((x) => [x.querySelector('.et-genre').textContent, x.querySelector('input').checked]))
    assert.deepEqual(lignes, [['Candidatures', true], ['CV', true], ['Courrier', true], ['Page HTML', false], ['PDF', true], ['CV', false]], 'les pages se cochent à la main ; l’ancien CV reste décoché')
    const tout = await e.accueil.textContent('#suite')
    for (const x of ['facture', 'reglages.json', 'Un site en cours', 'Caché']) assert.ok(!tout.includes(x), x)
    assert.match(tout, /~\/Téléchargements\/suivi\.html/)
    assert.deepEqual(e.erreurs, [])
  } finally { await e.fermer() }
})

test('« Ouvrir avec Établi » quand il est déjà ouvert : le fichier arrive dans l’import', async () => {
  const e = await lancer()
  try {
    const binaire = process.env.ETABLI_BINAIRE || createRequire(import.meta.url)('electron')
    const fichier = join(maison, 'Téléchargements', 'outil.html')
    assert.ok(existsSync(fichier))
    const args = [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), ...(process.env.ETABLI_BINAIRE ? [] : [resolve(import.meta.dirname, '..', '..')]), fichier]
    const autre = spawn(binaire, args, { env: { ...process.env, ETABLI_DOSSIER: e.dossier, ETABLI_CONFIG: e.config }, stdio: 'ignore' })
    await new Promise((ok) => { autre.on('exit', ok) })
    await e.accueil.waitForSelector('.im-liste label:has-text("Petit outil : essai")')
    assert.equal(await e.accueil.locator('.im-liste input:checked').count(), 1)
  } finally { await e.fermer() }
})
