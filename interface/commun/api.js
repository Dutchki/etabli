// Demander quelque chose au processus principal.

export async function appeler(action, ...arguments_) {
  const r = await window.etabli.appeler(action, ...arguments_)
  if (r.erreur) throw new Error(r.erreur)
  return r.valeur
}
export const sur = (evenement, action) => window.etabli.sur(evenement, action)
export const cheminsDe = (fichiers) => window.etabli.chemins(fichiers)
export const version = window.etabli.depart.version

// ---------- les dates, comme on les écrit ----------
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const deux = (n) => String(n).padStart(2, '0')
export function quand(date, { heure = true } = {}) {
  const d = new Date(date), auj = new Date()
  if (Number.isNaN(d.getTime())) return ''
  const jour = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const ecart = Math.round((jour(auj) - jour(d)) / 864e5)
  const h = `${d.getHours()}h${deux(d.getMinutes())}`
  if (ecart === 0) return heure ? `aujourd’hui à ${h}` : 'aujourd’hui'
  if (ecart === 1) return heure ? `hier à ${h}` : 'hier'
  const j = d.getDate() === 1 ? '1er' : d.getDate()
  return `le ${j} ${MOIS[d.getMonth()]}${d.getFullYear() === auj.getFullYear() ? '' : ` ${d.getFullYear()}`}`
}
export const taille = (o) => (o < 1024 * 1024 ? `${Math.max(1, Math.round(o / 1024))} Ko` : `${(o / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`)
