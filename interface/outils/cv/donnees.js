// Un CV : sa forme, ses modèles, sa remise en ordre. Le format est celui de l'ancien outil « Mon CV » :
// ses fichiers se relisent tels quels.

export const clone = (o) => JSON.parse(JSON.stringify(o))

export const TITRES = {
  fr: { profil: 'Profil', competences: 'Compétences techniques', projets: 'Projets personnels', experience: 'Expérience professionnelle', autres: 'Autres activités', formation: 'Formation', certifications: 'Certifications', langues: 'Langues', interets: "Centres d'intérêt" },
  en: { profil: 'Profile', competences: 'Technical skills', projets: 'Personal projects', experience: 'Work experience', autres: 'Other activities', formation: 'Education', certifications: 'Certifications', langues: 'Languages', interets: 'Interests' },
}
const SANS_TECHNIQUE = { fr: { competences: 'Compétences' }, en: { competences: 'Skills' } }
const TITRES_PROPRES = { extra: SANS_TECHNIQUE, magasin: SANS_TECHNIQUE, canada: SANS_TECHNIQUE }
export const titresDe = (base, langue) => ({ ...(TITRES[langue] ?? TITRES.fr), ...TITRES_PROPRES[base]?.[langue] })

/** Les rubriques qui vont dans la colonne étroite, sauf choix contraire. */
export const COLONNE = { competences: 1, langues: 1, certifications: 1, interets: 1 }
export const THEMES = [['sobre', 'Noir et blanc, lisible par les logiciels de recrutement'], ['colonne', 'Colonne latérale'], ['classique', 'Classique, une colonne'], ['bandeau', 'Bandeau en haut']]
/** Au Canada, un CV n'a pas de photo. */
export const SANS_PHOTO = { canada: 1 }

/** Des polices qui s'intègrent proprement au PDF : le texte se relit et se copie. */
export const POLICES = [['Lato', 'Lato'], ['PT Sans', 'PT Sans'], ['Carlito', 'Carlito, proche de Calibri'], ['Arial', 'Arial'], ['Georgia', 'Georgia, à empattements']]
const POLICES_REMPLACEES = { 'IBM Plex Sans': 'Lato', 'Source Sans 3': 'Carlito', Merriweather: 'Georgia' }
export const COULEURS = [['#1F3A5F', 'Marine'], ['#334155', 'Ardoise'], ['#0F5257', 'Pétrole'], ['#2F5D3A', 'Sapin'], ['#7A1F2B', 'Bordeaux'], ['#C8102E', 'Rouge'], ['#222222', 'Noir']]
export const DENSITES = {
  1: { fs: '8.6pt', lh: 1.30, pad: '11mm', gap: '3mm' },
  2: { fs: '9.2pt', lh: 1.34, pad: '12.5mm', gap: '3.5mm' },
  3: { fs: '9.8pt', lh: 1.38, pad: '14mm', gap: '4mm' },
  4: { fs: '10.4pt', lh: 1.42, pad: '15mm', gap: '4.6mm' },
  5: { fs: '11pt', lh: 1.46, pad: '16mm', gap: '5.2mm' },
}
export const LARGEUR_COLONNE = { sobre: 63, colonne: 68, bandeau: 58 }
const ALIGNEMENTS = ['auto', 'justify', 'left']
const BLOCS = ['contact', 'profil', 'competences', 'projets', 'experience', 'autres', 'formation', 'certifications', 'langues', 'interets']

export const QR_LIENS = ['linkedin', 'site', 'github']
export const QR_NOMS = { linkedin: 'LinkedIn', site: 'Portfolio', github: 'GitHub' }
export const QR_CHAMPS = { linkedin: 'LinkedIn', site: 'Site ou portfolio', github: 'GitHub' }
const QR_DEPART = { linkedin: true, site: true, github: false, pos: 'head', size: 16, caption: true }

