# Le coffre, en détail

Comment il est fait, ce qu'il protège, ce qu'il ne protège pas, et comment l'ouvrir sans Établi.

## Ce qu'il y a sur le disque

```
Coffre/
  LISEZ-MOI.txt         comment l'ouvrir sans Établi
  cle.age               24 mots, chiffrés par votre phrase
  index.age             la liste des documents, chiffrée par les 24 mots
  documents/….age       un fichier par document, sous un nom au hasard, chiffré par les 24 mots
  .anciens/             les vingt dernières listes, chiffrées de même
```

- **Le format est [age](https://age-encryption.org/v1)**, écrit par [la bibliothèque de son auteur](https://github.com/FiloSottile/typage) : ChaCha20-Poly1305 pour le contenu, scrypt pour la phrase. L'outil `age` de n'importe quelle distribution l'ouvre.
- **La phrase** : huit mots tirés au hasard parmi 2 048, soit 88 bits. Une phrase inventée doit en valoir 80, comptés au plus bas : sept par mot, puisqu'un mot se devine souvent par les autres. Il en faut donc une douzaine. Chaque essai coûte un gigaoctet de mémoire et quelques secondes (scrypt, N = 2²⁰).
- **Les 24 mots** : une clé de 256 bits tirée au hasard, écrite comme dans [BIP-39](https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki), sans accents. Changer la phrase ne rechiffre que `cle.age`.
- **Aucune clé publique** : rien, dans ce format, n'est à la portée d'un ordinateur quantique. Et comme il faut la clé pour écrire, personne ne peut fabriquer un faux document.
- **Les tailles sont arrondies** ([Padmé](https://petsymposium.org/popets/2019/popets-2019-0056.pdf), 16 Ko au moins) : elles ne disent que l'ordre de grandeur. Les noms, les dossiers, les notes et les dates sont dans les fichiers chiffrés.
- **La liste porte l'empreinte (SHA-256) de chaque document** et un numéro qui augmente. Un document abîmé ou échangé se voit ; un vieux coffre remis à la place du bon aussi, grâce au dernier numéro vu, gardé hors du coffre.

## Où est la clé quand il est ouvert

- Dans **un programme à part**, le gardien, qui n'a ni fenêtre ni réseau. La fenêtre du coffre lui parle par une ligne directe ; le reste d'Établi ne fait que les mettre en relation.
- **Verrouiller, c'est tuer ce programme** et celui qui dessine la fenêtre : le système reprend leur mémoire. Le système n'a pas le droit d'en écrire l'image sur le disque s'ils plantent.
- La fenêtre a **sa propre session**, en mémoire, sans réseau. Les documents s'ouvrent dans un cadre isolé, encore dans un autre programme, sans aucun lien avec la clé ni avec la liste : un PDF piégé n'y trouverait que lui-même.
- **Il se verrouille** après cinq minutes sans activité (réglable), quand l'écran se verrouille, quand l'ordinateur se met en veille, et quand la fenêtre se ferme.
- **Le connecteur de Claude ne connaît pas le coffre**, et les pages ajoutées ne peuvent pas lui parler.

## Ce qu'il ne protège pas

- **Un programme malveillant lancé sous votre compte pendant que le coffre est ouvert.** Il peut lire l'écran, le clavier, la mémoire. Aucun coffre logiciel ne protège de cela.
- **L'original, avant qu'il entre au coffre.** Mis à la corbeille puis effacé, il peut encore être retrouvé sur un disque qui n'est pas chiffré. Sécurité → « Cet ordinateur » dit si le vôtre l'est.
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

**Tout d'un coup**, avec `age` 1.3 ou plus récent :

```bash
export AGE_PASSPHRASE='les 24 mots, avec leurs tirets'
for f in documents/*.age; do age -d -j batchpass "$f" | tar x --exclude=etabli.json; done
```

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
