#!/usr/bin/env python3
"""Rapport hebdomadaire trafic, SEO et GEO de think-up.fr.

Trois sous-commandes :

  stats      récupère les compteurs de stats.php (clé dans la variable
             d'environnement THINKUP_STATS_KEY, jamais en argument ni dans le dépôt)
  construire assemble stats + contrôle SEO + panel GEO + actions en DOCX et MD,
             et ajoute une ligne à l'historique (CSV) pour suivre la tendance
  verifier   contrôle un panel.json et un actions.json sans rien produire

Le dépôt est public : le script refuse d'écrire à l'intérieur du dépôt.

Exemple (non-régression) :
  python3 -I .claude/skills/trafic-geo/scripts/rapport.py construire \
      --stats .claude/skills/trafic-geo/exemple/stats.json \
      --seo .claude/skills/trafic-geo/exemple/seo.json \
      --panel .claude/skills/trafic-geo/exemple/panel.json \
      --actions .claude/skills/trafic-geo/exemple/actions.json \
      --sortie /tmp/trafic-test
"""

import argparse
import csv
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ICI = Path(__file__).resolve().parent
SKILL = ICI.parent
DEPOT = SKILL.parent.parent.parent
PANEL_REF = SKILL / "references" / "panel-geo.json"
SITE = "think-up.fr"
CERTITUDES = ("confirmé", "probable", "incertain", "spéculatif")
QUI = ("Claude", "Patrick", "tiers")
MAX_ACTIONS = 5
COLONNES_HISTO = ["semaine", "du", "au", "visites", "vues", "visites_ia", "visites_moteur",
                  "visites_linkedin", "geo_cite", "geo_total", "seo_haute", "seo_moyenne", "seo_basse"]


def erreur(msg):
    sys.exit("Erreur : " + msg)


