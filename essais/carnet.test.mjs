import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleContact, contactPropre, depuisCourrier, depuisFichier, enFichier, enVcf, hote, lireExport, lireTableau, lireVcf, nomContact, pourCourrier, secretPropre, texteContact, tirerMotDePasse } from '../interface/coffre/carnet.js'
import { courrier } from './exemples.mjs'

const JEANNE = { civilite: 'Madame', prenom: 'Jeanne', nom: 'DURAND', org: 'Fabrique du Rhône ; Lyon, et ailleurs', fonction: 'Directrice technique', tels: [{ num: '06 39 98 00 02', genre: 'mobile' }], mails: [{ adr: 'jeanne@exemple.fr', genre: 'travail' }], adresses: [{ rue: '3 quai de l’Atelier\nBâtiment B', cp: '69100', ville: 'Villeurbanne', pays: '', genre: 'travail' }], site: 'https://exemple.fr', anniversaire: '1980-05-03', note: 'Une ligne\\ et une autre\nsur deux lignes, assez longue pour que la carte de visite doive la replier au moins une fois : é à ü' }

test('un contact ne garde que ce qu’il doit, propre et borné', () => {
  assert.equal(contactPropre('x'), null)
  assert.deepEqual(contactPropre({ nom: ' A\u0000B ', tels: [{ num: '' }, null, { num: '1', genre: 'inventé' }], intrus: 1, anniversaire: 'hier', adresses: [{ pays: '' }] }), { nom: 'A B', tels: [{ num: '1', genre: '' }] })
  assert.deepEqual([nomContact({ prenom: 'Jeanne', nom: 'DURAND', org: 'X' }), nomContact({ org: 'Mairie' }), nomContact({ mails: [{ adr: 'a@exemple.fr' }] }), nomContact({})], ['Jeanne DURAND', 'Mairie', 'a@exemple.fr', 'Sans nom'])
  assert.deepEqual([{ prenom: 'Zoé', nom: 'Abel' }, { org: 'Éditions' }, { prenom: 'Ève' }].map(cleContact), ['abel zoe', 'editions', 'eve'])
  assert.ok(['durand', '0639980002', '69100', 'villeurbanne'].every((x) => texteContact(contactPropre(JEANNE)).includes(x)), 'un numéro se cherche avec ou sans espaces')
})

test('une carte de visite se relit telle qu’elle a été écrite, et ses lignes ne dépassent pas', () => {
  const c = contactPropre(JEANNE), t = enVcf(c, 'Travail')
  assert.ok(t.startsWith('BEGIN:VCARD\r\nVERSION:3.0\r\nN:DURAND;Jeanne;;Madame;\r\n') && t.endsWith('\r\nEND:VCARD\r\n'))
  assert.ok(t.split('\r\n').every((l) => Buffer.byteLength(l) <= 75), 'des lignes de 75 octets au plus')
  assert.deepEqual(lireVcf(t), [{ contact: c, groupe: 'Travail' }])
  assert.deepEqual(lireVcf(enVcf({ org: 'Mairie' })), [{ contact: { org: 'Mairie' }, groupe: '' }])
})

