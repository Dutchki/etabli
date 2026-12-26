// Une clé de sécurité simulée, pour les essais : ce qu'une YubiKey répond à fido2-tools (CTAP 2 sur HID), sans la clé. Elle est au bout
// d'un pseudo-terminal, que les vrais outils de Debian ouvrent comme un appareil. Rien de tout cela n'est livré avec Établi.
//
// Ce qu'elle fait : son code (huit essais, trois de suite), « credProtect », « hmac-secret », et attendre d'être touchée.

import { spawn } from 'node:child_process'
import { createCipheriv, createDecipheriv, createECDH, createHash, createHmac, createPrivateKey, createSign, generateKeyPairSync, randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { dossierJetable } from './exemples.mjs'

const sha = (...o) => { const h = createHash('sha256'); for (const x of o) h.update(x); return h.digest() }
const hmac = (cle, ...o) => { const h = createHmac('sha256', cle); for (const x of o) h.update(x); return h.digest() }
const aes = (faire, cle, o) => { const c = faire('aes-256-cbc', cle, Buffer.alloc(16)); c.setAutoPadding(false); return Buffer.concat([c.update(o), c.final()]) }

// ---------- CBOR : ce qu'il en faut ici ----------
const tete = (genre, n) => Buffer.from(n < 24 ? [genre << 5 | n] : n < 256 ? [genre << 5 | 24, n] : n < 65536 ? [genre << 5 | 25, n >> 8, n & 255] : [genre << 5 | 26, n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255])
function ecrire(v) {
  if (typeof v === 'number') return v < 0 ? tete(1, -1 - v) : tete(0, v)
  if (typeof v === 'boolean') return Buffer.from([v ? 0xf5 : 0xf4])
  if (typeof v === 'string') return Buffer.concat([tete(3, Buffer.byteLength(v)), Buffer.from(v)])
  if (v instanceof Uint8Array) return Buffer.concat([tete(2, v.length), v])
  if (Array.isArray(v)) return Buffer.concat([tete(4, v.length), ...v.map(ecrire)])
  return Buffer.concat([tete(5, v.size), ...[...v].flatMap(([c, x]) => [ecrire(c), ecrire(x)])])
}
function lire(o) {
  let i = 0
  const un = () => {
    const x = o[i++], genre = x >> 5, court = x & 31
    if (genre === 7) return court === 21 ? true : court === 20 ? false : null
    let n = court
    if (court > 23) { const l = 1 << (court - 24); n = 0; for (let k = 0; k < l; k++) n = n * 256 + o[i++] }
    if (genre === 0) return n
    if (genre === 1) return -1 - n
    if (genre === 2) return o.subarray(i, i += n)
    if (genre === 3) return o.subarray(i, i += n).toString('utf8')
    if (genre === 4) return Array.from({ length: n }, un)
    return new Map(Array.from({ length: n }, () => [un(), un()]))
  }
  return un()
}
const publique = (point, alg) => new Map([[1, 2], [3, alg], [-1, 1], [-2, point.subarray(1, 33)], [-3, point.subarray(33, 65)]])

const FAUX = { CODE: 0x31, BLOQUEE: 0x32, JETON: 0x33, TROIS: 0x34, SANS_CODE: 0x35, IL_FAUT_LE_CODE: 0x36, INCONNU: 0x2e, PAS_TOUCHEE: 0x2f, COMMANDE: 0x01 }
const non = (code) => Object.assign(new Error('refusé'), { ctap: code })

/** @param {{ code?: string, extensions?: string[], libre?: boolean }} o  `code` : celui qu'elle a déjà ; `libre` : elle fait un identifiant sans demander son code, comme les plus récentes */
export class CleSimulee {
  constructor({ code = '', extensions = ['credProtect', 'hmac-secret'], touchee = true, libre = false } = {}) {
    Object.assign(this, { empreinte: code && sha(code).subarray(0, 16), essais: 8, deSuite: 0, extensions, touchee, libre, touches: 0, identifiants: new Map(), jeton: randomBytes(32), accord: createECDH('prime256v1') })
    this.accord.generateKeys()
  }
  /** Ce qui ne dure que tant qu'elle est branchée. */
  rebrancher() { this.deSuite = 0; this.jeton = randomBytes(32); this.accord.generateKeys() }
  partage(cose) { return sha(this.accord.computeSecret(Buffer.concat([Buffer.from([4]), cose.get(-2), cose.get(-3)]))) }

  async repondre(commande, p, attendre) {
    if (commande === 0x04) return new Map([[1, ['FIDO_2_0', 'FIDO_2_1']], [2, this.extensions], [3, Buffer.alloc(16, 7)], [4, new Map([['rk', true], ['up', true], ['clientPin', !!this.empreinte], ...(this.libre ? [['makeCredUvNotRqd', true]] : [])])], [5, 1200], [6, [1]]])
    if (commande === 0x06) return this.code(p)
    if (commande === 0x01) return this.creer(p, attendre)
    if (commande === 0x02) return this.prouver(p, attendre)
    throw non(FAUX.COMMANDE)
  }
  code(p) {
    const sous = p.get(2)
    if (sous === 1) return new Map([[3, this.essais]])
    if (sous === 2) return new Map([[1, publique(this.accord.getPublicKey(), -25)]])
    if (sous !== 3 && sous !== 5) throw non(FAUX.COMMANDE)
    const k = this.partage(p.get(3))
    if (sous === 3) {
      if (this.empreinte || !hmac(k, p.get(5)).subarray(0, 16).equals(p.get(4))) throw non(FAUX.JETON)
      const c = aes(createDecipheriv, k, p.get(5))
      this.empreinte = sha(c.subarray(0, c.indexOf(0))).subarray(0, 16)
      return null
    }
    if (!this.empreinte) throw non(FAUX.SANS_CODE)
    if (this.essais === 0) throw non(FAUX.BLOQUEE)
    if (this.deSuite >= 3) throw non(FAUX.TROIS)
    this.essais--
    if (!aes(createDecipheriv, k, p.get(6)).equals(this.empreinte)) {
      this.deSuite++
      this.accord.generateKeys()
      throw non(this.essais === 0 ? FAUX.BLOQUEE : this.deSuite >= 3 ? FAUX.TROIS : FAUX.CODE)
    }
    Object.assign(this, { essais: 8, deSuite: 0 })
    return new Map([[2, aes(createCipheriv, k, this.jeton)]])
  }
  async toucher(attendre) { if (!await attendre(() => this.touchee)) throw non(FAUX.PAS_TOUCHEE); this.touches++ }
  verifie(preuve, donnee) { if (!preuve) return false; if (!hmac(this.jeton, donnee).subarray(0, 16).equals(preuve)) throw non(FAUX.JETON); return true }

  async creer(p, attendre) {
    const uv = this.verifie(p.get(8), p.get(1)), veut = p.get(6) ?? new Map()
    if (this.empreinte && !uv && !this.libre) throw non(FAUX.IL_FAUT_LE_CODE)
    await this.toucher(attendre)
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }), id = randomBytes(48), jwk = publicKey.export({ format: 'jwk' })
    this.identifiants.set(id.toString('hex'), { chez: p.get(2).get('id'), cle: privateKey.export({ format: 'der', type: 'pkcs8' }), secrets: [randomBytes(32), randomBytes(32)], protege: veut.get('credProtect') ?? 1 })
    const point = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')])
    const plus = new Map([...(this.extensions.includes('credProtect') && veut.has('credProtect') ? [['credProtect', veut.get('credProtect')]] : []), ...(this.extensions.includes('hmac-secret') && veut.get('hmac-secret') ? [['hmac-secret', true]] : [])])
    const dit = Buffer.concat([sha(p.get(2).get('id')), Buffer.from([0x41 | (uv ? 4 : 0) | (plus.size ? 0x80 : 0), 0, 0, 0, 1]), Buffer.alloc(16, 7), Buffer.from([0, id.length]), id, ecrire(publique(point, -7)), ...(plus.size ? [ecrire(plus)] : [])])
    return new Map([[1, 'packed'], [2, dit], [3, new Map([['alg', -7], ['sig', createSign('sha256').update(dit).update(p.get(1)).sign(privateKey)]])]])
  }
  async prouver(p, attendre) {
    const uv = this.verifie(p.get(6), p.get(2)), up = p.get(5)?.get('up') !== false
    const id = (p.get(3) ?? []).map((x) => x.get('id')).find((x) => { const c = this.identifiants.get(x.toString('hex')); return c && c.chez === p.get(1) && (uv || c.protege < 3) })
    if (!id) throw non(FAUX.INCONNU)
    const c = this.identifiants.get(id.toString('hex')), h = p.get(4)?.get('hmac-secret')
    if (up) await this.toucher(attendre)
    let plus = null
    if (h) {
      const k = this.partage(h.get(1)), sels = aes(createDecipheriv, k, h.get(2))
      if (!up || !hmac(k, h.get(2)).subarray(0, 16).equals(h.get(3))) throw non(FAUX.JETON)
      // Avec le code, ce n'est pas le même secret que sans.
      plus = new Map([['hmac-secret', aes(createCipheriv, k, Buffer.concat(Array.from({ length: sels.length / 32 }, (_, i) => hmac(c.secrets[uv ? 1 : 0], sels.subarray(i * 32, i * 32 + 32)))))]])
    }
    const dit = Buffer.concat([sha(p.get(1)), Buffer.from([(up ? 1 : 0) | (uv ? 4 : 0) | (plus ? 0x80 : 0), 0, 0, 0, 2]), ...(plus ? [ecrire(plus)] : [])])
    return new Map([[1, new Map([['id', id], ['type', 'public-key']])], [2, dit], [3, createSign('sha256').update(dit).update(p.get(2)).sign(createPrivateKey({ key: c.cle, format: 'der', type: 'pkcs8' }))]])
  }
}

