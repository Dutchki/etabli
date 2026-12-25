# Les décisions

Ce qui a été choisi, et pourquoi. Une décision qui change se corrige ici.

## 25 décembre 2026, les sauvegardes

- **restic, pas un format à nous.** Il est éprouvé, chiffre avant d'écrire, ne garde qu'une fois ce qui se répète, et rouvre tout sans Établi. Le paquet en dépend.
- **La clé des sauvegardes n'est pas celle du coffre.** Elle est sur l'ordinateur, pour que tout se fasse sans personne ; le coffre, lui, ne s'ouvre qu'avec quelqu'un. Il est donc chiffré deux fois dans une sauvegarde.
- **Le serveur n'accepte que des ajouts.** Une clé SSH à part, une commande forcée, un dépôt « append-only » : un ordinateur piraté n'efface pas les sauvegardes d'avant.
- **L'identité du serveur se colle à la main**, elle ne s'apprend pas à la première connexion : c'est là qu'on se ferait avoir.
- **L'outil officiel de Proton, pas rclone.** Le module Proton de rclone est reconstitué, et a [abîmé des dépôts restic](https://github.com/rclone/rclone/issues/9722). Le dépôt de l'ordinateur est recopié tel quel : ses fichiers ne changent jamais, et portent leur empreinte.
- **L'outil de Proton est téléchargé à la demande**, à une version choisie et vérifiée : le livrer dans le paquet obligerait tout le monde à le recevoir.
- **Rien n'est jamais supprimé d'un dépôt.** Quelques documents par jour ne prennent pas de place ; une règle d'effacement mal réglée, si.
- **Une restauration d'essai chaque mois** : c'est la seule preuve qu'une sauvegarde en est une.
- **Une image du dossier, faite de liens**, avant chaque passage : le coffre et sa liste sont toujours du même instant.

## 24 décembre 2026, le coffre

- **Le format age, écrit par la bibliothèque de son auteur.** Aucune cryptographie maison, et l'outil `age` des distributions ouvre le coffre sans Établi. La version est figée au numéro près.
- **Un secret partagé, pas une clé publique.** age sait faire les deux. Avec une clé publique, n'importe qui pourrait déposer un faux document, et un ordinateur quantique pourrait un jour la casser. Avec la phrase et 24 mots, ni l'un ni l'autre.
- **La phrase est tirée au hasard, et une phrase faible est refusée.** Tout le reste ne vaut que ce qu'elle vaut : 88 bits pour huit mots, 80 au moins. Un gigaoctet de mémoire par essai.
- **Une feuille de secours plutôt qu'une question secrète.** Rien n'est gardé ailleurs, et il n'y a pas de porte de derrière. En deux moitiés pour qui craint qu'on trouve la feuille.
- **La clé vit dans un programme à part, et verrouiller, c'est le tuer.** JavaScript ne sait pas effacer une clé de la mémoire ; finir, si.
- **Les documents s'ouvrent dans un cadre isolé**, à une autre adresse et dans un autre programme : un PDF vient de n'importe où.
- **Fermé à Claude, et sans réglage pour l'ouvrir.** Ce qu'il lit entre dans la conversation : une pièce d'identité n'a rien à y faire.
- **Rien n'est effacé tout de suite** : trente jours de corbeille, vingt listes gardées, et une nouvelle clé n'est en place qu'une fois tout relu.
- **Pas de clé matérielle** (YubiKey) pour l'instant : elle peut s'ajouter à la phrase sans changer le format.

## 24 décembre 2026, l'accueil

- **Outils et Pages sont deux rubriques.** Un outil fabrique des documents ; une page garde ses propres données. Le suivi des candidatures est donc une page, livrée avec Établi.
- **La disposition est dans `accueil.json`**, avec les documents : elle suit le dossier d'un ordinateur à l'autre, et entre dans les sauvegardes.
- **Tant que rien n'est choisi, tout est là**, et une page ajoutée apparaît seule. Un accueil rangé à la main ne change plus tout seul : Établi propose.

## 24 décembre 2026, l'atelier PDF

