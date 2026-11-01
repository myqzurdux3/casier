"""Teintes des casiers : table de référence partagée avec le client mobile.

`mobile/tests/categoryColor.test.js` vérifie exactement la même table côté
TypeScript. Rien n'exécute les deux langages dans un même processus — pytest
d'un côté, `node --test` de l'autre — donc c'est cette table qui tient lieu de
contrat : si l'une des deux implémentations dérive, son test tombe.

Les clés couvrent les vingt catégories réelles de `config.py`, les tranches
d'années et une référence, plus une clé accentuée pour couvrir l'encodage
UTF-8 — c'est le seul endroit où les deux implémentations pourraient diverger,
le TypeScript encodant les octets à la main.
"""

import pytest

from spotify_sort import config
from spotify_sort.colors import CATEGORY_COLORS, category_color, disc_position

ATTENDU = {
    "chill": ("#8E9BFF", 3),
    "vibe": ("#A8C97A", 1),
    "fete": ("#9CD6BE", 1),
    "melancolie": ("#7FD1D9", 3),
    "energie": ("#E58F73", 1),
    "romance": ("#7CD98A", 3),
    "rap-us": ("#9FC4E8", 0),
    "rap-uk": ("#4FC9B0", 1),
    "rap-fr": ("#9CD6BE", 3),
    "pop": ("#E58F73", 3),
    "rock": ("#5CB4F2", 2),
    "metal": ("#B5A8F0", 2),
    "electro": ("#9CD6BE", 3),
    "rnb-soul": ("#9CD6BE", 0),
    "jazz-blues": ("#E58F73", 1),
    "reggae-afro": ("#9CD6BE", 3),
    "latino": ("#7FD1D9", 2),
    "country-folk": ("#7FD1D9", 0),
    "classique-instrumental": ("#F2A0A6", 2),
    "chanson-francaise": ("#C9BFA5", 1),
    "2010s": ("#F276B8", 2),
    "2020s": ("#7CD98A", 2),
    "white-girl-music": ("#E5A6D8", 0),
    "accentué-é": ("#A8C97A", 1),
}


@pytest.mark.parametrize(("cle", "attendu"), sorted(ATTENDU.items()))
def test_teinte_et_disque_conformes_a_la_table(cle, attendu):
    assert (category_color(cle), disc_position(cle)) == attendu


def test_toutes_les_categories_reelles_sont_couvertes():
    """La table doit suivre config.py : une catégorie ajoutée doit y entrer."""
    reelles = set(config.MOODS) | set(config.GENRES)
    assert reelles <= set(ATTENDU), f"absentes de la table : {sorted(reelles - set(ATTENDU))}"


def test_teinte_stable_entre_deux_appels():
    """Pas de cache, pas d'aléa : la fonction est purement dérivée de la clé."""
    assert category_color("rap-uk") == category_color("rap-uk")


def test_teinte_toujours_dans_la_palette():
    for cle in ATTENDU:
        assert category_color(cle) in CATEGORY_COLORS


def test_l_accent_d_action_n_est_pas_une_teinte_de_casier():
    """#D7E63B veut dire « on peut appuyer » ; aucun casier ne doit le porter."""
    assert "#D7E63B" not in CATEGORY_COLORS


def _luminance(couleur: str) -> float:
    canaux = [int(couleur[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    r, g, b = (c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in canaux)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def test_seize_teintes_distinctes():
    assert len(set(CATEGORY_COLORS)) == 16


@pytest.mark.parametrize("teinte", CATEGORY_COLORS)
def test_texte_sombre_lisible_sur_chaque_pochette(teinte):
    contraste = (_luminance(teinte) + 0.05) / (_luminance("#171513") + 0.05)
    assert contraste >= 4.5


@pytest.mark.parametrize("statut", ["#F2795E", "#E8A33D"])
def test_les_couleurs_de_statut_ne_sont_pas_des_teintes(statut):
    assert statut not in CATEGORY_COLORS
