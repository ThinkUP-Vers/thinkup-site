#!/usr/bin/env python
"""Tests de bout en bout de l'appli Think'UP, dans un vrai navigateur (Chromium, via Playwright).

    python outils/serveur-local.py 8790      # dans un premier terminal
    python tests/e2e.py                      # dans un second

Contrôle chaque écran sur téléphone et sur grand écran (affiché, sans débordement, sans erreur,
sans lien mort), les parcours complets des outils, l'envoi des formulaires (le script du site est
simulé : rien n'est réellement envoyé), le mode hors ligne (documents téléchargeables compris), les
conditions d'installation, l'installation dans un sous-dossier, comme chez l'hébergeur, et la mise à
jour publiée après une première visite.
Les captures d'écran sont rangées dans tests/captures/."""

import hashlib
import io
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from PIL import Image
from playwright.sync_api import Error, sync_playwright

RACINE = Path(__file__).resolve().parent.parent
BASE = "http://127.0.0.1:8790/"
PORT_SOUS_DOSSIER = 8792                 # deuxième serveur, lancé par le test lui-même
BASE_SOUS_DOSSIER = f"http://127.0.0.1:{PORT_SOUS_DOSSIER}/appli/"
PORT_MISE_A_JOUR = 8793                  # troisième serveur : une copie modifiable de l'appli, cache d'hébergeur
BASE_MISE_A_JOUR = f"http://127.0.0.1:{PORT_MISE_A_JOUR}/"
PDF = "documents/ThinkUP_Checklist_AI_Act.pdf"
# Un document demandé par la page elle-même (donc servi par le service worker) : nombre d'octets reçus,
# et ce qu'il en est d'une lecture par morceaux, comme fait le lecteur de PDF du navigateur.
LIRE_TAILLE = """async (u) => { try { return (await (await fetch(u, {cache: 'no-store'})).arrayBuffer()).byteLength; } catch (e) { return -1; } }"""
LIRE_MORCEAUX = """async (u) => { try { const r = await fetch(u, {cache: 'no-store', headers: {Range: 'bytes=0-99'}});
  return { statut: r.status, octets: (await r.arrayBuffer()).byteLength }; } catch (e) { return { statut: 0, octets: -1 }; } }"""
CAPTURES = Path(__file__).resolve().parent / "captures"
echecs = []
compteur = 0


def verifier(condition, message):
    global compteur
    compteur += 1
    if not condition:
        echecs.append(message)
        print("  ÉCHEC —", message)


def normal(texte):
    """Minuscules, espaces insécables et doublons ramenés à une espace : la mise en forme
    (majuscules décoratives, séparateurs de milliers) ne doit pas faire échouer une comparaison."""
    return re.sub(r"\s+", " ", texte.replace("\u00a0", " ").replace("\u202f", " ")).strip().lower()


def chiffres(texte):
    """Un nombre tel qu'il s'affiche, espaces retirés (« 17 640 € » → « 17640€ »)."""
    return normal(texte).replace(" ", "")


class Ecran:
    """Un navigateur avec une taille d'écran, qui relève toutes ses erreurs."""

    def __init__(self, navigateur, largeur, hauteur, nom, base=BASE, **options):
        self.nom = nom
        self.base = base
        self.contexte = navigateur.new_context(viewport={"width": largeur, "height": hauteur}, locale="fr-FR", **options)
        self.page = self.contexte.new_page()
        self.erreurs = []
        self.page.on("console", lambda m: self.erreurs.append(f"console.{m.type} : {m.text}") if m.type == "error" else None)
        self.page.on("pageerror", lambda e: self.erreurs.append(f"erreur de script : {e}"))
        self.page.on("requestfailed", lambda r: self.erreurs.append(f"requête en échec : {r.url}"))
        # Filet de sécurité : aucun test ne doit joindre le vrai formulaire du site (un message d'essai
        # partirait à Patrick). Les envois sont simulés page par page ; si une simulation manquait, la
        # requête est arrêtée ici — et signalée comme une anomalie du test.
        self.contexte.route("https://think-up.fr/envoi-contact.php*",
                            lambda route: (echecs.append(f"{nom} : requête réelle vers le formulaire du site, arrêtée ({route.request.method})"), route.abort()))

    def ouvrir(self, route="#/"):
        self.page.goto(self.base + route)
        self.attendre(route)

    def attendre(self, ou=""):
        # Un écran qui ne s'affiche pas est signalé et le parcours continue : on veut la liste complète.
        try:
            self.page.wait_for_function(
                "() => { const c = document.getElementById('contenu'); return c && c.innerText.trim().length > 15; }", timeout=6000)
        except Exception:
            extrait = self.page.evaluate("document.getElementById('contenu').innerText.slice(0, 200)")
            verifier(False, f"{self.nom} — {ou} : l'écran ne s'affiche pas. " + " | ".join(self.erreurs[:3]) + f" | contenu : {extrait!r}")
            self.erreurs.clear()
        self.page.wait_for_timeout(150)

    def aller(self, route):
        self.page.evaluate("r => { location.hash = r; }", route)
        self.attendre(route)

    def texte(self, selecteur="#contenu"):
        return normal(self.page.inner_text(selecteur))

    def nombre(self, selecteur):
        return chiffres(self.page.inner_text(selecteur))

    def sans_erreurs(self, ou):
        # L'erreur « 500 » est celle que le test provoque lui-même (simulation d'un serveur en panne).
        relevees = [x for x in self.erreurs if "status of 500" not in x]
        verifier(not relevees, f"{self.nom} — {ou} : " + " | ".join(relevees[:3]))
        self.erreurs.clear()

    def capture(self, nom, toute_la_page=False):
        # On laisse aux animations d'apparition le temps de finir : une capture prise au premier
        # instant montrerait des éléments encore transparents.
        self.page.wait_for_timeout(450)
        CAPTURES.mkdir(parents=True, exist_ok=True)
        self.page.screenshot(path=str(CAPTURES / f"{self.nom}-{nom}.png"), full_page=toute_la_page)


