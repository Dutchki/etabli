// Le carnet d'adresses et les mots de passe : ce qu'on en garde, et sous quelle forme. N'affiche rien ; le gardien s'en sert aussi.
//
// Un contact est un document du coffre comme un autre : son fichier est une carte de visite (.vcf), que n'importe quel carnet sait
// lire, et ses champs sont aussi dans la liste chiffrée, pour le chercher. Un mot de passe, de même, est un fichier : mais la liste
// n'en a que le nom, l'identifiant et l'adresse. Le mot de passe lui-même n'est déchiffré que lorsqu'on le demande.

import { cheminPropre } from '../commun/chemins.js'
import { sansAccents } from '../commun/texte.js'

const texte = (v, max = 200) => String(v ?? '').normalize('NFC').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/\n+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, max)
const lignes = (v, max = 4000) => String(v ?? '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max)

// ---------- un contact ----------
export const CIVILITES = ['', 'Madame', 'Monsieur', 'Docteur', 'Maître']
const TITRES = { madame: 'Madame', mme: 'Madame', mrs: 'Madame', ms: 'Madame', mademoiselle: 'Madame', mlle: 'Madame', monsieur: 'Monsieur', m: 'Monsieur', mr: 'Monsieur', docteur: 'Docteur', dr: 'Docteur', maitre: 'Maître', me: 'Maître' }
const civiliteDe = (t) => TITRES[sansAccents(t).replace(/\./g, '').trim()] ?? ''
export const GENRES_CONTACT = ['', 'mobile', 'domicile', 'travail']
/** Combien de numéros, d'e-mails, d'adresses un contact peut avoir ; et la longueur de sa note. */
const COMBIEN = 12, NOTE = 8000
const plusieurs = (l, un, garder) => (Array.isArray(l) ? l : []).slice(0, COMBIEN).map(un).filter(garder)
export function contactPropre(c) {
  if (!c || typeof c !== 'object') return null
  const genre = (g) => (GENRES_CONTACT.includes(g) ? g : '')
  const r = {
    civilite: texte(c.civilite, 30), prenom: texte(c.prenom, 80), nom: texte(c.nom, 80), org: texte(c.org, 120), fonction: texte(c.fonction, 120),
    tels: plusieurs(c.tels, (x) => ({ num: texte(x?.num, 40), genre: genre(x?.genre) }), (x) => x.num),
    mails: plusieurs(c.mails, (x) => ({ adr: texte(x?.adr, 160), genre: genre(x?.genre) }), (x) => x.adr),
    adresses: plusieurs(c.adresses, (x) => ({ rue: lignes(x?.rue, 300), cp: texte(x?.cp, 16), ville: texte(x?.ville, 80), pays: texte(x?.pays, 60), genre: genre(x?.genre) }), (x) => x.rue || x.cp || x.ville || x.pays),
    site: texte(c.site, 200), anniversaire: /^(\d{4}|-)-\d\d-\d\d$/.test(c.anniversaire ?? '') ? c.anniversaire : '', note: lignes(c.note, NOTE),
  }
  return Object.fromEntries(Object.entries(r).filter(([, v]) => v.length))
}
/** Son nom, tel qu'on le lit dans une liste : la personne, ou l'organisme. */
export const nomContact = (c) => [c?.prenom, c?.nom].filter(Boolean).join(' ') || c?.org || c?.mails?.[0]?.adr || c?.tels?.[0]?.num || 'Sans nom'
/** Ce qui le range dans l'ordre : le nom de famille d'abord. */
export const cleContact = (c) => sansAccents([c?.nom || c?.prenom || c?.org, c?.nom ? c?.prenom : ''].filter(Boolean).join(' ') || nomContact(c))
export const texteContact = (c) => sansAccents([nomContact(c), c.civilite, c.org, c.fonction, ...(c.tels ?? []).flatMap((t) => [t.num, t.num.replace(/\D/g, '')]), ...(c.mails ?? []).map((m) => m.adr), ...(c.adresses ?? []).flatMap((a) => [a.rue, a.cp, a.ville, a.pays]), c.site, c.note].filter(Boolean).join(' '))
export const enLigne = (a) => [a.rue?.replace(/\n/g, ', '), [a.cp, a.ville].filter(Boolean).join(' '), a.pays].filter(Boolean).join(', ')

/** Ce qu'un courrier en prend, et rien de plus : à qui, et où. `a` : laquelle de ses adresses. */
export function pourCourrier(c, a = c.adresses?.[0]) {
  const pays = a?.pays && !/^france$/i.test(a.pays) ? a.pays : ''
  return {
    dst_org: c.org ?? '', dst_service: c.fonction ?? '', dst_attn: c.nom || c.prenom ? [c.civilite, c.prenom, c.nom].filter(Boolean).join(' ') : '',
    dst_adresse: a?.rue ?? '', dst_cp: a?.cp ?? '', dst_ville: [a?.ville, pays].filter(Boolean).join(', '),
  }
}
/** Ce qu'une candidature en prend : à qui écrire, où, et comment le joindre. */
export const pourCandidature = (c, a = c.adresses?.[0]) => ({
  org: c.org ?? '', fonction: c.fonction ?? '', nom: pourCourrier(c, a).dst_attn, adresse: a ? [a.rue, [a.cp, a.ville].filter(Boolean).join(' '), a.pays].filter(Boolean).join('\n') : '',
  tels: (c.tels ?? []).map((t) => t.num), emails: (c.mails ?? []).map((m) => m.adr), web: c.site ?? '',
})
/** Le destinataire d'un courrier, tel qu'on le garderait dans le carnet. */
export function depuisCourrier(S) {
  const m = /^(madame|monsieur|mme|m\.|mr|docteur|dr|maître|me)\s+(.*)$/i.exec(String(S.dst_attn ?? '').trim()), qui = (m ? m[2] : String(S.dst_attn ?? '')).trim().split(/\s+/).filter(Boolean)
  // Le nom de famille est en capitales, comme le veut l'usage d'un courrier ; sinon, c'est le dernier mot.
  const grand = qui.findIndex((x) => x.length > 1 && x === x.toLocaleUpperCase('fr') && x !== x.toLocaleLowerCase('fr')), i = grand > 0 ? grand : Math.max(0, qui.length - 1)
  return contactPropre({ civilite: civiliteDe(m?.[1]), prenom: qui.slice(0, i).join(' '), nom: qui.slice(i).join(' '), org: S.dst_org, fonction: S.dst_service, adresses: [{ rue: S.dst_adresse, cp: S.dst_cp, ville: S.dst_ville }] })
}

// ---------- la carte de visite (vCard) ----------
const echapper = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')
/** Une ligne de plus de 75 octets se replie, sans couper une lettre. */
function plier(l) {
  const r = []
  let ligne = '', n = 0
  for (const x of l) { const o = new TextEncoder().encode(x).length; if (n + o > 74) { r.push(ligne); ligne = ' '; n = 1 } ligne += x; n += o }
  return [...r, ligne].join('\r\n')
}
const TYPES = { mobile: 'CELL', domicile: 'HOME', travail: 'WORK' }
export function enVcf(c, groupe = '') {
  const avec = (nom, genre) => (genre ? `${nom};TYPE=${TYPES[genre]}` : nom)
  const l = ['BEGIN:VCARD', 'VERSION:3.0', `N:${[c.nom, c.prenom, '', c.civilite, ''].map(echapper).join(';')}`, `FN:${echapper(nomContact(c))}`,
    c.org && `ORG:${echapper(c.org)}`, c.fonction && `TITLE:${echapper(c.fonction)}`,
    ...(c.tels ?? []).map((t) => `${avec('TEL', t.genre)}:${echapper(t.num)}`), ...(c.mails ?? []).map((m) => `${avec('EMAIL', m.genre)}:${echapper(m.adr)}`),
    ...(c.adresses ?? []).map((a) => `${avec('ADR', a.genre)}:${['', '', a.rue, a.ville, '', a.cp, a.pays].map(echapper).join(';')}`),
    c.site && `URL:${echapper(c.site)}`, c.anniversaire && `BDAY:${c.anniversaire}`, c.note && `NOTE:${echapper(c.note)}`, groupe && `CATEGORIES:${echapper(groupe)}`, 'END:VCARD']
  return `${l.filter(Boolean).map(plier).join('\r\n')}\r\n`
}
const deQp = (t) => { const o = []; for (let i = 0; i < t.length; i++) { if (t[i] === '=' && /^[0-9a-f]{2}$/i.test(t.slice(i + 1, i + 3))) { o.push(parseInt(t.slice(i + 1, i + 3), 16)); i += 2 } else o.push(...new TextEncoder().encode(t[i])) } return new TextDecoder().decode(new Uint8Array(o)) }
/** Une valeur en morceaux : « Durand;Jeanne;;; », sans se tromper sur « \; ». */
const decouper = (v, sur = ';') => { const r = ['']; for (let i = 0; i < v.length; i++) { if (v[i] === '\\' && i + 1 < v.length) { const x = v[++i]; r[r.length - 1] += x === 'n' || x === 'N' ? '\n' : x } else if (v[i] === sur) r.push(''); else r[r.length - 1] += v[i] } return r }
/** Les lignes d'un .vcf, recollées : une ligne repliée commence par un espace ; en « quoted-printable », elle finit par « = ». */
function deplier(source) {
  const r = []
  let qp = false, suite = false
  for (const l of String(source).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')) {
    const parts = r.at(-1)
    if (suite) parts.push(parts.pop().slice(0, -1), l)
    else if (/^[ \t]/.test(l) && parts) parts.push(l.slice(1))
    else { r.push([l]); qp = /^[^:]*QUOTED-PRINTABLE/i.test(l) }
    suite = qp && l.endsWith('=')
  }
  return r.map((parts) => parts.join(''))
}
/** Ce qu'une carte dit aux programmes ; et ce qui n'est pas du texte. Le reste, s'il n'a pas de case ici, va dans la note. */
const TECHNIQUE = /^(VERSION|PRODID|UID|REV|SORT-STRING|CLASS|MAILER|PROFILE|SOURCE|NAME|KIND|XML|CLIENTPIDMAP|LABEL|X-ABLABEL|X-ABUID|X-ABADR|X-ABSHOWAS|X-ABORDER|X-IMAGEHASH|X-IMAGETYPE|X-PM-.*)$/, JOINT = /^(PHOTO|LOGO|SOUND|KEY|AGENT)$/
const LIBELLES = { NICKNAME: 'Surnom', IMPP: 'Messagerie', 'X-SOCIALPROFILE': 'Réseau', ANNIVERSARY: 'Anniversaire de mariage', 'X-ANNIVERSARY': 'Anniversaire de mariage', 'X-ABDATE': 'Date', RELATED: 'Proche', 'X-ABRELATEDNAMES': 'Proche', URL: 'Autre site', TZ: 'Fuseau horaire', LANG: 'Langue', GEO: 'Position', GENDER: 'Genre' }
const ANDROID = { nickname: 'Surnom', contact_event: 'Date', relation: 'Proche' }
const mots = (t) => sansAccents(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
/**
 * Les contacts d'un fichier .vcf, un ou mille, de Google, d'un téléphone, de Proton : [{ contact, groupe }]. Ce qui n'a pas de case est
 * dans la note. `joint` : la carte a une photo, ou un autre fichier, qui n'entre pas ; `coupe` : sa note est trop longue pour tenir.
 */
export function lireVcf(source) {
  const r = []
  let c = null, groupe = '', restes = [], joint = false
  const reste = (quoi, v) => { const t = lignes(v, 1e6); if (t) restes.push(`${quoi} : ${t.replace(/\n+/g, ', ')}`) }
  for (const l of deplier(source)) {
    const m = /^(?:[\w-]+\.)?([\w-]+)((?:;[^:"]*(?:"[^"]*"[^:"]*)*)?):([\s\S]*)$/.exec(l)
    if (!m) continue
    const nom = m[1].toUpperCase(), p = m[2].toUpperCase()
    if (JOINT.test(nom)) { joint ||= !!m[3].trim(); continue }
    const v = /QUOTED-PRINTABLE/.test(p) ? deQp(m[3]) : m[3]
    if (nom === 'BEGIN' && /vcard/i.test(v)) { c = { tels: [], mails: [], adresses: [], note: [] }; groupe = ''; restes = []; joint = false; continue }
    if (!c) continue
    const genre = /CELL|MOBILE|IPHONE/.test(p) ? 'mobile' : /WORK/.test(p) ? 'travail' : /HOME/.test(p) ? 'domicile' : '', un = () => decouper(v).join(' ').trim()
    if (nom === 'END') {
      if (!c.nom && !c.prenom) Object.assign(c, deFn(c))
      // Le nom affiché dit parfois autre chose que le nom : « Maman », « Plombier ».
      else if (c.fn && !joindre(c).includes(sansAccents(c.fn)) && mots(c.fn).some((x) => !mots([c.titre, c.civilite, c.prenom, c.nom, c.suffixe, c.org].join(' ')).includes(x))) reste('Affiché', c.fn)
      if (c.role && c.titre2 && c.role !== c.titre2) reste('Rôle', c.role)
      c.fonction = c.titre2 || c.role
      for (const [k, max, quoi] of [['prenom', 80, 'Prénom'], ['nom', 80, 'Nom'], ['org', 120, 'Organisme'], ['fonction', 120, 'Fonction'], ['site', 200, 'Site']]) if ((c[k] ?? '').length > max) reste(quoi, c[k])
      for (const [k, quoi, dit] of [['tels', 'Téléphone', (x) => x.num], ['mails', 'E-mail', (x) => x.adr], ['adresses', 'Adresse', enLigne]]) for (const x of c[k].slice(COMBIEN)) reste(quoi, dit(x))
      const note = [...c.note, ...restes].map((x) => lignes(x, 1e6)).filter(Boolean).join('\n'), x = contactPropre({ ...c, note })
      if (x && Object.keys(x).length) r.push({ contact: x, groupe: cheminPropre(groupe), ...(joint ? { joint } : {}), ...(note.length > NOTE ? { coupe: true } : {}) })
      c = null
    } else if (nom === 'N') {
      const [famille = '', prenom = '', autre = '', titre = '', suffixe = ''] = decouper(v)
      Object.assign(c, { nom: famille, prenom: [prenom, autre].filter(Boolean).join(' '), civilite: civiliteDe(titre), titre, suffixe })
      if (!c.civilite) reste('Titre', titre)
      reste('Suffixe', suffixe)
    } else if (nom === 'FN') c.fn = un()
    else if (nom === 'ORG') c.org = decouper(v).filter(Boolean).join(', ')
    else if (nom === 'TITLE' && !c.titre2) c.titre2 = un()
    else if (nom === 'ROLE' && !c.role) c.role = un()
    else if (nom === 'TEL') c.tels.push({ num: un().replace(/^tel:/i, ''), genre })
    else if (nom === 'EMAIL') c.mails.push({ adr: un(), genre })
    else if (nom === 'ADR') {
      const [boite = '', plus = '', rue = '', ville = '', region = '', cp = '', pays = ''] = decouper(v)
      c.adresses.push({ rue: [plus, rue, boite].filter(Boolean).join('\n'), ville, cp, pays, genre })
      reste('Région', region)
    } else if (nom === 'URL' && !c.site) c.site = un()
    else if (nom === 'NOTE') c.note.push(decouper(v).join(';'))
    else if (nom === 'BDAY') {
      const j = /^(\d{4}|--)-?(\d\d)-?(\d\d)/.exec(v)
      if (j) c.anniversaire = `${j[1] === '--' ? '-' : j[1]}-${j[2]}-${j[3]}`
      else reste('Naissance', v)
    } else if (nom === 'CATEGORIES') {
      const l = decouper(v, ',').map((x) => x.trim()).filter((x) => x && !/^(mycontacts|\* ?mycontacts|starred)$/i.test(x)), [un1, ...autres] = groupe ? ['', ...l] : l
      groupe ||= un1 ?? ''
      reste('Autres groupes', autres.join(', '))
    } else if (nom === 'X-ANDROID-CUSTOM') {
      const [quoi, ...x] = decouper(v), k = quoi.split('/').at(-1)
      reste(ANDROID[k] ?? k, x.filter((y) => y && !/^\d$/.test(y)).join(', '))
    } else if (!TECHNIQUE.test(nom)) reste(LIBELLES[nom] ?? nom.replace(/^X-/, '').replace(/-/g, ' ').toLowerCase(), un())
  }
  return r
}
/** Un contact qui n'a ni nom ni organisme s'affiche par son numéro ou son e-mail : ce n'est pas son nom. */
const joindre = (c) => [...c.tels.map((t) => t.num), ...c.mails.map((m) => m.adr), 'Sans nom'].map(sansAccents)
/** Une carte qui n'a que « Jeanne Durand » : son nom de famille est le dernier mot. Celle d'une entreprise n'en a pas. */
function deFn(c) {
  const { fn = '', org = '' } = c
  if (!fn || sansAccents(fn) === sansAccents(org) || joindre(c).includes(sansAccents(fn))) return {}
  const l = fn.trim().split(/\s+/)
  return l.length > 1 ? { prenom: l.slice(0, -1).join(' '), nom: l.at(-1) } : { nom: fn }
}

// ---------- un mot de passe ----------
/** Ce que la liste en dit. `trace` : de quoi voir que deux sites ont le même, sans le dire. */
export function secretPropre(s) {
  if (!s || typeof s !== 'object') return null
  return { identifiant: texte(s.identifiant, 200), adresse: adressePropre(s.adresse), ...(/^[0-9a-f]{24}$/.test(s.trace ?? '') ? { trace: s.trace } : {}) }
}
export const adressePropre = (v) => texte(v, 500).replace(/\s+/g, '')
/** « https://www.exemple.fr/compte?x=1 » se lit « exemple.fr ». */
export function hote(adresse) { try { return new URL(/^[a-z][a-z0-9+.-]*:/i.test(adresse) ? adresse : `https://${adresse}`).host.replace(/^www\./, '') } catch { return '' } }
/** Son fichier : lisible tel quel, avec l'outil « age » seul. `avant` : les cinq derniers, avec la date où ils ont changé. */
export const enFichier = ({ nom, identifiant, motdepasse, adresse, note, avant = [] }) => `${JSON.stringify({ nom, adresse, identifiant, motdepasse, note, avant }, null, 1)}\n`
export function depuisFichier(t) {
  const o = JSON.parse(t)
  return { motdepasse: String(o.motdepasse ?? ''), note: lignes(o.note, 20000), avant: (Array.isArray(o.avant) ? o.avant : []).slice(0, 5).map((x) => ({ motdepasse: String(x?.motdepasse ?? ''), jusque: texte(x?.jusque, 30) })) }
}

/** Un tableau en texte : virgules, points-virgules ou tabulations, avec des guillemets autour de ce qui en contient. */
export function lireTableau(source) {
  const t = String(source).replace(/^\uFEFF/, ''), debut = t.slice(0, (t.indexOf('\n') + 1 || t.length + 1) - 1), sep = [',', ';', '\t'].map((s) => [s, debut.split(s).length]).sort((a, b) => b[1] - a[1])[0][0]
  const r = [['']]
  let dans = false
  for (let i = 0; i < t.length; i++) {
    const x = t[i], l = r.at(-1)
    if (dans) { if (x === '"') { if (t[i + 1] === '"') { l[l.length - 1] += '"'; i++ } else dans = false } else l[l.length - 1] += x } else if (x === '"' && l.at(-1) === '') dans = true
    else if (x === sep) l.push('')
    else if (x === '\n' || x === '\r') { if (x === '\r' && t[i + 1] === '\n') i++; r.push(['']) } else l[l.length - 1] += x
  }
  return r.filter((l) => l.some((x) => x !== ''))
}
const COLONNES = {
  nom: ['name', 'title', 'nom', 'titre', 'account', 'service'], adresse: ['url', 'login_uri', 'website', 'web site', 'login uri', 'site', 'adresse', 'site web', 'websites'],
  identifiant: ['username', 'login_username', 'login', 'user name', 'user', 'identifiant', 'login name'], courriel: ['email', 'e-mail', 'mail', 'courriel'],
  motdepasse: ['password', 'login_password', 'mot de passe', 'motdepasse', 'pass'], note: ['note', 'notes', 'extra', 'comments', 'comment', 'commentaire'], code: ['totp', 'login_totp', 'otpauth', 'otp', 'two-factor'], groupe: ['folder', 'group', 'grouping', 'vault', 'dossier'],
}
/** Des colonnes pour les programmes. Toute autre qu'on ne connaît pas va dans la note, avec son nom. */
const INUTILES = /^(type|favorite|fav|reprompt|archived|httprealm|formactionorigin|guid|(time|date)?_?(created|lastused|last used|passwordchanged|modified|last modified|changed).*|(create|modify|creation|modification)_?time|icon|uuid|id)$/
/** Plusieurs adresses dans la même case : une virgule ne les sépare que si une autre adresse commence après elle. */
const adressesDe = (t) => t.split(/[\s,;]+(?=[a-z][a-z0-9+.-]*:\/\/)/i).map(adressePropre).filter(Boolean)
/** « Racine/Jeux » : le premier nom est celui de la base, et non un dossier. */
const groupeDe = (t) => cheminPropre(t.replaceAll('\\', '/').replace(/^(root|racine|database|base de donn[ée]es|passwords|mots de passe)(\/|$)/i, ''))
/**
 * Les mots de passe qu'un navigateur ou un autre gestionnaire a exportés en CSV : { liste, sans }. Une ligne sans mot de passe entre quand
 * elle a une note ; `sans` : celles qui n'ont ni l'un ni l'autre.
 */
export function lireExport(source) {
  const [tete = [], ...l] = lireTableau(source), noms = tete.map((x) => sansAccents(x).trim()), ou = Object.fromEntries(Object.entries(COLONNES).map(([k, v]) => [k, noms.findIndex((n) => v.includes(n))]))
  if (ou.motdepasse < 0) throw new Error('Il n’y a pas de colonne « password » dans ce fichier : est-ce bien un export de mots de passe ?')
  const de = (x, k) => (ou[k] < 0 ? '' : String(x[ou[k]] ?? '').trim()), autres = noms.map((n, i) => [n, i]).filter(([n, i]) => n && !Object.values(ou).includes(i) && !INUTILES.test(n)), r = []
  let sans = 0
  for (const x of l) {
    const motdepasse = String(x[ou.motdepasse] ?? ''), plus = autres.map(([, i]) => [tete[i].trim(), String(x[i] ?? '').trim()]).filter(([, v]) => v), code = de(x, 'code')
    if (!motdepasse && !de(x, 'note') && !code && !plus.length) { sans++; continue }
    const [adresse = '', ...encore] = adressesDe(de(x, 'adresse')), identifiant = de(x, 'identifiant') || de(x, 'courriel')
    r.push({ nom: texte(de(x, 'nom') || hote(adresse) || identifiant || 'Sans nom', 120), adresse, identifiant: texte(identifiant), motdepasse, note: lignes([de(x, 'note'), ...encore.map((a) => `Autre adresse : ${a}`), de(x, 'courriel') && de(x, 'courriel') !== identifiant && `E-mail : ${de(x, 'courriel')}`, code && `Code à usage unique : ${code}`, ...plus.map(([n, v]) => `${n} : ${v}`)].filter(Boolean).join('\n'), 20000), groupe: groupeDe(de(x, 'groupe')) })
  }
  return { liste: r, sans }
}

// ---------- en tirer un ----------
const SORTES = { minuscules: 'abcdefghijkmnopqrstuvwxyz', majuscules: 'ABCDEFGHJKLMNPQRSTUVWXYZ', chiffres: '23456789', signes: '!#$%&*+-=?@_' }
/** Un nombre au hasard, de 0 à n - 1, sans en favoriser aucun. */
export function auHasard(n) { const limite = Math.floor(2 ** 32 / n) * n, x = new Uint32Array(1); do globalThis.crypto.getRandomValues(x); while (x[0] >= limite); return x[0] % n }
/** Un mot de passe au hasard, avec au moins un caractère de chaque sorte ; sans ceux qu'on confond (0 et O, 1 et l). */
export function tirerMotDePasse(longueur = 20, { signes = true } = {}) {
  const n = Math.min(64, Math.max(8, Math.trunc(longueur) || 20)), sortes = [SORTES.minuscules, SORTES.majuscules, SORTES.chiffres, ...(signes ? [SORTES.signes] : [])], tous = sortes.join('')
  for (;;) { const r = Array.from({ length: n }, () => tous[auHasard(tous.length)]).join(''); if (sortes.every((s) => [...r].some((x) => s.includes(x)))) return r }
}
