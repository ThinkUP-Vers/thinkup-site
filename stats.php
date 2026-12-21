<?php
/**
 * Tableau de bord de la mesure d'audience maison (voir mesure.php).
 *
 *   https://think-up.fr/stats.php?cle=CLE              page lisible, 30 derniers jours
 *   https://think-up.fr/stats.php?cle=CLE&jours=7      autre période (1 à 400 jours)
 *   https://think-up.fr/stats.php?cle=CLE&format=json  données brutes (rapport hebdo)
 *
 * Seule l'empreinte SHA-256 de la clé est dans le dépôt (STATS_CLE_SHA256) : la
 * clé elle-même n'y figure jamais. Une clé aléatoire de 32 caractères ne se
 * retrouve pas à partir de son empreinte. Pour changer de clé : en tirer une
 * nouvelle, remplacer l'empreinte ci-dessous, et mettre à jour la consigne de la
 * tâche planifiée du rapport hebdo. Mauvaise clé : réponse 404.
 * Les chiffres sont des compteurs anonymes : aucune donnée personnelle ici.
 */

require __DIR__ . '/mesure-lib.php';

header('Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer');

const STATS_CLE_SHA256 = '5d282d4895a59267860c7ef919b459ed842053707e2f6ff18673b9198aefefc2';

if (!hash_equals(STATS_CLE_SHA256, hash('sha256', (string) ($_GET['cle'] ?? '')))) {
    http_response_code(404);
    exit;
}

$n = max(1, min(400, (int) ($_GET['jours'] ?? 30)));
$fuseau = new DateTimeZone('UTC');
$au = new DateTimeImmutable('today', $fuseau);
$du = $au->modify('-' . ($n - 1) . ' days');
$au_prec = $du->modify('-1 day');
$du_prec = $au_prec->modify('-' . ($n - 1) . ' days');

$jours = mesure_lire(mesure_dossier(), $du->format('Y-m-d'), $au->format('Y-m-d'));
$jours_prec = mesure_lire(mesure_dossier(), $du_prec->format('Y-m-d'), $au_prec->format('Y-m-d'));
$total = mesure_cumuler($jours);
$prec = mesure_cumuler($jours_prec);

/** Regroupe les sources par famille : IA, Moteur, Réseau… */
function familles(array $sources): array
{
    $f = [];
    foreach ($sources as $s => $v) {
        $famille = str_contains($s, ' : ') ? explode(' : ', $s, 2)[0] : $s;
        $f[$famille] = ($f[$famille] ?? 0) + $v;
    }
    arsort($f);
    return $f;
}

$sortie = [
    'site' => 'think-up.fr',
    'genere' => gmdate('c'),
    'periode' => ['du' => $du->format('Y-m-d'), 'au' => $au->format('Y-m-d'), 'jours' => $n],
    'periode_precedente' => ['du' => $du_prec->format('Y-m-d'), 'au' => $au_prec->format('Y-m-d'),
        'vues' => $prec['vues'], 'visites' => $prec['visites'], 'sources' => $prec['sources']],
    'vues' => $total['vues'],
    'visites' => $total['visites'],
    'familles' => familles($total['sources']),
    'sources' => $total['sources'],
    'pages' => $total['pages'],
    'entrees' => $total['entrees'],
    'par_jour' => [],
];
// Tous les jours de la période, y compris ceux sans visite.
for ($d = $du; $d <= $au; $d = $d->modify('+1 day')) {
    $j = $jours[$d->format('Y-m-d')] ?? [];
    $sortie['par_jour'][$d->format('Y-m-d')] = ['vues' => (int) ($j['vues'] ?? 0), 'visites' => (int) ($j['visites'] ?? 0)];
}

