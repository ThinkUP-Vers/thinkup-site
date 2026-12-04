# Think'UP — serveur local de contrôle.
# Sert le dossier appli/ à peu près comme le fera l'hébergeur — fichiers textes compressés,
# connexions maintenues —, pour essayer l'application dans un vrai navigateur (vitesse,
# installation, hors ligne) sans rien mettre en ligne.
#
#   python outils/serveur-local.py                  → http://127.0.0.1:8790/
#   python outils/serveur-local.py 9000             → autre port
#   python outils/serveur-local.py 8792 --sous-dossier
#       → sert le dossier parent : l'appli se trouve alors dans /appli/, comme elle le sera
#         chez l'hébergeur (public_html/appli/).
#   python outils/serveur-local.py 8790 --journal fichier.log
#       → note chaque demande dans le fichier (pour diagnostiquer).
#   python outils/serveur-local.py 8793 --dossier "C:\…\copie" --hebergeur
#       → sert une autre copie de l'appli, avec le cache d'un hébergeur : tout ce qui a déjà été
#         demandé est resservit tel quel pendant un an, sauf si le client demande une revérification
#         (« Cache-Control: no-cache » ou « max-age=0 », une date ou une empreinte à comparer).
#         Sert aux tests de mise à jour : un fichier remplacé sous le même nom ne se voit pas,
#         tant que l'application ne le redemande pas exprès.
#
# L'application ouverte en double-cliquant sur index.html fonctionne aussi, mais sans
# installation ni mode hors ligne : les navigateurs les réservent aux pages servies par http(s).
# Arrêt : Ctrl+C.

import gzip
import io
import os
import pathlib
import socketserver
import sys
import types

# http.server importe la table des entités HTML (« &eacute; »), qui ne sert ici qu'aux pages d'erreur
# et de liste de dossier. Sur un poste où l'installation Python est incomplète, elle peut manquer :
# on la remplace par une table vide, en le signalant, plutôt que de refuser de démarrer.
try:
    import html.entities  # noqa: F401
except ModuleNotFoundError:
    table = types.ModuleType("html.entities")
    table.html5 = {}
    sys.modules["html.entities"] = table
    print("Remarque : installation Python incomplète sur ce poste (html/entities.py absent). "
          "Ce serveur s'en passe, d'autres outils non : pense à la réparer "
          "(installateur de python.org, option Repair).", flush=True)

from http.server import SimpleHTTPRequestHandler  # noqa: E402

APPLI = pathlib.Path(__file__).resolve().parent.parent / "appli"
args = sys.argv[1:]
PORT = int(args[0]) if args and args[0].isdigit() else 8790
SOUS_DOSSIER = "--sous-dossier" in args
HERBERGEUR = "--hebergeur" in args
DOSSIER = pathlib.Path(args[args.index("--dossier") + 1]) if "--dossier" in args else (APPLI.parent if SOUS_DOSSIER else APPLI)
JOURNAL = args[args.index("--journal") + 1] if "--journal" in args else None
COMPRESSIBLES = (".js", ".css", ".json", ".html", ".webmanifest", ".svg", ".txt")
# Cache du « réseau de diffusion » : adresse → (corps, en-têtes). Jamais relu, jamais invalidé,
# sauf demande explicite du client — comme observé sur l'hébergement de Think'UP.
CACHE_HERBERGEUR = {}


def revendique_une_revérification(en_tetes):
    controle = (en_tetes.get("Cache-Control") or "").lower()
    return ("no-cache" in controle or "max-age=0" in controle or bool(en_tetes.get("Pragma"))
            or bool(en_tetes.get("If-None-Match")) or bool(en_tetes.get("If-Modified-Since")))


