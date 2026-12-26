import assert from 'node:assert/strict'
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { userInfo } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { enPdf } from '../interface/commun/pdf-images.js'
import { Page } from '../interface/commun/pnm.js'
import { PDFDocument } from '../interface/moteur-pdf/pdf-lib.min.mjs'
import { Numerisation, finesseDe, lireListe, lireOptions } from '../principal/numerisation.js'
import { lireLigne } from '../principal/ssh.js'
import { dossierJetable } from './exemples.mjs'
import { la } from './ordinateur.mjs'
import { serveurSsh } from './ssh.mjs'

// ---------- la page qui arrive ----------
const pnm = (l, h, point, { genre = 'P6', tete = `${genre}\n# SANE data follows\n${l} ${h}\n255\n` } = {}) => { const c = genre === 'P6' ? 3 : 1, o = Buffer.alloc(l * h * c); for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) for (let k = 0; k < c; k++) o[(y * l + x) * c + k] = point(x, y, k); return Buffer.concat([Buffer.from(tete), o]) }

test('une page arrive par morceaux de n’importe quelle taille, et se dessine à mesure', () => {
  const [l, h] = [31, 17], o = pnm(l, h, (x, y, k) => (x * 7 + y * 5 + k * 50) % 256)
  for (const n of [1, 3, 10, 33, 1000, o.length]) {
    const p = new Page()
    for (let i = 0; i < o.length; i += n) p.ajouter(o.subarray(i, i + n))
    assert.deepEqual([p.l, p.h, p.canaux, p.lignes], [l, h, 3, h], `par ${n}`)
    const { data, width, height } = p.image(0, h)
    assert.deepEqual([width, height, ...data.slice(0, 8)], [l, h, 0, 50, 100, 255, 7, 57, 107, 255])
    assert.deepEqual([p.image(4, 9, 3).width, p.image(4, 9, 3).height, p.image(4, 9, 3).data[0]], [11, 2, 20])
  }
  // La moitié de la feuille : ses lignes entières, et le reste est blanc.
  const p = new Page()
  p.ajouter(o.subarray(0, 40 + l * 3 * 8 + 20))
  assert.equal(p.lignes, 8)
  assert.deepEqual([...p.image(h - 1, h).data.slice(0, 4)], [255, 255, 255, 255])
  const gris = new Page()
  gris.ajouter(pnm(5, 5, () => 90, { genre: 'P5' }))
  assert.deepEqual([...gris.image(0, 1).data.slice(0, 4)], [90, 90, 90, 255])
  // Plus de lignes qu'annoncé : elles sont laissées.
  const trop = new Page()
  trop.ajouter(Buffer.concat([pnm(4, 4, () => 1), Buffer.alloc(500, 2)]))
  assert.deepEqual([trop.lignes, trop.points.at(-1)], [4, 1])
})

test('ce qui n’est pas une page est refusé avant de prendre de la place', () => {
  for (const x of ['P4\n10 10\n', 'P6\n999999 999999\n255\n', 'P6\n25000 25000\n255\n', 'P6\n0 10\n255\n', 'P6\n10 10\n65535\n', 'GIF89a etc etc\n', 'x'.repeat(5000)]) assert.throws(() => new Page().ajouter(Buffer.from(x)), /ne se lit pas/, x.slice(0, 20))
  const p = new Page()
  p.ajouter(Buffer.from('P6\n# une remar'))
  assert.equal(p.points, null)
  p.ajouter(Buffer.from('que\n2 1\n255\n\x01\x02\x03\x04\x05\x06'))
  assert.equal(p.lignes, 1)
})

