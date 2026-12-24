import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { Serveur, VERSIONS, verifier } from '../connecteur/protocole.js'
import { outils } from '../connecteur/outils.js'
import { manifeste } from '../paquet/extension.mjs'
import { Candidatures } from '../principal/candidatures.js'
import { Bibliotheque } from '../principal/documents.js'
import { Dossier } from '../principal/dossier.js'
import { Fiche } from '../principal/fiche.js'
import { Pages } from '../principal/pages.js'
import { resume } from '../interface/outils/courriers/resume.js'
import { connecter } from './client.mjs'
import { FICHE, FICHES, courrier, cv, dossierJetable, page } from './exemples.mjs'

const ouverts = []
after(() => Promise.all(ouverts.map((c) => c.fermer())))

/** Un dossier Établi déjà rempli, et Claude relié. */
async function essai() {
  const d = new Dossier(dossierJetable()), b = new Bibliotheque(d, () => {}), c = new Candidatures(d)
  await new Fiche(d).ecrire(FICHE)
  await c.ecrire({ candidatures: FICHES() })
  await b.creer('courriers', { ...resume(courrier({ lieu: 'Villeurbanne' })), donnees: courrier({ lieu: 'Villeurbanne' }) })
  const claude = connecter({ dossier: d.racine })
  ouverts.push(claude)
  return { d, b, c, claude }
}

