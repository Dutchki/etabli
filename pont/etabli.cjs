// Le pont entre l'interface et le reste : une seule porte, et rien d'autre de Node ni d'Electron.
const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('etabli', {
  depart: ipcRenderer.sendSync('etabli:depart'),
  appeler: (action, ...arguments_) => ipcRenderer.invoke('etabli', action, ...arguments_),
  sur: (evenement, action) => {
    const recevoir = (_e, donnees) => action(donnees)
    ipcRenderer.on(`etabli:${evenement}`, recevoir)
    return () => ipcRenderer.removeListener(`etabli:${evenement}`, recevoir)
  },
  chemins: (fichiers) => Array.from(fichiers, (f) => webUtils.getPathForFile(f)).filter(Boolean),
})
