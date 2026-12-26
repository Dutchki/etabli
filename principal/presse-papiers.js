// Le presse-papiers, pour ce qui ne doit pas y rester : un mot de passe. Il est marqué comme un secret, pour que l'historique du
// bureau (celui de KDE, ceux qui suivent la même convention) ne le retienne pas, et il en part au bout de trente secondes, ou dès
// qu'on verrouille. Établi ne s'arrête pas avant : GNOME retient ce qui y est quand un programme finit, et ne l'effacerait jamais.
//
// GNOME, sous Wayland, va plus loin : il garde sa propre copie de tout texte, et la remet dès que le presse-papiers est vide. On n'en
// vient à bout qu'en y mettant autre chose, une espace ; et seul le programme qui a la main en a le droit (`couvrir`).

import { BrowserWindow, ClipboardItem, app, clipboard, powerMonitor } from 'electron'
import { createHash } from 'node:crypto'

export const DELAI = 30 * 1000
// La convention de KDE, que suivent KeePassXC, Firefox et d'autres : https://phabricator.kde.org/D12539
const MARQUE = 'electron application/osclipboard;format="x-kde-passwordManagerHint"'
const REMET = !!process.env.WAYLAND_DISPLAY && /gnome/i.test(process.env.XDG_CURRENT_DESKTOP ?? '')
const empreinte = (t) => createHash('sha256').update(t).digest('hex'), pause = (ms) => new Promise((ok) => { setTimeout(ok, ms) })
let notre = null, minuteur = null, enCours = null // `notre` : l'empreinte de ce qu'on y a mis, et non ce texte : il n'a pas à rester ici
const attendent = []
const lacher = () => { notre = null; for (const f of attendent.splice(0)) f() }

/** `secret` : à effacer. Le reste (un identifiant, une adresse) y reste, comme toute copie. */
export async function copier(texte, { secret = false } = {}) {
  await enCours
  if (!secret) await clipboard.writeText(texte)
  clearTimeout(minuteur)
  if (!secret) return lacher()
  notre = empreinte(texte)
  minuteur = setTimeout(() => { effacer({ calme: true }).catch(() => {}) }, DELAI)
  await clipboard.write([new ClipboardItem({ 'text/plain': new Blob([texte], { type: 'text/plain' }), [MARQUE]: new Blob(['secret']) })])
}
/** Vide le presse-papiers si c'est encore ce secret qui y est. Ce qu'on a copié depuis n'est pas touché. `calme` : cela peut attendre qu'on cesse de taper. */
export const effacer = (options) => (enCours ??= vider(options).finally(() => { enCours = null }))
async function vider({ calme = false } = {}) {
  clearTimeout(minuteur)
  minuteur = null
  if (!notre) return
  const dedans = await clipboard.readText().catch(() => null) // illisible : dans le doute, on vide
  if (dedans === null || empreinte(dedans) === notre) {
    if (!REMET) clipboard.clear()
    else if (!await couvrir(calme)) return // l'écran est verrouillé, sans doute : à la prochaine fenêtre d'Établi
  }
  lacher()
}
/** Une espace à la place. Une fenêtre d'Établi a la main ; sinon, une fenêtre d'un pixel la prend un instant, puis la rend. */
async function couvrir(calme) {
  for (let i = 0; calme && i < 20 && !BrowserWindow.getFocusedWindow() && powerMonitor.getSystemIdleTime() < 2; i++) await pause(500)
  if (BrowserWindow.getFocusedWindow()) { await clipboard.writeText(' '); return true }
  const f = new BrowserWindow({ width: 1, height: 1, frame: false, transparent: true, skipTaskbar: true, show: false, title: 'Établi' })
  try {
    const main = new Promise((ok) => { f.once('focus', () => ok(true)); setTimeout(() => ok(false), 1500) })
    f.loadURL('about:blank').catch(() => {})
    f.show()
    if (!await main) return false
    await clipboard.writeText(' ')
    await pause(80) // le bureau en prend sa copie
    return true
  } finally { f.destroy() }
}
if (REMET) {
  const encore = () => { if (notre && !minuteur) effacer().catch(() => {}) }
  app.on('browser-window-focus', encore)
  app.whenReady().then(() => powerMonitor.on('unlock-screen', encore))
}
/** Y a-t-il encore un secret à effacer ? */
export const reste = () => !!notre
/** Attend qu'il n'y en ait plus : trente secondes au plus. */
export const vide = () => (notre ? new Promise((ok) => { attendent.push(ok) }) : Promise.resolve())
