// Le réseau des preuves de date. Il porte des empreintes à des serveurs publics, et en rapporte des octets : ce qu'ils
// valent se calcule ailleurs (ots.js), dans le coffre. Aucun document, aucun nom ne passe par ici.
//
//   Les calendriers d'OpenTimestamps réunissent les empreintes du monde entier, et inscrivent leur somme dans Bitcoin,
//   en quelques heures. Un bloc se lit chez deux explorateurs, et se vérifie par le calcul qui l'a fait.

import { createHash } from 'node:crypto'

export const CALENDRIERS = ['https://a.pool.opentimestamps.org', 'https://b.pool.opentimestamps.org', 'https://a.pool.eternitywall.com', 'https://ots.btc.catallaxy.com']
const EXPLORATEURS = ['https://blockstream.info/api', 'https://mempool.space/api']
/** Une preuve dit elle-même à qui demander la suite : seulement ceux que l'outil officiel connaît. */
const CONNU = /^https:\/\/(?:[a-z0-9-]+\.)+calendar\.(?:opentimestamps\.org|eternitywall\.com|catallaxy\.com)$/
const REPONSE = 10000, PATIENCE = 20000
/** Depuis ce bloc-là (décembre 2017), chacun a coûté plus de 2^72 essais. Un faux, fait pour tromper, aurait une limite plus facile. */
const DUR = 500000, FACILE = 1n << 184n
const HEXA = /^[0-9a-f]+$/
const sha256 = (b) => createHash('sha256').update(b).digest()
const panne = (dit) => Object.assign(new Error(dit), { code: 'reseau' })

export class Horodatage {
  /** @param {typeof fetch} chercher */
  constructor(chercher, { calendriers = CALENDRIERS, explorateurs = EXPLORATEURS, connu = (a) => CONNU.test(a) } = {}) { Object.assign(this, { chercher, calendriers, explorateurs, connu }) }

  async lire(adresse, { max = REPONSE, ...options } = {}) {
    const r = await this.chercher(adresse, { redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(PATIENCE), ...options })
    if (r.status === 404) return null
    if (!r.ok) throw panne(`${new URL(adresse).host} répond ${r.status}`)
    const morceaux = []
    let n = 0
    for await (const m of r.body) { n += m.length; if (n > max) throw panne(`${new URL(adresse).host} répond trop long`); morceaux.push(Buffer.from(m)) }
    return Buffer.concat(morceaux)
  }

  /** Porte une empreinte à tous les calendriers. Il en faut deux : si l'un ferme un jour, l'autre suffit. */
  async envoyer(engagement) {
    if (!HEXA.test(engagement) || engagement.length !== 64) throw new Error('Ce n’est pas une empreinte.')
    const r = await Promise.allSettled(this.calendriers.map((a) => this.lire(`${a}/digest`, { method: 'POST', body: Buffer.from(engagement, 'hex'), headers: { accept: 'application/vnd.opentimestamps.v1' } })))
    const recues = r.filter((x) => x.status === 'fulfilled' && x.value?.length).map((x) => x.value.toString('base64'))
    if (recues.length < Math.min(2, this.calendriers.length)) throw panne('Les serveurs qui datent les empreintes ne répondent pas.')
    return recues
  }

  /** La suite d'une preuve qui attend son bloc ; null si elle attend encore. */
  async suite(adresse, engagement) {
    if (!this.connu(adresse) || !HEXA.test(engagement) || engagement.length > 512) return null
    return (await this.lire(`${adresse}/timestamp/${engagement}`, { headers: { accept: 'application/vnd.opentimestamps.v1' } }))?.toString('base64') ?? null
  }

  /** Un bloc de Bitcoin : sa racine et sa date. Les explorateurs doivent dire la même chose, et son en-tête doit porter le travail qu'il annonce. */
  async bloc(hauteur) {
    if (!Number.isInteger(hauteur) || hauteur < 0) throw new Error('Ce n’est pas un bloc.')
    const r = (await Promise.allSettled(this.explorateurs.map(async (e) => {
      const nom = (await this.lire(`${e}/block-height/${hauteur}`))?.toString('latin1').trim()
      if (!/^[0-9a-f]{64}$/.test(nom ?? '')) throw panne(`${new URL(e).host} ne connaît pas ce bloc`)
      const entete = Buffer.from((await this.lire(`${e}/block/${nom}/header`)).toString('latin1').trim(), 'hex')
      return { nom, ...lireEntete(entete, nom, hauteur) }
    }))).filter((x) => x.status === 'fulfilled').map((x) => x.value)
    if (!r.length) throw panne('Aucun explorateur de Bitcoin ne répond.')
    if (r.some((x) => x.nom !== r[0].nom)) throw panne('Les explorateurs de Bitcoin ne disent pas la même chose.')
    return { racine: r[0].racine, date: r[0].date, temoins: r.length }
  }
}

/** Les 80 octets d'un en-tête de bloc. Leur empreinte est le nom du bloc, et doit être sous la limite qu'il affiche : c'est ce qui coûte. */
export function lireEntete(o, nom, hauteur = 0) {
  if (o.length !== 80) throw panne('Un en-tête de bloc mal formé')
  const empreinte = Buffer.from(sha256(sha256(o))).reverse().toString('hex'), bits = o.readUInt32LE(72), exposant = bits >>> 24
  if (empreinte !== nom || exposant < 3 || exposant > 29) throw panne('Un en-tête de bloc mal formé')
  const limite = BigInt(bits & 0x7fffff) << BigInt(8 * (exposant - 3))
  if (BigInt(`0x${empreinte}`) > limite || (hauteur >= DUR && limite >= FACILE)) throw panne('Un bloc qui ne porte pas son travail')
  return { racine: Buffer.from(o.subarray(36, 68)).reverse().toString('hex'), date: new Date(o.readUInt32LE(68) * 1000).toISOString() }
}