// ---------- les listes du formulaire ----------
export const LISTES = {
  skills: { champs: [
    { k: 'label', l: 'Catégorie', ph: 'Réseaux', large: true },
    { k: 'items', l: 'Éléments', sub: 'séparés par des virgules, ou un par ligne', ph: 'TCP/IP, DHCP, DNS', lignes: 4, large: true },
  ], nom: (i) => i.label, vide: 'Groupe sans titre' },
  projets: { champs: [
    { k: 'titre', l: 'Projet', large: true }, { k: 'dates', l: 'Dates', ph: '2024 – aujourd’hui' }, { k: 'lien', l: 'Lien', ph: 'github.com/…', sub: 'facultatif' },
    { k: 'details', l: 'Points clés', sub: 'un par ligne', lignes: 4, large: true },
  ], nom: (i) => i.titre, vide: 'Projet sans titre' },
  exp: { champs: [
    { k: 'poste', l: 'Poste', large: true }, { k: 'org', l: 'Entreprise', pour: { canada: { l: 'Employeur' } } }, { k: 'lieu', l: 'Lieu', pour: { canada: { l: 'Ville' } } }, { k: 'pays', l: 'Pays', seul: 'canada' },
    { k: 'dates', l: 'Dates', ph: 'Sept. 2019 – juin 2022', large: true, pour: { canada: { ph: 'MM/AAAA – MM/AAAA', large: false } } },
    { k: 'details', l: 'Missions', sub: 'une par ligne', lignes: 5, large: true },
  ], nom: (i) => [i.poste, i.org].filter(Boolean).join(', '), vide: 'Expérience sans titre' },
  autres: { champs: [
    { k: 'activite', l: 'Activité', sub: 'recherche d’emploi, voyage, déménagement…', large: true }, { k: 'lieu', l: 'Ville' }, { k: 'pays', l: 'Pays' }, { k: 'dates', l: 'Dates', ph: 'MM/AAAA – MM/AAAA' },
    { k: 'details', l: 'Description', sub: 'facultatif, une ligne par point', lignes: 3, large: true },
  ], nom: (i) => i.activite, vide: 'Activité sans titre' },
  form: { champs: [
    { k: 'diplome', l: 'Diplôme ou formation', large: true }, { k: 'org', l: 'Établissement' }, { k: 'lieu', l: 'Lieu', pour: { canada: { l: 'Ville' } } }, { k: 'pays', l: 'Pays', seul: 'canada' },
    { k: 'dates', l: 'Dates', large: true, pour: { canada: { ph: 'MM/AAAA – MM/AAAA', large: false } } },
    { k: 'details', l: 'Détails', sub: 'facultatif, un par ligne', lignes: 3, large: true },
  ], nom: (i) => i.diplome, vide: 'Formation sans titre' },
  certifs: { champs: [{ k: 'nom', l: 'Certification', large: true }, { k: 'org', l: 'Organisme' }, { k: 'date', l: 'Date', ph: '2027' }], nom: (i) => i.nom, vide: 'Certification sans titre' },
  langues: { champs: [{ k: 'langue', l: 'Langue' }, { k: 'niveau', l: 'Niveau', suggestions: 'niveaux' }], nom: (i) => [i.langue, i.niveau].filter(Boolean).join(', '), vide: 'Langue' },
}
export const NIVEAUX = ['Langue maternelle', 'Bilingue', 'Courant', 'Avancé (C1)', 'Intermédiaire (B2)', 'Intermédiaire (B1)', 'Élémentaire (A2)', 'Notions', 'Native', 'Fluent', 'Intermediate', 'Basic']
export const VIDE = {
  skills: { label: '', items: '' },
  projets: { titre: '', dates: '', lien: '', details: '' },
  exp: { poste: '', org: '', lieu: '', pays: '', dates: '', details: '' },
  autres: { activite: '', lieu: '', pays: '', dates: '', details: '' },
  form: { diplome: '', org: '', lieu: '', pays: '', dates: '', details: '' },
  certifs: { nom: '', org: '', date: '' },
  langues: { langue: '', niveau: '' },
}

