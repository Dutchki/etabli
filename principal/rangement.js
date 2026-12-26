// Les dossiers : sous quel nom chaque document se range. Un seul fichier, dossiers.json, à côté des documents : les fichiers
// eux-mêmes ne bougent pas, et un document ouvert ne change pas sous les yeux de qui l'écrit.

import { cheminPropre } from '../interface/commun/chemins.js'
import { SORTES, valider } from '../interface/documents/rangement.js'
import { ecrireJSON, lireJSON } from './dossier.js'

export class Rangement {
  constructor(dossier) {
    this.dossier = dossier
    this.chemin = dossier.chemin('dossiers.json')
  }

  /** Un fichier abîmé n'empêche pas de voir ses documents ; il empêche d'écrire par-dessus. */
  async lire() { return valider(await lireJSON(this.chemin).catch(() => null)) }

  /**
   * `entrees` : [{ sorte, id, nom }]. `nom` est un chemin (« Maison/Factures »). Vide, il sort du dossier ; null rend le rangement qui va de soi.
   * Rend ce qu'il y avait, de quoi revenir en arrière.
   */
  ranger(entrees) {
    const l = [entrees].flat().slice(0, 20000).filter((x) => SORTES.includes(x?.sorte) && typeof x.id === 'string' && x.id && x.id !== '__proto__')
    return this.dossier.seul(async () => {
      const etat = valider(await lireJSON(this.chemin)), avant = l.map(({ sorte, id }) => ({ sorte, id, nom: etat[sorte][id] ?? null }))
      for (const { sorte, id, nom } of l) {
        if (nom === null) delete etat[sorte][id]
        else etat[sorte][id] = cheminPropre(nom)
      }
      await this.dossier.garderCopie(this.chemin, 'dossiers')
      await ecrireJSON(this.chemin, etat)
      return avant
    })
  }
}
