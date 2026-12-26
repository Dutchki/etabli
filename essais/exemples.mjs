// Des données inventées, pour les essais. Rien de réel ici : numéros réservés à la fiction (06 39 98 …),
// adresses en exemple.fr, entreprises imaginaires.

import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'
import { PDFDocument, PDFName } from '../interface/moteur-pdf/pdf-lib.min.mjs'
import { nouveauCV } from '../interface/outils/cv/donnees.js'
import { contenuPage } from '../interface/outils/pdf/objets.js'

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

/** Un PDF d'une page, protégé par le mot de passe « secret ». */
export const PDF_PROTEGE = Buffer.from('JVBERi0xLjcKJb/3ov4KMSAwIG9iago8PCAvRXh0ZW5zaW9ucyA8PCAvQURCRSA8PCAvQmFzZVZlcnNpb24gLzEuNyAvRXh0ZW5zaW9uTGV2ZWwgOCA+PiA+PiAvUGFnZXMgMiAwIFIgL1R5cGUgL0NhdGFsb2cgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL0NvdW50IDEgL0tpZHMgWyAzIDAgUiBdIC9UeXBlIC9QYWdlcyA+PgplbmRvYmoKMyAwIG9iago8PCAvQ29udGVudHMgNCAwIFIgL01lZGlhQm94IFsgMCAwIDMwMCAyMDAgXSAvUGFyZW50IDIgMCBSIC9SZXNvdXJjZXMgPDwgL0ZvbnQgPDwgL0YxIDUgMCBSID4+ID4+IC9UeXBlIC9QYWdlID4+CmVuZG9iago0IDAgb2JqCjw8IC9MZW5ndGggOTYgL0ZpbHRlciAvRmxhdGVEZWNvZGUgPj4Kc3RyZWFtCs1iadyB7PkXRnjKUrwWTDRxnKm4ya3X+GhR9s/eOWmxs2GbcixWSw5JVSkF0aiAWDVRqtecto8faDUfCjJivgIl6wOHDBlr8xYsd19C2maIuOiDg1kGURP2ZRq4nAGI72VuZHN0cmVhbQplbmRvYmoKNSAwIG9iago8PCAvQmFzZUZvbnQgL0hlbHZldGljYSAvU3VidHlwZSAvVHlwZTEgL1R5cGUgL0ZvbnQgPj4KZW5kb2JqCjYgMCBvYmoKPDwgL0NGIDw8IC9TdGRDRiA8PCAvQXV0aEV2ZW50IC9Eb2NPcGVuIC9DRk0gL0FFU1YzIC9MZW5ndGggMzIgPj4gPj4gL0ZpbHRlciAvU3RhbmRhcmQgL0xlbmd0aCAyNTYgL08gPDNjYjIyY2YzZDRkYzE3YzVhNGQwNTI0ZDMzMzBjMGUzN2E0MDZkMTdkZGU4OWM3MTBhOTEzMzRlZmY0NjM5MGRlNGJlODQ0NDg3N2UwNzg2ZDA3YjlmNTZhYzc3ODQxOD4gL09FIDxjM2NmMDM1Nzk5ZDY3NDllY2NjZDBjYThhNjNmNTBlYWVkNGE5OWIzYWY4MmMxZDhiNTQxOWUwYmZhNDczYzk2PiAvUCAtNCAvUGVybXMgPGQzYWIzMGM2N2U3MDE3Njg4ZDUzMGViYmIzOWQ5Y2QwPiAvUiA2IC9TdG1GIC9TdGRDRiAvU3RyRiAvU3RkQ0YgL1UgPGEwYTQwYmYyNDRlZTM1ODgyYTRkMmEyMTA1M2VlYjdlYTk4MzZiZjQ5NWZlZTNiYWE1MmVjY2YzYWE3ODRjYzQzMTEyOTIzMjAzMjkwZjUxZmU1NThjY2UwMzYyYTE3OT4gL1VFIDxiNWJjYWM2OTAxYzA0MTE3NmRiNTU2YmFjZGQzY2U3M2NkZTc1NTYzOWFkMjE1YWNiYzNmZmI2NWRkNDljZjFjPiAvViA1ID4+CmVuZG9iagp4cmVmCjAgNwowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMTUgMDAwMDAgbiAKMDAwMDAwMDEzMCAwMDAwMCBuIAowMDAwMDAwMTg5IDAwMDAwIG4gCjAwMDAwMDAzMTcgMDAwMDAgbiAKMDAwMDAwMDQ4MyAwMDAwMCBuIAowMDAwMDAwNTUzIDAwMDAwIG4gCnRyYWlsZXIgPDwgL1Jvb3QgMSAwIFIgL0lEIFs8ZDE5NTJlNWM5MDBjYjQyMjIyZGQ4OTU5ZjY2MTA4Yzk+PGQxOTUyZTVjOTAwY2I0MjIyMmRkODk1OWY2NjEwOGM5Pl0gL0VuY3J5cHQgNiAwIFIgPj4Kc3RhcnR4cmVmCjExMDAKJSVFT0YK', 'base64')

