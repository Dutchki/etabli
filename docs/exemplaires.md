# Les exemplaires, en détail

Donner à chacun son propre exemplaire d'un document, pour savoir duquel il s'agit s'il reparaît un jour. Ce qu'il porte, ce que cela supporte, ce que cela ne dit pas, et comment tout vérifier sans Établi.

## Ce qu'un exemplaire porte

Chacun a une **référence** : dix chiffres tirés au hasard, par exemple « 48217 73509 ». À qui elle a été donnée n'est écrit que dans le coffre, chiffré : la lire n'apprend rien.

| Ce qui le distingue | Où | Survit à | Se perd si |
| --- | --- | --- | --- |
| **La petite marque** | Un carré de 5 mm et les dix chiffres, dans un coin de chaque page | L'impression, le scan, la photocopie, la photo | Le coin est coupé, ou le document retapé |
| **La référence cachée** | Dans le fichier, à trois endroits | L'envoi, le changement de nom, les outils qui réunissent, protègent ou allègent les PDF | Il est imprimé, même « en PDF », ou refait à partir de son image |
| **Le filigrane** | « Copie réservée à… » et les dix chiffres, en biais sur toute la page, fondus dans l'image | Tout ce que la page supporte | Quelqu'un la retouche |
| **Le fichier exact** | Le coffre garde une copie de ce qui est parti | Un ajout à la suite : une signature, une annotation | Un octet change dans ce qu'il contenait |

Chacun se coche ou non au moment de faire l'exemplaire. Le filigrane est proposé pour une pièce d'identité, et change chaque page en image : plus rien ne s'y copie. Sans lui, le document reste ce qu'il est, son texte aussi.

**Il est relu avant d'être dit fait** : Établi le rouvre, compte ses pages, retrouve la marque sur chacune et la référence cachée. Puis il l'écrit en entier à côté de sa place, l'inscrit au coffre, et seulement alors lui donne son nom. Si l'un de ces pas échoue, rien n'est sorti, et personne n'est au registre.

## La petite marque

- **Un code de la norme** : Data Matrix ECC 200 (ISO/IEC 16022), 12 × 12 cases, comme sur les boîtes de médicaments. Net, n'importe quel lecteur de Data Matrix y trouve les dix chiffres.
- **Des chiffres dessinés, pas écrits** : un logiciel qui lit le texte du PDF, comme un tri de CV, ne les voit pas.
- **Toujours au même coin**, à neuf millimètres du bord, là où toutes les pages sont vides. S'il n'y a de place nulle part, elle se pose là où elle couvre le moins de choses, sur un petit rectangle blanc, et Établi dit sur quelles pages.
- **Établi n'a pas besoin de la lire.** Le coffre connaît toutes les références qu'il a données : il lui suffit de dire à laquelle une marque abîmée ressemble. Il la reconnaît ainsi là où un lecteur ordinaire ne voit plus rien.

### Ce qu'elle supporte

Mesuré sur des pages abîmées par le calcul : encre qui s'étale, photocopies en chaîne, numérisation de travers, photo en biais, mal éclairée et compressée. **Aucune vraie imprimante n'a encore été essayée.**

| Ce qui arrive à la page | Reconnue |
| --- | --- |
| Imprimée, puis numérisée à 300, 200, 150 ou 100 points par pouce | 30 fois sur 30 |
| Photocopiée trois ou six fois, puis numérisée | 24 sur 24 |
| Photographiée, à 12 millions de points ou réduite à 1 600 de haut par une messagerie | 15 sur 15 |
| Penchée de 10 à 250 degrés | 72 sur 72 |

- **Réduite à l'impression** : à 84 % de sa taille, elle se reconnaît encore dans les treize cas essayés. À deux pages par feuille (71 %), elle se perd souvent sur un scan à 100 points par pouce ou une photo de messagerie.
- **Se tromper de personne** : l'accord va de 0 à 1. À sa taille normale, la bonne référence n'est jamais descendue sous 0,83. Deux références différentes, sur cinq milliards de paires comparées, ne se ressemblent jamais à plus de 0,66. Établi affirme à partir de 0,68, et dit « peut-être » de 0,58 à 0,68.
- **Un PDF qui n'a pas été imprimé** se lit d'un coup : la marque y est encore tracée, même si un autre programme a refait la page : Ghostscript, LibreOffice, Inkscape, MuPDF, Chromium, ou l'impression « en PDF » de GNOME. Un scan ou une photo se lit page par page, une seconde ou deux chacune, jusqu'à ce qu'une marque dise sûrement à qui il est ; « Arrêter » donne ce qui est trouvé jusque-là. Sur une page très chargée, Établi regarde d'abord près des bords, et dit s'il n'a pas pu tout regarder.
- **Si l'œil lit encore les chiffres**, tapez-les : un « ? » remplace ceux qui manquent, et un ou deux chiffres mal lus donnent les plus proches.

## La référence cachée

Un numéro au hasard dans l'identité du fichier et dans ses métadonnées, que le coffre garde avec la référence. Et, sur chaque page, cinq points sans longueur, blancs sur blanc : leur place dit les dix chiffres et deux de contrôle, même si la page a été tournée ou agrandie. Sur une page sans aucun blanc, rien n'est tracé : la référence y reste, mais pas après Ghostscript.

| Ce qui arrive au fichier | Elle reste |
| --- | --- |
| Renommé, envoyé, protégé, réuni à d'autres (qpdf, pdftk, pdfunite, MuPDF) | Oui |
| Allégé par Ghostscript, qu'emploient beaucoup d'outils qui allègent | Oui, sur les pages |
| Réécrit par LibreOffice, ou « imprimé en PDF » depuis le lecteur de GNOME | Non ; la petite marque, si |
| Imprimé, photographié, capturé à l'écran | Non : c'est le rôle de la marque |