class Traitement(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"     # connexions maintenues, comme chez un hébergeur
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8",
        ".webmanifest": "application/manifest+json", ".json": "application/json",
        ".webp": "image/webp", ".svg": "image/svg+xml",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DOSSIER), **kwargs)

    def send_head(self):
        if HERBERGEUR:
            return self.comme_un_hebergeur()
        # Fichier texte demandé en gzip : servi compressé (comme chez l'hébergeur). Sinon, tel quel.
        chemin = self.translate_path(self.path)
        if os.path.isfile(chemin) and chemin.endswith(COMPRESSIBLES) and "gzip" in self.headers.get("Accept-Encoding", ""):
            with open(chemin, "rb") as fichier:
                compresse = gzip.compress(fichier.read(), compresslevel=9)
            self.send_response_only(200)
            self.send_header("Date", self.date_time_string())
            self.send_header("Content-Type", self.extensions_map.get(os.path.splitext(chemin)[1], "text/plain"))
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Content-Length", str(len(compresse)))
            self.send_header("Vary", "Accept-Encoding")
            self.end_headers()
            self.log_message('"%s" 200, gzip %d octets' % (self.requestline, len(compresse)))
            return io.BytesIO(compresse)
        return super().send_head()

    def comme_un_hebergeur(self):
        """Ce qui a déjà été demandé est resservit tel quel, même si le fichier a changé depuis —
        sauf si le client demande une revérification : alors on retourne à la source. Les pages sont
        gardées une heure, le reste un an (ce que dit l'en-tête Cache-Control) : le navigateur, lui
        aussi, ne redemande rien tant qu'on ne lui dit pas de revérifier."""
        chemin = pathlib.Path(self.translate_path(self.path))
        if chemin.is_dir() and (chemin / "index.html").is_file():
            chemin = chemin / "index.html"
        cle = self.path
        if cle in CACHE_HERBERGEUR and not revendique_une_revérification(self.headers):
            corps, en_tetes = CACHE_HERBERGEUR[cle]
            self.log_message('"%s" 200, cache de l\'hébergeur' % self.requestline)
            return self.envoyer(corps, en_tetes)
        if not chemin.is_file():
            return super().send_head()          # introuvable : jamais gardé en cache
        with open(chemin, "rb") as fichier:
            brut = fichier.read()
        compressible = chemin.suffix.lower() in COMPRESSIBLES and "gzip" in self.headers.get("Accept-Encoding", "")
        corps = gzip.compress(brut, compresslevel=9) if compressible else brut
        en_tetes = [("Content-Type", self.extensions_map.get(chemin.suffix.lower(), "text/plain"))]
        if compressible:
            en_tetes.append(("Content-Encoding", "gzip"))
            en_tetes.append(("Vary", "Accept-Encoding"))
        en_tetes.append(("Cache-Control", "public, max-age=3600" if chemin.suffix.lower() == ".html"
                         else "public, max-age=31536000, immutable"))
        CACHE_HERBERGEUR[cle] = (corps, en_tetes)
        self.log_message('"%s" 200, source' % self.requestline)
        return self.envoyer(corps, en_tetes)

    def envoyer(self, corps, en_tetes):
        self.send_response_only(200)
        self.send_header("Date", self.date_time_string())
        for nom, valeur in en_tetes:
            self.send_header(nom, valeur)
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        return io.BytesIO(corps)

    def log_request(self, code="-", size="-"):
        self.log_message('"%s" %s %s' % (self.requestline, str(code), str(size)))

    def end_headers(self):
        # Le navigateur doit revérifier chaque fichier à chaque chargement : on voit toujours la
        # dernière version. (L'appli date elle-même l'adresse de ses fichiers : voir outils/empaqueter.py.)
        # En mode « hébergeur », l'en-tête est celui du cache simulé.
        if not HERBERGEUR:
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, format, *args):
        if JOURNAL:
            with open(JOURNAL, "a", encoding="utf-8") as fichier:
                fichier.write("%s - %s\n" % (self.address_string(), format % args))


if not (DOSSIER / "index.html").exists() and not (DOSSIER / "appli" / "index.html").exists():
    sys.exit("Aucune application (index.html) dans le dossier servi : " + str(DOSSIER) + ".")

socketserver.TCPServer.allow_reuse_address = True
socketserver.ThreadingTCPServer.daemon_threads = True
with socketserver.ThreadingTCPServer(("127.0.0.1", PORT), Traitement) as serveur:
    ou = f"http://127.0.0.1:{PORT}/appli/" if SOUS_DOSSIER else f"http://127.0.0.1:{PORT}/"
    print(f"Appli Think'UP servie sur {ou}" + (" (cache d'hébergeur)" if HERBERGEUR else "") + " — Ctrl+C pour arrêter.", flush=True)
    try:
        serveur.serve_forever()
    except KeyboardInterrupt:
        print("Serveur arrêté.")
