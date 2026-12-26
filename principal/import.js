// L'import : reconnaître les anciens outils HTML et leurs exports, et en tirer les données.
// Rien n'est modifié ni effacé dans les fichiers d'origine : on lit, on montre, puis on copie.

import { readFile, readdir, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { basename, dirname, extname, join } from 'node:path'
import { sansAccents } from '../interface/commun/texte.js'
import { phrasesCoupees, resume as resumeCourrier } from '../interface/outils/courriers/resume.js'
import { resume as resumeCV } from '../interface/outils/cv/resume.js'
import { ouvrirZip } from './zip.js'

const MAX = 25 * 1024 * 1024
const CV_DEBUT = '/*CV_DATA_START*/', CV_FIN = '/*CV_DATA_END*/'
const GRAINE = /<script[^>]*\btype="application\/json"[^>]*>([\s\S]*?)<\/script>/gi

const json = (t) => { try { return JSON.parse(t) } catch { return undefined } }
const objet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x)
export const empreinte = (x) => createHash('sha256').update(typeof x === 'string' || Buffer.isBuffer(x) ? x : JSON.stringify(x)).digest('hex').slice(0, 24)

const estCV = (d) => objet(d) && objet(d.ident) && objet(d.contact) && Array.isArray(d.sections)
const estCourrier = (d) => objet(d) && 'corps' in d && 'appel_idx' in d && ('exp_nom' in d || 'dst_org' in d)
const estSuivi = (d) => objet(d) && Array.isArray(d.candidatures) && d.candidatures.every((c) => objet(c) && 'org' in c)
const estBanque = (d) => Array.isArray(d) && d.length > 3 && d.every((q) => objet(q) && 'q' in q && 'a' in q)

const decoder = (t) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, '’')
export function titrePage(html) {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)
  return m ? decoder(m[1]).replace(/\s+/g, ' ').trim().slice(0, 80) : ''
}

function donneesCV(d) {
  if (estCV(d)) return { versions: [{ nom: 'CV importé', base: 'it', cv: d }], date: null }
  if (!objet(d) || !Array.isArray(d.versions)) return null
  const versions = d.versions.filter((v) => estCV(v?.cv)).map((v) => ({ nom: String(v.name || 'CV'), base: String(v.base || 'it'), cv: v.cv }))
  return versions.length ? { versions, date: d.savedAt ? new Date(d.savedAt) : null } : null
}

/**
 * Dit ce qu'est un fichier, à son contenu (pas à son nom).
 * @returns {{ type: string, donnees?: any, date?: Date | null, titre?: string }}
 */
export function reconnaitre(nom, octets) {
  const ext = extname(nom).toLowerCase()
  if (octets.subarray(0, 5).toString('latin1') === '%PDF-') return { type: 'pdf' }
  if (ext !== '.json' && ext !== '.html' && ext !== '.htm') return { type: 'inconnu' }
  const texte = octets.toString('utf8').replace(/^\uFEFF/, '')

  if (ext === '.json') {
    const d = json(texte)
    if (d === undefined) return { type: 'inconnu' }
    const cv = donneesCV(d)
    if (cv) return { type: 'cv', donnees: cv.versions, date: cv.date }
    if (estCourrier(d)) return { type: 'courrier', donnees: d }
    if (estSuivi(d)) return { type: 'suivi', donnees: d, date: d.savedAt ? new Date(d.savedAt) : null }
    if (estBanque(d)) return { type: 'banque', titre: `${d.length} questions` }
    if (d?.etabli && d.outil && d.donnees) return { type: 'document', donnees: d, date: d.modifie ? new Date(d.modifie) : null }
    return { type: 'inconnu' }
  }

  const i = texte.indexOf(CV_DEBUT), j = texte.indexOf(CV_FIN)
  if (i >= 0 && j > i) {
    const cv = donneesCV(json(texte.slice(i + CV_DEBUT.length, j)))
    return cv ? { type: 'cv', donnees: cv.versions, date: cv.date } : { type: 'outil-vide', titre: 'Mon CV' }
  }
  for (const m of texte.matchAll(GRAINE)) {
    const d = json(m[1])
    if (estSuivi(d)) return { type: 'suivi', donnees: d, date: d.savedAt ? new Date(d.savedAt) : null }
  }
  if (/redacteur-courriers\.prefs|<title>\s*Rédacteur de courriers/i.test(texte)) return { type: 'outil-vide', titre: 'Rédacteur de courriers' }
  if (!/<(html|body|script|style|title)\b/i.test(texte)) return { type: 'inconnu' }
  return { type: 'page', titre: titrePage(texte) || basename(nom, ext) }
}

/**
 * Ouvre des fichiers, des dossiers et des archives, et rend la liste de ce qu'ils contiennent.
 * `recherche` : on parcourt des dossiers entiers ; les dépôts de code et les dossiers cachés sont passés.
 */