// ---------- la forme de chaque sorte de CV, sans aucun contenu ----------
const rubriques = (liste, eteintes = []) => [...liste.map((k) => [k, true]), ...eteintes.map((k) => [k, false])]
const SORTES = {
  it: { apparence: { theme: 'colonne', cols: 2, accent: '#1F3A5F', font: 'Lato', density: 3, skillStyle: 'tags' }, forme: 'round', rubriques: rubriques(['profil', 'competences', 'projets', 'experience', 'formation', 'certifications', 'langues', 'interets']) },
  stage: { apparence: { theme: 'sobre', cols: 2, accent: '#000000', font: 'Carlito', density: 2, skillStyle: 'blocks' }, forme: 'round', rubriques: rubriques(['profil', 'competences', 'experience', 'projets', 'formation', 'certifications', 'langues', 'interets']), zones: { profil: 'side', competences: 'main', formation: 'side', certifications: 'side', langues: 'side', interets: 'side' } },
  extra: { apparence: { theme: 'colonne', cols: 2, accent: '#0F5257', font: 'Lato', density: 4, skillStyle: 'lines' }, forme: 'round', rubriques: rubriques(['profil', 'experience', 'competences', 'formation', 'langues', 'interets', 'certifications'], ['projets']) },
  canada: { apparence: { theme: 'sobre', cols: 1, accent: '#000000', font: 'Carlito', density: 3, skillStyle: 'lines' }, forme: 'soft', rubriques: rubriques(['formation', 'experience', 'autres', 'competences', 'certifications', 'langues'], ['profil', 'projets', 'interets']) },
}
SORTES.magasin = SORTES.extra
export const baseConnue = (b) => (SORTES[b] ? b : 'it')

export function squelette(base) {
  const s = SORTES[baseConnue(base)], titres = titresDe(base, 'fr')
  return {
    ...s.apparence, titlesLang: 'fr',
    photo: { src: '', shape: s.forme, zoom: 1, x: 50, y: 35 },
    ident: { prenom: '', nom: '', titre: '', dispo: '' },
    contact: { tel: '', email: '', ville: '', permis: '', linkedin: '', github: '', site: '', age: '', adresse: '' },
    ...(base === 'canada' ? { pvt: { debut: '' } } : {}),
    profil: '', skills: [], projets: [], exp: [], autres: [], form: [], certifs: [], langues: [], interets: '',
    sections: s.rubriques.map(([key, on]) => ({ key, on, title: titres[key], zone: s.zones?.[key] ?? (COLONNE[key] ? 'side' : 'main') })),
    zones: normZones(), blk: normBlocs(), qr: normQr(),
  }
}

