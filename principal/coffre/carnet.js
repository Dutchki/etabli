// Le carnet d'adresses et les mots de passe. Ce qu'ils sont : interface/coffre/carnet.js. Ici : les ranger, les chercher, les
// apporter, les sortir. Le gardien seul s'en sert ; un mot de passe n'en sort que demandé, un par un.

import { createHmac, randomBytes } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { cleContact, contactPropre, depuisFichier, enFichier, enVcf, hote, lireExport, lireVcf, nomContact, secretPropre, texteContact } from '../../interface/coffre/carnet.js'
import { cherche, sansAccents } from '../../interface/commun/texte.js'
import { dire, maintenant, sorteDe, sortir } from './coffre.js'

const alphabet = (a, b) => a.localeCompare(b, 'fr', { numeric: true })
const LOURD = 50 * 1024 ** 2
/** Un fichier de texte apporté : en UTF-8, ou comme Windows l'écrivait. */
async function lireTexte(chemin) {
  const s = await stat(chemin).catch(() => null)
  if (!s?.isFile()) throw dire('Ce fichier n’est plus là.')
  if (s.size > LOURD) throw dire('Ce fichier est trop gros pour être celui-là.')
  const o = await readFile(chemin)
  if (o[0] === 0xff && o[1] === 0xfe) return new TextDecoder('utf-16le').decode(o)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(o) } catch { return new TextDecoder('windows-1252').decode(o) }
}

export class Carnet {
  constructor(coffre) { Object.assign(this, { coffre, ouverts: new Map(), export: null }) }
  vivants(sorte) { this.coffre.exiger(); return this.coffre.index.documents.filter((d) => !d.supprime && sorteDe(d) === sorte) }

  // ---------- les contacts ----------
  /** Par ordre alphabétique : [{ id, nom, groupe, modifie, …ses champs }]. */
  contacts({ demande = '' } = {}) {
    return this.vivants('contact').filter((d) => cherche(`${texteContact(d.contact)} ${sansAccents(d.dossier)}`, demande))
      .map((d) => ({ id: d.id, titre: nomContact(d.contact), groupe: d.dossier, modifie: d.modifie, contact: d.contact })).sort((a, b) => cleContact(a.contact).localeCompare(cleContact(b.contact), 'fr'))
  }
  /** Un contact neuf (`id` null), ou changé. `suite` : une étape de plus du même changement. */
  async garderContact(id, contact, groupe = '', { suite = false } = {}) {
    const c = contactPropre(contact)
    if (!c || !Object.keys(c).some((k) => k !== 'civilite')) throw dire('Écrivez au moins un nom, un organisme ou un numéro.')
    const champs = { nom: `${nomContact(c)}.vcf`, contact: c, dossier: groupe }, octets = Buffer.from(enVcf(c, groupe))
    if (id) return this.coffre.remplacer(id, octets, champs, { suite })
    return this.coffre.ajouter({ ...champs, octets })
  }
  /** Un fichier .vcf, d'un téléphone ou d'un autre carnet. Rend { ajoutes, deja, joints, coupes } : combien avaient une photo, qui n'entre pas ; combien ont une note trop longue. */
  async importerContacts(chemin, avance) {
    const l = lireVcf(await lireTexte(chemin))
    if (!l.length) throw dire('Il n’y a pas de contact dans ce fichier : il faut un fichier .vcf (vCard).')
    const r = await this.coffre.ajouterLot(l.map(({ contact, groupe }) => ({ nom: `${nomContact(contact)}.vcf`, contact, dossier: groupe, octets: Buffer.from(enVcf(contact, groupe)) })), 'Contacts apportés', avance)
    return { ...r, joints: l.filter((x) => x.joint).length, coupes: l.filter((x) => x.coupe).length }
  }
  /** Une copie en clair, dans un seul fichier que tout carnet sait lire : les contacts nommés, ou tous. */
  async sortirContacts(place, ids = null) {
    const l = this.contacts().filter((x) => !ids || ids.includes(x.id))
    await sortir(place.chemin, [Buffer.from(l.map((x) => enVcf(x.contact, x.groupe)).join(''))], place)
    await this.coffre.changer(() => this.coffre.noter('Contacts sortis', `${l.length}`))
    return l.length
  }

