// Ce qu'une page ajoutée reçoit : rien d'Établi, sauf trois aides invisibles.
//   Ses données (localStorage) sont recopiées dans son dossier, et remises si elles manquent.
//   « Imprimer » range un PDF dans le dossier au lieu d'ouvrir la fenêtre d'impression.
//   prompt(), qu'Electron ne connaît pas, ouvre une petite fenêtre.
const { contextBridge, ipcRenderer } = require('electron')

let dernier = ''
const lire = () => JSON.stringify(Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])))
try {
  const gardees = ipcRenderer.sendSync('page:donnees')
  if (gardees && localStorage.length === 0) for (const [k, v] of Object.entries(gardees)) localStorage.setItem(k, v)
  dernier = lire()
} catch { /* stockage refusé : la page vivra sans */ }
const garder = () => {
  try {
    const tout = lire()
    if (tout !== dernier) { dernier = tout; ipcRenderer.send('page:garder', tout) }
  } catch { /* idem */ }
}
setInterval(garder, 3000)
addEventListener('pagehide', garder)
addEventListener('visibilitychange', garder)

contextBridge.executeInMainWorld({
  func: (imprimer, demander) => {
    window.print = () => { imprimer() }
    window.prompt = (texte, defaut) => demander(String(texte ?? ''), String(defaut ?? ''))
  },
  args: [() => ipcRenderer.send('page:imprimer'), (texte, defaut) => ipcRenderer.sendSync('page:demander', texte, defaut)],
})