/** Un PDF d'une page, « Attestation », qui s'ouvre sans mot de passe mais interdit d'être copié ou modifié : beaucoup de relevés sont ainsi. */
export const PDF_RESTREINT = Buffer.from('JVBERi0xLjcKJb/3ov4KMSAwIG9iago8PCAvRXh0ZW5zaW9ucyA8PCAvQURCRSA8PCAvQmFzZVZlcnNpb24gLzEuNyAvRXh0ZW5zaW9uTGV2ZWwgOCA+PiA+PiAvUGFnZXMgMiAwIFIgL1R5cGUgL0NhdGFsb2cgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL0NvdW50IDEgL0tpZHMgWyAzIDAgUiBdIC9UeXBlIC9QYWdlcyA+PgplbmRvYmoKMyAwIG9iago8PCAvQ29udGVudHMgNCAwIFIgL01lZGlhQm94IFsgMCAwIDMwMCAyMDAgXSAvUGFyZW50IDIgMCBSIC9SZXNvdXJjZXMgPDwgL0ZvbnQgPDwgL0YxIDUgMCBSID4+ID4+IC9UeXBlIC9QYWdlID4+CmVuZG9iago0IDAgb2JqCjw8IC9MZW5ndGggODAgL0ZpbHRlciAvRmxhdGVEZWNvZGUgPj4Kc3RyZWFtCnRyRhrJg91esmmBdXWfOfcm3GivVzig72eKxhQM7MmWPv+cJI/PQimWd6C/mCySX1yY56/3E9hFIxkHzXKM8J5N9XTvC39bVf4tn/SYsPPtZW5kc3RyZWFtCmVuZG9iago1IDAgb2JqCjw8IC9CYXNlRm9udCAvSGVsdmV0aWNhIC9TdWJ0eXBlIC9UeXBlMSAvVHlwZSAvRm9udCA+PgplbmRvYmoKNiAwIG9iago8PCAvQ0YgPDwgL1N0ZENGIDw8IC9BdXRoRXZlbnQgL0RvY09wZW4gL0NGTSAvQUVTVjMgL0xlbmd0aCAzMiA+PiA+PiAvRmlsdGVyIC9TdGFuZGFyZCAvTGVuZ3RoIDI1NiAvTyA8MDEyNzM0MTY4MDA5OGZlNDI5ZTQ1NWM2MGU2YWUwYTJhOGZjNGU3Yjg3M2U0MjRjNGJhNzc5MDczY2MzOTY5ZGNlZjlhMTU2NWMwODU5ZjI4ZTdlYzhlZDRlZjUwYjk1PiAvT0UgPGYzNmNkYWE4OTdkOGI4MjJhYTYzMDI4ZmEzZjJiNjc0MDdiYTY1MzUwM2MzYmQ5ODk3NGMyMWUzOGIzOWVmYjc+IC9QIC0zMzg4IC9QZXJtcyA8ZjI5OTRiMWUxYjNhMWJlN2JlZDU5ZmIzNmVjMjZjODY+IC9SIDYgL1N0bUYgL1N0ZENGIC9TdHJGIC9TdGRDRiAvVSA8ZjNjZDk1ZmYzOWQ2Nzc5ZjI3NDQyMjUwMGY5YzI0NmY2NjVkN2M1ZWQ2Y2QwMjI1NTBkNWZkYjkzYmEwYWI0NTAyMWE5ODQxNmU2YjljZjA2NDkxOWM5OTRmMTI5ODkyPiAvVUUgPGI5ZjZjNTYyOTFjYzYyYjUxMmE4MWZiNjg5Mjg3N2QwYWYwNWU2ZDMwYmNjZWM2NjYzNDA0MjI0ZGIxZmI0MWY+IC9WIDUgPj4KZW5kb2JqCnhyZWYKMCA3CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAxNSAwMDAwMCBuIAowMDAwMDAwMTMwIDAwMDAwIG4gCjAwMDAwMDAxODkgMDAwMDAgbiAKMDAwMDAwMDMxNyAwMDAwMCBuIAowMDAwMDAwNDY3IDAwMDAwIG4gCjAwMDAwMDA1MzcgMDAwMDAgbiAKdHJhaWxlciA8PCAvUm9vdCAxIDAgUiAvU2l6ZSA3IC9JRCBbPDE3ZjRjZTA3NWY1ZmY2ZmMzYzFkMDY0OTE0NzFmZjc1PjwxN2Y0Y2UwNzVmNWZmNmZjM2MxZDA2NDkxNDcxZmY3NT5dIC9FbmNyeXB0IDYgMCBSID4+CnN0YXJ0eHJlZgoxMDg3CiUlRU9GCg==', 'base64')

