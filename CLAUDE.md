# Établi

Application de bureau Linux (Electron, JavaScript sans étape de construction) : courriers, CV, PDF, candidatures et pages HTML. Tout est en français : fichiers, classes, commentaires, commits.

## La règle qui passe avant tout

**Ce dépôt est public. Aucune donnée personnelle, jamais** : ni nom, ni adresse, ni téléphone, ni recruteur, ni photo, ni dans le code, ni dans un essai, ni dans un commit. Les données de chacun vivent dans `~/Documents/Etabli`, sur son ordinateur, et entrent par l'import. Les exemples viennent d'`essais/exemples.mjs` (numéros 06 39 98…, `@exemple.fr`, entreprises inventées). `essais/depot.test.mjs` refuse les numéros, les adresses et les documents réels.

## Les commandes

- `npm test` : après tout changement. Doit rester vert.
- `npm run parcours` : conduit la vraie application (`xvfb-run -a -s "-screen 0 1600x1000x24"` sans écran). À lancer dès qu'un écran ou le processus principal change.
- `bash outils/sous-wayland.sh npm run parcours` : la même chose sous Wayland, la session de GNOME et de KDE. Les fenêtres s'y comportent autrement : lancer les deux.
- `npm run deb` : le paquet, dans `sortie/`. `ETABLI_COMPRESSION=gzip` va plus vite.
- `npm run apercu`, `npm run icone`, `npm run polices` : refont les images du README, l'icône et `interface/polices/`.
- `npm run pdf` : refait `interface/moteur-pdf/` (PDF.js et pdf-lib) après un changement de version. Ne rien y modifier à la main.
- `npm run asalas -- <clone du dépôt ASALAS>` : recopie le système de design. `npm run dictionnaires` : après un changement de version d'Electron.
- Après `npm ci`, télécharger Electron : `npx --no install-electron`.

Un changement poussé sur `main` est publié : essais, paquet, dépôt apt. La version est la date du commit (UTC).

## Où est quoi

| Dossier | Ce qu'il contient |
| --- | --- |
| `principal/` | Le processus principal : fichiers (`dossier`, `documents`, `candidatures`, `pages`, `fiche`), import, fenêtres, `actions.js` (tout ce que l'interface peut demander) |
| `connecteur/` | Ce que Claude peut faire : `outils.js` (les actions), `protocole.js` (MCP, sans dépendance), `serveur.js`. Un programme à part, sans Electron : il partage les fichiers de `principal/` qui n'importent pas Electron |
| `pont/` | `etabli.cjs` pour l'interface, `page.cjs` pour les pages ajoutées, qui ne voient rien d'Établi |
| `interface/commun/` | `html.js` (gabarits protégés), `api.js`, `dialogue.js`, `atelier.js` (enregistrement et PDF d'un document), `fusion.js` (réunir deux changements faits en même temps), les styles |
| `interface/outils/<outil>/` | Un outil. `resume.js` et `modele.js` n'affichent rien : le processus principal et les essais s'en servent aussi |
| `interface/outils/pdf/` | L'atelier PDF. `donnees.js` et `objets.js` marchent sans écran ; `travail.js` est l'ouvrier, `moteur.js` parle à PDF.js, `fabrique.js` va du plan au fichier |
| `interface/moteur-pdf/` | PDF.js et pdf-lib, copiés par `npm run pdf` |
| `interface/asalas/` | Copie du système ASALAS. Ne rien y modifier : le changer dans son dépôt, puis `npm run asalas` |
| `dictionnaires/` | Le correcteur orthographique, livré pour marcher hors connexion |
| `essais/`, `essais/parcours/` | Le code, puis l'application |

## Les règles

- **Rien ne se perd.** Écrire par `ecrireFichier` (d'un coup, jamais à moitié), garder une copie avant de changer, mettre à la corbeille au lieu d'effacer.
- **Deux programmes écrivent dans le dossier** : l'application et le connecteur. Lire, changer, écrire : toujours dans `dossier.seul(…)`, jamais imbriqué. Un écran qui enregistre dit quelle version il avait lue (`vu`) ; si elle a changé, il réunit les deux.
- **Claude ne supprime rien, n'envoie rien, ne fait pas de PDF.** Avant chaque changement de sa part, une copie (`modifierPourClaude`, `pourClaude`). Un outil nouveau décrit ce qu'il fait, et son schéma n'emploie que ce que `verifier` vérifie.
- **Un format enregistré se relit toujours.** Les champs des courriers (`dst_org`, `win_x`…), des CV et du suivi sont ceux des anciens outils. L'ordre d'`APPELS` et de `POLITESSES` ne change pas : une formule nouvelle va à la fin.
- **Les feuilles A4** (`feuille.css`, `lettre.js`, `rendu.js`) sont au millimètre : adresse dans la fenêtre de l'enveloppe, plis à 99 et 198 mm, nombre de pages. Après un changement, comparer un PDF d'avant et un PDF d'après.
- **Insérer du texte par `` html`…` ``**, qui le protège. Jamais de texte tapé dans `innerHTML` sans passer par lui.
- **L'interface suit ASALAS** : jetons sémantiques, classes `as-`, préfixes `et-` (partagé), `at-` (atelier), `ca-`, `cv-`, `im-`, `pa-`, `pd-`, `ou-`. Ni dégradé, ni flou, ni icône ; ombre et arrondi par leurs jetons. Vouvoiement, impératif, pas de point d'exclamation. Vérifier le jour et la nuit : `essais/parcours/ecrans.test.mjs` mesure les contrastes.
- **Un PDF est du papier** : `.pd-cadre` reste blanc la nuit. Ce qui se pose dessus se dessine une seule fois (`poses.js`), pour l'écran et pour le fichier. Comparer la sortie dans deux lecteurs, PDFium et Poppler.
- **Une page ajoutée est étrangère** : sa session, son adresse `page://<id>/`, aucun accès à Établi. Une demande nouvelle passe par `pont/page.cjs`, et par une vérification dans `fenetres.js`.

## Ajouter un outil

Pour un outil de plus en HTML, une **page** suffit presque toujours : rien à programmer, il s'ajoute dans l'application.

Un outil intégré : un dossier dans `interface/outils/`, une entrée dans `OUTILS` (`principal/documents.js`), une entrée dans `OUTILS` (`interface/accueil/elements.js`), qui lui donne sa tuile et sa place dans la rubrique Outils, sa reconnaissance dans `principal/import.js` s'il remplace un ancien fichier, ses essais, une ligne dans `CHANGELOG.md`.
