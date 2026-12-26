// Ce qui est branché à l'ordinateur et peut ouvrir le coffre : des clés USB, des clés de sécurité (FIDO2 : YubiKey et les autres).
// Lu dans /proc et /sys, comme le système le tient : rien n'est demandé aux appareils, et regarder chaque seconde ne coûte rien.
// Ce qui est sur une clé USB, un programme à part va le lire ou l'écrire : elle a pu passer dans n'importe quelles mains, ou s'user.
// À une clé de sécurité, on parle par les outils de Debian (paquet fido2-tools) : son code leur est tapé, jamais écrit ni passé en argument.

import { spawn } from 'node:child_process'
import { access, constants, lstat, readFile, readdir, realpath } from 'node:fs/promises'
import { basename, join } from 'node:path'

const dire = (message, code, plus = {}) => Object.assign(new Error(message), { code, ...plus })
/** /proc/self/mountinfo écrit un espace « \040 ». */
const lisible = (t) => t.replace(/\\([0-7]{3})/g, (_, n) => String.fromCharCode(parseInt(n, 8)))
const enTexte = (c) => readFile(c, 'utf8').then((t) => t.trim(), () => '')
/** « Usage Page (0xF1D0) » : ce qu'une clé de sécurité dit d'elle, dans la description que le système en garde. */
const FIDO = Buffer.from([0x06, 0xd0, 0xf1])
/**
 * Lance un programme qui s'arrête avec nous, dans un groupe à lui. S'il ne peut pas être lancé, `rate` est appelé, quelle que soit la façon
 * dont Node le dit : une erreur tout de suite, ou un peu plus tard, sans même avoir ouvert de quoi lui parler ; null, alors.
 */
const RELAIS = '/usr/bin/setpriv'
function relayer(programme, arguments_, rate, avant = '') {
  let p
  try { p = spawn(RELAIS, ['--pdeathsig', 'KILL', '--', programme, ...arguments_], { stdio: 'pipe', detached: true, env: { LC_ALL: 'C', PATH: `${avant && `${avant}:`}/usr/bin:/bin` } }) } catch (e) { rate(e); return null }
  p.on('error', rate)
  if (!p.stdin) return null
  p.stdin.on('error', () => {}) // il a fini avant de tout lire
  return p
}
/** Lui, et ce qu'il a lancé. */
const tuer = (p) => { try { process.kill(-p.pid, 'SIGKILL') } catch { p.kill('SIGKILL') } }
/** Le disque entier, d'après le dossier d'une de ses partitions dans /sys. */
const disqueDe = (la) => la.replace(/(\/block\/[^/]+)\/.*$/, '$1')

export const MANQUE = 'Il manque un programme pour parler à cette clé. Dans un terminal : sudo apt install fido2-tools'
/** Ce que dit libfido2 quand ça ne va pas : [quoi, ce qu'on en dit, un code]. */
const SOUCIS = [
  [/PIN_AUTH_BLOCKED/, 'Trois codes faux de suite : retirez la clé, remettez-la, puis recommencez.', 'rebrancher'],
  [/PIN_BLOCKED/, 'Cette clé s’est bloquée après huit codes faux. Ouvrez avec la phrase. Pour resservir, elle doit être remise à zéro, et oublie alors tout ce qu’elle ouvre, ailleurs aussi.', 'bloquee'],
  [/PIN_INVALID|PIN_AUTH_INVALID|invalid PIN length/, 'Ce n’est pas le bon code.', 'code'],
  [/PIN_NOT_SET/, 'Cette clé n’a pas encore de code.', 'sans-code'],
  [/PIN_POLICY_VIOLATION/, 'Cette clé refuse ce code : prenez-en un plus long, ou moins simple.', 'refuse'],
  [/NO_CREDENTIALS|INVALID_CREDENTIAL/, 'Cette clé de sécurité n’est pas une de celles de ce coffre.', 'autre'],
  [/ACTION_TIMEOUT|OPERATION_DENIED|KEEPALIVE_CANCEL|ERR_TIMEOUT/, 'La clé n’a pas été touchée à temps. Recommencez, et touchez-la quand son voyant clignote.', 'touche'],
  [/KEY_STORE_FULL/, 'Cette clé de sécurité est pleine.', 'pleine'],
  [/UNSUPPORTED|INVALID_OPTION|INVALID_COMMAND/, 'Cette clé de sécurité ne sait pas faire ce qu’il faut.', 'ancienne'],
  [/_TX|_RX|CHANNEL_BUSY|INVALID_CHANNEL|fido_dev_open/, 'La clé ne répond pas : retirez-la, remettez-la, puis recommencez.', 'muette'],
]