/** Une page avec un carré bleu, et un carré rouge dans un calque masqué. Telle quelle ; interdite de modification ; avec le mot de passe « secret ». */
export const CALQUE_MASQUE = Buffer.from('JVBERi0xLjcKJYGBgYEKCjEgMCBvYmoKPDwKL1R5cGUgL1BhZ2VzCi9LaWRzIFsgMyAwIFIgXQovQ291bnQgMQo+PgplbmRvYmoKCjIgMCBvYmoKPDwKL1R5cGUgL0NhdGFsb2cKL1BhZ2VzIDEgMCBSCi9PQ1Byb3BlcnRpZXMgPDwKL09DR3MgWyA0IDAgUiBdCi9EIDw8Ci9PcmRlciBbIDQgMCBSIF0KL09GRiBbIDQgMCBSIF0KPj4KPj4KPj4KZW5kb2JqCgozIDAgb2JqCjw8Ci9UeXBlIC9QYWdlCi9QYXJlbnQgMSAwIFIKL1Jlc291cmNlcyA8PAovUHJvcGVydGllcyA8PAovTTAgNCAwIFIKPj4KPj4KL01lZGlhQm94IFsgMCAwIDIwMCAyMDAgXQovQ29udGVudHMgNSAwIFIKPj4KZW5kb2JqCgo0IDAgb2JqCjw8Ci9UeXBlIC9PQ0cKL05hbWUgPEZFRkYwMDQyMDA3MjAwNkYwMDc1MDA2OTAwNkMwMDZDMDA2RjAwNkU+Cj4+CmVuZG9iagoKNSAwIG9iago8PAovTGVuZ3RoIDY4Cj4+CnN0cmVhbQowIDAgMSByZyAyMCAxNTAgMzAgMzAgcmUgZgovT0MgL00wIEJEQyAxIDAgMCByZyA2MCA2MCA4MCA4MCByZSBmIEVNQwplbmRzdHJlYW0KZW5kb2JqCgp4cmVmCjAgNgowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMTYgMDAwMDAgbiAKMDAwMDAwMDA3NiAwMDAwMCBuIAowMDAwMDAwMjAzIDAwMDAwIG4gCjAwMDAwMDAzMzggMDAwMDAgbiAKMDAwMDAwMDQyMCAwMDAwMCBuIAoKdHJhaWxlcgo8PAovU2l6ZSA2Ci9Sb290IDIgMCBSCj4+CgpzdGFydHhyZWYKNTM5CiUlRU9G', 'base64')
export const CALQUE_RESTREINT = Buffer.from('JVBERi0xLjcKJb/3ov4KMSAwIG9iago8PCAvRXh0ZW5zaW9ucyA8PCAvQURCRSA8PCAvQmFzZVZlcnNpb24gLzEuNyAvRXh0ZW5zaW9uTGV2ZWwgOCA+PiA+PiAvT0NQcm9wZXJ0aWVzIDw8IC9EIDw8IC9PRkYgWyA1IDAgUiBdIC9PcmRlciBbIDUgMCBSIF0gPj4gL09DR3MgWyA1IDAgUiBdID4+IC9QYWdlcyAzIDAgUiAvVHlwZSAvQ2F0YWxvZyA+PgplbmRvYmoKMiAwIG9iago8PCAvVHlwZSAvT2JqU3RtIC9MZW5ndGggMTkyIC9GaWx0ZXIgL0ZsYXRlRGVjb2RlIC9OIDMgL0ZpcnN0IDE1ID4+CnN0cmVhbQp9Tp/NQwtnR8aMIW8gd1azJ4a9rgf8Xsz0MxAGA1kpIROaxNGgY7MheuiHpsDiGm3CLgvGGOcAlc/pZLCSLcOOx0a5Lto3toLEw9LAXHmpa4h6dPwTvBJ1BXI65hKxY5ofHWTNP2+B8M3UIiCq9n0s/y3kNavX3f47EZo3/bMiA3O81gLZYIRnzOTkjSRaVnHZh06ptaZZVGdIW4MPnN0hRSpQGDAyYEMnMgMeEhL9E3fcFyL1UWdhV1zs/YJfjj5lbmRzdHJlYW0KZW5kb2JqCjYgMCBvYmoKPDwgL0xlbmd0aCA4MCAvRmlsdGVyIC9GbGF0ZURlY29kZSA+PgpzdHJlYW0KlbFJdlb/1wpYzdsutwZ+Qt5Sq7NpggPdq4z8TmOWRNMLJoORU351Tr/NbEFnIRc+vmHfUAhIeE2Ih9qCMYPvwU9WWmbn5EgijAlTMXqf4NNlbmRzdHJlYW0KZW5kb2JqCjcgMCBvYmoKPDwgL0NGIDw8IC9TdGRDRiA8PCAvQXV0aEV2ZW50IC9Eb2NPcGVuIC9DRk0gL0FFU1YzIC9MZW5ndGggMzIgPj4gPj4gL0ZpbHRlciAvU3RhbmRhcmQgL0xlbmd0aCAyNTYgL08gPDJlYmM5ODZjMTdmZWVhYjkxZGZkMzEzNzBhN2UzZjc5ZjI4MmQyNTA3NWUxZDQ3OWE5M2U3MDQxMmQxY2E0NmM1MDUyYzQ4YTYzODNlNGQ2NWM4YTFjMjdjNDk1OTRiNT4gL09FIDwzNzA3OTk2ZTA1NmNjMTA4MTEyNDNkNTczMjUwNmFkZTdmZGU4N2M4NzczZTkxMjYxYjU5NTE0YWZhYmZlYjFjPiAvUCAtMTMyNCAvUGVybXMgPGEzNTcyMWU4ZjZlMWE5ZDJiNmRiNzU1YTdhZGM4YjE5PiAvUiA2IC9TdG1GIC9TdGRDRiAvU3RyRiAvU3RkQ0YgL1UgPGQxYzI3YjliNGYyNGVlZGVlZGQ3OWQ2MmViZTFjNWQ0ZmI0YzE0NTdmOGM3Y2JhMDYwMzBmY2YzYmU5OTU0OGQwMzhiMGQyNDZlYTU2M2IxNGViYmE1Njk2MGRiYjUzYz4gL1VFIDw5ODQyNTBiZGFkNDg2Y2U4MzdhN2VkZTEyMWM1NTI0ZmRhNmI4ZmUzNGVlNmE0ZmE4MjA1MzZmZDkxNWM2ZmE3PiAvViA1ID4+CmVuZG9iago4IDAgb2JqCjw8IC9UeXBlIC9YUmVmIC9MZW5ndGggNDIgL0ZpbHRlciAvRmxhdGVEZWNvZGUgL0RlY29kZVBhcm1zIDw8IC9Db2x1bW5zIDQgL1ByZWRpY3RvciAxMiA+PiAvVyBbIDEgMiAxIF0gL1Jvb3QgMSAwIFIgL1NpemUgOSAvSUQgWzxjMzc5Njc5OTBjZWQxOGExMGUzNjc5MjcwNjczNGQwNT48YzM3OTY3OTkwY2VkMThhMTBlMzY3OTI3MDY3MzRkMDU+XSAvRW5jcnlwdCA3IDAgUiA+PgpzdHJlYW0KeJxjYgACJkYGfgYmBoYDIJYxiMXACCH+M378x8TAOA0oxqTGAABKjQTHCmVuZHN0cmVhbQplbmRvYmoKc3RhcnR4cmVmCjExOTkKJSVFT0YK', 'base64')
export const CALQUE_PROTEGE = Buffer.from('JVBERi0xLjcKJb/3ov4KMSAwIG9iago8PCAvRXh0ZW5zaW9ucyA8PCAvQURCRSA8PCAvQmFzZVZlcnNpb24gLzEuNyAvRXh0ZW5zaW9uTGV2ZWwgOCA+PiA+PiAvT0NQcm9wZXJ0aWVzIDw8IC9EIDw8IC9PRkYgWyA1IDAgUiBdIC9PcmRlciBbIDUgMCBSIF0gPj4gL09DR3MgWyA1IDAgUiBdID4+IC9QYWdlcyAzIDAgUiAvVHlwZSAvQ2F0YWxvZyA+PgplbmRvYmoKMiAwIG9iago8PCAvVHlwZSAvT2JqU3RtIC9MZW5ndGggMTkyIC9GaWx0ZXIgL0ZsYXRlRGVjb2RlIC9OIDMgL0ZpcnN0IDE1ID4+CnN0cmVhbQpUyP4NrwcebaUSzBDYHeJfZ42MaDeshBAtBxEjkZD9rs+HmBLWOJgnVjPlq8/FUnQu5+PymVsZnuyVPY48UctdG29Y9m3vo+i4P+EjTL/kUKwDjC5DmmCrRzTJHnhxuCp+eqIZQzCYMrNa9N4f6mRkWRblLdt4KpKrFXEy1RFJlzRrhJOo3vsPjFVyZm4b1AF5gVS7S5cXoOK247iFIgsloMy20SNKydbmvzYf4SK4RDtriQbUdEXN7HJdyjlA4oxlbmRzdHJlYW0KZW5kb2JqCjYgMCBvYmoKPDwgL0xlbmd0aCA4MCAvRmlsdGVyIC9GbGF0ZURlY29kZSA+PgpzdHJlYW0KOMM3G0mkfHG9g4TWWZe7oSEquktkEKi7PUlUcifHp1BMtf2fuzE9EGkMyd00JCZUQL1aVFDbXrW3WxZjY39U0HMP1aAykVQl+PQ8gp7v3dllbmRzdHJlYW0KZW5kb2JqCjcgMCBvYmoKPDwgL0NGIDw8IC9TdGRDRiA8PCAvQXV0aEV2ZW50IC9Eb2NPcGVuIC9DRk0gL0FFU1YzIC9MZW5ndGggMzIgPj4gPj4gL0ZpbHRlciAvU3RhbmRhcmQgL0xlbmd0aCAyNTYgL08gPDFiN2UxOTYzNzU4ZTM4ZDk4MGVlOGI0NjQ0ZmEyNWQ4NTQ0MTdkZGY3NDFmZTliOTNmYzY1YTU5MTViZjk5NjYyOTJlZWViYzM1Y2M5MWQxMTAzYThjYjhkYjRjY2E1Yj4gL09FIDwwMjlkMjg0MzNiNDgzNTVmOTMyZTQwYWFkYjQ4MzAwYjcyZmM2MWM5YjM5MGM3ZWIxZWZhMWY5ZmY4YWQ0OTkxPiAvUCAtNCAvUGVybXMgPDJlZjUxZDZlNzkwYmFjNDEyM2YyYzBmYWNlMDJlMmFiPiAvUiA2IC9TdG1GIC9TdGRDRiAvU3RyRiAvU3RkQ0YgL1UgPDQ5OWQ5NTJkNDk3MDEwYjMyYzE5ZGY2ZjBhZTVhNDAyMTJlYTUyMWRhNzFhODA5OGU2ZTRiMTRhZWVjMmY0YTkzN2QyMjYzMmE5YzdiZjU2NTAxMTQxMTVhZDc0Y2VmMT4gL1VFIDxkYzY4ZDhhY2JhZDc2ZmNkZjE2YjRhMzM3ZDI4ZjlhNDlkNmYzZTJjNmZmMmFiN2Q1MDgxZWQyNzQyMmYzY2Q3PiAvViA1ID4+CmVuZG9iago4IDAgb2JqCjw8IC9UeXBlIC9YUmVmIC9MZW5ndGggNDIgL0ZpbHRlciAvRmxhdGVEZWNvZGUgL0RlY29kZVBhcm1zIDw8IC9Db2x1bW5zIDQgL1ByZWRpY3RvciAxMiA+PiAvVyBbIDEgMiAxIF0gL1Jvb3QgMSAwIFIgL1NpemUgOSAvSUQgWzxhNTg2MmZhODc5Mzc4OTFlMjcxODljMGJkOWRhNjkwNj48YTU4NjJmYTg3OTM3ODkxZTI3MTg5YzBiZDlkYTY5MDY+XSAvRW5jcnlwdCA3IDAgUiA+PgpzdHJlYW0KeJxjYgACJkYGfgYmBoYDIJYxiMXACCH+M378x8TAOA0oxqTMAABKhwTECmVuZHN0cmVhbQplbmRvYmoKc3RhcnR4cmVmCjExOTYKJSVFT0YK', 'base64')

