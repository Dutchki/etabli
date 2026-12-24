// Choisir une photo : réduite à 900 px et enregistrée en JPEG, pour que le document reste léger.

export function choisirPhoto() {
  return new Promise((repondre, refuser) => {
    const c = document.createElement('input')
    c.type = 'file'
    c.accept = 'image/*'
    c.addEventListener('cancel', () => repondre(null))
    c.addEventListener('change', () => (c.files[0] ? reduire(c.files[0]).then(repondre, refuser) : repondre(null)))
    c.click()
  })
}

export async function reduire(fichier, maximum = 900) {
  let image
  try { image = await createImageBitmap(fichier, { imageOrientation: 'from-image' }) } catch { throw new Error('Ce format d’image n’est pas pris en charge : choisissez un JPG ou un PNG.') }
  const k = Math.min(1, maximum / Math.max(image.width, image.height))
  const toile = document.createElement('canvas')
  toile.width = Math.round(image.width * k)
  toile.height = Math.round(image.height * k)
  const dessin = toile.getContext('2d')
  dessin.fillStyle = '#fff'
  dessin.fillRect(0, 0, toile.width, toile.height)
  dessin.drawImage(image, 0, 0, toile.width, toile.height)
  return toile.toDataURL('image/jpeg', 0.88)
}
