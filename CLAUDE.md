# Établi

Application de bureau Linux (Electron, JavaScript sans étape de construction) : textes, courriers, CV, PDF, candidatures, coffre et pages HTML. Tout est en français : fichiers, classes, commentaires, commits.

## La règle qui passe avant tout

**Ce dépôt est public. Aucune donnée personnelle, jamais** : ni nom, ni adresse, ni téléphone, ni recruteur, ni photo, ni dans le code, ni dans un essai, ni dans un commit. Les données de chacun vivent dans `~/Documents/Etabli`, sur son ordinateur, et entrent par l'import. Les exemples viennent d'`essais/exemples.mjs` (numéros 06 39 98…, `@exemple.fr`, entreprises inventées). `essais/depot.test.mjs` refuse les numéros, les adresses et les documents réels.

## Les commandes

- `npm test` : après tout changement. Doit rester vert.
- `npm run parcours` : conduit la vraie application (`xvfb-run -a -s "-screen 0 1600x1000x24"` sans écran). À lancer dès qu'un écran ou le processus principal change.
- `bash outils/sous-wayland.sh npm run parcours` : la même chose sous Wayland, la session de GNOME et de KDE. Les fenêtres s'y comportent autrement : lancer les deux.
- `npm run deb` : le paquet, dans `sortie/`. `ETABLI_COMPRESSION=gzip` va plus vite.
- `npm run apercu`, `npm run icone`, `npm run polices` : refont les images du README, l'icône et `interface/polices/`.
- `npm run pdf` : refait `interface/moteur-pdf/` (PDF.js et pdf-lib) après un changement de version. Ne rien y modifier à la main.
- `ETABLI_COFFRE_TRAVAIL=12` : un essai de phrase coûte moins cher, pour les essais ; l'application livrée l'ignore.
- `npm run asalas -- <clone du dépôt ASALAS>` : recopie le système de design. `npm run dictionnaires` : après un changement de version d'Electron.
- Après `npm ci`, télécharger Electron : `npx --no install-electron`.

Un changement poussé sur `main` est publié : essais, paquet, dépôt apt. La version est la date du commit (UTC).

## Où est quoi