/** Un pseudo-terminal, tenu par quelques lignes de Python : Node n'en ouvre pas. Des trames entières, dans un sens et dans l'autre. */
const RELAIS = `
import fcntl, os, pty, sys, termios, threading, tty
m, s = pty.openpty(); tty.setraw(s); tty.setraw(m)
os.setsid(); fcntl.ioctl(s, termios.TIOCSCTTY, 0)  # il est déjà le terminal de quelqu'un : l'outil qui l'ouvre ne le prend pas pour le sien
sys.stderr.write(os.ttyname(s) + '\\n'); sys.stderr.flush()
def tout(f, n):
    o = b''
    while len(o) < n:
        x = os.read(f, n - len(o))
        if not x: os._exit(0)
        o += x
    return o
def dedans():
    while True: os.write(m, tout(0, 64))
threading.Thread(target=dedans, daemon=True).start()
while True:
    o = tout(m, 65)
    if o[1:5] == b'\\xff\\xff\\xff\\xff': termios.tcflush(s, termios.TCIFLUSH)
    os.write(1, o)
`
/**
 * Branche une clé simulée. `lieux` : à donner à `Cles` ou au gardien ; `usb` : ce que l'ordinateur verrait d'une clé USB. Les vrais
 * /sys et /proc n'y sont pas.
 */
