// Le HTML de la feuille, dans ses quatre mises en page. Aucun accès à l'écran : `rendre()` rend du texte.

import { S, base, estPvt } from './etat.js'
import { COLONNE, DENSITES, QR_LIENS, QR_NOMS, SANS_PHOTO } from './donnees.js'
import { ICONES } from './icones.js'
import { dessiner } from './qr.js'

const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const lignes = (t) => String(t || '').split(/\n+/).map((x) => x.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean)
export const visibles = (liste) => (liste || []).filter((x) => !x.hidden)
const joindre = (...x) => x.filter(Boolean).join(', ')
const pointer = (x) => (/[.!?…:;]$/.test(x) ? x : `${x}.`)

// ---------- les liens ----------
export const urlCourte = (v) => String(v || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
const LIENS = ['tel', 'email', 'linkedin', 'github', 'site']
export function adresseDe(k, valeur) {
  const v = String(valeur || '').trim()
  if (!v) return ''
  if (k === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? `mailto:${v}` : ''
  if (k === 'tel') {
    let n = v.replace(/[^\d+]/g, '')
    if (/^0\d{9}$/.test(n)) n = `+33${n.slice(1)}`
    return n.replace(/\D/g, '').length >= 6 ? `tel:${n}` : ''
  }
  if (/^https?:\/\/[^\s]+$/i.test(v)) return v
  return /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}([/?#][^\s]*)?$/i.test(v) ? `https://${v}` : ''
}

// ---------- l'en-tête ----------
export const cleContacts = () => (estPvt() ? ['tel', 'email', 'adresse'] : ['tel', 'email', 'ville', 'permis', 'linkedin', 'github', 'site', 'age'])
function photo() {
  const p = S.photo
  if (!p.src || SANS_PHOTO[base]) return ''
  return `<div class="ph ${esc(p.shape)}"><img alt="" src="${esc(p.src)}" style="object-position:${+p.x}% ${+p.y}%;transform:scale(${+p.zoom});transform-origin:${+p.x}% ${+p.y}%"></div>`
}
function contacts(nu, enLigne, regle) {
  let sortie = ''
  for (const k of cleContacts()) {
    const v = String(S.contact[k] ?? '').trim()
    if (!v) continue
    const url = ['linkedin', 'github', 'site'].includes(k)
    let texte = esc(url ? urlCourte(v) : v)
    if (!nu && k === 'email') texte = texte.replace('@', '@<wbr>')
    if (!nu && url) texte = texte.replace(/\//g, '/<wbr>')
    const lien = LIENS.includes(k) ? adresseDe(k, v) : ''
    if (lien) texte = `<a href="${esc(lien)}">${texte}</a>`
    sortie += nu ? `<li>${texte}</li>` : `<li>${ICONES[k]}<span>${texte}</span></li>`
  }
  return sortie && `<ul class="contact${enLigne ? ' inline' : ''}"${regle ? styleBloc('contact', zoneDuBloc('contact')) : ''}>${sortie}</ul>`
}
const dessins = new Map()
const dessin = (t) => { if (!dessins.has(t)) dessins.set(t, dessiner(t)); return dessins.get(t) }
function codesQr(ou) {
  const cles = QR_LIENS.filter((k) => S.qr[k] && adresseDe(k, S.contact[k]))
  if (!cles.length) return ''
  return `<div class="qr-box qr-${ou}" style="--qr:${+S.qr.size}mm">${cles.map((k) => {
    const url = adresseDe(k, S.contact[k])
    // Sans « www. », le code est plus petit, donc plus facile à lire ; LinkedIn et GitHub redirigent.
    const code = k === 'site' ? url : url.replace(/^(https?:\/\/)www\./i, '$1')
    return `<a class="qr" href="${esc(url)}">${dessin(code)}${S.qr.caption ? `<span class="qr-cap">${esc(QR_NOMS[k])}</span>` : ''}</a>`
  }).join('')}</div>`
}
function identite() {
  const i = S.ident
  return `<h1 class="cv-name">${esc(i.prenom)} <span class="last">${esc(i.nom)}</span></h1>${i.titre ? `<div class="cv-title">${esc(i.titre)}</div>` : ''}${i.dispo ? `<div class="cv-dispo">${esc(i.dispo)}</div>` : ''}`
}
const tete = (qr) => (qr ? `<div class="head with-qr"><div class="head-txt">${identite()}</div>${qr}</div>` : `<div class="head">${identite()}</div>`)

// ---------- les rubriques ----------
const puces = (t) => { const l = lignes(t); return l.length ? `<ul>${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '' }
const paragraphe = (t) => { const l = lignes(t); return l.length ? `<p class="det">${l.map((x) => esc(pointer(x))).join(' ')}</p>` : '' }
function entree(titre, dates, sous, details, lien) {
  const s = sous && lien ? `<a href="${esc(lien)}">${esc(sous)}</a>` : esc(sous)
  return `<div class="ent"><div class="ent-h"><div class="ent-t">${esc(titre)}</div>${dates ? `<div class="ent-d">${esc(dates)}</div>` : ''}</div>${sous ? `<div class="ent-s">${s}</div>` : ''}${S.theme === 'sobre' ? paragraphe(details) : puces(details)}</div>`
}
const RUBRIQUES = {
  profil: () => (S.profil?.trim() ? `<p>${esc(S.profil).replace(/\n/g, '<br>')}</p>` : ''),
  competences() {
    const v = visibles(S.skills).filter((s) => s.label || s.items)
    if (!v.length) return ''
    let mode = S.skillStyle
    if (S.theme === 'sobre' && mode === 'tags') mode = 'blocks'
    // Une seule colonne : chaque groupe devient un paragraphe, pour tenir sur une page.
    if (S.theme === 'sobre' && S.cols === 1 && mode === 'blocks') mode = 'lines'
    const parties = (s) => String(s.items || '').split(/\n+/).map((x) => x.trim()).filter(Boolean)
    // Un groupe sans élément sert de note, en italique.
    const note = (s) => `<p class="sk-note">${esc(s.label)}</p>`
    if (mode === 'blocks') return `<div class="sk-mode-blocks">${v.map((s) => (parties(s).length ? `<div class="skb">${s.label ? `<div class="skb-l">${esc(s.label)}</div>` : ''}${parties(s).map((x) => `<p>${esc(x)}</p>`).join('')}</div>` : note(s))).join('')}</div>`
    if (mode === 'lines' && S.theme === 'sobre') return `<div class="sk-mode-lines">${v.map((s) => (parties(s).length ? `<p class="sk-line">${s.label ? `<b>${esc(s.label)}.</b> ` : ''}${parties(s).map((x) => esc(pointer(x))).join(' ')}</p>` : note(s))).join('')}</div>`
    if (mode === 'lines') return `<div class="sk-mode-lines">${v.map((s) => (parties(s).length ? `<p class="sk-line">${s.label ? `<b>${esc(s.label)} :</b> ` : ''}${esc(parties(s).join(' ; '))}</p>` : note(s))).join('')}</div>`
    return `<div class="sk-mode-tags">${v.map((s) => {
      if (!String(s.items || '').trim()) return note(s)
      const etiquettes = String(s.items).split(/[,\n]/).map((x) => x.trim()).filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')
      return `<div class="sk">${s.label ? `<div class="sk-l">${esc(s.label)}</div>` : ''}<div class="sk-tags">${etiquettes}</div></div>`
    }).join('')}</div>`
  },
  projets: () => visibles(S.projets).filter((p) => p.titre).map((p) => entree(p.titre, p.dates, urlCourte(p.lien), p.details, adresseDe('lien', p.lien))).join(''),
  experience: () => visibles(S.exp).filter((e) => e.poste || e.org).map((e) => entree(e.poste, e.dates, joindre(e.org, e.lieu, e.pays), e.details)).join(''),
  autres: () => visibles(S.autres).filter((a) => a.activite).map((a) => entree(a.activite, a.dates, joindre(a.lieu, a.pays), a.details)).join(''),
  formation: () => visibles(S.form).filter((f) => f.diplome).map((f) => entree(f.diplome, f.dates, joindre(f.org, f.lieu, f.pays), f.details)).join(''),
  certifications: () => visibles(S.certifs).filter((c) => c.nom).map((c) => { const m = joindre(c.org, c.date); return `<p class="cert"><b>${esc(c.nom)}</b>${m ? (S.theme === 'sobre' ? ', ' : ' — ') + esc(m) : ''}</p>` }).join(''),
  langues() {
    const v = visibles(S.langues).filter((l) => l.langue)
    if (!v.length) return ''
    if (S.theme === 'sobre' && S.cols === 1) {
      // Une seule colonne : les langues tiennent sur une ligne.
      return `<p class="lang-inline">${v.map((l) => {
        let n = String(l.niveau || '').trim()
        if (/^[A-ZÀ-Ý][a-zà-ÿ]/.test(n)) n = n[0].toLowerCase() + n.slice(1)
        return esc(l.langue) + (n ? ` (${esc(n)})` : '')
      }).join(', ')}</p>`
    }
    return v.map((l) => `<div class="lang"><span>${esc(l.langue)}</span><span>${esc(l.niveau)}</span></div>`).join('')
  },
  interets: () => (S.interets?.trim() ? `<p>${esc(S.interets)}</p>` : ''),
}

// ---------- les tailles : la densité, puis la zone, puis le bloc ----------
export const densite = () => DENSITES[S.density] ?? DENSITES[3]
export const tailleZone = (z) => parseFloat(densite().fs) * (S.theme === 'classique' ? 0.97 : 1) * (z ? S.zones[z].size / 100 : 1)
export const interligneZone = (z) => densite().lh + (z ? S.zones[z].lh : 0)
export const espaceZone = (z) => (parseFloat(densite().gap) * S.zones[z].gap) / 100
export const deuxColonnes = () => S.theme === 'colonne' || S.theme === 'bandeau' || (S.theme === 'sobre' && S.cols !== 1)
export const zoneDe = (s) => (['side', 'main'].includes(s.zone) ? s.zone : COLONNE[s.key] ? 'side' : 'main')
/** La zone d'un bloc : colonne, partie principale, ou en-tête (null). */
export function zoneDuBloc(cle) {
  if (cle === 'contact') return deuxColonnes() ? 'side' : null
  if (!deuxColonnes()) return 'main'
  const s = S.sections.find((x) => x.key === cle)
  return s ? zoneDe(s) : 'main'
}
const aligner = (a) => (a === 'left' ? 'left' : 'justify')
function ouvrirZone(balise, classe, z) {
  const Z = S.zones[z], style = []
  if (Z.size !== 100) style.push(`font-size:${Z.size / 100}em`)
  if (Z.lh) style.push(`line-height:${interligneZone(z).toFixed(3)}`)
  if (Z.gap !== 100) style.push(`--gap:${espaceZone(z).toFixed(2)}mm`)
  if (Z.align !== 'auto') style.push(`--al:${aligner(Z.align)}`)
  return `<${balise} class="${classe}${Z.align !== 'auto' ? ' al' : ''}"${style.length ? ` style="${style.join(';')}"` : ''}>`
}
function styleBloc(cle, z) {
  const B = S.blk[cle], style = []
  if (B.size !== 100) style.push(`font-size:${B.size / 100}em`)
  if (B.lh) style.push(`line-height:${(interligneZone(z) + B.lh).toFixed(3)}`)
  return style.length ? ` style="${style.join(';')}"` : ''
}
function bloc(cle, titre, corps, z) {
  const B = S.blk[cle], al = cle !== 'contact' && B.align !== 'auto', style = []
  if (B.bx) style.push(`--bx:${B.bx}mm`)
  if (al) style.push(`--al:${aligner(B.align)}`)
  return `<section class="cv-sec${al ? ' al' : ''}" data-k="${cle}"${style.length ? ` style="${style.join(';')}"` : ''}>${B.title !== false ? `<h2>${esc(titre)}</h2>` : ''}<div class="sec-body"${styleBloc(cle, z)}>${corps}</div></section>`
}
const rubrique = (s, z) => { const corps = RUBRIQUES[s.key](); return corps ? bloc(s.key, s.title, corps, z) : '' }
const rubriquesDe = (z) => S.sections.filter((s) => s.on && zoneDe(s) === z).map((s) => rubrique(s, z)).join('')

// ---------- les quatre mises en page ----------
function classique(qr) {
  const petites = ['langues', 'certifications', 'interets']
  let corps = '', rang = []
  const vider = () => {
    if (rang.length) corps += rang.length === 1 ? rang[0] : `<div class="cv-row" style="grid-template-columns:repeat(${rang.length},1fr)">${rang.join('')}</div>`
    rang = []
  }
  for (const s of S.sections) {
    const h = s.on && rubrique(s, 'main')
    if (!h) continue
    if (petites.includes(s.key)) rang.push(h)
    else { vider(); corps += h }
  }
  vider()
  return `<div class="head"><div class="head-txt">${identite()}${contacts(false, false, true)}</div>${qr}${photo()}</div>${ouvrirZone('div', 'flow', 'main')}${corps}</div>`
}
function sobre(qrTete, qrColonne) {
  if (S.cols === 1) return `<div class="sb-top">${photo()}<div class="head">${identite()}${contacts(true, true, true)}</div>${qrTete}</div>${ouvrirZone('div', 'flow', 'main')}${S.sections.filter((s) => s.on).map((s) => rubrique(s, 'main')).join('')}</div>`
  // L'ordre du texte est pensé pour les logiciels de recrutement : nom, contact, colonne, puis partie principale.
  const c = contacts(true, false)
  return `${tete(qrTete)}<div class="sb-cols">${ouvrirZone('aside', 'side', 'side')}${photo()}${c ? bloc('contact', 'Contact', c, 'side') : ''}${qrColonne}${rubriquesDe('side')}</aside>${ouvrirZone('div', 'main', 'main')}${rubriquesDe('main')}</div></div>`
}
const bandeau = (qrTete, qrColonne) => `<div class="band">${photo()}<div class="band-txt">${identite()}</div>${qrTete}</div><div class="body">${ouvrirZone('div', 'main', 'main')}${rubriquesDe('main')}</div>${ouvrirZone('div', 'side', 'side')}${contacts(false, false, true)}${qrColonne}${rubriquesDe('side')}</div></div>`
// La partie principale vient d'abord dans le texte du PDF, pour que le nom soit lu en premier.
const colonne = (qrTete, qrColonne) => `${ouvrirZone('div', 'main', 'main')}${tete(qrTete)}${rubriquesDe('main')}</div>${ouvrirZone('aside', 'side', 'side')}${photo()}${contacts(false, false, true)}${qrColonne}${rubriquesDe('side')}</aside>`

/** @returns {{ html: string, aCompleter: number, variables: Record<string, string> }} */
export function rendre() {
  const d = densite()
  const ou = S.qr.pos === 'side' && deuxColonnes() ? 'side' : 'head', qr = estPvt() ? '' : codesQr(ou)
  const qrTete = ou === 'head' ? qr : '', qrColonne = ou === 'side' ? qr : ''
  let html = S.theme === 'classique' ? classique(qrTete) : S.theme === 'sobre' ? sobre(qrTete, qrColonne) : S.theme === 'bandeau' ? bandeau(qrTete, qrColonne) : colonne(qrTete, qrColonne)
  // Typographie française : un deux-points ne commence jamais une ligne.
  html = html.replace(/>([^<]+)</g, (_, t) => `>${t.replace(/ ([:;!?»])/g, '\u00a0$1')}<`)
  let aCompleter = 0
  html = html.replace(/\[([^\]<>\n]{1,160})\]/g, (m) => { aCompleter++; return `<mark class="todo">${m}</mark>` })
  return {
    html, aCompleter,
    variables: {
      '--acc': S.accent, '--fs': d.fs, '--lh': String(d.lh), '--pad': d.pad, '--gap': d.gap,
      '--cvfont': S.font === 'Carlito' ? "'Carlito','Calibri'" : `'${S.font}'`, '--side-w': S.zones.side.width ? `${S.zones.side.width}mm` : '',
    },
  }
}

/** Le CV en texte brut, pour un formulaire de candidature. */
export function texteBrut() {
  const i = S.ident, sortie = [[i.prenom, i.nom].filter(Boolean).join(' ')]
  if (i.titre) sortie.push(i.titre)
  if (i.dispo) sortie.push(i.dispo)
  sortie.push(cleContacts().map((k) => S.contact[k]).filter(Boolean).join(' | '))
  const fiche = (titre, sous, dates, details) => [`${[titre, sous].filter(Boolean).join(' — ')}${dates ? ` (${dates})` : ''}`, ...lignes(details).map((l) => `- ${l}`)]
  const corps = {
    profil: () => [S.profil],
    competences: () => visibles(S.skills).flatMap((k) => { const l = lignes(k.items); return l.length > 1 ? [k.label, ...l.map((x) => `- ${x}`)] : [[k.label, l[0]].filter(Boolean).join(' : ')] }),
    projets: () => visibles(S.projets).filter((p) => p.titre).flatMap((p) => fiche(p.titre, '', p.dates, p.details)),
    experience: () => visibles(S.exp).flatMap((e) => fiche(e.poste, joindre(e.org, e.lieu, e.pays), e.dates, e.details)),
    autres: () => visibles(S.autres).filter((a) => a.activite).flatMap((a) => fiche(a.activite, joindre(a.lieu, a.pays), a.dates, a.details)),
    formation: () => visibles(S.form).filter((f) => f.diplome).flatMap((f) => fiche(f.diplome, joindre(f.org, f.lieu, f.pays), f.dates, f.details)),
    certifications: () => visibles(S.certifs).filter((c) => c.nom).map((c) => joindre(c.nom, c.org, c.date)),
    langues: () => visibles(S.langues).filter((l) => l.langue).map((l) => l.langue + (l.niveau ? ` : ${l.niveau}` : '')),
    interets: () => [S.interets],
  }
  for (const s of S.sections) {
    const l = s.on ? corps[s.key]().filter(Boolean) : []
    if (l.length) sortie.push('', s.title.toUpperCase(), ...l)
  }
  return sortie.join('\n')
}