const T = (taille) => ({ size: taille })
/** Un formulaire inventé : deux pages, des champs de chaque sorte. `demander` : le lecteur doit dessiner les réponses. */
export async function formulaire({ demander = false } = {}) {
  const doc = await PDFDocument.create(), page = doc.addPage([595.28, 841.89]), f = doc.getForm()
  page.drawText('Convention de stage (essai)', { x: 60, y: 770, ...T(18) })
  for (const [i, nom] of ['nom', 'entreprise'].entries()) { page.drawText(nom, { x: 60, y: 720 - i * 40, ...T(11) }); f.createTextField(nom).addToPage(page, { x: 200, y: 712 - i * 40, width: 300, height: 20, borderWidth: 0.5 }) }
  f.createCheckBox('accord').addToPage(page, { x: 200, y: 600, width: 16, height: 16 })
  const c = f.createRadioGroup('civilite')
  c.addOptionToPage('Mme', page, { x: 200, y: 560, width: 15, height: 15 })
  c.addOptionToPage('M.', page, { x: 280, y: 560, width: 15, height: 15 })
  const d = f.createDropdown('duree')
  d.addOptions(['6 semaines', '3 mois'])
  d.addToPage(page, { x: 200, y: 520, width: 140, height: 20 })
  doc.addPage([595.28, 841.89]).drawText('Page 2 de la convention', { x: 60, y: 770, ...T(12) })
  if (demander) doc.catalog.lookup(PDFName.of('AcroForm')).set(PDFName.of('NeedAppearances'), doc.context.obj(true))
  return Buffer.from(await doc.save())
}
/** Des pages d'une taille reconnaissable, avec un texte. */
export async function pages(textes, format = [595.28, 841.89]) {
  const doc = await PDFDocument.create()
  for (const quand of ['setCreationDate', 'setModificationDate']) doc[quand](new Date(1.8e12)) // le même texte, le même fichier, même une seconde plus tard
  for (const t of textes) doc.addPage(format).drawText(t, { x: 60, y: format[1] - 80, ...T(16) })
  return Buffer.from(await doc.save())
}