export async function ordinateurAuxCles(t) {
  const d = dossierJetable('appareils'), sys = join(d, 'sys'), lieux = { montages: join(d, 'mountinfo'), sys, dev: join(d, 'dev'), systeme: join(d, 'systeme') }, montees = new Map(), relais = [], ailleurs = mkdtempSync('/dev/shm/etabli-usb-')
  for (const x of ['sys/class/hidraw', 'sys/class/block', 'dev', 'systeme', 'souci']) mkdirSync(join(d, x), { recursive: true })
  // Les outils du système, tels quels, sauf pour une clé USB figée (rien ne revient, et tuer celui qui attend n'y fait rien), lente, ou protégée en écriture.
  for (const x of ['stat', 'dd', 'sh']) writeFileSync(join(lieux.systeme, x), `#!/bin/bash
for s in '${d}'/souci/*; do
  [ -e "$s" ] && [[ "$*" == *"$(cat "$s")"* ]] || continue
  case "$s" in *.figee) setsid sleep 30 & echo $! >> '${d}/envois'; wait;; *.lente) sleep 0.3;; *) [ ${x} = sh ] && { echo "sh: Read-only file system" >&2; exit 1; };; esac
done
exec /usr/bin/${x} "$@"
`, { mode: 0o755 })
  const ecrireMontages = () => writeFileSync(lieux.montages, `22 1 8:2 / / rw - ext4 /dev/sda2 rw\n${[...montees].map(([nom, point], i) => `${40 + i} 22 8:${17 + i} / ${point.replaceAll(' ', '\\040')} rw,nosuid - vfat /dev/${nom} rw\n`).join('')}`)
  ecrireMontages()
  const envois = () => { try { return readFileSync(join(d, 'envois'), 'utf8').trim().split('\n').map(Number) } catch { return [] } }
  const fermer = () => { for (const p of envois()) try { process.kill(p) } catch { /* fini */ } for (const p of relais) p.kill(); rmSync(ailleurs, { recursive: true, force: true }) }
  t?.after(fermer)
  const surBus = (genre, nom, chemin) => { mkdirSync(join(sys, chemin), { recursive: true }); rmSync(join(sys, 'class', genre, nom), { force: true }); symlinkSync(join(sys, chemin), join(sys, 'class', genre, nom)) }
  return {
    lieux, fermer,
    /** Combien de programmes sont allés voir une clé USB figée. */
    envois: () => envois().length,
    /** Une clé USB : son dossier, où écrire, sur un autre disque que le reste (en mémoire). `montee` : le bureau l'a ouverte. */
    usb(nom, { montee = true, point = join(ailleurs, nom.toUpperCase()) } = {}) {
      const disque = `devices/pci0000:00/usb1/1-${nom}/block/${nom}`
      mkdirSync(point, { recursive: true })
      surBus('block', nom, disque)
      surBus('block', `${nom}1`, `${disque}/${nom}1`)
      for (const [f, v] of [['removable', '1'], ['size', '60000000'], [`${nom}1/partition`, '1'], [`${nom}1/size`, '59990000'], ['device/model', 'Exemple 3.0   ']]) { mkdirSync(join(sys, disque, f, '..'), { recursive: true }); writeFileSync(join(sys, disque, f), `${v}\n`) }
      const monter = () => { montees.set(`${nom}1`, point); ecrireMontages() }
      if (montee) monter()
      const souci = (quoi, oui) => { const f = join(d, 'souci', `${nom}.${quoi}`); if (oui) writeFileSync(f, point); else rmSync(f, { force: true }) }
      return { point, monter, figer: (oui = true) => souci('figee', oui), ralentir: (oui = true) => souci('lente', oui), proteger: (oui = true) => souci('protegee', oui), ejecter: () => { montees.delete(`${nom}1`); ecrireMontages() }, retirer: () => { montees.delete(`${nom}1`); ecrireMontages(); for (const x of [nom, `${nom}1`]) rmSync(join(sys, 'class/block', x), { force: true }); rmSync(join(sys, disque), { recursive: true, force: true }) } }
    },
    /** Une clé de sécurité, branchée. */
    async fido(cle, nom = 'hidraw3') {
      const p = spawn('python3', ['-I', '-c', RELAIS], { stdio: 'pipe' }), noeud = await new Promise((ok, ko) => { createInterface({ input: p.stderr }).once('line', ok); p.once('error', ko) })
      relais.push(p)
      p.stdin.on('error', () => {})
      const canaux = { suivant: 1 }
      let paquet = null, tampon = Buffer.alloc(0)
      const envoyer = (cid, commande, o) => {
        const l = []
        for (let i = 0, seq = 0; i === 0 || i < o.length; seq++) {
          const f = Buffer.alloc(64), n = seq ? 59 : 57
          cid.copy(f)
          if (seq) f[4] = seq - 1; else { f[4] = 0x80 | commande; f.writeUInt16BE(o.length, 5) }
          o.copy(f, seq ? 5 : 7, i, i + n)
          l.push(f)
          i += n
        }
        p.stdin.write(Buffer.concat(l))
      }
      const traiter = async ({ cid, commande, o }) => {
        if (commande === 0x06) { const neuf = Buffer.from([0, 0, 0, canaux.suivant++]); return envoyer(cid, 0x06, Buffer.concat([o.subarray(0, 8), neuf, Buffer.from([2, 5, 7, 4, 0x0c])])) }
        if (commande !== 0x10) return
        /** Le voyant clignote : elle attend, et dit qu'elle attend. */
        const attendre = async (touchee, fin = Date.now() + (cle.patience ?? 4000)) => { for (;;) { if (touchee()) return true; if (Date.now() > fin || p.killed) return false; envoyer(cid, 0x3b, Buffer.from([2])); await new Promise((ok) => { setTimeout(ok, 50) }) } }
        try { const r = await cle.repondre(o[0], o.length > 1 ? lire(o.subarray(1)) : null, attendre); envoyer(cid, 0x10, Buffer.concat([Buffer.from([0]), r ? ecrire(r) : Buffer.alloc(0)])) } catch (e) { if (!e.ctap) throw e; envoyer(cid, 0x10, Buffer.from([e.ctap])) }
      }
      p.stdout.on('data', (m) => {
        tampon = Buffer.concat([tampon, m])
        for (; tampon.length >= 65; tampon = tampon.subarray(65)) {
          const f = tampon.subarray(1, 65), cid = Buffer.from(f.subarray(0, 4))
          if (f[4] & 0x80) paquet = { cid, commande: f[4] & 0x7f, taille: f.readUInt16BE(5), o: Buffer.from(f.subarray(7)) }
          else if (paquet) paquet.o = Buffer.concat([paquet.o, f.subarray(5)])
          if (paquet && paquet.o.length >= paquet.taille) { const q = { ...paquet, o: paquet.o.subarray(0, paquet.taille) }; paquet = null; traiter(q) }
        }
      })
      const chemin = `devices/pci0000:00/usb1/1-${nom}/0003:1050:0407.0001/hidraw/${nom}`
      surBus('hidraw', nom, chemin)
      mkdirSync(join(sys, chemin, 'device'), { recursive: true })
      writeFileSync(join(sys, chemin, 'device/report_descriptor'), Buffer.from([0x06, 0xd0, 0xf1, 0x09, 0x01, 0xa1, 0x01]))
      writeFileSync(join(sys, chemin, 'device/uevent'), 'DRIVER=hid-generic\nHID_ID=0003:00001050:00000407\nHID_NAME=Exemple Security Key\n')
      rmSync(join(lieux.dev, nom), { force: true })
      symlinkSync(noeud, join(lieux.dev, nom))
      return { noeud: join(lieux.dev, nom), retirer: () => { rmSync(join(sys, 'class/hidraw', nom), { force: true }); rmSync(join(sys, chemin), { recursive: true, force: true }); rmSync(join(lieux.dev, nom), { force: true }); p.kill(); cle.rebrancher() } }
    },
  }
}