test('le protocole : se présenter, et ne répondre qu’aux questions', async () => {
  const claude = connecter({ dossier: dossierJetable() })
  ouverts.push(claude)
  const { result } = await claude.bonjour('2025-06-18')
  assert.equal(result.protocolVersion, '2025-06-18')
  assert.match(result.instructions, /N'inventez rien/)
  assert.equal((await claude.bonjour('1999-01-01')).result.protocolVersion, VERSIONS[0], 'une version inconnue : la nôtre')
  claude.envoyer('{"jsonrpc":"2.0","method":"notifications/initialized"}')
  claude.envoyer('pas du JSON')
  assert.deepEqual((await claude.demander('ping')).result, {})
  assert.equal((await claude.demander('resources/list')).error.code, -32601)
  assert.deepEqual(claude.recus.filter((m) => m.id === null).map((m) => m.error.code), [-32700])
  assert.equal(claude.recus.length, 5)
  const passage = JSON.parse(readFileSync(join(claude.config, 'claude.json')))
  assert.ok(Date.now() - new Date(passage.vu) < 60000, 'Établi peut dire que Claude est relié')
})

test('aucun outil ne supprime ni n’envoie, et chacun dit ce qu’il fait', async () => {
  const s = new Serveur({ nom: 'x', titre: 'x', version: '1', consignes: '', outils: outils() })
  const { tools } = (await s.recevoir({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result
  assert.equal(tools.length, 11)
  const connus = new Set(['type', 'properties', 'required', 'items', 'enum', 'minLength', 'maxLength', 'pattern', 'maxItems', 'description', 'additionalProperties'])
  const mots = (x) => { for (const k of Object.keys(x)) assert.ok(connus.has(k), `le schéma emploie « ${k} », que rien ne vérifie`); Object.values(x.properties ?? {}).forEach(mots); if (x.items) mots(x.items) }
  for (const t of tools) {
    assert.ok(!/suppr|effac|envoy|jeter/i.test(t.name), t.name)
    assert.ok(t.title && t.description.length > 40, t.name)
    assert.equal(t.annotations.readOnlyHint, /^(chercher|lire|lister)/.test(t.name), t.name)
    assert.equal(!!t.annotations.destructiveHint, t.name.startsWith('modifier'), t.name)
    mots(t.inputSchema)
  }
})

test('les arguments sont vérifiés, et l’erreur dit quoi corriger', () => {
  const s = outils().ecrire_courrier.entree
  assert.match(verifier(s, { objet: 'Stage' }), /Il manque « corps »/)
  assert.match(verifier(s, { objet: 'a', corps: 'b', destinataires: {} }), /« destinataires » n’existe pas.*destinataire/)
  assert.match(verifier(s, { objet: 'a', corps: 'b', date: 'demain' }), /AAAA-MM-JJ/)
  assert.match(verifier(s, { objet: 'a', corps: 3 }), /doit être un texte/)
  assert.equal(verifier(s, { objet: 'a', corps: 'b', pieces_jointes: ['CV'], destinataire: { nom: 'Madame X' } }), null)
})

test('un courrier part d’une candidature : adresse, expéditeur et formules sont là', async () => {
  const { b, d, claude } = await essai()
  const { resultats } = await claude.outil('chercher', { texte: 'fabrique rhone' })
  assert.deepEqual(resultats.map((r) => r.genre), ['candidature', 'courrier'])
  const r = await claude.outil('ecrire_courrier', { candidature: 'a', objet: 'Demande de stage', corps: 'Premier paragraphe.\n\nJe cherche un stage de [durée].', destinataire: { nom: 'Madame Jeanne DURAND' }, date: '2026-12-26' })
  assert.match(r.remarques.join(' '), /À compléter : \[durée\]/)
  assert.match(r.remarques.join(' '), /8 mots : une lettre de motivation en fait 250/)
  const doc = await b.lire(r.id), S = doc.donnees
  assert.deepEqual([doc.par, doc.candidature, doc.titre], ['claude', 'a', 'Fabrique du Rhône'])
  assert.deepEqual([S.exp_nom, S.lieu, S.dst_attn, S.dst_service, S.dst_cp, S.dst_ville], ['Camille MARTIN', 'Villeurbanne', 'Madame Jeanne DURAND', 'Directrice technique', '69100', 'Villeurbanne'])
  assert.deepEqual([S.appel_idx, S.pol_idx, S.pj, S.kind], [1, 9, ['Curriculum vitae'], 'candidature'])
  assert.ok(existsSync(d.chemin('Courriers', 'Lettre de motivation - Camille MARTIN - Fabrique du Rhône (2).json')))
  const lu = await claude.outil('lire_document', { id: r.id })
  assert.deepEqual([lu.appel, lu.candidature, lu.mots], ['Madame,', 'a', 8])
  assert.match(lu.politesse, /entretien et vous prie d’agréer, Madame,/)
  assert.deepEqual((await claude.outil('lire_candidature', { id: 'a' })).courriers.map((x) => x.id), [r.id])
})

test('une formule connue est reconnue, une autre est gardée telle quelle', async () => {
  const { b, claude } = await essai()
  const { id } = await claude.outil('ecrire_courrier', { objet: 'Question', corps: 'Bonjour à vous.', appel: 'madame la directrice', politesse: 'Veuillez agréer, Madame la Directrice, mes salutations distinguées.', destinataire: { organisme: 'Musée imaginaire', code_postal: '69001', ville: 'Lyon' } })
  let S = (await b.lire(id)).donnees
  assert.deepEqual([S.appel_idx, S.pol_idx, S.kind], [3, 1, 'courrier'])
  await claude.outil('modifier_courrier', { id, appel: 'Chère Jeanne', politesse: 'Bien à vous.' })
  S = (await b.lire(id)).donnees
  assert.deepEqual([S.appel_idx, S.appel_custom, S.pol_idx, S.pol_custom, S.corps], ['custom', 'Chère Jeanne,', 'custom', 'Bien à vous.', 'Bonjour à vous.'])
  const { remarques } = await claude.outil('modifier_courrier', { id, corps: 'Madame,\n\nVotre musée me plaît\nbeaucoup.' })
  assert.match(remarques.join(' '), /deux fois/)
  assert.match(remarques.join(' '), /coupe une phrase/)
})

test('avant chaque changement, la version d’avant est gardée, et on peut y revenir', async () => {
  const { b, d, claude } = await essai()
  const [{ id }] = await b.lister()
  await claude.outil('modifier_courrier', { id, corps: 'Tout autre chose.', destinataire: { organisme: 'Studio Vaise' } })
  await claude.outil('modifier_courrier', { id, objet: 'Autre objet' })
  assert.deepEqual(readdirSync(d.chemin('Courriers')), ['Lettre de motivation - Camille MARTIN - Studio Vaise.json'], 'le fichier suit le nom')
  const [l] = await b.lister()
  assert.deepEqual([l.par, l.copies, l.titre], ['claude', 2, 'Studio Vaise'])
  const v = await b.versions(id)
  assert.deepEqual(v.map((x) => x.nom), ['Avant une modification de Claude', 'Avant une modification de Claude'])
  await b.reprendre(id, v[1].copie)
  const doc = await b.lire(id)
  assert.match(doc.donnees.corps, /^Votre atelier répare/)
  assert.deepEqual([doc.par, doc.titre], [undefined, 'Fabrique du Rhône'], 'c’est la personne qui l’a décidé')
  await assert.rejects(b.reprendre(id, '../../fiche.json'), /plus dans l’historique/)
})

test('un CV s’adapte sans toucher au premier, ni à la mise en page', async () => {
  const { b, claude } = await essai()
  const depart = await b.creer('cv', { titre: 'Stage', nomFichier: 'CV_Camille_MARTIN_Stage', donnees: { nom: 'Stage', base: 'stage', cv: cv('stage', { density: 4, accent: '#0F5257', photo: { src: 'data:image/png;base64,AAAA', shape: 'round', zoom: 1, x: 50, y: 35 } }) } })
  const lu = await claude.outil('lire_document', { id: depart.id })
  assert.equal(lu.contenu.exp[0].poste, 'Vendeuse')
  assert.ok(!JSON.stringify(lu).includes('AAAA'), 'la photo ne part pas')
  const neuf = await claude.outil('creer_cv', { depuis: depart.id, nom: 'Stage réseaux', contenu: { ident: { titre: 'Technicienne réseaux' }, skills: [{ label: 'Réseaux', items: 'VLAN, routage' }] } })
  await claude.outil('modifier_cv', { id: neuf.id, contenu: { contact: { ville: 'Villeurbanne' }, exp: [{ poste: 'Vendeuse', org: 'Librairie des Brotteaux', hidden: true }] } })
  const { titre, donnees: { nom, cv: c } } = await b.lire(neuf.id)
  assert.deepEqual([titre, nom, c.ident.prenom, c.ident.titre, c.contact.ville, c.contact.email], ['Stage réseaux', 'Stage réseaux', 'Camille', 'Technicienne réseaux', 'Villeurbanne', 'camille@exemple.fr'])
  assert.deepEqual([c.density, c.accent, c.photo.src.length > 0, c.exp[0].hidden, c.exp[0].details], [4, '#0F5257', true, true, ''])
  assert.equal((await b.lire(depart.id)).donnees.cv.ident.titre, 'Technicienne en formation')
  await assert.rejects(claude.outil('modifier_courrier', { id: neuf.id, objet: 'x' }), /utilisez modifier_cv/)
})

test('le suivi : noter, corriger, ajouter, et une copie à chaque fois', async () => {
  const { c, d, claude } = await essai()
  const r = await claude.outil('noter_candidature', { id: 'a', type: 'reponse', texte: 'Entretien proposé par téléphone', date: '2026-12-24', prochaine: { date: '2027-01-12', texte: 'Entretien à 10h' } })
  assert.deepEqual([r.statut, r.statut_change, r.prochaine], ['En discussion', true, { date: '2027-01-12', texte: 'Entretien à 10h' }])
  await claude.outil('modifier_candidature', { id: 'a', changements: { destinataire: { nom: 'Madame Jeanne DURAND' }, tels: [{ num: '04 65 71 00 09' }] } })
  const a = (await c.lire()).candidatures.find((x) => x.id === 'a')
  assert.deepEqual([a.destinataire, a.tels, a.historique.length, a.notes], [{ nom: 'Madame Jeanne DURAND', fonction: 'Directrice technique' }, [{ num: '04 65 71 00 09', label: '' }], 2, ''])
  const n = await claude.outil('creer_candidature', { org: 'Fabrique du Rhône et Saône', statut: 'preparee' })
  assert.match(n.a_verifier, /« Fabrique du Rhône »/)
  const avant = readFileSync(c.chemin, 'utf8')
  await assert.rejects(claude.outil('creer_candidature', { org: 'studio vaise' }), /déjà dans le suivi, sous l’identifiant b/)
  await assert.rejects(claude.outil('noter_candidature', { id: 'zzz', type: 'note', texte: 'x' }), /Aucune fiche/)
  assert.equal(readFileSync(c.chemin, 'utf8'), avant, 'un refus ne change rien')
  assert.equal(readdirSync(d.chemin('.historique', 'candidatures')).filter((x) => x.startsWith('avant-claude-')).length, 3)
  const { chiffres, fiches } = await claude.outil('lister_candidatures', { groupe: 'a_faire' })
  assert.equal(chiffres.contactees, 3)
  assert.ok(fiches.every((f) => f.prochaine))
})

test('le reste du dossier est hors de portée', async () => {
  const { d, claude } = await essai()
  await new Pages(d, () => {}).ajouter(Buffer.from(page('Journal secret')), { nom: 'journal.html' })
  assert.match(await claude.outil('chercher', { texte: 'journal secret' }), /Rien ne correspond/)
  for (const id of ['../../fiche', 'fiche.json', '__proto__']) await assert.rejects(claude.outil('lire_document', { id }), /Aucun document/)
})

test('sans Établi déjà ouvert une fois, le connecteur dit quoi faire', async () => {
  const claude = connecter({ dossier: null })
  ouverts.push(claude)
  await assert.rejects(claude.outil('chercher'), /ouvrir l’application Établi une première fois/)
})

test('l’application et Claude écrivent en même temps : rien ne se perd', async () => {
  const { b, c, claude } = await essai()
  const n = 12
  await Promise.all(Array.from({ length: n }, (_, i) => [claude.outil('noter_candidature', { id: 'd', type: 'note', texte: `Claude ${i}` }), c.noterEnvoi('d', { texte: `Moi ${i}` })]).flat())
  assert.equal((await c.lire()).candidatures.find((x) => x.id === 'd').historique.length, 2 * n)
  // Une fenêtre a lu ce courrier ; Claude y écrit ; la fenêtre enregistre à son tour.
  const [{ id, modifie }] = await b.lister()
  await claude.outil('modifier_courrier', { id, objet: 'Objet de Claude' })
  const S = courrier({ corps: 'Texte de la fenêtre' }), { conflit } = await b.ecrire(id, { ...resume(S), donnees: S }, { vu: modifie })
  assert.deepEqual([conflit.donnees.objet, conflit.par], ['Objet de Claude', 'claude'])
  assert.equal((await b.lire(id)).donnees.objet, 'Objet de Claude', 'rien n’est écrasé')
  assert.equal((await b.ecrire(id, { ...resume(S), donnees: S }, { vu: conflit.modifie })).titre, 'Fabrique du Rhône')
  assert.deepEqual((await b.versions(id)).map((v) => v.nom), ['Écrite par Claude pendant que vous écriviez', 'Avant une modification de Claude'])
})

test('l’extension dit quel programme lancer', () => {
  const x = manifeste('2026.12.05.0900')
  assert.equal(x.version, '2026.12.5', 'une version comme npm les veut')
  assert.equal(x.server.mcp_config.command, '/usr/bin/etabli-connecteur')
  assert.deepEqual(x.tools.map((t) => t.name), Object.keys(outils()))
})

test('les PDF assemblés restent hors de portée : ni trouvés, ni lus, ni changés', async () => {
  const { b, claude } = await essai()
  const { id } = await b.creer('pdf', { titre: 'Dossier Fabrique du Rhône', sousTitre: '2 pages', candidature: 'a', donnees: { nom: 'Dossier', sources: [{ id: 's', cle: 'c'.repeat(64), nom: 'Carte d’identité.pdf', pages: 1, texte: 'IDFRA MARTIN CAMILLE' }], pages: [{ id: 'p', s: 's', n: 0, tour: 0 }], champs: { s: { 1: { value: 'une réponse' } } }, poses: [] } })
  for (const texte of ['carte', 'idfra', 'dossier']) assert.ok(!JSON.stringify(await claude.outil('chercher', { texte })).includes(id), texte)
  assert.ok(!JSON.stringify(await claude.outil('chercher', {})).includes('Dossier'))
  assert.ok(!JSON.stringify(await claude.outil('lire_candidature', { id: 'a' })).includes(id))
  for (const [outil, plus] of [['lire_document', {}], ['modifier_courrier', { objet: 'x' }], ['modifier_cv', { contenu: { profil: 'x' } }]]) await assert.rejects(claude.outil(outil, { id, ...plus }), /hors de portée/)
  assert.ok(!JSON.stringify(await claude.outil('chercher', { texte: 'camille' })).includes('IDFRA'))
})