Qui sait ce qu'il cherche peut l'effacer. Elle répond à une fuite ordinaire, pas à quelqu'un qui nettoie le fichier exprès.

## Ce que cela ne dit pas

- **Quel exemplaire, pas qui.** Il a pu être transféré, volé, ou photographié chez celui à qui vous l'aviez donné. C'est un point de départ, pas une preuve contre quelqu'un.
- **Un coin coupé n'a plus de marque.** Qui sait qu'elle est là peut l'enlever. Le filigrane résiste mieux, parce qu'il faut retoucher toute la page. Rien ne résiste à tout.
- **Un fichier retrouvé n'est jamais dit « intact »** s'il a changé. Ce qu'un logiciel ajoute à la fin d'un PDF peut remplacer ce qui s'affiche : Établi dit combien il y en a, et garde l'original à comparer.
- **D'après l'exemplaire d'un autre**, un exemplaire porte les deux marques. Établi regarde ce que le document porte pendant que vous remplissez la fenêtre, prévient avant de le faire, puis répond toujours le dernier fait. Si seule la première marque se lit encore, il nomme les deux ; et si le premier a été effacé du coffre, il dit qui a eu le suivant.
- **Un très long scan demande du temps** : une centaine de pages, plus d'une minute. « Ne pas attendre » continue avec ce qui est déjà lu. S'il manquait une marque, le fichier retrouvé en montrerait deux : Établi nomme les deux personnes, la plus récente d'abord.
- **Il faut le coffre.** Un exemplaire effacé de sa corbeille n'est plus qu'un numéro sans nom.

## Votre signature

Établi crée un certificat à votre nom, valable vingt ans. Sa clé (RSA, 3 072 bits) reste dans le coffre, et l'exemplaire est signé au format des signatures de PDF (PAdES).

- **Elle dit** que le fichier n'a pas changé depuis, et que c'est la même signature que la fois d'avant.
- **Elle ne dit pas qui a signé** : personne d'autre ne s'en porte garant. Acrobat affiche donc un avertissement. Pour qu'un correspondant s'en assure, donnez-lui de vive voix l'empreinte affichée dans Sécurité → « Votre signature ».
- **Devant la loi**, elle peut servir d'indice. Seule une signature **qualifiée** vaut d'office celle de votre main ([règlement eIDAS, article 25](https://eur-lex.europa.eu/eli/reg/2014/910/oj)) : elle passe par un prestataire agréé, qui vérifie votre identité.
- **Marquer un PDF déjà signé annule sa signature.** Établi prévient avant.

## La date prouvée

Une preuve au format [OpenTimestamps](https://opentimestamps.org) : elle montre que le fichier existait à une date, sans qu'on ait à croire Établi, ni l'horloge de l'ordinateur.

1. **Ce qui part** : 32 octets, l'empreinte du document mêlée à un nombre au hasard, puis hachée de nouveau. Ils ne disent rien de lui, même à quelqu'un qui l'aurait. Quatre serveurs publics les reçoivent, sans compte ; comme tout site, ils voient l'adresse de votre connexion.
2. **Ce qui revient** : ces serveurs réunissent les empreintes du monde entier, et inscrivent leur somme dans un bloc de Bitcoin, en quelques heures le plus souvent. Établi va chercher la suite quand le coffre est ouvert ; tant qu'une preuve attend, il leur redemande donc à chaque ouverture.
3. **Ce qu'il vérifie** : le calcul qui mène du document au bloc, le travail que ce bloc a coûté, et que ce n'est pas un bloc des débuts, facile à refaire. L'horloge de l'ordinateur ne compte pas. Il interroge deux explorateurs publics : s'ils se contredisent, rien n'est dit prouvé ; si un seul répond, sa réponse suffit, et la fiche dit combien ont répondu.

- **Elle prouve** que ce fichier existait au plus tard à ce moment. Ni qui l'a fait, ni qu'il dit vrai.
- **Elle se garde** par « Enregistrer la preuve de date » : un fichier `.ots`, qui ne vaut qu'avec le document, à l'octet près. Dans le coffre, elle est dans la liste chiffrée et ses vingt copies, pas dans le fichier du document : sortez celles qui comptent.
- **Un texte daté qu'on modifie** garde sa version datée à côté, sous son nom et la date : la preuve ne vaut que pour elle.
- **Avec une signature, elle la fait durer.** Un ordinateur quantique saura peut-être un jour imiter une signature RSA. La date, elle, ne repose que sur des empreintes : un document signé et daté aujourd'hui l'aura été avant.

Elle se demande aussi pour n'importe quel document du coffre, sans en faire un exemplaire.

## Vérifier sans Établi

```bash
pdftoppm -r 300 -png exemplaire.pdf page      # ou un scan, une photo
dmtxread -N1 page-1.png                       # la marque : les dix chiffres
pdfinfo -meta exemplaire.pdf | grep InstanceID    # la référence cachée
pdfsig exemplaire.pdf                         # la signature : « valide », émetteur inconnu
ots info exemplaire.pdf.ots                   # la date : le chemin jusqu'au bloc
```

- Les outils : `poppler-utils` et `dmtx-utils`, dans Debian et Ubuntu ; `opentimestamps-client`, avec pip. Le site [opentimestamps.org](https://opentimestamps.org) vérifie aussi une date.
- Le registre : chaque exemplaire est un document du coffre. Sorti avec l'outil `age` ([docs/coffre.md](coffre.md#louvrir-sans-établi)), il est accompagné d'`etabli.json`, qui porte sa référence, son numéro caché et le nom de celui à qui il est. Un nom corrigé y est corrigé aussi.
