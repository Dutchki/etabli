// Le pont de la fenêtre du coffre : une ligne directe avec le gardien, et quelques demandes au processus principal.
const { contextBridge, ipcRenderer, webUtils } = require('electron')

const depart = ipcRenderer.sendSync('coffre:depart')
let ligne = null, numero = 0, relie
const evenements = []
const pret = new Promise((ok) => { relie = ok }), attente = new Map()
ipcRenderer.once('coffre:port', (e, infos) => {
  ligne = e.ports[0]
  ligne.onmessage = ({ data }) => {
    if ('evenement' in data) { for (const a of evenements) a(data.evenement); return }
    const a = attente.get(data.id)
    if (!a) return
    if ('etape' in data) return a.dire?.(data.etape)
    attente.delete(data.id)
    a.repondre('erreur' in data ? { erreur: data.erreur, code: data.code } : { valeur: data.valeur })
  }
  relie(infos)
})

contextBridge.exposeInMainWorld('etabli', {
  depart,
  // Le thème, et les raccourcis du menu, pour l'atelier PDF.
  sur: (evenement, action) => { if (['theme', 'pdf', 'imprimer', 'enregistrer-sous'].includes(evenement)) ipcRenderer.on(`etabli:${evenement}`, (_e, donnees) => action(donnees)) },
})
contextBridge.exposeInMainWorld('coffre', {
  /** Attend la ligne ; rend le délai de verrouillage et la raison du dernier. */
  pret: () => pret,
  /** Au gardien. `dire` reçoit où il en est. */
  gardien: async (action, donnees = [], dire = null) => { await pret; return new Promise((repondre) => { attente.set(++numero, { repondre, dire }); ligne.postMessage({ id: numero, action, donnees }) }) },
  /** Au processus principal. */
  demander: (action, ...donnees) => ipcRenderer.invoke('coffre', action, ...donnees),
  chemins: (fichiers) => Array.from(fichiers, (f) => webUtils.getPathForFile(f)).filter(Boolean),
  /** Le coffre va se verrouiller : `action` enregistre ce qui reste, puis il se verrouille. */
  avant: (action) => { ipcRenderer.on('coffre:avant', async () => { let pages = 0; try { pages = await action() } finally { ipcRenderer.invoke('coffre', 'sauve', +pages || 0) } }) },
  surMessage: (action) => { ipcRenderer.on('coffre:dire', (_e, texte) => action(texte)) },
  /** Le gardien annonce quelque chose : une preuve de date arrivée. */
  surEvenement: (action) => { evenements.push(action) },
  /** Le reste d'Établi propose quelque chose (fenetre.js, `proposer`). */
  surProposition: (action) => { ipcRenderer.on('coffre:proposition', () => action()) },
  /** Une page qui arrive du scanner, par morceaux. Rend de quoi ne plus écouter. */
  surNumerisation: (action) => { const recevoir = (_e, x) => action(x); ipcRenderer.on('coffre:numerisation', recevoir); return () => ipcRenderer.removeListener('coffre:numerisation', recevoir) },
})
