// Dans quel dossier se range un document : celui qu'on a choisi, ou celui qui va de soi. N'affiche rien.
// Sans choix, un document parti d'une candidature est sous le nom de l'entreprise, et un fichier sous celui de sa page.

export const SORTES = ['documents', 'candidatures', 'fichiers', 'groupes']
export const nomPropre = (v) => String(v ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim()

/** Un rangement venu du disque, propre : { documents: { id: nom }, candidatures, fichiers, groupes }. */
export const valider = (r) => Object.fromEntries(SORTES.map((s) => [s, Object.fromEntries(Object.entries(r?.[s] ?? {}).filter(([, n]) => typeof n === 'string').map(([id, n]) => [id, nomPropre(n)]))]))

export const dossierDuDocument = (d, r, orgs) => r.documents[d.id] ?? (d.candidature ? r.candidatures[d.candidature] ?? nomPropre(orgs.get(d.candidature)) : '')
export const dossierDuFichier = (f, r) => r.fichiers[f.relatif] ?? r.groupes[f.groupe] ?? nomPropre(f.groupe)

/**
 * Ce qu'il faut écrire pour donner un autre nom à tout un dossier. Ce qui s'y rangeait de soi-même change de nom à la
 * source : le prochain courrier de cette candidature ira au même endroit. `contenu` : [{ doc } | { fichier }].
 */
export function renommer(contenu, nom, r) {
  const par = new Map()
  for (const { doc, fichier } of contenu) {
    const [sorte, id] = doc ? (r.documents[doc.id] === undefined && doc.candidature ? ['candidatures', doc.candidature] : ['documents', doc.id]) : r.fichiers[fichier.relatif] === undefined ? ['groupes', fichier.groupe] : ['fichiers', fichier.relatif]
    par.set(`${sorte}/${id}`, { sorte, id, nom })
  }
  return [...par.values()]
}
