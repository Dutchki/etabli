// Ce qui peut être sur l'accueil : une tuile par outil et par page, et les blocs « À faire » et « Derniers documents ».
// L'accueil range ceux qu'on a choisis (accueil.js) ; les rubriques Outils et Pages reprennent les mêmes tuiles.

import { appeler, quand } from '../commun/api.js'
import { html, pluriel } from '../commun/html.js'
import { ligne } from '../documents/actions.js'
import { aFaire, aujourdhui, dateCourte, enDiscussion, enRetard, relatif } from '../outils/candidatures/modele.js'

/** Tout ce que les tuiles montrent, lu d'un coup. */
export async function lireTout() {
  const [docs, suivi, pages, fichiers, coffre, sauvegardes] = await Promise.all(['documents.lister', 'candidatures.lire', 'pages.lister', 'fichiers.lister', 'coffre.etat', 'sauvegardes.bref'].map((a) => appeler(a)))
  return { docs, suivi, pages, fichiers, coffre, sauvegardes }
}

export function tuile(genre, titre, detail, pied, ouvre) {
  return html`<article class="et-tuile"><p class="et-genre">${genre}</p><h3><button type="button" ${ouvre}>${titre}</button></h3><p>${detail}</p><div class="et-tuile__pied">${pied}</div></article>`
}
const etat = (l, nom, noms) => (l.length ? `${pluriel(l.length, nom, noms)} · le dernier ${quand(l[0].modifie, { heure: false })}` : 'Aucun pour l’instant')
const vers = (ou) => html`data-faire="aller" data-ou="${ou}"`
const lien = (faire, texte) => html`<button class="et-lien" type="button" data-faire="${faire}">${texte}</button>`
const toutVoir = (ou) => html`<a class="et-lien et-lien--doux" href="#${ou}">Tout voir</a>`

/** Les outils, avec ce qu'ils savent faire en une phrase. */
export const OUTILS = [
  { id: 'textes', titre: 'Textes', dit: 'Une page blanche à écrire : titres, listes, mise en page, et ce que vous voyez est ce qui s’imprime.', un: 'texte', faire: 'nouveau-texte', neuf: 'Nouveau texte' },
  { id: 'courriers', titre: 'Courriers', dit: 'La mise en page française, l’adresse dans la fenêtre de l’enveloppe, et des modèles à compléter.', un: 'courrier', faire: 'nouveau-courrier', neuf: 'Nouveau courrier' },
  { id: 'cv', titre: 'CV', dit: 'Un document par CV, avec ses QR codes et sa mise en page. Le PVT Canada a la sienne.', un: 'CV', plusieurs: 'CV', faire: 'nouveau-cv', neuf: 'Nouveau CV' },
  { id: 'pdf', titre: 'PDF', dit: 'Réunir des fichiers et des photos, remplir un formulaire, signer, marquer une copie, passer sous une limite de taille.', un: 'PDF', plusieurs: 'PDF', faire: 'nouveau-pdf', neuf: 'Nouveau PDF' },
]

/** Le coffre n'est pas un outil comme les autres : Établi sait seulement s'il existe et s'il est ouvert. */
export const COFFRE = { titre: 'Coffre', dit: 'Vos papiers importants, votre carnet d’adresses et vos mots de passe, chiffrés. Il se verrouille seul.' }
export const boutonsCoffre = ({ existe, ouvert }) => html`${lien('coffre', existe ? 'Ouvrir' : 'Créer le coffre')}${ouvert && html`<button class="et-lien et-lien--doux" type="button" data-faire="verrouiller-coffre">Verrouiller</button>`}`

/** Une feuille, puis l'autre : un PDF. */
export const SCANNER = { titre: 'Scanner', dit: 'Une feuille après l’autre, du scanner à un PDF ou au coffre. Il est branché à cet ordinateur, ou à un autre de la maison.' }

export const SAUVEGARDES = { titre: 'Sauvegardes', dit: 'Une copie chiffrée de tout Établi, chaque heure : sur cet ordinateur, un disque, un serveur à la maison, Proton Drive.' }
/** Où elles en sont, en une ligne. */
export function direSauvegardes(s) {
  if (!s.reglees) return 'Rien n’est sauvegardé pour l’instant'
  if (s.suspendues) return 'Suspendues'
  if (s.enCours) return 'En cours'
  if (s.retard.length) return s.retard[0].id === null ? 'Arrêtées : à regarder' : `À regarder : ${s.retard[0].nom}`
  const la = s.endroits.filter((e) => e.dernier)
  return la.length ? `${pluriel(la.length, 'endroit')} · dernière ${quand(la.map((e) => e.dernier).sort().at(-1))}` : 'Pas encore faite'
}

