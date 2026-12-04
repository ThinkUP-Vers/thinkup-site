/* Think'UP — écrans de contenu : accueil, offres, ressources, blog, contact, et lecture des pages du site.
   Les textes sont lus dans les pages du site (synchronisées) ; ce fichier les met en page. */
window.TU = window.TU || {};
window.TU.vues = window.TU.vues || {};
(function (TU) {
  'use strict';

  var D = TU.D, C = TU.C;
  var esc = TU.esc, ic = TU.ic, texte = TU.texte, dedans = TU.dedans, $ = TU.$, $$ = TU.$$;
  var bouton = TU.boutonDe, relier = TU.relier;
  var euros = function (n) { return TU.nombre(n) + '\u00a0€'; };
  var sansBalises = function (html) { var t = document.createElement('template'); t.innerHTML = html; return t.content.textContent.trim(); };
  var lu = {};
  // Accès à une page du site : l'élément racine lui-même (donc utilisable comme racine de recherche),
  // muni de raccourcis q (premier élément) et tous (tous les éléments).
  function dans(id) {
    var d = TU.page(id);
    if (!d.q) {
      d.racine = d;
      d.q = function (s) { return d.querySelector(s); };
      d.tous = function (s) { return $$(s, d); };
    }
    return d;
  }
  function listeQuestions(racine, selecteur) {
    return $$(selecteur, racine).map(function (x) {
      return { question: texte(x.querySelector('summary')), reponse: dedans(x.querySelector('.answer')) };
    });
  }
  function blocQuestions(elements) {
    return '<div class="questions">' + elements.map(function (e) {
      return '<details><summary>' + esc(e.question) + '</summary><p>' + relier(e.reponse) + '</p></details>';
    }).join('') + '</div>';
  }
  function rangee(href, icone, titre, sousTitre, texte) {
    return '<a class="rangee" href="' + href + '"><span class="rangee-ico">' + ic(icone) + '</span><span class="rangee-corps"><span class="rangee-titre">' + esc(titre) + '</span>' +
      (sousTitre ? '<span class="rangee-texte" style="font-weight:600;color:var(--ink-2)">' + esc(sousTitre) + '</span>' : '') +
      (texte ? '<span class="rangee-texte">' + esc(texte) + '</span>' : '') + '</span><span class="rangee-fin">' + ic('suite') + '</span></a>';
  }
  function puce(titre, corps) {
    return '<li><span class="points-point" aria-hidden="true" style="border-color:var(--accent)"></span><div>' +
      (titre ? '<h3>' + esc(titre) + '</h3>' : '') + '<p>' + (corps || '') + '</p></div></li>';
  }

  // ── Installation : proposée une fois, sur l'accueil ───────────────────────
  function bandeauInstallation() {
    if (!TU.installationPossible() || TU.enStandalone()) return '';
    try { if (localStorage.getItem(TU.CLES.installation)) return ''; } catch (e) { /* stockage indisponible */ }
    return '<div class="bandeaudev" id="bandeau-installation">' + ic('telecharger') +
      '<span>Installer Think\'UP sur cet appareil\u00a0: ouverture immédiate, même sans réseau.</span>' +
      '<button type="button" class="btn btn-primary btn-sm" data-installer>Installer</button>' +
      '<button type="button" class="barre-bouton" data-plus-tard aria-label="Ne plus proposer">' + ic('croix') + '</button></div>';
  }
  function lierBandeau(c) {
    var b = $('#bandeau-installation', c);
    if (!b) return;
    $('[data-installer]', b).addEventListener('click', function () { TU.installationDemander(); });
    $('[data-plus-tard]', b).addEventListener('click', function () {
      try { localStorage.setItem(TU.CLES.installation, '1'); } catch (e) { /* stockage indisponible */ }
      b.remove();
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  //  Accueil — lu dans la page d'accueil du site
  // ══════════════════════════════════════════════════════════════════════════

  function accueil() {
    if (lu.accueil) return lu.accueil;
    var p = dans('index'), q = p.q, tous = p.tous;
    var figure = q('.hero figure'), portrait = figure && figure.querySelector('img');
    var refs = q('.refs-lede').closest('section');
    lu.accueil = {
      heros: {
        sourcilla: texte(q('.hero .eyebrow')),
        titre: dedans(q('.hero h1')),
        textes: tous('.hero .hero-key, .hero .lede').map(function (e) { return { accroche: e.classList.contains('hero-key'), html: dedans(e) }; }),
        boutons: tous('.hero .hero-ctas a').map(TU.lien),
        note: dedans(q('.hero-note')),
        portrait: portrait ? { src: portrait.getAttribute('src'), alt: portrait.getAttribute('alt'), legende: texte(figure.querySelector('figcaption')) } : null
      },
      preuves: tous('.creds .cred').map(function (e) { return { n: texte(e.querySelector('.n')), t: texte(e.querySelector('.t')) }; }),
      constat: {
        sourcilla: texte(q('#constat .eyebrow')), titre: texte(q('#constat h2')), lede: dedans(q('#constat .sec-lede')),
        points: tous('#constat .obs-list > li').map(function (li) { return { titre: texte(li.querySelector('h3')), texte: dedans(li.querySelector('p')) }; })
      },
      methode: {
        sourcilla: texte(q('.method .eyebrow')), titre: texte(q('.method h2')), lede: dedans(q('.method .sec-lede')), apres: dedans(q('.method-after')),
        moities: tous('.berg-half').map(function (m) { return { pct: texte(m.querySelector('.pct')), titre: texte(m.querySelector('h3')), texte: dedans(m.querySelector('p')) }; })
      },
      offres: {
        sourcilla: texte(q('#offres .eyebrow')), titre: texte(q('#offres h2')), lede: dedans(q('#offres .sec-lede')), suite: relier(dedans(q('#offres .refs-suite'))),
        cartes: tous('#offres .offer').map(function (o) {
          var l = o.querySelector('a.go'), href = l.getAttribute('href');
          var cible = href === '#parler' ? '#/contact' : ((TU.versRoute(href) || {}).route || '#/offres');
          return {
            etiquette: texte(o.querySelector('.tag')), titre: dedans(o.querySelector('h3')), quand: texte(o.querySelector('.when')),
            texte: dedans(o.querySelector('p.body')), libelle: texte(l), cible: cible, principale: o.classList.contains('lead')
          };
        })
      },
      references: {
        sourcilla: texte(refs.querySelector('.eyebrow')), titre: texte(refs.querySelector('h2')), lede: dedans(refs.querySelector('.refs-lede')),
        suite: TU.lien(refs.querySelector('.refs-suite a')),
        cas: $$('.ref', refs).map(function (r) {
          var v = r.querySelector('.ref-v, .ref-ring');
          return { secteur: texte(r.querySelector('.ref-s')), valeur: v ? texte(v) : '', texte: dedans(r.querySelector('.ref-k')) };
        })
      },
      faq: { sourcilla: texte(q('.faq .eyebrow')), titre: texte(q('.faq h2')), elements: listeQuestions(p.racine, '.faq details') },
      conclusion: {
        sourcilla: texte(q('.close .eyebrow')), titre: texte(q('.close h2')), texte: relier(dedans(q('.close .close-grid > div:first-child > p'))),
        note: relier(dedans(q('.close .hero-note'))), bouton: TU.lien(q('.close .close-grid a.btn')),
        citation: texte(q('.pullquote p')), signature: texte(q('.sig')), role: texte(q('.sig-role'))
      }
    };
    return lu.accueil;
  }

  // `options.entree` : l'accroche de l'accueil déjà affichée, venue du HTML d'entrée (voir index.html).
  TU.vues.accueil = function (c, params, options) {
    var a = accueil(), tg = TU.vues.textesGlacier(), art = TU.vues.articleRoi();
    var entree = (options && options.entree) || null;
    var actions =
      '<div class="boutons" style="margin-top:16px">' + a.heros.boutons.map(function (b, i) { return bouton(b, i === 0 ? 'btn btn-primary' : 'btn btn-quiet'); }).join('') + '</div>' +
      '<p class="note" style="margin-top:12px">' + relier(a.heros.note) + '</p>';
    var apresAccroche =
      '<div class="preuves">' + a.preuves.map(function (p) { return '<div class="preuve"><span class="preuve-n">' + esc(p.n) + '</span><span class="preuve-t">' + esc(p.t) + '</span></div>'; }).join('') + '</div>' +
      bandeauInstallation();
    var suite =

      '<section class="section" id="outils">' +
        '<p class="sourcilla">Outils gratuits</p><h2 class="titre-moyen">On mesure avant d\'investir</h2>' +
        '<div class="rangees" style="margin-top:14px">' +
          rangee('#/outils/iceberg', 'iceberg', tg.titre, '', tg.points[0] + ' · ' + tg.points[tg.points.length - 1]) +
          rangee('#/outils/roi', 'calcul', 'Simulateur de retour', '', art.lede.split(/\s[—–]\s/)[0]) +
          rangee('#/outils/ia-act', 'equilibre', 'Diagnostic IA Act', '', 'Qualifiez vos systèmes d\'IA') +
          rangee('#/outils/rgpd', 'donnees', 'Diagnostic RGPD', '', 'Votre registre article 30') +
        '</div>' +
        '<p style="margin-top:12px"><a class="lien" href="#/outils">Tous les outils et mes résultats</a></p>' +
      '</section>' +

      '<section class="section" id="offres">' +
        '<p class="sourcilla">' + esc(a.offres.sourcilla) + '</p><h2 class="titre-moyen">' + esc(a.offres.titre) + '</h2><p class="lede">' + a.offres.lede + '</p>' +
        '<div class="grille" style="margin-top:16px">' + a.offres.cartes.map(function (o) {
          return '<div class="offre-carte' + (o.principale ? ' principale' : '') + '"><span class="etiquette">' + esc(o.etiquette) + '</span><h3 class="serif">' + o.titre + '</h3>' +
            '<p class="offre-carte-quand">' + esc(o.quand) + '</p><p>' + o.texte + '</p>' +
            '<a class="lien" href="' + esc(o.cible) + '">' + esc(o.libelle) + '</a></div>';
        }).join('') + '</div>' +
        '<p class="texte" style="margin-top:14px">' + a.offres.suite + '</p>' +
      '</section>' +

      '<section class="section" id="constat">' +
        '<p class="sourcilla">' + esc(a.constat.sourcilla) + '</p><h2 class="titre-moyen">' + esc(a.constat.titre) + '</h2><p class="lede">' + a.constat.lede + '</p>' +
        '<ul class="points" style="margin-top:6px">' + a.constat.points.map(function (x) {
          return '<li><span class="points-point" aria-hidden="true"></span><div><h3>' + esc(x.titre) + '</h3><p>' + x.texte + '</p></div></li>';
        }).join('') + '</ul>' +
      '</section>' +

      '<section class="section carte carte-profonde sur-profond" id="methode">' +
        '<p class="sourcilla">' + esc(a.methode.sourcilla) + '</p><h2 class="titre-moyen">' + esc(a.methode.titre) + '</h2><p class="lede">' + a.methode.lede + '</p>' +
        '<div class="iceberg-partages" style="margin-top:16px">' + a.methode.moities.map(function (m) {
          return '<div class="iceberg-partage"><span class="iceberg-partage-pct">' + esc(m.pct) + '</span><h3>' + esc(m.titre) + '</h3><p>' + m.texte + '</p></div>';
        }).join('') + '</div>' +
        '<p class="texte" style="margin-top:16px">' + a.methode.apres + '</p>' +
        '<a class="btn btn-creme btn-sm" style="margin-top:14px" href="#/p/methode">La méthode en détail' + ic('suite') + '</a>' +
      '</section>' +

      '<section class="section">' +
        '<p class="sourcilla">' + esc(a.references.sourcilla) + '</p><h2 class="titre-moyen">' + esc(a.references.titre) + '</h2><p class="lede">' + a.references.lede + '</p>' +
        '<div class="references" style="margin-top:14px">' + a.references.cas.map(function (r) {
          return '<div class="reference"><span class="reference-secteur">' + esc(r.secteur) + '</span><span class="reference-valeur serif">' + esc(r.valeur) + '</span><span class="reference-texte">' + r.texte + '</span></div>';
        }).join('') + '</div>' +
        '<p style="margin-top:14px">' + bouton(a.references.suite, 'lien') + '</p>' +
      '</section>' +

      '<section class="section">' +
        '<p class="sourcilla">' + esc(a.faq.sourcilla) + '</p><h2 class="titre-moyen">' + esc(a.faq.titre) + '</h2>' + blocQuestions(a.faq.elements) +
        '<p style="margin-top:14px"><a class="lien" href="#/p/faq">Toutes les questions fréquentes</a></p>' +
      '</section>' +

      '<section class="section" id="parler">' +
        '<div class="carte carte-alt"><p class="sourcilla">' + esc(a.conclusion.sourcilla) + '</p><h2 class="titre-moyen">' + esc(a.conclusion.titre) + '</h2><p class="texte">' + a.conclusion.texte + '</p>' +
          '<div class="boutons">' + bouton(a.conclusion.bouton) + '</div>' +
          '<p class="note" style="margin-top:12px">' + a.conclusion.note + '</p></div>' +
        '<blockquote class="citation" style="margin-top:14px"><p>' + esc(a.conclusion.citation) + '</p><span class="citation-signature">' + esc(a.conclusion.signature) + '</span>' +
          '<span class="citation-role">' + esc(a.conclusion.role) + '</span></blockquote>' +
      '</section>';
    if (entree) {
      // L'accroche est à l'écran depuis l'arrivée de la feuille de style : on la garde telle quelle —
      // la faire disparaître pour en afficher une copie identique clignerait — et l'on ajoute ce qui
      // lui manque (les boutons), puis le reste de l'écran.
      entree.firstElementChild.insertAdjacentHTML('beforeend', actions);
      entree.insertAdjacentHTML('afterend', apresAccroche);
      c.insertAdjacentHTML('beforeend', suite);
    } else {
      c.innerHTML =
        '<section class="heros">' +
          '<div><p class="sourcilla">' + esc(a.heros.sourcilla) + '</p><h1 class="titre">' + a.heros.titre + '</h1>' +
            a.heros.textes.map(function (t) { return '<p class="' + (t.accroche ? 'texte-accroche' : 'lede') + '">' + t.html + '</p>'; }).join('') + actions +
          '</div>' +
          (a.heros.portrait ? '<figure><img src="' + esc(a.heros.portrait.src) + '" alt="' + esc(a.heros.portrait.alt) + '" width="220" height="275" fetchpriority="high">' +
            '<figcaption>' + esc(a.heros.portrait.legende) + '</figcaption></figure>' : '') +
        '</section>' + apresAccroche + suite;
    }
    lierBandeau(c);
    return {};
  };

  // ══════════════════════════════════════════════════════════════════════════
  //  Offres — lues dans offres.html et boutique.html
  // ══════════════════════════════════════════════════════════════════════════

  var CLE_BOUTIQUE = { atelier: 'atelier', diagnostic: 'diagnostic', pilotage: 'pilotage' };
  function tarif(id) {
    var cle = CLE_BOUTIQUE[id], o = D.boutique && D.boutique.offres && D.boutique.offres[cle];
    return o && o.prixEUR != null ? o : null;
  }

  function offres() {
    if (lu.offres) return lu.offres;
    var p = dans('offres'), q = p.q, tous = p.tous, b = dans('boutique');
    lu.offres = {
      enTete: { sourcilla: texte(q('.pagehead .eyebrow')), titre: dedans(q('.pagehead h1')), lede: dedans(q('.pagehead .lede')) },
      offres: tous('section.offer').map(function (s) {
        var panneau = s.querySelector('.panel');
        return {
          id: s.id, profonde: s.classList.contains('deep'),
          sourcilla: texte(s.querySelector('.eyebrow')), titre: dedans(s.querySelector('h2')), format: texte(s.querySelector('.format')),
          texte: $$('p.body', s).map(dedans), profil: $$('.whofor li', s).map(texte), bouton: TU.lien(s.querySelector('a.btn')),
          panneau: {
            titre: texte(panneau.querySelector('h3')),
            points: $$('ul li', panneau).map(function (li) { return TU.retirer(dedans(li), '.mark'); }),
            encart: { titre: texte(panneau.querySelector('.callout b')), texte: dedans(panneau.querySelector('.callout span')) }
          }
        };
      }),
      faq: { sourcilla: texte(q('.faq .eyebrow')), titre: texte(q('.faq h2')), elements: listeQuestions(p.racine, '.faq details') },
      conclusion: {
        sourcilla: texte(q('.close .eyebrow')), titre: texte(q('.close h2')), texte: relier(dedans(q('.close .close-grid > div:first-child > p'))),
        boutons: $$('.close-ctas a', p.racine).map(TU.lien),
        interlocuteur: { photo: q('.whobox img').getAttribute('src'), nom: texte(q('.whobox .n')), role: dedans(q('.whobox .r')) }
      },
      commande: {
        texte: dedans(b.q('.page-hero p')),
        confiance: $$('.shop-trust-item', b).map(function (i) { return { titre: texte(i.querySelector('strong')), texte: TU.sans(i, 'strong') }; }),
        note: relier(dedans(b.q('.shop-note')))
      }
    };
    return lu.offres;
  }
  // Prix tel que la boutique du site l'affiche : hors taxes avec la TVA en sus quand elle s'applique,
  // sinon avec la mention de franchise. Régime et taux viennent de boutique-config.js — l'appli suit
  // le site à chaque mise à jour, au lieu d'afficher une mention fixe devenue fausse.
  function blocPrix(t, marge) {
    var cfg = D.boutique || {}, style = marge ? ' style="' + marge + '"' : '';
    if (cfg.tvaApplicable) {
      var ttc = Math.round(t.prixEUR * (1 + cfg.tauxTVA) * 100) / 100;
      return '<p class="prix"' + style + '>' + euros(t.prixEUR) + ' <abbr title="hors taxes">HT</abbr>' +
        '<small>soit ' + euros(ttc) + ' TTC (TVA ' + TU.nombre(cfg.tauxTVA * 100) + '\u00a0%)</small></p>';
    }
    return '<p class="prix"' + style + '>' + euros(t.prixEUR) + '<small>TVA non applicable, art.\u00a0293\u00a0B du CGI</small></p>';
  }
  function blocCommande(t) {
    return blocPrix(t) +
      (t.paymentUrl
        ? '<a class="btn btn-primary" href="' + esc(t.paymentUrl) + '" target="_blank" rel="noopener">Acheter' + ic('externe') + '</a>' +
          '<p class="note" style="margin-top:10px">Paiement sécurisé\u00a0: redirection vers notre prestataire de paiement. Aucune donnée bancaire ne transite par cette application.</p>'
        : '<p class="texte">' + offres().commande.texte + '</p>') +
      '<div class="boutons" style="margin-top:4px">' +
        '<a class="btn ' + (t.paymentUrl ? 'btn-quiet' : 'btn-primary') + '" href="mailto:' + esc(TU.coordonnees.email) + '?subject=' + encodeURIComponent('Commande – ' + t.label) + '">' + ic('courriel') + 'Commander par e-mail</a>' +
        TU.coordonnees.boutonRéserver.replace('btn-primary', 'btn-quiet') + '</div>' +
      '<p class="note" style="margin-top:12px">' + offres().commande.note + '</p>';
  }

  TU.vues.offres = function (c) {
    var o = offres();
    c.innerHTML =
      '<p class="sourcilla">' + esc(o.enTete.sourcilla) + '</p><h1 class="titre">' + o.enTete.titre + '</h1><p class="lede">' + o.enTete.lede + '</p>' +
      '<div class="pile" style="margin-top:20px">' + o.offres.map(function (f, i) {
        var t = tarif(f.id);
        return '<a class="carte offre-lien' + (i === 0 ? ' carte-accent' : '') + '" href="#/offres/' + esc(f.id) + '">' +
          '<span class="etiquette">' + esc(f.sourcilla) + '</span><h2 class="sous-titre" style="margin-top:10px">' + f.titre + '</h2>' +
          '<p class="texte" style="margin:6px 0 0;font-weight:600">' + esc(f.format) + '</p>' +
          (t ? blocPrix(t, 'margin:10px 0 0') : '') +
          '<span class="lien" style="display:inline-flex;align-items:center;gap:6px;margin-top:12px">Voir le détail ' + ic('suite') + '</span></a>';
      }).join('') + '</div>' +

      '<section class="section"><p class="sourcilla">' + esc(o.faq.sourcilla) + '</p><h2 class="titre-moyen">' + esc(o.faq.titre) + '</h2>' + blocQuestions(o.faq.elements) + '</section>' +

      '<section class="section"><div class="carte carte-alt"><p class="sourcilla">' + esc(o.conclusion.sourcilla) + '</p><h2 class="titre-moyen">' + esc(o.conclusion.titre) + '</h2><p class="texte">' + o.conclusion.texte + '</p>' +
        '<div class="boutons">' + o.conclusion.boutons.map(function (x, i) { return bouton(x, i === 0 ? 'btn btn-primary' : 'btn btn-quiet'); }).join('') + '</div>' +
        '<div class="interlocuteur"><img src="' + esc(o.conclusion.interlocuteur.photo) + '" alt="" width="54" height="54"><div>' +
          '<span class="interlocuteur-nom serif">' + esc(o.conclusion.interlocuteur.nom) + '</span><br><span class="interlocuteur-role">' + o.conclusion.interlocuteur.role + '</span></div></div></div></section>' +

      '<section class="section"><h2 class="titre-moyen">Passer commande</h2><p class="texte">' + o.commande.texte + '</p>' +
        '<div class="boutons">' + TU.coordonnees.boutonRéserver + TU.coordonnees.boutonAppeler + TU.coordonnees.boutonEcrire + '</div>' +
        '<ul class="points" style="margin-top:14px">' + o.commande.confiance.map(function (f) { return puce(f.titre, esc(f.texte)); }).join('') + '</ul>' +
        '<p class="note" style="margin-top:14px">' + o.commande.note + '</p></section>';
    return { titre: 'Offres', onglet: '#/offres' };
  };

  TU.vues.offre = function (c, p) {
    var o = offres(), ids = o.offres.map(function (f) { return f.id; }), i = ids.indexOf(p.id), f = o.offres[i];
    if (!f) {
      c.innerHTML = '<p class="texte">Cette offre n\'existe plus sur le site, ou son adresse a changé.</p><p><a class="lien" href="#/offres">Toutes les offres</a></p>';
      return { titre: 'Offre introuvable', onglet: '#/offres' };
    }
    var t = tarif(f.id), suivante = o.offres[(i + 1) % o.offres.length];
    c.innerHTML =
      '<p class="sourcilla">' + esc(f.sourcilla) + '</p><h1 class="titre">' + f.titre + '</h1>' +
      '<p class="texte" style="font-weight:600">' + esc(f.format) + '</p>' +
      f.texte.map(function (x) { return '<p class="texte">' + x + '</p>'; }).join('') +
      '<ul class="critères">' + f.profil.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      '<div class="boutons">' + bouton(f.bouton) + '</div>' +
      '<section class="section"><div class="carte ' + (f.profonde ? 'carte-profonde sur-profond' : 'carte-alt') + '"><h2 class="titre-moyen">' + esc(f.panneau.titre) + '</h2>' +
        '<ul class="livres" style="margin-top:14px">' + f.panneau.points.map(function (x) { return '<li><span class="livres-point" aria-hidden="true"></span><span>' + x + '</span></li>'; }).join('') + '</ul>' +
        '<div class="encart"><b>' + esc(f.panneau.encart.titre) + '</b><span>' + f.panneau.encart.texte + '</span></div></div></section>' +
      (t ? '<section class="section"><div class="carte"><p class="sourcilla">Tarif</p>' + blocCommande(t) + '</div></section>' : '') +
      '<div class="boutons" style="margin-top:26px"><a class="btn btn-quiet" href="#/offres">' + ic('retour') + 'Toutes les offres</a>' +
        '<a class="btn btn-quiet" href="#/offres/' + esc(suivante.id) + '">Offre suivante\u00a0: ' + esc(sansBalises(suivante.titre)) + ic('suite') + '</a></div>';
    return { titre: sansBalises(f.titre), onglet: '#/offres' };
  };

  // ══════════════════════════════════════════════════════════════════════════
  //  Ressources et blog
  // ══════════════════════════════════════════════════════════════════════════

  var PAGES_A_LIRE = ['methode', 'resultats', 'patrick', 'faq', 'consultant-ia-versailles'];

  function ressources() {
    if (lu.ressources) return lu.ressources;
    var p = dans('ressources'), q = p.q, titreDiagnostics = q('.section > .container > h2');
    lu.ressources = {
      titre: texte(q('.page-hero h1')), lede: dedans(q('.page-hero p')),
      documents: p.tous('.dlcard').map(function (k) {
        var a = k.querySelector('a[download]'), note = k.querySelector('.dlmeta');
        return {
          etiquette: texte(k.querySelector('.tag')), titre: dedans(k.querySelector('h2')), texte: dedans(k.querySelector('p')),
          points: $$('ul li', k).map(texte), lien: { href: a.getAttribute('href'), libelle: texte(a) }, note: note ? relier(dedans(note)) : ''
        };
      }),
      diagnostics: {
        titre: texte(titreDiagnostics), texte: relier(dedans(titreDiagnostics.nextElementSibling)),
        boutons: $$('.reslinks a', p.racine).map(TU.lien)
      },
      appel: { titre: texte(q('.aia-cta h2')), texte: dedans(q('.aia-cta p')), lien: TU.lien(q('.aia-cta a')) }
    };
    return lu.ressources;
  }

  var blogEtat = { categorie: '*', recherche: '' };
  var ORDRE_THEMES = ['strategie', 'gouvernance', 'methode', 'roi', 'productivite', 'donnees'];

  function blog() {
    if (lu.blog) return lu.blog;
    var p = dans('blog'), q = p.q, une = q('.feature');
    var articles = p.tous('article[data-cat]').map(function (a) {
      var l = a.querySelector('h2 a, h3 a');
      return {
        id: l.getAttribute('href').replace(/\.html$/, ''), cle: a.getAttribute('data-cat'),
        categorie: texte(a.querySelector('.tag')).replace(/^À la une\s*·\s*/, ''),
        titre: dedans(l), texte: texte(a.querySelector('p:not(.meta)')), meta: texte(a.querySelector('.meta')), une: a.classList.contains('feature')
      };
    });
    var vus = {}, categories = [];
    articles.forEach(function (a) { if (!vus[a.cle]) { vus[a.cle] = 1; categories.push({ cle: a.cle, libelle: a.categorie }); } });
    // Les thèmes du site d'abord, dans son ordre ; puis ceux qu'il ne filtre pas encore.
    categories.sort(function (x, y) {
      var ix = ORDRE_THEMES.indexOf(x.cle), iy = ORDRE_THEMES.indexOf(y.cle);
      return (ix < 0 ? 99 : ix) - (iy < 0 ? 99 : iy) || x.libelle.localeCompare(y.libelle, 'fr');
    });
    var articleUne = articles.filter(function (a) { return a.une; })[0];
    lu.blog = {
      enTete: { sourcilla: texte(q('.pagehead .eyebrow')), titre: dedans(q('.pagehead h1')), lede: dedans(q('.pagehead .lede')) },
      articles: articles, categories: categories,
      une: une && articleUne ? {
        id: articleUne.id, etiquette: texte(une.querySelector('.tag')), titre: dedans(une.querySelector('h2 a')), texte: dedans(une.querySelector('p:not(.meta)')),
        meta: texte(une.querySelector('.meta')), bouton: TU.lien(une.querySelector('a.btn')), citation: dedans(une.querySelector('.feature-side p')), source: texte(une.querySelector('.feature-side .who'))
      } : null,
      conclusion: {
        sourcilla: texte(q('.close .eyebrow')), titre: texte(q('.close h2')), texte: relier(dedans(q('.close p'))),
        boutons: $$('.close-ctas a', p.racine).map(TU.lien)
      }
    };
    return lu.blog;
  }
  function rangeeArticle(a) {
    return '<a class="rangee" href="#/p/' + esc(a.id) + '"><span class="rangee-corps"><span class="blog-categorie">' + esc(a.categorie) + '</span>' +
      '<span class="rangee-titre">' + a.titre + '</span><span class="rangee-texte">' + esc(a.texte) + '</span>' +
      '<span class="rangee-texte" style="margin-top:6px">' + esc(a.meta) + '</span></span><span class="rangee-fin">' + ic('suite') + '</span></a>';
  }
  function visibles(b) {
    var q = blogEtat.recherche.trim().toLowerCase();
    return b.articles.filter(function (a) {
      return (blogEtat.categorie === '*' || a.cle === blogEtat.categorie) && (!q || (sansBalises(a.titre) + ' ' + a.texte).toLowerCase().indexOf(q) >= 0);
    });
  }

  function rendreBlog(c) {
    var b = blog(), liste = visibles(b);
    c.innerHTML =
      '<p class="sourcilla">' + esc(b.enTete.sourcilla) + '</p><h1 class="titre">' + b.enTete.titre + '</h1><p class="lede">' + b.enTete.lede + '</p>' +
      (b.une ? '<div class="carte carte-accent" style="margin-top:16px"><span class="etiquette etiquette-braise">' + esc(b.une.etiquette) + '</span>' +
        '<h2 class="titre-moyen" style="margin-top:10px"><a href="#/p/' + esc(b.une.id) + '" style="text-decoration:none">' + b.une.titre + '</a></h2>' +
        '<p class="texte">' + b.une.texte + '</p><p class="note">' + esc(b.une.meta) + '</p>' +
        '<div class="boutons" style="margin-top:12px">' + bouton(b.une.bouton) + '</div>' +
        '<blockquote class="citation" style="margin-top:14px;box-shadow:none;background:var(--paper)"><p style="font-size:1.04rem">' + esc(b.une.citation) + '</p>' +
          '<span class="citation-role">' + esc(b.une.source) + '</span></blockquote></div>' : '') +
      '<div class="champ" style="margin-top:18px"><label for="blog-recherche">Chercher un article</label>' +
        '<input id="blog-recherche" type="search" placeholder="Un mot du titre ou du résumé" value="' + esc(blogEtat.recherche) + '" autocomplete="off"></div>' +
      '<div class="reglette" role="group" aria-label="Filtrer par thème">' +
        '<button type="button" data-categorie="*" aria-pressed="' + (blogEtat.categorie === '*') + '">Tous <span class="silencieux">' + b.articles.length + '</span></button>' +
        b.categories.map(function (k) {
          return '<button type="button" data-categorie="' + esc(k.cle) + '" aria-pressed="' + (blogEtat.categorie === k.cle) + '">' + esc(k.libelle) +
            ' <span class="silencieux">' + b.articles.filter(function (a) { return a.cle === k.cle; }).length + '</span></button>';
        }).join('') + '</div>' +
      '<div class="rangees" data-liste>' + (liste.length ? liste.map(rangeeArticle).join('') : '<div class="vide">Aucun article ne correspond.</div>') + '</div>' +
      '<p class="note" data-compte style="margin-top:12px">' + TU.pluriel(liste.length, 'article') + (blogEtat.recherche.trim() ? ' pour «\u00a0' + esc(blogEtat.recherche.trim()) + '\u00a0»' : '') + '</p>' +
      '<section class="section"><div class="carte carte-alt"><p class="sourcilla">' + esc(b.conclusion.sourcilla) + '</p><h2 class="titre-moyen">' + esc(b.conclusion.titre) + '</h2><p class="texte">' + b.conclusion.texte + '</p>' +
        '<div class="boutons">' + b.conclusion.boutons.map(function (x, i) { return bouton(x, i === 0 ? 'btn btn-primary' : 'btn btn-quiet'); }).join('') + '</div></div></section>';

    $('#blog-recherche', c).addEventListener('input', function (e) {
      blogEtat.recherche = e.target.value;
      var v = visibles(b);
      $('[data-liste]', c).innerHTML = v.length ? v.map(rangeeArticle).join('') : '<div class="vide">Aucun article ne correspond.</div>';
      $('[data-compte]', c).textContent = TU.pluriel(v.length, 'article') + (blogEtat.recherche.trim() ? ' pour «\u00a0' + blogEtat.recherche.trim() + '\u00a0»' : '');
    });
    $('.reglette', c).addEventListener('click', function (e) {
      var k = e.target.closest('[data-categorie]');
      if (!k) return;
      blogEtat.categorie = k.getAttribute('data-categorie');
      rendreBlog(c);
    });
  }
  TU.vues.blog = function (c) { rendreBlog(c); return { titre: 'Le blog', onglet: '#/ressources' }; };

  TU.vues.ressources = function (c) {
    var r = ressources(), b = blog();
    c.innerHTML =
      '<p class="sourcilla">Ressources</p><h1 class="titre">' + esc(r.titre) + '</h1><p class="lede">' + r.lede + '</p>' +
      '<section class="section"><h2 class="titre-moyen">À télécharger</h2><div class="pile" style="margin-top:12px">' + r.documents.map(function (doc) {
        return '<div class="carte"><span class="etiquette">' + esc(doc.etiquette) + '</span><h3 class="sous-titre" style="margin-top:10px">' + doc.titre + '</h3><p class="texte">' + doc.texte + '</p>' +
          '<ul class="puces">' + doc.points.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
          '<a class="btn btn-primary btn-sm" href="' + esc(doc.lien.href) + '" download>' + ic('telecharger') + esc(doc.lien.libelle) + '</a>' +
          '<p class="note" style="margin-top:10px">' + doc.note + '</p></div>';
      }).join('') + '</div></section>' +
      '<section class="section"><h2 class="titre-moyen">' + esc(r.diagnostics.titre) + '</h2><p class="texte">' + r.diagnostics.texte + '</p>' +
        '<div class="rangees" style="margin-top:12px">' + r.diagnostics.boutons.map(function (x) {
          var morceaux = x.libelle.replace(/\s*→\s*$/, '').split(/\s*:\s*/);
          return rangee((TU.versRoute(x.href) || {}).route || '#/outils', /ai-act/.test(x.href) ? 'equilibre' : 'donnees', morceaux[0], '', morceaux.slice(1).join('\u00a0: '));
        }).join('') + '</div></section>' +
      '<section class="section"><h2 class="titre-moyen">À lire</h2><div class="rangees" style="margin-top:12px">' +
        rangee('#/ressources/blog', 'ressources', sansBalises(b.enTete.titre), '', TU.pluriel(b.articles.length, 'article') + ' de Patrick Langlais') +
        PAGES_A_LIRE.map(function (id) { return rangee('#/p/' + id, 'document', TU.lecteur.nomCourt(id), '', (C.pages[id] || {}).description || ''); }).join('') +
      '</div></section>' +
      '<section class="section"><div class="carte carte-accent"><h2 class="titre-moyen">' + esc(r.appel.titre) + '</h2><p class="texte">' + r.appel.texte + '</p>' +
        '<div class="boutons">' + bouton(r.appel.lien) + '</div></div></section>';
    return { titre: 'Ressources', onglet: '#/ressources' };
  };

  // ══════════════════════════════════════════════════════════════════════════
  //  Contact — lu dans contact.html ; le formulaire est envoyé au script du site
  // ══════════════════════════════════════════════════════════════════════════

  function contact() {
    if (lu.contact) return lu.contact;
    var p = dans('contact'), q = p.q, form = q('#contact-form');
    var libelleDe = function (ch) { var l = form.querySelector('label[for="' + ch.id + '"]'); return l ? texte(l) : ''; };
    var succes = q('#form-success'), distinction = q('.badge-award');
    var delai = $$('.reveal p', p.racine).filter(function (x) { return /^Réponse sous/.test(texte(x)); })[0];
    lu.contact = {
      etiquette: texte(q('.page-hero .label')),
      titre: dedans(q('.page-hero h1')), lede: dedans(q('.page-hero p')),
      distinction: distinction ? { titre: texte(distinction.querySelector('strong')), texte: TU.sans(distinction, '.badge-award-icon, strong') } : null,
      titreEtapes: texte(q('.step30').previousElementSibling),
      etapes: $$('.step30', p.racine).map(function (s) { return { titre: texte(s.querySelector('strong')), texte: TU.sans(s.querySelector('.step30-t'), 'strong') }; }),
      titreCoordonnees: texte(q('.c-item').previousElementSibling),
      coordonnees: $$('.c-item', p.racine).map(function (i) { return { libelle: texte(i.querySelector('.c-lbl')), valeur: relier(dedans(i.querySelector('.c-val'))) }; }),
      delai: delai ? texte(delai) : '',
      formulaire: {
        titre: texte(q('.form-card > h3')), texte: texte(q('.form-card > p')), envoyer: texte(form.querySelector('button[type="submit"]')),
        // Information RGPD affichée sous le bouton d'envoi (article 13 du RGPD), reprise du site.
        rgpd: dedans(form.querySelector('.form-rgpd')),
        champs: $$('input, select, textarea', form).filter(function (ch) { return ch.type !== 'hidden' && ch.name !== 'bot-field'; }).map(function (ch) {
          return {
            nom: ch.name, type: ch.tagName === 'SELECT' ? 'select' : ch.tagName === 'TEXTAREA' ? 'textarea' : ch.type,
            libelle: libelleDe(ch), indice: ch.getAttribute('placeholder') || '', auto: ch.getAttribute('autocomplete') || '', requis: ch.required,
            // Les listes du site commencent par une option de façade (« Choisir… », sans valeur) : l'appli pose la sienne.
            options: ch.tagName === 'SELECT' ? $$('option', ch).filter(function (o) { return o.value !== '' && texte(o); }).map(texte) : []
          };
        }),
        succes: succes ? { titre: texte(succes.querySelector('h3')), texte: texte(succes.querySelector('p')), bouton: TU.lien(succes.querySelector('a')) } : null
      },
      questions: $$('.faq-item', p.racine).map(function (i) { return { question: texte(i.querySelector('.faq-q span')), reponse: texte(i.querySelector('.faq-a-in')) }; })
    };
    return lu.contact;
  }

  TU.vues.contact = function (c) {
    var k = contact(), f = k.formulaire, co = TU.coordonnees;
    // Les champs courts vont deux par deux, comme sur le site ; listes et zone de texte en pleine largeur.
    var rangées = [], i = 0;
    while (i < f.champs.length) {
      var ch = f.champs[i];
      if (/^(text|email|tel)$/.test(ch.type) && f.champs[i + 1] && /^(text|email|tel)$/.test(f.champs[i + 1].type)) {
        rangées.push([ch, f.champs[i + 1]]); i += 2;
      } else { rangées.push([ch]); i++; }
    }
    var champ = function (x) {
      var id = 'ct-' + x.nom;
      var attrs = 'id="' + id + '" name="' + esc(x.nom) + '"' + (x.requis ? ' required' : '') + (x.auto ? ' autocomplete="' + esc(x.auto) + '"' : '');
      var controle = x.type === 'select'
        ? '<select ' + attrs + '><option value="">Choisir…</option>' + x.options.map(function (o) { return '<option>' + esc(o) + '</option>'; }).join('') + '</select>'
        : x.type === 'textarea'
          ? '<textarea ' + attrs + (x.indice ? ' placeholder="' + esc(x.indice) + '"' : '') + '></textarea>'
          : '<input type="' + esc(x.type) + '" ' + attrs + (x.indice ? ' placeholder="' + esc(x.indice) + '"' : '') + '>';
      return '<div class="champ"><label for="' + id + '">' + esc(x.libelle) + '</label>' + controle + '</div>';
    };
    var libelleEnvoyer = f.envoyer.replace(/\s*-+>?\s*$/, '');
    c.innerHTML =
      '<p class="sourcilla">' + esc(k.etiquette) + '</p><h1 class="titre">' + k.titre.replace(/class="grad-text"/g, 'class="accent"') + '</h1><p class="lede">' + k.lede + '</p>' +
      '<div class="boutons" style="margin-top:16px">' + co.boutonRéserver + co.boutonAppeler + co.boutonEcrire + '</div>' +
      '<h2 class="sourcilla" style="margin:22px 0 10px">' + esc(k.titreCoordonnees) + '</h2>' +
      '<div class="coordonees">' + k.coordonnees.map(function (x) {
        var icone = /mailto:/.test(x.valeur) ? 'courriel' : /tel:/.test(x.valeur) ? 'telephone' : 'lieu';
        return '<div class="coordonee">' + ic(icone) + '<div><small>' + esc(x.libelle) + '</small>' + x.valeur + '</div></div>';
      }).join('') + '</div>' +
      '<p class="note" style="margin-top:10px">' + esc(k.delai) + '</p>' +

      '<section class="section"><div class="carte">' +
        (k.distinction ? '<p class="note" style="margin-bottom:14px"><strong style="color:var(--ink)">' + esc(k.distinction.titre) + '</strong><br>' + esc(k.distinction.texte) + '</p>' : '') +
        '<h2 class="titre-moyen">' + esc(k.titreEtapes) + '</h2><ol class="etapes">' +
        k.etapes.map(function (e, n) { return '<li><span class="etape-num">' + (n + 1) + '</span><div><h3>' + esc(e.titre) + '</h3><p>' + esc(e.texte) + '</p></div></li>'; }).join('') + '</ol></div></section>' +

      '<section class="section"><div class="carte"><h2 class="titre-moyen">' + esc(f.titre) + '</h2><p class="texte">' + esc(f.texte) + '</p>' +
        '<form data-contact novalidate><p class="erreur-formulaire" role="alert" hidden></p>' +
          rangées.map(function (r) { return '<div class="' + (r.length === 2 ? 'champ-ligne' : '') + '">' + r.map(champ).join('') + '</div>'; }).join('') +
          '<button type="submit" class="btn btn-primary">' + esc(libelleEnvoyer) + ic('suite') + '</button>' +
        (f.rgpd ? '<p class="note" style="margin-top:12px">' + relier(f.rgpd) + '</p>' : '') + '</form>' +
        (f.succes ? '<div class="carte carte-accent" data-succes hidden style="box-shadow:none"><h3 class="titre-moyen">' + esc(f.succes.titre) + '</h3><p class="texte">' + esc(f.succes.texte) + '</p>' +
          bouton(f.succes.bouton, 'btn btn-quiet btn-sm') + '</div>' : '') +
      '</div></section>' +

      '<section class="section"><h2 class="titre-moyen">Questions fréquentes</h2>' + blocQuestions(k.questions) + '</section>';

    $('form', c).addEventListener('submit', function (e) {
      e.preventDefault();
      var formulaire = e.target, erreur = $('.erreur-formulaire', formulaire);
      var valeurs = { 'bot-field': '' };
      f.champs.forEach(function (x) { var el = formulaire.elements[x.nom]; valeurs[x.nom] = el ? el.value.trim() : ''; });
      var premier = formulaire.elements.nom, email = formulaire.elements.email;
      var refuser = function (message, cible) { erreur.innerHTML = message; erreur.hidden = false; if (cible) cible.focus(); };
      if (!valeurs.nom || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valeurs.email)) {
        return refuser('Un prénom/nom et un email valide sont nécessaires.', valeurs.nom ? email : premier);
      }
      var boutonEnvoyer = $('button[type="submit"]', formulaire);
      boutonEnvoyer.disabled = true; boutonEnvoyer.textContent = 'Envoi en cours…';
      var pret = navigator.onLine ? TU.envoyer(valeurs) : Promise.reject(new Error('hors ligne'));
      pret.then(function () { formulaire.hidden = true; $('[data-succes]', c).hidden = false; })
        .catch(function () {
          var courriel = valeurs.nom + (valeurs.entreprise ? ' — ' + valeurs.entreprise : '') + '\n' + valeurs.email + (valeurs.tel ? '\n' + valeurs.tel : '') + '\n\n' + valeurs.contexte;
          refuser('Une erreur est survenue, ou vous êtes hors ligne. Écrivez directement à <a class="lien" href="mailto:' + esc(co.email) + '?subject=' + encodeURIComponent('Échange avec Think\'UP') +
            '&body=' + encodeURIComponent(courriel) + '">Patrick</a>\u00a0: votre message est préparé.');
        })
        .finally(function () { boutonEnvoyer.disabled = false; boutonEnvoyer.innerHTML = esc(libelleEnvoyer) + ic('suite'); });
    });
    return { titre: 'Contact', onglet: '#/contact' };
  };

  // ══════════════════════════════════════════════════════════════════════════
  //  Lecture d'une page du site (articles, méthode, résultats, pages légales…)
  // ══════════════════════════════════════════════════════════════════════════

  var LEGALES = ['mentions-legales', 'politique-confidentialite', 'cgv'];
  TU.vues.lecture = function (c, p) {
    var id = p.page;
    if (!C.pages[id]) {
      c.innerHTML = '<p class="texte">Cette page n\'est plus sur le site, ou son adresse a changé.</p><p><a class="lien" href="#/">Retour à l\'accueil</a></p>';
      return { titre: 'Page introuvable' };
    }
    TU.lecteur.afficher(c, id);
    c.insertAdjacentHTML('beforeend',
      '<p class="note" style="margin-top:22px">Page de <a class="lien" href="' + esc(D.site + '/' + id + '.html') + '" target="_blank" rel="noopener">think-up.fr</a>' + ic('externe') +
      ', mise à jour le ' + TU.fmtDate(TU.dateContenu()) + '.</p>');
    // En barre et dans l'onglet du navigateur : le nom court de la page (« Méthode Index Iceberg »),
    // la page gardant son propre titre complet en tête.
    return { titre: TU.lecteur.nomCourt(id), onglet: LEGALES.indexOf(id) >= 0 ? null : '#/ressources', lecture: true };
  };
})(window.TU);