def lire_json(chemin):
    try:
        return json.loads(Path(chemin).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        erreur(f"lecture de {chemin} impossible ({e})")


def hors_depot(chemin):
    p = Path(chemin).resolve()
    if p == DEPOT or DEPOT in p.parents:
        erreur(f"{p} est dans le dépôt, qui est public. Choisir un dossier hors dépôt "
               "(par exemple /mnt/project-files/trafic/).")
    return p


# ── stats ────────────────────────────────────────────────────────────────

def cmd_stats(args):
    cle = os.environ.get("THINKUP_STATS_KEY", "").strip()
    if not cle:
        erreur("variable THINKUP_STATS_KEY absente : le rapport sera construit sans trafic "
               "(« non mesuré »).")
    url = f"https://{SITE}/stats.php?" + urllib.parse.urlencode(
        {"cle": cle, "jours": args.jours, "format": "json"})
    req = urllib.request.Request(url, headers={"User-Agent": "thinkup-rapport-hebdo/1", "Cache-Control": "no-cache"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            data = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        erreur(f"stats.php a répondu {e.code}" + (" : clé refusée ou secret STATS_KEY non déployé" if e.code == 404 else ""))
    except (urllib.error.URLError, ValueError) as e:
        erreur(f"stats.php injoignable ou réponse illisible ({e})")
    sortie = hors_depot(args.sortie)
    sortie.parent.mkdir(parents=True, exist_ok=True)
    sortie.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Stats {data['periode']['du']} → {data['periode']['au']} : {data['visites']} visites, "
          f"{data['vues']} pages vues → {sortie}")


# ── contrôles ────────────────────────────────────────────────────────────

def verifier_panel(panel):
    ref = lire_json(PANEL_REF)
    attendu = {q["id"]: q["texte"] for q in ref["questions"]}
    res = panel.get("resultats")
    if not isinstance(res, list):
        erreur("panel.json : clé « resultats » absente")
    vus = set()
    for r in res:
        qid = r.get("id")
        if qid not in attendu:
            erreur(f"panel.json : question inconnue {qid!r} (voir references/panel-geo.json)")
        if r.get("question") != attendu[qid]:
            erreur(f"panel.json : {qid} reformulée ; garder le texte exact « {attendu[qid]} »")
        if not isinstance(r.get("cite"), bool):
            erreur(f"panel.json : {qid}, « cite » doit valoir true ou false")
        if r["cite"] and not r.get("url"):
            erreur(f"panel.json : {qid} cité sans l'URL de la page citée")
        if not isinstance(r.get("domaines", []), list):
            erreur(f"panel.json : {qid}, « domaines » doit être une liste")
        vus.add(qid)
    manquantes = sorted(set(attendu) - vus)
    if manquantes:
        erreur("panel.json : questions non passées " + ", ".join(manquantes)
               + ". Toutes les questions, chaque semaine, sinon la série n'est pas comparable.")
    if panel.get("version") != ref["version"]:
        erreur(f"panel.json : version {panel.get('version')} ≠ référence {ref['version']}")


def verifier_actions(actions):
    if not isinstance(actions, list) or not actions:
        erreur("actions.json : liste d'actions vide")
    if len(actions) > MAX_ACTIONS:
        erreur(f"actions.json : {len(actions)} actions, {MAX_ACTIONS} au plus (3 recommandées)")
    for i, a in enumerate(actions, 1):
        for champ in ("action", "pourquoi", "effort", "certitude", "qui"):
            if not str(a.get(champ, "")).strip():
                erreur(f"actions.json : action {i}, champ « {champ} » vide")
        if a["certitude"] not in CERTITUDES:
            erreur(f"actions.json : action {i}, certitude parmi {', '.join(CERTITUDES)}")
        if a["qui"] not in QUI:
            erreur(f"actions.json : action {i}, « qui » parmi {', '.join(QUI)}")
        texte = " ".join(str(v) for v in a.values()).lower()
        if "€" in texte or " euros" in texte or "tarif" in texte:
            erreur(f"actions.json : action {i} mentionne un prix ; le site n'affiche jamais de prix")


# ── calculs ──────────────────────────────────────────────────────────────

def evol(maintenant, avant):
    if not avant:
        return "nouveau" if maintenant else "—"
    p = round((maintenant - avant) * 100 / avant)
    return f"{'+' if p > 0 else '−' if p < 0 else ''}{abs(p)} %"


def dico(x):
    """PHP encode un tableau vide en liste : le ramener à un dictionnaire."""
    return x if isinstance(x, dict) else {}


def familles(sources):
    f = {}
    for s, v in dico(sources).items():
        fam = s.split(" : ", 1)[0] if " : " in s else s
        f[fam] = f.get(fam, 0) + v
    return f


def synthese(stats, seo, panel):
    s = {"trafic": None, "seo": None, "geo": None}
    if stats:
        prec = stats.get("periode_precedente", {})
        fam, fam_prec = familles(stats.get("sources")), familles(prec.get("sources"))
        s["trafic"] = {
            "du": stats["periode"]["du"], "au": stats["periode"]["au"],
            "visites": stats["visites"], "vues": stats["vues"],
            "visites_prec": prec.get("visites", 0), "vues_prec": prec.get("vues", 0),
            "ia": fam.get("IA", 0), "ia_prec": fam_prec.get("IA", 0),
            "moteur": fam.get("Moteur", 0), "moteur_prec": fam_prec.get("Moteur", 0),
            "linkedin": dico(stats.get("sources")).get("Réseau : LinkedIn", 0),
            "sources": dico(stats.get("sources")), "sources_prec": dico(prec.get("sources")),
            "entrees": dico(stats.get("entrees")), "pages": dico(stats.get("pages")),
        }
    if seo is not None:
        compte = {"haute": 0, "moyenne": 0, "basse": 0}
        for c in seo:
            compte[c.get("gravite", "basse")] = compte.get(c.get("gravite", "basse"), 0) + 1
        s["seo"] = {"compte": compte, "constats": seo}
    if panel:
        res = panel["resultats"]
        domaines = {}
        for r in res:
            for d in r.get("domaines", []):
                d = d.lower().removeprefix("www.")
                if d != SITE:
                    domaines[d] = domaines.get(d, 0) + 1
        s["geo"] = {
            "date": panel.get("date", ""), "methode": panel.get("methode", ""),
            "cite": sum(1 for r in res if r["cite"]), "total": len(res), "resultats": res,
            "concurrents": sorted(domaines.items(), key=lambda x: (-x[1], x[0]))[:10],
        }
    return s


def lire_historique(chemin):
    if not chemin.exists():
        return []
    with chemin.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def ecrire_historique(chemin, semaine, syn):
    lignes = [l for l in lire_historique(chemin) if l["semaine"] != semaine]
    t, g, s = syn["trafic"] or {}, syn["geo"] or {}, (syn["seo"] or {}).get("compte", {})
    lignes.append({
        "semaine": semaine, "du": t.get("du", ""), "au": t.get("au", ""),
        "visites": t.get("visites", ""), "vues": t.get("vues", ""), "visites_ia": t.get("ia", ""),
        "visites_moteur": t.get("moteur", ""), "visites_linkedin": t.get("linkedin", ""),
        "geo_cite": g.get("cite", ""), "geo_total": g.get("total", ""),
        "seo_haute": s.get("haute", ""), "seo_moyenne": s.get("moyenne", ""), "seo_basse": s.get("basse", ""),
    })
    lignes.sort(key=lambda l: l["semaine"])
    with chemin.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COLONNES_HISTO)
        w.writeheader()
        w.writerows(lignes)
    return lignes


# ── rendu ────────────────────────────────────────────────────────────────

def date_fr(iso):
    try:
        return dt.date.fromisoformat(iso[:10]).strftime("%d/%m/%Y")
    except ValueError:
        return iso


def blocs(syn, actions, histo, semaine):
    """Contenu commun au DOCX et au Markdown : liste de (type, contenu)."""
    b = [("titre", f"Trafic, SEO et GEO de think-up.fr — semaine {semaine}")]
    t, g, s = syn["trafic"], syn["geo"], syn["seo"]

    # En bref
    bref = []
    if t:
        bref.append(f"{t['visites']} visites ({evol(t['visites'], t['visites_prec'])} sur la semaine précédente), "
                    f"{t['vues']} pages vues.")
        bref.append(f"{t['ia']} visites venues d'un assistant IA, {t['moteur']} d'un moteur de recherche, "
                    f"{t['linkedin']} de LinkedIn.")
    else:
        bref.append("Trafic non mesuré cette semaine (clé du tableau de bord absente ou site injoignable).")
    if g:
        bref.append(f"Panel GEO : think-up.fr apparaît sur {g['cite']} question(s) sur {g['total']}.")
    if s:
        c = s["compte"]
        bref.append(f"Contrôle SEO du site : {c['haute']} constat(s) graves, {c['moyenne']} moyens, {c['basse']} mineurs.")
    b += [("h1", "En bref"), ("puces", bref)]

    b.append(("h1", "Les actions de la semaine"))
    b.append(("table", (["Action", "Pourquoi", "Effort", "Effet attendu", "Qui"],
                        [[a["action"], a["pourquoi"], a["effort"], a["certitude"], a["qui"]] for a in actions])))

    b.append(("h1", "1. Trafic (mesure sans cookie)"))
    if t:
        b.append(("texte", f"Du {date_fr(t['du'])} au {date_fr(t['au'])}, comparé aux 7 jours précédents."))
        b.append(("table", (["Indicateur", "Semaine", "Précédente", "Évolution"], [
            ["Visites", t["visites"], t["visites_prec"], evol(t["visites"], t["visites_prec"])],
            ["Pages vues", t["vues"], t["vues_prec"], evol(t["vues"], t["vues_prec"])],
            ["Visites venues d'une IA", t["ia"], t["ia_prec"], evol(t["ia"], t["ia_prec"])],
            ["Visites venues d'un moteur", t["moteur"], t["moteur_prec"], evol(t["moteur"], t["moteur_prec"])],
        ])))
        if t["sources"]:
            b.append(("h2", "Sources des visites"))
            b.append(("table", (["Source", "Visites", "Précédente"],
                                [[k, v, t["sources_prec"].get(k, 0)] for k, v in list(t["sources"].items())[:15]])))
        if t["entrees"]:
            b.append(("h2", "Pages d'entrée"))
            b.append(("table", (["Page", "Visites"], [[k, v] for k, v in list(t["entrees"].items())[:10]])))
    else:
        b.append(("texte", "Non mesuré."))

    b.append(("h1", "2. Visibilité dans les IA (panel GEO)"))
    if g:
        b.append(("texte", f"Panel passé le {date_fr(g['date'])}. Méthode : {g['methode']}"))
        b.append(("table", (["Question", "think-up.fr cité", "Sources citées à la place"], [
            [r["question"], f"oui (rang {r['rang']})" if r["cite"] and r.get("rang") else ("oui" if r["cite"] else "non"),
             ", ".join(r.get("domaines", [])[:5]) or "—"] for r in g["resultats"]])))
        if g["concurrents"]:
            b.append(("h2", "Sites les plus cités sur ces questions"))
            b.append(("texte", "Ce sont les cibles prioritaires pour une mention de Think'UP "
                               "(article invité, annuaire, citation) : les IA s'appuient sur eux."))
            b.append(("table", (["Site", "Questions où il apparaît"], [[d, n] for d, n in g["concurrents"]])))
    else:
        b.append(("texte", "Panel non passé cette semaine."))

    b.append(("h1", "3. Référencement du site (contrôle du dépôt)"))
    if s:
        graves = [c for c in s["constats"] if c.get("gravite") in ("haute", "moyenne")]
        if graves:
            b.append(("table", (["Gravité", "Fichier", "Problème"],
                                [[c["gravite"], c["fichier"], c["probleme"]] for c in graves[:15]])))
        else:
            b.append(("texte", "Aucun constat grave ou moyen."))
        if s["compte"]["basse"]:
            b.append(("texte", f"{s['compte']['basse']} constat(s) mineurs (longueurs de titre ou de description), "
                               "détail dans le contrôle complet."))
    else:
        b.append(("texte", "Contrôle non lancé."))

    if len(histo) > 1:
        b.append(("h1", "4. Tendance"))
        b.append(("table", (["Semaine", "Visites", "Dont IA", "Dont moteur", "GEO cité"], [
            [l["semaine"], l["visites"] or "—", l["visites_ia"] or "—", l["visites_moteur"] or "—",
             f"{l['geo_cite']}/{l['geo_total']}" if l["geo_total"] else "—"] for l in histo[-12:]])))

    b.append(("h1", "Limites de la mesure"))
    b.append(("puces", [
        "Le compteur ne voit pas les visiteurs qui bloquent les scripts ni ceux qui activent « Global Privacy "
        "Control », ni les pages ai-act, rgpd et diagnostic. Il compte des visites, pas des personnes.",
        "Une IA qui répond sans renvoyer de lien ne laisse aucune trace : le panel GEO complète le compteur.",
        "Le panel passe par une recherche web, proche de ce que lisent ChatGPT (recherche), Claude et Perplexity, "
        "sans être la réponse exacte de chaque assistant.",
        "Les vraies requêtes Google (impressions, positions) ne sont visibles que dans la Search Console.",
    ]))
    return b


def ecrire_md(b, chemin):
    out = []
    for typ, c in b:
        if typ == "titre":
            out.append(f"# {c}\n")
        elif typ == "h1":
            out.append(f"\n## {c}\n")
        elif typ == "h2":
            out.append(f"\n### {c}\n")
        elif typ == "texte":
            out.append(c + "\n")
        elif typ == "puces":
            out += [f"- {p}" for p in c] + [""]
        elif typ == "table":
            entetes, lignes = c
            out.append("| " + " | ".join(entetes) + " |")
            out.append("|" + "---|" * len(entetes))
            out += ["| " + " | ".join(str(x).replace("|", "/") for x in l) + " |" for l in lignes]
            out.append("")
    chemin.write_text("\n".join(out), encoding="utf-8")


def ecrire_docx(b, chemin):
    from docx import Document
    from docx.shared import Pt, RGBColor

    doc = Document()
    style = doc.styles["Normal"]
    style.font.name = "Calibri"
    style.font.size = Pt(10.5)
    ocre = RGBColor(0xA8, 0x54, 0x1C)
    for typ, c in b:
        if typ == "titre":
            h = doc.add_heading(c, level=0)
        elif typ in ("h1", "h2"):
            h = doc.add_heading(c, level=1 if typ == "h1" else 2)
            for r in h.runs:
                r.font.color.rgb = ocre
        elif typ == "texte":
            doc.add_paragraph(c)
        elif typ == "puces":
            for p in c:
                doc.add_paragraph(p, style="List Bullet")
        elif typ == "table":
            entetes, lignes = c
            t = doc.add_table(rows=1, cols=len(entetes))
            t.style = "Light Grid Accent 2"
            for i, e in enumerate(entetes):
                t.rows[0].cells[i].text = str(e)
            for l in lignes:
                cells = t.add_row().cells
                for i, x in enumerate(l):
                    cells[i].text = str(x)
            doc.add_paragraph()
    doc.save(chemin)


def cmd_construire(args):
    stats = lire_json(args.stats) if args.stats else None
    seo = lire_json(args.seo) if args.seo else None
    panel = lire_json(args.panel) if args.panel else None
    actions = lire_json(args.actions)
    if panel:
        verifier_panel(panel)
    verifier_actions(actions)

    sortie = hors_depot(args.sortie)
    sortie.mkdir(parents=True, exist_ok=True)
    ref = dt.date.fromisoformat(stats["periode"]["au"]) if stats else dt.date.today()
    annee, sem, _ = ref.isocalendar()
    semaine = f"{annee}-S{sem:02d}"

    syn = synthese(stats, seo, panel)
    histo = ecrire_historique(Path(args.historique).resolve() if args.historique else sortie / "historique.csv",
                              semaine, syn)
    b = blocs(syn, actions, histo, semaine)
    base = sortie / f"trafic-seo-geo-{semaine}"
    ecrire_md(b, base.with_suffix(".md"))
    ecrire_docx(b, base.with_suffix(".docx"))
    print(f"Rapport {semaine} : {base}.docx et .md")


def cmd_verifier(args):
    if args.panel:
        verifier_panel(lire_json(args.panel))
    if args.actions:
        verifier_actions(lire_json(args.actions))
    print("Contrôles passés.")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="cmd", required=True)
    s = sp.add_parser("stats")
    s.add_argument("--jours", type=int, default=7)
    s.add_argument("--sortie", required=True)
    c = sp.add_parser("construire")
    c.add_argument("--stats")
    c.add_argument("--seo")
    c.add_argument("--panel")
    c.add_argument("--actions", required=True)
    c.add_argument("--historique", help="CSV de suivi (défaut : <sortie>/historique.csv)")
    c.add_argument("--sortie", required=True)
    v = sp.add_parser("verifier")
    v.add_argument("--panel")
    v.add_argument("--actions")
    args = ap.parse_args()
    {"stats": cmd_stats, "construire": cmd_construire, "verifier": cmd_verifier}[args.cmd](args)


if __name__ == "__main__":
    main()
