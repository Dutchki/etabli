// La lettre : ses réglages, sa typographie, sa mise en page. Aucun affichage ici, seulement le HTML de la feuille.
// Les noms des champs (exp_nom, dst_org, win_x…) sont ceux de l'ancien outil : ses exports se relisent tels quels.

import { proteger } from '../../commun/html.js'
import { versCourrier } from '../candidatures/modele.js'
import { APPELS, POLITESSES } from './textes.js'
import { dateFR, estCandidature } from './resume.js'

/* Envoi postal, en millimètres depuis le coin haut-gauche de la feuille A4.
   Enveloppe DL 110 × 220 à fenêtre 45 × 100, à 20 mm du bord droit et 15 à 20 mm du bas.
   Feuille pliée en trois parties égales (99 mm) : elle peut glisser d'environ 10 mm dans l'enveloppe ;
   la zone sûre est la partie de la feuille visible dans tous les cas. */
export const POSTE = {
  pli1: 99, pli2: 198,
  repere: { bord: 5, long: 4 }, // un trait de 4 mm, à 5 mm du bord
  zone: { x1: 100, x2: 190, y1: 50, y2: 79 },
  expediteur: 88, // bord droit du bloc expéditeur, hors de la fenêtre
  suite: 94, // le texte reprend sous la fenêtre ; le premier pli tombe dans le blanc
}
export const PX_PAR_MM = 96 / 25.4

export const DEFAUTS = {
  exp_nom: '', exp_qualite: '', exp_adresse: '', exp_cp: '', exp_ville: '', exp_tel: '', exp_mail: '', exp_web: '',
  dst_org: '', dst_service: '', dst_attn: '', dst_attn_first: true, dst_adresse: '', dst_cp: '', dst_ville: '',
  envoi: 'fenetre', win_x: 110, win_y: 52,
  lieu: '', date: '', datepos: 'sous', mention: '', objet: '', ref: '', pj: [],
  appel_idx: 0, appel_custom: '', corps: '', pol_idx: 0, pol_custom: '',
  sig_nom: '', sig_space: 15, sig_label: false,
  font: "'Times New Roman',Times,serif", fs: 11, lh: 1.35, dx: 55, mt: 25, mb: 20, mx: 20,
  justif: true, alinea: false, typo: true, guides: true,
  kind: 'courrier', pdf_nom: '',
}
/** Ce qu'un nouveau courrier reprend du dernier : ses habitudes, pas son contenu. */
export const HABITUDES = ['lieu', 'sig_space', 'sig_label', 'font', 'justif', 'alinea', 'typo', 'guides', 'datepos', 'envoi', 'win_x', 'win_y', 'dst_attn_first']
export const DESTINATAIRE = ['dst_org', 'dst_service', 'dst_attn', 'dst_adresse', 'dst_cp', 'dst_ville']

// Un courrier peut venir d'un fichier reçu, ou du connecteur, et ces réglages entrent tels quels dans la feuille : chacun est donc ce
// qu'il doit être, un nombre entre deux bornes, un mot d'une liste, un nom de police. Plus larges que les curseurs : un ancien courrier garde les siens.
const BORNES = { win_x: [60, 160], win_y: [20, 120], sig_space: [0, 120], fs: [5, 30], lh: [0.8, 4], dx: [0, 90], mt: [0, 120], mb: [0, 120], mx: [0, 80] }
const MOTS = { envoi: ['fenetre', 'classique', 'pdf'], datepos: ['sous', 'sur', 'gauche'], kind: ['courrier', 'candidature'] }
const POLICE = /^[\p{L}\d ,'"-]{1,200}$/u
const nombre = (v, [min, max], defaut) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defaut }
const formule = (v, liste) => (v === 'custom' ? v : liste[+v] === undefined ? 0 : +v)

export function normaliser(d) {
  const S = { ...DEFAUTS, ...(d && typeof d === 'object' ? d : {}) }
  for (const [k, v] of Object.entries(DEFAUTS)) {
    if (BORNES[k]) S[k] = nombre(S[k], BORNES[k], v)
    else if (MOTS[k]) S[k] = MOTS[k].includes(S[k]) ? S[k] : v
    else if (typeof v === 'boolean') S[k] = !!S[k]
    else if (typeof v === 'string') S[k] = ['string', 'number'].includes(typeof S[k]) ? String(S[k]) : v
  }
  if (!POLICE.test(S.font)) S.font = DEFAUTS.font
  Object.assign(S, { appel_idx: formule(S.appel_idx, APPELS), pol_idx: formule(S.pol_idx, POLITESSES), pj: Array.isArray(S.pj) ? S.pj.map((x) => (typeof x === 'string' ? x : '')) : [] })
  return S
}

