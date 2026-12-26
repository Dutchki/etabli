// Ce qui sort du coffre en clair : une copie, là où on le dit, ou des feuilles à l'imprimante. Rien n'en sort autrement, sauf un
// exemplaire (exemplaires.js). Et ce qui y entre laisse son original en clair sur le disque : proposer de ne pas l'y laisser.

import { message, tenter } from '../commun/dialogue.js'
import { pluriel } from '../commun/html.js'
import { imprimer } from '../commun/imprimer.js'
import { demander, gardien, visionneuse } from './liens.js'

/** Où l'a-t-on mis ? « Montrer » ouvre son dossier. */
export const direSorti = (chemin, quoi = `« ${chemin.split('/').at(-1)} »`) => message(`${quoi} est sorti du coffre, en clair`, ['Montrer', () => demander('montrer', chemin)])

/** Une copie d'un document, là où la personne le dit. */
export async function sortirOriginal(id, nom) {
  const ou = await demander('ou', nom)
  if (!ou) return
  await gardien('exporter', id, ou)
  direSorti(ou.chemin)
}

/** Du gardien au service d'impression, tout droit : rien n'en passe par le reste d'Établi. */
const VOIE = { lister: () => gardien('imprimantes'), capacites: (nom) => gardien('capacites', nom), envoyer: (quoi, o) => gardien('imprimer', quoi, o) }
const PREVENIR = 'Le service d’impression de l’ordinateur garde sa copie du document un moment, une journée d’ordinaire, là où seul l’administrateur peut la lire.'
/** Un document du coffre, ou ce qu'on vient d'en faire (`octets`). Une photo est d'abord mise en page, dans un cadre à elle. */
export async function imprimerPapier({ id = null, nom, type = 'application/pdf', octets = null, pages = 0, reelle = true, prudent = false }) {
  if (type.startsWith('image/')) {
    const v = visionneuse(document.body, { cache: true })
    try { ({ octets, pages } = await v.demander({ sorte: 'enPdf', nom, type, octets: octets ?? (await gardien('lire', id)).octets }, 'enPdf', undefined, { patience: 60000 })) } finally { v.retirer() }
  }
  return imprimer({ nom, ...(octets ? { octets } : {}), id }, { voie: VOIE, dit: PREVENIR, reelle, pages, prudent })
}

/** Les originaux qu'on vient d'apporter sont encore en clair : proposer de les mettre à la corbeille du bureau. */
export function proposerCorbeille(dit, chemins) {
  message(dit, [chemins.length > 1 ? 'Les mettre à la corbeille' : 'Le mettre à la corbeille', tenter(async () => {
    const { jetes, restent } = await demander('jeterOriginaux', chemins)
    message([jetes && `${pluriel(jetes, 'original', 'originaux')} à la corbeille du bureau. Videz-la pour ${jetes > 1 ? 'les ' : 'l’'}effacer.`, restent && `${restent > 1 ? `${restent} originaux n’ont` : 'L’original n’a'} pas pu y aller, et ${restent > 1 ? 'sont restés où ils étaient : supprimez-les' : 'est resté où il était : supprimez-le'} vous-même.`].filter(Boolean).join(' '))
  })])
}
