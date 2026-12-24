// Le nom d'un CV : dans la bibliothèque, et pour son fichier. Sert à l'outil et à l'import.

export const mot = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '')

export function resume(nom, cv) {
  const { prenom, nom: famille, titre } = cv?.ident ?? {}
  return {
    titre: nom || 'CV',
    sousTitre: titre || '',
    nomFichier: ['CV', mot([prenom, famille].filter(Boolean).join('_')), mot(nom)].filter(Boolean).join('_'),
  }
}