/** L'expéditeur, depuis la fiche. */
export const depuisFiche = (f) => ({
  exp_nom: [f.prenom, f.nom].filter(Boolean).join(' '), exp_qualite: f.qualite, exp_adresse: f.adresse, exp_cp: f.cp, exp_ville: f.ville,
  exp_tel: f.tel, exp_mail: f.mail, exp_web: f.site, sig_nom: [f.prenom, f.nom].filter(Boolean).join(' '),
})

/** La formule d'appel que demande une civilité : son rang dans APPELS, ou null si le nom n'en a pas. */
export const appelSelon = (nom) => (/^(madame|mme)\s/i.test(nom) ? 1 : /^(monsieur|m\.|mr)\s/i.test(nom) ? 2 : null)
/** Un nom de personne sans « Madame » ni « Monsieur » : la lettre et l'enveloppe en ont besoin. */
export const sansCivilite = (S) => !!S.dst_attn && !!S.dst_attn_first && !/^(madame|monsieur|mme|m\.|mr|maître|me|docteur|dr|mesdames|messieurs)\b/i.test(S.dst_attn.trim())

/** Une adresse de `n` lignes dépasse-t-elle sous la fenêtre de l'enveloppe ? Le calcul suit celui de la feuille. */
export const adresseDepasse = (S, n) => S.envoi === 'fenetre' && S.win_y + n * Math.min(S.lh, 1.25) * S.fs * (25.4 / 72) > POSTE.zone.y2 + 0.3

/** Un courrier neuf : les habitudes du dernier, l'expéditeur de la fiche, la date du jour ; le destinataire, depuis une candidature. */
export function nouveauCourrier({ fiche, dernier = null, candidature = null, date }) {
  const S = normaliser({ ...Object.fromEntries(HABITUDES.filter((k) => dernier?.[k] !== undefined).map((k) => [k, dernier[k]])), ...depuisFiche(fiche), date })
  if (!S.lieu) S.lieu = fiche.ville
  return candidature ? pourCandidature(S, candidature) : S
}
export const pourCandidature = (S, candidature) => Object.assign(S, versCourrier(candidature), { kind: 'candidature' })

/** Espaces insécables avant : ; ! ?, guillemets français, apostrophes courbes. Le texte tapé ne change pas. */
export function typoFR(t) {
  return String(t ?? '')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/'/g, '’')
    .replace(/"([^"]*)"/g, '« $1 »')
    .replace(/ *: (?=\S)/g, '\u00a0: ')
    .replace(/ *:(?=\s*$)/gm, '\u00a0:')
    .replace(/ *([;!?])/g, '\u202f$1')
    .replace(/«\s*/g, '«\u00a0')
    .replace(/\s*»/g, '\u00a0»')
    .replace(/n°\s*/g, 'n°\u00a0')
}
/** Norme postale : la dernière ligne en majuscules, sans accents. */
export const villePostale = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
export const lignes = (t) => String(t || '').split('\n').map((l) => l.trim()).filter(Boolean)

export const texteAppel = (S) => (S.appel_idx === 'custom' ? S.appel_custom || '' : APPELS[S.appel_idx] || '')
export const appelNu = (S) => texteAppel(S).replace(/[,\s]+$/, '')
export const textePolitesse = (S) => (S.pol_idx === 'custom' ? S.pol_custom || '' : POLITESSES[S.pol_idx] || '').replace(/\{appel\}/g, appelNu(S))
export const lieuEtDate = (S, T = (x) => x) => [S.lieu ? T(S.lieu) : '', dateFR(S.date) ? `le ${dateFR(S.date)}` : ''].filter(Boolean).join(', ')
export const aCompleter = (S) => [S.objet, S.ref, S.corps, S.dst_org, S.pol_custom].join('\n').match(/\[[^\]\n]{1,400}\]/g) ?? []
export const nombreMots = (t) => String(t || '').trim().split(/\s+/).filter(Boolean).length