test('blanchir le papier : gris clair devient blanc, l’encre reste, une photo ne bouge pas', () => {
  // Un papier un peu gris et inégal, des lignes de texte, un tampon pâle.
  const page = (papier, encre) => { const p = new Page(); p.ajouter(pnm(200, 200, (x, y) => (y % 20 < 3 && x > 20 && x < 180 ? encre : y > 150 && y < 160 && x < 60 ? papier - 40 : papier + ((x * 13 + y * 7) % 7) - 3), { genre: 'P5' })); return p }
  const n = page(228, 40).blanchir()
  assert.deepEqual([n[231], n[225], n[255]], [255, 255, 255])
  assert.ok(n[40] < 12, `l’encre : ${n[40]}`)
  assert.ok(n[188] > 180 && n[188] < 235, `le tampon pâle se lit encore : ${n[188]}`)
  for (let v = 1; v < 256; v++) assert.ok(n[v] >= n[v - 1])
  const photo = new Page()
  photo.ajouter(pnm(200, 200, (x, y) => (x + y) / 400 * 200, { genre: 'P5' }))
  assert.equal(photo.blanchir(), null)
  // Ce qui y perdrait reste tel quel : un texte blanc sur un fond gris, une carte à motifs clairs, un papier de couleur.
  const couleurs = (de) => { const p = new Page(); p.ajouter(pnm(210, 210, (x, y, k) => de(x, y)[k])); return p.blanchir() }, gris = (v) => [v, v, v]
  assert.equal(couleurs((x, y) => (y % 20 < 3 ? gris(40) : y % 20 > 10 && y % 20 < 14 && x % 5 < 2 ? gris(255) : gris(200))), null)
  assert.equal(couleurs((x, y) => (y % 20 < 3 ? gris(40) : (x + y) % 9 < 2 ? [250, 232, 238] : [236, 205, 214])), null)
  assert.equal(couleurs((x, y) => (y % 20 < 3 ? gris(40) : [250, 235, 170])), null)
  // Un bandeau gris au texte blanc, sur une feuille ordinaire un peu crème : le papier blanchit, le bandeau et son texte se distinguent.
  const bandeau = couleurs((x, y) => (y < 30 ? (y % 10 < 3 && x % 5 < 2 ? [242, 240, 234] : gris(170)) : y % 20 < 3 ? gris(40) : [242, 240, 234]))
  assert.ok(bandeau[240] === 255 && bandeau[170] < 200, `${bandeau[240]} ${bandeau[170]}`)
  const blanche = new Page()
  blanche.ajouter(pnm(50, 50, () => 255))
  assert.ok(blanche.blanchir()[200] > 180, 'une page blanche ne devient pas noire')
})

// Une feuille de 40 points sur 20 : sa moitié gauche est rouge.
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAUACgDASIAAhEBAxEB/8QAFwABAQEBAAAAAAAAAAAAAAAAAAcGCP/EABgQAQADAQAAAAAAAAAAAAAAAAAHRYPD/8QAGAEAAgMAAAAAAAAAAAAAAAAAAwUEBgf/xAAcEQEAAQQDAAAAAAAAAAAAAAAAAQIDBTI0gbH/2gAMAwEAAhEDEQA/AMqAVtHUiIrfHopCbxFb49FIT7OkKVleZX15AAKWubwCto6kRFb49FIBPs6QpWV5lfXkAApa/9k=', 'base64')

test('les pages deviennent un PDF que tout le monde lit, à leur taille réelle', async () => {
  const octets = enPdf([{ octets: JPEG, px: [40, 20], mm: [210, 297] }, { octets: JPEG, px: [40, 20], mm: [100, 50], tour: 450 }]), pdf = await PDFDocument.load(octets, { updateMetadata: false }), pages = pdf.getPages()
  assert.deepEqual(pages.map((p) => [Math.round(p.getWidth() / 72 * 254), Math.round(p.getHeight() / 72 * 254), p.getRotation().angle]), [[2100, 2970, 0], [1000, 500, 90]])
  assert.deepEqual([pdf.getTitle(), pdf.getProducer()], [undefined, 'Établi'], 'un lecteur montre le nom du fichier, pas la date de la numérisation')
  // L'image y est telle quelle : rien n'est comprimé deux fois.
  assert.equal(Buffer.from(octets).toString('latin1').split(JPEG.toString('latin1')).length, 3)
  const d = dossierJetable('pdf'), c = join(d, 'a.pdf')
  writeFileSync(c, octets)
  if (la('qpdf')) execFileSync('qpdf', ['--check', c], { stdio: 'pipe' }) // il échoue à la moindre irrégularité
  if (!la('pdftoppm')) return
  const { stderr } = spawnSync('pdftoppm', ['-r', '20', c, join(d, 'p')], { encoding: 'utf8' }), image = (n) => { const p = new Page(); p.ajouter(readFileSync(join(d, `p-${n}.ppm`))); return p }
  assert.equal(stderr, '')
  const [un, deux] = [image(1), image(2)], rouge = (p, x, y) => { const i = (Math.floor(p.h * y) * p.l + Math.floor(p.l * x)) * 3; return p.points[i] > 150 && p.points[i + 1] < 80 }
  assert.deepEqual([rouge(un, 0.2, 0.5), rouge(un, 0.8, 0.5)], [true, false])
  assert.deepEqual([deux.l < deux.h, rouge(deux, 0.5, 0.2), rouge(deux, 0.5, 0.8)], [true, true, false], 'tournée d’un quart vers la droite')
})

