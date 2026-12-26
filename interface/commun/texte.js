// Comparer et chercher du texte comme on le tape : sans accents, sans majuscules. N'affiche rien ; tout Établi s'en sert.

export const sansAccents = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Chaque mot demandé est-il dans `texte`, déjà sans accents ? */
export const cherche = (texte, demande) => sansAccents(demande).split(/\s+/).filter(Boolean).every((m) => texte.includes(m))