/** @returns {{ html: string, lignesAdresse: number }} l'intérieur de la feuille, et le nombre de lignes de l'adresse */
export function rendre(S) {
  const T = (x) => (S.typo ? typoFR(x) : String(x ?? ''))
  const E = (x) => proteger(T(x))
  const fenetre = S.envoi === 'fenetre'
  const droite = `margin-left:${S.dx}%`
  const gauche = `${S.win_x - S.mx}mm`
  const H = []

  // Les repères de pli, imprimés, puis les aides à l'écran : hors du flux du texte.
  const trait = (x, y) => `<i class="fold" style="left:${x - S.mx}mm;top:${y - S.mt}mm"></i>`
  if (S.envoi !== 'pdf') {
    const { bord, long } = POSTE.repere
    for (const y of [POSTE.pli1, POSTE.pli2]) H.push(trait(bord, y), trait(210 - bord - long, y))
    if (S.guides) [POSTE.pli1, POSTE.pli2].forEach((y, i) => H.push(`<i class="scr fold-line" style="left:${-S.mx}mm;width:210mm;top:${y - S.mt}mm"><b>pli ${i + 1}</b></i>`))
  }
  if (fenetre && S.guides) {
    const z = POSTE.zone
    H.push(`<i class="scr win-zone" style="left:${z.x1 - S.mx}mm;top:${z.y1 - S.mt}mm;width:${z.x2 - z.x1}mm;height:${z.y2 - z.y1}mm"><b>zone visible dans la fenêtre</b></i>`)
  }

  const e = []
  if (S.exp_nom) e.push(`<strong>${E(S.exp_nom)}</strong>`)
  if (S.exp_qualite) e.push(E(S.exp_qualite))
  for (const l of lignes(S.exp_adresse)) e.push(E(l))
  const ville = [S.exp_cp, S.exp_ville].filter(Boolean).join(' ')
  if (ville) e.push(E(ville))
  if (S.exp_tel) e.push(E(`Tél. : ${S.exp_tel}`))
  if (S.exp_mail) e.push(proteger(S.exp_mail))
  if (S.exp_web) e.push(proteger(S.exp_web))
  const expediteur = `<div class="exp"${fenetre ? ` style="max-width:${POSTE.expediteur - S.mx}mm"` : ''}>${e.join('<br>')}</div>`

  const d = []
  const attention = S.dst_attn ? E(S.dst_attn_first ? S.dst_attn : `À l’attention de ${S.dst_attn}`) : ''
  if (attention && S.dst_attn_first) d.push(attention)
  if (S.dst_org) d.push(`<strong>${E(S.dst_org)}</strong>`)
  if (S.dst_service) d.push(E(S.dst_service))
  if (attention && !S.dst_attn_first) d.push(attention)
  for (const l of lignes(S.dst_adresse)) d.push(E(l))
  const villeDst = [S.dst_cp, fenetre ? villePostale(S.dst_ville) : S.dst_ville].filter(Boolean).join(' ')
  if (villeDst) d.push(E(villeDst))

  const date = proteger(lieuEtDate(S, T))
  if (fenetre) {
    // Un en-tête de hauteur fixe : l'adresse est placée au millimètre dans la fenêtre.
    let tete = `<div class="hdr" style="min-height:${Math.max(0, POSTE.suite - S.mt)}mm">${expediteur}`
    if (d.length) tete += `<div class="dest win" style="left:${gauche};top:${S.win_y - S.mt}mm;line-height:${Math.min(S.lh, 1.25)}">${d.join('<br>')}</div>`
    if (date && S.datepos === 'sur') tete += `<div class="datel win-top" style="left:${gauche}">${date}</div>`
    H.push(`${tete}</div>`)
    if (date && S.datepos !== 'sur') H.push(`<div class="datel" style="${S.datepos === 'gauche' ? '' : `margin-left:${gauche}`}">${date}</div>`)
  } else {
    H.push(expediteur)
    const adresse = d.length ? `<div class="dest" style="${droite}">${d.join('<br>')}</div>` : ''
    const jour = date ? `<div class="datel" style="${S.datepos === 'gauche' ? '' : droite}">${date}</div>` : ''
    H.push(...(S.datepos === 'sur' ? [jour, adresse] : [adresse, jour]))
  }

  if (S.mention) H.push(`<div class="mention">${E(S.mention)}</div>`)
  if (S.objet) H.push(`<div class="obj"><strong>${E('Objet : ')}</strong>${E(S.objet)}</div>`)
  if (S.ref) H.push(`<div class="ref">${E('Réf. : ')}${E(S.ref)}</div>`)
  const pj = S.pj.filter((x) => x && x.trim())
  if (pj.length) H.push(`<div class="pj"><strong>${E('P.J. : ')}</strong>${pj.length === 1 ? E(pj[0]) : `<br>${pj.map((p) => `<span class="pj-items">– ${E(p)}</span>`).join('')}`}</div>`)
  if (texteAppel(S)) H.push(`<div class="appel">${E(texteAppel(S))}</div>`)

  const style = `${S.justif ? 'text-align:justify;' : ''}${S.alinea ? 'text-indent:10mm;' : ''}`
  const paragraphes = String(S.corps || '').split(/\n\s*\n/).filter((p) => p.trim())
  if (paragraphes.length) H.push(`<div class="corps">${paragraphes.map((p) => `<p style="${style}">${E(p.trim()).replace(/\n/g, '<br>')}</p>`).join('')}</div>`)
  if (textePolitesse(S)) H.push(`<div class="pol"><p style="${style}">${E(textePolitesse(S))}</p></div>`)

  const signature = []
  if (S.sig_label) signature.push(E('Signature'))
  if (S.sig_space > 0) signature.push(`<span class="sp" style="height:${S.sig_space}mm"></span>`)
  if (S.sig_nom) signature.push(E(S.sig_nom))
  if (signature.length) H.push(`<div class="sign" style="${fenetre ? `margin-left:${gauche}` : droite}">${signature.join('')}</div>`)
  return { html: H.join(''), lignesAdresse: d.length }
}

