// Un texte : une suite de blocs, et non du HTML. Ce qui est collé ou enregistré n'y entre que sous une forme qu'on connaît.
// N'affiche rien : l'atelier, l'aperçu, le connecteur et les essais s'en servent.
//
//   { nom, blocs, police, fs, lh, mx, mt, mb, justif, numeros, pdf_nom }
//   un bloc   { t: 'p' | 'h1' | 'h2' | 'h3' | 'citation', al, x: [morceau] }      un paragraphe, un titre
//             { t: 'ul' | 'ol', l: [{ x: [morceau], l?: bloc }] }                 une liste ; `l`, une liste dans la ligne
//             { t: 'saut' }  la suite est sur une autre page                      { t: 'trait' }  un filet
//   un morceau  { x: 'texte', g, i, s, b, h }                                     gras, italique, souligné, barré, lien

import { proteger } from '../../commun/html.js'

export const SANS_TITRE = 'Texte sans titre'
export const POLICES = [["Arial,Helvetica,sans-serif", 'Arial'], ["Calibri,Candara,Arial,sans-serif", 'Calibri'], ["'Times New Roman',Times,serif", 'Times New Roman'], ["Garamond,'EB Garamond',Georgia,serif", 'Garamond'], ["Georgia,serif", 'Georgia'], ["Cambria,Georgia,serif", 'Cambria']]
export const DEFAUTS = { nom: '', police: POLICES[1][0], fs: 11.5, lh: 1.4, mx: 25, mt: 25, mb: 22, justif: false, numeros: true, pdf_nom: '', blocs: [] }
/** Ce qu'un texte neuf reprend du dernier. */
export const HABITUDES = ['police', 'fs', 'lh', 'mx', 'mt', 'mb', 'justif', 'numeros']
const PARAGRAPHES = ['p', 'h1', 'h2', 'h3', 'citation'], ALIGNEMENTS = ['', 'c', 'd', 'j', 'g'], NIVEAUX = 8
export const ALIGNE = { g: 'left', c: 'center', d: 'right', j: 'justify' }