// ---------- les scanners ----------
const HP = `
All options specific to device \`hpaio:/usb/Exemple_2100_series?serial=XX':
  Scan mode:
    --mode Lineart|Gray|Color [Lineart]
        Selects the scan mode (e.g., lineart, monochrome, or color).
    --resolution 75|100|150|200|300|600|1200dpi [75]
        Sets the resolution of the scanned image.
  Advanced:
    --compression None|JPEG [JPEG]
    --jpeg-quality 0..100 [inactive]
  Geometry:
    -l 0..215.9mm [0]
    -t 0..297.011mm [0]
    -x 0..215.9mm [215.9]
    -y 0..297.011mm [297.011]
`
test('les réglages d’un scanner se lisent tels que SANE les écrit, d’une marque à l’autre', () => {
  assert.deepEqual(lireOptions(HP), { modes: { couleur: 'Color', gris: 'Gray' }, finesses: [75, 100, 150, 200, 300, 600, 1200], largeur: 215.9, hauteur: 297.011, vitre: '' })
  const autre = lireOptions('    --mode Black & White|True Gray|24bit Color[Fast] [24bit Color[Fast]]\n    --resolution 50..600dpi (in steps of 1) [200]\n    --source ADF Front|FlatBed|ADF Duplex [ADF Front]\n    -x 0..210mm (in steps of 0.1) [210]\n')
  assert.deepEqual([autre.modes, autre.finesses, autre.vitre, autre.hauteur], [{ couleur: '24bit Color[Fast]', gris: 'True Gray' }, { min: 50, max: 600 }, 'FlatBed', 297])
  assert.deepEqual([[300, [75, 150, 300, 600]], [200, [75, 150, 300]], [600, [75, 300]], [150, { min: 200, max: 600 }], [300, []]].map((x) => finesseDe(...x)), [300, 300, 300, 200, 300])
  const l = lireListe(`== hpaio:/usb/Exemple_2100_series?serial=XX\tHewlett-Packard\tExemple_2100_series\tall-in-one\n${HP}\n== v4l:/dev/video0\tNoname\tCaméra\tvirtual device\n    --mode Color [Color]\n== vide:1\tX\tY\tz\n`, 'serveur')
  assert.deepEqual(l.map((s) => [s.id, s.nom]), [['serveur:hpaio:/usb/Exemple_2100_series?serial=XX', 'Hewlett-Packard Exemple 2100 series']], 'ni la caméra, ni celui qui ne répond pas')
  assert.deepEqual(lireListe('', 'ici'), [])
})

const SANE = la('scanimage') ? false : 'scanimage n’est pas installé'
/** SANE, avec ses scanners d'essai et aucun autre. */
function saneEssai(t) {
  const d = dossierJetable('sane')
  writeFileSync(join(d, 'dll.conf'), 'test\n')
  writeFileSync(join(d, 'test.conf'), '')
  const avant = process.env.SANE_CONFIG_DIR
  process.env.SANE_CONFIG_DIR = d
  t?.after(() => { if (avant === undefined) delete process.env.SANE_CONFIG_DIR; else process.env.SANE_CONFIG_DIR = avant })
  return d
}
const recevoir = async (n, o) => { const p = new Page(), r = await n.numeriser(o, (m) => p.ajouter(m)); return { p, r } }