test('les cartes de Google, d’un téléphone ancien et d’un iPhone se lisent', () => {
  const l = lireVcf(['BEGIN:VCARD', 'VERSION:3.0', 'FN:Camille Martin', 'N:Martin;Camille;Anne;Mme;', 'item1.EMAIL;TYPE=INTERNET:camille@exemple.fr', 'item1.X-ABLabel:', 'TEL;TYPE=CELL:+33 6 39 98 00 03', 'ADR;TYPE=HOME:;Appartement 3;12 rue de l\\, Exemple;Lyon;;69000;France', 'BDAY:--0503', 'CATEGORIES:* myContacts,Famille', 'PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQ', ' SkZJRgABAQ', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:2.1', 'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:D=C3=A9sir=C3=A9;Zo=C3=A9;;;', 'NOTE;ENCODING=QUOTED-PRINTABLE;CHARSET=UTF-8:Une note =C3=A9crite sur =', 'deux lignes', 'TEL;HOME:04 65 71 00 03', 'END:VCARD', 'BEGIN:VCARD', 'FN:Garage Exemple', 'ORG:Garage Exemple', 'END:VCARD', 'BEGIN:VCARD', 'FN:Paul Petit', 'END:VCARD', 'BEGIN:VCARD', 'END:VCARD', 'n’importe quoi'].join('\r\n'))
  assert.deepEqual(l, [
    { contact: { civilite: 'Madame', prenom: 'Camille Anne', nom: 'Martin', tels: [{ num: '+33 6 39 98 00 03', genre: 'mobile' }], mails: [{ adr: 'camille@exemple.fr', genre: '' }], adresses: [{ rue: 'Appartement 3\n12 rue de l, Exemple', cp: '69000', ville: 'Lyon', pays: 'France', genre: 'domicile' }], anniversaire: '--05-03' }, groupe: 'Famille', joint: true },
    { contact: { prenom: 'Zoé', nom: 'Désiré', tels: [{ num: '04 65 71 00 03', genre: 'domicile' }], note: 'Une note écrite sur deux lignes' }, groupe: '' },
    { contact: { org: 'Garage Exemple' }, groupe: '' }, { contact: { prenom: 'Paul', nom: 'Petit' }, groupe: '' },
  ])
})

test('ce qui n’a pas de case va dans la note, et rien ne part sans qu’on le sache', () => {
  const carte = (...l) => lireVcf(['BEGIN:VCARD', 'VERSION:3.0', ...l, 'END:VCARD'].join('\r\n'))[0]
  const { contact: c, ...x } = carte('N:Durand;Jeanne;;Prof.;Jr', 'FN:Maman', 'NICKNAME:Jo', 'TITLE:Directrice', 'ROLE:Achats', 'URL:https://a.exemple', 'URL:https://b.exemple', 'NOTE:un', 'NOTE:deux', 'ADR:;;1 rue A;Lyon;Rhône;69001;', 'BDAY:au printemps', 'CATEGORIES:Famille,Lyon,Chorale', 'IMPP:xmpp:jo@exemple.fr', 'item1.X-ABDATE:2020-01-01', 'item1.X-ABLabel:Rencontre', 'X-ANDROID-CUSTOM:vnd.android.cursor.item/relation;Paul;1;;;;', 'PRODID:-//x', 'UID:1', 'X-CHOSE:valeur')
  assert.deepEqual([c.fonction, c.site, c.adresses[0].ville, x], ['Directrice', 'https://a.exemple', 'Lyon', { groupe: 'Famille' }])
  assert.deepEqual(c.note.split('\n'), ['un', 'deux', 'Titre : Prof.', 'Suffixe : Jr', 'Surnom : Jo', 'Autre site : https://b.exemple', 'Région : Rhône', 'Naissance : au printemps', 'Autres groupes : Lyon, Chorale', 'Messagerie : xmpp:jo@exemple.fr', 'Date : 2020-01-01', 'Proche : Paul', 'chose : valeur', 'Affiché : Maman', 'Rôle : Achats'])
  const beaucoup = carte('FN:Standard', ...Array.from({ length: 15 }, (_, i) => `TEL:06 39 98 00 ${10 + i}`))
  assert.deepEqual([beaucoup.contact.tels.length, beaucoup.contact.note], [12, 'Téléphone : 06 39 98 00 22\nTéléphone : 06 39 98 00 23\nTéléphone : 06 39 98 00 24'])
  assert.equal(carte('FN:Long', `NOTE:${'x'.repeat(9000)}`).coupe, true)
  // Seulement un numéro, ou un e-mail : ce n'est pas un nom, et la carte se relit telle quelle.
  for (const seul of [{ tels: [{ num: '06 39 98 00 02', genre: '' }] }, { mails: [{ adr: 'a@exemple.fr', genre: '' }] }]) assert.deepEqual(lireVcf(enVcf(seul)), [{ contact: seul, groupe: '' }])
  // Une grosse photo, repliée en milliers de lignes, ne prend pas une minute.
  const debut = performance.now(), photo = Array.from({ length: 60000 }, () => ` ${'A'.repeat(74)}`)
  assert.equal(carte('FN:Paul Petit', 'PHOTO;ENCODING=b;TYPE=JPEG:/9j/', ...photo).joint, true)
  assert.ok(performance.now() - debut < 2000, `${Math.round(performance.now() - debut)} ms`)
})

test('un contact remplit un courrier ; et le destinataire d’un courrier devient un contact', () => {
  const S = courrier(), c = depuisCourrier(S)
  assert.deepEqual(c, { civilite: 'Madame', prenom: 'Jeanne', nom: 'DURAND', org: 'Fabrique du Rhône', fonction: 'Directrice technique', adresses: [{ rue: '3 quai de l’Atelier', cp: '69100', ville: 'Villeurbanne', pays: '', genre: '' }] })
  const r = pourCourrier(c)
  assert.deepEqual(r, Object.fromEntries(['dst_org', 'dst_service', 'dst_attn', 'dst_adresse', 'dst_cp', 'dst_ville'].map((k) => [k, S[k]])))
  assert.deepEqual(pourCourrier({ org: 'Mairie', adresses: [{ rue: 'Grand-Place', cp: '1000', ville: 'Bruxelles', pays: 'Belgique' }] }), { dst_org: 'Mairie', dst_service: '', dst_attn: '', dst_adresse: 'Grand-Place', dst_cp: '1000', dst_ville: 'Bruxelles, Belgique' })
  assert.deepEqual(depuisCourrier({ dst_attn: 'Paul de La Tour' }), { prenom: 'Paul de La', nom: 'Tour' })
  assert.deepEqual(depuisCourrier({ dst_attn: 'M. Paul DE LA TOUR' }), { civilite: 'Monsieur', prenom: 'Paul', nom: 'DE LA TOUR' })
  assert.deepEqual(depuisCourrier({ dst_org: 'Mairie' }), { org: 'Mairie' })
})

test('les exports de Chrome, Firefox, Bitwarden, KeePassXC et Proton Pass se lisent ; une ligne sans mot de passe est comptée', () => {
  const chrome = lireExport('\uFEFFname,url,username,password,note\r\nexemple.fr,https://www.exemple.fr/connexion,camille,"a,b""c",\r\n,https://autre.exemple,,x,"deux\nlignes"\r\n')
  assert.deepEqual(chrome, { sans: 0, liste: [{ nom: 'exemple.fr', adresse: 'https://www.exemple.fr/connexion', identifiant: 'camille', motdepasse: 'a,b"c', note: '', groupe: '' }, { nom: 'autre.exemple', adresse: 'https://autre.exemple', identifiant: '', motdepasse: 'x', note: 'deux\nlignes', groupe: '' }] })
  const bitwarden = lireExport('folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\nBanque,,login,Ma banque,note,,0,"https://banque.exemple,https://b2.exemple",c@exemple.fr, espace ,otpauth://totp/x?secret=ABC\n,,note,Une note,texte,,0,,,,')
  assert.deepEqual([bitwarden.sans, bitwarden.liste], [0, [{ nom: 'Ma banque', adresse: 'https://banque.exemple', identifiant: 'c@exemple.fr', motdepasse: ' espace ', note: 'note\nAutre adresse : https://b2.exemple\nCode à usage unique : otpauth://totp/x?secret=ABC', groupe: 'Banque' }, { nom: 'Une note', adresse: '', identifiant: '', motdepasse: '', note: 'texte', groupe: '' }]])
  const proton = lireExport('type,name,url,email,username,password,note,totp,createTime,modifyTime,vault\nlogin,Site,https://site.exemple,c@exemple.fr,cam,p,,,1,2,Perso')
  assert.deepEqual([proton.liste[0].identifiant, proton.liste[0].note], ['cam', 'E-mail : c@exemple.fr'])
  assert.equal(lireExport('"Group";"Title";"Username";"Password";"URL";"Notes"\n"Racine/Jeux";"Jeu";"u";"p";"";""').liste[0].groupe, 'Jeux')
  // Une virgule dans une adresse, un dossier dans un autre, une colonne inconnue, une ligne vide.
  const autre = lireExport('name,url,username,password,folder,Couleur\nCartes,"https://a.exemple/x,y?z=1,2",u,p,Travail/Clients,bleu\nVide,,,,,')
  assert.deepEqual(autre, { sans: 1, liste: [{ nom: 'Cartes', adresse: 'https://a.exemple/x,y?z=1,2', identifiant: 'u', motdepasse: 'p', note: 'Couleur : bleu', groupe: 'Travail/Clients' }] })
  assert.throws(() => lireExport('a,b\n1,2'), /password/)
  assert.deepEqual(lireTableau('a\tb\n"c\td"\te\n\n'), [['a', 'b'], ['c\td', 'e']])
})

test('un mot de passe se tire au hasard, avec de tout, et son fichier se lit sans Établi', () => {
  for (let i = 0; i < 200; i++) { const m = tirerMotDePasse(16); assert.ok(m.length === 16 && /[a-z]/.test(m) && /[A-Z]/.test(m) && /\d/.test(m) && /[!#$%&*+\-=?@_]/.test(m) && !/[0O1lI]/.test(m), m) }
  assert.match(tirerMotDePasse(12, { signes: false }), /^[a-zA-Z2-9]{12}$/)
  assert.deepEqual([tirerMotDePasse(3).length, tirerMotDePasse(500).length, new Set(Array.from({ length: 100 }, () => tirerMotDePasse())).size], [8, 64, 100])
  const f = enFichier({ nom: 'Site', identifiant: 'c', motdepasse: 'é"\\\n', adresse: 'x', note: 'n', avant: [{ motdepasse: 'vieux', jusque: '2026-12-01T00:00:00.000Z' }] })
  assert.equal(JSON.parse(f).motdepasse, 'é"\\\n')
  assert.deepEqual(depuisFichier(f), { motdepasse: 'é"\\\n', note: 'n', avant: [{ motdepasse: 'vieux', jusque: '2026-12-01T00:00:00.000Z' }] })
  assert.deepEqual(secretPropre({ identifiant: ' c ', adresse: 'https://a .fr', motdepasse: 'secret', trace: 'x' }), { identifiant: 'c', adresse: 'https://a.fr' }, 'la liste ne retient jamais le mot de passe')
  assert.deepEqual(['https://www.exemple.fr/a', 'exemple.fr', 'android://com.exemple/', 'pas une adresse'].map(hote), ['exemple.fr', 'exemple.fr', 'com.exemple', ''])
})
