# Établi

Vos outils et vos documents au même endroit, sous Linux : un rédacteur de courriers, un atelier de CV, un atelier PDF, un coffre chiffré, des sauvegardes, un suivi de candidatures, et n'importe quelle page HTML qui a sa tuile, ses données et ses fichiers.

![L'accueil d'Établi : une recherche, une tuile par outil, les prochaines actions et les derniers documents](docs/apercu.png)

- **Un accueil à votre façon.** « Modifier l'accueil » : les outils, les pages et les listes que vous voulez, dans l'ordre et à la largeur que vous voulez.
- **Un outil, une tuile.** Une seule version en service ; les précédentes restent gardées.
- **Chaque document a son PDF à côté**, à son nom. Chaque PDF déjà fait est gardé avec le contenu qui a servi à le faire.
- **Par dossier, ou d'un seul coup d'œil.** Documents et coffre se rangent en dossiers ; un filtre (« CV », « Identité ») passe à travers tous.
- **Un coffre** pour les papiers importants : chiffré, verrouillé tout seul, fermé à Claude.
- **À chacun son exemplaire** : une marque de cinq millimètres, qui se relit sur une photocopie ou une photo, dit à qui vous aviez donné un document qui reparaît.
- **Des sauvegardes chiffrées**, chaque heure : sur l'ordinateur, un disque, un serveur à la maison, Proton Drive. Établi les relit, et les restaure vraiment une fois par mois.
- **Un dossier en un seul fichier** : d'une candidature, « Réunir en un seul PDF » prend la lettre, le CV et le reste, dans l'ordre.
- **Une recherche** dans le texte des courriers et des CV, les fiches, les pages et les noms de fichiers.
- **Une adresse saisie une fois** : d'une candidature, « Écrire un courrier » ouvre la lettre avec le destinataire rempli.
- **Claude peut y travailler avec vous** : il cherche dans vos documents, écrit un brouillon à sa place, et note un appel dans le suivi.

## Installer

Debian 13, Ubuntu 24.04 ou plus récents, en 64 bits. Dans un terminal :

```bash
wget -qO- https://etabli.aslak.fr/install | bash
```