test('ce que dit un serveur piégé ne retient personne', () => {
  const vite = (texte) => { const t = performance.now(), l = lireListe(texte, 'serveur'); assert.ok(performance.now() - t < 500, `${Math.round(performance.now() - t)} ms`); return l }
  for (const x of [' [ ]x', ' [', ']', ' ', '|', '1 ', '..1']) for (const nom of ['--mode ', '--source ', '--resolution ', '-x ']) assert.deepEqual(vite(`== a\tb\tc\n    ${nom}${x.repeat(3e5)}`), [])
  assert.deepEqual(vite('== '.repeat(5e5)), [])
  const bon = 'Exemple\t2100\n    --mode Gray|Color [Gray]\n    --resolution 75|300dpi [75]\n'
  assert.equal(vite(Array.from({ length: 3000 }, (_, i) => `== a:${i}\t${bon}`).join('')).length, 20)
  assert.equal(vite(`== a\tExemple\t${'x'.repeat(1e5)}\n    --mode Gray [Gray]\n`)[0].nom.length, 80)
})

test('un scanner de cet ordinateur : trouvé, retenu, et une page arrive en entier', { skip: SANE, timeout: 60000 }, async (t) => {
  saneEssai(t)
  const config = dossierJetable('config'), n = new Numerisation(config)
  assert.deepEqual(await n.connus(), { scanners: [], serveur: null })
  const { scanners, soucis } = await n.chercher()
  assert.deepEqual([scanners.map((s) => s.id), soucis], [['ici:test:0', 'ici:test:1'], []])
  assert.equal((await new Numerisation(config).connus()).scanners.length, 2, 'la prochaine fenêtre s’ouvre sans chercher')
  const { p, r } = await recevoir(n, { id: 'ici:test:0', couleur: true, finesse: 150, largeur: 100, hauteur: 150 })
  assert.deepEqual([r, p.canaux, p.lignes === p.h, Math.round(p.l / 150 * 25.4), Math.round(p.h / 150 * 25.4)], [{ finesse: 150, largeur: 100, hauteur: 150 }, 3, true, 100, 150])
  assert.equal((await recevoir(n, { id: 'ici:test:0', couleur: false, finesse: 75 })).p.canaux, 1)
  await assert.rejects(recevoir(n, { id: 'ici:autre' }), /n’est plus connu/)
  // Deux pages à la fois, non ; et l'on peut arrêter.
  const longue = recevoir(n, { id: 'ici:test:0', finesse: 1200, largeur: 200, hauteur: 200 })
  await new Promise((ok) => { setTimeout(ok, 150) })
  await assert.rejects(recevoir(n, { id: 'ici:test:0' }), /déjà en train/)
  n.arreter()
  await assert.rejects(longue, /Arrêté/)
  assert.equal((await recevoir(n, { id: 'ici:test:0', finesse: 75 })).p.lignes > 100, true, 'le suivant repart')
})

test('ce qu’il faut installer là-bas : rien de trop, et l’imprimante imprime toujours', () => {
  const d = dossierJetable('paquets'), outils = join(d, 'outils'), usb = join(d, 'usb'), files = join(d, 'printers.conf'), ecrire = (nom, t) => writeFileSync(join(outils, nom), `#!/bin/bash\n${t}\n`, { mode: 0o755 })
  mkdirSync(outils)
  for (const x of ['cat', 'cut', 'grep']) symlinkSync(execFileSync('bash', ['-c', `command -v ${x}`], { encoding: 'utf8' }).trim(), join(outils, x))
  const il = (...poses) => { ecrire('dpkg-query', `case " ${poses.join(' ')} " in *" \${!#} "*) printf 'ii ';; *) exit 1;; esac`); return execFileSync('/bin/bash', ['-euc', `source <(/usr/bin/sed '$d' "$1"); paquets_scanner`, '_', resolve('paquet', 'serveur')], { encoding: 'utf8', env: { PATH: outils, ETABLI_USB: usb, ETABLI_FILES: files } }).split('\n').filter(Boolean) }
  assert.deepEqual(il(), ['sane-utils'])
  // Une imprimante HP, puis une file qui lui parle par USB : « ipp-usb » la lui prendrait.
  for (const [n, v] of [['1-1', '1d6b'], ['1-2', '03f0']]) { mkdirSync(join(usb, n), { recursive: true }); writeFileSync(join(usb, n, 'idVendor'), `${v}\n`) }
  assert.deepEqual(il(), ['sane-utils', 'libsane-hpaio'])
  writeFileSync(files, '<Printer Bureau>\nDeviceURI usb://Exemple/2100?serial=0000\n</Printer>\n')
  assert.deepEqual(il(), ['sane-utils', 'libsane-hpaio'], 'ce système n’a pas « ipp-usb »')
  ecrire('apt-cache', '')
  assert.deepEqual(il(), ['sane-utils', 'libsane-hpaio', 'ipp-usb-'])
  assert.deepEqual(il('ipp-usb'), ['sane-utils', 'libsane-hpaio'], 'il y est déjà : on ne le retire pas')
  ecrire('scanimage', '')
  assert.deepEqual([il('libsane-hpaio'), il()], [[], ['libsane-hpaio', 'ipp-usb-']])
})

