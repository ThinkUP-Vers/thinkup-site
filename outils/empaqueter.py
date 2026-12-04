# Think'UP — empaquetage de l'appli pour la mise en ligne.
#
#   python outils/empaqueter.py
#
# 1. Contrôle la génération du contenu et la parité des outils avec le site ; s'arrête si quelque
#    chose ne va pas (on ne met pas en ligne un paquet qui rate un contrôle).
# 2. Date l'adresse de chaque fichier écrit à la main dans index.html (« ?v=empreinte ») : l'hébergeur
#    garde les fichiers un an en cache sans les revérifier, donc un fichier modifié doit changer
#    d'adresse pour être rechargé par les visiteurs. (Les fichiers générés par la synchronisation
#    sont datés par elle.)
# 3. Rassemble appli/ dans thinkup-appli-deploy.zip, fichiers à la racine de l'archive.
# 4. Relit l'archive et vérifie qu'elle est complète et bien formée.
# 5. La compare au paquet précédent et annonce ce qui change : un paquet identique n'a pas à être
#    remis en ligne.
#
# Le paquet ne contient ni test, ni outil, ni note : uniquement l'application.

import hashlib
import json
import pathlib
import re
import subprocess
import sys
import zipfile

RACINE = pathlib.Path(__file__).resolve().parent.parent
APPLI = RACINE / "appli"
PAQUET = RACINE / "thinkup-appli-deploy.zip"
# Fichiers écrits à la main, chargés par index.html (les autres sont générés et datés ailleurs).
# Groupe 1 : le fichier ; groupe 2 : le début de son adresse datée (« ?v= »).
DATES = re.compile(r'((?:css/app\.css|js/(?:noyau|moteurs|lecteur|vues-outils|vues|app)\.js))(\?v=)[0-9a-f]*')


def arret(message):
    sys.exit("\nEMPAQUETAGE INTERROMPU\n" + message)


def controle(titre, commande):
    resultat = subprocess.run(commande, cwd=str(RACINE), capture_output=True, text=True, encoding="utf-8")
    if resultat.returncode != 0:
        arret(titre + " : au moins un contrôle n'est pas passé.\n\n" +
              (resultat.stdout[-1500:] + "\n" + resultat.stderr[-800:]).strip() +
              "\n\nCorrigez d'abord, puis relancez l'empaquetage.")
    print("  " + titre + " : conforme")


def empreinte(fichier):
    return hashlib.sha1(fichier.read_bytes()).hexdigest()[:10]


def version():
    """Ce que désigne l'adresse de js/app.js : c'est le nom du stockage hors ligne de chaque appareil
    installé et l'adresse du service worker. Calculé sur app.js et sur sw.js : un service worker
    corrigé change donc d'adresse, et remplace l'ancien partout."""
    return hashlib.sha1((APPLI / "js" / "app.js").read_bytes() + (APPLI / "sw.js").read_bytes()).hexdigest()[:10]


def paquet_precedent():
    """Contenu du paquet déjà fabriqué, s'il existe et s'il est lisible : {nom: contenu}."""
    if not PAQUET.exists():
        return {}
    try:
        with zipfile.ZipFile(PAQUET) as archive:
            return {nom: archive.read(nom) for nom in archive.namelist()}
    except (OSError, zipfile.BadZipFile):
        return {}


