// Les quatre dispositions des documents. Seules, sans écran : le processus principal retient celle du coffre.

export const VUES = [['grille', 'Grille', 'Des aperçus, dossier par dossier'], ['arbre', 'Arbre', 'Tous les dossiers, l’un dans l’autre'], ['colonnes', 'Colonnes', 'Un dossier par colonne, et l’aperçu à droite'], ['liste', 'Liste', 'Une ligne par document']]
export const vuePropre = (v) => (VUES.some(([id]) => id === v) ? v : 'grille')
