<?php
/**
 * Fonctions communes à mesure.php (écriture) et stats.php (lecture).
 * Voir l'en-tête de mesure.php pour le principe et les conditions CNIL.
 */

const MESURE_ORIGINES = ['https://think-up.fr', 'https://www.think-up.fr'];

// Robots qui exécutent le JavaScript. Ceux qui ne l'exécutent pas (GPTBot,
// ClaudeBot…) n'appellent jamais ce compteur.
const MESURE_ROBOTS = '/bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|python|curl|wget|httpclient|monitor/i';

// Conservation recommandée par la CNIL : 25 mois au plus.
const MESURE_CONSERVATION_MOIS = 25;

// Garde-fous contre un remplissage malveillant.
const MESURE_PLAFOND_JOUR = 50000;
const MESURE_PLAFOND_CLES = 300;

/** Sources reconnues, par domaine référent ou valeur utm_source. Ordre = priorité. */
const MESURE_SOURCES = [
    // Assistants IA (GEO)
    ['/(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$/', 'IA : ChatGPT'],
    ['/(^|\.)perplexity\.ai$/', 'IA : Perplexity'],
    ['/(^|\.)claude\.ai$/', 'IA : Claude'],
    ['/(^|\.)gemini\.google\.com$|^bard\.google\.com$/', 'IA : Gemini'],
    ['/(^|\.)copilot\.microsoft\.com$|^copilot\.cloud\.microsoft$/', 'IA : Copilot'],
    ['/(^|\.)(grok\.com|x\.ai)$/', 'IA : Grok'],
    ['/(^|\.)chat\.mistral\.ai$/', 'IA : Le Chat (Mistral)'],
    ['/(^|\.)(deepseek\.com|chat\.deepseek\.com)$/', 'IA : DeepSeek'],
    ['/(^|\.)you\.com$|(^|\.)phind\.com$/', 'IA : autre assistant'],
    // Moteurs de recherche (SEO)
    ['/(^|\.)google\.[a-z.]+$/', 'Moteur : Google'],
    ['/(^|\.)bing\.com$/', 'Moteur : Bing'],
    ['/(^|\.)(duckduckgo\.com|qwant\.com|ecosia\.org|yahoo\.[a-z.]+|search\.brave\.com|yandex\.[a-z.]+|lilo\.org)$/', 'Moteur : autre'],
    // Réseaux sociaux
    ['/(^|\.)(linkedin\.com|lnkd\.in)$/', 'Réseau : LinkedIn'],
    ['/(^|\.)(facebook\.com|fb\.com|instagram\.com|l\.facebook\.com)$/', 'Réseau : Meta'],
    ['/(^|\.)(x\.com|t\.co|twitter\.com)$/', 'Réseau : X'],
    ['/(^|\.)(youtube\.com|youtu\.be)$/', 'Réseau : YouTube'],
    // Messageries et e-mail
    ['/(^|\.)(mail\.google\.com|outlook\.live\.com|outlook\.office\.com|webmail\.[a-z.]+)$/', 'E-mail'],
    ['/^brevo$|^newsletter$|^email$|^mail$/', 'E-mail'],
    ['/(^|\.)calendly\.com$/', 'Calendly'],
];

function mesure_dossier(): string
{
    return __DIR__ . '/mesure-data';
}

/** Ramène un chemin d'URL au nom d'une page existante, ou null. */
function mesure_page(string $chemin): ?string
{
    $chemin = strtolower(trim($chemin));
    if ($chemin === '' || $chemin === '/') {
        return 'index.html';
    }
    if (!preg_match('#^/([a-z0-9][a-z0-9-]{0,80})(\.html)?/?$#', $chemin, $m)) {
        return null;
    }
    $page = $m[1] . '.html';
    if ($page === '404.html' || str_starts_with($page, 'google')) {
        return null;
    }
    return is_file(__DIR__ . '/' . $page) ? $page : null;
}

/** Classe une visite d'après le domaine référent et le paramètre utm_source. */
function mesure_source(string $referent, string $utm): string
{
    $hote = strtolower(trim($referent));
    $hote = preg_replace('/^www\./', '', $hote);
    $utm = strtolower(trim($utm));

    foreach ([$hote, $utm] as $valeur) {
        if ($valeur === '' || $valeur === 'think-up.fr') {
            continue;
        }
        foreach (MESURE_SOURCES as [$motif, $libelle]) {
            if (preg_match($motif, $valeur)) {
                return $libelle;
            }
        }
    }
    if ($utm !== '' && preg_match('/^[a-z0-9._-]{1,40}$/', $utm)) {
        return 'Campagne : ' . $utm;
    }
    // Domaine inconnu : jamais en clair (un domaine personnel ou d'intranet pourrait
    // désigner une personne ou une entreprise sur un site à faible trafic).
    if ($hote !== 'think-up.fr' && preg_match('/^[a-z0-9.-]{3,253}$/', $hote)) {
        return 'Site : autre';
    }
    return 'Direct ou inconnu';
}