/** Un PDF tel qu'un autre programme le réimprime : chaque rectangle devient un tracé fermé, et ce qui y était caché s'en va. C'est ce que fait l'impression de GNOME. */
export async function reimprimer(octets) {
  const de = await PDFDocument.load(octets, { updateMetadata: false }), vers = await PDFDocument.create()
  for (const p of await vers.copyPages(de, de.getPageIndices())) {
    vers.addPage(p)
    const t = Buffer.from(contenuPage(p)).toString('latin1').replace(/(-?[\d.]+ -?[\d.]+) m\s+\1 l\s+/g, '')
      .replace(/(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) re\b/g, (_, ...n) => { const [x, y, l, h] = n.map(Number); return `${x} ${y} m ${x + l} ${y} l ${x + l} ${y + h} l ${x} ${y + h} l h` })
    for (const avant of p.node.Contents().asArray()) vers.context.delete(avant)
    p.node.set(PDFName.of('Contents'), vers.context.register(vers.context.flateStream(Buffer.from(t, 'latin1'))))
  }
  return vers.save()
}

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

/**
 * Un service d'impression pour de faux : `lp`, `lpstat` et `lpoptions` dans un dossier à mettre en tête du PATH. Rend aussi
 * `travaux()`, ce qui a été imprimé : [{ arguments, octets }].
 */
