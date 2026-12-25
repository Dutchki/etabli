// Le gardien : un programme à part, le seul où la clé du coffre existe, le seul qui lit les documents en clair.
// La fenêtre du coffre lui parle directement, sans passer par le reste d'Établi. Verrouiller, c'est l'arrêter :
// le système reprend sa mémoire, clé comprise. JavaScript ne sait pas effacer une clé ; finir, si.

import { writeFileSync } from 'node:fs'
import { chmod, mkdir, statfs } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { dirname, join } from 'node:path'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Coffre, sortir } from './coffre.js'
import { couper, normaliser, recoller, tirer } from './mots.js'

// S'il plantait, rien de sa mémoire n'irait sur le disque : ni dans une image, ni chez qui les ramasse (apport, systemd-coredump).
try { writeFileSync('/proc/self/coredump_filter', '0') } catch { /* un système qui n'en a pas */ }

const { racine, memoire, voir, travail } = JSON.parse(process.argv[2])
const coffre = new Coffre(racine, { memoire, ...(travail ? { travail } : {}) })
const parent = process.parentPort
// Un changement de clé coupé net par un verrouillage ou une panne : il se termine, ou s'efface, avant toute réponse.
const pret = Coffre.reparer(racine).catch(() => {})

// Vérifier une phrase demande un gigaoctet : il est rendu tout de suite, et non quand JavaScript y pensera.
setFlagsFromString('--expose-gc')
const ramasser = runInNewContext('gc')
const avecPhrase = async (action) => { try { return await action() } finally { setTimeout(ramasser, 50); setTimeout(ramasser, 200) } }
const ouvrir = (action) => avecPhrase(async () => { const r = await action(); parent.postMessage('ouvert'); return r })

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
  ajouter: (chemin, champs) => coffre.ajouter({ ...champs, chemin: String(chemin) }),
  ecrire: (nom, octets, champs) => coffre.ajouter({ ...champs, nom: String(nom), octets: Buffer.from(octets) }),
  lire: (id) => coffre.lire(id),
  exporter: (id, chemin) => coffre.exporter(id, String(chemin)),
  exporterCopie: (id, chemin, octets, note) => coffre.exporterCopie(id, String(chemin), Buffer.from(octets), note),
  modifier: (id, champs) => coffre.modifier(id, champs),
  classer: (liste) => coffre.classer(liste),
  remplacer: (id, octets, champs) => coffre.remplacer(id, Buffer.from(octets), champs),
  jeter: (id) => coffre.jeter(id),
  reprendre: (id) => coffre.reprendre(id),
  effacer: (id) => coffre.effacer(id),
  verifier: (dire) => coffre.verifier(dire),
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

function brancher(port) {
  port.on('message', async ({ data: { id, action, donnees = [] } }) => {
    const vivant = setInterval(() => parent.postMessage('occupe'), 5000)
    try {
      if (!Object.hasOwn(actions, action)) throw new Error('Action inconnue.')
      await pret
      const dire = (etape) => { parent.postMessage('occupe'); port.postMessage({ id, etape }) }
      port.postMessage({ id, valeur: await actions[action](...donnees, ...(LONGUES.has(action) ? [dire] : [])) })
    } catch (e) {
      port.postMessage({ id, erreur: e?.message ?? String(e), code: e?.code ?? null })
    } finally { clearInterval(vivant) }
  })
  port.start()
}
parent.on('message', async ({ data, ports }) => {
  if (data === 'port') brancher(ports[0])
  // On va couper : ce qui est long laisse la place à ce qui reste à enregistrer. Ou finalement non.
  if (data === 'presser') coffre.presser()
  if (data === 'relacher') coffre.presse = false
  // Avant de finir : une note qui s'écrit s'achève, ce qui est long s'arrête.
  if (data === 'finir') { await coffre.finir(); process.exit(0) }
})
