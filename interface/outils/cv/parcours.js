// Le parcours d'un dossier canadien : tout depuis 18 ans, sans trou. Lire les dates, trouver ce qui manque.
// Un mois est un nombre : année × 12 + mois (janvier = 0).

import { visibles } from './rendu.js'

const MOIS = { janv: 1, jan: 1, fevr: 2, fev: 2, feb: 2, mars: 3, mar: 3, avr: 4, apr: 4, mai: 5, may: 5, juin: 6, jun: 6, juil: 7, jul: 7, aout: 8, aug: 8, sept: 9, sep: 9, oct: 10, nov: 11, dec: 12 }
const moisDuMot = (m) => MOIS[m.slice(0, 4)] || MOIS[m.slice(0, 3)] || 0
const plat = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\u2018\u2019`]/g, "'")
export const moisCourant = (d = new Date()) => d.getFullYear() * 12 + d.getMonth()
export const ecrireMois = (i) => `${String((i % 12) + 1).padStart(2, '0')}/${Math.floor(i / 12)}`

/** 09/2022, sept. 2022, 15/03/2020, 2024 – aujourd’hui, depuis mars 2023… */
function lireDates(texte) {
  const t = plat(texte), sortie = []
  const motif = /(?:\d{1,2}[/.-])?(\d{1,2})\s*[/.-]\s*(\d{4})|(\d{1,2})\s+(\d{4})|(?:\d{1,2}(?:er)?\s+)?([a-z]+)\.?\s*(\d{4})|(\d{4})|(aujourd'?hui|a ce jour|en cours|actuellement|maintenant|present|now|today|current)/g
  const annee = (a) => { const n = parseInt(a, 10); return n >= 1950 && n <= 2100 ? n : 0 }
  for (const m of t.matchAll(motif)) {
    const avant = m.index ? t[m.index - 1] : ''
    if (m[1] || m[3]) {
      const mois = parseInt(m[1] || m[3], 10), a = annee(m[2] || m[4])
      if (/\d/.test(avant) || mois < 1 || mois > 12 || !a) sortie.illisible = true
      else sortie.push({ a, m: mois })
    } else if (m[5]) {
      const a = annee(m[6])
      if (a) sortie.push({ a, m: moisDuMot(m[5]) })
      else sortie.illisible = true
    } else if (m[7]) {
      const a = annee(m[7])
      if (!a || /\d/.test(avant)) sortie.illisible = true
      else sortie.push({ a, m: 0 })
    } else sortie.push({ present: true })
  }
  // Un chiffre qui n'appartient à aucune date : une écriture inconnue.
  if (/\d/.test(t.replace(motif, ' '))) sortie.illisible = true
  sortie.depuis = /(^|[^a-z])(depuis|since|des|from|a partir)([^a-z]|$)/.test(t)
  return sortie
}

const DIT = {
  absente: 'dates manquantes',
  crochets: 'dates à compléter',
  illisible: 'dates illisibles : écrivez-les sous la forme 09/2022 – 10/2026',
  plusieurs: 'plusieurs périodes sur la même ligne : faites une ligne par période',
  ordre: 'la date de fin est avant la date de début',
  annee: 'mois manquant : écrivez le mois et l’année (MM/AAAA)',
  seule: 'une seule date : indiquez le début et la fin, ou « aujourd’hui »',
}

/** Une période. `erreur` : inutilisable. `doute` : utilisée, mais à préciser. */
export function lirePeriode(texte, auj = moisCourant()) {
  const brut = String(texte ?? '').trim()
  if (!brut) return { erreur: 'absente' }
  if (/[[\]]/.test(brut)) return { erreur: 'crochets' }
  const d = lireDates(brut)
  if (d.illisible || !d.length || d[0].present) return { erreur: 'illisible' }
  if (d.length > 2) return { erreur: 'plusieurs' }
  const [a, b] = d, debut = a.a * 12 + (a.m ? a.m - 1 : 0)
  let fin, doute = ''
  if (b) fin = b.present ? auj : b.a * 12 + (b.m ? b.m - 1 : 11)
  else if (d.depuis) fin = auj
  else { fin = a.a * 12 + (a.m ? a.m - 1 : 11); doute = 'seule' }
  if (fin < debut) return { erreur: 'ordre' }
  if (!a.m || (b && !b.present && !b.m)) doute = 'annee'
  return { debut, fin, doute }
}
export function lireMois(texte) {
  const brut = String(texte ?? '').trim()
  if (!brut) return { erreur: 'absente' }
  const d = lireDates(brut)
  if (d.illisible || d.length !== 1 || d[0].present) return { erreur: 'illisible' }
  return d[0].m ? { mois: d[0].a * 12 + d[0].m - 1 } : { erreur: 'annee' }
}

export function duree(n) {
  const a = Math.floor(n / 12), m = n % 12
  return [a && `${a} an${a > 1 ? 's' : ''}`, m && `${m} mois`].filter(Boolean).join(' et ')
}

const LISTES = [['form', 'diplome', 'établissement'], ['exp', 'poste', 'employeur'], ['autres', 'activite', '']]

/** Ce qui manque à un parcours : des trous, des dates, une ville, un pays. */
export function verifier(S, auj = moisCourant()) {
  const lignes = LISTES.flatMap(([liste, cle, mot]) => visibles(S[liste]).map((l) => ({ l, liste, cle, mot, i: S[liste].indexOf(l), nom: String(l[cle] || l.org || '').trim() || 'Ligne sans intitulé', p: lirePeriode(l.dates, auj) }))
    .filter(({ l, cle: c }) => [l[c], l.org, l.dates].some((x) => String(x || '').trim())))
  const datees = lignes.filter((x) => !x.p.erreur)
  const majorite = lireMois(S.pvt?.debut)
  const depart = !majorite.erreur ? majorite.mois : datees.length ? Math.min(...datees.map((x) => x.p.debut)) : null

  // Chaque mois, de la majorité à aujourd'hui, est couvert par au moins une ligne.
  const trous = []
  if (depart !== null && depart <= auj) {
    let debut = null
    for (let m = depart; m <= auj + 1; m++) {
      const couvert = m > auj || datees.some((x) => x.p.debut <= m && m <= x.p.fin)
      if (!couvert) debut ??= m
      else if (debut !== null) { trous.push({ debut, fin: m - 1 }); debut = null }
    }
  }
  const dates = [], infos = []
  const crochets = (x) => /[[\]]/.test(String(x || '')), vide = (x) => !String(x ?? '').trim() || crochets(x)
  for (const x of lignes) {
    const ou = { liste: x.liste, i: x.i }, dit = x.p.erreur || x.p.doute
    if (dit) dates.push({ ...ou, nom: x.nom, dit: DIT[dit], champ: 'dates' })
    const manque = [[crochets(x.l[x.cle]), 'intitulé', x.cle], [crochets(x.l.org), x.mot, 'org'], [vide(x.l.lieu), 'ville', 'lieu'], [vide(x.l.pays), 'pays', 'pays']].filter(([oui]) => oui)
    if (manque.length) infos.push({ ...ou, nom: x.nom, dit: `${manque.map(([, m]) => m).join(', ')} à compléter`, champ: manque[0][2] })
  }
  // Chaque liste va du plus récent au plus ancien.
  const desordre = LISTES.some(([liste]) => {
    const p = visibles(S[liste]).map((l) => lirePeriode(l.dates, auj)).filter((x) => !x.erreur)
    return p.some((x, i) => i > 0 && (x.fin > p[i - 1].fin || (x.fin === p[i - 1].fin && x.debut > p[i - 1].debut)))
  })
  return { auj, depart, majorite, datees: datees.length, trous, dates, infos, desordre }
}

/** Du plus récent au plus ancien ; les lignes sans date lisible restent à la fin, dans leur ordre. */
export function trierParDate(liste, auj = moisCourant()) {
  return liste.map((l, i) => { const p = lirePeriode(l.dates, auj); return { l, i, p: p.erreur ? null : p } })
    .sort((x, y) => (!x.p || !y.p ? (x.p ? -1 : y.p ? 1 : 0) || x.i - y.i : y.p.fin - x.p.fin || y.p.debut - x.p.debut || x.i - y.i))
    .map((x) => x.l)
}

/** Une période vide devient une ligne d'« Autres activités », à sa place. Renvoie son rang. */
export function comblerTrou(autres, debut, fin) {
  const ligne = { activite: '[Activité : recherche d’emploi, voyage…]', lieu: '[ville]', pays: '[pays]', dates: `${ecrireMois(debut)} – ${ecrireMois(fin)}`, details: '' }
  const i = autres.findIndex((l) => { const p = lirePeriode(l.dates); return !p.erreur && p.fin < fin })
  const rang = i < 0 ? autres.length : i
  autres.splice(rang, 0, ligne)
  return rang
}
