# Think'UP — icônes de l'appli, dérivées du logo du site.
#
# Le logo du site est un mot-signature vert sur fond transparent : tel quel, il serait
# illisible sur un écran d'accueil. On le met en « réserve » (crème) sur une tuile verte,
# ce qui reste lisible sur fond clair comme sur fond sombre.
#
#   python outils/generer-icones.py
#
# Source : site-src/Favikon-512.png (déposé là par outils/synchroniser.mjs).
# Sortie : appli/img/icone-*.png

import sys
from pathlib import Path
from PIL import Image

RACINE = Path(__file__).resolve().parent.parent
SOURCE = RACINE / "site-src" / "Favikon-512.png"
SORTIE = RACINE / "appli" / "img"

VERT = (0x38, 0x66, 0x5F)      # accent du site (theme-color de think-up.fr)
CREME = (0xF4, 0xEE, 0xE6)     # texte sur fond profond dans la charte du site


def tuile(taille, part, masque):
    """Tuile verte carrée, logo en crème occupant `part` du côté (sur son rectangle englobant)."""
    img = Image.new("RGBA", (taille, taille), VERT + (255,))
    cote = max(1, round(taille * part))
    echelle = min(cote / masque.width, cote / masque.height)
    cotes = (max(1, round(masque.width * echelle)), max(1, round(masque.height * echelle)))
    m = masque.resize(cotes, Image.LANCZOS)
    img.paste(Image.new("RGBA", cotes, CREME + (255,)), ((taille - cotes[0]) // 2, (taille - cotes[1]) // 2), m)
    return img


def main():
    if not SOURCE.exists():
        sys.exit("Logo source introuvable : lancez d'abord outils/synchroniser.mjs.")
    logo = Image.open(SOURCE).convert("RGBA")
    # Le logo d'origine a des bords doux (intérieur à 70-90 % d'opacité, contour à 100 %).
    # Pris tel quel, il donnerait des lettres « gravées ». On ne garde que la forme, pleine.
    forme = logo.getchannel("A").point(lambda a: 255 if a > 128 else 0)
    cadre = forme.getbbox()
    if not cadre:
        sys.exit("Le logo source est entièrement transparent.")
    masque = forme.crop(cadre)
    SORTIE.mkdir(parents=True, exist_ok=True)

    # Icônes « any » : logo large. Icône « maskable » : le système rogne les bords (zone sûre =
    # cercle de 80 % du côté), le logo est donc ramené pour tenir dans ce cercle.
    sorties = [
        ("icone-512.png", 512, 0.86),
        ("icone-192.png", 192, 0.86),
        ("icone-180.png", 180, 0.84),   # iOS : doit être carrée et opaque, iOS arrondit lui-même
        ("icone-masquable-512.png", 512, 0.54),
        ("icone-32.png", 32, 0.94),
    ]
    for nom, taille, part in sorties:
        chemin = SORTIE / nom
        tuile(taille, part, masque).convert("RGB").save(chemin, "PNG", optimize=True)
        print(f"  {nom} ({taille} px)")


if __name__ == "__main__":
    main()
