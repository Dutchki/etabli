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

- **Tout le dossier d'Établi** est sauvegardé, coffre compris. L'image en est prise d'un coup, en quelques millisecondes, sans gêner l'application. Un dossier d'Établi (`Fichiers`, `PDF`…) que vous auriez déplacé sur un autre disque et relié d'ici est recopié le temps de la sauvegarde ; si ce disque est absent, ou s'il n'y a pas la place, l'écran le dit. Un lien vers un dossier d'ailleurs est gardé tel quel : ce qu'il montre n'est pas sauvegardé, et l'écran le dit aussi.
- **Une fois par heure**, si quelque chose a changé. Le système s'en charge, Établi ouvert ou non ; une heure manquée se rattrape. `systemctl --user list-timers` montre la prochaine.
- **Toutes les versions sont gardées.** [restic](https://restic.net) ne stocke que ce qui change : des années de courriers et de CV tiennent dans peu de place.
- **Chaque semaine**, Établi relit la structure de chaque dépôt et un quart de ses données, le suivant à chaque fois. **Chaque mois**, il en refait une vraie restauration, comme sur un ordinateur neuf, et la compare fichier par fichier.
- **« À jour » veut dire que l'endroit a reçu votre dossier tel qu'il est**, que cette version-là y est toujours, et qu'aucune vérification n'y a échoué. Une sauvegarde abîmée se dit jusqu'à ce qu'un essai réussisse, même si son disque est débranché.
- **Si le dossier se retrouve vide** alors qu'il ne l'était pas, rien n'est sauvegardé par-dessus : l'accueil vous demande si c'est voulu.
- **L'accueil prévient** quand un endroit pose problème, n'a rien reçu depuis une semaine (un mois pour un disque, deux jours pour cet ordinateur), ou quand les sauvegardes ne vont pas au bout.

## Le chiffrement

Rien ne quitte l'ordinateur en clair.

1. **restic** chiffre tout avant d'écrire où que ce soit (AES-256, chaque bloc authentifié). La clé : 24 mots, 256 bits, tirés au hasard.
2. **Le coffre** est déjà chiffré par sa propre phrase : dans une sauvegarde, il l'est deux fois. Les 24 mots des sauvegardes ne l'ouvrent pas.
3. **Proton** ajoute son propre chiffrement ; sur le trajet du serveur, c'est SSH.

**Les 24 mots sont sur cet ordinateur**, dans `~/.config/etabli/sauvegardes.json`, lisible par votre compte seul : sans eux, rien ne se sauvegarderait tout seul. Ils ouvrent ce qui est déjà en clair dans vos documents, et toutes leurs versions d'avant, même celles que vous avez supprimées depuis. Ils sont aussi sur **votre feuille de secours**, la seule façon de rouvrir les sauvegardes si l'ordinateur est perdu. Ce n'est pas la feuille du coffre : si vous tapez l'une à la place de l'autre, Établi le voit et n'en garde rien.

## Le serveur

La ligne à taper sur le serveur télécharge [ce script](../paquet/serveur) et l'exécute avec `sudo`. Il :

- crée un compte `etabli-sauvegardes`, sans mot de passe possible ;
- y dépose la clé SSH d'Établi, faite pour cela seul, avec une **commande forcée** : quoi qu'on lui demande, elle ne lance que `rclone serve restic --append-only`, sur un seul dossier. Ni terminal, ni redirection, ni suppression ;
- installe `rclone` s'il manque ;
- affiche l'identité du serveur, à coller dans Établi, qui refusera d'en joindre un autre ;
- s'arrête si SSH impose la même commande à tous les comptes (`ForceCommand`), ou s'il ne peut pas dire comment il est réglé : la limite de la clé ne vaudrait peut-être plus. N'ajoutez pas ce réglage ensuite.

Les sauvegardes sont dans `/var/lib/etabli-sauvegardes/depots`. Pour retirer l'accès : la même ligne, avec `--retirer` à la place du reste.

## Proton Drive

Établi se sert de [l'outil officiel de Proton pour Linux](https://proton.me/blog/proton-drive-cli). Il le télécharge sur leur site et refuse tout fichier dont l'empreinte n'est pas celle qu'ils ont publiée. La connexion se fait dans le navigateur ; l'outil la garde dans le trousseau du système.

Le dépôt de cet ordinateur est recopié dans `Etabli/`, sur le Drive, dans un dossier à lui : deux ordinateurs ne se mélangent pas. Ses fichiers ne changent jamais et portent leur empreinte pour nom : Établi envoie ceux qui manquent, et une version seulement après tout ce qu'elle contient.

C'est le Drive qui a raison, pas ce qu'Établi croit y avoir mis :

- **chaque jour**, il regarde si la copie y est toujours. Supprimée, ou sur un autre compte, elle repart en entier ;
- **chaque semaine**, il en compare la liste avec la sienne. Un fichier manquant est renvoyé ; un fichier différent est remplacé, et l'autre va dans la corbeille de Proton ;
- **chaque mois**, il redescend tout, vérifie chaque empreinte, et restaure depuis cette copie. Si elle est abîmée, il en commence une neuve à côté, sans toucher à l'ancienne. Un fichier que Proton n'a pas rendu, lui, n'est pas abîmé pour autant : il est redemandé chaque jour, et au bout de cinq, l'accueil le dit.

Un long envoi (le premier, souvent) se fait par passages de quarante-cinq minutes au plus : entre deux, les autres endroits reçoivent ce qui a changé.

## Tout retrouver

**Un fichier.** Outils, Sauvegardes, « Retrouver » à côté d'un endroit : choisissez la version, cherchez, ressortez. Rien n'est remplacé, tout revient dans un nouveau dossier de Téléchargements.

**Un document effacé du coffre.** Ressortez « Le coffre, en entier » d'une version d'avant. Puis, dans la fenêtre du coffre : Sécurité, « Un coffre d'avant », et choisissez ce dossier.

**Un nouvel ordinateur.** Installez Établi, puis Outils, Sauvegardes, « J'ai déjà des sauvegardes », et tapez les 24 mots. Ajoutez l'endroit où elles sont, choisissez « Retrouver », puis « Tout remettre en place ». Pour le serveur, il faut y relancer la ligne : le nouvel ordinateur a une nouvelle clé SSH. Sur Proton Drive, s'il y a plusieurs copies, Établi ouvre la première qui a une version, et vous laisse choisir.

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

## Quand un endroit est à refaire

« Recommencer ici » apparaît quand la sauvegarde d'un endroit a disparu, s'est abîmée, ou que Proton n'en rend plus une partie. Une neuve commence, et ce qui reste de l'ancienne est mis de côté : à côté d'elle, dans un dossier qui finit par `-avant-` et la date. Sur le serveur, Établi n'en a pas le droit : il donne la commande à y taper.

## Faire de la place

Établi ne supprime jamais une version. Si un dépôt devient trop gros, regardez d'abord ce qu'il contient, puis effacez les versions que vous choisissez, par leur numéro :

```bash
restic -r <dépôt> snapshots
restic -r <dépôt> forget <numéro> <numéro> --prune
```

`snapshots` affiche les versions, leur date et leur numéro ; `forget` oublie celles que vous nommez, et `--prune` rend leur place.

Sur le serveur, faites-le depuis le serveur (`sudo apt install restic` s'il n'y est pas), avec le compte des sauvegardes : sinon Établi ne pourrait plus lire ce que restic y réécrit.

```bash
sudo -u etabli-sauvegardes restic --no-cache -r /var/lib/etabli-sauvegardes/depots/<nom> snapshots
```

N'y employez pas une règle comme « une version par jour » (`--keep-daily`). Qui aurait pris la main sur votre ordinateur ne peut rien effacer là-bas, mais pourrait y ajouter de fausses versions, datées comme il veut : la règle garderait les siennes, et effacerait les vôtres.

## Une feuille perdue, ou vue par quelqu'un

Qui a la feuille et une copie des sauvegardes lit tout, sauf le coffre. Pour repartir avec une autre clé : « Suspendre », fermez Établi, renommez `~/.config/etabli/sauvegardes.json` et `~/.local/share/etabli/sauvegardes`, et recommencez. Supprimez les anciennes sauvegardes là où quelqu'un pourrait les lire.
