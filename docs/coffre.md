# Le coffre, en détail

Comment il est fait, ce qu'il protège, ce qu'il ne protège pas, et comment l'ouvrir sans Établi.

## Ce qu'il y a sur le disque

```
Coffre/
  LISEZ-MOI.txt         comment l'ouvrir sans Établi
  cle.age               24 mots, chiffrés par votre phrase
  index.age             la liste des documents, chiffrée par les 24 mots
  documents/….age       un fichier par document, sous un nom au hasard, chiffré par les 24 mots
  .anciens/             les vingt dernières listes, chiffrées de même ; et une clé d'avant, si la feuille
                        de secours a rouvert un coffre dont elle n'ouvre pas tous les fichiers
```

- **Le format est [age](https://age-encryption.org/v1)**, écrit par [la bibliothèque de son auteur](https://github.com/FiloSottile/typage) : ChaCha20-Poly1305 pour le contenu, scrypt pour la phrase. L'outil `age` de n'importe quelle distribution l'ouvre.
- **La phrase** : huit mots tirés au hasard parmi 2 048, soit 88 bits. Établi n'en accepte pas d'inventée : il faudrait une douzaine de mots pour valoir autant, et rien ne sait vraiment mesurer une phrase inventée. Chaque essai coûte un gigaoctet de mémoire et quelques secondes (scrypt, N = 2²⁰).
- **Les 24 mots** : une clé de 256 bits tirée au hasard, écrite comme dans [BIP-39](https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki), sans accents. Changer la phrase ne rechiffre que `cle.age`.
- **Aucune clé publique** : rien, dans ce format, n'est à la portée d'un ordinateur quantique. Et comme il faut la clé pour écrire, personne ne peut fabriquer un faux document.
- **Les tailles sont arrondies** ([Padmé](https://petsymposium.org/popets/2019/popets-2019-0056.pdf), 16 Ko au moins) : elles ne disent que l'ordre de grandeur. Les noms, les dossiers, les notes et les dates d'expiration sont dans les fichiers chiffrés.
- **Ce que le dossier laisse voir** : combien il y a de documents, leur ordre de grandeur, quand chacun y est entré (la date de son fichier), combien de fois la liste a changé (les noms de `.anciens`), et quand la phrase a changé (la date de `cle.age`).
- **Un fichier posé là à la main n'est pas chiffré.** La fenêtre du coffre le dit. Établi ne l'efface jamais, même en changeant la clé.
- **Un document n'est dit rangé qu'une fois relu** sur le disque et comparé. Ce qui change le coffre attend son tour : un ajout ne croise jamais un changement de clé.
- **La liste porte l'empreinte (SHA-256) de chaque document** et un numéro qui augmente. Un document abîmé ou échangé se voit.
- **Un coffre remis à la place du bon se voit aussi.** Établi retient, hors du coffre (`~/.config/etabli/coffre.json`), une marque de sa clé, son dernier numéro, et une trace de chaque document : des empreintes que la clé seule sait faire, et qui ne disent rien. Un autre coffre, un plus vieux, un document retiré : il le dit à chaque ouverture, jusqu'à ce que vous répondiez que c'est voulu. Si c'est la clé, rien ne s'y range en attendant, pas même une note.
- **Un exemplaire donné à quelqu'un** est un document du coffre comme un autre : le fichier exact qui est parti, avec sa référence et le nom de celui à qui il est. Le registre se refait donc des fichiers eux-mêmes si la liste se perd ([docs/exemplaires.md](exemplaires.md)).
- **La clé de votre signature et les preuves de date** ne sont que dans la liste chiffrée, et dans les vingt d'avant. De la clé, la fenêtre ne voit que le nom et l'empreinte.
- **Un contact et un mot de passe** sont des documents comme les autres : une carte de visite (`.vcf`), un petit fichier `.json`. Les champs d'un contact sont aussi dans la liste chiffrée, pour le chercher. D'un mot de passe, la liste n'a que le nom, l'identifiant, l'adresse, et une empreinte faite avec une clé qui n'est que là, pour dire que deux sites ont le même. Lui n'est que dans son fichier.
- **Un PDF commencé dans l'atelier du coffre** est chiffré à mesure : ce qui est posé sur les pages, et ses pages quand elles ne sont pas déjà celles d'un papier du coffre. Il suit le document qu'il a fait, à la corbeille comme ailleurs. Si vous effacez un papier dont il montre encore les pages, elles restent, cachées, avec lui : la fenêtre le dit.
- **La version d'avant d'un texte, d'un contact ou d'un mot de passe modifié** va à la corbeille du coffre, une seule par ouverture de sa fiche, et c'est le gardien qui y veille ; si elle a une preuve de date, elle reste parmi les documents, sous son nom et la date.
- **La corbeille du coffre** garde un document trente jours ; trente de plus quand le coffre revient d'une sauvegarde ou arrive sur un autre ordinateur.

## Où est la clé quand il est ouvert

- Dans **un programme à part**, le gardien, qui n'a pas de fenêtre. La fenêtre du coffre lui parle par une ligne directe ; le reste d'Établi ne fait que les mettre en relation. Le programme principal voit passer ce qui se tape, comme pour toute fenêtre, mais ne garde rien.
- **Verrouiller, c'est tuer ce programme** et ceux qui dessinent la fenêtre : le système reprend leur mémoire. S'ils plantent, le système n'a rien à en écrire sur le disque.
- **Chaque document s'ouvre dans un cadre à lui**, à une adresse tirée au hasard, dans un autre programme. Il n'a aucun lien avec la clé, la liste, ni les autres documents : un PDF piégé n'y trouverait que lui-même. Les aperçus de la liste se dessinent de la même façon, un cadre par document, et ne restent qu'en mémoire. Une note n'a pas d'aperçu : c'est peut-être un code.
- **L'atelier PDF du coffre est isolé de même.** Il ne voit que les papiers que vous y avez mis, et votre signature. Il ne peut demander que ce qui est écrit dans `REPONSES` ([atelier.js](../interface/coffre/atelier.js)) : ses propres pages, un papier que vous choisissez dans la fenêtre du coffre, enregistrer, imprimer. Quelles pages sont les siennes, c'est la fenêtre du coffre qui le retient, et non ce qu'il écrit. Ce qui est posé dessus est redessiné par cette fenêtre, qui n'en accepte que des nombres, des textes et un tracé.
- **Une fenêtre qu'il fait ouvrir ne se valide pas par mégarde** : ce qui était en train d'être tapé ou cliqué dans l'atelier n'y compte pas, aucun bouton n'y attend la touche Entrée, et il n'y en a jamais qu'une à la fois.
- **La fenêtre et ces cadres n'ont pas de réseau** : ni demande, ni liaison directe (WebRTC), ni recherche de nom. Vérifié avec un faux serveur de noms et un faux correspondant : rien ne leur est parvenu.
- **Une seule chose en sort, si vous demandez à prouver une date** : 32 octets, une empreinte mêlée de hasard. Le gardien les calcule, et le programme principal les porte à une liste fixe de serveurs. La fenêtre ne choisit ni ce qui part, ni vers où.
- **Il se verrouille** après cinq minutes sans activité (réglable), quand l'écran se verrouille, quand l'ordinateur se met en veille, et quand la fenêtre se ferme ; même pendant une ouverture. La veille attend que ce soit fait (cinq secondes au plus). Vos gestes, c'est le programme principal qui les voit : une page ne peut pas en inventer. Ce qu'une page annonce, comme un document qui défile ou un long scan à regarder, compte aussi, mais un quart d'heure au plus après votre dernier geste. Ce qui vient d'être tapé est enregistré d'abord ; si le disque le refuse, la fenêtre le dit.
- **Le connecteur de Claude ne connaît pas le coffre**, et les pages ajoutées ne peuvent pas lui parler.

## Ce qui en sort, et comment

Rien ne sort sans un geste fait dans la fenêtre du coffre :

- **Une copie, là où vous le dites** : « Sortir une copie » d'un document, d'un contact ou de tout le carnet, « Sur l'ordinateur, en clair » depuis l'atelier, un exemplaire pour quelqu'un. Tous les mots de passe d'un coup demandent en plus la phrase.
- **Un contact, vers le document qui l'attend.** Le courrier ne reçoit que le nom et l'adresse ; l'atelier PDF, de quoi remplir des cases ; une candidature, de quoi écrire et appeler. Jamais la note.
- **Des feuilles.** Le document va du gardien au service d'impression de l'ordinateur (CUPS), sans son nom, et sans que rien soit écrit par Établi. Ce service garde sa propre copie un moment, une journée d'ordinaire, là où seul l'administrateur peut la lire : la fenêtre le rappelle.
- **Un mot de passe, vers le presse-papiers.** Il ne passe pas par la fenêtre. Il est marqué comme un secret, pour que l'historique du presse-papiers de KDE ne le retienne pas, et s'efface au bout de trente secondes, ou dès que le coffre ou l'écran se verrouille, si vous n'avez rien copié d'autre entre-temps. Établi ne s'arrête pas avant, même toutes ses fenêtres fermées : GNOME garderait ce mot de passe pour toujours. Affiché puis copié à la main, il s'efface aussi. Essayé avec KWin 6.3 et l'historique de Plasma, et avec Mutter 46. En attendant, tout programme peut le lire, et un historique du presse-papiers qui ignore cette marque peut le retenir.

Dans l'autre sens, les documents d'Établi, un destinataire ou un PDF commencé peuvent y entrer : le coffre les propose, et c'est vous qui acceptez, dans sa fenêtre.

## Changer la phrase, ou la clé

- **Changer la phrase** suffit si vous voulez seulement une autre phrase. Les vieilles copies du coffre s'ouvrent encore avec l'ancienne, et donnent les 24 mots, qui n'ont pas changé.
- **Retaper les 24 mots** quand la phrase est perdue demande une phrase neuve. Une feuille d'avant un changement de clé est refusée : elle prendrait la place de la bonne.
- **Changer la clé** rechiffre tout avec d'autres mots. C'est ce qu'il faut si la feuille de secours est perdue, ou si quelqu'un a pu voir la phrase : dans ce cas, prenez aussi la nouvelle phrase proposée. Le nouveau coffre se prépare à côté, il est relu en entier, puis il prend la place de l'ancien d'un coup. Les sauvegardes d'avant, elles, gardent l'ancienne clé.

## Ce qu'il ne protège pas

- **Un programme malveillant lancé sous votre compte pendant que le coffre est ouvert.** Il peut lire l'écran, le clavier, la mémoire. Aucun coffre logiciel ne protège de cela.
- **L'original, avant qu'il entre au coffre.** Mis à la corbeille puis effacé, il peut encore être retrouvé sur un disque qui n'est pas chiffré. Sécurité → « Cet ordinateur » dit si le vôtre l'est.
- **Une feuille, sur son chemin jusqu'au papier**, celle de secours comprise. Le service d'impression et l'imprimante peuvent en garder une copie un moment. Pour les 24 mots, les recopier à la main l'évite.
- **Un mot de passe tapé au mauvais endroit.** Établi ne sait pas si le site où vous le collez est le bon.
- **Ce qui en sort** : une copie enregistrée, ou un document ouvert dans une autre application, n'est plus sous sa garde.
- **La mise à jour d'Établi elle-même.** Qui pourrait publier une version piégée pourrait lire le coffre à la prochaine ouverture. Les paquets sont signés, et la clé n'est que sur le compte GitHub du projet : c'est ce compte qu'il faut protéger.
- **La phrase et la feuille de secours perdues toutes les deux.** Il n'y a pas de porte de derrière.

## L'ouvrir sans Établi

Il faut l'outil `age` (paquet `age` de Debian et d'Ubuntu), dans le dossier `Coffre` :

```bash
age -d cle.age
```

Demande votre phrase, écrite en entier, en minuscules et sans accents, avec un tiret entre deux mots. Affiche les 24 mots. Avec la feuille de secours, cette étape est inutile : elle les porte déjà.

```bash
age -d index.age
```

Demande les 24 mots, avec leurs tirets. Affiche la liste, en JSON : quel fichier est quel document.

```bash
age -d documents/<fichier>.age | tar x
```

Demande les 24 mots, et sort le document sous son vrai nom, avec sa description dans `etabli.json`.

**Tout d'un coup**, avec `age` 1.3 ou plus récent et son greffon `age-plugin-batchpass`. Les deux sont ensemble dans [l'archive de son auteur](https://github.com/FiloSottile/age/releases) ; un paquet de distribution n'a parfois que le premier.

```bash
export AGE_PASSPHRASE='les 24 mots, avec leurs tirets'
for f in documents/*.age; do d="sortie/$(basename "$f" .age)"; mkdir -p "$d"; age -d -j batchpass "$f" | tar x -C "$d"; done
```

Chaque document sort dans son propre dossier : deux documents peuvent avoir le même nom.

**Avec une feuille en deux moitiés**, il faut d'abord les réunir. `mots.txt` est dans [`principal/coffre/`](../principal/coffre/mots.txt) :

```python
import hashlib
liste = open('mots.txt').read().split()
def cle(mots):
    n = 0
    for m in mots.split('-'): n = n << 11 | liste.index(m)
    return (n >> 8).to_bytes(32, 'big')
une, autre = input('Une moitié : '), input("L'autre : ")
k = bytes(a ^ b for a, b in zip(cle(une), cle(autre)))
n = int.from_bytes(k, 'big') << 8 | hashlib.sha256(k).digest()[0]
print('-'.join(liste[n >> 11 * (23 - i) & 2047] for i in range(24)))
```
