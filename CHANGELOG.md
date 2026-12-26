# Les versions

La version d'un paquet est la date de son dernier commit (UTC), par exemple `2026.12.24.1900`.

## 26 décembre 2026, une feuille, une clé

- **Numériser** : une feuille après l'autre, du scanner à un PDF, dans l'atelier ou directement dans le coffre. Chaque page se montre à mesure, se tourne, se retire. Rien n'en est écrit en clair.
- **Un scanner branché à un autre ordinateur** de la maison sert comme s'il était ici : une ligne à y taper, par SSH, avec une clé qui ne peut que numériser.
- **Coffre : l'ouvrir avec une clé USB et un code**, au lieu de la phrase. Établi pose un petit fichier dessus, et ne touche à rien d'autre.
- **Coffre : l'ouvrir avec une clé de sécurité** (YubiKey, ou une autre à la norme FIDO2) et son code. Elle ne se copie pas, et se bloque après huit codes faux.
- **La clé retirée, le coffre se verrouille.** La phrase et la feuille de secours ouvrent toujours ; et si la phrase est oubliée, une clé et son code permettent d'en mettre une autre.
- **Mots de passe** : ceux qui servent à plusieurs endroits se lisent toujours dans le même ordre.

Deux relectures ont cherché à prendre tout cela en défaut : une clé USB qui se fige, une clé d'avant un changement de clé, des pages numérisées juste avant un verrouillage, un serveur hostile. Ce qu'elles ont trouvé est corrigé avant d'être publié, et chaque cas a son essai. Chaque écriture sur le disque, quand on ajoute, retire ou change une clé, a été coupée net, puis refusée : rien ne s'est perdu.

## 26 décembre 2026, écrire, ranger, signer au même endroit

- **Documents se voit de quatre façons** : en grille, avec la première page de chacun ; en arbre ; en colonnes, avec l'aperçu et les actions à droite ; en liste. Les dossiers vont l'un dans l'autre, et existent même vides. Le coffre a les mêmes.
- **« Nouveau »** crée un texte, un courrier, un CV, un PDF ou un dossier, là où vous êtes. Un fichier de l'ordinateur s'y dépose, l'original ne bouge pas.
- **Un éditeur de texte** : une page blanche, des titres, des listes, le gras. Ce qu'on y colle garde sa forme, pas ses couleurs ni ses programmes.
- **« Signer ou compléter »** ouvre un texte, un courrier ou un CV fini dans l'atelier PDF. S'il change ensuite, ses pages se mettent à jour et la signature reste.
- **« Enregistrer sous »** : son nom, et l'endroit. Un dossier d'Établi, ailleurs sur l'ordinateur, le coffre, ou la place du fichier d'origine.
- **« Imprimer »**, partout : l'imprimante, les pages, les exemplaires, à la taille réelle. Ctrl+P imprime ; Ctrl+S enregistre le PDF.
- **Un clic sur un PDF ou une photo de Documents l'ouvre ici**, pour écrire dessus. « Ouvrir dans une autre application » est dans « Plus ».
- **PDF, « Remplir »** : les valeurs de votre fiche ou d'un contact vont dans les cases d'un clic.
- **Coffre, l'atelier PDF** : un papier du coffre se remplit, se signe et se réunit à d'autres sans en sortir. D'un PDF commencé dans Établi, « Prendre dans le coffre » le continue là-bas.
- **Coffre, les contacts** : un carnet d'adresses, avec import et export `.vcf`. Un courrier, une candidature ou un PDF en prend un ; il ne reçoit que ce qui lui sert.
- **Coffre, les mots de passe** : à copier sans les montrer, à tirer au hasard. Le presse-papiers se vide au bout de trente secondes. L'export d'un navigateur entre d'un coup, notes comprises ; pour tout ressortir, il faut la phrase.
- **Coffre** : « Imprimer » depuis un document ; ses actions principales sont en haut de sa fiche.
- **Disque plein** : fermer une fenêtre dont le texte n'a pas pu être enregistré le demande d'abord, et dit pourquoi en clair.
- **Courriers** : les réglages d'un courrier venu d'un fichier sont vérifiés un par un. Un fichier piégé pouvait ajouter à la feuille ce qu'il voulait.
- **Fenêtre étroite** : les boutons d'un document passent sur leur propre ligne, au lieu de déborder.

Deux relectures ont cherché à prendre tout cela en défaut ; ce qu'elles ont trouvé est corrigé avant d'être publié, et chaque cas a son essai.

