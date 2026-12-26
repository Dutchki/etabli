# Les décisions

Ce qui a été choisi, et pourquoi. Une décision qui change se corrige ici.

## 26 décembre 2026, le scanner et les clés

- **SANE, et rien d'autre.** C'est ce que Debian emploie pour tous les scanners. Une application web de plus sur le serveur aurait marché aussi ; mais une page numérisée y serait passée en clair, dans un dossier et sur le réseau.
- **Par SSH, avec une clé à part de celle des sauvegardes.** Chacune ne peut qu'une chose. Une clé volée numériserait ce qui est sur la vitre ; elle ne lirait aucune sauvegarde.
- **La page est montrée à mesure**, comme sur la vitre. Une minute d'attente devant une fenêtre vide ferait croire que rien ne marche.
- **Le scanner ne part que dans les dix secondes qui suivent un vrai geste** dans la fenêtre, vu par le processus principal, et la barre de titre dit qu'il tourne. Un PDF piégé, qui aurait pris la main sur la fenêtre où il s'ouvre, ne pourrait donc pas numériser en cachette ce qui est resté sur la vitre ; il pourrait encore profiter d'un clic, au vu de tous. Dans le coffre, l'atelier n'a pas ce droit du tout : c'est la fenêtre du coffre qui numérise.
- **Le papier blanchi par défaut.** Ses teintes sont étirées : ce qui s'en distingue à peine, un trait de crayon très pâle, peut partir avec lui. L'aperçu le montre, et la case se décoche. Une photo, un fond coloré, une page où quelque chose est plus clair que le fond n'y passent pas.
- **Un serveur ne numérise qu'avec un scanner qu'il a trouvé lui-même.** Des pilotes prennent aussi une adresse : une clé volée aurait pu faire envoyer de là-bas des demandes à d'autres appareils.
- **Une clé s'ajoute à la phrase, elle ne la remplace pas.** Une clé se perd, se casse, reste au travail. La phrase et la feuille ouvrent toujours.
- **Une clé USB ordinaire, tout en disant ce qu'elle vaut.** Elle se copie : à qui l'a eue en main, il ne reste que le code. D'où huit caractères au moins, sans date ni suite, et le même coût par essai que la phrase. Sans elle, en revanche, l'ordinateur volé ne donne rien à deviner.
- **Pas besoin de la formater.** Un petit fichier suffit, et elle sert encore à autre chose. L'effacer n'aurait rien protégé de plus.
- **Un petit programme à part va lire la clé USB**, et y écrire. Une clé qui s'use peut ne plus jamais répondre, et le système retient alors qui l'interroge, même tué : le gardien aurait gardé la clé du coffre en mémoire, et la phrase n'aurait plus ouvert.
- **Une clé qui ne donne pas les mots de la liste est refusée**, sans rien écrire. La phrase, elle, ouvre ce qu'elle peut : c'est le dernier recours. Une clé n'en est pas un.
- **Son numéro de série n'est pas mêlé au secret.** Celui qui copie la clé le copie aussi ; et des clés le changent d'une prise à l'autre.
- **La clé de sécurité fait le calcul elle-même** (`hmac-secret`), avec le format et les règles de la bibliothèque `age` : son greffon ouvre le coffre sans Établi. Il ne marche qu'avec le code (`credProtect` 3) : une clé qui ne sait pas l'imposer est refusée.
- **Les outils de Debian lui parlent**, pas le navigateur : dans une application, Chromium n'a pas de fenêtre pour demander le code. Et pas de bibliothèque à compiler.
- **Retirée, le coffre se verrouille.** C'est le geste le plus simple pour partir. Une case le change.
- **Avec la clé et son code, on peut mettre une autre phrase.** Qui les a tient déjà les 24 mots. Le refuser n'aurait rien protégé, et aurait tout perdu pour qui a oublié sa phrase, le jour où la clé se casse.
- **En ajouter une demande la phrase** : un coffre laissé ouvert ne donne pas de clé à qui passe.
- **Changer la clé du coffre les retire toutes.** Elles donnent les anciens mots, et une clé de sécurité ne se refait pas sans qu'on la touche.

## 26 décembre 2026, écrire, ranger, signer au même endroit

