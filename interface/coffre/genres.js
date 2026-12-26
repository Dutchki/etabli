// Les types de papiers du coffre : ce qu'on filtre, quel que soit le dossier. N'affiche rien ; le gardien s'en sert aussi.
// (Dans la fiche d'un document, « genre » : « type » y est déjà celui du fichier.) Sans choix, il se devine : au dossier, s'il en porte le nom ; au nom du fichier ; puis aux mots du texte, s'il y en a
// assez. Dans le doute, rien : un papier non classé se voit, un papier mal classé se perd.

/** `nom` cherche dans le nom du fichier. `mots` : ceux du texte ; il en faut quatre, et plus que pour tout autre type. */
export const GENRES = [
  { id: 'identite', titre: 'Identité', nom: /passe? ?ports?|passport|cnie?|cin|cartes? (nationales? )?d identite|pieces? d identite|justificatifs? d identite|identite|titres? de sejour|cartes? de sejour|certificats? de residence|recepisses?|permis( de conduire)?|driving licen[cs]e|(actes?|extraits?) de naissance|birth certificate|certificats? de nationalite|visas?(?! (premier|classic|gold|platinum|electron|infinite))|id card/, mots: [] },
  { id: 'travail', titre: 'Travail', nom: /(bulletins?|fiches?) de (paie|paye|salaire)|paies?|payes?|salaires?|payslips?|contrats? de travail|cdi|cdd|avenants?|certificats? de travail|attestations? (d |de l )?employeur|attestations? de travail|soldes? de tout compte|cv|curriculum vitae|lettres? de motivation|promesses? d embauche|embauche|recommandations?|conventions? de stage|stages?|france travail|pole emploi/, mots: ['salaire', 'brut', 'net', 'cotisations', 'employeur', 'urssaf', 'paie', 'conges', 'salarie', 'embauche', 'preavis'] },
  { id: 'etudes', titre: 'Études', nom: /diplomes?|bac|baccalaureat|licence|master|bts|releves? de notes|transcripts?|attestations? de reussite|scolarite|cartes? d etudiant|formations?|certifications?|titres? professionnels?|universite|lycee/, mots: ['diplome', 'baccalaureat', 'universite', 'faculte', 'scolarite', 'etudiant', 'semestre', 'notes', 'mention', 'jury', 'credits', 'ects', 'academie'] },
  { id: 'logement', titre: 'Logement', nom: /bail|baux|loyers?|quittances?|etats? des lieux|locations?|locataires?|bailleurs?|cautions?|edf|engie|electricite|gaz|justificatifs? de domicile|domicile|assurances? (habitation|logement)|habitation|hebergement|logement/, mots: ['bail', 'bailleur', 'locataire', 'loyer', 'logement', 'quittance', 'garantie', 'caution', 'lieux', 'meublee', 'meuble', 'habitation'] },
  { id: 'banque', titre: 'Banque et impôts', nom: /rib|iban|releves? (de comptes?|bancaires?|d operations)|banques?|bancaires?|bank|credits?|prets?|virements?|impots?|imposition|impositions|fiscal|fiscale|fiscaux|taxes?|epargne|livret a|caf/, mots: ['iban', 'bic', 'solde', 'debit', 'credit', 'virement', 'imposition', 'impot', 'fiscal', 'fiscale', 'dgfip', 'compte', 'operations'] },
  { id: 'sante', titre: 'Santé', nom: /ordonnances?|cartes? vitale|vitale|mutuelles?|medical|medicale|medicaux|medecins?|vaccins?|vaccinations?|carnets? de sante|hopital|hospitalisation|cpam|ameli|securite sociale|sante|dentiste|dentaire|ophtalmo\w*|lunettes|analyses de sang|irm/, mots: ['ordonnance', 'medecin', 'docteur', 'patient', 'pharmacie', 'maladie', 'mutuelle', 'laboratoire', 'prescription', 'posologie', 'vaccin', 'consultation'] },
  { id: 'vehicule', titre: 'Véhicule', nom: /cartes? grises?|immatriculation|controles? techniques?|assurances? (auto|moto|voiture|vehicule|scooter)|constats?|certificats? de cession|vehicules?|voitures?|autos?|motos?|scooters?|garage|contraventions?|amendes?/, mots: ['immatriculation', 'vehicule', 'conducteur', 'cession', 'kilometrage', 'moteur', 'carrosserie', 'essieu', 'controle', 'technique', 'puissance'] },
  { id: 'famille', titre: 'Famille', nom: /livrets? de famille|mariages?|pacs|divorces?|enfants?|famille|parents?|testaments?|successions?|deces/, mots: [] },
  { id: 'codes', titre: 'Codes', nom: /codes?|mots? de passe|passwords?|cles? de (secours|recuperation|licence)|recuperation|recovery|backup codes?|2fa|totp|pin|puk/, mots: [] },
]
const MOTS_QUI_DISENT = 4
const plat = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const MOTIFS = GENRES.map((t) => ({ id: t.id, motif: new RegExp(`(^| )(${t.nom.source})( |$)`) }))
// « Codes de la banque » sont des codes, « Permis moto » une pièce d'identité : le plus parlant d'abord.
const ORDRE = ['codes', 'identite', 'sante', 'vehicule', 'travail', 'logement', 'etudes', 'banque', 'famille']

/** Un dossier « Identité » dit de quel genre est ce qu'il contient, et ce que contiennent les dossiers qui sont dedans. */
export function genreDuDossier(dossier) {
  for (const nom of String(dossier ?? '').split('/').reverse()) { const g = GENRES.find((t) => plat(t.titre) === plat(nom)); if (g) return g.id }
  return ''
}

/** @param {{ nom: string, dossier?: string, texte?: string }} d  `texte` : les mots du document */
export function deviner({ nom, dossier = '', texte = '' }) {
  const parDossier = genreDuDossier(dossier)
  if (parDossier) return parDossier
  const n = plat(String(nom ?? '').replace(/\.[a-z0-9]{1,5}$/i, '')), parNom = ORDRE.find((id) => MOTIFS.find((m) => m.id === id).motif.test(n))
  if (parNom) return parNom
  const la = new Set(plat(texte).split(' ')), notes = GENRES.map((t) => ({ id: t.id, n: t.mots.filter((m) => la.has(m)).length })).sort((a, b) => b.n - a.n)
  return notes[0].n >= MOTS_QUI_DISENT && notes[0].n > notes[1].n ? notes[0].id : ''
}
export const titreDuGenre = (id) => GENRES.find((t) => t.id === id)?.titre ?? ''
export const genrePropre = (v) => (GENRES.some((t) => t.id === v) ? v : '')
