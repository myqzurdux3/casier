"""Une teinte stable par casier, côté serveur.

Jumeau de `mobile/lib/categoryColor.ts` : le panel web et l'app doivent afficher
exactement les mêmes couleurs. La teinte vient de la *clé* de catégorie, qui ne
bouge pas, et non du nom affiché, qui peut être renommé à volonté.

`tests/test_colors.py` fige la table des clés réelles ; son jumeau
`mobile/tests/categoryColor.test.js` vérifie la même table côté TypeScript.
"""

# Seize teintes assez claires pour un texte sombre. Le jaune-vert manque
# volontairement : il appartient à l'accent d'action, qui veut dire « on peut
# appuyer ». Le rouge d'erreur et l'ambre d'avertissement manquent aussi.
CATEGORY_COLORS = [
    "#E58F73", "#D9AE6C", "#7CD98A", "#4FC9B0",
    "#5CB4F2", "#8E9BFF", "#C68CF5", "#F276B8",
    "#C9BFA5", "#A8C97A", "#7FD1D9", "#9FC4E8",
    "#B5A8F0", "#E5A6D8", "#F2A0A6", "#9CD6BE",
]


def _hash(key: str) -> int:
    """FNV-1a 32 bits."""
    h = 0x811C9DC5
    for b in key.encode("utf-8"):
        h = ((h ^ b) * 0x01000193) & 0xFFFFFFFF
    return h


def category_color(key: str) -> str:
    """Teinte d'un casier, dérivée de sa clé."""
    return CATEGORY_COLORS[_hash(key) % len(CATEGORY_COLORS)]


def disc_position(key: str) -> int:
    """Position du disque sur la pochette, de 0 à 3.

    Prise sur d'autres bits que la teinte : deux casiers de même couleur restent
    ainsi distincts.
    """
    return (_hash(key) >> 8) % 4