- **La grille d'abord.** On reconnaît une page à sa forme avant de lire son nom. L'arbre, les colonnes et la liste sont à un clic, et le choix reste.
- **Un dossier est un chemin**, « Maison/Factures », douze niveaux au plus, et non un dossier du disque. Renommer n'est qu'une écriture ; les fichiers ne bougent pas, et le connecteur de Claude les retrouve.
- **Un clic sur un PDF l'ouvre dans Établi**, pas dans la visionneuse du système : c'est là qu'on peut le remplir et le signer.
- **Ctrl+P imprime.** Il enregistrait le PDF ; Ctrl+S le fait maintenant, comme partout.
- **L'impression passe par `lp`, sans fenêtre du système.** Celle de Chromium remet la feuille à l'échelle, et l'adresse sort de la fenêtre de l'enveloppe. Ici, elle est à sa taille, mesurée au demi-millimètre.
- **Un seul carnet**, avec une ou plusieurs adresses par contact, et non un carnet d'adresses à côté d'un carnet de contacts : la même personne serait dans les deux.
- **Le carnet et les mots de passe sont des documents du coffre**, au même format. Pas de seconde base chiffrée : même clé, mêmes essais, mêmes sauvegardes, et ils se rouvrent sans Établi.
- **Un contact sort un par un, choisi à la main dans la fenêtre du coffre.** Le reste d'Établi ne peut ni lister ni chercher : il attend.
- **Un papier du coffre ne va pas à l'atelier PDF ; c'est l'atelier qui va au coffre.** Sinon, une pièce d'identité serait recopiée en clair dans `PDF/.sources`.
- **L'atelier du coffre est traité comme un inconnu.** Il lit des PDF venus de n'importe où : il a son propre programme, et ne demande que ce qui est sur une courte liste.
- **L'atelier du coffre n'a que les pages qu'on lui a données**, et c'est la fenêtre qui en tient la liste. Relue dans ce qu'il écrit, elle lui aurait donné, une fois rouvert, le fichier de tout mot de passe deviné : son empreinte se calcule.
- **La présence se juge hors des pages.** Une page qui annonce « on est là » ne compte qu'un quart d'heure : un document piégé aurait tenu le coffre ouvert.
- **Entrée ne valide pas une fenêtre que l'atelier a fait ouvrir.** Il choisit son moment, et pourrait prendre celui où l'on tape. Il faut un clic, ou aller au bouton. Et il n'en ouvre qu'une à la fois.
- **Effacer un original ne casse pas le PDF signé qui en vient.** Ses pages restent avec le travail qui les montre, sans leur note ni leur dossier, et on vous le dit.
- **Ce qui n'a pas de case dans le carnet va dans la note**, avec son nom. Un import qui laisse tomber un surnom ou une deuxième adresse, puis propose de jeter le fichier, perd des choses sans le dire.
- **Le presse-papiers se vide si c'est encore le mot de passe qui y est**, reconnu à son empreinte. Ce qu'on a copié depuis reste.
- **Établi reste en mémoire trente secondes de plus** quand tout est fermé et qu'un mot de passe vient d'être copié. On peut ainsi copier, fermer, coller ; et GNOME, qui reprend ce que contenait le presse-papiers d'un programme fini, n'a plus rien à reprendre. Sous Wayland, GNOME remet même un texte qu'on vient d'effacer : Établi y met alors une espace, ce qui demande d'avoir la main ; une fenêtre d'un pixel la prend vingt millisecondes.
- **Fermer une fenêtre dont le disque a refusé le texte pose la question.** Elle se fermait au bout de deux secondes, avec ce qu'on venait de taper.
- **Pas de saisie automatique dans les sites.** Elle demanderait une extension de navigateur, et une porte ouverte sur le coffre.
- **Les textes restent fermés à Claude**, comme les PDF : ce qu'il lit entre dans la conversation, et un texte libre peut tout contenir.

## 25 décembre 2026, les exemplaires

