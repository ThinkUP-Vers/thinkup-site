<?php
/**
 * Tests de la mesure d'audience maison (mesure-lib.php), sans réseau.
 *   php -n editorial/tests/mesure.php
 */

require __DIR__ . '/../../mesure-lib.php';

$echecs = 0;
function verifier(string $nom, $obtenu, $attendu): void
{
    global $echecs;
    if ($obtenu !== $attendu) {
        $echecs++;
        echo "ÉCHEC  $nom : obtenu " . var_export($obtenu, true) . ', attendu ' . var_export($attendu, true) . "\n";
    } else {
        echo "ok     $nom\n";
    }
}

// Pages
verifier('racine', mesure_page('/'), 'index.html');
verifier('page avec extension', mesure_page('/offres.html'), 'offres.html');
verifier('page sans extension', mesure_page('/offres'), 'offres.html');
verifier('page inexistante', mesure_page('/nexiste-pas.html'), null);
verifier('remontée de dossier', mesure_page('/../config.local.php'), null);
verifier('sous-dossier', mesure_page('/editorial/publish-blog.php'), null);
verifier('page 404 exclue', mesure_page('/404.html'), null);
verifier('vérification Google exclue', mesure_page('/google217a303d00dc6ffb.html'), null);

// Sources
verifier('ChatGPT par référent', mesure_source('chatgpt.com', ''), 'IA : ChatGPT');
verifier('ChatGPT par utm', mesure_source('', 'chatgpt.com'), 'IA : ChatGPT');
verifier('Perplexity', mesure_source('www.perplexity.ai', ''), 'IA : Perplexity');
verifier('Claude', mesure_source('claude.ai', ''), 'IA : Claude');
verifier('Gemini avant Google', mesure_source('gemini.google.com', ''), 'IA : Gemini');
verifier('Grok', mesure_source('grok.com', ''), 'IA : Grok');
verifier('Google', mesure_source('www.google.fr', ''), 'Moteur : Google');
verifier('Bing', mesure_source('www.bing.com', ''), 'Moteur : Bing');
verifier('LinkedIn', mesure_source('www.linkedin.com', ''), 'Réseau : LinkedIn');
verifier('LinkedIn raccourci', mesure_source('lnkd.in', ''), 'Réseau : LinkedIn');
verifier('Campagne', mesure_source('', 'salon-2027'), 'Campagne : salon-2027');
verifier('Autre site jamais en clair', mesure_source('cci-paris-idf.fr', ''), 'Site : autre');
verifier('Direct', mesure_source('', ''), 'Direct ou inconnu');
verifier('Valeur hostile', mesure_source('<script>', '"><img>'), 'Direct ou inconnu');

// Enregistrement, lecture, cumul
$dossier = sys_get_temp_dir() . '/mesure-test-' . getmypid();
@mkdir($dossier);
mesure_enregistrer($dossier, '2026-12-20', 'index.html', true, 'Moteur : Google');
mesure_enregistrer($dossier, '2026-12-20', 'offres.html', false, 'Direct ou inconnu');
mesure_enregistrer($dossier, '2026-12-21', 'blog.html', true, 'IA : ChatGPT');
$jours = mesure_lire($dossier, '2026-12-20', '2026-12-21');
$total = mesure_cumuler($jours);
verifier('jours lus', count($jours), 2);
verifier('pages vues', $total['vues'], 3);
verifier('visites', $total['visites'], 2);
verifier('source Google', $total['sources']['Moteur : Google'] ?? 0, 1);
verifier('pas de source sur une page interne', isset($total['sources']['Direct ou inconnu']), false);
verifier('verrou du dossier', trim((string) @file_get_contents($dossier . '/.htaccess')), 'Require all denied');
$brut = file_get_contents($dossier . '/2026-12.json');
verifier('aucune IP stockée', preg_match('/\d+\.\d+\.\d+\.\d+/', $brut), 0);

// Purge à 25 mois
file_put_contents($dossier . '/2024-10.json', '{"jours":{}}');
file_put_contents($dossier . '/2024-12.json', '{"jours":{}}');
file_put_contents($dossier . '/2024-11.json', '{"jours":{}}');
mesure_purger($dossier, '2026-12');
verifier('mois trop ancien purgé', is_file($dossier . '/2024-10.json'), false);
verifier('mois à 25 mois purgé', is_file($dossier . '/2024-11.json'), false);
verifier('mois dans la durée gardé', is_file($dossier . '/2024-12.json'), true);

// Plafond de clés
$c = [];
for ($i = 0; $i < MESURE_PLAFOND_CLES + 5; $i++) {
    mesure_incrementer($c, 'k' . $i);
}
verifier('plafond de clés', count($c), MESURE_PLAFOND_CLES + 1);

array_map('unlink', array_filter(glob($dossier . '/{,.}*', GLOB_BRACE) ?: [], 'is_file'));
@rmdir($dossier);

echo $echecs ? "\n$echecs échec(s)\n" : "\nTous les tests passent.\n";
exit($echecs ? 1 : 0);
