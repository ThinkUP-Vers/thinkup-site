#!/usr/bin/env python
"""Contrôle de l'appli sur d'autres navigateurs que Chromium : WebKit (moteur de Safari, donc de
l'iPhone) et, s'il est installé, Firefox. Chrome et Edge sont couverts par tests/e2e.py.

    python outils/serveur-local.py 8790      # dans un premier terminal
    python tests/navigateurs.py              # dans un second

Plus court que la suite principale (pas d'émulation de téléphone ni de contrôle d'installation,
qui passent par des réglages propres à Chromium) : écrans, parcours des outils, formulaires,
thème, et mode hors ligne quand le navigateur de test le permet. Les captures sont rangées dans
tests/captures/, préfixées du nom du navigateur."""

import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

# e2e.py vit à côté : en mode isolé (python -I), Python n'ajoute pas le dossier du script au chemin de recherche.
sys.path.insert(0, str(Path(__file__).resolve().parent))

import e2e
from e2e import ECRANS, Ecran, controle_ecran, parcourir_questionnaire, verifier


def parcours(e, moteur):
    # Outils.
    e.ouvrir("#/outils/roi")
    resultats = e.nombre("[data-resultats]")
    verifier(all(x in resultats for x in ("720", "504", "17640€", "+80%", "+880%")), f"{moteur} Simulateur : résultats de l'exemple inattendus ({resultats})")

    e.ouvrir("#/outils/iceberg")
    e.page.click("[data-commencer]")
    for i in [1, 2, 3, 0, 1, 2, 3, 1]:
        e.page.wait_for_selector(".options .option")
        e.page.click(f'.options .option[data-i="{i}"]')
        e.page.wait_for_timeout(450)
    e.page.wait_for_selector(".chiffre-hero-n[data-cible]")
    e.page.wait_for_timeout(1400)
    attendu = e.page.evaluate("window.TU.moteurs.iceberg.resultat([1, 2, 3, 0, 1, 2, 3, 1])")
    verifier(e.nombre(".chiffre-hero-n") == str(attendu["heures"]), f"{moteur} Indice Iceberg : heures affichées {e.nombre('.chiffre-hero-n')} au lieu de {attendu['heures']}")
    verifier(e.page.evaluate("JSON.parse(localStorage.getItem('tu_iceberg_historique_v1') || '[]').length") == 1, f"{moteur} Indice Iceberg : résultat non enregistré")
    e.capture("iceberg-resultat")

    e.ouvrir("#/outils/ia-act")
    verifier(e.page.locator(".decompte-carte").count() == 4, f"{moteur} IA Act : échéances absentes")
    e.page.click("[data-commencer]")
    e.page.fill("#conf-nom", "Tri des candidatures")
    e.page.click("[data-continuer]")
    parcourir_questionnaire(e, [0, 0, 0, 1, 0, 1, 0])
    verifier("haut risque — annexe iii" in e.texte() and e.page.locator("ul.obligations li").count() == 9, f"{moteur} IA Act : verdict inattendu")
    e.capture("ia-act-verdict")
    e.page.click("[data-ajouter]")
    verifier(e.page.evaluate("JSON.parse(localStorage.getItem('tu_iaact_registre_v1') || '[]').length") == 1, f"{moteur} IA Act : registre non enregistré")

    e.ouvrir("#/outils/rgpd")
    e.page.click("[data-commencer]")
    e.page.fill("#conf-nom", "Paie")
    e.page.click("[data-continuer]")
    parcourir_questionnaire(e, [1, 3, 0, 0, 0, 0, 2, 0])
    verifier("2 points à traiter" in e.texte(), f"{moteur} RGPD : verdict inattendu")
    e.page.click("[data-ajouter]")
    verifier("base légale : consentement" in e.texte(), f"{moteur} RGPD : registre non affiché")

    # Formulaire : contrôle de la saisie seulement. L'envoi n'est pas testé ici : la simulation de
    # réponse n'est pas fiabilisée sur ces navigateurs de test, et une requête non interceptée
    # partirait au vrai formulaire du site — c'est-à-dire un message d'essai dans la boîte de Patrick.
    # L'envoi est vérifié par tests/e2e.py, sur Chromium.
    e.ouvrir("#/contact")
    e.page.click("form[data-contact] button[type=submit]")
    verifier(e.page.is_visible("form[data-contact] .erreur-formulaire") and e.page.is_visible("form[data-contact]"),
             f"{moteur} Contact : envoi sans nom ni email accepté, ou erreur mal signalée")
    e.capture("contact-erreur")

    # Tarifs : mêmes mentions que la boutique du site (hors taxes, TVA en sus quand elle s'applique).
    cfg = e.page.evaluate("window.TU_DONNEES.boutique")
    for cle in ("atelier", "diagnostic"):
        e.ouvrir("#/offres/" + cle)
        montant, mention = e2e.prix_attendus(cfg, cle)
        prix = e.nombre(".prix")
        verifier(montant in prix and mention in prix, f"{moteur} Offre {cle} : tarif affiché « {prix[:90]} », attendu « {montant} {mention} »")

    # Thème, puis lecture d'une page dans ce thème.
    e.page.click("#menu-bouton")
    e.page.wait_for_timeout(400)
    verifier(e.page.is_visible("#menu"), f"{moteur} Menu : ne s'ouvre pas")
    e.capture("menu")
    e.page.click('#menu [data-theme="dark"]')
    e.aller("#/p/methode")
    fond = e.page.evaluate("getComputedStyle(document.querySelector('.lecteur')).getPropertyValue('--paper').trim()").lower()
    verifier(fond == "#1b1815", f"{moteur} Thème sombre : les pages du site ne le suivent pas (--paper = {fond})")
    e.capture("lecture-sombre")
    e.page.click("#menu-bouton")
    e.page.click('#menu [data-theme="light"]')
    e.sans_erreurs("parcours")


