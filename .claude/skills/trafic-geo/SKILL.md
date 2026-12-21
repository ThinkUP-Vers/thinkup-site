---
name: trafic-geo
description: >
  Rapport hebdomadaire trafic, SEO et GEO de think-up.fr : récupère les compteurs de la mesure d'audience
  sans cookie (stats.php), lance le contrôle SEO du dépôt, passe le panel GEO de 15 questions de dirigeants,
  choisit les 3 actions de la semaine et produit un DOCX avec la tendance. Lancé chaque semaine par une tâche
  planifiée. Déclencher sur : « rapport trafic », « suivi du trafic », « panel GEO », « /trafic-geo ».
  Ne pas déclencher pour : un audit SEO complet (skill visibilite-site).
---

# Rapport trafic, SEO et GEO

`$S` = `.claude/skills/trafic-geo` ; `$W` = `/mnt/project-files/trafic/AAAA-SNN/` (semaine ISO), jamais
dans le dépôt : `rapport.py` refuse d'y écrire. L'historique de la tendance est
`/mnt/project-files/trafic/historique.csv`.

## Règles

1. **Rien d'inventé.** Chaque chiffre vient de `stats.php`, du contrôle SEO ou d'une recherche faite pendant
   l'exécution. Sans donnée, le rapport écrit « non mesuré ».
2. **Panel identique d'une semaine à l'autre.** Les 15 questions de `references/panel-geo.json`, toutes,
   texte exact. `rapport.py` refuse un panel incomplet ou reformulé.
3. **Ni secteur cible ni prix**, dans les actions comme ailleurs (décision de Patrick, 12/12/2026).
4. **Actions : 3, 5 au plus**, chacune appuyée sur un constat du rapport de la semaine. Ce qui touche le dépôt
   peut être fait par Claude dans une PR ; ce qui engage Patrick vis-à-vis d'un tiers (inscription,
   candidature, tribune, message) reste un brouillon qu'il envoie lui-même.

## Étapes

1. **Trafic** : `THINKUP_STATS_KEY=<clé> python3 -I $S/scripts/rapport.py stats --jours 7 --sortie $W/stats.json`.
   La clé est dans la consigne de la tâche planifiée, jamais dans le dépôt. En cas d'échec (404 : clé refusée,
   ou PR non encore en ligne), continuer sans `--stats`.
2. **SEO** : `python3 -I .claude/skills/visibilite-site/scripts/controle_seo.py --json > $W/seo.json`.
   Export Search Console (Performances > 3 derniers mois > Exporter > Google Sheets, fait par Patrick) : le
   trouver avec le connecteur Google Drive (`title contains 'Performance-on-Search'`, le plus récent) et le lire
   avec `read_file_content` (le connecteur Sheets ne l'ouvre pas). Citer les 10 premières requêtes et pages.
3. **Panel GEO** : pour chaque question de `references/panel-geo.json`, une recherche web (`WebSearch`,
   mode standard, les 15 dans le même tour). Noter si une page de think-up.fr figure dans les résultats (rang,
   URL) et les 5 premiers domaines cités. Écrire `$W/panel.json` au format de `exemple/panel.json`, avec la
   même `version` que la référence et une `methode` qui dit honnêtement ce qui a été fait.
4. **Actions** : à partir des domaines qui reviennent (cibles de mentions tierces), des pages d'entrée qui
   montent ou baissent, et des constats SEO, écrire `$W/actions.json` (format de `exemple/actions.json`,
   certitude parmi confirmé, probable, incertain, spéculatif ; qui parmi Claude, Patrick, tiers). Ne pas
   reproposer une action faite : lire le rapport de la semaine précédente.
5. **Rapport** :
   `python3 -I $S/scripts/rapport.py construire --stats $W/stats.json --seo $W/seo.json --panel $W/panel.json --actions $W/actions.json --historique /mnt/project-files/trafic/historique.csv --sortie $W`
6. **Rendu** : joindre le DOCX au message ; en 5 lignes au plus : visites et évolution, visites venues des IA,
   score du panel, les 3 actions, ce qui attend Patrick.

## Contrôle de non-régression

```
python3 -I .claude/skills/trafic-geo/scripts/rapport.py construire --stats .claude/skills/trafic-geo/exemple/stats.json --seo .claude/skills/trafic-geo/exemple/seo.json --panel .claude/skills/trafic-geo/exemple/panel.json --actions .claude/skills/trafic-geo/exemple/actions.json --sortie /tmp/trafic-test
php -n editorial/tests/mesure.php
```