def controle_ecran(e, route, capture=None):
    """Un écran est affiché, lisible, sans débordement, sans lien mort ni valeur affichée par erreur."""
    e.aller(route)
    if route.startswith("#/p/"):
        # Les pages de lecture arrivent dans un fichier demandé après le premier affichage.
        e.page.wait_for_selector(".lecteur", timeout=8000)
    elif route == "#/ressources":
        # L'écran Ressources donne les titres de ces pages : il attend le même fichier.
        e.page.wait_for_selector("a[download]", timeout=8000)
    texte = e.texte()
    verifier(len(texte) > 15, f"{e.nom} {route} : écran vide")
    debordement = e.page.evaluate("Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
    verifier(debordement <= 1, f"{e.nom} {route} : débordement horizontal de {debordement}px")
    bizarre = re.search(r"\bundefined\b|\bnan\b|\[object object\]|\bnull\b", texte)
    verifier(not bizarre, f"{e.nom} {route} : valeur affichée par erreur ({bizarre.group(0) if bizarre else ''})")
    # Liens pointant vers un écran inexistant, dans l'écran et dans les pages du site lues.
    morts = e.page.evaluate("""() => {
      const urls = (racine) => Array.from(racine.querySelectorAll('a[data-route]')).map(a => a.getAttribute('data-route'))
        .concat(Array.from(racine.querySelectorAll('a[href^="#/"]')).map(a => a.getAttribute('href')));
      let tous = urls(document);
      document.querySelectorAll('.lecteur').forEach(h => { if (h.shadowRoot) tous = tous.concat(urls(h.shadowRoot)); });
      return Array.from(new Set(tous)).filter(u => !window.TU.connait(u));
    }""")
    verifier(not morts, f"{e.nom} {route} : liens sans écran ({', '.join(morts[:4])})")
    # Chaque icône affichée renvoie à un dessin existant (sinon : une case vide).
    muettes = e.page.evaluate("Array.from(new Set(Array.from(document.querySelectorAll('use')).map(u => u.getAttribute('href')))).filter(h => !document.querySelector(h))")
    verifier(not muettes, f"{e.nom} {route} : icônes sans dessin ({', '.join(muettes[:4])})")
    if capture:
        e.capture(capture)
    return texte


def parcourir_questionnaire(e, options):
    """Choisit une option à chaque question, jusqu'au résultat."""
    for i in options:
        e.page.wait_for_selector(".options .option")
        e.page.click(f'.options .option[data-i="{i}"]')
        e.page.wait_for_timeout(330)
    e.page.wait_for_selector(".verdict")


def simuler_envoi(e, statut=200):
    """Le script du site est remplacé par une réponse simulée : aucun message n'est réellement envoyé."""
    envoyes = []

    def repondre(route):
        envoyes.append(route.request.post_data)
        route.fulfill(status=statut, body="ok" if statut == 200 else "erreur", content_type="text/plain")

    e.page.route("**/envoi-contact.php", repondre)
    return envoyes


def prix_attendus(cfg, cle):
    """Le tarif tel que la boutique du site l'affiche, d'après boutique-config.js : hors taxes avec la
    TVA en sus quand elle s'applique, sinon avec la mention de franchise. Renvoie (montant, mention)."""
    offre = cfg["offres"][cle]
    if cfg["tvaApplicable"]:
        ttc = f"{round(offre['prixEUR'] * (1 + cfg['tauxTVA']), 2):g}".replace(".", ",")
        return chiffres(f"{offre['prixEUR']:g} € HT"), chiffres(f"soit {ttc} € TTC (TVA {cfg['tauxTVA'] * 100:g} %)")
    return chiffres(f"{offre['prixEUR']:g} €"), chiffres("TVA non applicable, art. 293 B du CGI")


# ── Écrans ───────────────────────────────────────────────────────────────────
LECTURE = [
    "methode", "resultats", "patrick", "faq", "consultant-ia-versailles",
    "budget-ia-2027", "ia-transforme-les-metiers-plan-manager", "quels-processus-automatiser", "tableau-de-bord-roi-ia-90-jours",
    "newsletter-2026-09", "ai-act-rgpd-checklist-pme", "preparer-ses-donnees-ia", "liberer-cinq-heures-par-semaine-ia",
    "validation-humaine-ia", "premier-cas-usage-ia", "chatgpt-nest-pas-une-strategie-ia", "ia-pme-ce-qui-marche",
    "choisir-consultant-ia", "taches-invisibles-cout-pme", "calculer-roi-ia", "erreurs-projets-ia-pme",
    "mentions-legales", "politique-confidentialite", "cgv", "cgv-2026-11-20",
]
ECRANS = [
    "#/", "#/outils", "#/outils/iceberg", "#/outils/roi", "#/outils/ia-act", "#/outils/rgpd",
    "#/outils/ia-act/reperes", "#/outils/rgpd/reperes", "#/resultats",
    "#/offres", "#/offres/outil-30-jours", "#/offres/atelier", "#/offres/diagnostic", "#/offres/pilotage",
    "#/offres/savoir-faire", "#/offres/conformite", "#/offres/appels-offres", "#/offres/inconnu",
    "#/ressources", "#/ressources/blog", "#/contact",
] + ["#/p/" + page for page in LECTURE]
A_CAPTURER = {"#/", "#/outils/ia-act/reperes", "#/offres/atelier", "#/ressources/blog", "#/outils", "#/offres", "#/p/methode", "#/contact"}


def parcourir_tous_les_ecrans(navigateur):
    for nom, largeur, hauteur, options in [
        ("telephone", 390, 844, {"is_mobile": True, "has_touch": True}),
        ("grand-ecran", 1366, 850, {}),
    ]:
        e = Ecran(navigateur, largeur, hauteur, nom, **options)
        e.ouvrir()
        verifier(e.page.evaluate("!!document.querySelector('.onglet.actif')"), f"{nom} : aucun onglet actif à l'ouverture")
        for route in ECRANS:
            capture = route.strip("#/").replace("/", "-") if route in A_CAPTURER else None
            texte = controle_ecran(e, route, capture)
            if route.startswith("#/p/"):
                longueur = e.page.evaluate("() => { const h = document.querySelector('.lecteur'); return h && h.shadowRoot ? h.shadowRoot.querySelector('main').textContent.length : 0; }")
                verifier(longueur > 300, f"{nom} {route} : page du site vide ou non montée ({longueur} signes)")
                verifier(e.page.evaluate("!!document.querySelector('.barre-progression')"), f"{nom} {route} : barre de lecture absente")
            if route in ("#/", "#/outils", "#/offres", "#/ressources", "#/contact"):
                verifier(not e.page.is_visible("#retour"), f"{nom} {route} : bouton retour affiché sur un écran d'entrée")
            else:
                verifier(e.page.is_visible("#retour"), f"{nom} {route} : bouton retour absent")
            verifier(len(e.page.title()) > 6, f"{nom} {route} : titre de page vide")
            e.sans_erreurs(route)
        # Une adresse inconnue ramène à l'accueil, sans message d'erreur.
        e.aller("#/page-inconnue")
        verifier(e.page.evaluate("location.hash") == "#/" and "un outil d'ia qui tourne" in e.texte(), f"{nom} : adresse inconnue mal gérée ({e.page.evaluate('location.hash')})")
        verifier(e.page.is_visible("#retour") is False, f"{nom} : retour affiché après une adresse inconnue")
        e.sans_erreurs("adresse inconnue")
        e.capture("accueil")
        e.contexte.close()
        print(f"  {len(ECRANS)} écrans contrôlés sur {nom.replace('-', ' ')}.")


# ── Parcours de l'Indice Iceberg ─────────────────────────────────────────────
def parcours_iceberg(navigateur):
    e = Ecran(navigateur, 390, 844, "telephone", is_mobile=True, has_touch=True)
    e.ouvrir("#/outils/iceberg")
    verifier("commencer le diagnostic" in e.texte() and "7 questions" not in e.texte() and "8 questions" not in e.texte(), "Indice Iceberg : accueil de l'outil inattendu")
    e.capture("iceberg-intro")

    # On quitte au milieu : la reprise est proposée à l'aller suivant.
    e.page.click("[data-commencer]")
    e.page.wait_for_selector(".options .option")
    verifier("question 1 / 8" in e.texte(), "Indice Iceberg : première question non affichée")
    e.page.click('.options .option[data-i="1"]')
    e.page.wait_for_timeout(450)
    verifier("question 2 / 8" in e.texte(), "Indice Iceberg : passage à la question 2")
    e.page.click('.options .option[data-i="2"]')
    e.page.wait_for_timeout(450)
    e.aller("#/outils")
    e.aller("#/outils/iceberg")
    verifier("reprendre — question 3 sur 8" in e.texte(), "Indice Iceberg : reprise proposée à la question 3")
    e.page.click("[data-recommencer]")
    verifier("question 1 / 8" in e.texte(), "Indice Iceberg : recommencer ne repart pas de la première question")
    e.page.click('.options .option[data-i="1"]')
    e.page.wait_for_timeout(450)
    e.page.click("[data-abandonner]")
    verifier("reprendre — question 2 sur 8" in e.texte(), "Indice Iceberg : arrêt en cours de questionnaire mal géré")
    e.page.click("[data-commencer]")
    e.page.click('[data-precedent]')
    e.attendre()
    verifier("question 1 / 8" in e.texte(), "Indice Iceberg : retour à la question précédente")
    e.page.click('.options .option[data-i="1"]')
    e.page.wait_for_timeout(450)
    for i in [2, 3, 0, 1, 2, 3, 1]:            # questions 2 à 8
        e.page.wait_for_selector(".options .option")
        e.page.click(f'.options .option[data-i="{i}"]')
        e.page.wait_for_timeout(450)
    e.page.wait_for_selector(".chiffre-hero-n[data-cible]")
    e.page.wait_for_timeout(1400)
    attendu = e.page.evaluate("window.TU.moteurs.iceberg.resultat([1, 2, 3, 0, 1, 2, 3, 1])")
    verifier(e.nombre(".chiffre-hero-n") == str(attendu["heures"]), f"Indice Iceberg : heures affichées {e.nombre('.chiffre-hero-n')} au lieu de {attendu['heures']}")
    texte = e.texte()
    verifier(normal("Potentiel récupérable estimé") in texte and attendu["palier"]["name"].lower() in texte and attendu["prio"]["titre"].lower() in texte, "Indice Iceberg : profil ou priorité absent")
    verifier(normal("se rembourse en moins de douze mois") in texte and normal(attendu["amorce"])[:60] in texte, "Indice Iceberg : business case ou seuil absent")
    verifier(e.page.locator(".feuille-route-item").count() == 3, "Indice Iceberg : la feuille de route doit compter 3 étapes")
    verifier(e.page.locator(".niveau").count() == 5 and e.page.locator(".niveau-libelle.faible").count() == 1, "Indice Iceberg : 5 leviers et un seul point faible attendus")
    verifier(f"≈ {attendu['partImmergee']} % immergé" in texte, "Indice Iceberg : part immergée absente")
    # La teinte reste à l'intérieur de l'iceberg : son bas coïncide avec celui du dessin.
    e.page.wait_for_timeout(1300)                # la ligne d'eau monte en une seconde
    verifier(e.page.evaluate("document.querySelector('.iceberg-eau').style.transform") == f"translateY({100 - attendu['partImmergee']}%)",
             "Indice Iceberg : la teinte de l'eau ne monte pas au niveau calculé")
    # La teinte reste à l'intérieur de l'iceberg et s'arrête à la ligne d'eau : on regarde les pixels
    # du dessin — sous la ligne, la masse est verdie ; juste au-dessus, elle est restée sable.
    image = Image.open(io.BytesIO(e.page.locator(".iceberg-mesure").screenshot())).convert("RGB")
    largeur, hauteur = image.size
    part = attendu["partImmergee"] / 100
    sous_leau = image.getpixel((largeur // 2, int(hauteur * (1 - part / 2))))
    hors_deau = image.getpixel((largeur // 2, int(hauteur * (1 - part) - 10)))
    verifier(sous_leau[1] > sous_leau[0] + 5 and hors_deau[0] > hors_deau[1] + 5,
             f"Indice Iceberg : la teinte de l'eau n'est pas au bon endroit (sous l'eau {sous_leau}, au-dessus {hors_deau})")
    verifier(e.page.evaluate("document.querySelector('.iceberg-ligne').style.bottom") == f"{attendu['partImmergee']}%", "Indice Iceberg : le repère « % immergé » ne suit pas la ligne d'eau")
    verifier(e.page.locator(".niveau-remplissage").first.evaluate("el => parseFloat(el.style.width)") > 0, "Indice Iceberg : barres des leviers non remplies")
    e.capture("iceberg-resultat")
    e.capture("iceberg-resultat-complet", toute_la_page=True)

    historique = e.page.evaluate("JSON.parse(localStorage.getItem('tu_iceberg_historique_v1') || '[]')")
    verifier(len(historique) == 1 and historique[0]["resultat"]["heures"] == attendu["heures"], "Indice Iceberg : résultat non enregistré dans l'historique")
    verifier(e.page.locator('.onglet[data-onglet="#/outils"] .pastille').inner_text() == "1", "Indice Iceberg : pastille de l'onglet Outils absente")

    # Restitution par e-mail : consentement obligatoire ; serveur en panne : rien n'est perdu ; puis envoi (simulé).
    echoues = simuler_envoi(e, statut=500)
    e.page.fill("#gl-nom", "Jean Dupont")
    e.page.fill("#gl-email", "jean@exemple.fr")
    e.page.click("form[data-restitution] button[type=submit]")
    verifier(e.page.is_visible("form[data-restitution] .erreur-formulaire") and not echoues, "Indice Iceberg : envoi sans consentement accepté")
    e.page.check("form[data-restitution] .consentement input")
    e.page.click("form[data-restitution] button[type=submit]")
    e.page.wait_for_timeout(500)
    verifier(len(echoues) == 1 and e.page.is_visible("form[data-restitution] .erreur-formulaire")
             and e.page.get_attribute("form[data-restitution] .erreur-formulaire a", "href").startswith("mailto:patrick@thinkupcom.com")
             and e.page.is_visible("#gl-nom"), "Indice Iceberg : échec de l'envoi mal géré (la saisie doit rester et un e-mail être proposé)")
    e.page.unroute("**/envoi-contact.php")
    envoyes = simuler_envoi(e)
    e.page.click("form[data-restitution] button[type=submit]")
    e.page.wait_for_selector("[data-succes]")
    verifier(len(envoyes) == 1 and "diagnostic_consent=1" in envoyes[0] and "jean%40exemple.fr" in envoyes[0] and "ack=1" in envoyes[0]
             and f"score+{attendu['score']}%2F100" in envoyes[0], f"Indice Iceberg : champs envoyés inattendus ({envoyes[0][:160] if envoyes else 'rien'})")
    verifier("c'est bien reçu" in e.page.inner_text("[data-succes]").lower() and not e.page.is_visible("form[data-restitution]"), "Indice Iceberg : confirmation absente ou formulaire encore visible")
    e.page.unroute("**/envoi-contact.php")
    e.sans_erreurs("parcours Indice Iceberg")

    # Résultats enregistrés.
    e.aller("#/resultats")
    verifier(f"indice {attendu['score']}/100" in e.texte() and attendu["palier"]["name"].lower() in e.texte(), "Mes résultats : le diagnostic n'apparaît pas")
    verifier(e.page.locator('.onglet[data-onglet="#/outils"] .pastille').inner_text() == "1", "Mes résultats : onglet Outils non actif")
    e.capture("mes-resultats")
    e.page.click(".registre-item")
    e.attendre()
    e.page.wait_for_timeout(1400)            # le compteur d'heures s'anime
    verifier(e.nombre(".chiffre-hero-n") == str(attendu["heures"]) and "calculé le" in e.texte() and e.page.locator("form[data-restitution]").count() == 0,
             "Mes résultats : résultat enregistré mal rouvert")
    verifier("refaire le diagnostic" in e.texte(), "Mes résultats : action « refaire » absente")

    # Refaire : on repart de la première question, et le historique est conservé.
    e.page.click("[data-refaire]")
    e.attendre()
    verifier("question 1 / 8" in e.texte(), "Indice Iceberg : « refaire » ne repart pas de la première question")

    # Retour en arrière : l'écran précédent est retrouvé.
    e.page.click("#retour")
    e.page.wait_for_timeout(350)
    verifier(e.page.evaluate("location.hash") == "#/resultats/iceberg/0", "Retour : l'écran précédent n'est pas retrouvé")
    e.contexte.close()
    print("  Indice Iceberg : parcours, arrêt et reprise, enregistrement, restitution, résultats enregistrés, retour.")


# ── Parcours des diagnostics de conformité ───────────────────────────────────
def parcours_conformite(navigateur):
    e = Ecran(navigateur, 390, 844, "telephone", is_mobile=True, has_touch=True)

    # IA Act : un tri de candidatures utilisé par l'entreprise = haut risque (annexe III), déployeur.
    e.ouvrir("#/outils/ia-act")
    verifier(e.page.locator(".decompte-carte").count() == 4, "IA Act : 4 échéances attendues")
    verifier("ne quittent pas votre navigateur" in e.texte(), "IA Act : engagement de confidentialité absent")
    e.capture("ia-act-accueil")
    e.page.click("[data-commencer]")
    e.page.click("[data-continuer]")
    verifier(e.page.is_visible("#conf-nom"), "IA Act : le nom du système doit être obligatoire")
    e.page.fill("#conf-nom", "Tri des candidatures")
    e.page.click("[data-continuer]")
    parcourir_questionnaire(e, [0, 0, 0, 1, 0, 1, 0])     # déployeur · aucune pratique interdite · hors annexe I · emploi · influence une décision · profilage · sans obligation d'article 50
    texte = e.texte()
    verifier("haut risque — annexe iii" in texte and "tri des candidatures" in texte, f"IA Act : qualification inattendue ({texte[:160]})")
    verifier(e.page.locator("ul.obligations li").count() == 9, f"IA Act : 9 obligations attendues, {e.page.locator('ul.obligations li').count()} affichées")
    verifier("article 26, § 7" in texte and "article 4" in texte and "ce que cela implique" in texte, "IA Act : références d'articles ou titre de section absents")
    e.capture("ia-act-verdict")
    e.page.click("[data-ajouter]")
    registre = e.page.evaluate("JSON.parse(localStorage.getItem('tu_iaact_registre_v1') || '[]')")
    verifier(len(registre) == 1 and registre[0]["n"] == 9 and registre[0]["role"] == "deployeur" and registre[0]["niveau"] == "Haut risque — annexe III",
             f"IA Act : registre mal enregistré ({registre})")
    verifier("tri des candidatures" in e.texte() and "9 obligations identifiées" in e.texte(), "IA Act : registre non affiché après l'ajout")

    # Une pratique interdite : verdict immédiat, quel que soit le rôle.
    e.page.click("[data-commencer]")
    e.page.fill("#conf-nom", "Notation sociale des salariés")
    e.page.click("[data-continuer]")
    parcourir_questionnaire(e, [2, 3])
    verifier("pratique interdite" in e.texte() and "35 m€" in e.texte(), "IA Act : pratique interdite non reconnue")
    verifier(not e.page.is_visible("form[data-restitution]"), "IA Act : structure inattendue")

    # Retour en arrière dans les questions, puis arrêt : la reprise est proposée à l'étape quittée.
    e.page.click("[data-recommencer]")
    e.page.fill("#conf-nom", "Assistant de rédaction")
    e.page.click("[data-continuer]")
    e.page.click('.options .option[data-i="0"]')
    e.page.wait_for_timeout(360)
    verifier("étape 3" in e.texte(), "IA Act : étape 3 attendue")
    e.page.click("[data-precedent]")
    e.attendre()
    verifier("étape 2" in e.texte(), "IA Act : retour à l'étape 2")
    e.page.click('[data-precedent]')
    e.attendre()
    verifier(e.page.input_value("#conf-nom") == "Assistant de rédaction", "IA Act : retour au nom, saisie conservée")
    e.page.click("[data-continuer]")
    e.page.click('.options .option[data-i="0"]')
    e.page.wait_for_timeout(360)
    e.page.click("[data-abandonner]")
    verifier("reprendre — étape 3" in e.texte(), "IA Act : arrêt en cours de questionnaire mal géré")
    e.page.click("[data-recommencer]")
    verifier(e.page.input_value("#conf-nom") == "", "IA Act : recommencer ne vide pas la saisie")

    # Registre : retrait d'une ligne, impression, export.
    e.page.click("[data-abandonner]")
    verifier(e.page.is_visible("[data-abandonner]") is False, "IA Act : arrêt non pris en compte")
    e.page.evaluate("document.querySelector('details.registre-volet').open = true")
    with e.page.expect_download() as export_en_cours:
        e.page.click("[data-exporter]")
    csv = Path(export_en_cours.value.path()).read_text(encoding="utf-8-sig")
    verifier(csv.splitlines()[0] == '"Système";"Rôle";"Qualification";"Obligations identifiées";"Qualifié le"' and '"Tri des candidatures";"Déployeur";"Haut risque — annexe III";9;' in csv,
             f"IA Act : export CSV inattendu ({csv[:160]})")
    e.page.evaluate("window.print = () => { window.__impression = document.getElementById('impression').innerHTML; }")
    e.page.click("[data-imprimer]")
    impression = normal(e.page.evaluate("window.__impression"))
    verifier("registre des systèmes d'ia" in impression and "tri des candidatures" in impression and "article 26, § 7" in impression and "ne remplace pas une analyse juridique" in impression,
             "IA Act : registre imprimé incomplet")
    e.page.click("[data-effacer]")
    verifier(e.page.evaluate("JSON.parse(localStorage.getItem('tu_iaact_registre_v1')).length") == 1, "IA Act : effacement sans confirmation")
    e.page.click("[data-effacer]")
    verifier(e.page.evaluate("JSON.parse(localStorage.getItem('tu_iaact_registre_v1')).length") == 0, "IA Act : effacement confirmé sans effet")
    verifier("aucun système qualifié" in e.texte(), "IA Act : registre vide mal signalé")
    e.sans_erreurs("parcours IA Act")

    # RGPD : la paie fondée sur le consentement, sans durée de conservation = deux ruptures.
    e.ouvrir("#/outils/rgpd")
    verifier("état du droit au" in e.texte(), "RGPD : date d'état du droit absente")
    e.page.click("[data-commencer]")
    e.page.fill("#conf-nom", "Paie")
    e.page.click("[data-continuer]")
    parcourir_questionnaire(e, [1, 3, 0, 0, 0, 0, 2, 0])
    texte = e.texte()
    verifier("2 points à traiter" in texte and "consentement de salariés" in texte and "aucune durée de conservation" in texte, f"RGPD : verdict inattendu ({texte[:200]})")
    verifier("points à traiter" in texte and "à faire pour cette fiche" in texte and "compléter la fiche de registre" in texte, "RGPD : sections du résultat absentes")
    verifier(e.page.locator("ul.obligations li.hi").count() == 2, "RGPD : 2 points prioritaires attendus")
    verifier(e.page.locator("ul.obligations li").count() == 5, f"RGPD : 7 lignes attendues au total (2 points + 5 à faire), {e.page.locator('ul.obligations li').count()} affichées")
    e.capture("rgpd-verdict")
    e.page.click("[data-ajouter]")
    registre = e.page.evaluate("JSON.parse(localStorage.getItem('tu_rgpd_registre_v1') || '[]')")
    verifier(len(registre) == 1 and registre[0]["base"] == "consentement" and registre[0]["pers"] == "salaries" and registre[0]["alertes"] == 2, f"RGPD : registre mal enregistré ({registre})")
    verifier("base légale : consentement" in e.texte(), "RGPD : base légale absente du registre")

    # Sans rupture.
    e.page.click("[data-commencer]")
    e.page.fill("#conf-nom", "Comptabilité")
    e.page.click("[data-continuer]")
    parcourir_questionnaire(e, [3, 1, 0, 0, 0, 0, 0, 0])
    verifier("aucune rupture détectée" in e.texte(), "RGPD : traitement sain non reconnu")
    verifier(e.page.locator("ul.obligations li.hi").count() == 0, "RGPD : point prioritaire affiché à tort")
    e.page.click("[data-ajouter]")
    verifier(e.page.evaluate("JSON.parse(localStorage.getItem('tu_rgpd_registre_v1')).length") == 2, "RGPD : deuxième fiche non ajoutée")
    e.sans_erreurs("parcours RGPD")

    # Mes résultats rassemble le tout, registres ouverts.
    e.aller("#/resultats")
    texte = e.texte()
    verifier("registre des systèmes d'ia" in texte and "registre des activités de traitement" in texte, "Mes résultats : registres absents")
    verifier(e.page.locator("details.registre-volet[open]").count() == 2, "Mes résultats : les deux registres doivent être affichés ouverts")
    verifier("aucun indice iceberg calculé" in texte, "Mes résultats : section Indice Iceberg attendue comme vide")
    e.sans_erreurs("parcours conformité")
    e.contexte.close()
    print("  IA Act et RGPD : parcours, arrêt et reprise, verdicts, registres, export, impression, effacement, résultats.")


# ── Simulateur de retour ─────────────────────────────────────────────────────
def parcours_roi(navigateur):
    e = Ecran(navigateur, 390, 844, "telephone", is_mobile=True, has_touch=True)
    e.ouvrir("#/outils/roi")
    verifier("la méthode en 4 étapes" in e.texte(), "Simulateur : accroche de l'article absente")
    resultats = e.nombre("[data-resultats]")
    for attendu in ("720", "504", "17640€", "9800€", "+80%", "+880%"):
        verifier(attendu in resultats, f"Simulateur : {attendu} absent du résultat ({resultats})")
    verifier("6,7mois" in e.nombre("[data-remboursement]"), "Simulateur : délai de remboursement de l'article")
    e.capture("simulateur")
    e.capture("simulateur-complet", toute_la_page=True)
    e.page.fill("#roi-heures", "0")
    verifier("renseignez le temps mesuré" in e.texte(), "Simulateur : saisie vide mal gérée")
    e.page.fill("#roi-heures", "3")
    e.page.fill("#roi-maintenance", "0")
    verifier("—" in e.page.inner_text("[data-resultats]"), "Simulateur : retour sans coût récurrent laissé vide")
    boutons = e.page.locator("#roi-familles button")
    verifier(boutons.count() == 5 and not e.page.is_visible("#roi-familles"), f"Simulateur : 5 repères de l'article attendus, repliés ({boutons.count()})")
    e.page.click("details.reperes summary")
    verifier(e.page.is_visible("#roi-familles"), "Simulateur : les repères ne se déplient pas")
    boutons.nth(0).click()
    verifier(e.page.input_value("#roi-taux") == "70", "Simulateur : repère de famille de tâche non appliqué")
    e.page.fill("#roi-maintenance", "1800")
    e.page.locator("#roi-supervision").evaluate("el => { el.value = '20'; el.dispatchEvent(new Event('input', {bubbles: true})); }")
    verifier("14112€" in e.nombre("[data-resultats]") and "+44%" in e.nombre("[data-resultats]"), f"Simulateur : supervision non décomptée ({e.nombre('[data-resultats]')})")
    # La saisie est conservée d'une visite à l'autre.
    e.aller("#/outils")
    e.aller("#/outils/roi")
    verifier(e.page.input_value("#roi-supervision") == "20", "Simulateur : saisie non conservée")
    e.page.fill("#roi-personnes", "-2")
    verifier("renseignez le temps mesuré" in e.texte(), "Simulateur : effectif négatif accepté")
    e.sans_erreurs("parcours simulateur")
    e.contexte.close()
    print("  Simulateur de retour : exemple de l'article retrouvé, saisies limites, repères par tâche, mémorisation.")


# ── Contenu : accueil, offres, ressources, blog, contact, menu ────────────────
def parcours_contenu(navigateur):
    e = Ecran(navigateur, 390, 844, "telephone", is_mobile=True, has_touch=True)
    e.ouvrir()
    texte = e.texte()
    verifier("un outil d'ia qui tourne chez vous en 30 jours" in texte and "on mesure avant d'investir" in texte, "Accueil : accroche absente")
    verifier(e.page.locator(".reference").count() == 4 and e.page.locator(".offre-carte").count() == 3 and e.page.locator(".preuve").count() == 3, "Accueil : références, offres ou preuves manquantes")
    verifier(e.page.locator(".points li").count() == 4, "Accueil : le constat en quatre points est absent")
    verifier(e.page.evaluate("Array.from(document.images).filter(i => i.offsetWidth > 0 && (!i.complete || i.naturalWidth === 0)).length") == 0, "Accueil : image non chargée")
    verifier(e.page.evaluate("Array.from(document.images).filter(i => i.offsetWidth > 0).length") >= 1 and "think'up" in (e.page.text_content("#marque") or "").lower().replace("\n", ""),
             "Accueil : portrait ou nom de marque absent")
    verifier("35 ans" in texte and "30 jours" in texte, "Accueil : repères chiffrés absents")
    e.capture("accueil")
    e.page.evaluate("window.scrollTo(0, 700)")
    e.page.wait_for_timeout(200)
    e.capture("accueil-suite")
    e.page.evaluate("window.scrollTo(0, 1500)")
    e.page.wait_for_timeout(200)
    e.capture("accueil-suite-2")

    # Les repères de l'accueil (« voir l'offre ») font défiler, les autres liens changent d'écran.
    e.page.evaluate("window.scrollTo(0, 0)")
    e.page.click('.heros a.btn[href="#offres"][data-ancre]')
    e.page.wait_for_timeout(500)
    verifier(e.page.evaluate("location.hash") == "#/" and e.page.evaluate("window.scrollY") > 100, "Accueil : « voir l'offre » ne fait pas défiler jusqu'aux offres")

    e.aller("#/offres")
    texte = chiffres(e.page.inner_text("#contenu"))
    verifier("1200€" in texte and "6900€" in texte and e.page.locator(".offre-lien").count() == 7, "Offres : liste ou tarifs inattendus")
    verifier(e.page.locator(".questions details").count() == 4, "Offres : 4 questions fréquentes attendues")
    e.capture("offres")
    e.page.click('.offre-lien[href="#/offres/atelier"]')
    e.attendre()
    verifier("atelier déclic ia" in e.texte() and "tarif" in e.texte() and "commander par e-mail" in e.texte() and "1200€" in e.nombre(".prix"), "Offre Atelier : fiche ou tarif incomplet")
    verifier("commande%20%e2%80%93%20atelier%20d%c3%a9clic" in e.page.get_attribute('a[href^="mailto:"][href*="Commande"]', "href").lower(), "Offre Atelier : commande par e-mail mal préremplie")
    verifier(e.page.locator(".livres li").count() == 5, "Offre Atelier : 5 points « ce que vous en retirez » attendus")
    e.capture("offre-atelier")
    # Tarif : même affichage que la boutique du site. Le 27/11/2026, l'appli affichait encore
    # « TVA non applicable » sous des prix soumis à la TVA depuis le 24/11.
    cfg = e.page.evaluate("window.TU_DONNEES.boutique")
    for cle in ("atelier", "diagnostic"):
        if cle == "diagnostic":
            e.aller("#/offres/diagnostic")
        montant, mention = prix_attendus(cfg, cle)
        prix = e.nombre(".prix")
        verifier(montant in prix and mention in prix, f"Offre {cle} : tarif affiché « {prix[:90]} », attendu « {montant} {mention} »")
    e.aller("#/offres/outil-30-jours")
    verifier("prix fixe" in e.texte() and e.page.locator(".prix").count() == 0, "Offre principale : un prix affiché à tort, ou format absent")
    verifier(e.page.get_attribute(".boutons a.btn-primary", "href").startswith("https://calendly.com/"), "Offre principale : le bouton doit mener à la prise de rendez-vous")
    verifier("offre suivante" in normal(e.page.inner_text('a[href="#/offres/atelier"]')), "Offre principale : lien vers l'offre suivante absent")
    e.aller("#/offres/inconnu")
    verifier("n'existe plus" in e.texte(), "Offre inconnue : message d'absence")

    e.aller("#/ressources")
    verifier(e.page.locator('a[download][href^="documents/"]').count() == 2, "Ressources : deux documents à télécharger attendus")
    for nom in ("ThinkUP_Checklist_AI_Act.pdf", "ThinkUP_6_usages_IA_par_metier.pdf"):
        reponse = e.page.request.get(BASE + "documents/" + nom)
        verifier(reponse.ok and reponse.body()[:4] == b"%PDF", f"Ressources : {nom} inaccessible")
    verifier(e.page.locator(".rangee").count() >= 8, "Ressources : listes de lecture incomplètes")
    e.capture("ressources")

    e.aller("#/ressources/blog")
    verifier(e.page.locator("[data-liste] .rangee").count() == 16 and e.page.locator(".reglette button").count() == 11, "Blog : 16 articles et 11 thèmes attendus (tous + 10)")
    e.page.fill("#blog-recherche", "ROI")
    verifier(e.page.locator("[data-liste] .rangee").count() == 3, f"Blog : la recherche « ROI » doit trouver 3 articles ({e.page.inner_text('[data-compte]')})")
    e.page.click('.reglette button[data-categorie="budget"]')
    verifier("aucun article" in e.texte("[data-liste]"), "Blog : le filtre et la recherche doivent se cumuler")
    e.page.fill("#blog-recherche", "")
    verifier(e.page.locator("[data-liste] .rangee").count() == 1, "Blog : le thème Budget doit contenir un article")
    e.page.click('.reglette button[data-categorie="*"]')
    e.page.click('.reglette button[data-categorie="reglementation"]')
    verifier(e.page.locator("[data-liste] .rangee").count() == 1, "Blog : thème « Réglementation » absent (non filtré sur le site)")
    e.capture("blog")
    e.page.click("[data-liste] .rangee")
    e.attendre()
    verifier("ai act et rgpd" in e.page.title().lower(), "Blog : ouverture d'un article")
    verifier("au sommaire" in normal(e.page.evaluate("document.querySelector('.lecteur').shadowRoot.querySelector('main').innerText")), "Lecture : l'article du site n'est pas affiché tel quel")
    # Le sommaire d'un article fait défiler la page du site, dans l'appli.
    e.page.evaluate("(() => { document.querySelector('.lecteur').shadowRoot.querySelector('.toc a').click(); })()")
    e.page.wait_for_timeout(800)
    verifier(e.page.evaluate("window.scrollY") > 80, "Lecture : le sommaire ne fait pas défiler l'article")
    # Un lien de l'article qui mène à une page reprise par un écran ouvre cet écran.
    e.page.evaluate("(() => { document.querySelector('.lecteur').shadowRoot.querySelector('.art-cta a').click(); })()")
    e.attendre()
    verifier(e.page.evaluate("location.hash") == "#/contact", "Lecture : un lien vers la page contact doit ouvrir l'écran Contact")
    e.aller("#/p/methode")
    verifier(e.page.evaluate("!!document.querySelector('.lecteur').shadowRoot.querySelector('.berg')"), "Lecture : la page Méthode n'est pas celle du site")

    e.aller("#/contact")
    verifier(e.page.locator(".etapes li").count() == 3 and e.page.locator(".coordonee").count() == 3 and e.page.locator(".questions details").count() == 6, "Contact : étapes, coordonnées ou questions manquantes")
    e.capture("contact")
    e.capture("contact-complet", toute_la_page=True)
    envoyes = simuler_envoi(e)
    e.page.click("form[data-contact] button[type=submit]")
    verifier(e.page.is_visible("form[data-contact] .erreur-formulaire") and not envoyes, "Contact : envoi sans nom ni email accepté")
    e.page.fill("#ct-nom", "Jean Dupont")
    e.page.fill("#ct-email", "pas-un-email")
    e.page.click("form[data-contact] button[type=submit]")
    verifier(not envoyes, "Contact : email invalide accepté")
    e.page.fill("#ct-email", "jean@mapme.fr")
    e.page.fill("#ct-entreprise", "Ma PME SAS")
    e.page.select_option("#ct-effectif", index=2)
    e.page.fill("#ct-contexte", "Relances commerciales chronophages.")
    e.page.click("form[data-contact] button[type=submit]")
    e.page.wait_for_selector("[data-succes]")
    verifier(len(envoyes) == 1 and "nom=Jean+Dupont" in envoyes[0] and "entreprise=Ma+PME+SAS" in envoyes[0] and "contexte=Relances+commerciales+chronophages." in envoyes[0]
             and "effectif=10" in envoyes[0], f"Contact : champs envoyés inattendus ({envoyes[0][:200] if envoyes else 'rien'})")
    verifier("message envoyé" in e.page.inner_text("[data-succes]").lower(), "Contact : confirmation absente")
    e.page.unroute("**/envoi-contact.php")

    # Menu : thème, pages légales.
    e.page.click("#menu-bouton")
    verifier(e.page.is_visible("#menu"), "Menu : ne s'ouvre pas")
    e.capture("menu")
    e.page.click('#menu [data-theme="dark"]')
    verifier(e.page.evaluate("document.documentElement.getAttribute('data-theme')") == "dark" and e.page.evaluate("localStorage.getItem('tu_theme')") == "dark",
             "Menu : thème sombre non appliqué ou non mémorisé")
    verifier(e.page.evaluate("document.querySelector('meta[name=theme-color]').getAttribute('content')") == "#1b1815", "Menu : couleur de barre non suivie en sombre")
    e.aller("#/p/methode")
    fond = e.page.evaluate("getComputedStyle(document.querySelector('.lecteur')).getPropertyValue('--paper').trim()").lower()
    verifier(fond == "#1b1815", f"Menu : les pages du site ne suivent pas le thème sombre (--paper = {fond})")
    e.capture("lecture-sombre")
    e.capture("lecture-article-sombre", toute_la_page=False)
    e.aller("#/outils/ia-act")
    e.capture("ia-act-sombre")
    e.page.click("#menu-bouton")
    e.page.click('#menu [data-theme="auto"]')
    verifier(not e.page.evaluate("document.documentElement.hasAttribute('data-theme')"), "Menu : « suivre l'appareil » non appliqué")
    e.page.click("#menu-bouton")
    e.page.click('#menu [data-theme="light"]')
    verifier(e.page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()").lower() == "#faf7f3", "Menu : retour au thème clair")
    verifier(e.page.evaluate("localStorage.getItem('tu_theme')") == "light", "Menu : thème clair non mémorisé")
    e.page.click("#menu-bouton")
    e.page.click('#menu a[href="#/p/cgv"]')
    e.attendre()
    verifier("conditions générales de vente" in normal(e.page.evaluate("document.querySelector('.lecteur').shadowRoot.querySelector('main').innerText")), "Menu : les CGV ne s'ouvrent pas")
    verifier(not e.page.evaluate("!!document.querySelector('.onglet.actif')"), "Menu : une page légale ne doit activer aucun onglet")
    e.sans_erreurs("parcours contenu")
    e.contexte.close()
    print("  Contenu : accueil, offres, ressources, blog, article, contact, menu, thème et pages légales.")


# ── Ouverture à froid et pages de lecture en chargement différé ──────────────
def ouverture_a_froid(navigateur):
    # La coque (barres, onglets, icônes) est dans le HTML d'entrée : elle s'affiche avant les scripts.
    # On retient chaque script un instant pour regarder l'écran pendant ce temps.
    e = Ecran(navigateur, 390, 844, "telephone", is_mobile=True, has_touch=True)
    e.page.route("**/js/*.js*", lambda route: (e.page.wait_for_timeout(500), route.continue_()))
    e.page.goto(BASE, wait_until="commit")
    e.page.wait_for_function("document.querySelector('.ico') && document.styleSheets.length > 0 && getComputedStyle(document.querySelector('.ico')).strokeWidth !== 'none'", timeout=8000)
    verifier(e.page.evaluate("typeof window.TU") == "undefined", "Coque : les scripts sont déjà exécutés, le contrôle « avant les scripts » ne teste rien")
    verifier(e.page.locator(".onglet").evaluate_all("e => e.filter(x => x.getBoundingClientRect().height > 0).length") == 5, "Coque : les cinq onglets ne sont pas affichés avant les scripts")
    verifier(e.page.is_visible("#menu-bouton") and e.page.is_visible("#marque") and e.page.locator(".ico").evaluate_all("e => e.filter(x => x.querySelector('use') && !document.querySelector(x.querySelector('use').getAttribute('href'))).length") == 0,
             "Coque : bouton de menu, nom de marque ou icônes absents avant les scripts")
    # L'écran d'entrée de l'accueil est déjà là, portrait compris : il ne fait pas attendre les scripts.
    verifier("un outil d'ia qui tourne chez vous en 30 jours" in e.texte() and e.page.is_visible(".heros h1"), "Démarrage : l'accroche de l'accueil n'est pas affichée avant les scripts")
    verifier(e.page.locator(".heros img").evaluate("i => i.complete && i.naturalWidth > 0"), "Démarrage : le portrait n'est pas affiché avant les scripts")
    verifier(e.page.locator(".heros a, .heros button").count() == 0, "Démarrage : un lien ou un bouton dans l'écran d'entrée avant les scripts (ils ont besoin de l'appli)")
    position_titre = e.page.locator(".heros h1").bounding_box()
    e.capture("avant-les-scripts")
    e.page.unroute("**/js/*.js*")
    e.attendre("premier affichage de l'accueil")
    # Repris à l'identique par l'appli : le titre ne bouge pas d'un pixel (pas de décalage à l'arrivée des scripts).
    verifier(e.page.locator(".heros h1").bounding_box()["y"] == position_titre["y"], "Démarrage : le titre de l'accueil se déplace quand les scripts arrivent")
    verifier(e.page.locator(".heros").count() == 1 and "on mesure avant d'investir" in e.texte(), "Démarrage : l'accueil complet n'a pas remplacé l'écran d'entrée")
    e.contexte.close()

    e = Ecran(navigateur, 390, 844, "telephone", is_mobile=True, has_touch=True)
    e.ouvrir()
    # L'accueil s'affiche sans attendre les pages de lecture, qui arrivent juste après.
    verifier("un outil d'ia qui tourne" in e.texte() and not e.page.evaluate("window.TU.pagesChargees()"), "Démarrage : l'accueil attend les pages de lecture, ou ne s'affiche pas")
    verifier(e.page.locator('script[src*="js/pages.js"]').count() == 0, "Démarrage : les pages de lecture sont demandées par la page elle-même")
    e.page.wait_for_function("window.TU.pagesChargees()", timeout=10000)
    attendues = e.page.evaluate("window.TU.C.lecture.length")
    verifier(e.page.evaluate("Object.keys(window.TU_PAGES.pages).length") == attendues and attendues >= 20,
             f"Démarrage : {e.page.evaluate('Object.keys(window.TU_PAGES.pages).length')} pages de lecture en tâche de fond pour {attendues} annoncées")
    verifier(e.page.locator('script[src*="js/pages.js"]').count() == 1, "Démarrage : le fichier des pages est demandé plusieurs fois")
    e.contexte.close()

    # Adresse d'un article ouverte directement, avant que les pages ne soient arrivées :
    # on retient le fichier un instant pour voir l'attente, puis la page prendre sa place.
    e = Ecran(navigateur, 390, 844, "telephone", is_mobile=True, has_touch=True)
    portique = {"retenir": True}

    def retenir(route):
        if portique["retenir"]:
            portique["retenir"] = False
            e.page.wait_for_timeout(700)
        route.continue_()

    e.page.route("**/js/pages.js*", retenir)
    e.page.goto(BASE + "#/p/taches-invisibles-cout-pme", wait_until="domcontentloaded")   # avant la fin des chargements, pour voir l'attente
    verifier("chargement…" in e.texte() and e.page.locator(".lecteur").count() == 0, "Ouverture directe d'un article : message d'attente absent")
    e.capture("chargement-en-cours")
    e.page.wait_for_selector(".lecteur", timeout=8000)
    verifier("tâches invisibles" in e.page.title().lower() and e.page.is_visible("#retour"), "Ouverture directe d'un article : page non affichée une fois chargée")
    verifier("chargement…" not in e.texte(), "Ouverture directe d'un article : le message d'attente reste affiché")
    e.page.unroute("**/js/pages.js*")
    e.contexte.close()

    # Le fichier ne peut pas être récupéré (réseau coupé, hors ligne à la première visite) : message
    # clair, adresse conservée, aucune boucle de requêtes, et reprise possible. Le service worker est
    # neutralisé ici : sinon il servirait le fichier depuis son stockage, ce qui n'est pas le cas testé.
    e = Ecran(navigateur, 390, 844, "telephone", is_mobile=True, has_touch=True, service_workers="block")
    demandes = []
    e.page.route("**/js/pages.js*", lambda route: (demandes.append(1), route.abort()))
    e.page.goto(BASE + "#/p/faq")
    e.page.wait_for_selector("[data-reessayer]", timeout=8000)
    verifier("n'a pas pu être chargée" in e.texte() and e.page.evaluate("location.hash") == "#/p/faq", "Chargement impossible : message d'erreur absent ou adresse perdue")
    # Une demande pour l'écran, au plus une seconde pour le chargement en tâche de fond — puis plus rien :
    # l'appli ne doit pas réessayer en boucle tant que le réseau manque.
    e.page.wait_for_timeout(2500)
    premier_compte = len(demandes)
    e.page.wait_for_timeout(1500)
    verifier(premier_compte <= 2 and len(demandes) == premier_compte,
             f"Chargement impossible : {len(demandes)} demandes ({premier_compte} puis {len(demandes)}) — l'appli réessaie en boucle")
    verifier(e.page.is_visible("[data-reessayer]") and "chargement de la page" not in e.texte(), "Chargement impossible : le message d'attente remplace le message d'erreur")
    e.capture("chargement-impossible")
    e.page.unroute("**/js/pages.js*")
    e.page.click("[data-reessayer]")
    e.page.wait_for_selector(".lecteur", timeout=8000)
    verifier("faq" in e.page.title().lower(), "Chargement impossible : « réessayer » ne recharge pas la page")
    verifier(e.page.locator(".lecteur").count() == 1 and "n'a pas pu être chargée" not in e.texte(), "Chargement impossible : le message d'erreur reste après reprise")
    # Les échecs de requête relevés sont ceux que le test provoque lui-même (fichier refusé exprès).
    e.erreurs.clear()
    e.contexte.close()
    print("  Démarrage : accueil affiché sans attendre les pages de lecture, celles-ci chargées en tâche de fond ; ouverture directe et reprise après échec.")


# ── Hors ligne et installation ───────────────────────────────────────────────
def hors_ligne_et_installation(navigateur):
    e = Ecran(navigateur, 390, 844, "telephone", is_mobile=True, has_touch=True)
    e.ouvrir()
    e.page.wait_for_function("window.TU.pagesChargees()", timeout=10000)
    e.page.evaluate("navigator.serviceWorker.ready")
    e.page.wait_for_function("!!navigator.serviceWorker.controller", timeout=15000)
    for _ in range(60):
        entrees = e.page.evaluate("caches.keys().then(k => k.length ? caches.open(k[0]).then(c => c.keys()) : []).then(k => k.map(r => r.url))")
        if len(entrees) >= 18:
            break
        e.page.wait_for_timeout(250)
    caches = e.page.evaluate("caches.keys()")
    verifier(len(caches) == 1 and caches[0].startswith("tu-appli-"), f"Hors ligne : cache de l'appli absent ({caches})")
    verifier(any("contenu.js" in u for u in entrees) and any("donnees.js" in u for u in entrees) and any("pages.js" in u for u in entrees),
             f"Hors ligne : contenu du site non mis en cache ({len(entrees)} entrées)")
    feuille = e.page.evaluate("document.querySelector('link[rel=stylesheet]').getAttribute('href')")   # adresse datée par l'empaqueter
    verifier(all(any(u.endswith(n) for u in entrees) for n in ("manifest.webmanifest", "icone-192.png", "icone-512.png", feuille)),
             f"Hors ligne : manifeste, icônes ou styles ({feuille}) non mis en cache")

    # Manifeste : ce que le navigateur en fait (erreurs d'analyse et d'installation).
    cdp = e.contexte.new_cdp_session(e.page)
    manifeste = cdp.send("Page.getAppManifest")
    verifier(not manifeste["errors"], f"Installation : manifeste avec erreurs ({manifeste['errors']})")
    donnees = json.loads(manifeste["data"])
    for cle in ("name", "short_name", "start_url", "display", "icons", "lang"):
        verifier(cle in donnees, f"Installation : « {cle} » absent du manifeste")
    verifier(donnees.get("display") == "standalone" and donnees.get("lang") == "fr" and sorted(i["sizes"] for i in donnees["icons"]) == ["192x192", "512x512", "512x512"],
             "Installation : affichage, langue ou icônes du manifeste inattendus")
    verifier(any(i.get("purpose") == "maskable" for i in donnees["icons"]), "Installation : aucune icône adaptative (maskable)")
    for icone in donnees["icons"]:
        verifier(e.page.request.get(BASE + icone["src"]).ok, f"Installation : icône inaccessible ({icone['src']})")
    blocages = cdp.send("Page.getInstallabilityErrors")["installabilityErrors"]
    # Chromium complet tient chaque contexte de test pour une navigation privée : il n'y installe rien et
    # ne signale que cela. Sa décision n'y est donc pas lisible ; les autres critères (manifeste, icônes,
    # worker en activité) sont contrôlés ci-dessus.
    navigation_privee = [b for b in blocages if b.get("errorId") == "in-incognito"]
    reels = [b for b in blocages if b not in navigation_privee]
    verifier(not reels, f"Installation : non installable selon le navigateur ({[b.get('errorId') or b.get('errorIds') for b in reels]})")

    # Une fois chargée, l'appli se passe du réseau.
    e.contexte.set_offline(True)
    e.page.reload()
    e.attendre("rechargement hors ligne")
    verifier("un outil d'ia qui tourne chez vous en 30 jours" in e.texte(), "Hors ligne : accueil non affiché")
    verifier(e.page.evaluate("Array.from(document.images).filter(i => i.offsetWidth > 0 && (!i.complete || i.naturalWidth === 0)).length") == 0, "Hors ligne : image non chargée")
    for route in ("#/p/methode", "#/ressources/blog", "#/offres/atelier", "#/outils/iceberg", "#/contact", "#/outils/ia-act"):
        e.aller(route)
        verifier(len(e.texte()) > 15, f"Hors ligne : {route} non affiché")
    e.aller("#/p/calculer-roi-ia")
    verifier(e.page.evaluate("document.querySelector('.lecteur').shadowRoot.querySelector('.prose').textContent.length") > 1000, "Hors ligne : article du blog non lisible")
    e.aller("#/outils/roi")
    verifier("+80%" in e.nombre("[data-resultats]"), "Hors ligne : simulateur inutilisable")

    # Documents téléchargeables, hors ligne : la copie locale est servie telle quelle, qu'on la
    # demande en lecture simple, par morceaux (lecteur du navigateur), par un lien ouvert dans un
    # autre onglet, ou par le bouton de téléchargement.
    pdf = (RACINE / "appli" / PDF).read_bytes()
    lu = e.page.evaluate("""async (u) => { const r = await fetch(u, {cache: 'no-store'}); const b = new Uint8Array(await r.arrayBuffer());
      return { statut: r.status, type: r.headers.get('content-type') || '', debut: String.fromCharCode.apply(null, b.slice(0, 8)), octets: b.length }; }""", PDF)
    verifier(lu["statut"] == 200 and lu["type"].startswith("application/pdf") and lu["debut"] == pdf[:8].decode("latin-1") and lu["octets"] == len(pdf),
             f"Hors ligne : document non servi depuis le stockage local ({lu})")
    lu = e.page.evaluate(LIRE_MORCEAUX, PDF)
    verifier(lu["statut"] == 200 and lu["octets"] == len(pdf), f"Hors ligne : lecture par morceaux du document en échec ({lu})")
    onglet = e.contexte.new_page()
    try:
        # Sans lecteur de PDF, le navigateur de test télécharge ce qu'on lui ouvre : le fichier reçu
        # doit être le document, pas la page d'application.
        with onglet.expect_download(timeout=15000) as attente:
            try:
                onglet.goto(BASE + PDF, wait_until="commit", timeout=15000)
            except Error:
                pass
        recu = pathlib.Path(attente.value.path()).read_bytes()
        verifier(recu == pdf, f"Hors ligne : un document ouvert dans un autre onglet n'est pas le document ({len(recu)} octets reçus, {len(pdf)} attendus)")
    except Exception as exc:
        verifier(False, f"Hors ligne : ouverture d'un document dans un autre onglet en échec ({str(exc).splitlines()[0][:120]})")
    finally:
        onglet.close()
    try:
        e.aller("#/ressources")
        e.page.wait_for_selector("a[download]", timeout=8000)
        with e.page.expect_download(timeout=15000) as attente:
            e.page.locator("a[download]").first.click()
        telechargement = attente.value
        attendu = (RACINE / "appli" / "documents" / telechargement.suggested_filename).read_bytes()
        verifier(pathlib.Path(telechargement.path()).read_bytes() == attendu, f"Hors ligne : « Télécharger » ne remet pas le document ({telechargement.suggested_filename})")
    except Exception as exc:
        verifier(False, f"Hors ligne : téléchargement d'un document en échec ({str(exc).splitlines()[0][:120]})")
    e.capture("hors-ligne")
    e.contexte.set_offline(False)
    verifier(not [x for x in e.erreurs if "ERR_INTERNET_DISCONNECTED" not in x and "ERR_FAILED" not in x and "ERR_CONNECTION" not in x],
             f"Hors ligne : erreurs inattendues ({e.erreurs[:3]})")
    e.contexte.close()
    print("  Hors ligne : accueil, pages du site, offres, outils et contact affichés sans réseau, documents téléchargeables compris ; " + (
        "manifeste, icônes et worker contrôlés, décision d'installation illisible en navigation privée."
        if navigation_privee else "installation reconnue par le navigateur."))


# ── Installation dans un sous-dossier, comme chez l'hébergeur (public_html/appli/) ─────────
def sous_dossier(navigateur):
    """L'appli ne doit rien supposer sur l'endroit où elle est installée : tout y marche à l'identique,
    adresse des fichiers, stockage hors ligne et périmètre du service worker compris."""
    serveur = subprocess.Popen(
        [sys.executable, "-I", "-X", "utf8", str(RACINE / "outils" / "serveur-local.py"), str(PORT_SOUS_DOSSIER), "--sous-dossier"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        pret = False
        for _ in range(40):
            try:
                with urllib.request.urlopen(BASE_SOUS_DOSSIER, timeout=1) as reponse:
                    if reponse.status == 200:
                        pret = True
                        break
            except Exception:
                time.sleep(0.25)
        verifier(pret, "Sous-dossier : le serveur de contrôle (dossier parent) n'a pas démarré.")
        if not pret:
            return
        e = Ecran(navigateur, 390, 844, "sous-dossier", base=BASE_SOUS_DOSSIER, is_mobile=True, has_touch=True)
        e.ouvrir()
        verifier("un outil d'ia qui tourne chez vous en 30 jours" in e.texte() and e.page.evaluate("location.pathname") == "/appli/",
                 "Sous-dossier : l'accueil ne s'affiche pas depuis /appli/")
        verifier(e.page.evaluate("window.TU.urlPublique()") == BASE_SOUS_DOSSIER, "Sous-dossier : adresse publique de l'appli fausse (liens de partage)")
        # Les fichiers sont demandés dans le sous-dossier : rien ne sort vers la racine du serveur.
        demandes = e.page.evaluate("performance.getEntriesByType('resource').map(r => r.name)")
        verifier(demandes and all(u.startswith(BASE_SOUS_DOSSIER) or u.startswith("https://") for u in demandes),
                 f"Sous-dossier : fichier demandé hors du sous-dossier ({[u for u in demandes if not u.startswith(BASE_SOUS_DOSSIER)][:2]})")
        e.page.wait_for_function("window.TU.pagesChargees()", timeout=10000)
        for route in ("#/p/methode", "#/outils/roi", "#/offres/atelier", "#/contact", "#/ressources"):
            e.aller(route)
            verifier(len(e.texte()) > 15, f"Sous-dossier : {route} non affiché")
        # Les documents téléchargeables pointent vers la copie embarquée dans le sous-dossier.
        e.aller("#/ressources")
        for lien in e.page.evaluate("Array.from(document.querySelectorAll('a[download]')).map(a => a.href)"):
            reponse = e.page.request.get(lien)
            verifier(lien.startswith(BASE_SOUS_DOSSIER + "documents/") and reponse.ok and reponse.body()[:4] == b"%PDF", f"Sous-dossier : document {lien} inaccessible")
        # Le service worker ne prend en charge que le sous-dossier : le reste du site n'est pas concerné.
        e.page.evaluate("navigator.serviceWorker.ready")
        e.page.wait_for_function("!!navigator.serviceWorker.controller", timeout=15000)
        perimetre = e.page.evaluate("navigator.serviceWorker.getRegistration().then(r => r && r.scope)")
        verifier(perimetre == BASE_SOUS_DOSSIER, f"Sous-dossier : périmètre du service worker = {perimetre} (attendu {BASE_SOUS_DOSSIER})")
        manifeste = json.loads(e.page.request.get(BASE_SOUS_DOSSIER + "manifest.webmanifest").text())
        verifier(manifeste.get("id") == "./" and manifeste.get("start_url") == "./" and manifeste.get("scope") == "./",
                 "Sous-dossier : le manifeste doit tout prendre relativement à son dossier")
        for _ in range(60):
            entrees = e.page.evaluate("caches.keys().then(k => k.length ? caches.open(k[0]).then(c => c.keys()) : []).then(k => k.map(r => r.url))")
            if len(entrees) >= 30:
                break
            e.page.wait_for_timeout(250)
        verifier(all(u.startswith(BASE_SOUS_DOSSIER) for u in entrees), f"Sous-dossier : fichier extérieur rangé dans le stockage hors ligne ({[u for u in entrees if not u.startswith(BASE_SOUS_DOSSIER)][:2]})")
        e.aller("#/")                     # le rechargement rouvre l'écran en cours : ici, l'accueil
        e.contexte.set_offline(True)
        e.page.reload()
        e.attendre("rechargement hors ligne")
        verifier("un outil d'ia qui tourne" in e.texte(), "Sous-dossier : accueil non affiché hors ligne")
        e.aller("#/p/calculer-roi-ia")
        verifier(e.page.evaluate("!!document.querySelector('.lecteur')"), "Sous-dossier : page de lecture non affichée hors ligne")
        e.aller("#/outils/iceberg")
        verifier("commencer le diagnostic" in e.texte(), "Sous-dossier : outil non affiché hors ligne")
        e.contexte.set_offline(False)
        verifier(not [x for x in e.erreurs if "ERR_INTERNET_DISCONNECTED" not in x and "ERR_FAILED" not in x], f"Sous-dossier : erreurs ({e.erreurs[:3]})")
        e.contexte.close()
        print("  Sous-dossier : accueil, pages, documents, service worker limité à /appli/ et mode hors ligne vérifiés.")
    finally:
        serveur.terminate()
        try:
            serveur.wait(timeout=10)
        except Exception:
            serveur.kill()


# ── Mise à jour publiée après une première visite ────────────────────────────
NOUVEAU_TITRE = "Sommaire révisé"
REPERE_TITRE = "Index Iceberg : voir ce que"       # titre de la page Méthode, tel qu'il s'affiche
LIRE_TAILLE = """async (u) => { try { return (await (await fetch(u, {cache: 'no-store'})).arrayBuffer()).byteLength; } catch (e) { return -1; } }"""
ENTREES_DU_CACHE = """async () => { const out = []; for (const k of await caches.keys()) { out.push(...(await (await caches.open(k)).keys()).map(r => r.url)); } return out; }"""


def empreinte(fichier):
    return hashlib.sha1(fichier.read_bytes()).hexdigest()[:10]


def attendre_serveur(adresse):
    """Vrai quand le serveur de contrôle répond sur `adresse` (il démarre en à-peu-près une seconde)."""
    for _ in range(40):
        try:
            with urllib.request.urlopen(adresse, timeout=1) as reponse:
                if reponse.status == 200:
                    return True
        except Exception:
            time.sleep(0.25)
    return False


def attendre_le_cache(e, condition):
    """Les adresses rangées dans le stockage de l'appli, dès que `condition` les accepte."""
    entrees = []
    for _ in range(60):
        entrees = e.page.evaluate(ENTREES_DU_CACHE)
        if condition(entrees):
            break
        e.page.wait_for_timeout(250)
    return entrees


def texte_lecteur(e):
    return normal(e.page.evaluate("document.querySelector('.lecteur').shadowRoot.querySelector('main').innerText"))


def ouvrir_la_methode(e, visite):
    """Une vraie navigation vers la page Méthode : l'adresse change hors du fragment, la page est rechargée."""
    e.page.goto(e.base + f"?visite={visite}#/p/methode")
    e.page.wait_for_function("window.TU.pagesChargees()", timeout=10000)
    e.page.wait_for_selector(".lecteur", timeout=8000)
    e.page.wait_for_timeout(300)


def mise_a_jour_apres_publication(navigateur):
    """L'appli est déjà installée chez un visiteur ; une mise à jour est publiée sur l'hébergeur : un
    article change, un document est remplacé sous le même nom, un document nouveau entre dans
    l'inventaire, puis le service worker est corrigé. L'hébergeur garde un an en cache tout ce qu'on
    ne lui demande pas de revérifier. Au retour, le visiteur doit trouver le nouveau contenu, hors
    ligne compris, et ne plus garder l'ancien ; un visiteur qui découvre l'appli l'obtient dès son
    deuxième affichage."""
    copie = pathlib.Path(tempfile.mkdtemp(prefix="thinkup-mise-a-jour-"))
    shutil.copytree(RACINE / "appli", copie, dirs_exist_ok=True)
    serveur = subprocess.Popen(
        [sys.executable, "-I", "-X", "utf8", str(RACINE / "outils" / "serveur-local.py"), str(PORT_MISE_A_JOUR),
         "--dossier", str(copie), "--hebergeur"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        pret = attendre_serveur(BASE_MISE_A_JOUR)
        verifier(pret, "Mise à jour : le serveur de contrôle (cache d'hébergeur) n'a pas démarré.")
        if not pret:
            return
        e = Ecran(navigateur, 390, 844, "mise-a-jour", base=BASE_MISE_A_JOUR, is_mobile=True, has_touch=True)
        e.ouvrir()
        e.page.wait_for_function("window.TU.pagesChargees()", timeout=10000)
        e.page.wait_for_function("!!navigator.serviceWorker.controller", timeout=15000)
        ouvrir_la_methode(e, 0)
        verifier(REPERE_TITRE.lower() in texte_lecteur(e), "Mise à jour : la page Méthode n'est pas affichée avant la mise à jour")
        verifier(any(PDF in u for u in attendre_le_cache(e, lambda es: any(PDF in u for u in es))), "Mise à jour : document non rangé avant la mise à jour")
        ancien_pages = e.page.evaluate("window.TU_CONTENU.pagesUrl")
        ancien_stockage = e.page.evaluate("caches.keys()")
        pdf_avant = (copie / PDF).read_bytes()

        # Publication d'une mise à jour, ce que outils/synchroniser.mjs et outils/empaqueter.py écriraient.
        pages, contenu, index = copie / "js" / "pages.js", copie / "js" / "contenu.js", copie / "index.html"
        texte = pages.read_text(encoding="utf-8")
        if texte.count(REPERE_TITRE) != 1:
            verifier(False, f"Mise à jour : titre de la page Méthode introuvable dans js/pages.js ({texte.count(REPERE_TITRE)} occurrence(s))")
            return
        pages.write_text(texte.replace(REPERE_TITRE, NOUVEAU_TITRE + " · " + REPERE_TITRE, 1), encoding="utf-8", newline="\n")
        adresse_pages = "js/pages.js?v=" + empreinte(pages)
        contenu.write_text(re.sub(r"js/pages\.js\?v=[0-9a-f]+", adresse_pages, contenu.read_text(encoding="utf-8"), count=1),
                           encoding="utf-8", newline="\n")
        index.write_text(re.sub(r"js/contenu\.js\?v=[0-9a-f]+", "js/contenu.js?v=" + empreinte(contenu), index.read_text(encoding="utf-8"), count=1),
                         encoding="utf-8", newline="\n")
        pdf_apres = pdf_avant + b"\n%ThinkUP-test-mise-a-jour\n"
        (copie / PDF).write_bytes(pdf_apres)
        (copie / "documents" / "nouveau.txt").write_bytes(b"document ajoute par la mise a jour")
        inventaire = json.loads((copie / "fichiers.json").read_text(encoding="utf-8"))
        inventaire["fichiers"].append("documents/nouveau.txt")
        inventaire["scripts"] = [adresse_pages]          # comme la synchronisation : le service worker range les pages à cette adresse
        (copie / "fichiers.json").write_text(json.dumps(inventaire, indent=1) + "\n", encoding="utf-8", newline="\n")

        # Le visiteur revient.
        ouvrir_la_methode(e, 1)
        verifier(NOUVEAU_TITRE.lower() in texte_lecteur(e), "Mise à jour : le visiteur de retour voit encore l'ancien article")
        verifier(e.page.evaluate("window.TU_CONTENU.pagesUrl") != ancien_pages, "Mise à jour : la page d'entrée n'a pas été relue à la source")
        entrees = attendre_le_cache(e, lambda es: any("documents/nouveau.txt" in u for u in es) and not any(u.endswith(ancien_pages) for u in es))
        verifier(any("documents/nouveau.txt" in u for u in entrees), "Mise à jour : le nouveau document n'est pas rangé (inventaire non relu à la source)")
        verifier(not any(u.endswith(ancien_pages) for u in entrees), "Mise à jour : l'ancien fichier des pages reste dans le stockage")
        # Document remplacé sous le même nom : servi aussitôt depuis la copie locale, renouvelé à la source en tâche de fond.
        e.page.evaluate(LIRE_TAILLE, PDF)
        for _ in range(40):
            octets = e.page.evaluate(LIRE_TAILLE, PDF)
            if octets == len(pdf_apres):
                break
            e.page.wait_for_timeout(250)
        verifier(octets == len(pdf_apres), f"Mise à jour : le document remplacé sous le même nom n'est pas renouvelé ({octets} octets, {len(pdf_apres)} attendus)")
        verifier(e.page.evaluate("caches.keys()") == ancien_stockage, "Mise à jour : le stockage hors ligne a changé de nom sans changement de version")

        # Hors ligne, après la mise à jour : le nouveau, tout le nouveau.
        e.contexte.set_offline(True)
        e.page.goto(BASE_MISE_A_JOUR + "?visite=2#/p/methode")
        e.page.wait_for_function("window.TU.pagesChargees()", timeout=10000)
        e.page.wait_for_selector(".lecteur", timeout=8000)
        e.page.wait_for_timeout(300)
        verifier(NOUVEAU_TITRE.lower() in texte_lecteur(e), "Mise à jour : hors ligne, l'ancien article revient")
        verifier(e.page.evaluate(LIRE_TAILLE, PDF) == len(pdf_apres), "Mise à jour : hors ligne, le document reste l'ancien")
        verifier(e.page.evaluate(LIRE_TAILLE, "documents/nouveau.txt") == len(b"document ajoute par la mise a jour"), "Mise à jour : hors ligne, le nouveau document manque")
        e.contexte.set_offline(False)
        verifier(not [x for x in e.erreurs if "ERR_INTERNET_DISCONNECTED" not in x and "ERR_FAILED" not in x and "ERR_CONNECTION" not in x],
                 f"Mise à jour : erreurs inattendues ({e.erreurs[:3]})")
        e.erreurs.clear()

        # Le service worker lui-même est corrigé, sans que js/app.js change : nouvelle version, donc
        # nouvelle adresse de worker (un cache ne peut pas servir l'ancien) et stockage neuf.
        worker = copie / "sw.js"
        texte = worker.read_text(encoding="utf-8")
        verifier("<h1>Vous êtes hors ligne</h1>" in texte, "Mise à jour : repère du service worker introuvable dans sw.js")
        worker.write_text(texte.replace("<h1>Vous êtes hors ligne</h1>", "<h1>Hors ligne (révisé)</h1>", 1), encoding="utf-8", newline="\n")
        version = hashlib.sha1((copie / "js" / "app.js").read_bytes() + worker.read_bytes()).hexdigest()[:10]     # comme outils/empaqueter.py
        index.write_text(re.sub(r"js/app\.js\?v=[0-9a-f]+", "js/app.js?v=" + version, index.read_text(encoding="utf-8"), count=1),
                         encoding="utf-8", newline="\n")
        ouvrir_la_methode(e, 3)
        for _ in range(60):
            attente = e.page.evaluate("navigator.serviceWorker.getRegistration().then(r => r && r.active ? r.active.scriptURL : '')")
            stockages = e.page.evaluate("caches.keys()")
            if attente.endswith("sw.js?v=" + version) and stockages == ["tu-appli-" + version]:
                break
            e.page.wait_for_timeout(250)
        verifier(attente.endswith("sw.js?v=" + version), f"Mise à jour : le service worker corrigé ne remplace pas l'ancien ({attente})")
        verifier(stockages == ["tu-appli-" + version], f"Mise à jour : le stockage n'est pas renouvelé avec le worker ({stockages})")
        verifier(NOUVEAU_TITRE.lower() in texte_lecteur(e), "Mise à jour : le contenu revient en arrière avec le worker corrigé")
        e.contexte.set_offline(True)
        e.page.goto(BASE_MISE_A_JOUR + "?visite=4#/p/methode")
        e.page.wait_for_function("window.TU.pagesChargees()", timeout=10000)
        e.page.wait_for_selector(".lecteur", timeout=8000)
        verifier(NOUVEAU_TITRE.lower() in texte_lecteur(e) and e.page.evaluate(LIRE_TAILLE, PDF) == len(pdf_apres),
                 "Mise à jour : hors ligne, le contenu fait défaut après le changement de worker")
        e.contexte.set_offline(False)
        verifier(not [x for x in e.erreurs if "ERR_INTERNET_DISCONNECTED" not in x and "ERR_FAILED" not in x and "ERR_CONNECTION" not in x],
                 f"Mise à jour : erreurs inattendues après le changement de worker ({e.erreurs[:3]})")
        e.contexte.close()

        # Un visiteur qui découvre l'appli après la mise à jour n'a rien d'installé : le cache de
        # l'hébergeur peut lui servir l'ancienne page d'entrée une fois ; dès le deuxième affichage, le
        # service worker a repris la main.
        n = Ecran(navigateur, 390, 844, "decouverte", base=BASE_MISE_A_JOUR, is_mobile=True, has_touch=True)
        n.ouvrir()
        n.page.wait_for_function("window.TU.pagesChargees()", timeout=10000)
        n.page.wait_for_function("!!navigator.serviceWorker.controller", timeout=15000)
        ouvrir_la_methode(n, 5)
        verifier(NOUVEAU_TITRE.lower() in texte_lecteur(n), "Mise à jour : un visiteur qui découvre l'appli après la mise à jour ne l'obtient pas au deuxième affichage")
        verifier(not n.erreurs, f"Mise à jour : erreurs chez le visiteur qui découvre l'appli ({n.erreurs[:3]})")
        n.contexte.close()
        print("  Mise à jour : après publication, le visiteur de retour et le nouveau visiteur obtiennent le nouveau contenu, documents compris, "
              "hors ligne compris ; worker corrigé remplacé ; l'ancien stockage est retiré.")
    finally:
        serveur.terminate()
        try:
            serveur.wait(timeout=10)
        except Exception:
            serveur.kill()
        shutil.rmtree(copie, ignore_errors=True)


def lancer_chromium(p):
    """Par défaut, Playwright lance sa coquille Chromium allégée. Si elle ne démarre pas (installation
    du poste abîmée), on se rabat sur Chromium complet, toujours sans interface : mêmes contrôles."""
    try:
        return p.chromium.launch()
    except Error as exc:
        print("Remarque : la coquille Chromium de test ne démarre pas (" + str(exc).splitlines()[0][:90] +
              ") — essai avec Chromium complet.")
        return p.chromium.launch(channel="chromium")


def principal():
    CAPTURES.mkdir(parents=True, exist_ok=True)
    debut = time.time()
    with sync_playwright() as p:
        navigateur = lancer_chromium(p)
        try:
            navigateur.new_page().goto(BASE, timeout=5000)
        except Exception as exc:
            sys.exit(f"Appli injoignable sur {BASE} : lancez d'abord `python outils/serveur-local.py`. ({exc})")
        print("Écrans, sur téléphone et sur grand écran…")
        parcourir_tous_les_ecrans(navigateur)
        print("Parcours…")
        parcours_iceberg(navigateur)
        parcours_conformite(navigateur)
        parcours_roi(navigateur)
        parcours_contenu(navigateur)
        ouverture_a_froid(navigateur)
        hors_ligne_et_installation(navigateur)
        print("Mise à jour après publication…")
        mise_a_jour_apres_publication(navigateur)
        sous_dossier(navigateur)
        navigateur.close()
    print(f"\n{compteur} vérifications en {round(time.time() - debut)} s.")
    if echecs:
        print(f"ÉCHEC — {len(echecs)} anomalie(s) :\n - " + "\n - ".join(echecs))
        sys.exit(1)
    print("Application conforme : aucun écran vide, aucun débordement, aucune erreur, aucun lien mort.")


if __name__ == "__main__":
    principal()
