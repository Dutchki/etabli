// Les deux lignes de la fenêtre : au gardien, qui a la clé, et au processus principal, qui a les fichiers et l'imprimante.

import { $ } from '../commun/html.js'

const rendre = (r) => { if (r.erreur) throw Object.assign(new Error(r.erreur), { code: r.code }); return r.valeur }
/** Au gardien. Certaines demandes sont longues : `dire` reçoit où elles en sont. */
export const gardien = async (action, ...donnees) => rendre(await window.coffre.gardien(action, donnees))
export const longuement = async (dire, action, ...donnees) => rendre(await window.coffre.gardien(action, donnees, dire))
export const demander = async (action, ...donnees) => rendre(await window.coffre.demander(action, ...donnees))

export const poids = (o) => (o < 1024 * 1024 ? `${Math.max(1, Math.round(o / 1024))} Ko` : `${(o / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`)
/** Une date, telle qu'on la dit. */
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
export function le(date, { heure = false } = {}) {
  const d = new Date(date), auj = new Date(), jour = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), ecart = Math.round((jour(auj) - jour(d)) / 864e5)
  const h = heure ? ` à ${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}` : ''
  if (ecart === 0) return `aujourd’hui${h}`
  if (ecart === 1) return `hier${h}`
  if (ecart === -1) return 'demain'
  return `le ${d.getDate() === 1 ? '1er' : d.getDate()} ${MOIS[d.getMonth()]}${d.getFullYear() === auj.getFullYear() ? '' : ` ${d.getFullYear()}`}${h}`
}

/**
 * La personne est là : le coffre ne se verrouille pas. Un travail qu'elle attend (un long scan à regarder) compte aussi, mais un
 * quart d'heure au plus après son dernier geste : partie, elle ne laisserait pas le coffre ouvert.
 */
let geste = Date.now()
export const actif = () => { geste = Date.now(); demander('activite').catch(() => {}) }
const travaille = () => { if (Date.now() - geste < 15 * 60 * 1000) demander('activite').catch(() => {}) }

// ---------- la visionneuse ----------
/**
 * Un cadre isolé où s'ouvre un document, un seul : son adresse, tirée au hasard, en fait un autre site aux yeux de Chromium,
 * dans un autre programme. Rend de quoi lui parler ; `retirer` l'arrête.
 */
export function visionneuse(ou, { cache = false } = {}) {
  const c = document.createElement('iframe'), adresse = `etabli://v${crypto.randomUUID().replaceAll('-', '')}`
  c.title = 'Le document'
  c.setAttribute('sandbox', 'allow-scripts allow-same-origin')
  if (cache) { c.hidden = true; c.setAttribute('aria-hidden', 'true') }
  let pret
  const prete = new Promise((ok) => { pret = ok }), ecoutes = new Map()
  const recevoir = ({ origin, source, data }) => {
    if (origin !== adresse || source !== c.contentWindow) return
    if (data.sorte === 'pret') pret()
    if (data.sorte === 'activite') actif()
    if (data.sorte === 'echap') $('[data-faire=fermer]', c.closest('dialog') ?? document.createElement('i'))?.click()
    ecoutes.get(data.sorte)?.(data)
  }
  addEventListener('message', recevoir)
  c.src = `${adresse}/coffre/visionneuse.html`
  ou.append(c)
  return {
    /**
     * Envoie une demande, et attend la réponse nommée. `patience` : ce qu'on laisse passer sans aucune nouvelle, un document
     * piégé ou démesuré n'en donnant plus jamais : l'erreur a alors le code « muet ». `attendu` : la personne attend ce travail.
     */
    demander: async (message, reponse, avance = () => {}, { patience = 0, attendu = false } = {}) => {
      await prete
      return new Promise((ok, ko) => {
        let minuteur
        const veiller = () => { if (attendu) travaille(); clearTimeout(minuteur); if (patience) minuteur = setTimeout(() => ko(Object.assign(new Error('Ce document ne répond plus : il est peut-être abîmé, ou trop lourd pour être lu ici.'), { code: 'muet' })), patience) }
        ecoutes.set(reponse, (d) => { clearTimeout(minuteur); ok(d) })
        ecoutes.set('erreur', (d) => { clearTimeout(minuteur); ko(new Error(d.texte)) })
        ecoutes.set('avance', (d) => { veiller(); avance(d.texte) })
        veiller()
        c.contentWindow.postMessage(message, adresse)
      })
    },
    retirer: () => { removeEventListener('message', recevoir); c.remove() },
  }
}
