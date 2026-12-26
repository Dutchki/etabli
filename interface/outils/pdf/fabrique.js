// Du plan au fichier : remplir, réunir, poser ce qui est écrit dessus, fondre le filigrane, alléger.

import { appeler } from '../../commun/api.js'
import { $ } from '../../commun/html.js'
import { groupes, rempli } from './donnees.js'
import { assembler, calques, enImages, fermer, mesure, ouvrir, travailler } from './moteur.js'
import { dessinerCouches } from './poses.js'
import { resume } from './resume.js'

// Un site qui demande « 2 Mo au plus » compte parfois en millions : la plus petite des deux façons passe partout.
export const enOctets = (mo) => Math.floor(mo * 1e6)

/**
 * @param {object} S  l'assemblage (donnees.js)
 * @param {Map<string, { octets: Uint8Array, doc: object }>} fichiers  par source
 * @returns {Promise<{ octets: Uint8Array, avant: number, atteint: boolean, images: number }>}
 */
export async function fabriquer(S, fichiers, { dire = () => {}, limite = S.limite } = {}) {
  dire('Réunion des pages…')
  const liste = groupes(S), remplis = new Map(), couleurs = new Map()
  let figer = false
  for (const { s } of liste) {
    if (remplis.has(s)) continue
    const { octets, doc } = fichiers.get(s), aRepondu = rempli(S, s)
    remplis.set(s, aRepondu ? await doc.saveDocument() : octets)
    couleurs.set(s, await calques(doc))
    figer ||= aRepondu && S.figer
  }
  const reunies = await assembler(liste.map(({ s, includePages, pageIndices }) => ({ document: remplis.get(s).slice(), includePages, pageIndices })), S.pages.length)
  const mesures = []
  for (const p of S.pages) { const { l, h, vue } = await mesure(fichiers.get(p.s).doc, p.n); mesures.push({ l, h, vue }) }
  const { couches, places } = await imprimerCouches(S, mesures, figer ? await travailler('reponses', { octets: reunies }) : [])
  let octets = await travailler('finir', { octets: reunies, tours: S.pages.map((p) => p.tour), couches, places, figer, calques: S.pages.map((p) => couleurs.get(p.s)), titre: resume(S).titre })

  if (S.filigrane.texte.trim() && S.filigrane.fondre) octets = await fondre(S, octets, dire)
  const avant = octets.length
  if (!limite || avant <= enOctets(limite)) return { octets, avant, atteint: true, images: 0 }
  dire('Allègement…')
  return { avant, ...await travailler('alleger', { octets, limite: enOctets(limite) }, (e) => dire(`Allègement. ${e}`)) }
}

/** Imprime ce qui est posé sur les pages : { couches, places }, `couches` étant un PDF, ou null s'il n'y a rien. */
async function imprimerCouches({ pages, poses, filigrane }, mesures, reponses) {
  // Dans le coffre, un cadre ne s'imprime pas seul : la fenêtre qui l'entoure dessine les couches à sa place, avec le même code.
  if (window.etabli.depart.coffre) return appeler('coffre.couches', { pages: pages.map(({ id }) => ({ id })), poses, filigrane, mesures, reponses })
  const zone = $('#couches')
  try {
    const places = await dessinerCouches(zone, { pages, poses, filigrane }, mesures, reponses)
    return places.length ? { couches: new Uint8Array(await appeler('pdf.couches')), places } : { couches: null, places }
  } finally { zone.replaceChildren() }
}

/** Les pages au filigrane deviennent des images : il ne peut plus en être retiré. Les autres restent comme elles sont. */
async function fondre(S, octets, dire) {
  const visees = S.pages.map((p, i) => i).filter((i) => !S.filigrane.pages || S.filigrane.pages.includes(S.pages[i].id))
  if (!visees.length) return octets
  const doc = await ouvrir(octets)
  let images, vus
  try { vus = await calques(doc); images = await enImages(doc, { ppp: 180, pages: visees, dire: (e) => dire(`Filigrane. ${e}`) }) } finally { fermer(doc) }
  if (visees.length === S.pages.length) return travailler('titrer', { octets: images, titre: resume(S).titre })
  const autres = S.pages.map((p, i) => i).filter((i) => !visees.includes(i))
  const tout = await assembler([{ document: images, includePages: visees.map((_, k) => k), pageIndices: visees }, { document: octets, includePages: autres, pageIndices: autres }], S.pages.length)
  return travailler('titrer', { octets: await travailler('sansLaDerniere', { octets: tout, calques: vus }), titre: resume(S).titre })
}
