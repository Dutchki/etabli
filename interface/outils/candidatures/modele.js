// Le suivi des candidatures : ses règles et ses calculs, sans rien d'affiché.
// Sert à l'écran, au processus principal (import, envoi noté depuis un courrier) et aux essais.

export const STATUTS = {
  echange: 'En discussion',
  entretien: 'Entretien',
  acceptee: 'Acceptée',
  relancee: 'Relancée',
  envoyee: 'Envoyée',
  preparee: 'Prête à envoyer',
  piste: 'Piste',
  refusee: 'Refusée',
  ecartee: 'Écartée',
}
export const ORDRE = ['acceptee', 'entretien', 'echange', 'relancee', 'envoyee', 'preparee', 'piste', 'refusee', 'ecartee'] // tri « à suivre »
export const PARCOURS = ['piste', 'preparee', 'envoyee', 'relancee', 'echange', 'entretien', 'acceptee', 'refusee', 'ecartee'] // menu des statuts
export const TYPES = { envoi: 'Envoi', relance: 'Relance', appel: 'Appel', reponse: 'Réponse', entretien: 'Entretien', refus: 'Refus', note: 'Note' }
export const FERMES = ['refusee', 'ecartee', 'acceptee']
export const EN_DISCUSSION = ['echange', 'entretien', 'acceptee']

export const estFermee = (c) => FERMES.includes(c.statut)
export const enDiscussion = (c) => EN_DISCUSSION.includes(c.statut)

// ---------- les dates : des jours entiers, sans fuseau ----------
const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const JOUR = 864e5
const deux = (n) => String(n).padStart(2, '0')

