// Le nom d'un courrier : dans la bibliothèque, et pour son fichier. Sert à l'outil et à l'import.

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

export function dateFR(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '')
  if (!m || !MOIS[m[2] - 1]) return ''
  return `${+m[3] === 1 ? '1er' : +m[3]} ${MOIS[m[2] - 1]} ${m[1]}`
}

export const estCandidature = (S) => S.kind === 'candidature' || /candidature|motivation|stage|alternance/i.test(S.objet || '')

export const nomAuto = (S) => [estCandidature(S) ? 'Lettre de motivation' : 'Courrier', S.exp_nom, S.dst_org].filter(Boolean).join(' - ')

export const nomPdf = (S) => (S.pdf_nom || '').trim() || nomAuto(S)

/** Les retours à la ligne qui coupent une phrase : un texte copié depuis un PDF en est plein. */
const COUPURE = /([\p{L}\d,])[ \t]*\n[ \t]*(?=\p{Ll})/gu
export const phrasesCoupees = (texte) => (String(texte || '').match(COUPURE) ?? []).length
export const recoller = (texte) => String(texte || '').replace(COUPURE, '$1 ')

export function resume(S) {
  return {
    titre: S.dst_org || S.dst_attn || S.objet || 'Courrier sans destinataire',
    sousTitre: [S.objet, dateFR(S.date)].filter(Boolean).join(' · '),
    nomFichier: nomPdf(S),
  }
}