`wget -qO-` télécharge le [script d'installation](paquet/install) et le donne à `bash`, qui l'exécute. Il ajoute le dépôt d'Établi aux sources d'apt, puis installe l'application ; `sudo` demande votre mot de passe.

<details><summary>Le faire à la main</summary>

```bash
sudo wget -O /etc/apt/sources.list.d/etabli.sources https://etabli.aslak.fr/etabli.sources
sudo apt update
sudo apt install etabli
```

- La première ligne ajoute le dépôt d'Établi aux sources d'apt : son adresse, et la clé publique qui vérifie la signature des paquets.
- `sudo apt update` relit les listes de paquets, dont celle d'Établi.
- `sudo apt install etabli` installe l'application, avec son lanceur et ses icônes.

</details>

Établi se met ensuite à jour avec le système : `sudo apt update && sudo apt upgrade`. L'accueil prévient quand une version plus récente est publiée.

Pour l'enlever : `sudo apt remove etabli`. Vos documents restent.

## Reprendre vos anciens outils

Au premier lancement, **Importer** cherche dans Téléchargements, Documents et Bureau :

| Ce qu'il reconnaît | Ce que ça devient |
| --- | --- |
| L'outil « Mon CV » (`.html`) ou son export (`.json`) | Un CV par version |
| Un courrier exporté (`.json`), ou une archive `.zip` de courriers | Un courrier, relié à sa candidature |
| Le suivi des candidatures (`.html` ou `.json`) | Les fiches, l'historique, l'état des lieux |
| Un PDF cité dans le suivi | Un fichier à ouvrir depuis la fiche |
| Toute autre page `.html` | Une page, avec sa tuile |

Il montre ce qu'il a trouvé, met de côté les doubles et les versions plus anciennes, et copie ce que vous cochez. Les fichiers d'origine ne bougent pas ; la liste de ceux qui ne servent plus s'affiche à la fin.

**Une page modifiée dans Firefox après son téléchargement** garde ces modifications dans Firefox, pas dans le fichier : exportez-la d'abord, puis importez l'export.

## L'atelier PDF

**Nouveau PDF**, sur l'accueil ; ou déposez-y des PDF et des photos ; ou clic droit sur un PDF, « Ouvrir avec Établi ».

| Pour | Comment |
| --- | --- |
| Réunir, mettre dans l'ordre | Ajoutez des fichiers, glissez les pages dans la grille |
| Remplir un formulaire | Tapez dans les cases, sur la page même. Sans cases : « Écrire », « Cocher », « Dater » |
| Signer | Dessinez votre signature, ou prenez en photo celle que vous avez faite sur papier |
| Copier une pièce d'identité | Recto et verso « sur une même feuille », puis un filigrane « Copie réservée à… », fondu dans l'image |
| Passer sous la limite d'un site | « Taille du fichier » : les images sont allégées juste ce qu'il faut |
| Donner à chacun le sien | « Exemplaire suivi », à côté du bouton : le [coffre](#le-coffre) y met une marque, et retient à qui il est |
| Ouvrir un PDF protégé | Son mot de passe est demandé ; la copie n'en a plus |

Vos fichiers d'origine ne changent pas, et l'assemblage se rouvre : les pages, les réponses et la signature restent modifiables ici. Le PDF envoyé, lui, est figé. Une photo y entre sans le lieu ni l'heure de sa prise de vue.

Ce qu'il ne fait pas : changer le texte déjà écrit dans un PDF, remplir un formulaire Adobe XFA.

Les fichiers apportés sont copiés dans `PDF/.sources`, en clair, tant qu'un assemblage les emploie. Supprimer l'assemblage les met à la corbeille.

## Le coffre

Pièces d'identité, contrats, diplômes, codes de secours : **Coffre**, sur l'accueil ou dans Outils, ou Ctrl+Maj+K.

1. **Une phrase de huit mots**, toujours tirée au hasard, l'ouvre. Les quatre premières lettres de chaque mot suffisent.
2. **Une feuille de secours** de 24 mots le rouvre si la phrase est oubliée. Imprimez-la, en une feuille ou en deux moitiés à ranger à deux endroits. Sans la phrase ni la feuille, personne ne peut le rouvrir.
3. **Déposez-y vos papiers**, un par un ou par dossiers. Établi propose ensuite de mettre les originaux à la corbeille : ils sont encore en clair.

| Pour | Comment |
| --- | --- |
| Retrouver un papier | Cherchez son nom, sa note, ou un mot du PDF |
| L'envoyer à quelqu'un | « En faire un exemplaire pour quelqu'un » : une petite marque, une référence cachée, un filigrane « Copie réservée à… », au choix |
| Savoir d'où il est sorti | « Exemplaires » : déposez-y le PDF, le scan ou la photo retrouvé, ou tapez les chiffres de sa marque |
| Prouver qu'il n'a pas changé | Votre signature, dans l'exemplaire |
| Prouver qu'il existait à une date | « Prouver sa date » : seule une empreinte sort de l'ordinateur |
| Savoir quand le renouveler | Donnez-lui une date d'expiration : le coffre prévient soixante jours avant |
| Garder des codes | « Écrire une note » |
| Reprendre un document effacé | Sécurité → « Un coffre d'avant », avec un coffre ressorti d'une sauvegarde |
| Le fermer tout de suite | Ctrl+L. Sinon, il se verrouille après cinq minutes, à la mise en veille et à l'écran de verrouillage |

Dans un courrier, un CV ou un PDF, cochez **« Exemplaire suivi »** avant d'enregistrer : le coffre s'ouvre, et propose d'en faire un pour son destinataire. Ce que la marque supporte, ce qu'elle ne dit pas, et comment la vérifier : [docs/exemplaires.md](docs/exemplaires.md).

Le coffre est au format [age](https://age-encryption.org) : l'outil du même nom l'ouvre sans Établi. Comment il est fait, ce qu'il ne protège pas et comment l'ouvrir ainsi : [docs/coffre.md](docs/coffre.md).

## Les sauvegardes

**Sauvegardes**, dans Outils ou sur l'accueil. « Commencer » fait la première, sur cet ordinateur, et une feuille de secours à imprimer : 24 mots, qui rouvrent tout si l'ordinateur est perdu. Ajoutez ensuite un endroit au moins ailleurs :

- **Un disque ou une clé USB** : il suffit de le choisir.
- **Un serveur à la maison** : Établi donne une ligne à taper sur le serveur, et reprend celle qu'il affiche. Il ne peut qu'y ajouter, jamais y supprimer.
- **Proton Drive**, par leur outil officiel : Établi le télécharge, le vérifie, et ouvre la page de connexion.

Elles se font ensuite toutes seules, une fois par heure si quelque chose a changé. « Retrouver » ressort un fichier ou une version entière, sans rien remplacer. Sur un ordinateur neuf, « J'ai déjà des sauvegardes » remet tout en place.

Le chiffrement, le serveur, et comment tout rouvrir sans Établi : [docs/sauvegardes.md](docs/sauvegardes.md).

## Travailler avec Claude

Dans **Réglages → Claude**, « Ajouter Établi à Claude » ouvre l'[application Claude pour Linux](https://code.claude.com/docs/en/desktop-linux), qui propose d'installer le connecteur. Ensuite, depuis une conversation, Claude peut :

- chercher dans vos courriers, vos CV et vos fiches, et les lire ;
- écrire ou modifier un courrier ou un CV : l'adresse vient de la candidature, l'expéditeur de votre fiche ;
- noter un appel ou une réponse dans le suivi, et fixer la suite.

Il ne peut rien supprimer ni envoyer, et ne fait pas de PDF : ce qu'il écrit est marqué « par Claude, à relire ». Avant chaque modification, la version d'avant est gardée : dans **Plus → Versions gardées** pour un document, dans `.historique/candidatures` pour le suivi. Si le document est ouvert, sa fenêtre suit, et ce que vous tapez en même temps reste.

Le connecteur tourne sur votre ordinateur : il répond quand l'ordinateur est allumé et l'application Claude ouverte. **Ce que Claude lit entre dans la conversation**, comme si vous l'aviez collé. Le coffre, les pages ajoutées, les PDF assemblés et votre signature restent hors de sa portée.

<details><summary>Sans l'extension, ou avec Claude Code</summary>

- **Claude Code** : `claude mcp add --scope user etabli -- /usr/bin/etabli-connecteur` ajoute le connecteur à tous vos projets.
- **L'application Claude, à la main** : dans `~/.config/Claude/claude_desktop_config.json`, puis relancez-la :

  ```json
  { "mcpServers": { "etabli": { "command": "/usr/bin/etabli-connecteur" } } }
  ```

</details>

## Où sont vos fichiers

Dans `~/Documents/Etabli`, en fichiers ordinaires :

```
Courriers/      un .json à rouvrir dans Établi, un .pdf à envoyer
CV/             de la même façon
PDF/            de la même façon, avec une copie des fichiers réunis
Coffre/         vos papiers chiffrés, si vous avez créé un coffre
Candidatures/   le suivi, et les fichiers joints aux fiches
Pages/          les pages ajoutées, avec leurs données et leurs versions
Fichiers/       ce que les pages ont produit, et les PDF importés
fiche.json      votre identité, reprise par chaque nouveau document
accueil.json    la disposition de l'accueil
.historique/    chaque PDF fait, avec son contenu, et les versions d'avant
```

Pour changer d'ordinateur, copiez ce dossier au même endroit, ou reprenez une [sauvegarde](#les-sauvegardes). Établi ne se connecte que pour demander sa dernière version, vers les endroits où vous avez choisi de sauvegarder, et pour prouver la date d'un document si vous le demandez : une empreinte part alors, jamais le document. Le correcteur orthographique marche hors connexion.

## Ajouter une page HTML

Déposez un fichier `.html` sur la rubrique **Pages**, ou ouvrez-le avec Établi.

- Elle garde ses données (`localStorage`) d'une ouverture à l'autre, et d'un ordinateur à l'autre avec le dossier.
- Ce qu'elle télécharge va dans `Fichiers/<son titre>/`. Son bouton « Imprimer » y range un PDF.
- Un fichier du même titre est sa nouvelle version. L'ancienne reste gardée, et se remet en service.
- Elle est isolée : elle ne voit ni vos documents, ni les autres pages. Elle garde son propre accès à Internet, comme dans un navigateur.

## Publier

Chaque changement sur `main` lance les essais, fabrique le paquet, l'installe avec la ligne ci-dessus, le conduit comme une personne, puis publie le site et le dépôt apt sur GitHub Pages. À faire une fois :

1. **L'adresse** : dans les réglages DNS d'`aslak.fr`, un enregistrement CNAME `etabli` vers `dutchki.github.io`. Chez Cloudflare, en « DNS only » : sinon GitHub ne peut pas créer le certificat HTTPS.
2. **Activer Pages** : Settings → Pages → Source : **GitHub Actions**, puis Custom domain : `etabli.aslak.fr`.
3. **Créer la clé qui signe les paquets**, sur votre ordinateur :

   ```bash
   gpg --batch --passphrase '' --quick-gen-key "Établi APT (Dutchki)" ed25519 sign never
   gpg --armor --export-secret-keys "Établi APT (Dutchki)"
   ```

   La première commande crée une clé sans mot de passe, qui ne sert qu'à signer et n'expire pas. La seconde affiche sa partie privée.
4. **La donner à GitHub** : Settings → Secrets and variables → Actions → New repository secret, nom `ETABLI_GPG_KEY`, et comme valeur tout ce que la seconde commande a affiché.
5. **Relancer** : Actions → Essais et publication → Run workflow.

Sans la clé, le dépôt apt n'est pas publié : la même ligne installe alors le paquet seul, et il faut la relancer pour mettre à jour. Une autre adresse : `ETABLI_SITE_URL`, dans `paquet/site.sh` et `principal/maj.js`.

## Développer

```bash
npm ci
npx --no install-electron    # télécharge Electron
npm start                    # lance Établi
npm test                     # les essais du code
npm run parcours             # conduit la vraie application (xvfb-run -a sans écran)
bash outils/sous-wayland.sh npm run parcours    # la même chose, sous Wayland
npm run deb                  # fabrique le paquet dans sortie/
```

Pour essayer sans toucher à vos documents : `ETABLI_DOSSIER=/tmp/essai ETABLI_CONFIG=/tmp/essai-config npm start`.

Les règles du dépôt sont dans [CLAUDE.md](CLAUDE.md), les choix dans [DECISIONS.md](DECISIONS.md).

## Licences

L'interface suit le système de design ASALAS : le nom et le logotype ASALAS sont réservés. Les polices sont sous licence SIL OFL 1.1 ([documents](interface/polices/LICENCES.txt), [interface](interface/asalas/polices/LICENCES.txt)). Le [moteur PDF](interface/moteur-pdf/LICENCES.txt) réunit PDF.js, de Mozilla (Apache 2.0), et pdf-lib (MIT). Les sauvegardes sont faites par [restic](https://restic.net) (BSD), que le paquet installe à côté. Le coffre chiffre avec [typage](https://github.com/FiloSottile/typage) (BSD) et les bibliothèques [noble](https://paulmillr.com/noble/) (MIT). Les [dictionnaires](dictionnaires/LICENCES.txt) du correcteur sont ceux que publie Electron, lui-même sous licence MIT.
