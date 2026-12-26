// Le menu, caché (touche Alt) : il porte surtout les raccourcis.

import { BrowserWindow, Menu, app } from 'electron'

export function creerMenu(fenetres, coffre) {
  const demander = (evenement) => () => BrowserWindow.getFocusedWindow()?.webContents.send(`etabli:${evenement}`)
  const aller = (ou) => () => fenetres.ouvrirAccueil(ou)
  return Menu.buildFromTemplate([
    {
      label: 'Établi',
      submenu: [
        { label: 'Accueil', accelerator: 'Ctrl+H', click: aller('accueil') },
        { label: 'Rechercher', accelerator: 'Ctrl+K', click: aller('recherche') },
        { type: 'separator' },
        { label: 'Nouveau texte', accelerator: 'Ctrl+T', click: () => fenetres.ouvrirDocument('textes', { nouveau: 1 }) },
        { label: 'Nouveau courrier', accelerator: 'Ctrl+N', click: () => fenetres.ouvrirDocument('courriers', { nouveau: 1 }) },
        { label: 'Nouveau PDF', accelerator: 'Ctrl+Shift+N', click: () => fenetres.ouvrirDocument('pdf', { nouveau: 1 }) },
        { type: 'separator' },
        { label: 'Enregistrer en PDF', accelerator: 'Ctrl+S', click: demander('pdf') },
        { label: 'Enregistrer sous', accelerator: 'Ctrl+Shift+S', click: demander('enregistrer-sous') },
        { label: 'Imprimer', accelerator: 'Ctrl+P', click: demander('imprimer') },
        { type: 'separator' },
        { label: 'Ouvrir le coffre', accelerator: 'Ctrl+Shift+K', click: () => coffre.ouvrir() },
        { label: 'Verrouiller le coffre', accelerator: 'Ctrl+L', click: () => coffre.verrouiller() },
        { type: 'separator' },
        { label: 'Fermer la fenêtre', accelerator: 'Ctrl+W', role: 'close' },
        { label: 'Quitter', accelerator: 'Ctrl+Q', click: () => app.quit() },
      ],
    },
    {
      label: 'Édition',
      submenu: [
        { label: 'Annuler', role: 'undo' }, { label: 'Rétablir', role: 'redo' }, { type: 'separator' },
        { label: 'Couper', role: 'cut' }, { label: 'Copier', role: 'copy' }, { label: 'Coller', role: 'paste' },
        { label: 'Coller sans la mise en forme', role: 'pasteAndMatchStyle' }, { label: 'Tout sélectionner', role: 'selectAll' },
      ],
    },
    {
      label: 'Affichage',
      submenu: [
        { label: 'Agrandir', role: 'zoomIn', accelerator: 'Ctrl+=' }, { label: 'Agrandir', role: 'zoomIn', accelerator: 'Ctrl+Plus', visible: false },
        { label: 'Réduire', role: 'zoomOut' }, { label: 'Taille normale', role: 'resetZoom' },
        { type: 'separator' }, { label: 'Plein écran', role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ label: 'Outils de développement', role: 'toggleDevTools' }]),
      ],
    },
  ])
}
