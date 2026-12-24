// Des données inventées, pour les essais. Rien de réel ici : numéros réservés à la fiction (06 39 98 …),
// adresses en exemple.fr, entreprises imaginaires.

import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'
import { nouveauCV } from '../interface/outils/cv/donnees.js'

export const dossierJetable = (nom = 'essai') => mkdtempSync(join(tmpdir(), `etabli-${nom}-`))

export const FICHE = { prenom: 'Camille', nom: 'MARTIN', qualite: '', adresse: '12 rue de l’Exemple', cp: '69000', ville: 'Lyon', tel: '06 39 98 00 01', mail: 'camille@exemple.fr', site: 'www.exemple.fr', linkedin: '', github: 'github.com/exemple' }

export const courrier = (plus = {}) => ({
  exp_nom: 'Camille MARTIN', exp_qualite: '', exp_adresse: '12 rue de l’Exemple', exp_cp: '69000', exp_ville: 'Lyon', exp_tel: '06 39 98 00 01', exp_mail: 'camille@exemple.fr', exp_web: 'www.exemple.fr',
  dst_org: 'Fabrique du Rhône', dst_service: 'Directrice technique', dst_attn: 'Madame Jeanne DURAND', dst_attn_first: true, dst_adresse: '3 quai de l’Atelier', dst_cp: '69100', dst_ville: 'Villeurbanne',
  envoi: 'fenetre', win_x: 110, win_y: 52, lieu: 'Lyon', date: '2026-12-05', datepos: 'sous', mention: '', objet: 'Demande de stage', ref: '', pj: ['Curriculum vitae'],
  appel_idx: 1, appel_custom: '', corps: 'Votre atelier répare ce que d’autres jettent : c’est là que je veux apprendre.\n\nJe cherche un stage de six semaines : du 3 mai au 11 juin.', pol_idx: 1, pol_custom: '',
  sig_nom: 'Camille MARTIN', sig_space: 15, sig_label: false, font: "'Times New Roman',Times,serif", fs: 11, lh: 1.35, dx: 55, mt: 25, mb: 20, mx: 20, justif: true, alinea: false, typo: true, guides: true, kind: 'candidature', pdf_nom: '', ...plus,
})

export const cv = (base = 'stage', plus = {}) => {
  const c = nouveauCV(base, FICHE)
  return { ...c, ident: { ...c.ident, titre: 'Technicienne en formation', dispo: 'Stage de six semaines' }, profil: 'Rigoureuse et curieuse : je répare, je documente, j’explique.',
    exp: [{ poste: 'Vendeuse', org: 'Librairie des Brotteaux', lieu: 'Lyon', pays: 'France', dates: '09/2022 – 08/2024', details: 'Conseil aux clients\nInventaire' }],
    form: [{ diplome: 'Baccalauréat', org: 'Lycée de l’Exemple', lieu: 'Lyon', pays: 'France', dates: '09/2019 – 08/2022', details: '' }],
    skills: [{ label: 'Réseaux', items: 'TCP/IP, DNS' }], projets: [{ titre: 'Un petit serveur', dates: '2025', lien: 'exemple.fr/serveur', details: 'Installé et sauvegardé' }],
    langues: [{ langue: 'Français', niveau: 'Langue maternelle' }], ...plus }
}

