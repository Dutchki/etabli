// La barre d'une page : son nom, ce qui vient d'être rangé, le PDF.

import { appeler, sur } from '../commun/api.js'
import { $, boutons } from '../commun/html.js'

const id = new URLSearchParams(location.search).get('id')
const etat = $('#etat'), voir = $('#voir')
let dernier = null, minuteur

const dire = (texte, fichier = null) => {
  etat.textContent = texte
  dernier = fichier
  voir.hidden = !fichier
  clearTimeout(minuteur)
  minuteur = setTimeout(() => { etat.textContent = ''; voir.hidden = true }, 20000)
}
const tenter = (action) => async () => { try { await action() } catch (e) { dire(e.message) } }

async function nommer() {
  const p = await appeler('pages.lire', id)
  $('#titre').textContent = p.titre
  document.title = `${p.titre} · Établi`
  return p
}
nommer().catch((e) => dire(e.message))
sur('pages', () => nommer().catch(() => {}))
sur('fichier', async ({ nom }) => { const p = await nommer(); dire(`Rangé dans Fichiers : ${nom}`, `${p.groupe}/${nom}`) })
const pdf = tenter(async () => { dire('PDF en cours…'); await appeler('pages.pdf', id) })
sur('pdf', pdf)
boutons(document.body, {
  accueil: () => appeler('app.accueil', 'pages'),
  recharger: tenter(() => appeler('pages.recharger', id)),
  voir: tenter(() => appeler('fichiers.ouvrir', dernier)),
  pdf,
})
