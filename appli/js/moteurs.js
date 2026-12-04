/* Think'UP — moteurs de calcul des outils.
 *
 * Ce fichier ne contient aucune règle métier écrite à la main pour l'Indice Iceberg, le
 * diagnostic IA Act et le diagnostic RGPD : le barème, l'enchaînement des questions et la
 * qualification sont le code du site lui-même, extrait par outils/synchroniser.mjs et
 * exécuté ici tel quel. L'appli ne fait donc jamais dire autre chose que le site.
 *
 * Ici : on exécute ce code et on range le résultat en forme pour l'affichage.
 * Aucun accès au document : le fichier est testable hors navigateur. */
window.TU = window.TU || {};
window.TU.moteurs = (function () {
  'use strict';

  var D = window.TU_DONNEES;
  var I = D.iceberg;

  // ── Indice Iceberg ────────────────────────────────────────────────────────

  var formats = new Function(I.FORMATS_SRC + '\n;return { fmt: fmt, fmtK: fmtK };')();
  var fmt = formats.fmt, fmtK = formats.fmtK;
  // Le code du site lit ces deux constantes comme des variables globales.
  var calculerBrut = new Function('var answers = null;\nvar HOURLY = ' + Number(I.HOURLY) + ', HOURS_YEAR = ' + Number(I.HOURS_YEAR) + ';\n' + I.CALCUL_SRC +
    '\n;return function (reponses) { answers = reponses; return compute(); };')();

  /* Équivaut à showResult() sur le site : mêmes calculs, mêmes libellés. La vue se contente
     de les afficher. `reponses` : index de l'option choisie pour chacune des 8 questions. */
  function resultatIceberg(reponses) {
    var r = calculerBrut(reponses);
    var cles = Object.keys(I.DIMS);
    var loH = Math.round(r.hours * .15), hiH = Math.round(r.hours * .30);
    var loE = loH * I.HOURLY, hiE = hiH * I.HOURLY;
    var loJ = Math.round(loH / 7), hiJ = Math.round(hiH / 7);
    var pr = I.PRIO[r.weakest];
    var ordre = cles.slice().sort(function (a, b) {
      return (r.dimScore[a] - r.dimScore[b]) || (I.DIMS[b].weight - I.DIMS[a].weight);
    }).slice(0, 3);
    var seuil = fmtK(loE * I.RAMP) + ' €';

    return {
      score: r.global,
      dims: r.dimScore,
      faible: r.weakest,
      palier: r.palier,
      heures: r.hours,
      partImmergee: Math.round(r.inv * 100),
      effectifLibelle: r.effLbl,
      bas: loH, haut: hiH, eurosBas: loE, eurosHaut: hiE, joursBas: loJ, joursHaut: hiJ,
      seuil: seuil,
      potentiel: '<b>Potentiel récupérable estimé</b> (une partie seulement de ce temps est automatisable, ~15 à 30%) :<br>' +
        fmtK(loH) + ' à ' + fmtK(hiH) + ' h/an, soit de l\'ordre de <b>' + fmtK(loE) + ' € à ' + fmtK(hiE) + ' €</b> par an.',
      palierEtape: 'Étape clé : ' + r.palier.etape,
      barres: cles.map(function (d) {
        return { id: d, libelle: I.DIMS[d].label, faible: d === r.weakest, valeur: r.dimScore[d] };
      }),
      prio: { etape: pr.etape, etiquette: 'Étape Index Iceberg : ' + pr.etape, titre: pr.title, texte: pr.txt },
      amorce: 'Sur la base de votre effectif (' + r.effLbl + ' salariés) et de votre estimation du temps invisible, ' +
        'Think\'UP situe un gisement de l\'ordre de <strong>' + fmtK(loJ) + ' à ' + fmtK(hiJ) + ' jours-homme par an</strong> ' +
        'potentiellement récupérables sur les tâches invisibles — à confirmer et chiffrer précisément lors du diagnostic.',
      feuille: ordre.map(function (d, i) {
        var p = I.PRIO[d];
        return { num: '0' + (i + 1), etape: p.etape, titre: p.title, texte: i === 0 ? 'Votre priorité n°1, détaillée ci-dessus.' : p.txt };
      }),
      seuilLecture: "Lecture : un chantier facturé jusqu'à <strong>" + seuil + "</strong> se rembourse en moins de douze mois. " +
        'Le calcul retient délibérément les hypothèses les plus basses : la borne inférieure du potentiel récupérable ci-dessus (' + fmtK(loE) + ' €/an), ' +
        'minorée de moitié pour tenir compte de la montée en charge la première année. ' +
        "Au-delà de ce budget, le retour dépasse l'année. C'est un repère pour cadrer une enveloppe, pas un engagement de résultat.",
      // Ce qui part vers Think'UP si la personne demande sa restitution (formulaire avec consentement).
      formulaire: {
        effectif: r.effLbl + ' salariés',
        stade: 'Palier ' + r.palier.name + ' — score ' + r.global + '/100',
        contexte:
          'AUTO-DIAGNOSTIC INDICE ICEBERG\n' +
          'Score global : ' + r.global + '/100 — Profil : ' + r.palier.name + ' (étape ' + r.palier.etape + ')\n' +
          'Scores par levier : ' + cles.map(function (d) { return I.DIMS[d].label + ' ' + r.dimScore[d]; }).join(' · ') + '\n' +
          'Priorité n°1 : ' + pr.title + ' (étape ' + pr.etape + ')\n' +
          'Temps invisible estimé : ' + fmt(r.hours) + ' h/an — gisement récupérable ~' + fmtK(loJ) + ' à ' + fmtK(hiJ) + ' jours-homme/an.\n' +
          'Feuille de route : ' + ordre.map(function (d, i) { return (i + 1) + '. ' + I.PRIO[d].title; }).join(' · ') + '\n' +
          'Seuil de rentabilité à 12 mois : ' + seuil + ' de budget chantier.'
      }
    };
  }

  // ── Diagnostics IA Act et RGPD ────────────────────────────────────────────

  /* Le code du site écrit son résultat dans `app.innerHTML` et branche un bouton « save ».
     On lui fourit les mêmes objets, en inertes : on récupère le HTML, on ne déclenche rien. */
  function executerResultat(outil) {
    return new Function(outil.COMMUN_SRC + '\n;' +
      'var app = { innerHTML: "" }, prog = { style: {} }, step = {}, back = {};\n' +
      'var bouton = { addEventListener: function () {} };\n' +
      'var document = { getElementById: function (id) { return id === "save" ? bouton : (id === "reg" ? { scrollIntoView: function () {} } : null); } };\n' +
      'var state = {};\n' + outil.RESULTAT_SRC +
      '\n;return function (etat) { state = etat; app.innerHTML = ""; result(); return app.innerHTML; };')();
  }

  var executerIaAct = executerResultat(D.iaact);
  var executerRgpd = executerResultat(D.rgpd);

  function dansLeVerdict(html) {
    var m = /<div class="c-verdict ([\w-]+)">\s*<div class="c-verdict-k">([\s\S]*?)<\/div>\s*<h3>([\s\S]*?)<\/h3>\s*<p>([\s\S]*?)<\/p><\/div>/.exec(html);
    if (!m) throw new Error('Verdict introuvable dans le résultat : la mise en forme de l\'outil a changé sur le site. Relancez la synchronisation, puis faites réviser moteurs.js.');
    return { cls: m[1], niveau: m[2], nom: m[3].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"'), texte: m[4] };
  }

  // Retrouve dans le HTML produit par le site les listes de points et les libellés de l'écran de résultat.
  function analyserHtml(html) {
    var listes = [], m;
    var reUl = /<ul class="c-obl">([\s\S]*?)<\/ul>/g;
    while ((m = reUl.exec(html))) {
      var items = [], x;
      var reLi = /<li(?: class="([\w-]+)")?><b>([\s\S]*?)<\/b><span class="ref">([\s\S]*?)<\/span><\/li>/g;
      while ((x = reLi.exec(m[1]))) items.push({ cls: x[1] || '', t: x[2], r: x[3] });
      listes.push(items);
    }
    var titres = [], reH3 = /<h3[^>]*>([\s\S]*?)<\/h3>/g;
    reH3.exec(html);                                   // le premier titre est le nom donné par la personne
    while ((m = reH3.exec(html))) titres.push(m[1].replace(/<[^>]+>/g, ''));
    var sauver = /<button type="button" class="btn btn-primary" id="save">([\s\S]*?)<\/button>/.exec(html);
    var contact = /<a class="btn btn-quiet" href="([^"]+)">([\s\S]*?)<\/a>/.exec(html);
    return {
      listes: listes, titres: titres,
      sauver: sauver ? sauver[1] : '',
      contact: contact ? { href: contact[1], libelle: contact[2].replace(/<[^>]+>/g, '') } : null
    };
  }

  /* `etat` : réponses de la personne, clef = étape, valeur = option choisie.
     Renvoie { cls, niveau, nom, texte, obl: [{ t, r, cls }], titres, sauver, contact }. */
  function resultatIaAct(etat) {
    var html = executerIaAct(etat);
    var a = analyserHtml(html);
    if (a.listes.length !== 1) throw new Error('Liste d\'obligations introuvable : la mise en forme de l\'outil IA Act a changé sur le site.');
    var v = dansLeVerdict(html);
    return { cls: v.cls, niveau: v.niveau, nom: v.nom, texte: v.texte, obl: a.listes[0], titres: a.titres, sauver: a.sauver, contact: a.contact };
  }

  /* Renvoie { cls, niveau, nom, texte, alertes: [{ t, r, cls }], actions: [{ t, r }], titres, sauver, contact }. */
  function resultatRgpd(etat) {
    var html = executerRgpd(etat);
    var a = analyserHtml(html);
    if (a.listes.length < 1 || a.listes.length > 2) throw new Error('Listes introuvables : la mise en forme de l\'outil RGPD a changé sur le site.');
    var v = dansLeVerdict(html);
    return {
      cls: v.cls, niveau: v.niveau, nom: v.nom, texte: v.texte,
      alertes: a.listes.length === 2 ? a.listes[0] : [], actions: a.listes[a.listes.length - 1],
      titres: a.titres, sauver: a.sauver, contact: a.contact
    };
  }

  // ── Décompte d'échéances IA Act ───────────────────────────────────────────
  /* Le code de la page écrit ses cartes dans deux éléments ; on lui fourit les siens. */
  var decompteBrut = (function () {
    var sorties = { cnt: { innerHTML: '' }, asof: { innerHTML: '' } };
    new Function('document', D.iaact.COMPTEUR_SRC)({ getElementById: function (id) { return sorties[id] || null; } });
    var cartes = [], m, re = /<div class="c-count-card"><div class="c-count-n([^"]*)">([^<]*)<\/div><div class="c-count-d">([^<]*)<\/div><div class="c-count-l">([^<]*)<\/div><\/div>/g;
    while ((m = re.exec(sorties.cnt.innerHTML))) cartes.push({ passe: /past/.test(m[1]), n: m[2], date: m[3], libelle: m[4] });
    return { cartes: cartes, etat: sorties.asof.innerHTML };
  })();

  // ── Simulateur de retour ──────────────────────────────────────────────────
  // Méthode de l'article « Comment calculer le ROI de l'IA avant d'investir » :
  // volume annuel = fréquence × durée × personnes × semaines ; gain = heures libérées × coût chargé ;
  // retour année 1 = (gain − mise en place − maintenance) / (mise en place + maintenance) ;
  // retour année 2 = (gain − maintenance) / maintenance.

  var EXEMPLE = { heures: 3, personnes: 5, semaines: 48, taux: 70, cout: 35, miseEnPlace: 8000, maintenance: 1800, supervision: 0 };

  function calculerRoi(e) {
    var n = function (v, def) { var x = Number(v); return isFinite(x) ? x : def; };
    var heures = Math.max(0, n(e.heures, 0)), personnes = Math.max(0, n(e.personnes, 0)), semaines = Math.min(366, Math.max(0, n(e.semaines, 0)));
    var taux = Math.min(100, Math.max(0, n(e.taux, 0))), supervision = Math.min(100, Math.max(0, n(e.supervision, 0)));
    var cout = Math.max(0, n(e.cout, 0)), miseEnPlace = Math.max(0, n(e.miseEnPlace, 0)), maintenance = Math.max(0, n(e.maintenance, 0));
    var volume = heures * personnes * semaines;
    var liberees = volume * taux / 100;
    var nettes = liberees * (1 - supervision / 100);
    var gain = nettes * cout;
    var cout1 = miseEnPlace + maintenance;
    return {
      volume: volume,
      liberees: liberees,
      nettes: nettes,
      gain: gain,
      coutAnnee1: cout1,
      // Un retour sans dénominateur n'a pas de sens : on le laisse vide plutôt que d'afficher l'infini.
      roi1: cout1 > 0 ? (gain - cout1) / cout1 : null,
      roi2: maintenance > 0 ? (gain - maintenance) / maintenance : null,
      // Durée pour que le gain cumulé rembourse la dépense de la première année, gain supposé linéaire.
      remboursementMois: gain > 0 ? Math.min(999, Math.round(cout1 / (gain / 12) * 10) / 10) : null
    };
  }

  return {
    fmt: fmt,
    fmtK: fmtK,
    iceberg: { calculer: calculerBrut, resultat: resultatIceberg },
    iaact: { resultat: resultatIaAct, decompte: function () { return decompteBrut; } },
    rgpd: { resultat: resultatRgpd },
    roi: { EXEMPLE: EXEMPLE, calculer: calculerRoi }
  };
})();
