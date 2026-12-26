// Dans quel dossier se range un document : celui qu'on a choisi, ou celui qui va de soi. N'affiche rien.
// Sans choix, un document parti d'une candidature est sous le nom de l'entreprise, et un fichier sous celui de sa page.

import { cheminPropre, dedans, enUnNom, suivre } from '../commun/chemins.js'

/** `crees` : les dossiers qui existent même vides. */
export const SORTES = ['documents', 'candidatures', 'fichiers', 'groupes', 'crees']

/** Un rangement venu du disque, propre : { documents: { id: chemin }, candidatures, fichiers, groupes, crees: { chemin: chemin } }. */
export function valider(r) {
  const propre = Object.fromEntries(SORTES.map((s) => [s, Object.fromEntries(Object.entries(r?.[s] ?? {}).filter(([, n]) => typeof n === 'string').map(([id, n]) => [id, cheminPropre(n)]))]))
  propre.crees = Object.fromEntries(Object.keys(propre.crees).map(cheminPropre).filter(Boolean).map((c) => [c, c]))
  return propre
}

export const dossierDuDocument = (d, r, orgs) => r.documents[d.id] ?? (d.candidature ? r.candidatures[d.candidature] ?? enUnNom(orgs.get(d.candidature)) : '')
export const dossierDuFichier = (f, r) => r.fichiers[f.relatif] ?? r.groupes[f.groupe] ?? enUnNom(f.groupe)

/** Ce qui met le dossier `chemin` parmi ceux qui existent, même vides. */
export const creer = (chemin) => ({ sorte: 'crees', id: chemin, nom: chemin })

/**
 * Ce qu'il faut écrire pour que le dossier `avant` s'appelle `apres`, ou soit ailleurs, avec tout ce qu'il contient. Ce qui
 * s'y rangeait de soi-même change à la source : le prochain courrier de cette candidature ira au même endroit.
 * `tous` : [{ dossier, doc } | { dossier, fichier }].
 */
export function renommer(tous, avant, apres, r) {
  const par = new Map(), noter = (sorte, id, nom) => par.set(`${sorte}/${id}`, { sorte, id, nom })
  for (const { dossier, doc, fichier } of tous) {
    if (!dossier || !dedans(dossier, avant)) continue
    const nom = suivre(dossier, avant, apres)
    if (doc) r.documents[doc.id] === undefined && doc.candidature ? noter('candidatures', doc.candidature, nom) : noter('documents', doc.id, nom)
    else r.fichiers[fichier.relatif] === undefined ? noter('groupes', fichier.groupe, nom) : noter('fichiers', fichier.relatif, nom)
  }
  const crees = Object.keys(r.crees).filter((c) => dedans(c, avant)), neufs = crees.map((c) => suivre(c, avant, apres)).filter(Boolean)
  for (const c of crees) noter('crees', c, null)
  for (const c of neufs) noter('crees', c, c)
  return [...par.values()]
}
