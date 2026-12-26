// L'import, deuxième temps : ce qui a été coché entre dans le dossier Établi.
// Les fichiers d'origine ne bougent pas.

import { readFile, readdir } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { cheminLibre, ecrireFichier, nomSur } from './dossier.js'
import { ficheDe } from '../interface/outils/candidatures/modele.js'
import { resume as resumeCourrier } from '../interface/outils/courriers/resume.js'
import { resume as resumeCV } from '../interface/outils/cv/resume.js'
import { resume as resumePdf } from '../interface/outils/pdf/resume.js'
import { normaliser as normaliserTexte, resume as resumeTexte } from '../interface/outils/textes/modele.js'
import { cleTexte, empreinte, identiteDe, nomCite } from './import.js'

/** Les empreintes et les identifiants de ce qui est déjà là. */
export async function dejaLa({ bibliotheque, candidatures, pages, dossier }) {
  const connus = new Set()
  for (const d of await bibliotheque.lister()) {
    connus.add(d.id)
    if (d.source?.empreinte) connus.add(d.source.empreinte)
  }
  const etat = await candidatures.lire()
  for (const e of etat.imports ?? []) connus.add(e)
  for (const c of etat.candidatures) for (const f of c.fichiers) if (f.empreinte) connus.add(f.empreinte)
  for (const p of await pages.lister()) for (const e of [p.empreinte, ...p.versions.map((v) => v.empreinte)]) connus.add(e)
  for (const e of await importesConnus(dossier)) connus.add(e)
  return connus
}

const IMPORTES = 'Importés'
async function importesConnus(dossier) {
  const base = dossier.chemin('Fichiers', IMPORTES)
  try {
    const noms = (await readdir(base)).filter((n) => n.endsWith('.pdf'))
    return await Promise.all(noms.map(async (n) => empreinte(await readFile(dossier.chemin('Fichiers', IMPORTES, n)))))
  } catch { return [] }
}

/** Le titre et la ligne de présentation d'un ancien suivi, lus dans sa page. */
export function presentation(html) {
  const m = /<h1[^>]*>([^<]+)<\/h1>\s*<p[^>]*>([^<]+)<\/p>/.exec(html)
  return m ? { titre: m[1].trim(), precision: m[2].trim() } : null
}

/**
 * @param {object[]} lignes  ce qu'`analyser` a rendu, réduit à ce qui est coché
 * @returns {Promise<{ compte: Record<string, number>, erreurs: string[], fiche: string[] }>}
 */
export async function importer(lignes, services, suivreProgres = () => {}) {
  const { bibliotheque, candidatures, pages, fiche, dossier } = services
  const compte = { candidatures: 0, courriers: 0, cv: 0, pages: 0, pdf: 0, documents: 0 }
  const erreurs = []
  const parType = (t) => lignes.filter((l) => l.type === t)
  let fait = 0
  const chacun = async (liste, action) => {
    for (const l of liste) {
      try { await action(l) } catch (e) { erreurs.push(`${l.nom} : ${e.message}`) }
      suivreProgres(++fait, lignes.length)
    }
  }
  const source = (l) => ({ nom: l.nom, empreinte: l.empreinte })

  // Le suivi d'abord : les courriers et les PDF s'y rattachent. Du plus ancien au plus récent.
  await chacun(parType('suivi').sort((a, b) => a.date - b.date), async (l) => {
    const html = /\.html?$/i.test(l.nom) ? l.octets.toString('utf8') : ''
    const b = await candidatures.importer(l.donnees, { empreinte: l.empreinte, date: l.date, recherche: presentation(html) })
    compte.candidatures += b.ajoutees + b.remplacees
  })
  const etat = await candidatures.lire()

  await chacun(parType('courrier'), async (l) => {
    const c = ficheDe(etat.candidatures, l.donnees.dst_org)
    await bibliotheque.creer('courriers', {
      ...resumeCourrier(l.donnees), donnees: l.donnees, source: source(l), candidature: c?.id,
      cree: l.date.toISOString(), modifie: l.date.toISOString(),
    })
    compte.courriers++
  })

  await chacun(parType('cv').sort((a, b) => a.date - b.date), async (l) => {
    // En sens inverse : la première version de l'ancien outil finit en tête de liste.
    for (const [i, v] of [...l.donnees].reverse().entries()) {
      const date = new Date(l.date.getTime() + i).toISOString()
      await bibliotheque.creer('cv', { ...resumeCV(v.nom, v.cv), donnees: { nom: v.nom, base: v.base, cv: v.cv }, source: source(l), cree: date, modifie: date })
      compte.cv++
    }
  })

  await chacun(parType('document'), async (l) => {
    const d = l.donnees
    const r = { cv: () => resumeCV(d.titre, d.donnees.cv), pdf: () => resumePdf(d.donnees), textes: () => resumeTexte(normaliserTexte(d.donnees)) }[d.outil]?.() ?? resumeCourrier(d.donnees)
    await bibliotheque.creer(d.outil, { ...r, titre: d.titre, donnees: d.donnees, source: { nom: l.nom, empreinte: d.id }, cree: d.cree, modifie: d.modifie })
    compte.documents++
  })

  // Une page : la plus récente s'installe, les plus anciennes du même titre deviennent ses versions d'avant.
  await chacun(parType('page').sort((a, b) => b.date - a.date), async (l) => {
    const jumelle = await pages.jumelle(l.titre)
    if (!jumelle) await pages.ajouter(l.octets, { nom: l.nom, titre: l.titre, date: l.date })
    else if (new Date(jumelle.modifiee) < l.date) await pages.remplacer(jumelle.id, l.octets, { nom: l.nom, date: l.date })
    else await pages.ajouterAncienne(jumelle.id, l.octets, { nom: l.nom, date: l.date })
    compte.pages++
  })

  // Un PDF cité dans le suivi rejoint sa fiche ; les autres vont dans Fichiers/Importés.
  await chacun(parType('pdf'), async (l) => {
    const fiches = etat.candidatures.filter((c) => c.documents.some((d) => nomCite(d) === l.nom))
    const cible = fiches.length === 1 ? fiches[0] : fiches.find((c) => l.parent && cleTexte(c.org).includes(cleTexte(l.parent)))
    if (cible) await candidatures.joindre(cible.id, [{ nom: l.nom, contenu: l.octets, empreinte: l.empreinte }])
    else {
      const ext = extname(l.nom)
      await ecrireFichier(await cheminLibre(dossier.chemin('Fichiers', IMPORTES), nomSur(basename(l.nom, ext)), ext), l.octets)
    }
    compte.pdf++
  })

  // La fiche : les cases vides, depuis le courrier puis le CV les plus récents.
  const remplies = new Set()
  for (const type of ['courrier', 'cv']) {
    const l = parType(type).sort((a, b) => b.date - a.date)[0]
    if (l) for (const k of await fiche.completer(identiteDe(l))) remplies.add(k)
  }
  return { compte, erreurs, fiche: [...remplies] }
}