if (($_GET['format'] ?? '') === 'json') {
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($sortie, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
    exit;
}

header('Content-Type: text/html; charset=utf-8');

function h($t): string
{
    return htmlspecialchars((string) $t, ENT_QUOTES, 'UTF-8');
}

function evolution(int $maintenant, int $avant): string
{
    if ($avant === 0) {
        return $maintenant > 0 ? 'nouveau' : '—';
    }
    $pct = round(($maintenant - $avant) * 100 / $avant);
    return ($pct > 0 ? '+' : ($pct < 0 ? '−' : '')) . abs($pct) . ' %';
}

function tableau(string $titre, array $lignes, int $total, int $max = 15, array $avant = []): string
{
    $html = '<h2>' . h($titre) . '</h2>';
    if (!$lignes) {
        return $html . '<p class="vide">Aucune donnée sur la période.</p>';
    }
    $html .= '<table><tr><th></th><th class="n">Nombre</th><th class="n">Part</th>'
        . ($avant !== [] ? '<th class="n">Évolution</th>' : '') . '<th></th></tr>';
    $plus_grand = max($lignes);
    foreach (array_slice($lignes, 0, $max, true) as $cle => $v) {
        $part = $total ? round($v * 100 / $total) : 0;
        $largeur = $plus_grand ? round($v * 100 / $plus_grand) : 0;
        $html .= '<tr><td>' . h($cle) . '</td><td class="n">' . $v . '</td><td class="n">' . $part . ' %</td>'
            . ($avant !== [] ? '<td class="n">' . evolution($v, (int) ($avant[$cle] ?? 0)) . '</td>' : '')
            . '<td class="barre"><span style="width:' . $largeur . '%"></span></td></tr>';
    }
    return $html . '</table>';
}

$ia = (int) ($sortie['familles']['IA'] ?? 0);
$moteur = (int) ($sortie['familles']['Moteur'] ?? 0);
$par_jour = $sortie['par_jour'];
$max_jour = $par_jour ? max(array_map(fn($j) => $j['vues'], $par_jour)) : 0;
$lien = fn(int $j) => '?cle=' . rawurlencode($_GET['cle']) . '&jours=' . $j;
?>
<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Audience think-up.fr — <?= $n ?> jours</title>
<style>
  body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;margin:0;background:#faf7f2;color:#2a2622}
  main{max-width:960px;margin:0 auto;padding:24px}
  h1{font-size:1.5rem;margin:0 0 4px}
  h2{font-size:1.1rem;margin:32px 0 8px;border-bottom:1px solid #e4dccf;padding-bottom:4px}
  .sous{color:#6d655c;margin:0 0 16px}
  nav a{margin-right:12px;color:#a8541c}
  .cartes{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:16px 0}
  .carte{background:#fff;border:1px solid #e4dccf;border-radius:8px;padding:12px}
  .carte b{display:block;font-size:1.6rem}
  .carte small{color:#6d655c}
  table{width:100%;border-collapse:collapse;background:#fff}
  td,th{padding:6px 8px;border-bottom:1px solid #f0ebe3;text-align:left;font-size:.92rem}
  .n{text-align:right;white-space:nowrap}
  .barre{width:30%}
  .barre span{display:block;height:10px;background:#c8692a;border-radius:2px}
  .jours{display:flex;align-items:flex-end;gap:2px;height:120px;background:#fff;border:1px solid #e4dccf;padding:8px}
  .jours span{flex:1;background:#c8692a;min-height:1px}
  .vide{color:#6d655c}
  .note{color:#6d655c;font-size:.85rem;margin-top:32px}
</style>
</head>
<body>
<main>
  <h1>Audience de think-up.fr</h1>
  <p class="sous">Du <?= h($du->format('d/m/Y')) ?> au <?= h($au->format('d/m/Y')) ?> (<?= $n ?> jours), comparé aux <?= $n ?> jours précédents.</p>
  <nav><a href="<?= h($lien(7)) ?>">7 jours</a><a href="<?= h($lien(30)) ?>">30 jours</a><a href="<?= h($lien(90)) ?>">90 jours</a><a href="<?= h($lien(365)) ?>">12 mois</a></nav>

  <div class="cartes">
    <div class="carte"><small>Visites</small><b><?= $total['visites'] ?></b><small><?= evolution($total['visites'], $prec['visites']) ?></small></div>
    <div class="carte"><small>Pages vues</small><b><?= $total['vues'] ?></b><small><?= evolution($total['vues'], $prec['vues']) ?></small></div>
    <div class="carte"><small>Visites venues d'une IA</small><b><?= $ia ?></b><small><?= $total['visites'] ? round($ia * 100 / $total['visites']) : 0 ?> % des visites</small></div>
    <div class="carte"><small>Visites venues d'un moteur</small><b><?= $moteur ?></b><small><?= $total['visites'] ? round($moteur * 100 / $total['visites']) : 0 ?> % des visites</small></div>
  </div>

  <h2>Pages vues par jour</h2>
  <div class="jours" aria-label="Pages vues par jour">
    <?php foreach ($par_jour as $jour => $j): ?>
      <span title="<?= h($jour) ?> : <?= (int) $j['vues'] ?> pages vues" style="height:<?= $max_jour ? max(1, round($j['vues'] * 100 / $max_jour)) : 1 ?>%"></span>
    <?php endforeach; ?>
  </div>

  <?= tableau('Familles de sources (visites)', $sortie['familles'], $total['visites'], 15, familles($prec['sources'])) ?>
  <?= tableau('Sources détaillées (visites)', $total['sources'], $total['visites'], 25, $prec['sources']) ?>
  <?= tableau("Pages d'entrée", $total['entrees'], $total['visites']) ?>
  <?= tableau('Pages les plus vues', $total['pages'], $total['vues'], 25) ?>

  <p class="note">Mesure sans cookie : compteurs anonymes, ni adresse IP ni identifiant. Une « visite » est
  une arrivée depuis un autre site ou en accès direct ; un même visiteur revenu deux fois compte deux visites.
  Les pages ai-act, rgpd et diagnostic ne sont pas mesurées. Les visiteurs qui bloquent les scripts ou qui
  activent « Global Privacy Control » ou « Do Not Track » ne sont pas comptés. Jours en temps universel (UTC).</p>
</main>
</body>
</html>
