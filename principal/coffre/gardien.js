// Le gardien : un programme à part, le seul où la clé du coffre existe, le seul qui lit les documents en clair.
// La fenêtre du coffre lui parle directement, sans passer par le reste d'Établi. Verrouiller, c'est l'arrêter :
// le système reprend sa mémoire, clé comprise. JavaScript ne sait pas effacer une clé ; finir, si.

import { writeFileSync } from 'node:fs'
import { chmod, mkdir, readFile, stat, statfs } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { basename, dirname, join } from 'node:path'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Coffre, MONTRABLE, sortir, typeDe } from './coffre.js'
import { Exemplaires } from './exemplaires.js'
import { couper, normaliser, recoller, tirer } from './mots.js'

// S'il plantait, rien de sa mémoire n'irait sur le disque : ni dans une image, ni chez qui les ramasse (apport, systemd-coredump).
try { writeFileSync('/proc/self/coredump_filter', '0') } catch { /* un système qui n'en a pas */ }

const { racine, memoire, voir, travail } = JSON.parse(process.argv[2])
const coffre = new Coffre(racine, { memoire, ...(travail ? { travail } : {}) })
const parent = process.parentPort
// Le réseau des preuves de date : le gardien n'en a pas, il demande au processus principal. Il n'envoie que des empreintes.
const demandes = new Map()
let numero = 0
const exemplaires = new Exemplaires(coffre, (quoi, ...donnees) => new Promise((ok, ko) => { demandes.set(++numero, { ok, ko }); parent.postMessage({ demande: numero, quoi, donnees }) }))
// Un changement de clé coupé net par un verrouillage ou une panne : il se termine, ou s'efface, avant toute réponse.
const pret = Coffre.reparer(racine).catch(() => {})

// Vérifier une phrase demande un gigaoctet : il est rendu tout de suite, et non quand JavaScript y pensera.
setFlagsFromString('--expose-gc')
const ramasser = runInNewContext('gc')
const avecPhrase = async (action) => { try { return await action() } finally { setTimeout(ramasser, 50); setTimeout(ramasser, 200) } }
const ouvrir = (action) => avecPhrase(async () => { const r = await action(); parent.postMessage('ouvert'); setTimeout(suivre, 4000); return r })
/** Les preuves qui attendent leur bloc : à l'ouverture, puis chaque demi-heure. Le coffre n'en reste pas ouvert plus longtemps. */
let suite = null
async function suivre() {
  clearTimeout(suite)
  try { if (coffre.ouvert && await exemplaires.suivre()) dehors?.postMessage({ evenement: 'preuves' }) } catch { /* la prochaine fois */ }
  suite = setTimeout(suivre, 30 * 60 * 1000)
}
let dehors = null // la ligne de la fenêtre
/** Ce que la fenêtre ne peut pas dire d'un document : qu'il est l'exemplaire de quelqu'un, qu'il a sa preuve, ni depuis quand il est là. */
const ORDINAIRE = { exemplaire: null, preuve: null, ajoute: undefined }
/** Où enregistrer, tel que la fenêtre l'a demandé (« ou », dans fenetre.js) : { chemin, remplacer }. */
const place = (p) => [String(p.chemin), { remplacer: p.remplacer === true }]