| Dossier | Ce qu'il contient |
| --- | --- |
| `principal/` | Le processus principal : fichiers (`dossier`, `documents`, `rangement`, `candidatures`, `pages`, `fiche`), import, fenêtres, `impression.js` (CUPS), `numerisation.js` (SANE, ici ou par SSH), `ssh.js`, `presse-papiers.js`, `actions.js` (tout ce que l'interface peut demander) |
| `connecteur/` | Ce que Claude peut faire : `outils.js` (les actions), `protocole.js` (MCP, sans dépendance), `serveur.js`. Un programme à part, sans Electron : il partage les fichiers de `principal/` qui n'importent pas Electron |
| `principal/coffre/` | Le coffre. `coffre.js`, `mots.js`, `tar.js` : ce qui chiffre, sans Electron. `gardien.js` : le programme à part qui a la clé. `fenetre.js` : la fenêtre, et tout ce qui la verrouille ; `presence.js` : si la personne est là. `carnet.js` : contacts et mots de passe, `ateliers.js` : les PDF commencés. `cles.js` : l'ouvrir avec une clé et un code ; `appareils.js` : ce qui est branché. `exemplaires.js` : le registre de ce qu'on a donné, `signature.js`, `ots.js` (les preuves de date) et `horodatage.js` (leur réseau, au processus principal) |
| `principal/sauvegardes/` | Les sauvegardes. `passage.js` : un passage, de l'image du dossier (`instantane.js`) à la restauration d'essai. `restic.js`, `serveur.js`, `proton.js` : les endroits. `retrouver.js` : ce qui revient. `service.js` : ce que lance la minuterie, sans Electron |
| `pont/` | `etabli.cjs` pour l'interface, `page.cjs` pour les pages ajoutées, qui ne voient rien d'Établi, `coffre.cjs` pour la fenêtre du coffre |
| `interface/commun/` | `html.js` (gabarits protégés), `api.js`, `dialogue.js`, `explorateur.js` (les quatre dispositions), `dossiers.js`, `chemins.js` et `gestes-dossiers.js` (les dossiers), `vignettes.js`, `atelier.js` (enregistrement et sorties d'un document), `imprimer.js`, `enregistrer.js`, `numeriser.js` (la fenêtre du scanner ; `pnm.js` et `pdf-images.js` marchent sans écran), `fusion.js` (réunir deux changements faits en même temps), les styles |
| `interface/outils/<outil>/` | Un outil. `resume.js` et `modele.js` n'affichent rien : le processus principal et les essais s'en servent aussi |
| `interface/outils/pdf/` | L'atelier PDF. `donnees.js` et `objets.js` marchent sans écran ; `travail.js` est l'ouvrier, `moteur.js` parle à PDF.js, `fabrique.js` va du plan au fichier |
| `interface/coffre/` | La fenêtre du coffre (`etabli://coffre/`) : `coffre.js` (onglets, propositions), `papiers.js`, `contacts.js`, `secrets.js`, `atelier.js` (l'hôte de l'atelier PDF), `dehors.js` (ce qui sort), `cles.js`, `numeriser.js`. Sa visionneuse, une par document, à une adresse au hasard (`etabli://v…/`), et l'atelier PDF (`etabli://a…/`), dans une session à part. `marque.js` : la petite marque, sans écran ; `lecteur.js` : la retrouver dans une image |
| `interface/sauvegardes/`, `interface/scanner/` | L'écran des sauvegardes ; celui où l'on choisit le scanner |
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
- **L'interface suit ASALAS** : jetons sémantiques, classes `as-`, préfixes `et-` (partagé), `at-` (atelier), `ex-` (explorateur), `en-`, `ca-`, `co-`, `ct-`, `cv-`, `im-`, `nu-`, `pa-`, `pd-`, `ou-`, `sa-`, `se-`, `tx-`, `fe-` (feuille de secours). Ni dégradé, ni flou, ni icône ; ombre et arrondi par leurs jetons. Vouvoiement, impératif, pas de point d'exclamation. Vérifier le jour et la nuit : `essais/parcours/ecrans.test.mjs` mesure les contrastes.
- **Un PDF est du papier** : `.pd-cadre` reste blanc la nuit. Ce qui se pose dessus se dessine une seule fois (`poses.js`), pour l'écran et pour le fichier. Comparer la sortie dans deux lecteurs, PDFium et Poppler.
- **Le coffre ne parle qu'à sa fenêtre.** Aucune action d'`actions.js`, aucun outil du connecteur ne lit ce qu'il contient : le reste d'Établi sait s'il existe et s'il est ouvert, rien d'autre. Pas de nom de document dans une erreur, un titre de fenêtre ou un journal du système. Rien en clair sur le disque, même un instant. Des octets qui quittent le gardien ont leur propre bloc de mémoire (`seuls`), sinon ce qui est à côté part avec eux. Le format est décrit dans `docs/coffre.md` : un coffre d'hier s'ouvre toujours, et l'outil `age` aussi doit l'ouvrir (essayé).
- **Rien ne sort du coffre sans un geste fait dans sa fenêtre** : `dehors.js`, les exemplaires, et `donner` (un contact, au document qui l'attend). Un mot de passe ne va ni dans une liste, ni dans l'index, ni dans une erreur ; copié, il va du gardien au presse-papiers sans passer par la fenêtre.
- **L'atelier PDF du coffre est un inconnu** : il lit des fichiers piégés. Une demande nouvelle va dans `REPONSES` (`interface/coffre/atelier.js`), qui vérifie tout ce qu'elle reçoit, et ne croit rien de ce qu'il écrit : ses pages sont celles que la fenêtre lui a données (`cles`). Une fenêtre qu'il fait ouvrir passe par `montrer(d, champ, true)`, et son action est dans `MONTRENT` : une à la fois. Ce qui diffère d'Établi dans `ecran.js` passe par `auCoffre`.
- **Une page n'est pas une personne** : seul ce que le processus principal voit (`presence.js`) est un geste. `sendInputEvent` ne le prouve pas : dans un cadre isolé, de vrais clics n'y arrivent pas.
- **Dans le coffre, une chose à la fois.** Ce qui change passe par `chacun` ; ce qui a déjà son tour passe par `appliquer`. Un document est relu avant d'être dit rangé, un fichier qui s'ouvre, ou qui n'est pas à nous (`A_NOUS`), n'est jamais effacé sans qu'on l'ait demandé, et une ouverture qui échoue rend la clé. Un changement de l'écriture se réessaie en coupant avant chaque appel au disque.
- **Une page numérisée ne touche pas le disque.** Du scanner à la fenêtre, puis au gardien ou à l'atelier, sans fichier de passage. Dans le coffre, ce qui n'est pas encore rangé se dit par `reste` (`liens.js`), et se range avant de verrouiller.
- **Ce qui est sur une clé USB se lit et s'écrit par `Appareils.sur`**, jamais par Node : figée, elle retiendrait le gardien, et la clé du coffre avec lui. Une étape de plus dans l'ajout d'une clé commence par `encore()`.
- **Une clé donne les 24 mots, comme la phrase, et rien d'autre ne s'en sert.** Son code va de la fenêtre au gardien, puis à l'outil qui le demande : ni argument, ni fichier, ni journal. Le format (`cles.js`) est celui de la bibliothèque `age` : une clé d'hier ouvre toujours. Les essais branchent des clés simulées (`essais/cle-simulee.mjs`), à qui parlent les vrais outils ; l'application livrée n'a rien pour le demander.
- **Un exemplaire donné se reconnaît toujours.** Le dessin de la marque, ses dix chiffres et les trois endroits de la référence cachée (`marquer.js`) sont ceux d'exemplaires déjà partis : on y ajoute, on n'en change pas. Le nom de celui à qui il est ne va ni dans la marque, ni dans le fichier, sauf dans un filigrane. Le gardien n'a pas de réseau : il ne fait sortir que des empreintes, par `horodatage.js`.
- **Une sauvegarde ne se dit à jour que si c'est prouvé.** L'empreinte du dossier est notée avant de commencer ; une faute reste jusqu'à une vérification réussie. Une erreur nouvelle a son code (`PATIENCE`, `SANS_VERDICT` dans `passage.js`), et une phrase qui peut citer un fichier ne va pas dans le journal du système.
- **Une sauvegarde ne supprime rien, nulle part**, et rien n'est restauré par-dessus un fichier. La clé reste dans les réglages, jamais dans le dossier sauvegardé, un journal ou une erreur. Un endroit nouveau a sa restauration d'essai. `essais/sauvegardes-ailleurs.test.mjs` les essaie avec un vrai serveur SSH et un faux Proton Drive.
- **Une page ajoutée est étrangère** : sa session, son adresse `page://<id>/`, aucun accès à Établi. Une demande nouvelle passe par `pont/page.cjs`, et par une vérification dans `fenetres.js`.

## Ajouter un outil

Pour un outil de plus en HTML, une **page** suffit presque toujours : rien à programmer, il s'ajoute dans l'application.

Un outil intégré : un dossier dans `interface/outils/`, une entrée dans `OUTILS` (`principal/documents.js`), une entrée dans `OUTILS` (`interface/accueil/elements.js`), qui lui donne sa tuile et sa place dans la rubrique Outils, sa reconnaissance dans `principal/import.js` s'il remplace un ancien fichier, ses essais, une ligne dans `CHANGELOG.md`.
