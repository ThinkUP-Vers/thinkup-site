/* Think'UP — démarrage : déclaration des écrans, mise en route, service worker. */
window.TU = window.TU || {};
(function (TU) {
  'use strict';

  // Un incident d'affichage ne doit laisser ni écran blanc, ni bouton sans effet.
  function secourir() {
    console.error.apply(console, arguments);
    var c = document.getElementById('contenu');
    if (!c || !TU.coquePrete) return;      // rien encore affiché par l'appli : l'écran d'entrée reste
    c.innerHTML = '<div class="carte"><h2 class="titre-moyen">Cet écran n\'a pas pu être affiché</h2>' +
      '<p class="texte">Rechargez l\'application. Si le problème persiste, tout le contenu reste disponible sur <a href="https://think-up.fr/">think-up.fr</a>.</p>' +
      '<button type="button" class="btn btn-primary" onclick="location.reload()">Recharger</button></div>';
  }
  window.addEventListener('error', function (e) { if (e.message) secourir(e.message); });
  window.addEventListener('unhandledrejection', function (e) { console.error(e.reason); });

  var V = TU.vues;
  if (!TU.D || !TU.C || !V) return secourir('Le contenu de l\'application n\'a pas pu être chargé.');

  TU.route('/', V.accueil);
  TU.route('/outils', V.outils, { onglet: '#/outils' });
  TU.route('/outils/iceberg', V.iceberg, { onglet: '#/outils' });
  TU.route('/outils/roi', V.roi, { onglet: '#/outils' });
  TU.route('/outils/ia-act', V.iaact, { onglet: '#/outils' });
  TU.route('/outils/ia-act/reperes', V.reperesIaact, { onglet: '#/outils' });
  TU.route('/outils/rgpd', V.rgpd, { onglet: '#/outils' });
  TU.route('/outils/rgpd/reperes', V.reperesRgpd, { onglet: '#/outils' });
  TU.route('/resultats', V.resultats, { onglet: '#/outils' });
  TU.route('/resultats/iceberg/:i', function (c, p) { return V.iceberg(c, { i: p.i, lecture: true }); }, { onglet: '#/outils' });
  TU.route('/offres', V.offres, { onglet: '#/offres' });
  TU.route('/offres/:id', V.offre, { onglet: '#/offres' });
  TU.route('/ressources', V.ressources, { onglet: '#/ressources' });
  TU.route('/ressources/blog', V.blog, { onglet: '#/ressources' });
  TU.route('/contact', V.contact, { onglet: '#/contact' });
  TU.route('/p/:page', V.lecture);

  // Hors ligne et démarrage immédiat : possible seulement quand l'appli est servie par http(s),
  // pas quand la page est ouverte directement depuis un dossier.
  // Le service worker est enregistré sous l'adresse datée de cette version : les hébergeurs gardent
  // les scripts très longtemps en cache, une nouvelle version doit remplacer l'ancienne tout de suite.
  function enregistrerServiceWorker() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    var script = document.querySelector('script[src*="js/app.js"]');
    var version = script ? (/[?&]v=([^&]+)/.exec(script.getAttribute('src')) || [])[1] : '';
    navigator.serviceWorker.register('sw.js' + (version ? '?v=' + version : '')).catch(function () { /* sans lui, l'appli fonctionne, mais en ligne */ });
  }

  // L'écran d'entrée de l'accueil est déjà affiché : il est dans le HTML. L'appli démarre juste
  // après la première image, pour que son travail (lecture du contenu, construction de l'accueil
  // complet) ne retarde pas cet affichage. Deux images, puis la main : la première est certainement
  // peinte. Dans un onglet resté en arrière-plan, l'image attendue ne vient pas : une temporisation
  // de secours met l'appli en route quand même.
  var enRoute = false;
  function demarrer() {
    if (enRoute) return;
    enRoute = true;
    TU.demarrer();
    enregistrerServiceWorker();
  }
  if (!window.requestAnimationFrame) return demarrer();
  window.requestAnimationFrame(function () {
    window.requestAnimationFrame(function () { window.setTimeout(demarrer, 0); });
  });
  window.setTimeout(demarrer, 1200);
})(window.TU);