function mesure_fichier(string $dossier, string $mois): string
{
    return $dossier . '/' . $mois . '.json';
}

function mesure_preparer_dossier(string $dossier): bool
{
    if (!is_dir($dossier) && !@mkdir($dossier, 0750, true)) {
        return false;
    }
    // Double verrou : la règle de .htaccess à la racine suffit, celui-ci reste
    // si elle venait à disparaître.
    $verrou = $dossier . '/.htaccess';
    if (!is_file($verrou)) {
        @file_put_contents($verrou, "Require all denied\n");
    }
    return true;
}

/** Ajoute une page vue (et une visite si c'est une page d'entrée). */
function mesure_enregistrer(string $dossier, string $jour, string $page, bool $entree, string $source): bool
{
    if (!mesure_preparer_dossier($dossier)) {
        return false;
    }
    $mois = substr($jour, 0, 7);
    $f = @fopen(mesure_fichier($dossier, $mois), 'c+');
    if ($f === false) {
        return false;
    }
    $ok = false;
    if (flock($f, LOCK_EX)) {
        $contenu = stream_get_contents($f);
        $data = json_decode((string) $contenu, true);
        if (!is_array($data) || !isset($data['jours']) || !is_array($data['jours'])) {
            $data = ['jours' => []];
        }
        $j = $data['jours'][$jour] ?? ['vues' => 0, 'visites' => 0, 'pages' => [], 'entrees' => [], 'sources' => []];

        if ($j['vues'] < MESURE_PLAFOND_JOUR) {
            $j['vues']++;
            mesure_incrementer($j['pages'], $page);
            if ($entree) {
                $j['visites']++;
                mesure_incrementer($j['entrees'], $page);
                mesure_incrementer($j['sources'], $source);
            }
            $data['jours'][$jour] = $j;
            ksort($data['jours']);
            ftruncate($f, 0);
            rewind($f);
            fwrite($f, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
            fflush($f);
            $ok = true;
        }
        flock($f, LOCK_UN);
    }
    fclose($f);

    // Purge au premier appel de chaque mois, au plus.
    if ($ok && !is_file($dossier . '/.purge-' . $mois)) {
        mesure_purger($dossier, $mois);
        @touch($dossier . '/.purge-' . $mois);
    }
    return $ok;
}

function mesure_incrementer(array &$compteurs, string $cle): void
{
    if (!isset($compteurs[$cle]) && count($compteurs) >= MESURE_PLAFOND_CLES) {
        $cle = 'Autres';
    }
    $compteurs[$cle] = ($compteurs[$cle] ?? 0) + 1;
}

/** Supprime les mois au-delà de la durée de conservation. */
function mesure_purger(string $dossier, string $mois_courant): void
{
    $limite = (new DateTimeImmutable($mois_courant . '-01'))
        ->modify('-' . MESURE_CONSERVATION_MOIS . ' months')->format('Y-m');
    foreach (glob($dossier . '/*.json') ?: [] as $fichier) {
        $m = basename($fichier, '.json');
        if (preg_match('/^\d{4}-\d{2}$/', $m) && $m <= $limite) {
            @unlink($fichier);
        }
    }
    foreach (glob($dossier . '/.purge-*') ?: [] as $marque) {
        if (basename($marque) !== '.purge-' . $mois_courant) {
            @unlink($marque);
        }
    }
}

/** Jours [du, au] inclus, au format renvoyé par stats.php. */
function mesure_lire(string $dossier, string $du, string $au): array
{
    $jours = [];
    $m = substr($du, 0, 7);
    $fin = substr($au, 0, 7);
    while ($m <= $fin) {
        $data = json_decode((string) @file_get_contents(mesure_fichier($dossier, $m)), true);
        foreach (($data['jours'] ?? []) as $jour => $valeurs) {
            if ($jour >= $du && $jour <= $au) {
                $jours[$jour] = $valeurs;
            }
        }
        $m = (new DateTimeImmutable($m . '-01'))->modify('+1 month')->format('Y-m');
    }
    ksort($jours);
    return $jours;
}

/** Totaux d'une période. */
function mesure_cumuler(array $jours): array
{
    $total = ['vues' => 0, 'visites' => 0, 'pages' => [], 'entrees' => [], 'sources' => []];
    foreach ($jours as $j) {
        $total['vues'] += (int) ($j['vues'] ?? 0);
        $total['visites'] += (int) ($j['visites'] ?? 0);
        foreach (['pages', 'entrees', 'sources'] as $axe) {
            foreach (($j[$axe] ?? []) as $cle => $n) {
                $total[$axe][$cle] = ($total[$axe][$cle] ?? 0) + (int) $n;
            }
        }
    }
    foreach (['pages', 'entrees', 'sources'] as $axe) {
        arsort($total[$axe]);
    }
    return $total;
}
