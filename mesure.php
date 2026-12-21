<?php
/**
 * Mesure d'audience maison de think-up.fr, sans cookie (décembre 2026).
 *
 * Reçoit l'appel envoyé par consent.js à chaque page vue et incrémente des
 * COMPTEURS du jour : pages vues par page, visites (page d'entrée) par source.
 * Rien d'autre n'est écrit : ni adresse IP, ni navigateur, ni identifiant,
 * ni heure précise. Aucun cookie ni stockage n'est déposé chez le visiteur.
 *
 * Conditions de la CNIL pour l'exemption de consentement (page « Cookies :
 * solutions pour les outils de mesure d'audience », 04/07/2025) : finalité
 * limitée à la mesure d'audience pour le seul compte de Think'UP, statistiques
 * anonymes uniquement, aucun recoupement, aucune transmission à un tiers, aucun
 * suivi d'un site à l'autre. Conservation recommandée : 25 mois au plus,
 * appliquée ici par la purge des fichiers mensuels plus anciens.
 *
 * Stockage : un fichier JSON par mois dans mesure-data/, hors du dépôt. Le
 * déploiement FTP ne le touche pas (il ne gère que les fichiers du dépôt) et
 * .htaccess en interdit la lecture. Lecture : stats.php, protégé par une clé.
 *
 * Pour retirer la mesure : supprimer l'appel dans consent.js (et incrémenter
 * son ?v=), puis ce fichier et mesure-data/ sur le serveur.
 */

require __DIR__ . '/mesure-lib.php';

header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');

// Réponse identique dans tous les cas : rien à apprendre en sondant l'adresse.
function fin(): void
{
    http_response_code(204);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    fin();
}

// Seul le site lui-même peut compter une page (le navigateur pose Origin sur
// un sendBeacon). Freine les appels fabriqués, sans les rendre impossibles.
$origine = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origine !== '' && !in_array($origine, MESURE_ORIGINES, true)) {
    fin();
}

$ua = $_SERVER['HTTP_USER_AGENT'] ?? '';
if ($ua === '' || preg_match(MESURE_ROBOTS, $ua)) {
    fin();
}

$corps = file_get_contents('php://input', false, null, 0, 2048);
$donnees = json_decode((string) $corps, true);
if (!is_array($donnees)) {
    fin();
}

$page = mesure_page((string) ($donnees['p'] ?? ''));
if ($page === null) {
    fin();
}
$entree = !empty($donnees['e']);
$source = mesure_source((string) ($donnees['r'] ?? ''), (string) ($donnees['u'] ?? ''));

mesure_enregistrer(mesure_dossier(), gmdate('Y-m-d'), $page, $entree, $source);
fin();
