// Ce qu'on fait d'un dossier, dans Documents comme dans le coffre : en créer un, le renommer, le mettre dans un autre, le
// supprimer sans rien perdre de ce qu'il contient, y glisser un document.

import { cheminPropre, court, dedans, joindre, lisible, parent, suivre } from './chemins.js'
import { confirmer, message, saisir, tenter } from './dialogue.js'
import { PRIS, choisirDossier, connu, nouveauDossier } from './dossiers.js'
import { pluriel } from './html.js'

/**
 * @param {object} o
 * @param {import('./explorateur.js').Explorateur} o.ex
 * @param {() => { cle: string, dossier: string }[]} o.tous
 * @param {() => string[]} o.noms  tous les chemins
 * @param {(avant: string, apres: string, dit: string) => Promise<void>} o.porter  un dossier et ce qu'il contient changent de chemin
 * @param {(avant: string, haut: string, dit: string) => Promise<void>} o.defaire  un dossier disparaît ; ce qu'il contenait passe dans `haut`
 * @param {(chemin: string, dit: string) => Promise<void>} o.creer
 * @param {(x: object, la: string) => Promise<void>} o.mettre  un document va dans un dossier
 * @returns {{ deposer: (pris: string, la: string) => Promise<void>, actions: Record<string, (b: HTMLElement) => Promise<void>> }}
 */
export function gestesDossiers({ ex, tous, noms, porter, defaire, creer, mettre }) {
  /** Le dossier d'un bouton ; sans rien qui le dise, celui où l'on est. */
  const cheminDe = (b) => b?.dataset.chemin ?? b?.closest('[data-dossier]')?.dataset.dossier ?? ex.ou
  /** On reste où l'on était, même si le dossier vient de changer de nom. */
  const rester = (avant, apres) => { if (ex.ici && dedans(ex.ici, avant)) { ex.ici = suivre(ex.ici, avant, apres); ex.o.surEtat?.() } }
  const mettreDans = async (avant, la) => { const apres = joindre(la, court(avant)); rester(avant, apres); await porter(avant, apres, la ? `« ${court(avant)} » est dans « ${lisible(la)} »` : `« ${court(avant)} » n’est plus dans un autre dossier`) }
  return {
    deposer: tenter(async (pris, la) => {
      const dossier = PRIS.cheminDe(pris)
      if (dossier !== null) return mettreDans(dossier, la)
      const x = tous().find((y) => y.cle === pris)
      if (x) await mettre(x, la)
    }),
    actions: {
      'dossier-neuf': tenter(async (b) => {
        const chemin = await nouveauDossier(cheminDe(b), noms())
        if (!chemin) return
        if (noms().includes(chemin)) return message(`Il y a déjà un dossier « ${lisible(chemin)} »`)
        await creer(chemin, `Le dossier « ${lisible(chemin)} » est créé`)
      }),
      'renommer-dossier': tenter(async (b) => {
        const avant = cheminDe(b), autres = noms().filter((n) => !dedans(n, avant))
        const tape = await saisir({ titre: `Renommer « ${court(avant)} »`, libelle: 'Nom du dossier', valeur: court(avant), oui: 'Renommer' })
        if (!tape || tape === court(avant)) return
        const apres = connu(joindre(parent(avant), cheminPropre(tape)), autres)
        if (apres === avant) return
        rester(avant, apres)
        await porter(avant, apres, autres.includes(apres) ? `« ${court(avant)} » et « ${court(apres)} » sont réunis` : `Le dossier s’appelle « ${court(apres)} »`)
      }),
      'deplacer-dossier': tenter(async (b) => {
        const avant = cheminDe(b), la = await choisirDossier({ titre: `Mettre « ${court(avant)} » dans…`, actuel: parent(avant), noms: noms().filter((n) => !dedans(n, avant)), oui: 'Déplacer' })
        if (la !== null && la !== parent(avant)) await mettreDans(avant, la)
      }),
      'defaire-dossier': tenter(async (b) => {
        const avant = cheminDe(b), n = tous().filter((x) => x.dossier && dedans(x.dossier, avant)).length, haut = parent(avant)
        if (n && !await confirmer({ titre: `Supprimer le dossier « ${court(avant)} »`, texte: `${pluriel(n, 'document')} ${n > 1 ? 'y sont rangés' : 'y est rangé'}. Rien n’est supprimé : ${n > 1 ? 'ils passent' : 'il passe'} ${haut ? `dans « ${lisible(haut)} »` : 'hors de tout dossier'}.`, oui: 'Supprimer le dossier' })) return
        rester(avant, haut)
        await defaire(avant, haut, `Le dossier « ${court(avant)} » est supprimé`)
      }),
    },
  }
}
