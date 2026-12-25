// Tout ce que l'interface peut demander, et rien de plus.

import { app, clipboard, dialog, ipcMain, nativeTheme, net, shell } from 'electron'
import { existsSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { basename, dirname, join, sep } from 'node:path'
import { Candidatures } from './candidatures.js'
import { ecrireFichier, ecrireJSON, lireJSON } from './dossier.js'
import { valider } from '../interface/accueil/disposition.js'
import { EXTENSION, ajouterAClaude, etatClaude } from './claude.js'
import { imprimer, ouvrirDehors } from './fenetres.js'
import { analyser, ouvrir } from './import.js'
import { dejaLa, importer } from './importer.js'
import { derniereVersion, plusRecente } from './maj.js'
import { aujourdhui, versCSV } from '../interface/outils/candidatures/modele.js'

const FILTRES = {
  tout: [{ name: 'Outils, exports et PDF', extensions: ['html', 'htm', 'json', 'pdf', 'zip'] }],
  html: [{ name: 'Pages HTML', extensions: ['html', 'htm'] }],
}

/** Ce que l'assemblage PDF sait ouvrir. */
export const POUR_PDF = /\.(pdf|jpe?g|png|webp)$/i
const enOctets = (x) => { if (!(x instanceof Uint8Array) || !x.length) throw new Error('Ce fichier est vide.'); return Buffer.from(x.buffer, x.byteOffset, x.byteLength) }

export function brancherActions({ dossier, bibliotheque, candidatures, rangement, fiche, pages, reglages, fenetres, coffre, sauvegardes, version, jeter }) {
  const services = { dossier, bibliotheque, candidatures, fiche, pages }
  const change = (quoi, e) => fenetres.diffuser(quoi, null, e?.sender.id)
  const fenetreDe = (e) => fenetres.toutes().find((f) => f.webContents === e.sender)
  const montrer = (chemin) => { shell.showItemInFolder(chemin) }
  const lancer = async (chemin) => { const erreur = await shell.openPath(chemin); if (erreur) throw new Error('Aucune application n’ouvre ce fichier.') }
  const choisir = async (e, options) => {
    const r = await dialog.showOpenDialog(fenetreDe(e), options)
    return r.canceled ? [] : r.filePaths
  }
  /** Un chemin donné par l'interface : toujours dans le dossier Établi. */
  const dansDossier = (relatif) => {
    const chemin = dossier.chemin(String(relatif))
    if (!chemin.startsWith(dossier.chemin('Fichiers') + sep)) throw new Error('Ce fichier n’est pas dans le dossier Établi.')
    return chemin
  }

  /** Un numéro de version de restic, et rien d'autre : il finit sur une ligne de commande. */
  const versionSure = (v) => { if (!/^[0-9a-f]{8,64}$/.test(v ?? '')) throw new Error('Cette version n’existe pas.'); return v }

  let analyse = [] // la dernière analyse d'import : ses lignes, avec leur contenu
  const presenter = async (fichiers, { recherche = false } = {}) => {
    const lignes = analyser(fichiers, { connus: await dejaLa(services) })
    if (recherche) for (const l of lignes) if (l.type === 'page') l.coche = false
    analyse = recherche ? lignes.filter((l) => l.type !== 'inconnu') : lignes
    const accueil = app.getPath('home')
    return analyse.map((l, i) => ({
      i, type: l.type, etat: l.etat, coche: !!l.coche, nom: l.nom, detail: l.detail ?? '', raison: l.raison ?? '', titre: l.titre ?? '',
      chemin: l.chemin.replace(accueil, '~'), date: l.date?.toISOString() ?? null,
    }))
  }

  /** Le PDF d'un document, à donner avec sa propre référence : le coffre s'ouvre, et le propose. Rien de ce qu'il contient ne revient ici. */
  const proposerExemplaire = async (id, { neuf = false } = {}) => {
    const doc = await bibliotheque.lire(id), chemin = await bibliotheque.pdf(id)
    // Un courrier changé depuis dirait un destinataire, et son PDF un autre.
    if (!neuf && !await bibliotheque.pdfAJour(id)) throw new Error('Ce document a changé depuis son dernier PDF. Ouvrez-le, enregistrez-le de nouveau en PDF, puis faites-en un exemplaire.')
    const org = doc.candidature ? (await candidatures.lire()).candidatures.find((c) => c.id === doc.candidature)?.org : ''
    coffre.proposer({ nom: basename(chemin), chemin, octets: await readFile(chemin), pour: (doc.outil === 'courriers' && (doc.donnees?.dst_org || doc.donnees?.dst_attn)) || org || '' })
  }

  const actions = {
    // ---------- les documents ----------
    'documents.lister': () => bibliotheque.lister(),
    'documents.lire': (e, id) => bibliotheque.lire(id),
    'documents.ouvrir': (e, outil, params = {}) => { fenetres.ouvrirDocument(outil, params) },
    'documents.creer': async (e, outil, champs) => {
      const doc = await bibliotheque.creer(outil, champs)
      fenetres.adopter(e.sender, doc.id)
      change('documents')
      return { id: doc.id, modifie: doc.modifie }
    },
    'documents.ecrire': async (e, id, champs, vu) => { const r = await bibliotheque.ecrire(id, champs, { vu }); change('documents', e); return r },
    'documents.dupliquer': async (e, id, titre) => { const doc = await bibliotheque.dupliquer(id, titre); change('documents'); return { id: doc.id, outil: doc.outil } },
    'documents.supprimer': async (e, id) => {
      const f = fenetres.documents.get(id)
      if (f && !f.isDestroyed()) f.destroy()
      await bibliotheque.supprimer(id)
      change('documents')
    },
    // La fenêtre telle qu'elle s'imprime ; ou `faits`, le PDF que l'outil a assemblé lui-même. `suivi` : en faire aussi un exemplaire.
    'documents.pdf': async (e, id, nom, donnees, { faits = null, suivi = false } = {}) => {
      const octets = faits ? enOctets(faits) : await e.sender.printToPDF({ preferCSSPageSize: true, printBackground: true })
      const r = await bibliotheque.ajouterPdf(id, octets, nom, donnees)
      change('documents')
      if (suivi) await proposerExemplaire(id, { neuf: true })
      return { nom: r.nom, taille: r.taille }
    },
    'documents.ouvrirPdf': async (e, id, rang) => lancer(await bibliotheque.pdf(id, rang)),
    'documents.montrer': async (e, id) => {
      const pdf = await bibliotheque.pdf(id).catch(() => null)
      montrer(pdf ?? await bibliotheque.chemin(id))
    },
    'documents.versions': (e, id) => bibliotheque.versions(id),
    'documents.reprendre': async (e, id, quoi) => { const donnees = await bibliotheque.reprendre(id, quoi); change('documents'); return donnees },
    'documents.carnet': async () => Candidatures.carnet(await candidatures.lire(), (await bibliotheque.lister()).filter((d) => d.outil === 'courriers')),

    // ---------- les dossiers où ils se rangent ----------
    'dossiers.lire': () => rangement.lire(),
    'dossiers.ranger': async (e, entrees) => { const avant = await rangement.ranger(entrees); change('dossiers'); return avant },

    // ---------- les assemblages PDF ----------
    'pdf.ouvrir': (e, chemins) => { fenetres.ouvrirPdf(chemins.map(String).filter((c) => POUR_PDF.test(c))) },
    'pdf.recus': async (e) => {
      const f = fenetreDe(e), chemins = f?.recus ?? []
      if (f) f.recus = []
      return Promise.all(chemins.map(async (c) => ({ nom: basename(c), octets: await readFile(c) })))
    },
    /** Un assemblage de plus, à ouvrir dans sa propre fenêtre : celle-ci garde le sien. */
    'pdf.creer': async (e, champs) => { const doc = await bibliotheque.creer('pdf', champs); change('documents'); return { id: doc.id } },
    'pdf.garder': (e, octets) => bibliotheque.sources.garder(enOctets(octets)),
    'pdf.source': (e, cle) => bibliotheque.sources.lire(String(cle)),
    // Ce qui est posé sur les pages, sans rien d'autre : ni fond, ni couleur de l'interface.
    'pdf.couches': (e) => e.sender.printToPDF({ preferCSSPageSize: true, printBackground: false }),
    /** Tout ce qui, dans Établi, peut entrer dans un PDF : les documents qui ont le leur, les fichiers joints, les fichiers. */
    'pdf.disponibles': async (e, moi) => {
      const [docs, etat] = await Promise.all([bibliotheque.lister(), candidatures.lire()])
      const orgs = new Map(etat.candidatures.map((c) => [c.id, c.org]))
      return [
        ...docs.filter((d) => d.id !== moi).map((d) => ({ quoi: 'document', id: d.id, genre: d.outil, nom: d.titre, detail: d.sousTitre, candidature: d.candidature ?? '', org: orgs.get(d.candidature) ?? '', date: d.pdf?.date ?? '', modifie: d.modifie, perime: !!d.pdf && d.modifie > d.pdf.date })),
        ...etat.candidatures.flatMap((c) => c.fichiers.filter((f) => POUR_PDF.test(f.nom)).map((f) => ({ quoi: 'joint', id: f.chemin, genre: 'joint', nom: f.nom, detail: '', candidature: c.id, org: c.org, date: f.date ?? '' }))),
        ...(await actions['fichiers.lister']()).filter((f) => POUR_PDF.test(f.nom)).map((f) => ({ quoi: 'fichier', id: f.relatif, genre: 'fichier', nom: f.nom, detail: f.groupe, candidature: '', org: '', date: f.date })),
      ]
    },
    'pdf.prendre': async (e, { quoi, id, candidature }) => {
      const chemin = quoi === 'document' ? await bibliotheque.pdf(id) : quoi === 'joint' ? await candidatures.fichier(candidature, id) : dansDossier(join('Fichiers', String(id)))
      const d = quoi === 'document' && (await bibliotheque.lister()).find((x) => x.id === id)
      return { nom: basename(chemin), octets: await readFile(chemin), ...(d ? { de: { document: id, titre: d.titre, date: d.pdf.date } } : {}) }
    },

    // ---------- les candidatures ----------
    'candidatures.lire': () => candidatures.lire(),
    'candidatures.ecrire': async (e, etat, vu) => {
      const r = await candidatures.remplacer(etat, vu)
      if (!r.conflit) change('candidatures', e)
      return r
    },
    'candidatures.noterEnvoi': async (e, id, texte) => { const r = await candidatures.noterEnvoi(id, { texte }); change('candidatures'); return r },
    'candidatures.joindre': async (e, id) => {
      const chemins = await choisir(e, { title: 'Joindre des fichiers', properties: ['openFile', 'multiSelections'] })
      if (!chemins.length) return null
      const r = await candidatures.joindre(id, chemins.map((c) => ({ nom: basename(c), contenu: c })))
      change('candidatures', e)
      return r
    },
    'candidatures.ouvrirFichier': async (e, id, chemin) => lancer(await candidatures.fichier(id, chemin)),
    'candidatures.montrerFichier': async (e, id, chemin) => montrer(await candidatures.fichier(id, chemin)),
    'candidatures.exporter': async (e, format) => {
      const etat = await candidatures.lire()
      const contenu = format === 'csv' ? versCSV(etat.candidatures) : JSON.stringify(etat, null, 1)
      const chemin = pages.placePourFichier('Candidatures', `suivi-candidatures-${aujourdhui()}`, `.${format === 'csv' ? 'csv' : 'json'}`)
      await ecrireFichier(chemin, contenu)
      change('fichiers')
      return { nom: basename(chemin), relatif: join('Candidatures', basename(chemin)) }
    },
    'candidatures.pdf': async (e) => {
      const octets = await e.sender.printToPDF({ preferCSSPageSize: true, printBackground: true })
      const chemin = pages.placePourFichier('Candidatures', `Suivi des candidatures ${aujourdhui()}`, '.pdf')
      await ecrireFichier(chemin, octets)
      change('fichiers')
      return { nom: basename(chemin), relatif: join('Candidatures', basename(chemin)) }
    },

    // ---------- l'accueil ----------
    /** Ce qu'il montre, dans l'ordre : [{ id, large }], ou null pour tout (disposition.js). */
    'accueil.lire': async () => valider((await lireJSON(dossier.chemin('accueil.json')).catch(() => null))?.elements),
    'accueil.ecrire': async (e, elements) => {
      const propre = valider(elements)
      await ecrireJSON(dossier.chemin('accueil.json'), { elements: propre })
      return propre
    },

    // ---------- le coffre : l'ouvrir, savoir s'il l'est ; rien de ce qu'il contient ne passe ici ----------
    'coffre.etat': () => coffre.etat(),
    'coffre.ouvrir': () => { coffre.ouvrir() },
    'coffre.verrouiller': () => coffre.verrouiller(),
    'coffre.exemplaire': (e, id) => proposerExemplaire(id),

    // ---------- les sauvegardes ----------
    'sauvegardes.etat': () => sauvegardes.etat(),
    'sauvegardes.bref': () => sauvegardes.bref(),
    'sauvegardes.commencer': (e, mots) => sauvegardes.commencer(mots || null),
    'sauvegardes.maintenant': (e, { seulement = null, essayer = false } = {}) => sauvegardes.maintenant({ seulement, essayer }),
    'sauvegardes.suspendre': (e, oui) => sauvegardes.suspendre(oui),
    'sauvegardes.retirer': (e, id) => sauvegardes.retirer(String(id)),
    'sauvegardes.recommencer': (e, id) => sauvegardes.recommencer(String(id)),
    'sauvegardes.admettreVide': () => sauvegardes.admettreVide(),
    'sauvegardes.disque': async (e) => {
      const branches = [`/run/media/${userInfo().username}`, `/media/${userInfo().username}`].find((d) => existsSync(d))
      const [chemin] = await choisir(e, { title: 'Où sauvegarder', buttonLabel: 'Sauvegarder ici', defaultPath: branches ?? '/', properties: ['openDirectory', 'createDirectory'] })
      return chemin ? sauvegardes.ajouterDisque(chemin) : null
    },
    'sauvegardes.serveur.preparer': () => sauvegardes.preparerServeur(),
    'sauvegardes.serveur.lire': (e, ligne) => sauvegardes.lireServeur(ligne),
    'sauvegardes.serveur.relier': (e, adresse, ligne) => sauvegardes.relierServeur(adresse, ligne),
    'sauvegardes.proton.etat': () => sauvegardes.etatProton(),
    'sauvegardes.proton.installer': () => sauvegardes.installerProton(),
    'sauvegardes.proton.connecter': () => sauvegardes.connecterProton(),
    'sauvegardes.proton.ajouter': () => sauvegardes.ajouterProton(),
    'sauvegardes.proton.annuler': () => sauvegardes.annulerProton(),
    'sauvegardes.proton.ouvrir': () => sauvegardes.ouvrirProton(),
    // La clé ne s'affiche que pour la feuille de secours.
    'sauvegardes.mots': () => sauvegardes.mots(),
    'sauvegardes.imprimer': (e) => imprimer(e.sender),
    'sauvegardes.feuilleFaite': () => sauvegardes.feuilleFaite(),
    'sauvegardes.copies': () => sauvegardes.retrouver.copies(),
    'sauvegardes.versions': (e, id, copie = null) => sauvegardes.retrouver.versions(id, copie && String(copie)),
    'sauvegardes.fichiers': (e, id, version) => sauvegardes.retrouver.fichiers(id, versionSure(version)),
    'sauvegardes.ressortir': async (e, id, version, chemins) => { const chemin = await sauvegardes.retrouver.ressortir(id, versionSure(version), chemins?.map(String) ?? null, app.getPath('downloads')); return { chemin, nom: basename(chemin) } },
    'sauvegardes.montrer': (e, chemin) => { if (dirname(String(chemin)) === app.getPath('downloads')) montrer(chemin) },
    'sauvegardes.remettre': async (e, id, version) => {
      await sauvegardes.retrouver.remettreEnPlace(id, versionSure(version))
      await sauvegardes.suspendre(false)
      for (const quoi of ['documents', 'candidatures', 'pages', 'fichiers', 'dossiers', 'fiche', 'coffre']) change(quoi)
    },
    'sauvegardes.fini': () => sauvegardes.retrouver.fini(),

    // ---------- la fiche ----------
    'fiche.lire': () => fiche.lire(),
    'fiche.ecrire': async (e, f) => { const r = await fiche.ecrire(f); change('fiche', e); return r },
    'fiche.signer': async (e, signature) => { const r = await fiche.ecrire({ ...(await fiche.lire()), signature }); change('fiche', e); return r.signature },

    // ---------- les pages ----------
    'pages.lister': () => pages.lister(),
    'pages.lire': async (e, id) => { const p = await pages.lire(id); return { ...p, groupe: basename(pages.dossierFichiers(p.titre)), fichiers: await pages.fichiers(p.titre) } },
    'pages.ouvrir': async (e, id) => { await fenetres.ouvrirPage(id) },
    'pages.examiner': async (e, chemins) => {
      const choix = chemins ?? await choisir(e, { title: 'Ajouter une page HTML', properties: ['openFile', 'multiSelections'], filters: FILTRES.html })
      const pris = []
      for (const chemin of choix.filter((c) => /\.html?$/i.test(c))) {
        const [f] = await ouvrir([chemin])
        if (!f) continue
        const [l] = analyser([f])
        const jumelle = l.type === 'page' ? await pages.jumelle(l.titre) : null
        pris.push({ chemin, nom: f.nom, type: l.type, titre: l.titre ?? '', jumelle: jumelle && { id: jumelle.id, titre: jumelle.titre, identique: jumelle.empreinte === l.empreinte } })
      }
      return pris
    },
    'pages.ajouter': async (e, chemin, remplace) => {
      if (!/\.html?$/i.test(chemin)) throw new Error('Une page est un fichier .html.')
      const [f] = await ouvrir([chemin])
      if (!f) throw new Error('Ce fichier est vide ou illisible.')
      const p = remplace ? await pages.remplacer(remplace, f.octets, { nom: f.nom, date: f.date }) : await pages.ajouter(f.octets, { nom: f.nom, date: f.date })
      if (remplace) fenetres.recharger(remplace)
      change('pages')
      return { id: p.id, titre: p.titre, identique: !!p.identique }
    },
    'pages.renommer': async (e, id, titre) => { const p = await pages.renommer(id, titre); fenetres.titres.set(id, p.titre); change('pages'); return p.titre },
    'pages.reprendre': async (e, id, fichier) => { await pages.reprendre(id, fichier); fenetres.recharger(id); change('pages') },
    'pages.supprimer': async (e, id) => { fenetres.fermerPage(id); await pages.supprimer(id); change('pages') },
    'pages.recharger': (e, id) => { fenetres.recharger(id) },
    'pages.pdf': async (e, id) => ({ nom: basename(await fenetres.pdfPage(id)) }),

    // ---------- les fichiers produits ou importés ----------
    'fichiers.lister': async () => {
      const groupes = await readdir(dossier.chemin('Fichiers'), { withFileTypes: true }).catch(() => [])
      const liste = []
      for (const g of groupes) if (g.isDirectory()) for (const f of await pages.fichiers(g.name)) liste.push({ ...f, groupe: g.name, relatif: join(g.name, f.nom) })
      return liste.sort((a, b) => (a.date < b.date ? 1 : -1))
    },
    'fichiers.ouvrir': (e, relatif) => lancer(dansDossier(join('Fichiers', relatif))),
    'fichiers.montrer': (e, relatif) => montrer(dansDossier(join('Fichiers', relatif))),
    'fichiers.supprimer': async (e, relatif) => { await jeter(dansDossier(join('Fichiers', relatif))); change('fichiers') },

    // ---------- l'import ----------
    'importer.chercher': async () => {
      const lieux = [...new Set(['downloads', 'desktop', 'documents'].map((l) => app.getPath(l)))].filter((c) => c !== app.getPath('home'))
      const lignes = await presenter(await ouvrir(lieux, { profondeur: 3, recherche: true, sauf: [dossier.racine] }), { recherche: true })
      return { lignes, lieux: lieux.map((l) => basename(l)) }
    },
    'importer.choisir': async (e) => {
      const chemins = await choisir(e, { title: 'Choisir ce qu’il faut importer', properties: ['openFile', 'multiSelections'], filters: FILTRES.tout })
      return chemins.length ? { lignes: await presenter(await ouvrir(chemins)) } : null
    },
    'importer.deposer': async (e, chemins) => ({ lignes: await presenter(await ouvrir(chemins.map(String), { sauf: [dossier.racine] })) }),
    'importer.recus': async () => {
      const chemins = fenetres.recus ?? []
      fenetres.recus = []
      return chemins.length ? { lignes: await presenter(await ouvrir(chemins)) } : null
    },
    'importer.appliquer': async (e, numeros) => {
      const choisies = numeros.map((i) => analyse[i]).filter((l) => l && l.etat !== 'rien' && l.etat !== 'deja')
      const r = await importer(choisies, services, (fait, total) => { if (!e.sender.isDestroyed()) e.sender.send('etabli:progres', { fait, total }) })
      analyse = []
      for (const quoi of ['documents', 'candidatures', 'pages', 'fichiers', 'fiche']) change(quoi)
      return r
    },

    // ---------- Claude ----------
    'claude.etat': () => etatClaude(app.getPath('userData')),
    'claude.ajouter': () => ajouterAClaude(),
    'claude.montrer': () => montrer(EXTENSION),

    // ---------- l'application ----------
    'app.infos': async () => ({ version, electron: process.versions.electron, dossier: dossier.racine.replace(app.getPath('home'), '~'), theme: reglages.lire('theme', 'auto'), abimes: bibliotheque.abimes }),
    'app.maj': async () => {
      const publiee = await derniereVersion((...a) => net.fetch(...a))
      return { publiee: publiee?.version ?? null, installee: version, nouvelle: plusRecente(publiee?.version, version), commande: publiee?.commande }
    },
    'app.theme': (e, theme) => {
      if (!['auto', 'jour', 'nuit'].includes(theme)) return
      reglages.ecrire('theme', theme)
      nativeTheme.themeSource = { auto: 'system', jour: 'light', nuit: 'dark' }[theme]
      fenetres.diffuser('theme', nativeTheme.shouldUseDarkColors)
    },
    'app.dossier': () => lancer(dossier.racine),
    'app.lien': (e, url) => ouvrirDehors(String(url)),
    'app.accueil': (e, ou) => { fenetres.ouvrirAccueil(ou) },
    'app.copier': (e, texte) => clipboard.writeText(String(texte)),
    'app.reponse': (e, reponse) => { fenetres.reponses?.get(e.sender.id)?.(reponse) },
    'fenetre.prete': (e) => { fenetreDe(e)?.fini?.() },
    'fenetre.fermer': (e) => { fenetreDe(e)?.close() },
  }

  ipcMain.handle('etabli', async (e, action, ...arguments_) => {
    if (e.senderFrame?.parent || !e.senderFrame?.url.startsWith('etabli://app/')) return { erreur: 'Demande refusée.' }
    if (!Object.hasOwn(actions, action)) return { erreur: `Action inconnue : ${action}` }
    // La fenêtre d'un document ouvre des PDF venus d'ailleurs : elle n'a rien à demander ici.
    if (/^(coffre|sauvegardes)\./.test(action) && e.sender !== fenetres.accueil?.webContents) return { erreur: 'Demande refusée.' }
    try {
      return { valeur: await actions[action](e, ...arguments_) }
    } catch (erreur) {
      if (!app.isPackaged) console.error(action, erreur)
      return { erreur: erreur.message || 'Une erreur est survenue.' }
    }
  })
  ipcMain.on('etabli:depart', (e) => {
    e.returnValue = { nuit: nativeTheme.shouldUseDarkColors, version }
  })
}
