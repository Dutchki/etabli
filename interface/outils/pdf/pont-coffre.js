// Dans la fenêtre du coffre, l'atelier PDF vit dans un cadre isolé : il n'a ni le pont d'Établi, ni celui du coffre. Ce script lui en
// donne un de la même forme, qui ne mène qu'à la fenêtre qui l'entoure : elle répond à quelques demandes, et à rien d'autre
// (interface/coffre/atelier.js). Dans une fenêtre d'Établi, le vrai pont est déjà là : ce script ne fait rien.
if (!window.etabli) {
  const COFFRE = 'etabli://coffre', attente = new Map(), ecoutes = new Map()
  let numero = 0
  addEventListener('message', ({ origin, source, data }) => {
    if (origin !== COFFRE || source !== parent) return
    if (data.sorte === 'reponse') { attente.get(data.n)?.(data.reponse); attente.delete(data.n) }
    if (data.sorte === 'evenement') for (const a of ecoutes.get(data.quoi) ?? []) a(data.donnees)
  })
  window.etabli = {
    depart: { coffre: true, nuit: new URLSearchParams(location.search).has('nuit') },
    appeler: (action, ...donnees) => new Promise((ok) => { attente.set(++numero, ok); parent.postMessage({ sorte: 'demande', n: numero, action, donnees }, COFFRE) }),
    sur: (evenement, action) => { if (!ecoutes.has(evenement)) ecoutes.set(evenement, new Set()); ecoutes.get(evenement).add(action); return () => ecoutes.get(evenement).delete(action) },
    chemins: () => [],
  }
  document.documentElement.dataset.coffre = 'oui'
}