  // ---------- les mots de passe ----------
  /** De quoi voir que deux sites ont le même, sans pouvoir le retrouver : la clé de cette empreinte n'est que dans la liste chiffrée. */
  tracer(motdepasse, sel = this.coffre.index.sel) { return motdepasse ? createHmac('sha256', sel).update(motdepasse).digest('hex').slice(0, 24) : undefined }
  /** Cette clé, avant de s'en servir. Une liste refaite à partir des documents ne l'a plus : les traces d'avant ne se compareraient à rien, elles se refont. */
  async preparerTraces() {
    const c = this.coffre, sel = randomBytes(32).toString('hex'), traces = new Map()
    c.exiger()
    if (c.index.sel) return
    for (const d of c.index.documents.filter((x) => x.secret)) try { traces.set(d.id, this.tracer((await this.dedans(d.id)).motdepasse, sel)) } catch { /* abîmé : il n'a pas de double connu */ }
    c.exiger()
    if (!traces.size) c.index.sel ??= sel
    else await c.changer((index) => { if (index.sel) return; index.sel = sel; for (const d of index.documents) if (d.secret) d.secret = secretPropre({ ...d.secret, trace: traces.get(d.id) }) })
  }
  /** Sans les mots de passe : [{ id, titre, identifiant, adresse, hote, groupe, modifie, pareils }], `pareils` : ceux qui ont le même. */
  secrets({ demande = '' } = {}) {
    const tous = this.vivants('secret'), titre = (d) => d.nom.replace(/\.json$/, ''), par = Map.groupBy(tous.filter((d) => d.secret.trace), (d) => d.secret.trace)
    return tous.filter((d) => cherche(sansAccents([titre(d), d.secret.identifiant, d.secret.adresse, d.dossier].join(' ')), demande))
      .map((d) => ({ id: d.id, titre: titre(d), identifiant: d.secret.identifiant, adresse: d.secret.adresse, hote: hote(d.secret.adresse), groupe: d.dossier, modifie: d.modifie, pareils: (par.get(d.secret.trace) ?? []).filter((x) => x !== d).map(titre).sort(alphabet) }))
      .sort((a, b) => alphabet(a.titre, b.titre))
  }
  async dedans(id) {
    const d = this.coffre.trouver(id)
    if (sorteDe(d) !== 'secret') throw dire('Ce n’est pas un mot de passe.')
    return depuisFichier((await this.coffre.lire(id)).octets.toString('utf8'))
  }
  /** La fiche d'un mot de passe, sans lui. Ce qu'il est à cet instant est ce que son historique retiendra s'il change. */
  async secret(id) {
    const x = await this.dedans(id), s = this.secrets().find((y) => y.id === id)
    this.ouverts.set(id, x)
    return { ...s, note: x.note, vide: !x.motdepasse, avant: x.avant.map(({ jusque }) => ({ jusque })) }
  }
  /** Le mot de passe, demandé : celui d'aujourd'hui, ou l'un des cinq d'avant (`rang`). */
  async motDePasse(id, rang = null) { const x = await this.dedans(id); return rang === null ? x.motdepasse : x.avant[rang]?.motdepasse ?? '' }
  /** De même, pour le copier. Il est alors peut-être déjà sur un site : s'il change ensuite, même dans la même fiche ouverte, l'historique le garde. */
  async aCopier(id, rang = null) { if (rang === null) this.ouverts.set(id, await this.dedans(id)); return this.motDePasse(id, rang) }
  /** Neuf (`id` null), ou changé ; `motdepasse` absent : le même. Les cinq derniers restent dans le fichier : un site refuse parfois le nouveau. */
  async garderSecret(id, { titre, identifiant, adresse, motdepasse, note, groupe }, { suite = false } = {}) {
    const nom = String(titre ?? '').trim() || hote(adresse) || String(identifiant ?? '').trim()
    if (!nom) throw dire('Donnez-lui un nom : celui du site, par exemple.')
    await this.preparerTraces()
    const depart = id && (this.ouverts.get(id) ?? await this.dedans(id)), mot = motdepasse === undefined ? id ? (await this.dedans(id)).motdepasse : '' : String(motdepasse), avant = !depart ? [] : depart.motdepasse && depart.motdepasse !== mot ? [{ motdepasse: depart.motdepasse, jusque: maintenant() }, ...depart.avant].slice(0, 5) : depart.avant
    const octets = Buffer.from(enFichier({ nom, identifiant: String(identifiant ?? '').trim(), motdepasse: mot, adresse, note, avant })), champs = { nom: `${nom}.json`, dossier: groupe, secret: { identifiant, adresse, trace: this.tracer(mot) } }
    return id ? this.coffre.remplacer(id, octets, champs, { suite }) : this.coffre.ajouter({ ...champs, octets })
  }
  /** Les mots de passe exportés par un navigateur ou un autre gestionnaire : combien, avant d'en garder un seul. */
  async lireExport(chemin) {
    const { liste, sans } = lireExport(await lireTexte(chemin))
    if (!liste.length) throw dire('Il n’y a pas de mot de passe dans ce fichier.')
    this.export = liste
    return { combien: liste.length, sans, noms: liste.slice(0, 5).map((x) => x.nom) }
  }
  async garderExport(avance) {
    const l = this.export ?? []
    this.export = null
    if (l.length) await this.preparerTraces()
    return this.coffre.ajouterLot(l.map((x) => ({ nom: `${x.nom}.json`, dossier: x.groupe, octets: Buffer.from(enFichier({ ...x, avant: [] })), secret: { identifiant: x.identifiant, adresse: x.adresse, trace: this.tracer(x.motdepasse) } })), 'Mots de passe apportés', avance)
  }
  /** Tous, en clair, dans un tableau qu'un autre gestionnaire sait lire. À qui redonne la phrase : un coffre laissé ouvert ne les donne pas. */
  async sortirSecrets(place, phrase) {
    await this.coffre.secours(phrase)
    const entre = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`, l = this.secrets(), lignes = ['name,url,username,password,note,folder']
    for (const x of l) { const { motdepasse, note } = await this.dedans(x.id); lignes.push([x.titre, x.adresse, x.identifiant, motdepasse, note, x.groupe].map(entre).join(',')) }
    await sortir(place.chemin, [Buffer.from(`${lignes.join('\r\n')}\r\n`)], place)
    await this.coffre.changer(() => this.coffre.noter('Mots de passe sortis, en clair', `${l.length}`))
    return l.length
  }
}
