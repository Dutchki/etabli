// Numériser avec SANE, le système des scanners sous Linux : un scanner branché à cet ordinateur, ou à un autre de la maison, par SSH
// (paquet/serveur, « scanner »). La page arrive par un tube, ligne par ligne : elle n'est écrite nulle part, ni ici, ni là-bas.
// Sans Electron. Le processus principal s'en sert pour l'atelier PDF comme pour la fenêtre du coffre.

import { execFile, spawn } from 'node:child_process'
import { mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { ecrireJSON, lireJSON } from './dossier.js'
import { SITE } from './maj.js'
import { clePublique, optionsSsh } from './ssh.js'

export const COMPTE = 'etabli-scanner'
// scanimage parle la langue du système : on lui demande l'anglais, pour le comprendre partout.
const ANGLAIS = () => ({ ...process.env, LC_ALL: 'C.UTF-8', LANGUAGE: '' })
const CHERCHER = 60 * 1000 // un scanner endormi met du temps à répondre
const TROP = 520 * 1024 ** 2 // un peu plus que la plus grande page que la fenêtre accepte (pnm.js)
/** Des webcams, et les scanners d'un autre scanner : pas ceux-là. */
const AUTRES = /^(v4l|net):/
const dire = (message, code) => Object.assign(new Error(message), { code })

/** Ce que dit scanimage, ou ssh, quand ça ne va pas : [quoi, ce qu'on en dit, un code]. */
const SOUCIS = [
  [/cover is open|cover open/i, 'Le couvercle du scanner est ouvert : fermez-le, puis recommencez.', 'ouvert'],
  [/out of documents|no documents/i, 'Il n’y a pas de feuille dans le chargeur.', 'vide'],
  [/jammed/i, 'Une feuille est coincée dans le scanner.', 'coince'],
  [/device busy|resource busy/i, 'Le scanner est occupé, sans doute par une impression. Attendez un instant, puis recommencez.', 'occupe'],
  [/access (to resource has been )?denied/i, 'Le scanner refuse Établi : votre compte n’a pas le droit de s’en servir. Dans un terminal : sudo usermod -aG scanner,lp "$USER", puis rouvrez la session.', 'refuse'],
  [/host key verification failed|identification has changed/i, 'Ce serveur n’est pas celui que vous aviez relié. S’il vient d’être réinstallé, reliez-le de nouveau.', 'identite'],
  [/appareil inconnu ici/i, 'Ce serveur ne reconnaît pas ce scanner : cherchez-le de nouveau.', 'inconnu'],
  [/permission denied \(/i, 'Ce serveur ne connaît pas la clé d’Établi. Relancez là-bas la ligne qu’Établi affiche dans « Scanner ».', 'cle'],
  [/connection (refused|timed out|reset|closed)|no route to host|network is unreachable|could not resolve|operation timed out/i, 'Le serveur où est branché le scanner ne répond pas. Vérifiez qu’il est allumé, et sur le même réseau.', 'absent'],
  [/no such device|open of device|invalid argument|no sane devices|error during device i\/o/i, 'Le scanner ne répond pas. S’il s’est endormi, appuyez sur son bouton ; sinon, éteignez-le et rallumez-le. Puis recommencez.', 'endormi'],
]
function expliquer(plainte, code) {
  const t = String(plainte), [, dit, quoi] = SOUCIS.find(([motif]) => motif.test(t)) ?? []
  if (dit) return dire(dit, quoi)
  const derniere = t.trim().split('\n').filter((l) => !/^Progress/.test(l)).at(-1)?.replace(/^scanimage: /, '').slice(0, 160)
  return dire(derniere ? `Le scanner a renoncé : ${derniere}` : `Le scanner s’est arrêté (${code}).`, 'autre')
}

// ---------- ce que sait faire un scanner ----------
/**
 * Les choix d'un réglage, tels que `scanimage -A` les écrit : « --mode Lineart|Gray|Color [Color] ». Un réglage inactif n'en a pas. Ce texte
 * vient peut-être d'un autre ordinateur : une ligne démesurée n'est pas lue, et les autres ne le sont qu'une fois.
 */
function choix(texte, nom) {
  for (const l of texte.split('\n')) {
    const t = l.length < 2000 ? l.trim() : '', i = t.indexOf(' [', nom.length + 2)
    if (i > 0 && t.startsWith(nom) && ' ='.includes(t[nom.length]) && t.endsWith(']')) return t.slice(i + 2, -1) === 'inactive' ? '' : t.slice(nom.length + 1, i)
  }
  return ''
}
const nombres = (t) => [...t.matchAll(/\d+(?:\.\d+)?/g)].map((m) => +m[0]).slice(0, 100)
/** Ses réglages utiles : { modes: { couleur, gris }, finesses, largeur, hauteur, vitre }. `finesses` : une liste, ou { min, max }. */
export function lireOptions(texte) {
  const mots = (nom) => choix(texte, nom).split('|').filter(Boolean), modes = mots('--mode'), sources = mots('--source'), dpi = choix(texte, '--resolution'), jusque = (nom, defaut) => { const m = /\.\.(\d+(?:\.\d+)?)/.exec(choix(texte, nom)); return m ? +m[1] : defaut }
  const bornes = /^(\d+(?:\.\d+)?)\.\.(\d+(?:\.\d+)?)/.exec(dpi)
  return {
    modes: { couleur: modes.find((m) => /colou?r/i.test(m)) ?? '', gris: modes.find((m) => /gr[ae]y/i.test(m)) ?? '' },
    finesses: bornes ? { min: +bornes[1], max: +bornes[2] } : nombres(dpi),
    largeur: jusque('-x', 215), hauteur: jusque('-y', 297), vitre: sources.find((s) => /flatbed|platen|glass/i.test(s)) ?? '',
  }
}
/** La finesse la plus proche que ce scanner connaisse, jamais en dessous s'il peut faire mieux. */
export function finesseDe(voulue, offre) {
  if (!Array.isArray(offre)) return Math.min(offre.max, Math.max(offre.min, voulue))
  const l = [...offre].sort((a, b) => a - b)
  return l.find((x) => x >= voulue) ?? l.at(-1) ?? voulue
}
const nomDe = (marque, modele) => { const m = [marque, modele].map((x) => x.replaceAll('_', ' ').trim()).filter((x) => x && x !== 'Noname'); return (m[1]?.toLowerCase().startsWith(m[0]?.toLowerCase()) ? m[1] : m.join(' ')).slice(0, 80) || 'Scanner' }
/** Ce que rendent les deux recherches, ici et là-bas : une ligne par scanner, « == appareil, marque, modèle, genre », puis ses réglages. */
export function lireListe(texte, ou) {
  return texte.split(/^== /m).slice(1, 21).map((x) => {
    const fin = x.indexOf('\n'), [appareil, marque = '', modele = ''] = x.slice(0, fin < 0 ? undefined : fin).split('\t')
    return { id: `${ou}:${appareil}`, ou, appareil, nom: nomDe(marque, modele), ...lireOptions(fin < 0 ? '' : x.slice(fin + 1)) }
  }).filter((s) => s.appareil && !AUTRES.test(s.appareil) && (s.modes.couleur || s.modes.gris))
}

/** Ceux de HP ont leur propre pilote, dans un paquet à part. */
async function unHP(la = '/sys/bus/usb/devices') {
  for (const d of await readdir(la).catch(() => [])) if ((await readFile(join(la, d, 'idVendor'), 'utf8').catch(() => '')).trim() === '03f0') return true
  return false
}

export class Numerisation {
  /** @param {string} config  le dossier des réglages d'Établi */
  constructor(config) { Object.assign(this, { lieu: join(config, 'scanner'), enCours: null }) }
  get fichier() { return join(this.lieu, 'scanner.json') }
  async lire() { return { serveur: null, connus: [], ...await lireJSON(this.fichier).catch(() => null) } }
  async noter(champs) { await mkdir(this.lieu, { recursive: true, mode: 0o700 }); const r = { ...await this.lire(), ...champs }; await ecrireJSON(this.fichier, r); return r }

  // ---------- le scanner d'un autre ordinateur ----------
  /** Ce qu'on tape là-bas. */
  async commande(site = SITE) { return `wget -qO- ${site}/serveur | sudo bash -s -- scanner '${await clePublique(this.lieu)}'` }
  /** Relie ce serveur, s'il répond ; rend les scanners qu'il a. */
  async relier({ hote, port, identite }) {
    const serveur = { hote, port, identite }, l = await this.chercherLaBas(serveur)
    const { connus } = await this.lire()
    await this.noter({ serveur, connus: [...connus.filter((s) => s.ou !== 'serveur'), ...l] })
    return l
  }
  async delier() { const { connus } = await this.lire(); await this.noter({ serveur: null, connus: connus.filter((s) => s.ou !== 'serveur') }); for (const f of ['cle_ssh', 'cle_ssh.pub', 'serveurs_connus']) await rm(join(this.lieu, f), { force: true }) }
  /** ssh, et ce qu'on demande : la clé n'y permet que cela (« scanners », « numeriser … »), séparé par des barres. */
  async versServeur({ hote, port, identite, utilisateur = COMPTE }, ...mots) { return ['ssh', ['-T', '-p', String(port), ...(await optionsSsh(this.lieu, identite)).flatMap((x) => ['-o', x]), '-l', utilisateur, '--', hote, mots.join('|')]] }

  // ---------- chercher ----------
  executer(programme, a, delai = CHERCHER) {
    return new Promise((ok, ko) => execFile(programme, a, { timeout: delai, maxBuffer: 2 << 20, env: ANGLAIS() }, (e, stdout, stderr) => (e ? ko(e.code === 'ENOENT' ? dire('Il manque de quoi numériser sur cet ordinateur. Dans un terminal : sudo apt install sane-utils', 'manque') : e.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? dire('Le scanner répond n’importe quoi : ce n’en est peut-être pas un.', 'autre') : e.killed ? dire('Le scanner ne répond pas.', 'endormi') : expliquer(stderr, e.code)) : ok(stdout))))
  }
  async chercherLaBas(serveur) { return lireListe(await this.executer(...await this.versServeur(serveur, 'scanners')), 'serveur') }
  async chercherIci() {
    const l = (await this.executer('scanimage', ['-f', '%d\t%v\t%m\t%t%n'])).split('\n').filter((x) => x && !AUTRES.test(x))
    if (!l.length && await unHP()) throw dire('Un appareil HP est branché à cet ordinateur, et SANE ne voit pas de scanner : il lui manque peut-être son pilote. Dans un terminal : sudo apt install libsane-hpaio', 'pilote')
    return lireListe((await Promise.all(l.map(async (x) => `== ${x}\n${await this.executer('scanimage', ['-d', x.split('\t')[0], '-A']).catch(() => '')}`))).join('\n'), 'ici')
  }
  /** Ceux qu'on connaît déjà : la fenêtre s'ouvre aussitôt, sans chercher. */
  async connus() { const { connus, serveur } = await this.lire(); return { scanners: connus, serveur: serveur && { hote: serveur.hote, port: serveur.port } } }
  /** Cherche partout à la fois. Rend aussi ce qui n'a pas marché, pour le dire. */
  async chercher() {
    const { serveur } = await this.lire(), soucis = [], essayer = (p) => p.catch((e) => { soucis.push({ dit: e.message, code: e.code ?? '' }); return [] })
    const [la, ici] = await Promise.all([serveur ? essayer(this.chercherLaBas(serveur)) : [], essayer(this.chercherIci())])
    // Sans rien d'installé ici, un scanner d'ailleurs suffit.
    const scanners = [...la, ...ici], dits = soucis.filter((s) => !['manque', 'pilote'].includes(s.code) || !scanners.length)
    if (scanners.length) await this.noter({ connus: scanners })
    return { scanners, serveur: serveur && { hote: serveur.hote, port: serveur.port }, soucis: dits }
  }

  // ---------- numériser ----------
  /**
   * Une page. Rend une fois qu'elle est finie ; `recevoir` en a les octets à mesure, au format PNM : une ligne d'en-tête, puis les points.
   * @param {{ id: string, couleur?: boolean, finesse?: number, largeur?: number, hauteur?: number }} o  `largeur`, `hauteur` : en millimètres, depuis le coin de la vitre
   * @param {(morceau: Buffer) => void} recevoir
   */
  async numeriser({ id, couleur = true, finesse = 300, largeur = 210, hauteur = 297 }, recevoir) {
    if (this.enCours) throw dire('Une page est déjà en train d’être numérisée.', 'occupe')
    const { connus, serveur } = await this.lire(), s = connus.find((x) => x.id === id)
    if (!s) throw dire('Ce scanner n’est plus connu : cherchez-le de nouveau.', 'inconnu')
    const mm = (v, max) => String(Math.round(Math.min(max, Math.max(10, +v || max)) * 10) / 10)
    const mode = couleur && s.modes.couleur ? s.modes.couleur : s.modes.gris || s.modes.couleur, dpi = String(finesseDe(Math.min(1200, Math.max(50, +finesse || 300)), s.finesses)), l = mm(largeur, s.largeur), h = mm(hauteur, s.hauteur)
    const [programme, a] = s.ou === 'serveur' ? await this.versServeur(serveur ?? {}, 'numeriser', mode, dpi, l, h, s.vitre, s.appareil) : ['scanimage', ['-d', s.appareil, '--format=pnm', ...(s.vitre ? ['--source', s.vitre] : []), '--mode', mode, '--resolution', dpi, '-l', '0', '-t', '0', '-x', l, '-y', h]]
    if (this.enCours) throw dire('Une page est déjà en train d’être numérisée.', 'occupe')
    return new Promise((ok, ko) => {
      let recu = 0, plainte = '', arrete = false, sansFin = false
      const p = spawn(programme, a, { stdio: ['ignore', 'pipe', 'pipe'], env: ANGLAIS() })
      p.on('error', (e) => { if (this.enCours === p) this.enCours = null; ko(e.code === 'ENOENT' ? dire('Il manque de quoi numériser sur cet ordinateur. Dans un terminal : sudo apt install sane-utils', 'manque') : dire('Le programme du scanner ne démarre pas.', 'autre')) })
      if (!p.stdout) return // il n'a pas pu être lancé : « error » le dira
      this.enCours = p
      p.arreter = () => { arrete = true; p.kill('SIGTERM'); setTimeout(() => p.kill('SIGKILL'), 5000).unref() }
      p.stdout.on('data', (m) => { recu += m.length; if (arrete) return; if (recu > TROP) { sansFin = true; p.arreter(); return } recevoir(m) })
      p.stderr.on('data', (m) => { if (plainte.length < 20000) plainte += m })
      p.on('close', (code) => {
        if (this.enCours === p) this.enCours = null
        if (sansFin) return ko(dire('Ce scanner envoie une page qui ne finit pas : elle n’est pas gardée.', 'sans-fin'))
        if (arrete) return ko(dire('Arrêté.', 'arret'))
        if (code !== 0 || !recu) return ko(expliquer(plainte, code))
        ok({ finesse: +dpi, largeur: +l, hauteur: +h })
      })
    })
  }
  /** Le scanner finit sa course, mais rien n'en arrive plus. */
  arreter() { this.enCours?.arreter() }
}
