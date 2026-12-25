// Le nom du fichier d'un exemplaire : il dit à qui il est, pour que deux exemplaires du même document ne se confondent pas sur
// l'ordinateur. Sans écran : la fenêtre le propose, et le gardien le suit quand on corrige un nom.

const simple = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Ce qui, d'un nom de personne ou d'entreprise, peut aller dans celui d'un fichier. */
const dansUnNom = (pour) => pour.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim()

/** « bail.pdf », pour Agence Exemple : « bail - Agence Exemple.pdf ». `plus` : ce qui a été ajouté, rien si le nom le disait déjà. */
export function nomPour(nom, pour) {
  const i = nom.lastIndexOf('.'), base = i > 0 ? nom.slice(0, i) : nom, qui = dansUnNom(pour)
  return simple(base).includes(simple(qui)) ? { nom: `${base}.pdf`, plus: '' } : { nom: `${base} - ${qui}.pdf`, plus: ` - ${qui}` }
}
/** Quand le nom est corrigé : « devis - Garage Martin (2).pdf » devient « devis - Garage Dupont (2).pdf ». */
export function renommer(nom, avant, apres) {
  const dit = ` - ${dansUnNom(avant)}`, i = nom.lastIndexOf(dit), suite = nom.slice(i + dit.length)
  return i > 0 && /^(\.| \(|$)/.test(suite) ? `${nom.slice(0, i)} - ${dansUnNom(apres)}${suite}` : nom
}
