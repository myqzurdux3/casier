#!/usr/bin/env python3
"""Génère toutes les icônes depuis la géométrie du logo.

Le logo : un disque qui glisse dans son casier, sur une plaque sombre. La source
vectorielle est `docs/brand/logo.svg` ; ce script en reprend les mesures pour
produire les PNG sans dépendance à un moteur SVG.

Volontairement sans rapport avec le logo Spotify, marque déposée que les
Developer Terms interdisent d'employer comme icône d'application.

    python3 mobile/tools/make-icons.py
"""

from pathlib import Path

from PIL import Image, ImageDraw

RACINE = Path(__file__).resolve().parent.parent.parent
ASSETS = RACINE / "mobile" / "assets"
LINUX = RACINE / "desktop" / "build" / "icons"

PLAQUE = (35, 38, 42, 255)  # #23262A
DISQUE = (215, 230, 59, 255)  # #D7E63B
CASIER = (242, 243, 244, 255)  # #F2F3F4

UNITE = 64
SURECHANTILLON = 4
TAILLES_LINUX = (16, 24, 32, 48, 64, 128, 256, 512)
# En dessous, la fente et le trou se perdent, et le disque troué au-dessus d'une
# boîte se lit comme un cadenas. La variante agrandit le disque, retire le trou
# et épaissit la fente.
SEUIL_PETIT = 32


def dessiner(image: Image.Image, cote: float, x0: float, y0: float, *, plaque=True, petit=False):
    """Dessine le logo sur `image`, sur un carré de `cote` placé en (x0, y0)."""
    draw = ImageDraw.Draw(image)

    def e(v: float) -> float:
        return v * cote / UNITE

    def boite(x, y, l, h):
        return [x0 + e(x), y0 + e(y), x0 + e(x + l) - 1, y0 + e(y + h) - 1]

    if plaque:
        draw.rounded_rectangle(boite(0, 0, UNITE, UNITE), radius=e(14), fill=PLAQUE)

    if petit:
        draw.ellipse(boite(10, 6, 44, 44), fill=DISQUE)
        draw.rectangle(boite(6, 30, 52, 26), fill=CASIER)
        draw.rectangle(boite(14, 36, 36, 7), fill=PLAQUE)
    else:
        draw.ellipse(boite(16, 10, 32, 32), fill=DISQUE)
        draw.ellipse(boite(28, 22, 8, 8), fill=PLAQUE)
        draw.rectangle(boite(10, 30, 44, 22), fill=CASIER)
        draw.rectangle(boite(17, 35, 30, 3.5), fill=PLAQUE)


def rendre(taille: int, *, plaque=True, echelle=1.0, petit=None) -> Image.Image:
    """Rend à ×4 puis réduit : Pillow ne lisse pas ses formes."""
    grand = taille * SURECHANTILLON
    image = Image.new("RGBA", (grand, grand), (0, 0, 0, 0))
    cote = grand * echelle
    decalage = (grand - cote) / 2
    dessiner(
        image,
        cote,
        decalage,
        decalage,
        plaque=plaque,
        petit=taille < SEUIL_PETIT if petit is None else petit,
    )
    # BOX et non LANCZOS en petit : pas de halo autour des aplats.
    filtre = Image.BOX if taille < SEUIL_PETIT else Image.LANCZOS
    return image.resize((taille, taille), filtre)


def main() -> None:
    LINUX.mkdir(parents=True, exist_ok=True)

    rendre(1024).save(ASSETS / "icon.png")
    # Zone sûre Android : 66 % du centre, le reste peut être rogné par le masque.
    rendre(1024, plaque=False, echelle=0.66).save(ASSETS / "adaptive-icon.png")
    rendre(1024, echelle=0.5).save(ASSETS / "splash-icon.png")

    rendre(64).save(RACINE / "static" / "favicon.png")
    rendre(512).save(RACINE / "docs" / "images" / "logo.png")
    for taille in TAILLES_LINUX:
        rendre(taille).save(LINUX / f"{taille}x{taille}.png")


if __name__ == "__main__":
    main()