const actions = {
  existe: () => Coffre.existe(racine),
  proposer: () => tirer(),
  memePhrase: (une, autre) => normaliser(une) === normaliser(autre),
  recoller: (une, autre) => recoller(une, autre),

  creer: (phrase) => ouvrir(() => coffre.creer(phrase)),
  ouvrir: (phrase) => ouvrir(() => coffre.ouvrir(phrase)),
  ouvrirAvecMots: (mots, phrase) => ouvrir(() => coffre.ouvrirAvecMots(mots, phrase)),

  etat: () => coffre.etat(),
  lister: (options) => coffre.lister(options),
  journal: () => coffre.journal(),
  ajouter: (chemin, champs) => coffre.ajouter({ ...champs, ...ORDINAIRE, chemin: String(chemin) }),
  ecrire: (nom, octets, champs) => coffre.ajouter({ ...champs, ...ORDINAIRE, nom: String(nom), octets: Buffer.from(octets) }),
  lire: (id) => coffre.lire(id),
  exporter: (id, p) => coffre.exporter(id, ...place(p)),
  modifier: (id, champs) => coffre.modifier(id, champs),
  classer: (liste) => coffre.classer(liste),
  remplacer: (id, octets, champs) => coffre.remplacer(id, Buffer.from(octets), champs),
  jeter: (id) => coffre.jeter(id),
  reprendre: (id) => coffre.reprendre(id),
  effacer: (id) => coffre.effacer(id),
  verifier: (dire) => coffre.verifier(dire),

  // ---------- les exemplaires, la signature, la date (exemplaires.js) ----------
  /** Un fichier hors du coffre, dont on veut un exemplaire, ou dont on cherche à qui il est. Il n'y entre pas. */
  lireDehors: async (chemin) => {
    const c = String(chemin), s = await stat(c).catch((e) => { throw new Error(e.code === 'ENOENT' ? 'Ce fichier n’est plus là : il a été déplacé, renommé ou supprimé.' : 'Établi n’a pas le droit de lire ce fichier.') })
    if (!s.isFile()) throw new Error('Un dossier ne se regarde pas d’un coup : choisissez un fichier.')
    if (s.size > MONTRABLE) throw new Error('Ce fichier est trop gros : 200 Mo au plus.')
    return { nom: basename(c), type: typeDe(c), octets: await readFile(c).catch(() => { throw new Error('Établi n’a pas le droit de lire ce fichier.') }) }
  },
  preparerExemplaire: () => exemplaires.preparer(),
  sortirExemplaire: (p, x) => exemplaires.sortir({ ...x, chemin: String(p.chemin), remplacer: p.remplacer === true }),
  exemplaires: (options) => exemplaires.lister(options),
  exemplaire: (id) => exemplaires.un(id),
  corrigerExemplaire: (id, champs) => exemplaires.corriger(id, champs),
  identifier: (trouve) => exemplaires.identifier(trouve),
  chercherReference: (tape) => exemplaires.chercher(tape),
  signature: () => exemplaires.signature,
  creerSignature: (champs) => exemplaires.creerSignature(champs),
  certificat: (p) => exemplaires.certificat(...place(p)),
  prouver: async (id) => { const r = await exemplaires.prouver(id); clearTimeout(suite); suite = setTimeout(suivre, 20 * 60 * 1000); return r },
  suivre: () => exemplaires.suivre(),
  preuveDans: (id, p) => exemplaires.preuveDans(id, ...place(p)),
  admettre: () => coffre.admettre(),

  manquants: (racine, phrase) => (phrase ? avecPhrase(() => coffre.manquants(String(racine), phrase)) : coffre.manquants(String(racine))),
  reprendreDe: (racine, ids, phrase) => (phrase ? avecPhrase(() => coffre.reprendreDe(String(racine), ids, phrase)) : coffre.reprendreDe(String(racine), ids)),

  changerPhrase: (ancienne, neuve) => avecPhrase(() => coffre.changerPhrase(ancienne, neuve)),
  secours: async (phrase, deux) => { const mots = await avecPhrase(() => coffre.secours(phrase)); return deux ? couper(mots) : [mots] },
  feuilleFaite: () => coffre.feuilleFaite(),
  renouveler: (phrase, neuve, dire) => avecPhrase(async () => { await coffre.renouveler(phrase, neuve, dire) }),
  arreter: () => coffre.arreter(),

  /** Pour un format qu'Établi ne montre pas : une copie en mémoire vive, en lecture seule, qui part au verrouillage. */
  montrerAilleurs: async (id) => {
    const document = coffre.trouver(id), { nom } = document, d = join(voir, randomBytes(8).toString('hex')), c = join(d, nom)
    // Un vrai dossier en mémoire (tmpfs, ramfs), et non sur un disque qui en porterait le nom.
    if (![0x01021994, 0x858458f6].includes((await statfs(dirname(voir)).catch(() => null))?.type)) throw new Error('Cet ordinateur n’a pas de dossier en mémoire vive : sortez plutôt une copie.')
    await mkdir(d, { recursive: true, mode: 0o700 })
    await coffre.chacun(() => sortir(c, coffre.morceaux(document))).catch((e) => { throw e.code === 'ENOSPC' ? new Error('Ce document est trop gros pour la mémoire vive : sortez plutôt une copie.') : e })
    await chmod(c, 0o400)
    await coffre.changer(() => coffre.noter('Ouvert dans une autre application', nom))
    parent.postMessage({ montrer: c })
  },
}
const LONGUES = new Set(['verifier', 'renouveler'])
/**
 * D'un programme à l'autre, des octets partent avec tout le bloc de mémoire où ils sont : Node range les petits à plusieurs dans le
 * même. Ceux d'un document ont donc le leur, sans rien autour.
 */
const seuls = (v) => (v?.octets?.buffer && v.octets.byteLength !== v.octets.buffer.byteLength ? { ...v, octets: new Uint8Array(v.octets) } : v)

function brancher(port) {
  dehors = port
  port.on('message', async ({ data: { id, action, donnees = [] } }) => {
    const vivant = setInterval(() => parent.postMessage('occupe'), 5000)
    try {
      if (!Object.hasOwn(actions, action)) throw new Error('Action inconnue.')
      await pret
      const dire = (etape) => { parent.postMessage('occupe'); port.postMessage({ id, etape }) }
      port.postMessage({ id, valeur: seuls(await actions[action](...donnees, ...(LONGUES.has(action) ? [dire] : []))) })
    } catch (e) {
      port.postMessage({ id, erreur: e?.message ?? String(e), code: e?.code ?? null })
    } finally { clearInterval(vivant) }
  })
  port.start()
}
parent.on('message', async ({ data, ports }) => {
  if (data?.reponse) { const d = demandes.get(data.reponse); demandes.delete(data.reponse); return 'erreur' in data ? d?.ko(Object.assign(new Error(data.erreur), { code: 'reseau' })) : d?.ok(data.valeur) }
  if (data === 'port') brancher(ports[0])
  // On va couper : ce qui est long laisse la place à ce qui reste à enregistrer. Ou finalement non.
  if (data === 'presser') coffre.presser()
  if (data === 'relacher') coffre.presse = false
  // Avant de finir : une note qui s'écrit s'achève, ce qui est long s'arrête.
  if (data === 'finir') { await coffre.finir(); process.exit(0) }
})