def main():
    if not (APPLI / "index.html").exists():
        arret("Dossier appli/ introuvable à côté de outils/.")

    print("Contrôles avant mise en paquet…")
    controle("contenu synchronisé", ["node", "outils/controle-generation.mjs"])
    controle("parité des outils avec le site", ["node", "tests/parite-outils.mjs"])

    print("Datation des adresses de fichiers…")
    index = APPLI / "index.html"
    texte = index.read_text(encoding="utf-8")
    sans_date = DATES.sub(r"\1", texte)
    if sans_date == texte:
        arret("Aucune adresse à dater trouvée dans index.html : sa mise en forme a changé.")
    compteur = [0]

    def dater(match):
        fichier = APPLI / match.group(1)
        if not fichier.exists():
            arret("index.html demande « " + match.group(1) + " », absent de appli/.")
        compteur[0] += 1
        # L'adresse de js/app.js porte la version de l'application, pas la seule empreinte du fichier.
        return match.group(1) + match.group(2) + (version() if match.group(1) == "js/app.js" else empreinte(fichier))

    index.write_text(DATES.sub(dater, texte), encoding="utf-8", newline="\n")
    print(f"  {compteur[0]} adresses datées dans index.html.")

    fichiers = sorted(p for p in APPLI.rglob("*") if p.is_file())
    print(f"Mise en paquet de {len(fichiers)} fichiers…")
    precedent = paquet_precedent()
    if PAQUET.exists():
        PAQUET.unlink()
    with zipfile.ZipFile(PAQUET, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for fichier in fichiers:
            archive.write(fichier, fichier.relative_to(APPLI).as_posix())

    # Relecture : tout ce que demande la page d'entrée, le manifeste et le service worker doit être là.
    with zipfile.ZipFile(PAQUET) as archive:
        noms = archive.namelist()
        endommages = archive.testzip()
        attendus = {"index.html", "manifest.webmanifest", "sw.js", "fichiers.json", ".htaccess"}
        page = archive.read("index.html").decode("utf-8")
        attendus.update(m for m in re.findall(r'(?:src|href)="([^"#?:]+\.(?:css|js|png|webp|webmanifest))"', page))
        manifeste = json.loads(archive.read("manifest.webmanifest").decode("utf-8"))
        attendus.update(i["src"] for i in manifeste["icons"])
        inventaire = json.loads(archive.read("fichiers.json").decode("utf-8"))
        attendus.update(inventaire["fichiers"])
        attendus.update(u.split("?")[0] for u in inventaire["scripts"])
        manquants = sorted(a for a in attendus if a not in noms)
        faux_sep = [n for n in noms if "\\" in n or n.startswith("/")]
        interdits = [n for n in noms if n.startswith(("tests/", "outils/")) or n.endswith((".md", ".py", ".mjs", ".log"))]
        if endommages or manquants or faux_sep or interdits:
            arret("Paquet mal formé — fichier endommagé : " + str(endommages) +
                  " ; manquants : " + ", ".join(manquants) +
                  " ; noms incorrects : " + ", ".join(faux_sep) +
                  " ; fichiers étrangers : " + ", ".join(interdits))
        taille_page = len(archive.read("index.html"))
        nouveaux = {nom: archive.read(nom) for nom in noms}

    poids = sum(f.stat().st_size for f in fichiers)
    print(f"\nPaquet prêt : {PAQUET.name}")
    print(f"  {len(fichiers)} fichiers · {poids / 1024 / 1024:.1f} Mo décompressés · {PAQUET.stat().st_size / 1024 / 1024:.1f} Mo en zip")
    print(f"  index.html : {taille_page / 1024:.0f} Ko · vérifié : rien ne manque, aucun fichier étranger.")
    modifie = sorted(n for n in noms if n in precedent and precedent[n] != nouveaux[n])
    ajoute = sorted(n for n in noms if n not in precedent)
    retire = sorted(n for n in precedent if n not in noms)
    if not precedent:
        print("  Premier paquet fabriqué.")
    elif not (modifie or ajoute or retire):
        print("  Identique au paquet précédent : rien de nouveau à mettre en ligne.")
    else:
        print("  Par rapport au paquet précédent —" +
              (f"\n    modifiés ({len(modifie)}) : " + ", ".join(modifie) if modifie else "") +
              (f"\n    ajoutés ({len(ajoute)}) : " + ", ".join(ajoute) if ajoute else "") +
              (f"\n    retirés ({len(retire)}) : " + ", ".join(retire) if retire else ""))


if __name__ == "__main__":
    main()
