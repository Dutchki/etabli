# Les sauvegardes, en détail

Ce qui est sauvegardé, où, avec quelle clé, et comment tout retrouver, avec Établi ou sans lui.

## Trois copies, deux supports, une ailleurs

| Endroit | Contre quoi il protège | Ce qu'il ne fait pas |
| --- | --- | --- |
| **Cet ordinateur**, dans `~/.local/share/etabli/sauvegardes` | Un fichier effacé, une version perdue | Rien si le disque tombe en panne |
| **Un disque ou une clé USB** | Une panne, un vol de l'ordinateur ; débranché, il est hors d'atteinte | Il faut penser à le brancher |
| **Un serveur à la maison**, par SSH | Une panne ; et un ordinateur piraté ne peut pas y effacer les sauvegardes d'avant | Un incendie, un cambriolage |
| **Proton Drive** | Ce qui arrive à la maison | Qui prend la main sur le compte Proton peut y supprimer |

C'est la règle « 3-2-1 », que recommande [l'ANSSI](https://cyber.gouv.fr/sites/default/files/document/anssi_essentiels_sauvegarde-si_v1.1.pdf) : trois copies, sur deux supports, dont une hors de chez soi.

## Ce qui se passe

- **Tout le dossier d'Établi** est sauvegardé, coffre compris. L'image en est prise d'un coup, en quelques millisecondes, sans gêner l'application.
- **Une fois par heure**, si quelque chose a changé. Le système s'en charge, Établi ouvert ou non ; une heure manquée se rattrape. `systemctl --user list-timers` montre la prochaine.
- **Toutes les versions sont gardées.** [restic](https://restic.net) ne stocke que ce qui change : des années de courriers et de CV tiennent dans peu de place.
- **Chaque semaine**, la structure de chaque dépôt est relue. **Chaque mois**, Établi en refait une vraie restauration et la compare fichier par fichier. Pour Proton, il redescend tout et vérifie chaque empreinte.
- **L'accueil prévient** quand un endroit pose problème, ou n'a rien reçu depuis une semaine (un mois pour un disque).

## Le chiffrement

Rien ne quitte l'ordinateur en clair.

1. **restic** chiffre tout avant d'écrire où que ce soit (AES-256, chaque bloc authentifié). La clé : 24 mots, 256 bits, tirés au hasard.
2. **Le coffre** est déjà chiffré par sa propre phrase : dans une sauvegarde, il l'est deux fois. Les 24 mots des sauvegardes ne l'ouvrent pas.
3. **Proton** ajoute son propre chiffrement ; sur le trajet du serveur, c'est SSH.

**Les 24 mots sont sur cet ordinateur**, dans `~/.config/etabli/sauvegardes.json`, lisible par votre compte seul : sans eux, rien ne se sauvegarderait tout seul. Ils n'ouvrent rien de plus que ce qui est déjà en clair dans vos documents. Ils sont aussi sur **votre feuille de secours**, la seule façon de rouvrir les sauvegardes si l'ordinateur est perdu.

## Le serveur

La ligne à taper sur le serveur télécharge [ce script](../paquet/serveur) et l'exécute avec `sudo`. Il :

- crée un compte `etabli-sauvegardes`, sans mot de passe possible ;
- y dépose la clé SSH d'Établi, faite pour cela seul, avec une **commande forcée** : quoi qu'on lui demande, elle ne lance que `rclone serve restic --append-only`, sur un seul dossier. Ni terminal, ni redirection, ni suppression ;
- installe `rclone` s'il manque ;
- affiche l'identité du serveur, à coller dans Établi, qui refusera d'en joindre un autre.

Les sauvegardes sont dans `/var/lib/etabli-sauvegardes/depots`. Pour retirer l'accès : la même ligne, avec `--retirer` à la place du reste.

## Proton Drive

Établi se sert de [l'outil officiel de Proton pour Linux](https://proton.me/blog/proton-drive-cli). Il le télécharge sur leur site et refuse tout fichier dont l'empreinte n'est pas celle qu'ils ont publiée. La connexion se fait dans le navigateur ; l'outil la garde dans le trousseau du système.

Le dépôt de cet ordinateur est recopié dans `Etabli/`, sur le Drive. Ses fichiers ne changent jamais et portent leur empreinte pour nom : Établi envoie ceux qui manquent, sans jamais rien remplacer ni supprimer. Une version n'est envoyée qu'après tout ce qu'elle contient.

## Tout retrouver

**Un fichier.** Outils, Sauvegardes, « Retrouver » à côté d'un endroit : choisissez la version, cherchez, ressortez. Rien n'est remplacé, tout revient dans un nouveau dossier de Téléchargements.

**Un document effacé du coffre.** Ressortez « Le coffre, en entier » d'une version d'avant. Puis, dans la fenêtre du coffre : Sécurité, « Un coffre d'avant », et choisissez ce dossier.

**Un nouvel ordinateur.** Installez Établi, puis Outils, Sauvegardes, « J'ai déjà des sauvegardes », et tapez les 24 mots. Ajoutez l'endroit où elles sont, choisissez « Retrouver », puis « Tout remettre en place ». Pour le serveur, il faut y relancer la ligne : le nouvel ordinateur a une nouvelle clé SSH.

## Sans Établi

Il faut `restic` (paquet `restic` de Debian et d'Ubuntu), et le dossier du dépôt : celui du disque, celui du serveur, ou celui de Proton Drive, téléchargé en entier.

```bash
restic -r <dépôt> snapshots
```

Demande un mot de passe : les 24 mots, en minuscules, avec un tiret entre deux. Affiche les versions.

```bash
restic -r <dépôt> restore latest --target retour
```

Ressort la dernière dans le dossier `retour`. Un numéro de version à la place de `latest` ressort celle-là.

## Dans un terminal

```bash
etabli-sauvegarde              # sauvegarde partout où quelque chose a changé
etabli-sauvegarde --essayer    # vérifie tout, et refait une vraie restauration de chaque endroit
etabli-sauvegarde --etat       # où on en est
journalctl --user -u etabli-sauvegarde    # les derniers passages ; aucun nom de fichier n'y est écrit
```

## Faire de la place

Établi ne supprime jamais une version. Si un dépôt devient trop gros, restic sait n'en garder que certaines ; sur le serveur, il faut le faire depuis le serveur, en administrateur :

```bash
restic -r <dépôt> forget --keep-daily 30 --keep-monthly 24 --prune
```

`--keep-daily 30` garde une version par jour sur trente jours, `--keep-monthly 24` une par mois sur deux ans ; `--prune` efface le reste.

## Une feuille perdue, ou vue par quelqu'un

Qui a la feuille et une copie des sauvegardes lit tout, sauf le coffre. Pour repartir avec une autre clé : « Suspendre », puis renommez `~/.config/etabli/sauvegardes.json` et `~/.local/share/etabli/sauvegardes`, et recommencez. Supprimez les anciennes sauvegardes là où quelqu'un pourrait les lire.