/** Les marges et le texte de la feuille, pour qui la dessine : l'atelier, et l'aperçu dans la liste des documents. */
export const styleFeuille = (S) => ({ padding: `${S.mt}mm ${S.mx}mm ${S.mb}mm ${S.mx}mm`, fontFamily: S.font, fontSize: `${S.fs}pt`, lineHeight: S.lh })
export function feuilleDe(S) {
  const s = styleFeuille(S)
  return `<div class="sheet" style="${proteger(`padding:${s.padding};font-family:${s.fontFamily};font-size:${s.fontSize};line-height:${s.lineHeight}`)}"><div class="ltr">${rendre(S).html}</div></div>`
}

/** Les marges haute et basse sont celles de la page imprimée ; les marges latérales, celles de la feuille :
    les repères de pli s'impriment ainsi près du bord, et le texte commence au même endroit qu'à l'écran. */
export const cssImpression = (S) => `@media print{@page{size:A4;margin:${S.mt}mm 0 ${S.mb}mm 0}#sheet{padding:0 ${S.mx}mm !important}}`

/** Le courrier en texte brut, pour un formulaire ou un e-mail. */
export function texteBrut(S) {
  const L = []
  const mettre = (...x) => { for (const t of x) if (t) L.push(t) }
  mettre(S.exp_nom, S.exp_qualite, S.exp_adresse, [S.exp_cp, S.exp_ville].filter(Boolean).join(' '), S.exp_tel && `Tél. : ${S.exp_tel}`, S.exp_mail, S.exp_web)
  L.push('')
  const attention = S.dst_attn ? (S.dst_attn_first ? S.dst_attn : `À l’attention de ${S.dst_attn}`) : ''
  mettre(S.dst_attn_first && attention, S.dst_org, S.dst_service, !S.dst_attn_first && attention, S.dst_adresse, [S.dst_cp, S.dst_ville].filter(Boolean).join(' '))
  L.push('')
  mettre(lieuEtDate(S))
  L.push('')
  mettre(S.mention && S.mention.toUpperCase(), S.objet && `Objet : ${S.objet}`, S.ref && `Réf. : ${S.ref}`)
  const pj = S.pj.filter((x) => x && x.trim())
  if (pj.length) L.push(`P.J. : ${pj.length === 1 ? pj[0] : `\n  – ${pj.join('\n  – ')}`}`)
  L.push('')
  mettre(texteAppel(S))
  L.push('')
  mettre(S.corps && S.corps.trim())
  L.push('')
  mettre(textePolitesse(S))
  L.push('')
  mettre(S.sig_nom)
  return L.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
export { estCandidature }