export const iso = (d) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`
export const aujourdhui = () => iso(new Date())
/** Le numéro du jour, ou null si ce n'est pas une date. */
export function numero(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '')
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / JOUR : null
}
const depuisNumero = (n) => new Date(n * JOUR).toISOString().slice(0, 10)
export const plusJours = (s, k) => depuisNumero((numero(s) ?? numero(aujourdhui())) + k)
export const ecart = (s, auj = aujourdhui()) => { const n = numero(s); return n === null ? null : n - numero(auj) }

export function dateCourte(s, { longue = false, auj = aujourdhui() } = {}) {
  const n = numero(s)
  if (n === null) return ''
  const d = new Date(n * JOUR), j = d.getUTCDate(), a = d.getUTCFullYear()
  const annee = longue || String(a) !== auj.slice(0, 4) ? ` ${a}` : ''
  return `${j === 1 ? '1er' : j} ${(longue ? MOIS : MOIS_COURTS)[d.getUTCMonth()]}${annee}`
}
export const dateLongue = (s) => dateCourte(s, { longue: true })
export const dateJour = (s) => { const n = numero(s); return n === null ? '' : `${JOURS[new Date(n * JOUR).getUTCDay()]} ${dateLongue(s)}` }
export const dateChiffres = (s) => (numero(s) === null ? '' : s.split('-').reverse().join('/'))
export function relatif(s, auj = aujourdhui()) {
  const k = ecart(s, auj)
  if (k === null) return ''
  if (k === 0) return 'aujourd’hui'
  if (k === 1) return 'demain'
  if (k === -1) return 'hier'
  return k > 0 ? `dans ${k} j` : `il y a ${-k} j`
}
/** Lundi en fin de semaine ; le 5 janvier pendant la pause de fin d'année. */
export function prochainJourOuvre(auj = aujourdhui()) {
  const d = new Date(numero(auj) * JOUR), m = d.getUTCMonth(), j = d.getUTCDate(), a = d.getUTCFullYear()
  if ((m === 11 && j >= 18) || (m === 0 && j <= 4)) return `${m === 11 ? a + 1 : a}-01-05`
  const jour = d.getUTCDay()
  return plusJours(auj, jour === 5 ? 3 : jour === 6 ? 2 : 1)
}

// ---------- l'état ----------
const LISTES = ['tels', 'emails', 'historique', 'documents', 'verifier', 'sources', 'fichiers']
const TEXTES = ['code', 'org', 'entite', 'categorie', 'priorite', 'adresse', 'web', 'canal', 'envoi', 'notes', 'resumeBilan']

export function normaliserFiche(c) {
  const f = { ...c }
  f.id = String(f.id || nouvelId())
  f.destinataire = { nom: '', fonction: '', ...(f.destinataire ?? {}) }
  f.prochaine = { date: '', texte: '', ...(f.prochaine ?? {}) }
  for (const k of LISTES) f[k] = Array.isArray(f[k]) ? [...f[k]] : []
  for (const k of TEXTES) f[k] = f[k] == null ? '' : String(f[k])
  f.envoiApprox = !!f.envoiApprox
  if (!STATUTS[f.statut]) f.statut = 'piste'
  return f
}
export function normaliser(etat) {
  const e = etat && typeof etat === 'object' ? etat : {}
  return {
    ...e,
    version: e.version ?? 1,
    recherche: { titre: 'Suivi des candidatures', precision: '', ...(e.recherche ?? {}) },
    bilan: { difficultes: '', besoins: '', ...(e.bilan ?? {}) },
    candidatures: (Array.isArray(e.candidatures) ? e.candidatures : []).map(normaliserFiche),
  }
}
export const nouvelId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
export const ficheVide = (champs = {}) => normaliserFiche({ id: nouvelId(), org: 'Nouvelle candidature', statut: 'piste', ...champs })

// ---------- les calculs ----------
export const nombre = (c, type) => c.historique.filter((e) => e.type === type).length
export const contactee = (c) => !['piste', 'preparee', 'ecartee'].includes(c.statut)
export const aRepondu = (c) => ['refusee', ...EN_DISCUSSION].includes(c.statut) || nombre(c, 'reponse') > 0 || nombre(c, 'refus') > 0
export const enRetard = (c, auj) => !estFermee(c) && (ecart(c.prochaine.date, auj) ?? 0) < 0
export const dernierEnvoi = (c) => c.historique.reduce((d, e) => (e.type === 'envoi' && e.date > d ? e.date : d), c.envoi || '')

/** Du plus récent au plus ancien ; le même jour, le dernier ajouté d'abord. */
export const evenements = (c, types) => c.historique
  .map((e, i) => ({ e, i }))
  .filter((x) => !types || types.includes(x.e.type))
  .sort((a, b) => (a.e.date < b.e.date ? 1 : a.e.date > b.e.date ? -1 : b.i - a.i))
export const dernierEvenement = (c, types) => evenements(c, types)[0]?.e ?? null

export const GROUPES = [
  { id: 'tout', nom: 'Toutes', test: () => true },
  { id: 'retard', nom: 'Relances en retard', test: (c) => enRetard(c) },
  { id: 'discussion', nom: 'En discussion', test: enDiscussion },
  { id: 'attente', nom: 'Sans réponse', test: (c) => ['envoyee', 'relancee'].includes(c.statut) },
  { id: 'avenir', nom: 'À envoyer', test: (c) => ['preparee', 'piste'].includes(c.statut) },
  { id: 'refus', nom: 'Refusées', test: (c) => c.statut === 'refusee' },
  { id: 'ecartees', nom: 'Écartées', test: (c) => c.statut === 'ecartee' },
]

export function chiffres(liste, auj = aujourdhui()) {
  const contactees = liste.filter(contactee)
  const sansReponse = contactees.filter((c) => !aRepondu(c))
  const age = (c) => ecart(dernierEnvoi(c), auj)
  const entretiens = liste.flatMap((c) => c.historique.filter((e) => e.type === 'entretien').map((e) => ({ c, e }))).sort((a, b) => (a.e.date < b.e.date ? 1 : -1))
  return {
    contactees: contactees.length,
    recentes: contactees.filter((c) => age(c) !== null && age(c) >= -30).length,
    relances: liste.reduce((n, c) => n + nombre(c, 'relance'), 0),
    relancees: liste.filter((c) => nombre(c, 'relance') > 0).length,
    reponses: contactees.length - sansReponse.length,
    refus: liste.filter((c) => c.statut === 'refusee').length,
    discussion: liste.filter(enDiscussion),
    entretiens,
    sansReponse: sansReponse.length,
    vieilles: sansReponse.filter((c) => age(c) !== null && age(c) < -30).length,
    retard: liste.filter((c) => enRetard(c, auj)).length,
  }
}

/** Les prochaines actions, rangées : aujourd'hui, en retard, à venir, sans date. */
export function aFaire(liste, auj = aujourdhui()) {
  const g = { jour: [], retard: [], venir: [], sans: [] }
  for (const c of liste) {
    if (estFermee(c) || !(c.prochaine.texte || c.prochaine.date)) continue
    const k = ecart(c.prochaine.date, auj)
    g[k === null ? 'sans' : k < 0 ? 'retard' : k === 0 ? 'jour' : 'venir'].push({ c, k })
  }
  const nom = (a, b) => a.c.org.localeCompare(b.c.org, 'fr')
  const tri = (a, b) => a.k - b.k || ORDRE.indexOf(a.c.statut) - ORDRE.indexOf(b.c.statut) || nom(a, b)
  for (const k of ['jour', 'retard', 'venir']) g[k].sort(tri)
  g.sans.sort(nom)
  return { ...g, total: g.jour.length + g.retard.length + g.venir.length + g.sans.length }
}

/** Le statut suit ce qui se passe : un envoi, une réponse, un refus. Renvoie le nouveau, ou null. */
export function suivreStatut(c, type) {
  const avant = c.statut
  if (type === 'envoi' && ['piste', 'preparee'].includes(avant)) c.statut = 'envoyee'
  else if ((type === 'relance' || type === 'appel') && avant === 'envoyee') c.statut = 'relancee'
  else if (type === 'reponse' && ['envoyee', 'relancee', 'piste', 'preparee'].includes(avant)) c.statut = 'echange'
  else if (type === 'entretien' && avant !== 'acceptee') c.statut = 'entretien'
  else if (type === 'refus') c.statut = 'refusee'
  return c.statut === avant ? null : c.statut
}
export function ajouterEvenement(c, ev, suivre = true) {
  c.historique.push(ev)
  if (ev.type === 'envoi' && !c.envoi) c.envoi = ev.date
  return suivre ? suivreStatut(c, ev.type) : null
}
/** Une action faite : son type, deviné à ses mots. */
export const typeAction = (t) => (/relan|rappel|appel/i.test(t) ? 'relance' : /envo|post/i.test(t) ? 'envoi' : 'note')

export function trier(liste, tri) {
  const nom = (a, b) => a.org.localeCompare(b.org, 'fr')
  const prochaine = (a, b) => (numero(a.prochaine.date) ?? Infinity) - (numero(b.prochaine.date) ?? Infinity) || 0
  const envoi = (a, b) => { const x = dernierEnvoi(a), y = dernierEnvoi(b); return x < y ? 1 : x > y ? -1 : 0 }
  const par = {
    nom,
    envoi: (a, b) => envoi(a, b) || nom(a, b),
    prochaine: (a, b) => prochaine(a, b) || nom(a, b),
    suivi: (a, b) => ORDRE.indexOf(a.statut) - ORDRE.indexOf(b.statut) || prochaine(a, b) || nom(a, b),
  }
  return [...liste].sort(par[tri] ?? par.suivi)
}

export const sansAccents = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export const texteRecherche = (c) => sansAccents([c.org, c.entite, c.code, c.categorie, c.destinataire.nom, c.destinataire.fonction, c.adresse, c.canal, c.notes, c.prochaine.texte,
  ...c.tels.flatMap((t) => [t.num, t.label]), ...c.emails.map((m) => m.addr), ...c.documents].join(' '))
export const cherche = (texte, demande) => sansAccents(demande).split(/\s+/).filter(Boolean).every((m) => texte.includes(m))

/** « Jeanne MARTIN » → « Jeanne Martin », pour l'affichage courant. */
export const nomPropre = (n) => String(n).replace(/(^|[^\p{L}])(\p{Lu})([\p{Lu}'’-]+)(?!\p{L})/gu, (_, a, b, c) => a + b + c.toLowerCase().replace(/([-'’])(\p{L})/gu, (x, s, l) => s + l.toUpperCase()))

// ---------- vers un courrier ----------
/** Une adresse sur plusieurs lignes → rue, code postal, ville. */
export function decouperAdresse(texte) {
  const lignes = String(texte || '').split('\n').map((l) => l.trim()).filter(Boolean)
  const i = lignes.findLastIndex((l) => /^\d{5}\s+\S/.test(l))
  if (i < 0) return { adresse: lignes.join('\n'), cp: '', ville: '' }
  const [, cp, ville] = /^(\d{5})\s+(.+)$/.exec(lignes[i])
  return { adresse: lignes.filter((_, j) => j !== i).join('\n'), cp, ville }
}
/** Les champs « destinataire » d'un courrier, remplis depuis une fiche. */
export function versCourrier(c) {
  const { adresse, cp, ville } = decouperAdresse(c.adresse)
  return { dst_org: c.org, dst_service: c.destinataire.fonction, dst_attn: c.destinataire.nom, dst_attn_first: true, dst_adresse: adresse, dst_cp: cp, dst_ville: ville }
}
const cle = (t) => sansAccents(t).replace(/[^a-z0-9]+/g, ' ').trim()
/** La fiche d'une entreprise citée par un courrier : même nom, ou un nom contenu dans l'autre s'il n'y en a qu'une. */
export function ficheDe(liste, org) {
  const o = cle(org)
  if (!o) return null
  const exactes = liste.filter((c) => cle(c.org) === o)
  if (exactes.length === 1) return exactes[0]
  const proches = liste.filter((c) => { const k = cle(c.org); return k && (` ${o} `.includes(` ${k} `) || ` ${k} `.includes(` ${o} `)) })
  return exactes.length ? null : proches.length === 1 ? proches[0] : null
}

// ---------- ce qui sort ----------
export function texteBilan(etat, { signature = '', champs = false, auj = aujourdhui() } = {}) {
  const s = chiffres(etat.candidatures, auj)
  const l = [`État des lieux de ma recherche, au ${dateJour(auj)}`]
  const ligne = [signature, etat.recherche.precision].filter(Boolean).join(' · ')
  if (ligne) l.push(ligne)
  l.push('', `• Candidatures envoyées : ${s.contactees} structure${s.contactees > 1 ? 's' : ''}`,
    `• Relances effectuées : ${s.relances}`,
    `• Retours obtenus : ${s.reponses} (${s.refus} refus, ${s.discussion.length} en discussion)`,
    `• Entretiens réalisés : ${s.entretiens.length}${s.entretiens.length ? ` (${s.entretiens.map((x) => `${x.c.org}, ${dateCourte(x.e.date)}`).join(' ; ')})` : ''}`,
    `• Candidatures en cours, sans réponse : ${s.sansReponse}`)
  if (s.discussion.length) {
    l.push('• Pistes en cours :')
    for (const c of s.discussion) l.push(`   – ${c.org}${c.resumeBilan ? ` : ${c.resumeBilan}` : ''}`)
  }
  if (champs) l.push('', 'Principales difficultés :', etat.bilan.difficultes.trim() || '…', '', 'Besoins d’accompagnement :', etat.bilan.besoins.trim() || '…')
  return l.join('\n')
}

const cellule = (v) => { const t = v == null ? '' : String(v); return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }
export function versCSV(liste) {
  const tete = ['Code', 'Structure', 'Service', 'Catégorie', 'Priorité', 'Statut', 'Destinataire', 'Fonction', 'Adresse', 'Téléphones', 'E-mails',
    'Canal', 'Envoyée le', 'Relances faites', 'Dernier événement', 'Prochaine action (date)', 'Prochaine action', 'Notes']
  const lignes = trier(liste, 'nom').map((c) => {
    const d = dernierEvenement(c)
    return [c.code, c.org, c.entite, c.categorie, c.priorite, STATUTS[c.statut], c.destinataire.nom, c.destinataire.fonction, c.adresse.replace(/\n/g, ', '),
      c.tels.map((t) => t.num).join(' / '), c.emails.map((m) => m.addr).join(' / '), c.canal, dateChiffres(dernierEnvoi(c)), nombre(c, 'relance'),
      d ? `${d.quand || dateChiffres(d.date)} : ${d.texte}` : '', dateChiffres(c.prochaine.date), c.prochaine.texte, c.notes.replace(/\n/g, ' ')]
  })
  return '\ufeff' + [tete, ...lignes].map((l) => l.map(cellule).join(';')).join('\r\n')
}
