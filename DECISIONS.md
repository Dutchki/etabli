# Les décisions

Ce qui a été choisi, et pourquoi. Une décision qui change se corrige ici.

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