- **La marque ne dit pas à qui elle est.** Dix chiffres au hasard : le nom reste dans le coffre. Un code qui le porterait le dirait à tout le monde, et serait plus gros.
- **On reconnaît, on ne lit pas.** Le coffre connaît les références qu'il a données, et cherche à laquelle une marque abîmée ressemble. À la même taille, un lecteur de codes ordinaire abandonne bien avant.
- **Un code de la norme quand même**, et ses chiffres à côté : n'importe quel lecteur le lit quand il est net, et l'œil quand plus rien d'autre ne le peut.
- **Un Data Matrix, pas un QR.** À cinq millimètres, ses cases ont trois fois la surface de celles du plus petit QR ordinaire (12 de côté contre 21).
- **Rien de caché dans l'espacement des mots.** Cela change la mise en page, ne se vérifie pas à l'œil, et tient mal à une photocopie.
- **Un exemplaire est un document du coffre**, pas une ligne dans un registre à part. Il a donc déjà tout : la relecture, la corbeille, le changement de clé, les sauvegardes. Et sa copie exacte est la meilleure des preuves.
- **Il est au coffre avant d'être dehors.** Un exemplaire parti sans y être ne dirait rien à personne. Le fichier est écrit en entier à côté de sa place, inscrit, puis nommé : essayé en coupant avant chaque appel au disque.
- **La référence cachée est faite pour l'usage, pas pour un expert.** Cinq points sans longueur sur chaque page, parce que Ghostscript les garde et qu'il est derrière beaucoup d'outils qui allègent les PDF. Du texte invisible aurait tenu aussi, mais un tri de CV l'aurait lu.
- **Le nom du fichier dit à qui il est** (« bail - Agence Exemple.pdf »), et son titre, non. Deux exemplaires du même document ne se confondent pas sur l'ordinateur, et celui qui le reçoit ne le lit pas dans ses propriétés.
- **Une version datée ne va pas à la corbeille.** Elle y serait effacée après trente jours, et sa preuve avec elle.
- **La signature et la date sont éteintes au départ.** Un avertissement d'Acrobat sur un CV ferait plus de mal que de bien : elles servent là où on veut une preuve.
- **OpenTimestamps, plutôt qu'un service d'horodatage** : pas de compte, personne à croire, et une preuve qui tient si le service ferme. Le format est lu et écrit ici, en une centaine de lignes, et comparé à l'outil officiel.
- **Un bloc doit avoir coûté ce que coûte un bloc.** Un explorateur qui mentirait devrait refaire ce travail : la preuve ne repose donc pas sur lui.
- **Un exemplaire se propose, il ne se fait pas tout seul.** D'un courrier, la case ouvre le coffre et remplit le nom ; la personne enregistre. Le reste d'Établi n'apprend rien du coffre.

## 25 décembre 2026, les dossiers

- **Un dossier est un nom porté par ses documents**, pas un dossier du disque : les fichiers ne bougent pas, et un document ouvert ne change pas sous les yeux de qui l'écrit. Il apparaît avec son premier document, et part avec le dernier.
- **Dans Documents, les noms sont dans `dossiers.json`**, pas dans chaque document : ranger ne change ni sa date, ni son contenu. Dans le coffre, ils sont dans la liste chiffrée ; ce qui est replié s'oublie au verrouillage, parce qu'un nom de dossier en dit déjà beaucoup.
- **Ce qui va de soi se range seul** : le courrier d'une candidature sous l'entreprise. Sans cela, la vue par dossier serait vide le premier jour.
- **Un filtre ignore les dossiers.** On cherche une pièce d'identité, pas l'endroit où elle est. Le type d'un papier est donc à part de son dossier ; il se devine, et dans le doute ne dit rien : un papier non classé se voit, un papier mal classé se perd.

## 25 décembre 2026, les sauvegardes