// ---------- les modèles d'un nouveau CV : ce qui est entre crochets est à remplacer ----------
export const MODELES = [
  { base: 'stage', nom: 'Stage ou alternance', detail: 'Noir et blanc sur deux colonnes, compétences détaillées. Lisible par les logiciels de recrutement.' },
  { base: 'it', nom: 'Emploi technique', detail: 'Colonne de couleur, compétences en étiquettes, projets en bonne place.' },
  { base: 'extra', nom: 'Commerce, service, job d’appoint', detail: 'L’expérience d’abord, un texte plus grand.' },
  { base: 'canada', nom: 'PVT Canada (EIC)', detail: 'Tout le parcours depuis 18 ans, sans trou : Établi vérifie les dates. Sans photo.' },
]
const EXP = { poste: '[Poste]', org: '[Entreprise]', lieu: '[Ville]', dates: '[Mois AAAA – mois AAAA]', details: '[Une mission, avec un résultat]\n[Une autre mission]' }
const FORM = { diplome: '[Diplôme ou formation]', org: '[Établissement]', lieu: '[Ville]', dates: '[AAAA – AAAA]', details: '' }
const EXEMPLES = {
  stage: { ident: { titre: '[Métier visé]', dispo: 'Recherche de stage du [date] au [date]' }, profil: '[Qui vous êtes, ce que vous préparez, ce que vous cherchez, en trois phrases.]', skills: [{ label: '[Domaine]', items: '[Ce que vous savez faire, en une phrase]\n[Une autre]' }, { label: '[Domaine]', items: '[Ce que vous savez faire]' }], projets: [{ titre: '[Projet]', dates: '[AAAA]', details: '[Ce que vous avez fait, et ce que ça donne]' }] },
  it: { ident: { titre: '[Métier visé]' }, profil: '[Qui vous êtes et ce que vous apportez, en trois phrases.]', skills: [{ label: 'Systèmes', items: '[Linux], [Windows Server]' }, { label: 'Réseaux', items: '[TCP/IP], [DNS], [DHCP]' }], projets: [{ titre: '[Projet]', dates: '[AAAA]', lien: '', details: '[Le problème, ce que vous avez construit, le résultat]' }] },
  extra: { ident: { titre: '[Métier visé]', dispo: 'Disponible [le week-end, le soir…]' }, profil: '[Votre expérience et vos disponibilités, en deux ou trois phrases.]', skills: [{ label: '[Accueil et vente]', items: '[Accueil des clients], [Encaissement]' }] },
  canada: { form: [{ ...FORM, pays: '[Pays]', dates: '' }], exp: [{ ...EXP, pays: '[Pays]', dates: '' }] },
}
/** Un CV neuf, rempli avec la fiche ; le reste est à compléter. */
export function nouveauCV(base, fiche = {}) {
  const cv = squelette(base), x = EXEMPLES[baseConnue(base)] ?? {}
  Object.assign(cv.ident, { prenom: fiche.prenom || '[Prénom]', nom: fiche.nom || '[Nom]' }, x.ident)
  Object.assign(cv.contact, { tel: fiche.tel ?? '', email: fiche.mail ?? '' })
  if (base === 'canada') Object.assign(cv.contact, { tel: telInternational(fiche.tel), adresse: [fiche.adresse?.replace(/\n/g, ', '), [fiche.cp, fiche.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ') })
  else Object.assign(cv.contact, { ville: fiche.ville ?? '', linkedin: fiche.linkedin ?? '', github: fiche.github ?? '', site: fiche.site ?? '' })
  if (fiche.photo?.src && !SANS_PHOTO[base]) cv.photo = { ...cv.photo, ...fiche.photo, shape: cv.photo.shape }
  cv.profil = x.profil ?? ''
  cv.skills = (x.skills ?? []).map((i) => ({ ...VIDE.skills, ...i }))
  cv.projets = (x.projets ?? []).map((i) => ({ ...VIDE.projets, ...i }))
  cv.exp = (x.exp ?? [EXP]).map((i) => ({ ...VIDE.exp, ...i }))
  cv.form = (x.form ?? [FORM]).map((i) => ({ ...VIDE.form, ...i }))
  cv.langues = [{ langue: 'Français', niveau: '[Niveau]' }]
  return cv
}

// ---------- la remise en ordre d'un CV enregistré ----------
const nombre = (v, min, max, defaut) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defaut }
const objet = (x) => (x && typeof x === 'object' ? x : {})
export function normZone(z, colonne = false) {
  const o = objet(z)
  return {
    size: nombre(o.size, 75, 125, 100), lh: nombre(o.lh, -0.2, 0.3, 0), gap: nombre(o.gap, 0, 250, 100), align: ALIGNEMENTS.includes(o.align) ? o.align : 'auto',
    ...(colonne ? { width: o.width ? nombre(o.width, 45, 95, 0) : 0 } : {}),
  }
}
export function normZones(z) { return { side: normZone(objet(z).side, true), main: normZone(objet(z).main) } }
export function normBlocs(b) {
  return Object.fromEntries(BLOCS.map((k) => {
    const x = objet(objet(b)[k])
    return [k, { size: nombre(x.size, 70, 140, 100), lh: nombre(x.lh, -0.2, 0.3, 0), bx: nombre(x.bx, -3, 12, 0), align: ALIGNEMENTS.includes(x.align) ? x.align : 'auto', title: x.title !== false }]
  }))
}
export function normQr(q) {
  const o = objet(q)
  return {
    ...Object.fromEntries(QR_LIENS.map((k) => [k, o[k] !== undefined ? !!o[k] : QR_DEPART[k]])),
    pos: o.pos === 'side' ? 'side' : 'head', size: nombre(o.size, 12, 32, QR_DEPART.size), caption: o.caption !== undefined ? !!o.caption : QR_DEPART.caption,
  }
}

export function normaliser(d, base) {
  const s = squelette(base)
  if (!d || typeof d !== 'object') return s
  const depart = { theme: s.theme, font: s.font, accent: s.accent, sections: s.sections }
  for (const k of ['theme', 'cols', 'accent', 'font', 'density', 'skillStyle', 'titlesLang', 'profil', 'interets']) if (d[k] !== undefined) s[k] = d[k]
  for (const k of ['photo', 'ident', 'contact']) Object.assign(s[k], objet(d[k]))
  for (const k of Object.keys(LISTES)) if (Array.isArray(d[k])) s[k] = d[k].map((i) => ({ ...VIDE[k], ...i }))
  if (Array.isArray(d.sections)) {
    const titres = titresDe(base, s.titlesLang), vues = new Set(), zoneDe = Object.fromEntries(depart.sections.map((x) => [x.key, x.zone]))
    s.sections = []
    for (const x of d.sections) {
      if (!x || !TITRES.fr[x.key] || vues.has(x.key)) continue
      vues.add(x.key)
      s.sections.push({ key: x.key, on: x.on !== false, title: x.title || titres[x.key], zone: ['side', 'main'].includes(x.zone) ? x.zone : zoneDe[x.key] ?? (COLONNE[x.key] ? 'side' : 'main') })
    }
    for (const x of depart.sections) if (!vues.has(x.key)) s.sections.push(clone(x))
  }
  if (base === 'canada') { separerActivites(s, d); s.pvt = { debut: '', ...objet(d.pvt) } }
  Object.assign(s, { zones: normZones(d.zones), blk: normBlocs(d.blk), qr: normQr(d.qr) })
  if (!THEMES.some(([t]) => t === s.theme)) s.theme = depart.theme
  if (!POLICES.some(([p]) => p === s.font)) s.font = POLICES_REMPLACEES[s.font] ?? depart.font
  if (!/^#[0-9a-f]{6}$/i.test(s.accent)) s.accent = depart.accent
  s.cols = s.cols === 1 ? 1 : 2
  s.density = Math.min(5, Math.max(1, parseInt(s.density, 10) || 3))
  return s
}
/** Fichiers d'avant la séparation : les lignes sans employeur passent dans « Autres activités », juste après l'expérience. */
function separerActivites(s, d) {
  const anciens = ['Expérience professionnelle et autres activités', 'Work experience and other activities']
  if (!Array.isArray(d.autres)) {
    s.autres = []
    s.exp = s.exp.filter((e) => {
      if (String(e.org || '').trim() || !String(e.poste || '').trim()) return true
      s.autres.push({ activite: e.poste, lieu: e.lieu || '', pays: e.pays || '', dates: e.dates || '', details: e.details || '', ...(e.hidden ? { hidden: true } : {}) })
      return false
    })
  }
  if (Array.isArray(d.sections) && !d.sections.some((x) => x?.key === 'autres')) {
    const rang = (k) => s.sections.findIndex((x) => x.key === k)
    const [autres] = s.sections.splice(rang('autres'), 1)
    s.sections.splice(rang('experience') + 1, 0, autres)
  }
  for (const x of s.sections) if (x.key === 'experience' && anciens.includes(x.title)) x.title = titresDe('canada', s.titlesLang).experience
}

/** Un numéro français au format international, pour un dossier lu à l'étranger. */
export function telInternational(t) {
  const n = String(t || '').trim().replace(/[\s.-]/g, '')
  return /^0[1-9]\d{8}$/.test(n) ? `+33 ${n[1]} ${n.slice(2).replace(/(\d\d)(?=\d)/g, '$1 ')}` : String(t || '').trim()
}
