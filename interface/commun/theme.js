// Le thème, posé avant le premier affichage : la page ne clignote pas.
document.documentElement.dataset.theme = window.etabli.depart.nuit ? 'nuit' : 'jour'
window.etabli.sur('theme', (nuit) => { document.documentElement.dataset.theme = nuit ? 'nuit' : 'jour' })