export function fausseImprimante() {
  const d = dossierJetable('imprimante'), poser = (nom, t) => writeFileSync(join(d, nom), `#!/bin/bash\n${t}\n`, { mode: 0o755 })
  poser('lpstat', 'case "$1" in -e) printf "Salon\\nBureau_2\\n";; -d) echo "system default destination: Salon";; -p) printf "printer Salon is idle.  enabled since Thu\\nprinter Bureau_2 disabled since Thu -\\n\\tPaused\\n";; esac')
  poser('lpoptions', 'if [ "$3" = -l ]; then if [ "$2" = Salon ]; then printf "PageSize/Media Size: *A4 Letter\\nColorModel/Output Mode: CMYGray KGray *RGB\\n"; else printf "Duplex/2-Sided Printing: *None DuplexNoTumble DuplexTumble\\nColorModel/Mode: *Gray\\n"; fi; elif [ "$2" = Salon ]; then echo "copies=1 printer-info=\'Imprimante d’essai\' printer-state=3"; else echo "copies=1 printer-state=5"; fi')
  poser('lp', `n=$(ls "${d}" | grep -c '^travail-.*pdf$'); printf '%s\\n' "$@" > "${d}/travail-$n.txt"; cat > "${d}/en-cours"; mv "${d}/en-cours" "${d}/travail-$n.pdf"; echo "request id is Salon-7 (1 file(s))"`)
  return { dossier: d, travaux: () => readdirSync(d).filter((x) => /^travail-\d+\.pdf$/.test(x)).sort().map((x) => ({ arguments: readFileSync(join(d, x.replace('.pdf', '.txt')), 'utf8').trimEnd().split('\n'), octets: readFileSync(join(d, x)) })) }
}