export async function ouvrir(chemins, { profondeur = 4, recherche = false, sauf = [], maximum = 4000 } = {}) {
  const sortie = []
  let vus = 0
  const visiter = async (chemin, p, choisi) => {
    if (sauf.includes(chemin) || vus > maximum) return
    let s
    try { s = await stat(chemin) } catch { return }
    if (s.isDirectory()) {
      const nom = basename(chemin)
      if (p < 0 || (!choisi && (nom.startsWith('.') || nom === 'node_modules'))) return
      const noms = (await readdir(chemin).catch(() => [])).sort()
      if (!choisi && noms.includes('.git')) return
      for (const n of noms) await visiter(join(chemin, n), p - 1, false)
      return
    }
    if (!s.isFile() || !s.size || !/\.(html?|json|pdf|zip)$/i.test(chemin)) return
    if (recherche && !filtreRecherche(chemin, s.size)) return
    if (s.size > MAX) return
    vus++
    let octets
    try { octets = await readFile(chemin) } catch { return }
    if (/\.zip$/i.test(chemin)) {
      try {
        for (const f of ouvrirZip(octets)) if (/\.(html?|json|pdf)$/i.test(f.nom)) sortie.push({ chemin: `${chemin} › ${f.nom}`, nom: basename(f.nom), parent: basename(dirname(f.nom)), octets: f.octets, date: f.date })
      } catch (e) { if (!recherche) sortie.push({ chemin, nom: basename(chemin), date: s.mtime, erreur: e.message }) }
      return
    }
    sortie.push({ chemin, nom: basename(chemin), parent: basename(dirname(chemin)), octets, date: s.mtime })
  }
  for (const c of chemins) await visiter(c, profondeur, true)
  return sortie
}

