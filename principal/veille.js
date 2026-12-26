// La veille : le dossier peut changer sans passer par l'application (le connecteur de Claude, une copie
// faite à la main, une synchronisation). Les écrans se rafraîchissent alors d'eux-mêmes.

import { watch } from 'node:fs'
import { mkdir } from 'node:fs/promises'

/** `prevenir` reçoit « documents » ou « candidatures ». Renvoie de quoi arrêter. */
export async function veiller({ dossier, bibliotheque, candidatures }, prevenir, { delai = 200 } = {}) {
  const veilles = []
  const surveiller = async (nom, regarder) => {
    await mkdir(dossier.chemin(nom), { recursive: true })
    let minuteur
    const bientot = () => { clearTimeout(minuteur); minuteur = setTimeout(() => regarder().catch(() => {}), delai) }
    try {
      veilles.push(watch(dossier.chemin(nom), bientot).on('error', () => {}))
    } catch { /* pas de veille sur ce disque : les écrans se relisent à la prochaine action */ }
  }
  await bibliotheque.actualiser()
  bibliotheque.dehors = false
  await candidatures.aChange()

  const documents = async () => {
    await bibliotheque.actualiser()
    if (!bibliotheque.dehors) return
    bibliotheque.dehors = false
    prevenir('documents')
  }
  await surveiller('Textes', documents)
  await surveiller('Courriers', documents)
  await surveiller('CV', documents)
  await surveiller('PDF', documents)
  await surveiller('Candidatures', async () => { if (await candidatures.aChange()) prevenir('candidatures') })
  return () => { for (const v of veilles) v.close() }
}
