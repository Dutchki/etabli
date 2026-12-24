// Régénère interface/icone/ : « É. » en Bodoni Moda, blanc sur l'encre, le point en rouge ASALAS.
//   npm run icone   (sous Linux sans écran : xvfb-run -a npm run icone)
// S'exécute dans Electron, qui dessine la page et la photographie à chaque taille.

import { app, BrowserWindow } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const RACINE = resolve(import.meta.dirname, '..')
const SORTIE = join(RACINE, 'interface', 'icone')
const police = readFileSync(join(RACINE, 'interface', 'asalas', 'polices', 'bodoni-moda-latin.woff2')).toString('base64')
const TAILLES = [16, 24, 32, 48, 64, 128, 256, 512]

const page = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: B; src: url(data:font/woff2;base64,${police}); font-weight: 400 900 }
html, body { margin: 0; background: #14181F; overflow: hidden }
svg { display: block; width: 100vw; height: 100vh }
text { font-family: B; font-weight: 800; font-variation-settings: "opsz" 6; fill: #fff; font-size: 420px }
</style><svg viewBox="0 0 512 512"><text id="t" x="0" y="0">É<tspan fill="#FF192B">.</tspan></text></svg>
<script>document.fonts.load('800 420px B').then(() => { const t = document.getElementById('t'), b = t.getBBox()
  const c = document.createElement('canvas').getContext('2d'); c.font = '800 420px B'; const m = c.measureText('É.')
  t.setAttribute('x', (512 - m.actualBoundingBoxRight + m.actualBoundingBoxLeft) / 2); t.setAttribute('y', (512 + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); document.title = 'pret' })</script>`

app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.disableHardwareAcceleration()
// Pas d'attente au premier niveau : Electron n'est prêt qu'une fois ce module chargé.
app.whenReady().then(async () => {
  mkdirSync(SORTIE, { recursive: true })
  const f = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, useContentSize: true, webPreferences: { offscreen: true } })
  await f.loadURL(`data:text/html;base64,${Buffer.from(page).toString('base64')}`)
  while (f.webContents.getTitle() !== 'pret') await new Promise((r) => setTimeout(r, 50))
  await new Promise((r) => setTimeout(r, 300))
  const image = await f.webContents.capturePage()
  for (const t of TAILLES) writeFileSync(join(SORTIE, `${t}.png`), image.resize({ width: t, height: t, quality: 'best' }).toPNG())
  console.log(`icônes : ${TAILLES.join(', ')}`)
  app.exit(0)
})