const script = (t) => `<scr${'ipt'}${t}</scr${'ipt'}>`
/** Un fichier « Mon CV », comme l'ancien outil les enregistrait. */
export const ancienCV = (versions, savedAt = Date.UTC(2026, 11, 20, 10)) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Mon CV</title></head><body>${script(`>var BAKED = /*CV_DATA_START*/${JSON.stringify({ v: 3, docId: 'essai', savedAt, active: versions[0].id, seenBases: ['stage'], versions }).replace(/</g, '\\u003c')}/*CV_DATA_END*/;`)}</body></html>`
export const versionCV = (id, name, base = 'stage', plus = {}) => ({ id, name, base, cv: cv(base, plus) })

export const fiche = (id, org, plus = {}) => ({
  id, code: '', org, entite: '', categorie: 'Ateliers', priorite: '', statut: 'envoyee', destinataire: { nom: 'Jeanne DURAND', fonction: 'Directrice technique' }, adresse: '3 quai de l’Atelier\n69100 Villeurbanne',
  tels: [{ num: '04 65 71 00 02', label: 'Accueil' }], emails: [{ addr: 'contact@exemple.fr', label: '' }], web: 'https://exemple.fr', canal: 'Courrier', envoi: '2026-12-05', envoiApprox: false,
  prochaine: { date: '2026-12-20', texte: 'Appel de relance' }, historique: [{ date: '2026-12-05', type: 'envoi', texte: 'Lettre envoyée' }], documents: ['Lettre_Fabrique.pdf (05/12/2026)'], notes: '', verifier: [], sources: [], resumeBilan: '', ...plus,
})
export const FICHES = () => [
  fiche('a', 'Fabrique du Rhône'),
  fiche('b', 'Studio Vaise', { statut: 'refusee', documents: [], prochaine: { date: '', texte: '' }, historique: [{ date: '2026-11-02', type: 'envoi', texte: 'E-mail' }, { date: '2026-11-20', type: 'refus', texte: 'Pas de place' }], envoi: '2026-11-02' }),
  fiche('c', 'Atelier des Pentes', { statut: 'echange', documents: [], historique: [{ date: '2026-12-10', type: 'envoi', texte: 'E-mail' }, { date: '2026-12-15', type: 'reponse', texte: 'Rappel prévu' }], envoi: '2026-12-10', prochaine: { date: '2026-12-24', texte: 'Appeler à 10h' } }),
  fiche('d', 'Musée imaginaire', { statut: 'piste', documents: [], historique: [], envoi: '', prochaine: { date: '', texte: 'Trouver un contact' } }),
]
/** Un ancien suivi des candidatures : une page, avec ses données dedans. */
export const ancienSuivi = (candidatures = FICHES(), savedAt = '2026-12-19T09:00:00.000Z') => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Suivi des candidatures de stage</title></head><body><header><h1>Suivi des candidatures de stage</h1>
      <p>Six semaines, du 3 mai au 11 juin 2027</p></header>${script(` type="application/json" id="seed">${JSON.stringify({ version: 1, savedAt, stage: { debut: '2027-05-03' }, bilan: { difficultes: 'Peu de réponses', besoins: '' }, candidatures }).replace(/</g, '\\u003c')}`)}</body></html>`

/** Une page quelconque, qui garde un compteur, télécharge, imprime et pose une question. */
export const page = (titre = 'Petit outil : essai', version = 1) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${titre}</title></head><body><h1>Version ${version}</h1><p id="n"></p><p id="acces"></p><p id="reponse"></p>
<button id="plus">Plus</button><button id="telecharger">Télécharger</button><button id="imprimer">Imprimer</button><button id="demander">Demander</button>
${script(`>
const n = Number(localStorage.getItem('n') || 0), $ = (id) => document.getElementById(id)
$('n').textContent = n
$('acces').textContent = [typeof require, typeof process, typeof window.etabli].join(' ')
$('plus').onclick = () => { localStorage.setItem('n', n + 1); location.reload() }
$('telecharger').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['a;b'], { type: 'text/csv' })); a.download = 'export.csv'; a.click() }
$('imprimer').onclick = () => window.print()
$('demander').onclick = () => { $('reponse').textContent = prompt('Votre nom ?', 'Ada') }
`)}</body></html>`

export const pdf = (texte = 'essai') => Buffer.from(`%PDF-1.4\n% ${texte}\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n`)

/** Une archive .zip : un fichier sur deux est compressé. */
export function zip(fichiers) {
  const locaux = [], centraux = []
  let place = 0
  Object.entries(fichiers).forEach(([nom, contenu], i) => {
    const octets = Buffer.from(contenu), n = Buffer.from(nom), methode = i % 2 ? 0 : 8, corps = methode ? deflateRawSync(octets) : octets
    const commun = Buffer.alloc(26)
    commun.writeUInt16LE(20, 0); commun.writeUInt16LE(0x800, 2); commun.writeUInt16LE(methode, 4); commun.writeUInt16LE((10 << 11) | (30 << 5), 6); commun.writeUInt16LE((46 << 9) | (12 << 5) | 5, 8)
    commun.writeUInt32LE(crc32(octets), 10); commun.writeUInt32LE(corps.length, 14); commun.writeUInt32LE(octets.length, 18); commun.writeUInt16LE(n.length, 22)
    locaux.push(Buffer.from([0x50, 0x4b, 3, 4]), commun, n, corps)
    const fin = Buffer.alloc(14)
    fin.writeUInt32LE(place, 10)
    centraux.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), commun, fin, n)
    place += 30 + n.length + corps.length
  })
  const c = Buffer.concat(centraux), f = Buffer.alloc(22), nombre = Object.keys(fichiers).length
  f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(nombre, 8); f.writeUInt16LE(nombre, 10); f.writeUInt32LE(c.length, 12); f.writeUInt32LE(place, 16)
  return Buffer.concat([...locaux, c, f])
}

export function poserFichiers(dossier, fichiers) {
  for (const [nom, contenu] of Object.entries(fichiers)) writeFileSync(join(dossier, nom), contenu)
  return dossier
}