test('un scanner branché ailleurs : la clé d’Établi ne peut là-bas que numériser', { skip: SANE || (existsSync('/usr/sbin/sshd') ? false : 'sshd n’est pas installé'), timeout: 90000 }, async (t) => {
  const sane = saneEssai(), config = dossierJetable('config'), n = new Numerisation(config), publique = /'(.*)'/.exec(await n.commande('https://exemple.fr'))[1], d = dossierJetable('la-bas'), outil = join(d, 'scanner')
  assert.equal(await n.commande('https://exemple.fr'), `wget -qO- https://exemple.fr/serveur | sudo bash -s -- scanner '${publique}'`)
  // Le programme que pose le vrai script, tel quel.
  const vus = join(dossierJetable('vus'), 'liste')
  writeFileSync(outil, execFileSync('bash', ['-c', `source <(sed '$d' "$1"); outil_scanner "$2"`, '_', resolve('paquet', 'serveur'), vus], { encoding: 'utf8' }), { mode: 0o755 })
  const s = await serveurSsh(t, `restrict,command="${outil}" ${publique}`, [`SetEnv SANE_CONFIG_DIR=${sane}`]), utilisateur = userInfo().username
  delete process.env.SANE_CONFIG_DIR
  const versServeur = n.versServeur.bind(n)
  n.versServeur = (serveur, ...mots) => versServeur({ ...serveur, utilisateur }, ...mots)
  assert.deepEqual((await n.relier({ hote: '127.0.0.1', ...lireLigne(s.ligne) })).map((x) => x.id), ['serveur:test:0', 'serveur:test:1'])
  const { p, r } = await recevoir(n, { id: 'serveur:test:0', couleur: true, finesse: 100, largeur: 100, hauteur: 120 })
  assert.deepEqual([r.finesse, p.lignes === p.h, Math.round(p.l / 100 * 25.4)], [100, true, 100])
  // Seulement avec un scanner qu'il a trouvé lui-même : un pilote prendrait aussi une adresse, et irait y demander n'importe quoi.
  assert.equal(readFileSync(vus, 'utf8'), 'test:0\ntest:1\n')
  for (const appareil of ['test:7', 'airscan:escl:x:http://127.0.0.1:631/admin', 'escl:http://127.0.0.1:631', 'v4l:/dev/video0', 'v4l', 'net:192.0.2.1:test:0', '.*', 'test:[01]']) assert.match((await new Promise((ok) => { n.versServeur({ hote: '127.0.0.1', ...lireLigne(s.ligne) }, 'numeriser', 'Gray', 100, 100, 100, '', appareil).then(([ssh, a]) => execFile(ssh, a, { timeout: 15000 }, (e, _s, stderr) => ok(`${e?.code} ${stderr}`))) })), /^(3 Appareil inconnu ici|2 Demande refusée)/, appareil)
  // Le nom qu'un scanner donne à ses réglages peut avoir des crochets, des parenthèses, des espaces.
  for (const mode of ['24bit Color[Fast]', 'Color (24 bit)', 'Black & White']) assert.doesNotMatch((await new Promise((ok) => { n.versServeur({ hote: '127.0.0.1', ...lireLigne(s.ligne) }, 'numeriser', mode, 100, 100, 100, '', 'test:0').then(([ssh, a]) => execFile(ssh, a, { timeout: 15000 }, (_e, _s, stderr) => ok(stderr))) })), /Demande refusée/, mode)
  // Une clé volée : ni terminal, ni fichier, ni option glissée à scanimage.
  const { serveur } = await n.lire(), demander = async (demande) => { const [ssh, a] = await n.versServeur(serveur, demande); return new Promise((ok) => { execFile(ssh, a, { timeout: 15000 }, (e, stdout, stderr) => ok({ code: e?.code ?? 0, stdout, stderr })) }) }
  const passe = join(d, 'passe')
  for (const x of ['', 'id', `touch ${passe}`, `scanners; touch ${passe}`, `numeriser|Color|100|100|100||$(touch ${passe})`, `numeriser|Color|100|100|100||\`touch ${passe}\``, `numeriser|Color; touch ${passe}|100|100|100||test:0`, 'numeriser|Color|100|100|100||--batch=/tmp/x', `numeriser|Color|100|100|100|--output-file=${passe}|test:0`, 'numeriser|Color|100|100|100||net:exemple.fr:test', `numeriser|Color|100|100|1e9||test:0`]) {
    const r = await demander(x)
    assert.ok(r.code !== 0 || /^== test:0/.test(r.stdout) === false, `refusé : ${x}`)
    assert.ok(!/uid=/.test(r.stdout + r.stderr))
    assert.equal(existsSync(passe), false, x)
  }
  // Rien n'est resté là-bas ; et la clé n'est lue que par nous.
  assert.deepEqual(readdirSync(d), ['scanner'])
  assert.equal(statSync(join(config, 'scanner', 'cle_ssh')).mode & 0o777, 0o600)
  // Un autre serveur à sa place, puis plus de serveur.
  s.changerIdentite()
  await assert.rejects(recevoir(n, { id: 'serveur:test:0' }), /n’est pas celui que vous aviez relié/)
  s.arreter()
  await new Promise((ok) => { setTimeout(ok, 300) })
  await assert.rejects(recevoir(n, { id: 'serveur:test:0' }), /ne répond pas/)
  await n.delier()
  assert.deepEqual([await n.connus(), existsSync(join(config, 'scanner', 'cle_ssh'))], [{ scanners: [], serveur: null }, false])
})