/** Ce qu'on dit d'une clé USB qui ne répond pas. Un disque qui dort, une longue copie prennent aussi leur temps : on ne dit pas de la retirer d'abord. */
export const FIGEE = 'Cette clé USB ne répond pas. Si une copie est en cours, attendez qu’elle finisse ; sinon, éjectez-la, remettez-la, puis recommencez.'
/** Un disque dur qui dort met une dizaine de secondes à se réveiller. */
const REVEIL = 20000
/** Écrire un fichier neuf, et l'effacer : la clé peut être retirée juste après. */
const ECRIRE = 'umask 077; set -C; cat > "$1" && sync -- "$1" "$2"', EFFACER = 'rm -f -- "$1" && sync -- "$2"'

export class Appareils {
  /**
   * @param {{ montages?: string, sys?: string, dev?: string, outils?: string, systeme?: string, patience?: number }} lieux  ailleurs que sur cet
   *   ordinateur, pour les essais : `outils`, ceux des clés ; `systeme`, ceux de tous les systèmes ; `patience` : 1, ou moins pour aller vite
   */
  constructor({ montages = '/proc/self/mountinfo', sys = '/sys', dev = '/dev', outils = '/usr/bin', systeme = '', patience = 1 } = {}) { Object.assign(this, { montages, sys, dev, outils, systeme, patience, tours: new Map(), vus: new Map(), enCours: null }) }

