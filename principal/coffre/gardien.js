// Le gardien : un programme à part, le seul où la clé du coffre existe, le seul qui lit les documents en clair.
// La fenêtre du coffre lui parle directement, sans passer par le reste d'Établi. Verrouiller, c'est l'arrêter :
// le système reprend sa mémoire, clé comprise. JavaScript ne sait pas effacer une clé ; finir, si.

import { chmod, mkdir, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Coffre } from './coffre.js'
import { couper, normaliser, recoller, solidite, tirer } from './mots.js'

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
  solidite: (phrase) => solidite(String(phrase)),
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
  /** Une copie faite par la fenêtre (marquée d'un filigrane) : elle seule sort, et c'est noté. */
  exporterCopie: async (id, chemin, octets, note) => {
    await writeFile(String(chemin), Buffer.from(octets), { mode: 0o600 })
    await coffre.changer(() => coffre.noter(`Copie marquée sortie : ${String(note).slice(0, 200)}`, coffre.trouver(id).nom))
  },
  modifier: (id, champs) => coffre.modifier(id, champs),
  remplacer: (id, octets, champs) => coffre.remplacer(id, Buffer.from(octets), champs),
  jeter: (id) => coffre.jeter(id),
  reprendre: (id) => coffre.reprendre(id),
  effacer: (id) => coffre.effacer(id),
  verifier: (dire) => coffre.verifier(dire),

  manquants: (racine, phrase) => (phrase ? avecPhrase(() => coffre.manquants(String(racine), phrase)) : coffre.manquants(String(racine))),
  reprendreDe: (racine, ids, phrase) => (phrase ? avecPhrase(() => coffre.reprendreDe(String(racine), ids, phrase)) : coffre.reprendreDe(String(racine), ids)),

  changerPhrase: (ancienne, neuve) => avecPhrase(() => coffre.changerPhrase(ancienne, neuve)),
  secours: async (phrase, deux) => { const mots = await avecPhrase(() => coffre.secours(phrase)); return deux ? couper(mots) : [mots] },
  feuilleFaite: () => coffre.feuilleFaite(),
  renouveler: (phrase, dire) => avecPhrase(async () => { await coffre.renouveler(phrase, dire) }),

  /** Pour un format qu'Établi ne montre pas : une copie en mémoire vive, en lecture seule, qui part au verrouillage. */
  montrerAilleurs: async (id) => {
    const { nom, octets } = await coffre.lire(id), d = join(voir, randomBytes(8).toString('hex')), c = join(d, nom)
    await mkdir(d, { recursive: true, mode: 0o700 }).catch(() => { throw new Error('Cet ordinateur n’a pas de dossier en mémoire vive : sortez plutôt une copie.') })
    await writeFile(c, octets, { mode: 0o600, flag: 'wx' })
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
  // Avant de finir : ce qui s'écrit s'achève.
  if (data === 'finir') { await coffre.tour.catch(() => {}); coffre.fermer(); parent.postMessage('fini'); process.exit(0) }
})