- **restic, pas un format à nous.** Il est éprouvé, chiffre avant d'écrire, ne garde qu'une fois ce qui se répète, et rouvre tout sans Établi. Le paquet en dépend.
- **La clé des sauvegardes n'est pas celle du coffre.** Elle est sur l'ordinateur, pour que tout se fasse sans personne ; le coffre, lui, ne s'ouvre qu'avec quelqu'un. Il est donc chiffré deux fois dans une sauvegarde.
- **Le serveur n'accepte que des ajouts.** Une clé SSH à part, une commande forcée, un dépôt « append-only » : un ordinateur piraté n'efface pas les sauvegardes d'avant.
- **L'identité du serveur se colle à la main**, elle ne s'apprend pas à la première connexion : c'est là qu'on se ferait avoir.
- **L'outil officiel de Proton, pas rclone.** Le module Proton de rclone est reconstitué, et a [abîmé des dépôts restic](https://github.com/rclone/rclone/issues/9722). Le dépôt de l'ordinateur est recopié tel quel : ses fichiers ne changent jamais, et portent leur empreinte.
- **L'outil de Proton est téléchargé à la demande**, à une version choisie et vérifiée : le livrer dans le paquet obligerait tout le monde à le recevoir.
- **Rien n'est jamais supprimé d'un dépôt.** Quelques documents par jour ne prennent pas de place ; une règle d'effacement mal réglée, si. Et une règle se trompe : un ordinateur piraté peut ajouter de fausses versions pour faire partir les vraies.
- **Une restauration d'essai chaque mois** : c'est la seule preuve qu'une sauvegarde en est une.
- **Une image du dossier, faite de liens**, avant chaque passage : le coffre et sa liste sont toujours du même instant.
- **« À jour » se prouve, il ne se suppose pas.** L'empreinte du dossier est notée avant de commencer, et un endroit n'est à jour que s'il a reçu celle-là. Une erreur trouvée ne s'efface que par une vérification réussie.
- **Un dossier vidé d'un coup ne se sauvegarde pas sans demander.** La dernière version est celle qu'on reprend le jour où tout va mal : elle ne doit pas être vide.
- **Le Drive a raison contre nos notes.** Se souvenir de ce qu'on a envoyé ne dit rien de ce qui y est encore : on y regarde.
- **Une copie abîmée sur Proton se refait à côté**, elle ne se répare pas : le reste de l'ancienne peut servir. Mais seulement si elle est abîmée : une coupure du réseau n'est pas un verdict, et tout renvoyer coûte cher.
- **On demande à l'endroit, pas au cache.** restic garde ici une copie de ce qui est là-bas, et répond avec elle : il dirait qu'une version y est encore quand elle n'y est plus. La liste des versions vient donc de l'endroit, et la restauration d'essai se fait sans le cache.
- **Un long envoi s'arrête toutes les quarante-cinq minutes.** Il ne doit pas empêcher ce qui vient d'être écrit d'être sauvegardé ailleurs.
- **Suspendues, l'accueil le dit.** Des sauvegardes arrêtées et oubliées, c'est comme ne pas en avoir.
- **Les deux feuilles de secours ne se confondent pas** : leurs 24 mots n'ont pas le même contrôle. La clé du coffre, tapée au mauvais endroit, finirait sinon en clair dans les réglages.
- **Chaque demande a son propre passage.** Celle qui arrive pendant qu'un autre tourne attend : la réponse de l'un ne vaut pas pour l'autre.

## 24 décembre 2026, le coffre

- **Le format age, écrit par la bibliothèque de son auteur.** Aucune cryptographie maison, et l'outil `age` des distributions ouvre le coffre sans Établi. La version est figée au numéro près.
- **Un secret partagé, pas une clé publique.** age sait faire les deux. Avec une clé publique, n'importe qui pourrait déposer un faux document, et un ordinateur quantique pourrait un jour la casser. Avec la phrase et 24 mots, ni l'un ni l'autre.
- **La phrase est tirée au hasard, et c'est la seule acceptée.** Tout le reste ne vaut que ce qu'elle vaut : 88 bits pour huit mots, un gigaoctet de mémoire par essai. Une phrase inventée devrait être bien plus longue pour valoir autant, et aucun calcul ne dit vraiment ce qu'elle vaut : « janvier février mars… » passait notre première jauge.
- **Une feuille de secours plutôt qu'une question secrète.** Rien n'est gardé ailleurs, et il n'y a pas de porte de derrière. En deux moitiés pour qui craint qu'on trouve la feuille.
- **La clé vit dans un programme à part, et verrouiller, c'est le tuer.** JavaScript ne sait pas effacer une clé de la mémoire ; finir, si.
- **Chaque document s'ouvre dans un cadre à lui**, à une adresse au hasard et dans un autre programme : un PDF vient de n'importe où, et n'a pas à voir les autres.
- **Une seule chose à la fois, et relire avant de dire que c'est fait.** Un ajout pendant un changement de clé se perdait ; il attend maintenant.
- **Un fichier qui s'ouvre n'est jamais effacé sans qu'on l'ait demandé.** Deux versions du même document : la plus récente reste, l'autre va à la corbeille du coffre. Un fichier qui n'est pas à nous, posé là à la main, reste, quoi qu'on fasse du coffre.
- **Des mots tapés doivent ouvrir plus de fichiers qu'ils n'en laissent fermés.** Une vieille feuille ouvre peut-être un document repris d'une vieille sauvegarde ; elle aurait alors remplacé la clé de tous les autres.
- **Le changement de clé est annoncé avant d'être fait**, dans la mémoire de l'ordinateur. Une coupure juste après l'échange ne fait donc pas croire que quelqu'un a remplacé le coffre.
- **Un disque plein n'empêche pas de lire**, et une ouverture qui échoue ne laisse pas la clé en mémoire.
- **Sans corbeille, l'original reste où il est.** Le mettre ailleurs « en attendant », ce serait une copie en clair de plus.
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