  // ---------- les clés USB ----------
  /** Le dossier d'un disque dans /sys, s'il est branché en USB ; pour une clé chiffrée (LUKS), celui de ce qu'il y a dessous. */
  async usbDe(nom) {
    const la = await realpath(join(this.sys, 'class/block', nom)).catch(() => null)
    if (!la || /\/usb\d+\//.test(la)) return la
    for (const dessous of await readdir(join(la, 'slaves')).catch(() => [])) { const x = await this.usbDe(dessous); if (x) return x }
    return null
  }
  /** Tout ce qui est monté : [{ montage, point, source }], `source` étant un disque ; `montage`, le numéro que le système lui donne. */
  async monte() {
    return (await enTexte(this.montages)).split('\n').flatMap((l) => {
      const [avant, apres] = l.split(' - '), a = avant.split(' '), source = lisible(apres?.split(' ')[1] ?? '')
      return source.startsWith('/dev/') && a[3] === '/' ? [{ montage: a[0], point: lisible(a[4]), source }] : []
    })
  }
  async usbSous(source) { return this.usbDe(basename(await realpath(source).catch(() => source))) }
  /**
   * Les clés USB montées, et les disques USB : [{ montage, point, nom, la, amovible }]. `la` : leur dossier dans /sys, qui disparaît dès qu'on
   * les retire. `amovible` : une clé, d'après ce qu'elle dit d'elle ; un disque de sauvegarde ne l'est pas.
   */
  async disques() {
    const l = []
    for (const { montage, point, source } of await this.monte()) {
      const la = await this.usbSous(source)
      if (la && !l.some((x) => x.la === la)) l.push({ montage, point, nom: basename(point), la, amovible: await enTexte(join(disqueDe(la), 'removable')) === '1' })
    }
    for (const x of this.vus.keys()) if (!l.some((d) => x.startsWith(`${d.montage} ${d.la} `))) this.vus.delete(x)
    return l
  }
  /** Ce dossier est-il sur ce disque-là, à une partition près ? D'après la liste des montages : on ne touche à rien. */
  async contient({ la }, dossier) {
    const c = await realpath(dossier), m = (await this.monte()).filter(({ point }) => c === point || c.startsWith(point.endsWith('/') ? point : `${point}/`)).sort((a, b) => b.point.length - a.point.length)[0], sien = m && await this.usbSous(m.source)
    return !!sien && disqueDe(sien) === disqueDe(la)
  }
  /** Des clés USB branchées, dont le bureau n'a rien monté : [{ source, nom }]. Une autre partition d'une clé déjà ouverte n'en est pas une. */
  async fermees() {
    const ouvertes = (await this.disques()).map((x) => x.la), l = []
    for (const nom of await readdir(join(this.sys, 'class/block')).catch(() => [])) {
      const la = await this.usbDe(nom)
      if (!la || basename(la) !== nom) continue
      const partition = await enTexte(join(la, 'partition')), disque = partition ? join(la, '..') : la
      if (ouvertes.some((x) => x === disque || x.startsWith(`${disque}/`))) continue
      // Une clé, et non un disque de sauvegarde ; sa partition, ou elle-même si elle n'en a pas.
      if (await enTexte(join(disque, 'removable')) !== '1' || +await enTexte(join(la, 'size')) < 2048) continue
      if (!partition && (await readdir(la).catch(() => [])).some((n) => n.startsWith(nom))) continue
      if ((await readdir(join(la, 'holders')).catch(() => [])).length) continue // chiffrée, et déjà ouverte
      l.push({ source: `/dev/${nom}`, nom: await enTexte(join(disque, 'device/model')) || 'Clé USB' })
    }
    return l
  }
  /** Demande au bureau de monter celle-ci, comme un clic dans ses fichiers. */
  async monter(source) {
    if (!(await this.fermees()).some((x) => x.source === source)) throw dire('Cette clé USB n’est plus là.')
    await this.sur({ point: source }, join(this.outils, 'udisksctl'), ['mount', '--no-user-interaction', '-b', source], { patience: 30000 }).catch(() => { throw dire('Elle ne s’ouvre pas d’ici. Ouvrez-la dans vos fichiers : elle apparaîtra ici.') })
  }

  // ---------- ce qui est sur une clé USB ----------
  /**
   * Un programme du système y va pour nous. Celle qui s'use peut ne jamais répondre, et le système retient alors qui l'interroge, même
   * tué : ce sera ce programme, et non le gardien, dont la mémoire doit partir dès qu'on verrouille. Un seul à la fois pour chacune ;
   * passé `patience`, on n'attend plus, et tant qu'il y est retenu, on n'en envoie pas d'autre. Retirée puis remise, elle repart de rien.
   */
  async sur({ montage = '', la = '', point }, programme, arguments_, { entree = '', patience = REVEIL, tel = false } = {}) {
    const ou = `${montage} ${la} ${point}`
    for (let t; (t = this.tours.get(ou));) {
      if (t.figee) throw dire(FIGEE, 'figee')
      await t.fini
    }
    const tour = { figee: false }, partir = () => { if (this.tours.get(ou) === tour) this.tours.delete(ou) }
    this.tours.set(ou, tour)
    const reponse = new Promise((ok, ko) => {
      let plainte = '', attend = 0
      const m = [], finir = (suite) => { clearTimeout(attend); partir(); suite() }, p = relayer(programme, arguments_, (e) => finir(() => ko(e)), this.systeme)
      if (!p) return
      attend = setTimeout(() => { tour.figee = true; tuer(p); ko(dire(FIGEE, 'figee')) }, patience * this.patience)
      p.stdin.end(entree)
      p.stdout.on('data', (o) => { m.push(o) })
      p.stderr.on('data', (o) => { plainte = `${plainte}${o}`.slice(-2000) })
      p.on('close', (code) => finir(() => (code === 0 || tel ? ok(Buffer.concat(m).toString('utf8')) : ko(dire(plainte.trim() || `${programme} : ${code}`, /No space left/.test(plainte) ? 'ENOSPC' : /Read-only file system/.test(plainte) ? 'EROFS' : 'refuse')))))
    })
    // Rendue, la place est libre, sauf si le programme y est retenu : celui qui attendait son tour ne tourne pas en rond.
    tour.fini = reponse.catch(() => {}).then(() => { if (!tour.figee) partir() })
    return reponse
  }
  /** La même question à la même clé, toutes les dix secondes au plus. Si elle tarde, on fait sans la réponse : elle viendra au prochain regard. */
  async parfois({ montage, la, point }, quoi, demander, sinon) {
    const cle = `${montage} ${la} ${point} ${quoi}`, x = this.vus.get(cle) ?? { valeur: sinon, quand: -Infinity, tour: null }
    this.vus.set(cle, x)
    if (!x.tour && performance.now() - x.quand > (x.valeur.figee ? 2000 : 10000) * this.patience) x.tour = demander().catch((e) => ({ ...sinon, attend: false, figee: e.code === 'figee' })).then((v) => { Object.assign(x, { valeur: v, quand: performance.now(), tour: null }) })
    let m
    if (x.tour) await Promise.race([x.tour, new Promise((ok) => { m = setTimeout(ok, 1500 * this.patience) })]).finally(() => clearTimeout(m))
    return x.valeur
  }
  /** On vient d'y écrire, ou d'y effacer. */
  oublier() { this.vus.clear() }
  /** Ceux de ces fichiers qui y sont, à la racine : { noms }. Des fichiers ordinaires, et rien d'autre à leur place. `vraiment` : on attend sa réponse. */
  presents(d, noms, vraiment = false) {
    const demander = async () => ({ noms: (await this.sur(d, 'stat', ['--printf', '%F|%n\\0', '--', ...noms.map((n) => join(d.point, n))], { tel: true })).split('\0').filter((x) => /^regular (empty )?file\|/.test(x)).map((x) => basename(x)) })
    return vraiment ? demander().catch((e) => ({ noms: [], figee: e.code === 'figee' })) : this.parfois(d, noms.join('/'), demander, { noms: [] })
  }
  /** Sa taille, et ce qu'il y reste : { taille, libre } ; ou { attend: true }, elle n'a pas encore répondu ; ou { figee: true }. */
  taille(d) { return this.parfois(d, 'taille', async () => { const [bloc, tous, libres] = (await this.sur(d, 'stat', ['-f', '--printf', '%S %b %a', '--', d.point])).split(' ').map(Number); return { taille: tous * bloc, libre: libres * bloc } }, { attend: true }) }
  /** Un petit fichier : ses 10 000 premiers octets. Ni un lien, ni un tube. */
  lireSur(d, nom) { return this.sur(d, 'dd', [`if=${join(d.point, nom)}`, 'iflag=nofollow,nonblock', 'bs=10000', 'count=1', 'status=none']) }
  /** Un fichier neuf. */
  ecrireSur(d, nom, texte) { this.oublier(); return this.sur(d, 'sh', ['-c', ECRIRE, 'sh', join(d.point, nom), d.point], { entree: texte, patience: 30000 }) }
  effacerSur(d, nom) { this.oublier(); return this.sur(d, 'sh', ['-c', EFFACER, 'sh', join(d.point, nom), d.point], { patience: 30000 }) }

  // ---------- les clés de sécurité ----------
  /** Celles qui sont branchées : [{ noeud, nom, la }]. */
  async jetons() {
    const l = []
    for (const n of await readdir(join(this.sys, 'class/hidraw')).catch(() => [])) {
      const la = await realpath(join(this.sys, 'class/hidraw', n)).catch(() => null)
      if (!la || !(await readFile(join(la, 'device/report_descriptor')).catch(() => null))?.includes(FIDO)) continue
      l.push({ noeud: join(this.dev, n), nom: /^HID_NAME=(.+)$/m.exec(await enTexte(join(la, 'device/uevent')))?.[1].trim() || 'Clé de sécurité', la })
    }
    return l
  }
  /** La seule qui est branchée : avec deux, le code de l'une compterait comme un essai faux pour l'autre. */
  async jeton() {
    const l = await this.jetons()
    if (!l.length) throw dire('Branchez votre clé de sécurité.', 'absente')
    if (l.length > 1) throw dire('Plusieurs clés de sécurité sont branchées : ne laissez que celle du coffre.', 'plusieurs')
    try { await access(l[0].noeud, constants.R_OK | constants.W_OK) } catch { throw dire('Votre compte n’a pas le droit de parler à cette clé de sécurité. Dans un terminal : sudo apt install libfido2-1 fido2-tools. Puis retirez-la, et remettez-la.', 'droit') }
    return l[0]
  }
  /** L'appareil est-il toujours branché ? */
  async tient(la) { return !!(await lstat(la).catch(() => null)) }

  /**
   * Lance un outil de fido2-tools. `entree` : ce qu'il lit, rien de secret ; `codes` : ce qu'on lui tape quand il demande un code. Il n'a
   * pas de terminal, sinon il y lirait le code ; et il s'arrête avec nous.
   */
  outil(nom, arguments_, { entree = '', codes = [], patience = 90000 } = {}) {
    if (this.enCours) return Promise.reject(dire('La clé est déjà en train de répondre : terminez d’abord, ou retirez-la.', 'occupee'))
    return new Promise((ok, ko) => {
      let dit = '', plainte = '', demandes = 0, attend = 0
      const reste = [...codes], p = relayer(join(this.outils, nom), arguments_, () => { clearTimeout(attend); this.enCours = null; ko(dire(MANQUE, 'outil')) })
      if (!p) return
      this.enCours = p
      attend = setTimeout(() => p.kill('SIGKILL'), patience)
      p.stdin.write(entree)
      p.stdout.on('data', (m) => { dit += m })
      p.stderr.on('data', (m) => {
        plainte += m
        // « Enter PIN for /dev/hidraw3: », une fois par code attendu.
        const n = plainte.split(/PIN (?:for [^\n:]*|again): /).length - 1
        for (; demandes < n; demandes++) { const c = reste.shift(); if (c === undefined) p.kill('SIGKILL'); else p.stdin.write(`${c}\n`) }
      })
      p.on('close', (code, signal) => {
        clearTimeout(attend)
        this.enCours = null
        if (code === 0) return ok(dit)
        if (signal) return ko(dire(p.renonce ? 'Arrêté.' : 'La clé n’a pas répondu à temps. Retirez-la, remettez-la, puis recommencez.', p.renonce ? 'arret' : 'muette'))
        if (/failed to execute/.test(plainte)) return ko(dire(MANQUE, 'outil'))
        const [, message, quoi] = SOUCIS.find(([motif]) => motif.test(plainte)) ?? [null, `La clé de sécurité a refusé (${/FIDO_ERR_\w+/.exec(plainte)?.[0] ?? code}).`, 'autre-souci']
        ko(dire(message, quoi))
      })
    })
  }
  /** On y renonce : elle attendait d'être touchée. */
  renoncer() { if (this.enCours) { this.enCours.renonce = true; this.enCours.kill('SIGKILL') } }

  /** Ce que cette clé sait faire : { code, essais, extensions }. `code` : elle en a déjà un. */
  async interroger(noeud) {
    const t = await this.outil('fido2-token', ['-I', noeud], { patience: 15000 }), ligne = (nom) => new RegExp(`^${nom}: (.*)$`, 'm').exec(t)?.[1] ?? '', options = ligne('options').split(', ')
    return { code: options.includes('clientPin'), essais: /^\d+$/.test(ligne('pin retries')) ? +ligne('pin retries') : null, extensions: ligne('extension strings').split(', ') }
  }
  /** Son premier code. */
  poserCode(noeud, code) { return this.outil('fido2-token', ['-S', noeud], { codes: [code, code], patience: 30000 }) }
}