const jour = (d) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
const heure = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h')
const quand = (d) => `le ${jour(d)} à ${heure(d)}`
const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`
const vide = (c) => !['dst_org', 'dst_attn', 'objet', 'corps'].some((k) => String(c[k] ?? '').trim())
export const cleTexte = (t) => sansAccents(t).replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * Trie ce qui a été trouvé : ce qui est neuf, ce qui est en double, ce qui est plus ancien.
 * `connus` : les empreintes de ce qui est déjà dans la bibliothèque.
 */
export function analyser(fichiers, { connus = new Set(), pdfCites = new Set() } = {}) {
  const lignes = fichiers.map((f) => {
    const base = { chemin: f.chemin, nom: f.nom, parent: f.parent, date: f.date }
    if (f.erreur) return { ...base, type: 'inconnu', etat: 'rien', raison: f.erreur }
    const r = reconnaitre(f.nom, f.octets)
    return { ...base, ...r, date: r.date ?? f.date, octets: f.octets, empreinte: empreinte(r.donnees ?? f.octets) }
  })
  const recent = (a, b) => b.date - a.date

  const plusRecent = (type, decrire) => {
    const liste = lignes.filter((l) => l.type === type).sort(recent)
    liste.forEach((l, i) => {
      l.detail = decrire(l)
      const jumeau = liste.slice(0, i).find((x) => x.empreinte === l.empreinte)
      if (connus.has(l.empreinte)) Object.assign(l, { etat: 'deja', raison: 'Déjà dans Établi' })
      else if (jumeau) Object.assign(l, { etat: 'double', raison: `Identique à ${jumeau.nom}` })
      else if (i > 0) Object.assign(l, { etat: 'ancien', raison: `Plus ancien que ${liste[0].nom}` })
      else Object.assign(l, { etat: 'neuf', coche: true })
    })
    return liste
  }

  const cvs = plusRecent('cv', (l) => `${pluriel(l.donnees.length, 'CV', 'CV')} : ${l.donnees.map((v) => v.nom).join(', ')}. Enregistré ${quand(l.date)}`)
  for (const l of cvs.filter((x) => x.etat === 'ancien')) {
    const noms = new Set(cvs[0].donnees.flatMap((v) => [v.nom, v.base]))
    const enPlus = l.donnees.filter((v) => !noms.has(v.nom) && !noms.has(v.base)).map((v) => v.nom)
    if (enPlus.length) l.raison += `, mais contient aussi ${enPlus.join(', ')}`
  }
  plusRecent('suivi', (l) => `${pluriel(l.donnees.candidatures.length, 'candidature')}. Enregistré ${quand(l.date)}`)

  // Les courriers : le même texte au même destinataire est le même courrier.
  const courriers = new Map()
  // De deux copies, on garde celle dont les phrases ne sont pas coupées par des retours à la ligne, puis la plus récente.
  for (const l of lignes.filter((x) => x.type === 'courrier').sort((a, b) => phrasesCoupees(a.donnees.corps) - phrasesCoupees(b.donnees.corps) || recent(a, b))) {
    const r = resumeCourrier(l.donnees)
    l.detail = [r.titre, r.sousTitre].filter(Boolean).join(' · ')
    const cle = `${cleTexte(l.donnees.dst_org || l.donnees.dst_attn)}|${cleTexte(l.donnees.corps)}|${l.donnees.envoi === 'pdf'}`
    if (vide(l.donnees)) Object.assign(l, { etat: 'rien', raison: 'Courrier vide', detail: '' })
    else if (connus.has(l.empreinte)) Object.assign(l, { etat: 'deja', raison: 'Déjà dans Établi' })
    else if (courriers.has(cle)) Object.assign(l, { etat: 'double', raison: `Même courrier que ${courriers.get(cle).nom}` })
    else { courriers.set(cle, l); Object.assign(l, { etat: 'neuf', coche: true }) }
  }

  // Les pages : même titre, même page. La plus récente s'ouvre, les autres sont ses versions d'avant.
  const pages = new Map()
  for (const l of lignes.filter((x) => x.type === 'page').sort(recent)) {
    l.detail = l.titre
    const cle = cleTexte(l.titre)
    if (connus.has(l.empreinte)) Object.assign(l, { etat: 'deja', raison: 'Déjà dans Établi' })
    else if (!pages.has(cle)) { pages.set(cle, l); Object.assign(l, { etat: 'neuf', coche: true }) }
    else if (pages.get(cle).empreinte === l.empreinte) Object.assign(l, { etat: 'double', raison: `Identique à ${pages.get(cle).nom}` })
    else Object.assign(l, { etat: 'ancien', raison: `Plus ancienne que ${pages.get(cle).nom}` })
  }

  const pdfs = new Map()
  const citesParNom = new Set([...pdfCites, ...lignes.filter((l) => l.type === 'suivi').flatMap((l) => l.donnees.candidatures.flatMap((c) => (c.documents ?? []).map(nomCite)))].filter(Boolean))
  for (const l of lignes.filter((x) => x.type === 'pdf')) {
    l.cite = citesParNom.has(l.nom)
    l.detail = l.cite ? 'Cité dans le suivi des candidatures' : 'PDF'
    if (connus.has(l.empreinte)) Object.assign(l, { etat: 'deja', raison: 'Déjà dans Établi' })
    else if (pdfs.has(l.empreinte)) Object.assign(l, { etat: 'double', raison: `Identique à ${pdfs.get(l.empreinte).nom}` })
    else { pdfs.set(l.empreinte, l); Object.assign(l, { etat: 'neuf', coche: true }) }
  }

  for (const l of lignes) {
    if (l.type === 'document') Object.assign(l, connus.has(l.donnees.id) ? { etat: 'deja', raison: 'Déjà dans Établi' } : { etat: 'neuf', coche: true }, { detail: l.donnees.titre })
    if (l.type === 'banque') Object.assign(l, { etat: 'rien', raison: 'Questions seules : la page du quiz les contient déjà', detail: l.titre })
    if (l.type === 'outil-vide') Object.assign(l, { etat: 'rien', raison: `L’outil seul, sans document : il est déjà dans Établi`, detail: l.titre })
    if (l.type === 'inconnu') Object.assign(l, { etat: 'rien', raison: l.raison ?? 'Format non reconnu' })
  }
  const ordre = { suivi: 0, cv: 1, courrier: 2, document: 3, page: 4, pdf: 5, banque: 6, 'outil-vide': 7, inconnu: 8 }
  const rang = { neuf: 0, ancien: 1, double: 2, deja: 3, rien: 4 }
  return lignes.sort((a, b) => rang[a.etat] - rang[b.etat] || ordre[a.type] - ordre[b.type] || recent(a, b))
}

/** « Lettre.pdf (01/02/2026) » → « Lettre.pdf » */
export const nomCite = (t) => /^(.+?\.pdf)\b/i.exec(String(t ?? '').trim())?.[1] ?? null

/** Ce qu'une recherche dans les dossiers regarde : ni archive, ni gros fichier, ni PDF quelconque. */
export const filtreRecherche = (chemin, taille = 0) => (/\.html?$/i.test(chemin) && taille < 12e6) || (/\.json$/i.test(chemin) && taille < 5e6)
  || /(^|[ _.-])(cv|lettre|courrier|curriculum)([ _.()-].*)?\.pdf$/i.test(basename(chemin))

/** L'identité lue dans un courrier ou un CV : elle préremplit la fiche, sans rien y écraser. */
export function identiteDe(ligne) {
  if (ligne.type === 'courrier') {
    const d = ligne.donnees
    const [prenom, ...nom] = String(d.exp_nom ?? '').trim().split(/\s+/)
    return { prenom, nom: nom.join(' '), adresse: d.exp_adresse, cp: d.exp_cp, ville: d.exp_ville, tel: d.exp_tel, mail: d.exp_mail, site: d.exp_web }
  }
  if (ligne.type === 'cv') {
    const v = ligne.donnees.find((x) => x.cv.photo?.src) ?? ligne.donnees[0]
    const { ident, contact } = v.cv
    return { prenom: ident.prenom, nom: ident.nom, tel: contact.tel, mail: contact.email, ville: contact.ville, linkedin: contact.linkedin, github: contact.github, photo: v.cv.photo?.src ? { ...v.cv.photo } : undefined }
  }
  return {}
}

export { resumeCourrier, resumeCV }
