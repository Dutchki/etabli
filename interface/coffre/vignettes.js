// L'aperçu d'un document du coffre : sa première page, dessinée dans un cadre isolé, un par document. Il n'en vient que des points.
// Rien n'en est écrit sur le disque, et tout s'oublie au verrouillage. Le texte d'une note ne se montre pas : c'est peut-être un code.

import { Vignettes, garderToile } from '../commun/vignettes.js'
import { gardien, visible, visionneuse } from './liens.js'

const LOURD = 40 * 1024 * 1024
const POINTS = 4e6 // une page, même tout en longueur, en a moins ; un document piégé rend ce qu'il veut
const MOTS = { 'text/plain': 'NOTE' }

async function dessiner(d) {
  if (!visible(d) || d.taille > LOURD || d.manque) return null
  const { octets, type } = await gardien('lire', d.id), v = visionneuse(document.body, { cache: true })
  try {
    const { image } = await v.demander({ sorte: 'vignette', octets, type }, 'vignette', undefined, { patience: 20000 })
    if (image.width * image.height > POINTS) { image.close(); return null }
    const toile = new OffscreenCanvas(image.width, image.height)
    toile.getContext('2d').drawImage(image, 0, 0)
    image.close()
    return await garderToile(toile)
  } finally { v.retirer() }
}

/** `trouver` rend un document de la liste à partir de son identifiant. */
export const vignettes = (trouver) => new Vignettes({ trouver, dessiner, empreinte: (d) => `${d.id} ${d.sha256}`, mot: (d) => MOTS[d.type] ?? (/\.([a-z0-9]{1,5})$/i.exec(d.nom)?.[1].toUpperCase() || 'Fichier') })