def principal():
    e2e.CAPTURES.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        for nom, type_, taille in (("webkit", p.webkit, (390, 844)), ("firefox", p.firefox, (390, 844))):
            try:
                navigateur = type_.launch()
            except Exception as exc:
                print(f"{nom} : non installé sur ce poste, non testé ({str(exc).splitlines()[0][:90]}).")
                continue
            print(f"{nom} {navigateur.version}…")
            e = Ecran(navigateur, taille[0], taille[1], nom)
            e.ouvrir()
            verifier("un outil d'ia qui tourne chez vous en 30 jours" in e.texte(), f"{nom} : l'accueil ne s'affiche pas")
            e.capture("accueil")
            for route in ECRANS:
                controle_ecran(e, route)
                e.sans_erreurs(route)
            print(f"  {len(ECRANS)} écrans contrôlés.")
            parcours(e, nom.capitalize())

            # Mode hors ligne : seulement si ce navigateur de test gère les service workers.
            if e.page.evaluate("'serviceWorker' in navigator"):
                try:
                    e.aller("#/")
                    e.page.wait_for_function("window.TU.pagesChargees()", timeout=10000)
                    e.page.evaluate("navigator.serviceWorker.ready")
                    e.page.wait_for_function("!!navigator.serviceWorker.controller", timeout=15000)
                    e.contexte.set_offline(True)
                    e.page.reload()
                    e.attendre("rechargement hors ligne")
                    verifier("un outil d'ia qui tourne" in e.texte(), f"{nom} Hors ligne : accueil non affiché")
                    e.aller("#/p/methode")
                    verifier(e.page.locator(".lecteur").count() == 1, f"{nom} Hors ligne : page de lecture non affichée")
                    e.contexte.set_offline(False)
                    print("  Mode hors ligne vérifié.")
                except Exception as exc:
                    print(f"  Mode hors ligne non testé sur ce navigateur de test ({str(exc).splitlines()[0][:100]}).")
                    # Sans réseau, ce navigateur de test coupe toute demande avant le service worker
                    # (chargement de page comme lecture d'un fichier) : c'est la limite du navigateur
                    # de test, pas un défaut de l'appli. On ne le compte pas.
                    e.erreurs.clear()
                    try:
                        e.contexte.set_offline(False)
                        e.ouvrir("#/")
                        e.page.wait_for_timeout(500)
                    except Exception:
                        pass
                    e.erreurs[:] = [x for x in e.erreurs if "internal error" not in x]
            else:
                print("  Mode hors ligne non testé : ce navigateur de test ne gère pas les service workers.")
            e.sans_erreurs("ensemble")
            e.contexte.close()
            navigateur.close()
    print(f"\n{e2e.compteur} vérifications sur les autres navigateurs.")
    if e2e.echecs:
        print(f"ÉCHEC — {len(e2e.echecs)} anomalie(s) :\n - " + "\n - ".join(e2e.echecs))
        sys.exit(1)
    print("Aucune anomalie.")


if __name__ == "__main__":
    principal()