## 25 décembre 2026, à chacun son exemplaire

- **« En faire un exemplaire pour quelqu'un »**, dans le coffre, remplace la copie marquée. Chacun a sa référence, dix chiffres au hasard, et le coffre retient à qui elle est, avec le fichier exact qui est parti.
- **Une petite marque imprimée** : un carré de cinq millimètres et ses dix chiffres, dans un coin de chaque page. Elle se retrouve sur un scan, une photocopie de photocopie, une photo de messagerie, ou dans un PDF « imprimé en PDF » par un autre programme.
- **Une référence cachée** dans le fichier, qui reste s'il est réuni à d'autres ou allégé, et le filigrane « Copie réservée à… » pour une pièce d'identité. Tout se coche ou non.
- **Rien ne sort sans avoir été relu** : la marque se retrouve sur chaque page, la référence dans le fichier. Le nom proposé dit à qui il est, et ne prend la place d'aucun autre fichier sans qu'on le dise.
- **« À qui est cet exemplaire ? »** Déposez le PDF, le scan ou la photo retrouvé dans « Exemplaires », ou tapez les chiffres qui se lisent encore.
- **« Exemplaire suivi »**, à côté d'« Enregistrer en PDF » : d'un courrier, d'un CV ou d'un PDF, le coffre propose le destinataire.
- **Votre signature** : elle montre que le fichier n'a pas changé. Elle ne vaut pas une signature qualifiée, et Acrobat prévient qu'il ne connaît pas le signataire.
- **Une date prouvée**, par OpenTimestamps : une empreinte part, jamais le document. Elle se demande pour n'importe quel document du coffre. Si un texte daté change, sa version datée reste à côté.
- **La fiche d'un document** du coffre dit à qui il a déjà été donné.
- **PDF** : un calque masqué reste masqué quand le fichier sort de son mot de passe, ou que son filigrane est fondu. Avant, il se voyait.
- **PDF** : un fichier un peu de travers (un objet et son ancien état, un flux qui finit par un saut de ligne) ressort sans défaut de l'atelier, comme du coffre.

## 25 décembre 2026, par dossier

- **Documents et coffre s'ouvrent par dossier.** Chacun se replie, se renomme, et reçoit ce qu'on y glisse ; « Annuler » défait. « Tout » en fait une seule liste.
- **Un filtre passe à travers les dossiers** : dans le coffre, « Identité » montre les pièces d'identité de chacun ; dans Documents, « CV » montre tous les CV.
- **Documents** : le courrier d'une candidature se range seul, sous le nom de l'entreprise, et les fichiers d'une page sous le sien.
- **Coffre** : le type d'un papier se devine à son nom ou à ses mots, et se corrige dans sa fiche. Un fichier déposé sur un dossier y va.

## 25 décembre 2026, le coffre et les sauvegardes, relus et durcis

Deux relectures ont cherché à les prendre en défaut, deux fois chacune. Ce qu'elles ont trouvé est corrigé, et chaque cas a son essai. Le coffre a été coupé net avant chacune des 387 écritures de ses onze opérations, puis avec un disque plein, puis avec un disque qui lâche : rien ne s'est perdu.

- **Coffre** : un document ajouté pendant un changement de clé ne se perd plus ; un document n'est dit rangé qu'une fois relu ; remettre l'original d'un document abîmé le répare.
- **Coffre** : changer la clé propose aussi une autre phrase, sans quoi l'ancienne ouvrait encore. La phrase est toujours tirée au hasard.
- **Coffre** : il se verrouille même pendant une ouverture, et la veille attend que ce soit fait. Un coffre remplacé par un autre, ou dont il manque un document, se voit.
- **Coffre** : un fichier posé à la main dans son dossier est signalé, parce qu'il n'y est pas chiffré, et n'est jamais effacé. Une feuille de secours d'avant un changement de clé ne prend plus la place de la bonne.
- **Coffre** : un document manquant ou abîmé se reprend par « Un coffre d'avant ».
- **Coffre** : chaque document s'ouvre dans son propre cadre, sans aucun chemin vers le réseau.
- **Coffre** : ce qui est tapé juste avant de fermer ou de verrouiller est gardé ; un texte qui n'est pas en UTF-8 se lit sans être abîmé ; des fichiers jusqu'à 2 Go.
- **Sauvegardes** : « À jour » ne se dit que si c'est vrai. Un dossier vidé, un disque effacé ou échangé, un serveur revenu à la veille, une copie supprimée du Drive, une sauvegarde abîmée : l'accueil le dit, et « Recommencer ici » répare.
- **Sauvegardes** : sur un ordinateur neuf, une copie de Proton jamais finie ou abîmée ne barre plus la route à la bonne. Changer d'écran pendant que tout revient ne gêne plus rien.
- **Sauvegardes** : un long envoi vers Proton laisse passer les autres endroits. Suspendues, l'accueil le rappelle.
- **Serveur** : le script s'arrête si SSH ne garantit pas que la clé d'Établi n'aura que le droit d'ajouter.
- **Sauvegardes** : les copies de deux ordinateurs ne se mélangent plus sur Proton Drive.
- **Sauvegardes** : les 24 mots du coffre, tapés à la place de ceux des sauvegardes, sont reconnus et refusés.