/**
 * @returns {{ id: string, genre: 'outil' | 'page' | 'bloc', titre: string, large: number, rendre: () => object }[]}
 *   `large` : combien de colonnes sur quatre, si l'on n'a rien choisi
 */
export function elements({ docs, suivi, pages, coffre, sauvegardes }) {
  const c = suivi.candidatures, retard = c.filter(enRetard).length, discussion = c.filter(enDiscussion).length
  return [
    ...OUTILS.map((o) => {
      const l = docs.filter((d) => d.outil === o.id)
      return { id: o.id, genre: 'outil', titre: o.titre, large: 1, rendre: () => tuile('Outil', o.titre, etat(l, o.un, o.plusieurs), html`${lien(o.faire, o.neuf)}${toutVoir(`documents/${o.id}`)}`, l.length ? vers(`documents/${o.id}`) : html`data-faire="${o.faire}"`) }
    }),
    { id: 'coffre', genre: 'outil', titre: COFFRE.titre, large: 1, rendre: () => tuile('Outil', COFFRE.titre, !coffre.existe ? 'Un endroit chiffré pour vos papiers, vos contacts et vos mots de passe' : coffre.ouvert ? 'Ouvert' : 'Verrouillé', boutonsCoffre(coffre), html`data-faire="coffre"`) },
    { id: 'scanner', genre: 'outil', titre: SCANNER.titre, large: 1, rendre: () => tuile('Outil', SCANNER.titre, 'De la feuille au PDF', html`${lien('numeriser', 'Numériser')}<a class="et-lien et-lien--doux" href="#scanner">Régler</a>`, html`data-faire="numeriser"`) },
    { id: 'sauvegardes', genre: 'outil', titre: SAUVEGARDES.titre, large: 1, rendre: () => tuile('Outil', SAUVEGARDES.titre, direSauvegardes(sauvegardes), sauvegardes.reglees ? html`${lien('sauvegarder', 'Sauvegarder')}${toutVoir('sauvegardes')}` : html`<a class="et-lien" href="#sauvegardes">Commencer</a>`, vers('sauvegardes')) },
    { id: 'candidatures', genre: 'page', titre: 'Suivi des candidatures', large: 1, rendre: () => tuile('Page', 'Suivi des candidatures', c.length ? [pluriel(c.length, 'fiche'), discussion && `${discussion} en discussion`, retard && `${pluriel(retard, 'relance')} en retard`].filter(Boolean).join(' · ') : 'Aucune fiche pour l’instant', html`${lien('nouvelle-candidature', 'Nouvelle fiche')}${toutVoir('candidatures')}`, vers('candidatures')) },
    ...pages.map((p) => ({ id: `page:${p.id}`, genre: 'page', titre: p.titre, large: 1, rendre: () => tuile('Page', p.titre, p.fichiers ? pluriel(p.fichiers, 'fichier produit', 'fichiers produits') : `Version du ${dateCourte(p.modifiee.slice(0, 10))}`, html`<button class="et-lien" type="button" data-faire="page" data-id="${p.id}">Ouvrir</button>`, html`data-faire="page" data-id="${p.id}"`) })),
    { id: 'a-faire', genre: 'bloc', titre: 'À faire', large: 2, rendre: () => html`<section><h2 class="et-rubrique">À faire ${c.length > 0 && html`<a class="et-lien" href="#candidatures">Candidatures</a>`}</h2>${actions(c)}</section>` },
    { id: 'derniers', genre: 'bloc', titre: 'Derniers documents', large: 2, rendre: () => html`<section><h2 class="et-rubrique">Derniers documents ${docs.length > 8 && html`<a class="et-lien" href="#documents/tout">Tout voir</a>`}</h2>${docs.length ? html`<ul class="et-liste">${docs.slice(0, 8).map((d) => ligne(d))}</ul>` : html`<p class="et-vide">Vos courriers, vos CV et vos PDF apparaîtront ici.</p>`}</section>` },
  ]
}

function actions(liste) {
  const g = aFaire(liste), prevues = [...g.jour, ...g.retard, ...g.venir].slice(0, 8)
  if (!prevues.length) return html`<p class="et-vide">${liste.length ? 'Rien de prévu. Ajoutez une prochaine action dans une fiche.' : 'Les prochaines actions de vos candidatures apparaîtront ici.'}</p>`
  return html`<ul class="et-liste">${prevues.map(({ c, k }) => html`
    <li class="et-ligne"><button class="et-ligne__texte" type="button" data-faire="aller" data-ou="candidatures/${c.id}"><b>${c.org}</b><span title="${c.prochaine.texte}">${c.prochaine.texte || 'Action à préciser'}</span></button>
      <span class="et-ligne__date ${k < 0 ? 'ca-retard' : ''}">${k < 0 ? `retard de ${-k} j` : relatif(c.prochaine.date, aujourdhui())}</span></li>`)}</ul>`
}