- **PDF.js pour lire, pdf-lib pour écrire.** Aucun des deux ne suffit : pdf-lib seul rate les fichiers protégés ou abîmés, PDF.js seul ne pose rien sur une page. PDF.js, le moteur de Firefox, réunit les pages et rend un fichier propre ; pdf-lib y ajoute le reste. Essayé sur 1 126 PDF difficiles, ceux des essais de Mozilla : 1 100 se réunissent, 11 demandent un mot de passe, le reste est dit ou repris en images.
- **Pas de modification du texte d'un PDF.** Un PDF n'a pas de paragraphes, seulement des lettres posées : le résultat serait souvent faux, sans que cela se voie.
- **Ce qui est posé est imprimé par Chromium**, avec les mêmes styles qu'à l'écran : ce qu'on voit est ce qu'on envoie, dans toutes les écritures.
- **Une réponse que le fichier ne sait pas dessiner est dessinée ici.** « Łukasz », ou un formulaire qui laisse le lecteur faire : Chrome y montre une case vide.
- **Une page qui manque arrête tout.** Le nombre de pages est vérifié à l'entrée et à la sortie : jamais un dossier incomplet sans le dire.
- **Le filigrane d'une pièce d'identité devient une image avec elle.** Posé par-dessus, il s'enlève en deux clics.
- **Les fichiers apportés sont copiés**, sous leur empreinte, au premier enregistrement. L'original peut être déplacé ou supprimé. Les copies partent avec le dernier assemblage qui les emploie.
- **Les PDF assemblés sont fermés à Claude** : ils portent des pièces d'identité, et ce qu'il lit entre dans la conversation.
- **Les programmes d'un PDF ne sont jamais lancés**, et ses liens ne mènent nulle part. Seuls les décodeurs d'images de PDF.js ont le droit au code compilé.

## 24 décembre 2026, première version

- **Une application, pas un site.** Les outils HTML posaient un problème de fichiers : plusieurs copies, des données dans le navigateur, des PDF dispersés. Une application écrit où il faut.
- **Electron, sans étape de construction.** Les outils existaient en HTML, et leur mise en page tenait au millimètre dans Chrome. Le code publié est le code lu.
- **Des fichiers ordinaires dans `~/Documents/Etabli`**, pas de base de données : lisibles sans Établi, faciles à copier et à sauvegarder.
- **Code public, données privées.** Le dépôt ne contient que des exemples inventés ; les données entrent par l'import. Un essai le vérifie.
- **Un PDF par clic, rangé à côté du document.** Pas de fenêtre d'impression : c'est là que les fichiers se perdaient. Chaque PDF est gardé avec le contenu qui l'a produit.
- **Une page du même titre est une nouvelle version.** C'est la règle qui règle le « lequel est le bon ? ». Les anciennes restent gardées.
- **Une page ajoutée est isolée** : sa session, aucune porte vers Établi. N'importe quel HTML peut être ajouté.
- **Le quiz n'est pas dans le dépôt.** Il entre comme une page : ses questions restent sur l'ordinateur.
- **Les mises à jour par apt**, comme `pense` : un dépôt signé sur GitHub Pages. L'application prévient, elle n'installe rien.
- **Les CV et les courriers gardent leur propre dessin.** Le système ASALAS habille l'interface, pas les documents envoyés.
- **Le correcteur orthographique est livré** : sans cela, Chromium irait chercher ses dictionnaires chez Google.
- **Les polices des documents sont livrées** (équivalents libres de mêmes dimensions) : un courrier tombe pareil sur tous les ordinateurs, sans connexion.

## 24 décembre 2026, Claude dans Établi

- **Un connecteur sur l'ordinateur, pas une adresse sur Internet.** Une adresse marcherait aussi ordinateur éteint, mais il faudrait une copie des CV et des contacts sur un serveur, un compte pour y entrer, et deux copies à tenir égales : le problème qu'Établi règle. Les actions seraient les mêmes ; l'adresse peut venir plus tard.
- **Claude travaille sur les fichiers, sans ouvrir Établi.** L'application Claude lance ses connecteurs sans écran. Le même programme (Electron, en mode Node) lit les mêmes fichiers, avec le même code.
- **Il ne supprime rien, n'envoie rien, ne fait pas de PDF.** Le PDF reste le moment où la personne relit. Une copie est gardée avant chaque changement.
- **Deux changements en même temps se réunissent.** L'écran dit quelle version il avait lue ; si le fichier a changé depuis, les deux sont fusionnés, case par case. Là où les deux ont touché la même case, ce qui est tapé l'emporte, et l'autre version est gardée.
- **Le protocole est écrit ici, sans dépendance** : une centaine de lignes pour un connecteur d'outils, contre une centaine de paquets. Il est essayé avec les clients officiels à chaque changement de protocole.
- **L'extension ne contient que l'adresse du programme.** Le connecteur se met à jour avec le paquet, sans rien réinstaller dans Claude.
