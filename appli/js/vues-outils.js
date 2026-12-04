/* Think'UP — écrans des outils : Indice Iceberg, simulateur de retour, diagnostics IA Act et RGPD,
   et « Mes résultats ».
   Les calculs viennent de moteurs.js (le code même du site) ; les textes sont lus dans les pages
   du site. Ce fichier ne fait que les afficher et gérer les interactions. */
window.TU = window.TU || {};
window.TU.vues = window.TU.vues || {};
(function (TU) {
  'use strict';

  var D = TU.D, M = TU.moteurs;
  var esc = TU.esc, ic = TU.ic, texte = TU.texte, dedans = TU.dedans, $ = TU.$, $$ = TU.$$;
  var bouton = TU.boutonDe, relier = TU.relier, retirer = TU.retirer;
  function animerNombre(node, cible, duree) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { node.textContent = TU.nombre(cible); return; }
    var t0 = null;
    function pas(ts) {
      if (t0 === null) t0 = ts;
      var p = Math.min((ts - t0) / duree, 1);
      node.textContent = TU.nombre(Math.round(cible * (1 - Math.pow(1 - p, 3))));
      if (p < 1) requestAnimationFrame(pas);
    }
    requestAnimationFrame(pas);
  }
  // Remplit à l'affichage les barres prévues pour s'animer.
  function remplir(c) {
    requestAnimationFrame(function () {
      $$('[data-largeur]', c).forEach(function (f) { f.style.width = f.getAttribute('data-largeur') + '%'; });
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  //  Indice Iceberg
  // ══════════════════════════════════════════════════════════════════════════

  var NB = D.iceberg.QUESTIONS.length;
  var glacier = { reponses: [], index: 0, ecran: 'intro', resultat: null, attente: false };

  // Tout ce que l'écran affiche comme texte, lu dans la page diagnostic.html du site.
  var textesGlacier = null;
  function lireTextesGlacier() {
    if (textesGlacier) return textesGlacier;
    var d = TU.page('diagnostic'), r = d.querySelector('#d-result'), cap = d.querySelector('#d-capture');
    var champ = function (id) { return { libelle: texte(d.querySelector('label[for="' + id + '"]')), indice: d.querySelector('#' + id).getAttribute('placeholder') || '' }; };
    textesGlacier = {
      etiquette: texte(d.querySelector('.d-pill-lbl')),
      titre: texte(d.querySelector('#d-intro h1')),
      titreHtml: dedans(d.querySelector('#d-intro h1')),
      introduction: dedans(d.querySelector('.d-intro-lead')),
      // La page du site annonce « 7 questions » : elle en pose 8 (la dernière, l'effectif, servant au calcul).
      // On ne reprend pas ce décompte faux.
      points: $$('.d-meta', d).map(function (e) { return TU.sans(e, '.d-check'); }).filter(function (p) { return !/question/i.test(p); }),
      commencer: texte(d.querySelector('#d-start')),
      rassurance: texte(d.querySelector('.d-reassure')),
      legendes: $$('.d-res-h', r).map(texte),
      legendeHeures: dedans(r.querySelector('.d-hero-cap')),
      reserve: dedans(r.querySelector('.d-disclaimer')),
      restitution: {
        titre: texte(cap.querySelector('h3')),
        texte: dedans(cap.querySelector('.d-cap-lead')),
        nom: champ('d-nom'),
        email: champ('d-email'),
        consentement: dedans(cap.querySelector('.d-consent span')),
        envoyer: texte(cap.querySelector('#d-form button[type="submit"]')),
        succes: retirer(dedans(cap.querySelector('#d-cap-success')), '.d-cap-ico')
      },
      appel: TU.lien(d.querySelector('#d-cta')),
      appelNote: texte(d.querySelector('.d-cta-note')),
      partager: texte(d.querySelector('#d-share')).replace('↗', '').trim(),
      refaire: texte(d.querySelector('#d-restart')).replace('↺', '').trim()
    };
    return textesGlacier;
  }

  function recommencerGlacier() { glacier.reponses = []; glacier.index = 0; glacier.attente = false; }
  function enregistrerGlacier() {
    var hist = TU.lire(TU.CLES.iceberg, []);
    hist.push({ d: TU.aujourdhui(), reponses: glacier.reponses.slice(), resultat: glacier.resultat });
    TU.ecrire(TU.CLES.iceberg, hist.slice(-20));
  }
  function lienHistorique() {
    var n = TU.lire(TU.CLES.iceberg, []).length;
    return n ? '<p class="note" style="margin-top:18px"><a class="lien" href="#/resultats">Mes résultats enregistrés (' + n + ')</a></p>' : '';
  }

  function introductionGlacier(c, t) {
    var enCours = glacier.index > 0;
    c.innerHTML =
      '<span class="etiquette">' + esc(t.etiquette) + '</span>' +
      '<h1 class="titre" style="margin-top:14px">' + t.titreHtml.replace(/class="grad-text"/g, 'class="accent"') + '</h1>' +
      '<p class="lede">' + t.introduction + '</p>' +
      '<ul class="garanties">' + t.points.map(function (p) { return '<li>' + ic('coche') + '<span>' + esc(p) + '</span></li>'; }).join('') + '</ul>' +
      '<div class="boutons" style="margin-top:20px">' +
        (enCours
          ? '<button type="button" class="btn btn-primary" data-commencer>Reprendre — question ' + (glacier.index + 1) + ' sur ' + NB + ic('suite') + '</button>' +
            '<button type="button" class="btn btn-quiet" data-recommencer>Recommencer</button>'
          : '<button type="button" class="btn btn-primary" data-commencer>' + esc(t.commencer) + '</button>') +
      '</div>' +
      '<p class="note" style="margin-top:14px">' + esc(t.rassurance) + '</p>' + lienHistorique();
    $('[data-commencer]', c).addEventListener('click', function () { if (!enCours) recommencerGlacier(); glacier.ecran = 'question'; TU.rendre(true); });
    var rc = $('[data-recommencer]', c);
    if (rc) rc.addEventListener('click', function () { recommencerGlacier(); glacier.ecran = 'question'; TU.rendre(true); });
    return { titre: 'Indice Iceberg' };
  }

  function questionGlacier(c) {
    var q = D.iceberg.QUESTIONS[glacier.index];
    var libelle = q.context ? 'Contexte' : D.iceberg.DIMS[q.dim].label;
    c.innerHTML =
      '<div class="carte">' +
        '<div class="progression-en-tete"><span>Question ' + (glacier.index + 1) + ' / ' + NB + '</span><span>' + esc(libelle) + '</span></div>' +
        '<div class="progression"><div class="progression-fill" data-largeur="' + Math.round(glacier.index / NB * 100) + '"></div></div>' +
        '<p class="question">' + esc(q.q) + '</p>' +
        '<div class="options" role="group" aria-label="Réponses possibles">' +
          q.opts.map(function (o, i) {
            return '<button type="button" class="option" data-i="' + i + '" aria-pressed="' + (glacier.reponses[glacier.index] === i) + '">' +
              '<span class="option-marque" aria-hidden="true">' + ic('coche') + '</span>' + esc(o.t) + '</button>';
          }).join('') +
        '</div>' +
        '<div class="questionnaire-pied"><button type="button" class="lien-retour" data-precedent' + (glacier.index === 0 ? ' hidden' : '') + '>' + ic('retour') + 'Précédent</button>' +
          '<span>Cliquez une réponse</span><button type="button" class="lien" data-abandonner>Arrêter</button></div>' +
      '</div>';
    $('.options', c).addEventListener('click', function (e) {
      var b = e.target.closest('.option');
      if (b && !glacier.attente) choisirGlacier(Number(b.getAttribute('data-i')));
    });
    $('[data-precedent]', c).addEventListener('click', function () { if (glacier.index > 0) { glacier.index--; TU.rendre(true); } });
    $('[data-abandonner]', c).addEventListener('click', function () { glacier.ecran = 'intro'; TU.rendre(true); });
    remplir(c);
    return { titre: 'Question ' + (glacier.index + 1) + ' sur ' + NB };
  }

  function choisirGlacier(i) {
    glacier.reponses[glacier.index] = i;
    glacier.attente = true;
    $$('.option', document).forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-i')) === i)); });
    setTimeout(function () {
      glacier.attente = false;
      if (glacier.index < NB - 1) glacier.index++;
      else {
        glacier.ecran = 'resultat';
        glacier.resultat = M.iceberg.resultat(glacier.reponses.slice());
        enregistrerGlacier();
      }
      TU.rendre(true);
    }, 230);
  }

  function resultatGlacier(c, t, r, lecture) {
    var L = t.legendes;
    var actions = lecture
      ? '<div class="boutons"><a class="btn btn-quiet" href="#/resultats">' + ic('retour') + 'Mes résultats</a>' +
        '<a class="btn btn-primary" href="#/outils/iceberg" data-refaire>' + esc(t.refaire) + '</a></div>'
      : '<div class="boutons">' + bouton(t.appel) + '<button type="button" class="btn btn-quiet" data-partager>' + ic('partager') + esc(t.partager) + '</button></div>' +
        '<p class="note" style="margin-top:8px">' + esc(t.appelNote) + '</p>' +
        '<p style="margin-top:16px"><button type="button" class="lien" data-refaire>' + ic('refaire') + esc(t.refaire) + '</button></p>' +
        '<p class="note" id="partage-note" role="status" style="margin-top:10px" hidden></p>';
    var f = t.restitution;

    c.innerHTML =
      '<p class="sourcilla">' + esc(L[0]) + '</p>' +
      '<div class="iceberg-mesure" aria-hidden="true">' +
        '<svg viewBox="0 0 220 240" xmlns="http://www.w3.org/2000/svg">' +
          // La masse : ce qui est sous la ligne d'eau se teinte (le remplissage est découpé dans la forme).
          '<defs><clipPath id="gl-masse"><polygon points="55,100 165,100 200,168 168,214 130,236 110,240 90,236 52,214 20,168"/></clipPath></defs>' +
          '<polygon points="55,100 165,100 200,168 168,214 130,236 110,240 90,236 52,214 20,168" fill="var(--paper-3)"/>' +
          '<polygon points="110,14 165,96 55,96" fill="var(--ember)"/>' +
          '<polygon points="110,14 133,66 110,88 87,66" fill="var(--paper)" opacity=".3"/>' +
          // Le groupe porte le découpage et ne bouge pas ; le rectangle qu'il contient monte avec l'eau.
          // (Le découpage posé sur le rectangle lui-même se déplacerait avec lui.)
          '<g clip-path="url(#gl-masse)"><rect class="iceberg-eau" x="0" y="0" width="220" height="240" fill="var(--accent)"/></g>' +
        '</svg>' +
        '<span class="iceberg-ligne-eau"></span>' +
        '<span class="iceberg-ligne">≈ ' + r.partImmergee + '\u00a0% immergé</span>' +
      '</div>' +
      '<div class="chiffre-hero"><div class="chiffre-hero-n" data-cible="' + r.heures + '">0</div><p class="chiffre-hero-c">' + t.legendeHeures + '</p>' +
        '<div class="carte carte-alt" style="margin-top:16px;text-align:left;font-size:.95rem;line-height:1.6">' + r.potentiel + '</div></div>' +

      '<section class="section"><p class="sourcilla">' + esc(L[1]) + '</p><h2 class="titre-moyen">' + esc(r.palier.name) + '</h2>' +
        '<span class="etiquette">' + esc(r.palierEtape) + '</span><p class="texte" style="margin-top:12px">' + esc(r.palier.txt) + '</p></section>' +

      '<section class="section"><p class="sourcilla">' + esc(L[2]) + '</p><div class="niveaux" style="margin-top:14px">' +
        r.barres.map(function (b) {
          return '<div class="niveau"><span class="niveau-libelle' + (b.faible ? ' faible' : '') + '">' + esc(b.libelle) + (b.faible ? ' · point faible' : '') + '</span>' +
            '<span class="niveau-valeur">' + b.valeur + '</span><div class="niveau-piste"><div class="niveau-remplissage' + (b.faible ? ' faible' : '') + '" data-largeur="' + b.valeur + '"></div></div></div>';
        }).join('') + '</div></section>' +

      '<section class="section"><p class="sourcilla">' + esc(L[3]) + '</p><div class="carte carte-accent" style="margin-top:12px">' +
        '<span class="etiquette">' + esc(r.prio.etiquette) + '</span><h2 class="titre-moyen" style="margin-top:10px">' + esc(r.prio.titre) + '</h2><p class="texte">' + esc(r.prio.texte) + '</p></div></section>' +

      '<section class="section"><p class="sourcilla">' + esc(L[4]) + '</p><div class="carte" style="margin-top:12px"><p class="texte">' + r.amorce + '</p>' +
        '<p class="reserve" style="margin-top:12px">' + t.reserve + '</p></div></section>' +

      '<section class="section"><p class="sourcilla">' + esc(L[5]) + '</p><div class="feuille-route" style="margin-top:12px">' +
        r.feuille.map(function (e, i) {
          return '<div class="feuille-route-item' + (i === 0 ? ' premier' : '') + '"><span class="feuille-route-num">' + e.num + '</span><div>' +
            '<span class="etiquette">Étape ' + esc(e.etape) + '</span><h3 class="feuille-route-titre">' + esc(e.titre) + '</h3><p class="feuille-route-texte">' + esc(e.texte) + '</p></div></div>';
        }).join('') + '</div></section>' +

      '<section class="section"><p class="sourcilla">' + esc(L[6]) + '</p><div class="carte" style="margin-top:12px">' +
        '<div class="chiffre-hero" style="margin:0;text-align:left"><div class="chiffre-hero-n" style="font-size:clamp(2.2rem,10vw,3.2rem)">' + esc(r.seuil) + '</div></div>' +
        '<p class="texte" style="margin-top:10px">' + r.seuilLecture + '</p></div></section>' +

      (lecture ? '<p class="note" style="margin-top:22px">Calculé le ' + TU.fmtDate(lecture) + '.</p>' : '') +

      (lecture ? '' :
        '<section class="section"><div class="carte"><h2 class="titre-moyen">' + esc(f.titre) + '</h2><p class="texte">' + f.texte + '</p>' +
          '<form data-restitution novalidate>' +
            '<p class="erreur-formulaire" role="alert" hidden></p>' +
            '<div class="champ-ligne">' +
              '<div class="champ"><label for="gl-nom">' + esc(f.nom.libelle) + '</label><input id="gl-nom" type="text" placeholder="' + esc(f.nom.indice) + '" required autocomplete="name"></div>' +
              '<div class="champ"><label for="gl-email">' + esc(f.email.libelle) + '</label><input id="gl-email" type="email" placeholder="' + esc(f.email.indice) + '" required autocomplete="email" inputmode="email"></div>' +
            '</div>' +
            '<label class="consentement"><input type="checkbox" required><span>' + relier(f.consentement) + '</span></label>' +
            '<button type="submit" class="btn btn-primary">' + esc(f.envoyer) + '</button>' +
          '</form>' +
          '<div class="carte carte-accent" data-succes hidden><p class="texte" style="margin:0">' + f.succes + '</p></div>' +
        '</div></section>') +

      '<section class="section">' + actions + '</section>';

    var n = $('.chiffre-hero-n[data-cible]', c);
    if (n) animerNombre(n, Number(n.getAttribute('data-cible')), 900);
    // La ligne d'eau monte jusqu'à la part immergée. Une image plus tard : la position de départ
    // (tout hors de l'eau) doit avoir été dessinée une fois pour que le mouvement se voie.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        var part = r.partImmergee;
        if ($('.iceberg-eau', c)) $('.iceberg-eau', c).style.transform = 'translateY(' + (100 - part) + '%)';
        $('.iceberg-ligne-eau', c).style.bottom = part + '%';
        $('.iceberg-ligne', c).style.bottom = part + '%';
      });
    });
    remplir(c);

    var rf = $('[data-refaire]', c);
    if (rf) rf.addEventListener('click', function (e) {
      recommencerGlacier(); glacier.ecran = 'question';
      if (TU.cheminCourant() === '#/outils/iceberg') { e.preventDefault(); TU.rendre(true); }
    });
    var p = $('[data-partager]', c);
    if (p) p.addEventListener('click', function () { partagerGlacier(r, $('#partage-note', c)); });

    var form = $('[data-restitution]', c);
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var erreur = $('.erreur-formulaire', form), nom = $('#gl-nom', form), email = $('#gl-email', form), accord = $('.consentement input', form);
      var boutonEnvoyer = $('button[type="submit"]', form);
      var refuser = function (message, cible) { erreur.innerHTML = message; erreur.hidden = false; if (cible) cible.focus(); };
      if (!nom.value.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) {
        return refuser('Un prénom/nom et un email valide sont nécessaires.', nom.value.trim() ? email : nom);
      }
      if (!accord.checked) return refuser('Merci de cocher la case de consentement pour recevoir votre restitution.', accord);
      boutonEnvoyer.disabled = true; boutonEnvoyer.textContent = 'Envoi en cours…';
      var champs = {
        'bot-field': '', nom: nom.value.trim(), email: email.value.trim(), ack: '1', entreprise: '',
        effectif: r.formulaire.effectif, stade: r.formulaire.stade, contexte: r.formulaire.contexte, diagnostic_consent: '1'
      };
      var pret = navigator.onLine ? TU.envoyer(champs) : Promise.reject(new Error('hors ligne'));
      pret.then(function () {
        form.hidden = true;
        $('[data-succes]', c).hidden = false;
      }).catch(function () {
        var corps = encodeURIComponent(r.formulaire.contexte + '\n\n' + nom.value.trim() + ' — ' + email.value.trim());
        refuser('Une erreur est survenue, ou vous êtes hors ligne. Écrivez directement à <a class="lien" href="mailto:' + esc(TU.coordonnees.email) + '?subject=' + encodeURIComponent('Restitution Indice Iceberg') + '&body=' + corps + '">Patrick</a> : votre résultat est déjà préparé dans le message.');
      }).finally(function () {
        boutonEnvoyer.disabled = false;
        boutonEnvoyer.textContent = f.envoyer;
      });
    });
    return { titre: 'Indice Iceberg' };
  }

  // Carte image 1200 × 630 : le nombre d'heures, sans nom d'entreprise ni score.
  function cartePartage(r) {
    return new Promise(function (resoudre) {
      try {
        var c = document.createElement('canvas');
        c.width = 1200; c.height = 630;
        var g = c.getContext('2d');
        g.fillStyle = '#faf7f3'; g.fillRect(0, 0, 1200, 630);
        g.fillStyle = '#38665f'; g.fillRect(0, 0, 16, 630);
        g.fillStyle = '#c1783f'; g.beginPath(); g.arc(1060, 96, 150, 0, 7); g.fill();
        g.textAlign = 'center';
        g.fillStyle = '#2a241f'; g.font = '600 30px "Segoe UI", Arial, sans-serif'; g.fillText('MON INDICE ICEBERG', 600, 168);
        g.fillStyle = '#38665f'; g.font = '300 200px Georgia, serif'; g.fillText(TU.nombre(r.heures), 600, 392);
        g.fillStyle = '#4a413a'; g.font = '400 38px "Segoe UI", Arial, sans-serif'; g.fillText('heures par an sous la ligne de flottaison', 600, 460);
        g.fillStyle = '#6c6057'; g.font = '400 28px "Segoe UI", Arial, sans-serif'; g.fillText('Du temps invisible, rarement mesuré — combien chez vous ?', 600, 524);
        g.fillStyle = '#38665f'; g.font = '700 30px "Segoe UI", Arial, sans-serif';
        g.fillText(TU.urlPublique().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), 600, 588);
        c.toBlob(function (b) { resoudre(b ? new File([b], 'mon-indice-iceberg.png', { type: 'image/png' }) : null); }, 'image/png');
      } catch (e) { resoudre(null); }
    });
  }

  function partagerGlacier(r, note) {
    var lien = TU.urlPublique() + '#/outils/iceberg';
    var message = "Je viens de calculer combien d'heures mon entreprise passe sur des tâches invisibles, jamais mesurées. " +
      "Le chiffre pique. On se croit tous « carrés »… la ligne de flottaison dit autre chose.\n\n" +
      "Test de 3 min si vous voulez voir le vôtre 👇\n" + lien;
    Promise.all([TU.copier(message), cartePartage(r)]).then(function (res) {
      var texteCopie = res[0], fichier = res[1];
      var dire = function (t) { if (note) { note.textContent = t; note.hidden = false; } else TU.toast(t); };
      var telecharger = function () {
        var u = URL.createObjectURL(fichier), a = document.createElement('a');
        a.href = u; a.download = fichier.name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
      };
      if (!fichier) return dire(texteCopie ? 'Texte LinkedIn copié dans le presse-papiers.' : 'Le partage est indisponible sur ce navigateur.');
      if (navigator.canShare && navigator.canShare({ files: [fichier] })) {
        // La copie a eu lieu pendant le clic ; le partage, lui, peut être refusé : on retombe sur le téléchargement.
        return navigator.share({ files: [fichier], title: 'Mon Indice Iceberg', text: message })
          .then(function () { dire(texteCopie ? 'Image partagée + texte LinkedIn copié dans le presse-papiers.' : 'Image partagée.'); })
          .catch(function () { telecharger(); dire(texteCopie ? "Image téléchargée + texte LinkedIn copié dans le presse-papiers. Il ne reste qu'à publier." : 'Image téléchargée. Vous pouvez la publier sur LinkedIn.'); });
      }
      telecharger();
      dire(texteCopie ? "Image téléchargée + texte LinkedIn copié dans le presse-papiers. Il ne reste qu'à publier." : 'Image téléchargée. Vous pouvez la publier sur LinkedIn.');
    });
  }

  TU.vues.iceberg = function (c, params) {
    var t = lireTextesGlacier();
    if (params && params.lecture) {
      var entree = TU.lire(TU.CLES.iceberg, [])[Number(params.i)];
      if (!entree) { c.innerHTML = '<p class="texte">Ce résultat n\'est plus enregistré.</p><p><a class="lien" href="#/resultats">Retour à mes résultats</a></p>'; return { titre: 'Résultat introuvable' }; }
      return resultatGlacier(c, t, entree.resultat, entree.d);
    }
    if (glacier.ecran === 'intro' || (glacier.ecran === 'resultat' && !glacier.resultat)) return introductionGlacier(c, t);
    // On revient sur l'outil après l'avoir quitté en cours de questionnaire : accueil de l'outil, avec reprise.
    if (glacier.suspendu) { glacier.suspendu = false; return introductionGlacier(c, t); }
    if (glacier.ecran === 'question') return questionGlacier(c);
    return resultatGlacier(c, t, glacier.resultat, false);
  };
  TU.vues.textesGlacier = lireTextesGlacier;   // l'accueil s'en sert pour présenter l'outil

  // Appelé par le routeur quand on quitte un écran pour un autre.
  TU.quitterEcran = function (chemin) {
    if (chemin === '#/outils/iceberg' && glacier.ecran === 'question' && glacier.index > 0) glacier.suspendu = true;
    if (chemin === '#/outils/ia-act' || chemin === '#/outils/rgpd') {
      var st = etatConf(chemin.slice(-5) === 'ia-act' ? 'iaact' : 'rgpd');
      if (st.demarre && st.index !== 'R' && st.index > 0) st.demarre = false;
    }
  };

  // ══════════════════════════════════════════════════════════════════════════
  //  Simulateur de retour (méthode de l'article « Comment calculer le ROI de l'IA avant d'investir »)
  // ══════════════════════════════════════════════════════════════════════════

  var ARTICLE_ROI = 'calculer-roi-ia';

  function lireArticleRoi() {
    var d = TU.page(ARTICLE_ROI), t = { sourcilla: '', titre: texte(d.querySelector('h1')), lede: texte(d.querySelector('.standfirst')), reserve: '', familles: [] };
    t.sourcilla = texte(d.querySelector('.art-head .eyebrow'));
    // La phrase de l'article, privée de son chapeau « Note importante : » et remise en majuscule.
    $$('.prose p', d).forEach(function (p) { var v = texte(p); if (/^Note importante/.test(v)) t.reserve = v.replace(/^Note importante\s*:\s*/, '').replace(/^./, function (x) { return x.toUpperCase(); }); });
    var h2 = d.querySelector('h2[id^="tape-2"]'), n = h2 && h2.nextElementSibling;
    while (n && n.tagName !== 'UL') n = n.nextElementSibling;
    if (n) Array.prototype.forEach.call(n.children, function (li) {
      var m = /^(.*?)\s*:\s*(\d+)\s*[–-]\s*(\d+)\s*%/.exec(texte(li));
      if (m) t.familles.push({ nom: m[1], bas: Number(m[2]), haut: Number(m[3]) });
    });
    return t;
  }

  var saisieRoi = null;
  function vueRoi(c) {
    var art = lireArticleRoi();
    if (!saisieRoi) saisieRoi = Object.assign({}, M.roi.EXEMPLE, TU.lire(TU.CLES.roi, {}));
    var n = function (v) { var x = Number(v); return isFinite(x) ? x : 0; };
    var arrondi = function (v) { return TU.nombre(Math.round(v)); };
    var euros = function (v) { return arrondi(v) + '\u00a0€'; };
    var pourcent = function (v) { return v === null ? '—' : (v < 0 ? '−' : '+') + arrondi(Math.abs(v) * 100) + '\u00a0%'; };

    var champ = function (cle, libelle, unite, indice) {
      return '<div class="champ"><label for="roi-' + cle + '">' + libelle + (unite ? ' <span class="silencieux">(' + unite + ')</span>' : '') + '</label>' +
        '<input id="roi-' + cle + '" data-saisie="' + cle + '" type="number" inputmode="decimal" min="0" step="any" value="' + esc(saisieRoi[cle]) + '"' + (indice ? ' aria-describedby="roi-aide-' + cle + '"' : '') + '>' + (indice ? '<span class="note" id="roi-aide-' + cle + '">' + indice + '</span>' : '') + '</div>';
    };
    c.innerHTML =
      '<p class="sourcilla">' + esc(art.sourcilla) + '</p>' +
      '<h1 class="titre">Simuler le retour d\'un chantier IA</h1>' +
      '<p class="lede">' + esc(art.lede) + '</p>' +
      '<div class="carte" style="margin-top:18px">' +
        '<p class="sourcilla" style="margin-bottom:14px">Le temps consommé aujourd\'hui</p>' +
        '<div class="champ-ligne deux">' + champ('heures', 'Temps mesuré, par personne', 'heures par semaine') + champ('personnes', 'Personnes concernées', 'personnes') + '</div>' +
        champ('semaines', 'Semaines travaillées', 'semaines par an') +
        '<div class="champ"><label for="roi-taux">Part que l\'IA peut réellement prendre en charge <span class="silencieux">(%)</span></label>' +
          '<div class="curseur"><input id="roi-taux" data-saisie="taux" type="range" min="0" max="100" step="5" value="' + n(saisieRoi.taux) + '" aria-describedby="roi-familles">' +
          '<div class="curseur-tete"><span class="note">0\u00a0%</span><output for="roi-taux" style="font-weight:600;color:var(--accent-2)"><span data-sortie="taux">' + n(saisieRoi.taux) + '</span>\u00a0%</output><span class="note">100\u00a0%</span></div></div>' +
          (art.familles.length ? '<details class="reperes"><summary>Repères de l\'article, par famille de tâche</summary>' +
            '<div class="reglette compacte" id="roi-familles">' + art.familles.map(function (f, i) {
              return '<button type="button" data-famille="' + i + '" title="De ' + f.bas + ' à ' + f.haut + '\u00a0% selon l\'article">' + esc(f.nom) + '</button>';
            }).join('') + '</div><p class="note" style="margin-bottom:10px">Taux observés sur le terrain Think\'UP : le bouton retient la borne basse de la fourchette.</p></details>' : '') +
        '</div>' +
        '<div class="champ"><label for="roi-supervision">Temps de contrôle humain à prévoir <span class="silencieux">(%)</span></label>' +
          '<div class="curseur"><input id="roi-supervision" data-saisie="supervision" type="range" min="0" max="100" step="5" value="' + n(saisieRoi.supervision) + '">' +
          '<div class="curseur-tete"><span class="note">0\u00a0%</span><output for="roi-supervision" style="font-weight:600;color:var(--accent-2)"><span data-sortie="supervision">' + n(saisieRoi.supervision) + '</span>\u00a0%</output><span class="note">100\u00a0%</span></div></div>' +
          '<span class="note">Part du temps automatisé passée à superviser, vérifier et corriger. L\'article conseille d\'en prévoir 15 à 25\u00a0%.</span></div>' +
      '</div>' +
      '<div class="carte" style="margin-top:12px">' +
        '<p class="sourcilla" style="margin-bottom:14px">Valorisation et coûts</p>' +
        '<div class="champ-ligne deux">' + champ('cout', 'Coût horaire chargé', '€') + champ('miseEnPlace', 'Mise en place', '€') + '</div>' +
        champ('maintenance', 'Coût annuel récurrent', '€ par an') +
      '</div>' +
      '<section class="section" aria-live="polite">' +
        '<p class="sourcilla" style="margin-bottom:14px">Résultat</p>' +
        '<div class="resultats-grille" data-resultats></div>' +
        '<div class="remboursement" data-remboursement></div>' +
      '</section>' +
      '<p class="reserve" style="margin-top:18px">' + esc(art.reserve) + '</p>' +
      '<p class="note" style="margin-top:10px"><a class="lien" href="#/p/' + ARTICLE_ROI + '">Relire la méthode et l\'exemple complet</a></p>';

    var sortie = $('[data-resultats]', c), remb = $('[data-remboursement]', c);
    function calculer() {
      var r = M.roi.calculer(saisieRoi);
      var vide = r.volume === 0 || r.gain === 0;
      var carte = function (libelle, valeur, sous, accent) {
        return '<div class="resultat-carte' + (accent ? ' accent' : '') + '"><div class="resultat-n">' + valeur + '</div><div class="resultat-l">' + libelle + (sous ? ' · ' + sous : '') + '</div></div>';
      };
      sortie.innerHTML = vide
        ? '<div class="vide" style="grid-column:1 / -1">Renseignez le temps mesuré et le coût horaire pour voir le calcul.</div>'
        : carte('Volume annuel', arrondi(r.volume), 'heures') +
          carte('Heures libérées', arrondi(r.nettes), 'par an') +
          carte('Gain annuel', euros(r.gain), 'approche coût', true) +
          carte('Dépense de la 1ʳᵉ année', euros(r.coutAnnee1), 'mise en place + récurrent') +
          carte('Retour année 1', pourcent(r.roi1), 'gain net sur dépense', true) +
          carte('Retour année 2', pourcent(r.roi2), 'coût récurrent seul', true);
      remb.innerHTML = vide || r.remboursementMois === null
        ? ''
        : '<p class="texte" style="margin:0">Dépense de la première année remboursée en environ <strong>' + M.fmt(r.remboursementMois).replace('.', ',') + '\u00a0mois</strong>, gain supposé régulier.</p>' +
          '<div class="remboursement-piste" style="margin-top:8px" role="img" aria-label="Remboursement en ' + M.fmt(r.remboursementMois).replace('.', ',') + ' mois"><div class="remboursement-remplissage" style="width:' + Math.min(100, r.remboursementMois / 12 * 100) + '%"></div></div>' +
          (r.remboursementMois > 12 ? '<p class="note" style="margin-top:6px">Au-delà de douze mois.</p>' : '');
    }
    c.addEventListener('input', function (e) {
      var cle = e.target.getAttribute && e.target.getAttribute('data-saisie');
      if (!cle) return;
      saisieRoi[cle] = e.target.value;
      var affiche = $('[data-sortie="' + cle + '"]', c);
      if (affiche) affiche.textContent = e.target.value;
      calculer();
    });
    c.addEventListener('change', function () { TU.ecrire(TU.CLES.roi, saisieRoi); });
    var familles = $('#roi-familles', c);
    if (familles) familles.addEventListener('click', function (e) {
      var b = e.target.closest('[data-famille]');
      if (!b) return;
      var f = art.familles[Number(b.getAttribute('data-famille'))];
      saisieRoi.taux = f.bas;
      $('#roi-taux', c).value = f.bas;
      $('[data-sortie="taux"]', c).textContent = f.bas;
      calculer();
    });
    calculer();
    return { titre: 'Simulateur de retour' };
  }
  TU.vues.roi = vueRoi;
  TU.vues.articleRoi = lireArticleRoi;   // l'accueil s'en sert pour présenter l'outil

  // ══════════════════════════════════════════════════════════════════════════
  //  Diagnostics IA Act et RGPD : question, résultat, registre, repères
  // ══════════════════════════════════════════════════════════════════════════

  var PAGE = { iaact: 'ai-act', rgpd: 'rgpd' };
  var MOT = { iaact: 'système', rgpd: 'traitement' };
  var etats = {};

  function etatConf(outil) {
    return etats[outil] || (etats[outil] = { demarre: false, etat: {}, chemin: ['nom'], index: 0, verdict: null, attente: false, registreOuvert: false });
  }
  function reinitialiserConf(outil) {
    var st = etatConf(outil);
    st.etat = {}; st.chemin = ['nom']; st.index = 0; st.verdict = null; st.attente = false;
  }

  var textesConf = {};
  function lireTextesConf(outil) {
    if (textesConf[outil]) return textesConf[outil];
    var d = TU.page(PAGE[outil]), hero = d.querySelector('.c-hero'), sections = $$('.c-sec', d);
    var dernier = sections[sections.length - 1];
    textesConf[outil] = {
      etiquette: texte(hero.querySelector('.eyebrow')),
      titre: texte(hero.querySelector('h1')),
      texte: dedans(hero.querySelector('.lede')),
      notes: $$('.c-note', sections[0]).map(dedans),
      registre: {
        titre: texte(d.querySelector('#reg h3')),
        note: dedans(d.querySelector('#reg .c-updated')),
        imprimer: texte(d.querySelector('#regprint')),
        effacer: texte(d.querySelector('#regclear'))
      },
      reperes: sections.slice(1, -1).map(function (s) { return texte(s.querySelector('h2')); }),
      appel: {
        titre: texte(dernier.querySelector('h2')),
        texte: texte(dernier.querySelector('p')),
        boutons: $$('.close-ctas a', dernier).map(TU.lien)
      }
    };
    return textesConf[outil];
  }
  function libelleEtape(outil, st) {
    return 'Étape ' + (st.index + 1) + (outil === 'rgpd' ? ' sur ' + D[outil].ORDER.length : '');
  }
  function dec(html) { return String(html).replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&'); }

  function enTeteConf(c, outil, t, avecReperes) {
    var html = '<p class="sourcilla">' + esc(t.etiquette) + '</p><h1 class="titre">' + esc(t.titre) + '</h1><p class="lede">' + t.texte + '</p>';
    if (outil === 'iaact') {
      var dc = M.iaact.decompte();
      html += '<div class="decompte" style="margin-top:18px">' + dc.cartes.map(function (k) {
        return '<div class="decompte-carte"><div class="decompte-n' + (k.passe ? ' passe' : '') + '">' + esc(dec(k.n)) + '</div><div class="decompte-d">' + esc(dec(k.date)) + '</div><div class="decompte-l">' + esc(k.libelle) + '</div></div>';
      }).join('') + '</div><p class="note" style="margin-top:12px">' + dc.etat + '</p>';
    } else {
      var d = new Date();
      html += '<p class="note" style="margin-top:12px">État du droit au ' + d.getDate() + '\u00a0' + ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][d.getMonth()] + '\u00a0' + d.getFullYear() + '.</p>';
    }
    html += '<div class="pile" style="margin-top:16px">' + t.notes.map(function (n) { return '<div class="carte carte-attention">' + relier(n) + '</div>'; }).join('') + '</div>';
    if (avecReperes) {
      html += '<a class="rangee" style="margin-top:12px" href="#/outils/' + (outil === 'iaact' ? 'ia-act' : 'rgpd') + '/reperes"><span class="rangee-ico">' + ic('document') + '</span>' +
        '<span class="rangee-corps"><span class="rangee-titre">Repères</span><span class="rangee-texte">' + esc(t.reperes.join(' · ')) + '</span></span><span class="rangee-fin">' + ic('suite') + '</span></a>';
    }
    return html;
  }

  function questionConf(c, outil, st, t) {
    var d = D[outil], id = st.chemin[st.index], e = d.STEPS[id];
    if (!e) { st.demarre = false; st.index = 0; st.chemin = ['nom']; return vueConformite(c, outil); }   // étape inconnue : on repart de l'accueil de l'outil
    var html = '<p class="sourcilla">' + esc(t.titre) + '</p><div class="carte">' +
      '<div class="progression-en-tete"><span>' + libelleEtape(outil, st) + '</span><span></span></div>' +
      '<div class="progression"><div class="progression-fill" data-largeur="' + Math.round((st.index / d.ORDER.length) * 100) + '"></div></div>' +
      '<p class="question">' + e.q + '</p>' + (e.help ? '<p class="aide"' + (e.field ? ' id="conf-aide"' : '') + '>' + e.help + '</p>' : '');
    if (e.field) {
      html += '<div class="champ"><label for="conf-nom">' + e.field + '</label><input id="conf-nom" type="text" maxlength="70" autocomplete="off" aria-describedby="conf-aide" value="' + esc(st.etat.nom || '') + '"></div>' +
        '<div class="questionnaire-pied"><button type="button" class="lien" data-abandonner>Arrêter</button><button type="button" class="btn btn-primary" data-continuer>Continuer' + ic('suite') + '</button></div>';
    } else {
      html += '<div class="options" role="group" aria-label="Réponses possibles">' + e.opts.map(function (o, i) {
        return '<button type="button" class="option" data-i="' + i + '" aria-pressed="false"><span class="option-marque" aria-hidden="true">' + ic('coche') + '</span><span class="option-texte">' + o.t + '</span></button>';
      }).join('') + '</div>' +
        '<div class="questionnaire-pied"><button type="button" class="lien-retour" data-precedent' + (st.index === 0 ? ' hidden' : '') + '>' + ic('retour') + 'Question précédente</button>' +
        '<span></span><button type="button" class="lien" data-abandonner>Arrêter</button></div>';
    }
    c.innerHTML = html + '</div>';

    var avancer = function (suivant) {
      st.chemin = st.chemin.slice(0, st.index + 1);
      st.chemin.push(suivant);
      st.index++;
      if (suivant === 'R') {
        try {
          st.verdict = M[outil].resultat(st.etat);
        } catch (err) {
          // Le site a changé la mise en forme de ses résultats : on ne laisse pas la personne bloquée.
          st.index--;
          st.chemin.pop();
          st.attente = false;
          TU.toast('Le résultat n\'a pas pu être établi : la mise en forme de cet outil a changé sur le site. Mettez l\'application à jour.');
          return;
        }
      }
      TU.rendre(true);
    };
    if (e.field) {
      var champ = $('#conf-nom', c);
      champ.focus();
      var continuer = function () {
        var v = champ.value.trim();
        if (!v) { champ.focus(); champ.setAttribute('aria-invalid', 'true'); return; }
        champ.removeAttribute('aria-invalid');
        st.etat.nom = v;
        avancer(e.next(st.etat));
      };
      $('[data-continuer]', c).addEventListener('click', continuer);
      champ.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); continuer(); } });
    } else {
      $('.options', c).addEventListener('click', function (ev) {
        var b = ev.target.closest('.option');
        if (!b || st.attente) return;
        st.attente = true;
        st.etat[id] = e.opts[Number(b.getAttribute('data-i'))].s;
        $$('.option', c).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        var suivant = e.next(st.etat);
        setTimeout(function () { st.attente = false; avancer(suivant); }, 170);
      });
    }
    // La première étape (le nom) n'a pas de « question précédente ».
    var preced = $('[data-precedent]', c);
    if (preced) preced.addEventListener('click', function () { if (st.index > 0) { st.index--; st.chemin = st.chemin.slice(0, st.index + 1); TU.rendre(true); } });
    $('[data-abandonner]', c).addEventListener('click', function () { st.demarre = false; TU.rendre(true); });
    remplir(c);
    return { titre: libelleEtape(outil, st) };
  }

  function resultatConf(c, outil, st, t) {
    var v = st.verdict;
    if (!v) { st.demarre = false; st.index = 0; st.chemin = ['nom']; return vueConformite(c, outil); }
    var listes = outil === 'iaact'
      ? [{ titre: v.titres[0] || '', items: v.obl }]
      : (v.alertes.length ? [{ titre: v.titres[0] || '', items: v.alertes }, { titre: v.titres[v.titres.length - 1] || '', items: v.actions }] : [{ titre: v.titres[0] || '', items: v.actions }]);
    c.innerHTML =
      '<p class="sourcilla">' + esc(t.titre) + '</p>' +
      '<div class="verdict verdict-' + esc(v.cls) + '"><p class="verdict-niveau">' + esc(v.niveau) + '</p><h1 class="verdict-nom">' + esc(v.nom) + '</h1><p>' + v.texte + '</p></div>' +
      listes.map(function (l) {
        return '<section class="section"><h2 class="titre-moyen">' + esc(l.titre) + '</h2><ul class="obligations" style="margin-top:10px">' +
          l.items.map(function (x) { return '<li' + (x.cls ? ' class="' + esc(x.cls) + '"' : '') + '><b>' + x.t + '</b><span class="reference-article">' + x.r + '</span></li>'; }).join('') + '</ul></section>';
      }).join('') +
      '<div class="boutons" style="margin-top:22px"><button type="button" class="btn btn-primary" data-ajouter>' + esc(v.sauver) + '</button>' + bouton(v.contact, 'btn btn-quiet') + '</div>' +
      '<p class="note" style="margin-top:10px">Le résultat rejoint le registre ci-dessous au moment où vous l\'ajoutez. Il reste dans ce navigateur : rien n\'est transmis à Think\'UP.</p>' +
      '<p style="margin-top:14px"><button type="button" class="lien" data-recommencer>Recommencer</button></p>';
    $('[data-ajouter]', c).addEventListener('click', function () {
      var reg = TU.lire(TU.CLES[outil], []);
      reg.push(outil === 'iaact'
        ? { nom: v.nom, niveau: v.niveau, cls: v.cls, role: st.etat.role, n: v.obl.length, d: TU.aujourdhui(), obl: v.obl.map(function (x) { return [x.t, x.r]; }) }
        : { nom: v.nom, niveau: v.niveau, cls: v.cls, base: st.etat.base, pers: st.etat.personnes, alertes: v.alertes.length, d: TU.aujourdhui(),
            points: v.alertes.map(function (x) { return [x.t, x.r, x.cls]; }), actions: v.actions.map(function (x) { return [x.t, x.r]; }) });
      if (!TU.ecrire(TU.CLES[outil], reg)) TU.toast('Stockage indisponible : le registre n\'a pas pu être enregistré.');
      else TU.toast(MOT[outil] === 'système' ? 'Système ajouté au registre.' : 'Traitement ajouté au registre.');
      st.registreOuvert = true;
      reinitialiserConf(outil);
      st.demarre = false;
      TU.rendre(true);
    });
    $('[data-recommencer]', c).addEventListener('click', function () { reinitialiserConf(outil); TU.rendre(true); });
    return { titre: t.titre };
  }

  function vueConformite(c, outil) {
    var st = etatConf(outil), t = lireTextesConf(outil);
    // « R » marque la fin du questionnaire : l'écran de résultat.
    if (st.demarre && st.chemin[st.index] === 'R') {
      var sortie = resultatConf(c, outil, st, t);
      if (st.verdict) {
        c.insertAdjacentHTML('beforeend', TU.registres.volet(outil, st.registreOuvert));
        TU.registres.lier(c, outil);
      }
      return sortie;
    }
    if (st.demarre) return questionConf(c, outil, st, t);
    var enCours = st.index > 0;
    c.innerHTML = enTeteConf(c, outil, t, true) +
      '<div class="boutons" style="margin-top:18px">' +
        (enCours
          ? '<button type="button" class="btn btn-primary" data-commencer>Reprendre — ' + libelleEtape(outil, st).toLowerCase() + ic('suite') + '</button><button type="button" class="btn btn-quiet" data-recommencer>Recommencer</button>'
          : '<button type="button" class="btn btn-primary" data-commencer>' + (outil === 'iaact' ? 'Qualifier mon premier système' : 'Qualifier mon premier traitement') + ic('suite') + '</button>') +
      '</div>' +
      TU.registres.volet(outil, st.registreOuvert);
    st.registreOuvert = false;     // le volet s'ouvre une fois, juste après un ajout
    $('[data-commencer]', c).addEventListener('click', function () { if (!enCours) reinitialiserConf(outil); st.demarre = true; TU.rendre(true); });
    var rc = $('[data-recommencer]', c);
    if (rc) rc.addEventListener('click', function () { reinitialiserConf(outil); st.demarre = true; TU.rendre(true); });
    TU.registres.lier(c, outil);
    return { titre: t.titre };
  }
  TU.vues.iaact = function (c) { return vueConformite(c, 'iaact'); };
  TU.vues.rgpd = function (c) { return vueConformite(c, 'rgpd'); };

  // Les repères de la page (calendrier, autorités, sanctions, méthode et limites), dans la mise en page du site.
  function vueReperes(c, outil) {
    var t = lireTextesConf(outil), sections = $$('.c-sec', TU.page(PAGE[outil])).slice(1, -1);
    // La première section de l'extrait suit directement le titre : pas de filet ni de marge haute.
    var html = sections.map(function (s, k) {
      var w = s.querySelector('.wrap');
      return '<section class="c-sec"' + (k === 0 ? ' style="border-top:0;padding-top:4px"' : '') + '>' + (w ? w.innerHTML : s.innerHTML) + '</section>';
    }).join('');
    c.innerHTML = '<p class="sourcilla">' + esc(t.titre) + '</p><h1 class="titre" style="font-size:clamp(1.7rem,5.6vw,2.3rem)">Repères</h1>';
    TU.lecteur.afficher(c, PAGE[outil], html);
    c.insertAdjacentHTML('beforeend',
      '<div class="carte carte-alt" style="margin-top:26px"><h2 class="titre-moyen">' + esc(t.appel.titre) + '</h2><p class="texte">' + esc(t.appel.texte) + '</p>' +
      '<div class="boutons">' + t.appel.boutons.map(function (b, i) { return bouton(b, i === 0 ? 'btn btn-primary' : 'btn btn-quiet'); }).join('') + '</div></div>');
    return { titre: 'Repères', onglet: '#/outils', lecture: true };
  }
  TU.vues.reperesIaact = function (c) { return vueReperes(c, 'iaact'); };
  TU.vues.reperesRgpd = function (c) { return vueReperes(c, 'rgpd'); };

  // ══════════════════════════════════════════════════════════════════════════
  //  Registres (communs aux diagnostics de conformité et à « Mes résultats »)
  // ══════════════════════════════════════════════════════════════════════════

  var ROLES = { deployeur: 'Déployeur', fournisseur: 'Fournisseur', integrateur: 'Intégrateur' };
  function personnesLibelle(cle) {
    var o = (D.rgpd.STEPS.personnes.opts.filter(function (x) { return x.s === cle; })[0]) || {};
    return String(o.t || '').replace(/<[^>]+>/g, '');
  }
  function metaRegistre(outil, e) {
    if (outil === 'iaact') {
      var n = e.n || 0;
      return (n > 1 ? n + ' obligations identifiées' : n ? '1 obligation identifiée' : 'Aucune obligation dénombrée') + ' · qualifié le ' + TU.fmtDate(e.d);
    }
    return 'Base légale : ' + (D.rgpd.BASES[e.base] || 'non précisée') + (e.alertes ? ' · ' + TU.pluriel(e.alertes, 'point') + ' à traiter' : '') + ' · fiche du ' + TU.fmtDate(e.d);
  }

  TU.registres = {
    nb: function (outil) { return TU.lire(TU.CLES[outil], []).length; },

    volet: function (outil, ouvert) {
      var t = lireTextesConf(outil).registre, reg = TU.lire(TU.CLES[outil], []);
      var vide = outil === 'iaact'
        ? 'Aucun système qualifié pour l\'instant. Les systèmes que vous ajoutez sont enregistrés dans ce navigateur — ils ne sont pas transmis à Think\'UP.'
        : 'Aucun traitement qualifié pour l\'instant. Les fiches que vous ajoutez sont enregistrées dans ce navigateur — elles ne sont pas transmises à Think\'UP.';
      var corps = reg.length
        ? (t.note ? '<p class="note" style="margin-bottom:12px">' + t.note + '</p>' : '') +
          '<div class="registre">' + reg.slice().reverse().map(function (e) {
            var i = reg.indexOf(e);
            return '<div class="registre-item"><div><div class="registre-nom">' + esc(e.nom) + '</div><div class="registre-meta">' + esc(metaRegistre(outil, e)) + '</div></div>' +
              '<div class="registre-actions"><span class="etiquette-niveau ' + esc(e.cls) + '">' + esc(e.niveau) + '</span>' +
              '<button type="button" class="registre-retirer" data-retirer="' + i + '" aria-label="Retirer ' + esc(e.nom) + ' du registre">Retirer</button></div></div>';
          }).join('') + '</div>' +
          '<div class="boutons" style="margin-top:14px">' +
            '<button type="button" class="btn btn-quiet btn-sm" data-imprimer>' + ic('imprimer') + esc(t.imprimer) + '</button>' +
            '<button type="button" class="btn btn-quiet btn-sm" data-exporter>' + ic('tableau') + 'Exporter en CSV</button>' +
            '<button type="button" class="btn btn-quiet btn-sm" data-effacer>' + ic('poubelle') + esc(t.effacer) + '</button></div>'
        : '<div class="vide">' + vide + '</div>';
      return '<details class="registre-volet"' + (ouvert ? ' open' : '') + '><summary>' + esc(t.titre) + '<span class="pastille-nombre">' + reg.length + '</span></summary>' +
        '<div class="registre-volet-corps">' + corps + '</div></details>';
    },

    // Branche les boutons d'un volet déjà affiché ; `apres` est appelé quand le registre a changé.
    lier: function (c, outil, apres) {
      var rafraichir = function (garderOuvert) {
        if (garderOuvert) etatConf(outil).registreOuvert = true;    // après un retrait ou un effacement, le registre reste déplié
        TU.rendre(true);
        if (apres) apres();
      };
      $$('[data-retirer]', c).forEach(function (b) {
        b.addEventListener('click', function () {
          var reg = TU.lire(TU.CLES[outil], []);
          reg.splice(Number(b.getAttribute('data-retirer')), 1);
          TU.ecrire(TU.CLES[outil], reg);
          rafraichir(true);
        });
      });
      var effacer = $('[data-effacer]', c);
      if (effacer) TU.confirmer(effacer, 'Tout effacer ?', function () { TU.ecrire(TU.CLES[outil], []); rafraichir(true); });
      var imprimer = $('[data-imprimer]', c);
      if (imprimer) imprimer.addEventListener('click', function () { TU.registres.imprimer(outil); });
      var exporter = $('[data-exporter]', c);
      if (exporter) exporter.addEventListener('click', function () { TU.registres.exporter(outil); });
    },

    imprimer: function (outil) {
      var reg = TU.lire(TU.CLES[outil], []);
      if (!reg.length) return;
      var t = lireTextesConf(outil).registre, date = TU.fmtDate(TU.aujourdhui());
      var entetes = outil === 'iaact' ? ['Système', 'Rôle', 'Qualification', 'Obligations', 'Qualifié le'] : ['Traitement', 'Base légale', 'Personnes concernées', 'Points à traiter', 'Fiche du'];
      var lignes = reg.map(function (e) {
        var cellules = outil === 'iaact'
          ? [esc(e.nom), esc(ROLES[e.role] || '—'), esc(e.niveau), e.n || 0, TU.fmtDate(e.d)]
          : [esc(e.nom), esc(D.rgpd.BASES[e.base] || 'non précisée'), esc(personnesLibelle(e.pers)), esc(e.niveau), TU.fmtDate(e.d)];
        return '<tr>' + cellules.map(function (v, i) { return '<td' + (i === 0 ? ' style="font-weight:600"' : '') + '>' + v + '</td>'; }).join('') + '</tr>';
      }).join('');
      var detail = reg.map(function (e) {
        var listes = outil === 'iaact'
          ? (e.obl && e.obl.length ? [['', e.obl.map(function (x) { return [x[0], x[1]]; })]] : [])
          : [
              (e.points && e.points.length ? ['Points à traiter', e.points.map(function (x) { return [x[0], x[1]]; })] : null),
              (e.actions && e.actions.length ? ['À faire pour cette fiche', e.actions.map(function (x) { return [x[0], x[1]]; })] : null)
            ].filter(Boolean);
        return '<section><h2>' + esc(e.nom) + '</h2>' +
          (listes.length
            ? listes.map(function (l) {
                return (l[0] ? '<p style="margin:0 0 4px;font-size:9pt;font-weight:600">' + l[0] + '</p>' : '') +
                  '<ul>' + l[1].map(function (x) { return '<li>' + esc(x[0]) + (x[1] ? ' <span class="impression-ref">(' + esc(x[1]) + ')</span>' : '') + '</li>'; }).join('') + '</ul>';
              }).join('')
            : '<p class="impression-ref" style="margin:0;font-size:9pt">Fiche créée sur le site think-up.fr : seul le résumé ci-dessus est disponible.</p>') +
          '</section>';
      }).join('');
      var pied = outil === 'iaact'
        ? 'Registre établi avec le diagnostic IA Act de Think\'UP — Patrick Langlais · Versailles · ' + TU.coordonnees.email + '. Qualification de premier niveau : elle ne remplace pas une analyse juridique.'
        : 'Registre établi avec le diagnostic RGPD de Think\'UP — Patrick Langlais · Versailles · ' + TU.coordonnees.email + '. Il ne remplace pas l\'avis d\'un conseil sur les situations à enjeu.';
      TU.imprimer(t.titre, date + ' — ' + TU.pluriel(reg.length, MOT[outil], MOT[outil] + 's'),
        '<table><thead><tr>' + entetes.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + lignes + '</tbody></table>' +
        detail, pied);
    },

    exporter: function (outil) {
      var reg = TU.lire(TU.CLES[outil], []);
      if (!reg.length) return;
      var entetes = outil === 'iaact' ? ['Système', 'Rôle', 'Qualification', 'Obligations identifiées', 'Qualifié le'] : ['Traitement', 'Base légale', 'Personnes concernées', 'Points à traiter', 'Date de la fiche'];
      var lignes = [entetes].concat(reg.map(function (e) {
        return outil === 'iaact'
          ? [e.nom, ROLES[e.role] || '', e.niveau, e.n || 0, e.d]
          : [e.nom, D.rgpd.BASES[e.base] || '', personnesLibelle(e.pers), e.niveau, e.d];
      }));
      // Séparateur « ; » et guillemets : format attendu par Excel en français ; nombres laissés nus.
      var csv = '\ufeff' + lignes.map(function (l) {
        return l.map(function (v) { return typeof v === 'number' ? String(v) : '"' + String(v).replace(/"/g, '""') + '"'; }).join(';');
      }).join('\r\n');
      TU.telecharger('thinkup-registre-' + (outil === 'iaact' ? 'ia-act' : 'rgpd') + '-' + TU.aujourdhui() + '.csv', csv, 'text/csv;charset=utf-8');
    }
  };

  // ══════════════════════════════════════════════════════════════════════════
  //  Écran « Outils » et écran « Mes résultats »
  // ══════════════════════════════════════════════════════════════════════════

  TU.vues.outils = function (c) {
    var tg = lireTextesGlacier(), art = lireArticleRoi();
    var ligne = function (route, icone, titre, sousTitre, texte) {
      return '<a class="rangee" href="' + route + '"><span class="rangee-ico">' + ic(icone) + '</span><span class="rangee-corps"><span class="rangee-titre">' + esc(titre) + '</span>' +
        (sousTitre ? '<span class="rangee-texte" style="font-weight:600;color:var(--ink-2)">' + esc(sousTitre) + '</span>' : '') +
        '<span class="rangee-texte">' + esc(texte) + '</span></span><span class="rangee-fin">' + ic('suite') + '</span></a>';
    };
    var n = TU.compterResultats();
    c.innerHTML =
      '<p class="sourcilla">Outils gratuits</p>' +
      '<h1 class="titre">On mesure avant d\'investir</h1>' +
      '<p class="lede">Quatre outils sans inscription. Vos réponses restent dans ce navigateur : rien n\'est transmis à Think\'UP.</p>' +
      '<div class="rangees" style="margin-top:20px">' +
        ligne('#/outils/iceberg', 'iceberg', tg.titre, '', tg.points[0] + ' · ' + tg.points[tg.points.length - 1]) +
        ligne('#/outils/roi', 'calcul', 'Simulateur de retour', '', art.lede.split(/\s[—–]\s/)[0]) +
        ligne('#/outils/ia-act', 'equilibre', 'Diagnostic IA Act', 'Qualifiez vos systèmes d\'IA', 'Environ deux minutes par système') +
        ligne('#/outils/rgpd', 'donnees', 'Diagnostic RGPD', 'Votre registre article 30', 'Constituez le registre exigé à l\'article 30') +
        ligne('#/resultats', 'resultat', 'Mes résultats', '', n ? TU.pluriel(n, 'résultat') + ' enregistré' + (n > 1 ? 's' : '') + ' sur cet appareil' : 'Diagnostics, simulations et registres réalisés ici') +
      '</div>' +
      '<p class="note" style="margin-top:16px">Ces outils éclairent une décision ; ils préparent l\'échange avec votre conseil, ils ne le remplacent pas.</p>';
    return { titre: 'Outils', onglet: '#/outils' };
  };

  TU.vues.resultats = function (c) {
    var hist = TU.lire(TU.CLES.iceberg, []), vides = hist.length === 0 && TU.registres.nb('iaact') === 0 && TU.registres.nb('rgpd') === 0;
    var glacierHtml = hist.length
      ? '<div class="registre">' + hist.slice().reverse().map(function (e, k) {
          var i = hist.length - 1 - k, r = e.resultat || {};
          return '<a class="registre-item" href="#/resultats/iceberg/' + i + '" style="text-decoration:none">' +
            '<div><div class="registre-nom">Indice ' + (r.score || 0) + '/100 — ' + esc(r.palier && r.palier.name) + '</div>' +
            '<div class="registre-meta">' + TU.nombre(r.heures || 0) + '\u00a0h/an de travail invisible · calculé le ' + TU.fmtDate(e.d) + '</div></div>' +
            '<span class="rangee-fin">' + ic('suite') + '</span></a>';
        }).join('') + '</div>' +
        '<div class="boutons" style="margin-top:14px"><button type="button" class="btn btn-quiet btn-sm" data-effacer-glacier>' + ic('poubelle') + 'Effacer l\'historique</button></div>'
      : '<div class="vide">Aucun Indice Iceberg calculé pour l\'instant. Le diagnostic dure trois minutes.</div>';
    c.innerHTML =
      '<p class="sourcilla">Mes résultats</p>' +
      '<h1 class="titre">Ce que vous avez mesuré sur cet appareil</h1>' +
      '<p class="lede">Tout est conservé dans ce navigateur, uniquement. Rien n\'est transmis à Think\'UP\u00a0: changez de navigateur ou d\'appareil, et ces résultats n\'apparaîtront plus.</p>' +
      (vides ? '<div class="boutons" style="margin-top:18px"><a class="btn btn-primary" href="#/outils/iceberg">Calculer mon Indice Iceberg</a><a class="btn btn-quiet" href="#/outils">Voir les outils</a></div>' : '') +
      '<section class="section"><h2 class="titre-moyen">Indice Iceberg</h2><div style="margin-top:12px">' + glacierHtml + '</div></section>' +
      '<section class="section"><h2 class="titre-moyen">Diagnostics de conformité</h2>' +
        '<p class="note" style="margin:4px 0 12px"><a class="lien" href="#/outils/ia-act">Qualifier un système d\'IA</a> · <a class="lien" href="#/outils/rgpd">Qualifier un traitement</a></p>' +
        TU.registres.volet('iaact', true) + TU.registres.volet('rgpd', true) + '</section>';
    var effacer = $('[data-effacer-glacier]', c);
    if (effacer) TU.confirmer(effacer, 'Tout effacer ?', function () { TU.ecrire(TU.CLES.iceberg, []); TU.rendre(true); });
    TU.registres.lier(c, 'iaact');
    TU.registres.lier(c, 'rgpd');
    return { titre: 'Mes résultats', onglet: '#/outils' };
  };
})(window.TU);