/**
 * Un faux `scanimage` : un scanner à plat, « Exemple 2100 », qui envoie une feuille un peu grise avec des lignes d'encre, jamais deux fois
 * la même. À mettre en tête du PATH. `regler({ souci, lent, coupe, absent })` : ce qu'il répond ensuite ; `demandes()` : ce qu'on lui a demandé.
 */
export function fauxScanner() {
  const d = dossierJetable('scanner'), reglages = join(d, 'reglages.json'), journal = join(d, 'demandes'), regler = (x = {}) => writeFileSync(reglages, JSON.stringify(x))
  regler()
  writeFileSync(join(d, 'package.json'), '{}') // sans lui, Node lirait ce programme comme ceux du dossier où l'on essaie
  writeFileSync(join(d, 'scanimage'), `#!${process.execPath}
const { appendFileSync, readFileSync, writeSync } = require('node:fs'), a = process.argv.slice(2), r = JSON.parse(readFileSync(${JSON.stringify(reglages)}, 'utf8'))
appendFileSync(${JSON.stringify(journal)}, JSON.stringify(a) + '\\n')
if (r.souci) { console.error('scanimage: ' + r.souci); process.exit(1) }
if (a[0] === '-f') { if (!r.absent) console.log('exemple:/usb/1\\tHewlett-Packard\\tExemple_2100_series\\tall-in-one'); process.exit(0) }
if (a.includes('-A')) { console.log('    --mode Lineart|Gray|Color [Color]\\n    --resolution 75|150|300|600dpi [75]\\n    -x 0..215.9mm [215.9]\\n    -y 0..297mm [297]'); process.exit(0) }
const de = (o) => a[a.indexOf(o) + 1], ppp = +de('--resolution'), l = Math.round(+de('-x') / 25.4 * ppp), h = Math.round(+de('-y') / 25.4 * ppp), c = de('--mode') === 'Color' ? 3 : 1, tout = r.coupe ? Math.round(h / 2) : h
const rang = readFileSync(${JSON.stringify(journal)}, 'utf8').split('\\n').length
const dors = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
writeSync(1, 'P' + (c === 3 ? 6 : 5) + '\\n# SANE data follows\\n' + l + ' ' + h + '\\n255\\n')
for (let y = 0; y < tout; y += 64) {
  const n = Math.min(64, tout - y), o = Buffer.alloc(l * c * n)
  for (let j = 0; j < n; j++) for (let x = 0; x < l; x++) {
    const mm = (y + j) / ppp * 25.4, mx = x / ppp * 25.4, encre = mm > 25 && mm < 200 && mm % 8 < 1.6 && mx > 22 && mx < (mm % 40 < 8 ? 80 + (rang * 7) % 100 : 188) && (mx * 7 | 0) % 11 < 8, tampon = mx > 140 && mx < 180 && mm > 220 && mm < 245 && ((mx + mm) % 4 < 0.8 || mx < 141 || mx > 179 || mm < 221 || mm > 244)
    const v = 226 + ((x * 13 + (y + j) * 7) % 7) - 3
    for (let k = 0; k < c; k++) o[(j * l + x) * c + k] = encre ? 45 : tampon ? (k === 0 ? 190 : 80) : v
  }
  for (let i = 0; i < o.length;) try { i += writeSync(1, o, i) } catch (e) { if (e.code !== 'EAGAIN') process.exit(1); dors(2) }
  if (r.lent) dors(r.lent)
}
`, { mode: 0o755 })
  return { dossier: d, regler, demandes: () => (existsSync(journal) ? readFileSync(journal, 'utf8').trim().split('\n').map((x) => JSON.parse(x)) : []) }
}