test('ce que SANE refuse se dit en clair', { skip: SANE, timeout: 60000 }, async (t) => {
  // Un faux scanimage, qui se plaint comme le vrai.
  const d = dossierJetable('faux'), avant = process.env.PATH, dire = (texte, code = 1) => writeFileSync(join(d, 'scanimage'), `#!/bin/sh\necho '${texte}' >&2\nexit ${code}\n`, { mode: 0o755 })
  mkdirSync(join(d, 'config', 'scanner'), { recursive: true })
  writeFileSync(join(d, 'config', 'scanner', 'scanner.json'), JSON.stringify({ connus: [{ id: 'ici:x', ou: 'ici', appareil: 'x', nom: 'X', ...lireOptions(HP) }] }))
  process.env.PATH = `${d}:${avant}`
  t.after(() => { process.env.PATH = avant })
  const n = new Numerisation(join(d, 'config'))
  for (const [plainte, dit] of [['scanimage: sane_start: Scanner cover is open', /couvercle/], ['scanimage: open of device x failed: Device busy', /occupé/], ['scanimage: open of device x failed: Access to resource has been denied', /usermod/], ['scanimage: open of device x failed: Invalid argument', /appuyez sur son bouton/], ['scanimage: sane_read: Error during device I/O', /appuyez sur son bouton/], ['scanimage: quelque chose de neuf', /a renoncé : quelque chose de neuf/]]) {
    dire(plainte)
    await assert.rejects(n.numeriser({ id: 'ici:x' }, () => {}), dit)
  }
  dire('', 0)
  await assert.rejects(n.numeriser({ id: 'ici:x' }, () => {}), /s’est arrêté/, 'rien n’est arrivé : ce n’est pas une page')
  // Il n'en finit pas : la fenêtre n'attend pas qu'il ait rempli la mémoire.
  writeFileSync(join(d, 'scanimage'), "#!/bin/sh\nprintf 'P6\\n10 10\\n255\\n'\nexec cat /dev/zero\n", { mode: 0o755 })
  await assert.rejects(n.numeriser({ id: 'ici:x' }, () => {}), /ne finit pas/)
  process.env.PATH = '/nulle/part'
  assert.match((await n.chercher()).soucis[0].dit, /sudo apt install sane-utils/)
})
