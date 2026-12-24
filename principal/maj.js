// Les mises à jour : Établi demande au site du projet quelle est la dernière version publiée.
// Rien n'est envoyé. L'installation passe par apt, comme le reste du système.

export const SITE = process.env.ETABLI_SITE_URL ?? 'https://dutchki.github.io/etabli' // la variable sert aux essais
const PAR_APT = 'sudo apt update && sudo apt install --only-upgrade etabli'
const A_LA_MAIN = `wget -O /tmp/etabli.deb ${SITE}/etabli.deb && sudo apt install /tmp/etabli.deb`

const valide = (v) => typeof v === 'string' && /^\d{4}(\.\d{2}){2}\.\d{4}$/.test(v)

/**
 * @param {typeof fetch} chercher
 * @returns {Promise<{ version: string, commande: string } | null>} `apt` : le dépôt signé est publié ; sinon, seul le .deb l'est
 */
export async function derniereVersion(chercher, site = SITE) {
  try {
    const r = await chercher(`${site}/version.json`, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (!r.ok) return null
    const { version, apt } = await r.json()
    return valide(version) ? { version, commande: apt ? PAR_APT : A_LA_MAIN } : null
  } catch {
    return null // hors connexion : rien à dire
  }
}

/** Les versions sont des dates (2026.12.24.1830) : elles se comparent comme du texte. */
export const plusRecente = (publiee, installee) => valide(publiee) && valide(installee) && publiee > installee
