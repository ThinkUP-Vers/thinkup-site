# Think'UP — mise à jour complète de l'application, en une commande.
#
#   python -I -X utf8 outils/mettre-a-jour.py
#
# Relit le site, régénère le contenu de l'appli, contrôle, lance les vérifications dans les
# navigateurs de test, puis fabrique thinkup-appli-deploy.zip. S'arrête à la première étape qui
# échoue : le paquet précédent n'est alors pas touché.
#
#   python -I -X utf8 outils/mettre-a-jour.py --rapide
#       → sans les vérifications navigateur. À réserver à un essai : ne pas mettre en ligne un
#         paquet vérifié seulement ainsi.
#
# Reste ensuite à mettre le paquet en ligne (ThinkUP-Appli-Guide.docx, section 2).

import pathlib
import shutil
import socket
import subprocess
import sys
import time
import urllib.request

RACINE = pathlib.Path(__file__).resolve().parent.parent
PAQUET = RACINE / "thinkup-appli-deploy.zip"
PORT = 8790
RAPIDE = "--rapide" in sys.argv[1:]
PYTHON = [sys.executable, "-I", "-X", "utf8"]


def lancer(titre, commande):
    print(f"\n— {titre}…", flush=True)
    if subprocess.run(commande, cwd=str(RACINE)).returncode != 0:
        sys.exit(f"\nARRÊT — l'étape « {titre} » a échoué (détails ci-dessus). "
                 "Le paquet n'a pas été refait : le précédent reste en place.")


def serveur_lance():
    try:
        socket.create_connection(("127.0.0.1", PORT), timeout=1).close()
        return True
    except OSError:
        return False


def demarrer_serveur():
    # La sortie d'erreur du serveur est gardée : s'il ne démarre pas, c'est elle qui dit pourquoi.
    serveur = subprocess.Popen(PYTHON + ["outils/serveur-local.py", str(PORT)], cwd=str(RACINE),
                               stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True,
                               encoding="utf-8", errors="replace")
    for _ in range(80):
        if serveur.poll() is not None:
            lignes = (serveur.stderr.read() or "").strip().splitlines()
            cause = "\n  ".join(lignes[-3:])
            conseil = ("\n  → L'installation Python de ce poste est incomplète : la réparer "
                       "(installateur de python.org, option Repair).") if "No module named" in cause else ""
            sys.exit("ARRÊT — le serveur local de test ne démarre pas :\n  " + cause + conseil)
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{PORT}/", timeout=2)
            return serveur
        except OSError:
            time.sleep(0.25)
    serveur.terminate()
    sys.exit(f"ARRÊT — le serveur local ne répond pas sur le port {PORT}.")


def verifier_navigateurs():
    # Les tests ont besoin que l'appli soit servie : on lance le serveur local le temps du test.
    serveur = None
    try:
        if serveur_lance():
            print(f"  Serveur local déjà lancé sur le port {PORT} : réutilisé.")
        else:
            serveur = demarrer_serveur()
            print(f"  Serveur local lancé sur le port {PORT} pour la durée des vérifications.")
        lancer("Écrans et parcours (moteur de Chrome et Edge)", PYTHON + ["tests/e2e.py"])
        lancer("Autres navigateurs (moteur de Safari)", PYTHON + ["tests/navigateurs.py"])
    finally:
        if serveur is not None:
            serveur.terminate()
            try:
                serveur.wait(timeout=5)
            except subprocess.TimeoutExpired:
                serveur.kill()
            serveur.stderr.close()


def principal():
    print("Mise à jour de l'application Think'UP")
    if not (RACINE / "appli" / "index.html").exists():
        sys.exit("Dossier appli/ introuvable à côté de outils/.")
    if not shutil.which("node"):
        sys.exit("Node.js est introuvable : il sert à relire le site (nodejs.org).")

    lancer("Relecture du site et régénération du contenu", ["node", "outils/synchroniser.mjs"])
    lancer("Contrôle du contenu généré", ["node", "outils/controle-generation.mjs"])
    lancer("Comparaison des outils avec le site", ["node", "tests/parite-outils.mjs"])
    if RAPIDE:
        print("\n— Vérifications navigateur passées (--rapide).")
    else:
        print("\n— Vérifications dans les navigateurs de test…")
        verifier_navigateurs()
    lancer("Empaquetage", PYTHON + ["outils/empaqueter.py"])

    print(f"\nTERMINÉ — {PAQUET.name} est prêt ({PAQUET.stat().st_size / 1024 / 1024:.1f} Mo).")
    print("Il reste à le mettre en ligne : voir ThinkUP-Appli-Guide.docx, section 2.")
    if RAPIDE:
        print("Attention : les vérifications navigateur n'ont pas été lancées.")


if __name__ == "__main__":
    principal()