const nombre = (v, defaut, min, max) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(max, Math.max(min, +v)) : defaut)
const propre = (t) => String(t ?? '').normalize('NFC').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r\n?/g, '\n')
/** Un lien vers le web, un courriel, un téléphone ; rien qui lance quoi que ce soit. */
export const lienPropre = (h) => (/^(https?:\/\/|mailto:|tel:)[^\s<>"]{1,2000}$/i.test(String(h ?? '')) ? String(h) : '')

const MARQUES = ['g', 'i', 's', 'b']
const pareils = (a, b) => MARQUES.every((k) => !!a[k] === !!b[k]) && (a.h ?? '') === (b.h ?? '')
/** Les morceaux d'une ligne : ceux qui se ressemblent n'en font qu'un, et les vides disparaissent. */
export function morceaux(l) {
  const r = []
  for (const m of Array.isArray(l) ? l : []) {
    const h = lienPropre(m?.h), x = { x: propre(m?.x), ...Object.fromEntries(MARQUES.filter((k) => m?.[k]).map((k) => [k, 1])), ...(h ? { h } : {}) }
    if (!x.x) continue
    if (r.length && pareils(r.at(-1), x)) r.at(-1).x += x.x
    else r.push(x)
  }
  return r
}
const sousListe = (x) => (['ul', 'ol'].includes(x?.l?.t) && Array.isArray(x.l.l) ? x.l : null)
/** Toutes les lignes d'une liste, de haut en bas, quel que soit leur niveau. */
function* toutesLesLignes(b) {
  const pile = [[b.l, 0]]
  while (pile.length) {
    const t = pile.at(-1)
    if (t[1] >= t[0].length) { pile.pop(); continue }
    const x = t[0][t[1]++]
    yield x
    if (sousListe(x)) pile.push([x.l.l, 0])
  }
}
/** Huit niveaux au plus : les lignes plus enfoncées viennent à la suite, au dernier. Rien n'en est retiré. */
function liste(b, rang = 0) {
  const source = Array.isArray(b?.l) ? b.l : []
  const l = rang + 1 < NIVEAUX ? source.map((x) => ({ x: morceaux(x?.x), ...(sousListe(x) ? { l: liste(x.l, rang + 1) } : {}) })) : [...toutesLesLignes({ l: source })].map((x) => ({ x: morceaux(x?.x) }))
  return { t: b.t, l: l.length ? l : [{ x: [] }] }
}
export function blocs(l) {
  return (Array.isArray(l) ? l : []).map((b) => {
    if (b?.t === 'saut' || b?.t === 'trait') return { t: b.t }
    if (b?.t === 'ul' || b?.t === 'ol') return liste(b)
    return { t: PARAGRAPHES.includes(b?.t) ? b.t : 'p', ...(ALIGNEMENTS.includes(b?.al) && b.al ? { al: b.al } : {}), x: morceaux(b?.x) }
  })
}
export function normaliser(d) {
  const S = { ...DEFAUTS, ...(d && typeof d === 'object' ? d : {}) }
  return {
    ...S, nom: propre(S.nom).replace(/\n/g, ' ').slice(0, 200), pdf_nom: propre(S.pdf_nom).slice(0, 200), blocs: blocs(S.blocs), police: POLICES.some(([p]) => p === S.police) ? S.police : DEFAUTS.police,
    fs: nombre(S.fs, DEFAUTS.fs, 7, 24), lh: nombre(S.lh, DEFAUTS.lh, 1, 2.4), mx: nombre(S.mx, DEFAUTS.mx, 5, 60), mt: nombre(S.mt, DEFAUTS.mt, 5, 60), mb: nombre(S.mb, DEFAUTS.mb, 5, 60), justif: !!S.justif, numeros: S.numeros !== false,
  }
}

// ---------- vers la feuille ----------
const BALISES = { g: 'strong', i: 'em', s: 'u', b: 's' }
const enHtml = (l) => l.map((m) => MARQUES.filter((k) => m[k]).reduce((t, k) => `<${BALISES[k]}>${t}</${BALISES[k]}>`, m.h ? `<a href="${proteger(m.h)}">${lignes(m.x)}</a>` : lignes(m.x))).join('')
const lignes = (t) => proteger(t).replace(/\n/g, '<br>')
const listeHtml = (b) => `<${b.t}>${b.l.map((x) => `<li>${enHtml(x.x) || (x.l ? '' : '<br>')}${x.l ? listeHtml(x.l) : ''}</li>`).join('')}</${b.t}>`
/** Le HTML d'une suite de blocs : fait d'eux seuls, tout y est protégé. */
export const rendre = (l) => l.map((b) => {
  if (b.t === 'saut') return '<div class="saut" contenteditable="false"></div>'
  if (b.t === 'trait') return '<hr>'
  if (b.l) return listeHtml(b)
  const n = b.t === 'citation' ? 'blockquote' : b.t
  return `<${n}${b.al ? ` style="text-align:${ALIGNE[b.al]}"` : ''}>${enHtml(b.x) || '<br>'}</${n}>`
}).join('')

export const styleFeuille = (S) => ({ padding: `${S.mt}mm ${S.mx}mm ${S.mb}mm`, fontFamily: S.police, fontSize: `${S.fs}pt`, lineHeight: String(S.lh), textAlign: S.justif ? 'justify' : 'left' })
/** Une feuille prête à montrer, pour l'aperçu. */
export function feuilleDe(S) {
  const s = styleFeuille(S)
  return `<div class="sheet" style="${proteger(`padding:${s.padding};font-family:${s.fontFamily};font-size:${s.fontSize};line-height:${s.lineHeight};text-align:${s.textAlign}`)}"><div class="tx">${rendre(S.blocs)}</div></div>`
}
/** La page imprimée : ses marges, et son numéro s'il y en a plusieurs. */
export const cssImpression = (S, pages) => `@media print{@page{size:A4;margin:${S.mt}mm ${S.mx}mm ${S.mb}mm${S.numeros && pages > 1 ? `;@bottom-center{content:counter(page) " / " counter(pages);font:9pt ${S.police};color:#555}` : ''}}#sheet{padding:0 !important}}`

// ---------- en texte, et depuis un texte ----------
const brut = (l) => l.map((m) => m.x).join('')
export const nombreMots = (S) => (texteBrut(S).match(/[\p{L}\p{N}][\p{L}\p{N}’'-]*/gu) ?? []).length
const SIGNES = { h1: '# ', h2: '## ', h3: '### ', citation: '> ' }
/** Comme on l'écrirait sans mise en forme : « # Titre », « - ligne », et **gras** si `signes`. */
export function texteBrut(S, { signes = false } = {}) {
  const entourer = (m, s) => { const [, a, t, z] = /^(\s*)([\s\S]*?)(\s*)$/.exec(m); return t ? `${a}${s}${t}${s}${z}` : m }
  const ligne = (l) => (signes ? l.map((m) => { let t = m.x; if (m.g) t = entourer(t, '**'); if (m.i) t = entourer(t, '*'); return m.h && m.h !== m.x ? `[${t}](${m.h})` : t }).join('') : brut(l))
  const listes = (b, marge = '') => b.l.flatMap((x, i) => [`${marge}${b.t === 'ol' ? `${i + 1}. ` : '- '}${ligne(x.x)}`, ...(x.l ? listes(x.l, `${marge}   `) : [])])
  return S.blocs.map((b) => (b.t === 'saut' ? (signes ? '\\pagebreak' : '') : b.t === 'trait' ? '---' : b.l ? listes(b).join('\n') : `${signes ? SIGNES[b.t] ?? '' : ''}${ligne(b.x)}`)).join('\n\n').replace(/\n{3,}/g, '\n\n').trim()
}
/** Un texte tapé ailleurs : des paragraphes séparés par une ligne vide, « # » pour un titre, « - » ou « 1. » pour une liste, **gras**, *italique*. */
export function depuisTexte(t) {
  const enMorceaux = (l) => {
    const r = [], motif = /\*\*(?=\S)([\s\S]+?)(?<=\S)\*\*|(?<![\w*])\*(?=[^\s*])([^*]+?)(?<=[^\s*])\*(?![\w*])|\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:|tel:)[^)\s]+)\)/g
    let i = 0
    for (const m of l.matchAll(motif)) {
      if (m.index > i) r.push({ x: l.slice(i, m.index) })
      if (m[1] !== undefined) r.push(...enMorceaux(m[1]).map((x) => ({ ...x, g: 1 })))
      else if (m[2] !== undefined) r.push({ x: m[2], i: 1 })
      else r.push({ x: m[3], h: m[4] })
      i = m.index + m[0].length
    }
    if (i < l.length) r.push({ x: l.slice(i) })
    return r
  }
  const r = []
  for (const morceau of propre(t).split(/\n[ \t]*\n+/)) {
    let suite = []
    const poser = () => { if (suite.length) r.push({ t: 'p', x: enMorceaux(suite.join('\n')) }); suite = [] }
    for (const l of morceau.split('\n')) {
      const titre = /^(#{1,3})\s+(.+?)\s*#*$/.exec(l), puce = /^\s*[-*•–]\s+(.*)$/.exec(l), rang = /^\s*\d{1,3}[.)]\s+(.*)$/.exec(l), cite = /^>\s?(.*)$/.exec(l)
      if (/^\s*\\pagebreak\s*$/.test(l)) { poser(); r.push({ t: 'saut' }) } else if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)) { poser(); r.push({ t: 'trait' }) } else if (titre) { poser(); r.push({ t: `h${titre[1].length}`, x: enMorceaux(titre[2]) }) } else if (cite) { poser(); r.push({ t: 'citation', x: enMorceaux(cite[1]) }) } else if (puce || rang) {
        poser()
        const sorte = puce ? 'ul' : 'ol'
        if (r.at(-1)?.t !== sorte || !r.at(-1).ouverte) r.push({ t: sorte, l: [], ouverte: true })
        r.at(-1).l.push({ x: enMorceaux((puce ?? rang)[1]) })
      } else if (l.trim()) suite.push(l)
      if (!puce && !rang && r.at(-1)?.ouverte && l.trim()) delete r.at(-1).ouverte
    }
    poser()
    for (const b of r) delete b.ouverte
  }
  return blocs(r)
}

/** Son nom : celui qu'on lui a donné ; sinon son premier titre, ou ses premiers mots. */
export function nomDe(S) {
  if (S.nom.trim()) return S.nom.trim()
  const premier = S.blocs.find((b) => b.x && /^h/.test(b.t) && brut(b.x).trim()) ?? S.blocs.find((b) => (b.x ? brut(b.x) : b.l ? brut(b.l[0].x) : '').trim())
  const t = premier ? (premier.x ? brut(premier.x) : brut(premier.l[0].x)).replace(/\s+/g, ' ').trim() : ''
  return t.length > 60 ? `${t.slice(0, 60).replace(/\s+\S*$/, '')}…` : t || SANS_TITRE
}
export function resume(S) {
  const n = nombreMots(S), nom = nomDe(S)
  return { titre: nom, sousTitre: n ? `${n} mot${n > 1 ? 's' : ''}` : '', nomFichier: S.pdf_nom.trim() || nom.replace(/…$/, '') }
}
