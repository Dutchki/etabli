// La petite fenêtre qui remplace prompt(), pour les pages qui s'en servent.
import { appeler } from '../commun/api.js'
import { $, boutons } from '../commun/html.js'

const p = new URLSearchParams(location.search)
const champ = $('[name=valeur]')
$('#texte').textContent = p.get('texte')
champ.value = p.get('defaut') ?? ''
champ.select()
$('form').addEventListener('submit', (e) => { e.preventDefault(); appeler('app.reponse', champ.value) })
boutons(document.body, { annuler: () => appeler('app.reponse', null) })
addEventListener('keydown', (e) => { if (e.key === 'Escape') appeler('app.reponse', null) })
