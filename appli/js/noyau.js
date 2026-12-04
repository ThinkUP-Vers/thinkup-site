/* Think'UP — noyau de l'appli : utilitaires, stockage, thème, routeur, coque.
   Aucune règle métier ici : voir moteurs.js pour les calculs, vues-*.js pour les écrans. */
window.TU = window.TU || {};
(function (TU) {
  'use strict';

  var D = window.TU_DONNEES, C = window.TU_CONTENU;
  TU.D = D; TU.C = C;

  // ── Petites mains ─────────────────────────────────────────────────────────
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // Assemble du HTML : h('<p>', texte, '</p>'). Rien n'est échappé tout seul.
  function h(chaines) {
    var s = chaines[0];
    for (var i = 1; i < arguments.length; i++) s += arguments[i] + chaines[i];
    return s;
  }
  function texte(e) { return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function dedans(e) { return e ? e.innerHTML.replace(/\s+/g, ' ').trim() : ''; }
  // Texte d'un élément sans ce que contient le sélecteur (ex. le titre d'un pas, sans son numéro).
  function sans(e, selecteur) {
    if (!e) return '';
    var c = e.cloneNode(true);
    $$(selecteur, c).forEach(function (x) { x.remove(); });
    return texte(c);
  }
  function pluriel(n, singulier, formePluriel) { return n + '\u00a0' + (n > 1 ? (formePluriel || singulier + 's') : singulier); }
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function fmtDate(iso) {
    // « 24 novembre 2026 » à partir de AAAA-MM-JJ ou d'une date ISO complète.
    var p = String(iso).slice(0, 10).split('-');
    return Number(p[2]) + '\u00a0' + MOIS[Number(p[1]) - 1] + '\u00a0' + p[0];
  }
  function aujourdhui() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  // Date du dernier changement du contenu : la plus récente de celles que portent les deux fichiers
  // de démarrage. Elle n'avance que si le site a changé, pas à chaque relecture.
  function dateContenu() { return D.synchro > C.synchro ? D.synchro : C.synchro; }
  function lien(a) { return a ? { href: a.getAttribute('href') || '', libelle: texte(a) } : { href: '', libelle: '' }; }
  // Un nombre tel que le site le formate (« 17 640 »), l'espace fine du navigateur remplacée par une
  // insécable franche : la fine s'écrase, voire disparaît, dans les petites tailles de police.
  function nombre(n) { return window.TU.moteurs.fmt(n).replace(/[\u202f\u2009]/g, '\u00a0'); }

  // ── Icônes ────────────────────────────────────────────────────────────────
  // Les tracés vivent dans index.html, sous forme de symboles SVG (« #i-accueil »…) : dessinés une
  // seule fois, ils affichent la coque sans attendre les scripts, et les écrans les réutilisent.
  // (Le tracé, l'épaisseur et la couleur sont posés par la feuille de style, règle « .ico ».)
  function ic(nom) {
    return '<svg class="ico" aria-hidden="true" focusable="false"><use href="#i-' + nom + '"/></svg>';
  }

  TU.$ = $; TU.$$ = $$; TU.esc = esc; TU.h = h; TU.texte = texte; TU.dedans = dedans; TU.sans = sans;
  TU.pluriel = pluriel; TU.fmtDate = fmtDate; TU.dateContenu = dateContenu; TU.aujourdhui = aujourdhui; TU.lien = lien; TU.ic = ic; TU.nombre = nombre;

  // Corps d'une page du site, analysé une seule fois puis réutilisé (ne pas le modifier : le cloner).
  var pagesAnalysees = {};
  TU.page = function (id) {
    if (!pagesAnalysees[id]) {
      if (!C.pages[id]) throw new Error('Page « ' + id + ' » absente du contenu synchronisé.');
      pagesAnalysees[id] = new DOMParser().parseFromString('<body>' + C.pages[id].principal + '</body>', 'text/html').body;
    }
    return pagesAnalysees[id];
  };

  // Les pages de lecture du site (articles, méthode, pages légales) arrivent dans un second fichier,
  // chargé après le premier affichage pour démarrer plus vite. On le demande une seule fois à la fois.
  var chargementPages = null;
  TU.chargerPages = function () {
    if (window.TU_PAGES) return Promise.resolve();
    if (chargementPages) return chargementPages;
    // Le paramètre s'appelle « terminer » : « resoudre » désigne déjà, dans ce fichier, la fonction
    // qui trouve l'écran correspondant à une adresse — et il en faut ici.
    chargementPages = new Promise(function (terminer) {
      var script = document.createElement('script');
      var echoue = function () {
        chargementPages = null;
        script.remove();
        // Si une page de lecture attend ce fichier (écran pas encore affiché compris), on le dit,
        // et on permet de recommencer.
        var cible = resoudre(location.hash);
        if (cible && attendPages(cible.chemin)) {
          $('#contenu').innerHTML = '<div class="carte"><p class="texte">Cette page n\'a pas pu être chargée. Vérifiez votre connexion, puis réessayez.</p>' +
            '<button type="button" class="btn btn-primary" data-reessayer>Réessayer</button></div>';
          $('[data-reessayer]').addEventListener('click', function () { rendre(true); });
        }
        terminer();
      };
      script.src = C.pagesUrl;
      script.async = true;
      script.onload = function () { if (window.TU_PAGES) { Object.assign(C.pages, window.TU_PAGES.pages); terminer(); } else echoue(); };
      script.onerror = echoue;
      document.head.appendChild(script);
    });
    return chargementPages;
  };
  TU.pagesChargees = function () { return !!window.TU_PAGES; };

  // ── Stockage local : rien ne quitte l'appareil, sauf un formulaire envoyé délibérément ──
  TU.CLES = {
    iaact: 'tu_iaact_registre_v1',        // mêmes clés que le site : un registre commencé sur le site se retrouve dans l'appli
    rgpd: 'tu_rgpd_registre_v1',
    iceberg: 'tu_iceberg_historique_v1',
    roi: 'tu_roi_dernier_v1',
    theme: 'tu_theme',
    installation: 'tu_installation_refusee'
  };
  TU.lire = function (cle, defaut) {
    try {
      var v = JSON.parse(localStorage.getItem(cle));
      if (v === null || v === undefined) return defaut;
      if (Array.isArray(defaut) && !Array.isArray(v)) return defaut;
      return v;
    } catch (e) { return defaut; }
  };
  TU.ecrire = function (cle, valeur) {
    try { localStorage.setItem(cle, JSON.stringify(valeur)); return true; } catch (e) { return false; }
  };

  // ── Liens du site → écrans de l'appli ────────────────────────────────────
  var NATIVES = {
    index: '#/', offres: '#/offres', boutique: '#/offres', contact: '#/contact',
    ressources: '#/ressources', blog: '#/ressources/blog',
    diagnostic: '#/outils/iceberg', 'ai-act': '#/outils/ia-act', rgpd: '#/outils/rgpd'
  };
  // Renvoie { route, ancre } pour un écran de l'appli, { ancre } pour un repère dans la page courante, null pour un lien extérieur.
  TU.versRoute = function (href) {
    if (!href) return null;
    if (href.charAt(0) === '#') return /^#\//.test(href) ? { route: href, ancre: null } : { route: null, ancre: decodeURIComponent(href.slice(1)) };
    var u = href, m;
    if (/^https?:/i.test(u)) {
      if (u.indexOf(D.site + '/') !== 0) return null;
      u = u.slice(D.site.length + 1);
    } else if (u.indexOf('//') === 0) {
      return null;
    }
    if (!/^(?:\/?)[\w-]+\.html(?:#[\w%.-]+)?$/.test(u)) return null;
    m = /^(?:\/?)([\w-]+)\.html(?:#([\w%.-]+))?$/.exec(u);
    // Écran de l'appli s'il existe ; sinon page de lecture, si elle fait partie de la synchronisation
    // (les pages de lecture peuvent ne pas être encore chargées : on connaît leur liste).
    var route = NATIVES[m[1]] || (C.pages[m[1]] || (C.lecture || []).indexOf(m[1]) >= 0 ? '#/p/' + m[1] : null);
    if (!route) return null;
    var ancre = m[2] ? decodeURIComponent(m[2]) : null;
    if (ancre && route === '#/offres') route = '#/offres/' + ancre;    // offres.html#atelier → fiche de l'offre
    else if (ancre && route === '#/' && ancre === 'parler') route = '#/contact';
    else if (route.indexOf('#/p/') !== 0) ancre = null;
    return { route: route, ancre: ancre };
  };
  // Attributs à poser sur un lien du site : navigable dans l'appli, ou ouvert dans un onglet.
  TU.attributsLien = function (href) {
    var cible = TU.versRoute(href);
    if (cible) {
      var a = '';
      if (cible.route) a += ' data-route="' + esc(cible.route) + '"';
      if (cible.ancre) a += ' data-ancre="' + esc(cible.ancre) + '"';
      return a;
    }
    return /^(mailto:|tel:|#|javascript:)/i.test(href || '') ? '' : 'target="_blank" rel="noopener"';
  };
  TU.urlPublique = function () { return location.origin + location.pathname.replace(/[^/]*$/, ''); };

  // Un lien lu dans une page du site, rendu cliquable : dans l'appli si l'écran existe, dans un onglet sinon.
  // Un simple repère (« #constat ») fait défiler l'écran en cours.
  TU.boutonDe = function (l, classe) {
    if (!l || !l.href) return '';
    var c = TU.versRoute(l.href), attrs;
    if (c && c.route) attrs = 'href="' + esc(c.route) + '"' + (c.ancre ? ' data-ancre="' + esc(c.ancre) + '"' : '');
    else if (c && c.ancre) attrs = 'href="#' + esc(c.ancre) + '" data-ancre="' + esc(c.ancre) + '"';
    else if (/^(mailto:|tel:)/i.test(l.href)) attrs = 'href="' + esc(l.href) + '"';
    else attrs = 'href="' + esc(/^\//.test(l.href) ? D.site + l.href : l.href) + '" target="_blank" rel="noopener"';
    return '<a class="' + (classe || 'btn btn-primary') + '" ' + attrs + '>' + l.libelle + '</a>';
  };
  // Un extrait de page du site, inséré tel quel : ses liens deviennent cliquables comme ci-dessus.
  TU.relier = function (html) {
    var t = document.createElement('template');
    t.innerHTML = html;
    $$('a[href]', t.content).forEach(function (a) {
      var href = a.getAttribute('href'), c = TU.versRoute(href);
      if (c && c.route) {
        a.setAttribute('href', c.route);
        a.setAttribute('data-route', c.route);
        if (c.ancre) a.setAttribute('data-ancre', c.ancre);
      } else if (c && c.ancre) {
        a.setAttribute('data-ancre', c.ancre);
      } else if (!/^https?:/i.test(href)) {
        a.setAttribute('href', D.site + '/' + href.replace(/^\//, ''));
      }
      if (/^https?:/i.test(a.getAttribute('href'))) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); }
    });
    return t.innerHTML;
  };
  // Un extrait de page du site, amputé de ce que vise le sélecteur (éléments purement décoratifs).
  TU.retirer = function (html, selecteur) {
    var t = document.createElement('template');
    t.innerHTML = html;
    $$(selecteur, t.content).forEach(function (e) { e.remove(); });
    return t.innerHTML;
  };
  TU.enStandalone = function () {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  };

  // ── Coordonnées ──────────────────────────────────────────────────────────
  var co = D.coordonnees;
  TU.coordonnees = {
    email: co.email, tel: co.tel, telAffiche: co.telAffiche, calendly: co.calendly, linkedin: co.linkedin,
    lieu: 'Versailles, France',
    boutonAppeler: '<a class="btn btn-primary" href="tel:' + esc(co.tel) + '">' + ic('telephone') + 'Appeler</a>',
    boutonEcrire: '<a class="btn btn-quiet" href="mailto:' + esc(co.email) + '">' + ic('courriel') + 'Écrire</a>',
    boutonRéserver: '<a class="btn btn-primary" href="' + esc(co.calendly) + '" target="_blank" rel="noopener">' + ic('agenda') + 'Me parler 30\u00a0min</a>'
  };

  // ── Thème : clair par défaut, sombre au choix, ou selon l'appareil ────────
  var JETONS = [];
  function sombreActif() {
    var racine = document.documentElement;
    return racine.getAttribute('data-theme') === 'dark' ||
      (!racine.hasAttribute('data-theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  // Les pages du site lues dans l'appli vivent dans un conteneur isolé (voir lecteur.js) : on leur recopie
  // la valeur calculée de chaque couleur du site, pour qu'elles suivent le thème exactement comme la coque.
  function copierJetons(hote) {
    var lus = getComputedStyle(document.documentElement);
    JETONS.forEach(function (nom) {
      var v = lus.getPropertyValue(nom);
      if (v) hote.style.setProperty(nom, v);
    });
  }
  TU.copierJetons = copierJetons;
  TU.theme = {
    mode: function () { var m = localStorage.getItem(TU.CLES.theme); return m === 'dark' || m === 'auto' ? m : 'light'; },
    appliquer: function (mode) {
      var racine = document.documentElement;
      if (mode === 'auto') racine.removeAttribute('data-theme'); else racine.setAttribute('data-theme', mode);
      try { localStorage.setItem(TU.CLES.theme, mode); } catch (e) { /* stockage indisponible : le choix ne sera pas mémorisé */ }
      var sombre = sombreActif();
      $$('.lecteur').forEach(copierJetons);
      var m = $('meta[name="theme-color"]');
      if (m) m.setAttribute('content', sombre ? '#1b1815' : '#faf7f3');
      return sombre;
    },
    sombre: sombreActif
  };
  if (window.matchMedia) {
    var surChangement = function () { if (TU.theme.mode() === 'auto') TU.theme.appliquer('auto'); };
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', surChangement); else if (mq.addListener) mq.addListener(surChangement);
  }

  // Les couleurs du site sont relues dans les feuilles synchronisées et posées sur la page :
  // l'appli garde ainsi toujours la palette du site, même si elle change.
  (function injecterJetonsSite() {
    var regles = [];
    // Parcourt la feuille bloc par bloc en suivant l'imbrication, pour restituer à chaque règle
    // portant sur :root les conditions qui l'entourent (thème sombre, réglage de l'appareil).
    function parcourir(css, debut, fin, contexte) {
      var i = debut;
      while (i < fin) {
        var ouverture = css.indexOf('{', i);
        if (ouverture < 0 || ouverture >= fin) return;
        var sel = css.slice(i, ouverture).trim();
        var profondeur = 1, j = ouverture + 1;
        while (j < fin && profondeur > 0) {
          var c = css.charAt(j);
          if (c === '{') profondeur++; else if (c === '}') profondeur--;
          j++;
        }
        if (sel.charAt(0) === '@') {
          parcourir(css, ouverture + 1, j - 1, /^@(media|supports)/.test(sel) ? contexte.concat(sel) : contexte);
        } else if (/:root\b/.test(sel)) {
          regles.push(contexte.join(' ') + ' ' + sel + ' {' + css.slice(ouverture + 1, j - 1).trim() + '}');
        }
        i = j;
      }
    }
    [C.css.v2, C.css.legacy, C.css.conformite].forEach(function (css) { parcourir(css.replace(/\/\*[\s\S]*?\*\//g, ''), 0, css.length, []); });
    if (!regles.length) return;
    var noms = {};
    regles.forEach(function (r) { r.replace(/(--[\w-]+)\s*:/g, function (x, nom) { noms[nom] = 1; return x; }); });
    JETONS = Object.keys(noms);
    var balise = document.createElement('style');
    balise.id = 'jetons-site';
    balise.textContent = regles.join('\n');
    document.head.appendChild(balise);
  })();

  // ── Routeur ──────────────────────────────────────────────────────────────
  var routes = [], positions = {}, ancreEnAttente = null, premierRendu = true;
  var affiche = null;     // l'écran affiché
  var crans = [];         // les écrans visités, dans l'ordre : sert au bouton retour
  function cheminCourant() { return affiche; }
  var ONGLETS = [
    { route: '#/', icone: 'accueil', libelle: 'Accueil' },
    { route: '#/outils', icone: 'outils', libelle: 'Outils' },
    { route: '#/offres', icone: 'offres', libelle: 'Offres' },
    { route: '#/ressources', icone: 'ressources', libelle: 'Ressources' },
    { route: '#/contact', icone: 'contact', libelle: 'Contact' }
  ];
  var RACINES = ONGLETS.map(function (o) { return o.route; });

  TU.route = function (modele, vue, options) {
    var noms = [];
    var motif = new RegExp('^' + modele.replace(/:[\w]+/g, function (nom) { noms.push(nom.slice(1)); return '([^/]+)'; }) + '$');
    routes.push({ motif: motif, noms: noms, vue: vue, options: options || {} });
  };
  function resoudre(hash) {
    var s = String(hash || '').replace(/^#/, '');
    if (s.charAt(0) !== '/') s = '/' + s.replace(/^\/+/, '');
    s = s.split('?')[0];
    for (var k = 0; k < routes.length; k++) {
      var m = routes[k].motif.exec(s);
      if (!m) continue;
      var params = {};
      routes[k].noms.forEach(function (n, j) { try { params[n] = decodeURIComponent(m[j + 1]); } catch (e) { params[n] = m[j + 1]; } });
      // Une page du site reprise par un écran de l'appli s'ouvre sur cet écran.
      if (s.indexOf('/p/') === 0 && NATIVES[params.page]) return resoudre(NATIVES[params.page]);
      return { chemin: '#' + s, params: params, def: routes[k] };
    }
    return null;
  }
  // Écrans qui ont besoin des pages de lecture du site (leur fichier arrive après le premier affichage).
  function attendPages(chemin) {
    return chemin.indexOf('#/p/') === 0 || chemin === '#/ressources';
  }
  TU.allerAncre = function (ancre) {
    var cible = (TU.lecteur && TU.lecteur.chercher(ancre)) || document.getElementById(ancre);
    if (!cible) return false;
    cible.scrollIntoView({ block: 'start', behavior: premierRendu ? 'auto' : 'smooth' });
    return true;
  };
  TU.aller = function (chemin, ancre) {
    var cible = chemin.charAt(0) === '#' ? chemin : '#' + chemin;
    var resolution = resoudre(cible);
    if (!resolution) { cible = '#/'; resolution = resoudre(cible); }
    if (resolution.chemin === cheminCourant()) {
      if (ancre) { TU.allerAncre(ancre); return; }
      rendre(true);
      return;
    }
    ancreEnAttente = ancre || null;
    if (cible === (location.hash || '#/')) rendre(); else location.hash = cible;
  };
  TU.cheminCourant = cheminCourant;
  // Un écran existe-t-il à cette adresse ? (sert aux contrôles : aucun lien ne doit pointer dans le vide.)
  TU.connait = function (chemin) { return !!resoudre(chemin.charAt(0) === '#' ? chemin : '#' + chemin); };
  TU.estRacine = function (chemin) { return RACINES.indexOf(chemin) >= 0; };
  TU.retour = function () {
    // Un cran en arrière dans l'appli, sinon l'écran d'entrée de la section.
    if (crans.length > 1) { history.back(); return; }
    var c = cheminCourant(), onglet = ONGLETS.filter(function (o) { return c === o.route || c.indexOf(o.route + '/') === 0; })[0];
    TU.aller(onglet ? onglet.route : '#/');
  };

  function rendre(force) {
    var r = resoudre(location.hash);
    if (!r) { location.hash = '#/'; return; }
    // Les pages de lecture arrivent dans un second fichier, demandé après le premier affichage.
    // Deux écrans en ont besoin : la lecture d'une page, et l'écran Ressources (qui en donne les titres).
    // Si on y arrive avant que le fichier soit là : message d'attente, puis affichage dès qu'il est arrivé.
    if (attendPages(r.chemin) && !window.TU_PAGES) {
      $('#contenu').innerHTML = '<div class="carte"><p class="texte" role="status">Chargement…</p></div>';
      // Si le fichier n'arrive pas, l'échec a déjà affiché ce qu'il faut : on ne redemande rien ici,
      // sous peine de réessayer en boucle tant que le réseau manque.
      TU.chargerPages().then(function () { if (window.TU_PAGES) rendre(); });
      return;
    }
    // Seul compte l'écran réellement affiché : l'adresse peut être atteinte par un lien, par le
    // bouton retour ou par le bouton du navigateur, il faut l'afficher dans les trois cas.
    if (!force && r.chemin === affiche) return;
    if (affiche && r.chemin !== affiche) {
      positions[affiche] = window.scrollY;
      if (TU.quitterEcran) TU.quitterEcran(affiche);
    }
    affiche = r.chemin;
    $('#barre').style.setProperty('--progression', 0);

    var contenu = $('#contenu');
    // Au tout premier affichage de l'accueil, l'accroche est déjà dans la page : elle vient du HTML
    // d'entrée. On la garde en place — l'écran n'ajoute que ce qui manque — plutôt que de tout effacer
    // pour en afficher une copie : ce qui est à l'écran ne bouge pas.
    var entree = (premierRendu && r.chemin === '#/' && contenu.querySelector('section.heros')) || null;
    if (entree) {
      Array.prototype.slice.call(contenu.childNodes).forEach(function (n) { if (n !== entree) contenu.removeChild(n); });
    } else {
      contenu.innerHTML = '';
    }
    var sortie = r.def.vue(contenu, r.params, { entree: entree }) || {};
    // Apparition en fondu de chaque nouvel écran. Deux exceptions : le tout premier affichage — l'écran
    // d'entrée de l'accueil est déjà là, le faire disparaître puis réapparaître clignerait — et les
    // écrans qui s'appuient sur le précédent (question suivante d'un diagnostic, par exemple).
    if (!premierRendu && !sortie.conserveEcran) {
      contenu.classList.remove('ecran');
      // Le fondu redémarre deux images plus tard : pas besoin de forcer un calcul de mise en page.
      window.requestAnimationFrame(function () { window.requestAnimationFrame(function () { contenu.classList.add('ecran'); }); });
    }
    contenu.classList.toggle('large', !!(r.def.options.large || sortie.large));

    var racine = TU.estRacine(r.chemin);
    var retour = $('#retour'), marque = $('#marque'), titre = $('#barre-titre'), action = $('#barre-action');
    retour.hidden = racine;
    marque.hidden = !racine;
    titre.hidden = racine;
    titre.textContent = racine ? '' : (sortie.titre || r.def.options.titre || '');
    action.hidden = !sortie.action;
    action.innerHTML = sortie.action ? sortie.action.html : '';
    if (sortie.action) action.setAttribute('aria-label', sortie.action.libelle || '');
    action.onclick = sortie.action ? function (e) { e.preventDefault(); sortie.action.faire(); } : null;

    // Onglet à mettre en avant : celui choisi par l'écran, sinon celui de l'écran d'entrée de sa section.
    var ongletActif = sortie.onglet || r.def.options.onglet || (RACINES.indexOf(r.chemin) >= 0 ? r.chemin : null);
    var n = compterResultats();
    ONGLETS.forEach(function (o) {
      var b = $('[data-onglet="' + o.route + '"]');
      if (!b) return;
      b.classList.toggle('actif', ongletActif === o.route);
      if (ongletActif === o.route) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      if (o.route === '#/outils') {
        var p = $('.pastille', b);
        if (n > 0) { if (p) p.textContent = n; else b.insertAdjacentHTML('beforeend', '<span class="pastille" aria-label="' + n + ' résultats enregistrés">' + n + '</span>'); }
        else if (p) p.remove();
      }
    });

    document.title = (racine ? '' : (sortie.titre || r.def.options.titre || '') + ' — ') + 'Think\'UP';
    fermerMenu();

    requestAnimationFrame(function () {
      var ancre = ancreEnAttente; ancreEnAttente = null;
      if (ancre) { if (!TU.allerAncre(ancre)) window.scrollTo(0, 0); return; }
      window.scrollTo(0, positions[r.chemin] && !force ? positions[r.chemin] : 0);
    });
    if (!premierRendu) contenu.focus({ preventScroll: true });
    premierRendu = false;
    // À partir d'ici un écran de l'appli est affiché : en cas d'incident, on peut le remplacer par un
    // message (voir app.js). Avant, on ne touche pas à l'écran d'entrée.
    TU.coquePrete = true;
    TU.ecranCourant = { chemin: r.chemin, sortie: sortie, element: contenu };
    if (sortie.apres) sortie.apres(contenu);
  }
  TU.rendre = rendre;

  // Le nombre de résultats enregistrés nourrit la pastille de l'onglet Outils.
  function compterResultats() {
    return (TU.lire(TU.CLES.iceberg, []).length + TU.lire(TU.CLES.iaact, []).length + TU.lire(TU.CLES.rgpd, []).length);
  }
  TU.compterResultats = compterResultats;

  // ── Liens : un clic sur un lien du site est suivi dans l'appli ───────────
  function suivreClic(e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    var route = a.getAttribute('data-route'), ancre = a.getAttribute('data-ancre');
    if (!route && !ancre) return;
    e.preventDefault();
    if (route) TU.aller(route, ancre); else TU.allerAncre(ancre);
  }
  TU.suivreClic = suivreClic;

  // ── Coque ────────────────────────────────────────────────────────────────
  function construireCoque() {
    // La coque est en dur dans index.html : barre supérieure, boutons, icônes et onglets s'affichent
    // sans attendre les scripts. Le nom y est en toutes lettres — « Think'UP », le « UP » dans la
    // couleur d'accent — car le logotype dessiné du site est illisible à la taille d'une barre.
    // Par prudence seulement : si les onglets venaient à manquer, on les remet.
    if (!$('#rail .onglet')) {
      $('#rail').innerHTML = '<div class="onglets-marque" aria-hidden="true">Think\'<span>UP</span></div>' +
        ONGLETS.map(function (o) {
          return '<a class="onglet" href="' + o.route + '" data-onglet="' + o.route + '">' + ic(o.icone) + '<span>' + o.libelle + '</span></a>';
        }).join('');
    }
    if (!$('#retour').firstElementChild) $('#retour').innerHTML = ic('retour');
    if (!$('#menu-bouton').firstElementChild) $('#menu-bouton').innerHTML = ic('menu');
    $('#retour').addEventListener('click', TU.retour);
    $('#menu-bouton').addEventListener('click', function (e) { e.stopPropagation(); if (menu) fermerMenu(); else ouvrirMenu(); });
    document.addEventListener('click', suivreClic);
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    // Barre de lecture : avancement dans une page longue.
    window.addEventListener('scroll', function () {
      if (!TU.ecranCourant || !TU.ecranCourant.sortie.lecture) return;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      $('#barre').style.setProperty('--progression', max > 0 ? Math.min(1, window.scrollY / max) : 0);
    }, { passive: true });
    TU.theme.appliquer(TU.theme.mode());
  }
  TU.construireCoque = construireCoque;
  TU.demarrer = function () {
    construireCoque();
    window.addEventListener('hashchange', function () {
      // Retrouver l'écran visité juste avant = un retour en arrière : on retire le dernier cran.
      // Sinon l'écran est noté comme visité (sans doublon).
      var r = resoudre(location.hash);
      if (r && crans.length > 1 && crans[crans.length - 2] === r.chemin) crans.pop();
      else if (r && crans[crans.length - 1] !== r.chemin) crans.push(r.chemin);
      rendre();
    });
    rendre();
    // Une fois le premier écran affiché, et quand le navigateur n'a plus rien d'urgent à faire,
    // on rapatrie les pages de lecture : elles seront là à la première ouverture — et hors ligne.
    var apresAffichage = function () { setTimeout(function () { TU.chargerPages(); }, 800); };
    if ('requestIdleCallback' in window) window.requestIdleCallback(apresAffichage, { timeout: 3000 }); else apresAffichage();
  };

  // ── Menu ─────────────────────────────────────────────────────────────────
  var menu = null, calque = null;
  function fermerMenu() {
    if (!menu) return;
    menu.remove(); calque.remove();
    menu = calque = null;
    document.removeEventListener('keydown', surToucheMenu);
    var b = $('#menu-bouton');
    if (b) b.setAttribute('aria-expanded', 'false');
  }
  function surToucheMenu(e) { if (e.key === 'Escape') { fermerMenu(); $('#menu-bouton').focus(); } }
  function ouvrirMenu() {
    var mode = TU.theme.mode();
    var choix = function (libelle, valeur, icone) {
      return '<button type="button" role="menuitemradio" aria-checked="' + (mode === valeur) + '" class="menu-item' + (mode === valeur ? ' actif' : '') + '" data-theme="' + valeur + '">' + ic(icone) + '<span>' + libelle + '</span></button>';
    };
    menu = document.createElement('div');
    menu.className = 'menu'; menu.id = 'menu'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Options de l\'application');
    menu.innerHTML =
      '<div class="menu-titre">Affichage</div>' +
      choix('Thème clair', 'light', 'soleil') + choix('Thème sombre', 'dark', 'lune') + choix('Suivre le réglage de l\'appareil', 'auto', 'ecran') +
      '<div class="menu-separateur"></div><div class="menu-titre">Application</div>' +
      '<button type="button" role="menuitem" class="menu-item" data-installer>' + ic('telecharger') + '<span>Installer l\'application</span></button>' +
      '<button type="button" role="menuitem" class="menu-item" data-partager>' + ic('partager') + '<span>Partager l\'application</span></button>' +
      '<a class="menu-item" role="menuitem" href="' + esc(D.site) + '/" target="_blank" rel="noopener">' + ic('externe') + '<span>Le site think-up.fr</span></a>' +
      '<div class="menu-separateur"></div><div class="menu-titre">Informations</div>' +
      '<a class="menu-item" role="menuitem" href="#/p/mentions-legales">' + ic('document') + '<span>Mentions légales</span></a>' +
      '<a class="menu-item" role="menuitem" href="#/p/politique-confidentialite">' + ic('donnees') + '<span>Politique de confidentialité</span></a>' +
      '<a class="menu-item" role="menuitem" href="#/p/cgv">' + ic('document') + '<span>Conditions générales de vente</span></a>' +
      '<p class="menu-note">Contenu du site mis à jour le ' + fmtDate(dateContenu()) + '. Aucune mesure d\'audience dans cette application.</p>';
    calque = document.createElement('div');
    calque.className = 'calque';
    calque.addEventListener('click', fermerMenu);
    document.body.appendChild(calque);
    document.body.appendChild(menu);
    menu.addEventListener('click', function (e) {
      var t = e.target.closest('[data-theme]');
      if (t) {
        var sombre = TU.theme.appliquer(t.getAttribute('data-theme'));
        TU.toast(sombre ? 'Thème sombre activé.' : 'Thème clair activé.');
        fermerMenu();
        return;
      }
      if (e.target.closest('[data-installer]')) { fermerMenu(); TU.installationDemander(); return; }
      if (e.target.closest('[data-partager]')) { fermerMenu(); TU.partager('Think\'UP — conseil en IA pour dirigeants', 'L\'application Think\'UP : diagnostic, offres et ressources, utilisable hors ligne.', TU.urlPublique()); return; }
      if (e.target.closest('a')) fermerMenu();
    });
    document.addEventListener('keydown', surToucheMenu);
    $('#menu-bouton').setAttribute('aria-expanded', 'true');
  }
  TU.fermerMenu = fermerMenu;

  // ── Installation sur l'appareil ──────────────────────────────────────────
  var evenementInstallation = null;
  TU.installationPossible = function () { return !!evenementInstallation; };
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    evenementInstallation = e;
    TU.installationProposee = true;
    var b = $('#bandeau-installation');
    if (b && TU.ecranCourant && TU.ecranCourant.chemin === '#/') TU.rendre(true);
  });
  TU.installationDemander = function () {
    var surIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (evenementInstallation) {
      var e = evenementInstallation;
      evenementInstallation = null;
      e.prompt();
      return e.userChoice.then(function () { var b = $('#bandeau-installation'); if (b) b.remove(); });
    }
    if (surIOS) TU.toast('Sur iPhone et iPad : dans Safari, bouton Partager, puis « Sur l\'écran d\'accueil ».');
    else TU.toast(TU.enStandalone() ? 'L\'application est déjà installée sur cet appareil.' : 'L\'installation est proposée par le navigateur dans son menu, après une ou deux visites.');
  };

  // ── Message temporaire ───────────────────────────────────────────────────
  var minuteurToast = null;
  TU.toast = function (message, action) {
    var t = $('#toast');
    if (!t) return;
    if (minuteurToast) { clearTimeout(minuteurToast); minuteurToast = null; }
    if (!message) { t.hidden = true; t.innerHTML = ''; return; }
    t.innerHTML = '<span>' + message + '</span>';
    if (action) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = action.libelle;
      b.addEventListener('click', function () { TU.toast(); action.faire(); });
      t.appendChild(b);
    }
    t.hidden = false;
    if (!action) minuteurToast = setTimeout(function () { t.hidden = true; }, 4200);
  };

  // ── Actions utiles ───────────────────────────────────────────────────────
  // Destruction en deux temps : le premier clic arme le bouton, le second exécute.
  TU.confirmer = function (bouton, libelleConfirmation, action) {
    bouton.addEventListener('click', function () {
      if (bouton.hasAttribute('data-arme')) {
        bouton.removeAttribute('data-arme');
        bouton.textContent = bouton.dataset.libelle;
        action();
        return;
      }
      bouton.dataset.libelle = bouton.textContent;
      bouton.setAttribute('data-arme', '');
      bouton.textContent = libelleConfirmation;
      setTimeout(function () {
        if (!bouton.hasAttribute('data-arme')) return;
        bouton.removeAttribute('data-arme');
        bouton.textContent = bouton.dataset.libelle;
      }, 4000);
    });
  };

  function copierPressePapiers(valeur) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(valeur).then(function () { return true; }, function () { return false; });
    }
    return Promise.resolve(false);
  }
  TU.copier = copierPressePapiers;

  TU.partager = function (titre, texte, url, fichier) {
    var donnees = { title: titre, text: texte, url: url };
    if (fichier && navigator.canShare && navigator.canShare({ files: [fichier] })) donnees = { files: [fichier], title: titre, text: texte };
    if (navigator.share) return navigator.share(donnees).catch(function () { });
    return copierPressePapiers(texte + (url ? '\n' + url : '')).then(function (ok) {
      TU.toast(ok ? 'Texte et lien copiés dans le presse-papiers.' : 'Copie impossible : sélectionnez le texte et copiez-le.');
    });
  };

  TU.telecharger = function (nom, contenu, type) {
    var blob = new Blob([contenu], { type: type || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = nom; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  };

  // Impression (ou « Enregistrer en PDF ») d'un document préparé : seules les imprimantes voient cette zone.
  TU.imprimer = function (titre, sousTitre, corps, pied) {
    var z = $('#impression');
    z.innerHTML = '<h1>' + esc(titre) + '</h1><p class="impression-meta">' + esc(sousTitre || '') + '</p>' + corps +
      '<p class="impression-pied">' + esc(pied || '') + '</p>';
    var fin = function () {
      document.body.classList.remove('impression-en-cours');
      z.innerHTML = '';
      window.removeEventListener('afterprint', fin);
    };
    document.body.classList.add('impression-en-cours');
    window.addEventListener('afterprint', fin);
    setTimeout(fin, 120000);     // filet de sécurité : certains navigateurs n'émettent pas afterprint
    window.print();
  };

  // Envoi d'un formulaire au script du site (même serveur que l'appli une fois en ligne).
  TU.envoyer = function (champs) {
    var corps = new URLSearchParams();
    Object.keys(champs).forEach(function (k) { corps.append(k, champs[k]); });
    return fetch(D.site + '/envoi-contact.php', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: corps.toString() })
      .then(function (res) {
        if (!res.ok || res.redirected) throw new Error('HTTP ' + res.status);
        return res;
      });
  };
})(window.TU);
