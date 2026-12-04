/* Think'UP — lecteur : affiche dans l'appli les pages de lecture du site (méthode, résultats,
   parcours, questions fréquentes, articles, pages légales), telles qu'elles sont sur think-up.fr.

   Chaque page vit dans un conteneur isolé (shadow DOM) qui reçoit les feuilles de style du site :
   elle garde exactement sa mise en page, sans interférer avec celle de l'appli. */
window.TU = window.TU || {};
(function (TU) {
  'use strict';

  var C = TU.C, D = TU.D;

  // Règles ajoutées aux feuilles du site pour l'adapter à l'écran de l'appli.
  var PONT = [
    ':host{display:block;color:var(--ink);font-family:Seravek,"Gill Sans Nova",Optima,"Segoe UI",system-ui,sans-serif;font-size:17px;line-height:1.65;-webkit-font-smoothing:antialiased}',
    '.page-site{display:block}',
    // Les marges latérales sont portées par l'écran de l'appli.
    '.wrap,.container{padding-inline:0 !important}',
    // L'appli a déjà sa barre : les en-têtes de page ne recommencent pas à la calculer.
    '.pagehead,.art-head,.page-hero,.c-hero{padding-top:18px !important}',
    '.page-hero::before{display:none}',
    // Sur le site, ces blocs apparaissent au défilement ; ici ils sont affichés d'emblée.
    '.reveal,.reveal.visible,[data-mo]{opacity:1 !important;transform:none !important;visibility:visible !important}',
    '.mo-progress{display:none}',
    'a:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--focus);outline-offset:3px;border-radius:2px}',
    '.btn{min-height:44px}',
    // Une cible d'ancre ne doit pas se cacher sous la barre de l'appli.
    '[id]{scroll-margin-top:calc(var(--barre-h) + 14px)}'
  ].join('\n');

  var montees = {};      // page déjà montée → élément, pour la retrouver telle qu'on l'a quittée
  var ordre = [];        // pages montées, de la plus ancienne à la plus récente
  var MAX = 4;

  function monter(id, html) {
    var page = C.pages[id];
    var hote = document.createElement('div');
    hote.className = 'lecteur';
    var ombre = hote.attachShadow({ mode: 'open' });
    ombre.innerHTML = '<style>' + PONT + '\n' + page.bases.map(function (k) { return C.css[k]; }).join('\n') + '\n' + page.css + '</style>' +
      '<main class="page-site">' + (html || page.principal) + '</main>';

    // Les liens : un écran de l'appli se suit dans l'appli, un repère fait défiler la page,
    // toute autre adresse s'ouvre dans un onglet.
    Array.prototype.forEach.call(ombre.querySelectorAll('a[href]'), function (a) {
      var href = a.getAttribute('href');
      var cible = TU.versRoute(href);
      if (cible) {
        if (cible.route) {
          a.setAttribute('href', cible.route);
          a.setAttribute('data-route', cible.route);
          if (cible.ancre) a.setAttribute('data-ancre', cible.ancre);
        } else if (cible.ancre) {
          a.setAttribute('data-ancre', cible.ancre);
        }
        return;
      }
      if (/^(mailto:|tel:|javascript:|#|img\/|documents\/)/i.test(href)) return;
      if (!/^https?:/i.test(href)) a.setAttribute('href', D.site + '/' + href.replace(/^\//, ''));
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
    });
    ombre.addEventListener('click', TU.suivreClic);
    TU.copierJetons(hote);
    return hote;
  }

  // Affiche une page du site, ou — si `html` est fourni — un extrait composé de ses blocs.
  function afficher(conteneur, id, html) {
    var cle = html ? id + '#' : id;
    var hote = montees[cle];
    if (hote) {
      ordre = ordre.filter(function (x) { return x !== cle; });
    } else {
      hote = monter(id, html);
      montees[cle] = hote;
      if (ordre.length >= MAX) delete montees[ordre.shift()];
    }
    ordre.push(cle);
    conteneur.appendChild(hote);
    // Les couleurs sont recopiées à chaque affichage : une page gardée en mémoire depuis un changement
    // de thème doit suivre le thème en cours.
    TU.copierJetons(hote);
    return hote;
  }

  // Cherche un repère (ancre) dans la page affichée.
  function chercher(ancre) {
    var hote = document.querySelector('.lecteur');
    if (!hote || !hote.shadowRoot) return null;
    try {
      return hote.shadowRoot.getElementById(ancre) || hote.shadowRoot.querySelector('[name="' + ancre.replace(/"/g, '') + '"]');
    } catch (e) { return null; }
  }

  function titre(id) {
    var e = TU.page(id).querySelector('h1');
    return e ? TU.texte(e) : C.pages[id].titre;
  }

  // Nom court d'une page, lu dans son titre : « Résultats Think'UP | Gains de temps… » → « Résultats Think'UP ».
  // Page pas encore arrivée (elle peut charger) : son identifiant, plutôt qu'un écran vide.
  function nomCourt(id) {
    var page = C.pages[id];
    return page ? page.titre.split(/\s[|–—]\s|\s—\s/)[0].replace(/\s+$/, '') : id.replace(/-/g, ' ');
  }

  TU.lecteur = { afficher: afficher, chercher: chercher, titre: titre, nomCourt: nomCourt };
})(window.TU);
