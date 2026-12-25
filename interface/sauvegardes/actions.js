// « Sauvegarder », d'où qu'on le demande : l'accueil, les Outils.

import { appeler } from '../commun/api.js'
import { message, tenter } from '../commun/dialogue.js'

export const sauvegarder = tenter(async () => {
  message('Sauvegarde en cours…')
  const b = await appeler('sauvegardes.maintenant'), rate = Object.values(b).find((x) => x.erreur)
  message(rate ? rate.erreur : Object.values(b).some((x) => x.fait === 'sauvegardé') ? 'C’est sauvegardé' : 'Rien n’a changé depuis la dernière sauvegarde', ['Voir', () => { location.hash = 'sauvegardes' }])
})