## Fin décembre 2026, les sauvegardes

- **Une sauvegarde chiffrée de tout Établi, chaque heure**, avec toutes les versions : sur cet ordinateur, un disque, un serveur à la maison, Proton Drive.
- **Un serveur se relie en deux copier-coller**, et Établi ne peut rien y supprimer.
- **Une vraie restauration chaque mois**, de chaque endroit, comparée fichier par fichier.
- **Retrouver** un fichier ou une version entière, sans rien remplacer ; tout remettre en place sur un ordinateur neuf.
- **Une feuille de secours** de 24 mots, qui rouvre tout sans Établi si besoin.
- **Dans le coffre**, reprendre un document effacé depuis un coffre d'avant.

## Fin décembre 2026, le coffre

- **Un coffre chiffré** pour les papiers importants : documents, noms, notes et dates sont illisibles sans la phrase.
- **Une feuille de secours** de 24 mots, en une page ou en deux moitiés, le rouvre si la phrase est oubliée.
- **Il se verrouille** après cinq minutes, à la mise en veille, à l'écran de verrouillage et à la fermeture ; la clé quitte alors la mémoire.
- **Chercher** dans le texte des PDF qu'il contient, les ranger par dossier, être prévenu avant qu'un papier expire.
- **Sortir une copie marquée** au nom de celui à qui on l'envoie, sans sortir l'original.
- **Le format est celui d'age** : le coffre s'ouvre aussi sans Établi.

## Fin décembre 2026, l'accueil à votre façon

- **Une rubrique Outils** dans la barre : ce que chacun sait faire, de quoi commencer, les derniers documents.
- **Le suivi des candidatures est une page**, dans la rubrique Pages.
- **L'accueil se range** : « Modifier l'accueil » choisit les outils, les pages et les listes à y mettre, leur ordre et leur largeur.

## Fin décembre 2026, l'atelier PDF

- **Réunir, ordonner, tourner** des PDF et des photos ; extraire des pages ; mettre un recto et un verso sur une même feuille.
- **Remplir** un formulaire sur la page même, ou écrire, cocher et dater là où il n'y a pas de case.
- **Signer** : la signature se dessine ou se prend en photo, et reste dans la fiche.
- **Filigrane** pour la copie d'une pièce d'identité, fondu dans l'image.
- **Passer sous une limite de taille**, sans toucher au texte.
- **Une candidature, un seul PDF** : la lettre et le CV sont déjà cochés ; quand l'un d'eux change, le dossier le signale.
- Un PDF ou une photo déposé sur l'accueil s'ouvre dans l'atelier ; « Ouvrir avec Établi » aussi.

## Décembre 2026, première version

- **Accueil** : une recherche partout, une tuile par outil, les prochaines actions, les derniers documents.
- **Courriers** : la mise en page française de l'ancien rédacteur, l'adresse dans la fenêtre de l'enveloppe, 13 modèles. Enregistrement tout seul, PDF rangé.
- **CV** : quatre mises en page, QR codes, vérification du parcours pour le PVT Canada. Un document par CV.
- **Candidatures** : les fiches, l'historique, les relances, l'état des lieux. Un courrier part d'une fiche avec son adresse ; les PDF s'ouvrent depuis la fiche.
- **Pages** : n'importe quel fichier HTML, avec ses données, ses versions et ses fichiers.
- **Import** des anciens outils, de leurs exports et des PDF.
- **Paquet Debian** et dépôt apt signé.
- **Une ligne pour l'installer** : `wget -qO- https://etabli.aslak.fr/install | bash`.
- **Claude** : un connecteur pour l'application Claude du même ordinateur. Il cherche, lit, écrit un courrier ou un CV, et tient le suivi, sans pouvoir supprimer ni envoyer. Les versions d'avant sont dans « Versions gardées ».
