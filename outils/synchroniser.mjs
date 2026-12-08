#!/usr/bin/env node
// Think'UP — synchronisation de l'appli avec le site think-up.fr.
//
// Relit le site, en extrait le contenu et les données des outils, puis régénère
// les fichiers générés de l'appli :
//   appli/js/donnees.js   (questions, barèmes, coordonnées, boutique)
//   appli/js/contenu.js   (corps des pages, feuilles de style du site)
//   appli/img/, appli/documents/
//
// Les fichiers écrits à la main (coque, vues, styles de l'appli) ne sont jamais
// touchés. En cas de changement de structure d'une page, le script s'arrête et
// nomme la page en cause : il ne produit jamais un contenu à moitié vide.
//
//   node outils/synchroniser.mjs            télécharge le site, puis régénère
//   node outils/synchroniser.mjs --local    régénère depuis site-src/ déjà téléchargé

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = (process.env.SITE_URL || 'https://think-up.fr').replace(/\/+$/, '');
const SOURCE = path.join(RACINE, 'site-src');
const APPLI = path.join(RACINE, 'appli');
const LOCAL = process.argv.includes('--local');

// Pages traitées autrement que comme simples pages de lecture.
const SPECIALES = new Set(['index', 'offres', 'boutique', 'contact', 'ressources', 'blog', 'diagnostic', 'ai-act', 'rgpd']);
// Pages de lecture dont l'appli a besoin dès l'ouverture : le simulateur de retour applique la
// méthode de cet article et s'en présente sur l'accueil. Elles restent des pages de lecture.
const NECESSAIRES_DEMARRAGE = new Set(['calculer-roi-ia']);
const FEUILLES = { v2: 'style-v2.css', legacy: 'style-legacy.css', conformite: 'conformite.css' };
// Images du site que l'appli affiche hors des pages de lecture (les pages de lecture référencent
// elles-mêmes les leurs). Les icônes de l'appli, elles, sont produites par generer-icones.py.
const IMAGES_FIXES = ['patrick-portrait.webp', 'patrick-portrait-sm.webp'];

const log = (...a) => console.log(...a);

function dec(s) {
  return String(s || '')
    .replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0?39;|&rsquo;|&apos;/g, "'").replace(/&mdash;/g, '—')
    .replace(/&rarr;/g, '→').replace(/&larr;/g, '←').replace(/&middot;/g, '·').trim();
}

function bloquer(message) {
  console.error('\nSYNCHRONISATION INTERROMPUE\n' + message + '\n\nAucun fichier de l\'appli n\'a été modifié.');
  process.exit(1);
}

// ── Téléchargement ────────────────────────────────────────────────────────────

async function obtenir(url) {
  // Le cache du CDN peut garder une page une heure : le paramètre force le passage à l'origine.
  const sep = url.includes('?') ? '&' : '?';
  const res = await fetch(url + sep + 'synchro=' + Date.now(), { cache: 'no-store', headers: { 'user-agent': 'ThinkUP-appli-sync/1.0' } });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' — ' + url);
  return Buffer.from(await res.arrayBuffer());
}

async function telecharger(url, dest) {
  const buf = await obtenir(url);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
  return buf;
}

async function phaseTelechargement() {
  log('Téléchargement du site…');
  const sitemap = (await telecharger(SITE + '/sitemap.xml', path.join(SOURCE, 'sitemap.xml'))).toString('utf8');
  const pages = [...sitemap.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)]
    .map(m => m[1].replace(SITE + '/', '').replace(/\.html?$/, '').replace(/^$/, 'index'))
    .filter(id => /^[\w-]+$/.test(id));
  if (pages.length < 10) bloquer('Le sitemap ne contient que ' + pages.length + ' pages : structure inattendue, je ne continue pas.');
  const ids = [...new Set(pages)];

  // Deux passes : les pages d'abord, pour connaître les images qu'elles référencent.
  for (const id of ids) {
    const fichier = path.join(SOURCE, id + '.html');
    await telecharger(SITE + '/' + (id === 'index' ? 'index.html' : id + '.html'), fichier);
  }
  // Pages reliées par le site mais absentes du plan de site (une version archivée des conditions
  // générales, par exemple). On les reprend aussi : sinon, leurs liens ne mèneraient nulle part
  // hors ligne. On suit les liens d'une page à l'autre jusqu'à ce qu'il n'y en ait plus de nouvelles.
  let reliees = 0;
  for (let passe = 0; passe < 5; passe++) {
    const trouvees = new Set();
    for (const id of ids) {
      for (const m of fs.readFileSync(path.join(SOURCE, id + '.html'), 'utf8').matchAll(/href="([\w-]+)\.html"/g)) trouvees.add(m[1]);
    }
    const nouvelles = [...trouvees].filter(id => !ids.includes(id));
    if (!nouvelles.length) break;
    for (const id of nouvelles) {
      try {
        await telecharger(SITE + '/' + id + '.html', path.join(SOURCE, id + '.html'));
        ids.push(id);
        reliees++;
      } catch (e) {
        log('  Remarque : page « ' + id + '.html » reliée par le site mais injoignable (' + e.message + ') : non reprise.');
      }
    }
  }
  if (reliees) log('  ' + reliees + ' page(s) reliée(s) par le site, absente(s) du plan de site, reprise(s).');
  for (const nom of Object.values(FEUILLES)) await telecharger(SITE + '/' + nom, path.join(SOURCE, nom));
  await telecharger(SITE + '/boutique-config.js', path.join(SOURCE, 'boutique-config.js'));
  for (const nom of IMAGES_FIXES) await telecharger(SITE + '/' + nom, path.join(SOURCE, nom));

  const referencing = new Set();
  for (const id of ids) {
    const html = fs.readFileSync(path.join(SOURCE, id + '.html'), 'utf8');
    for (const m of extrairePrincipal(html).matchAll(/\b(?:src|href|poster|srcset)="([^"]+)"/g)) {
      const u = m[1];
      if (/^(?:documents\/)?[\w.-]+\.(png|jpe?g|webp|svg|gif|pdf|ico)$/i.test(u)) referencing.add(path.posix.basename(u));
    }
  }
  for (const u of referencing) {
    const dest = path.join(SOURCE, /\.pdf$/i.test(u) ? path.join('documents', u) : IMAGES_FIXES.includes(u) ? u : path.join('img', u));
    await telecharger(SITE + '/' + (/\.pdf$/i.test(u) ? 'documents/' : '') + u, dest);
  }
  log('  ' + ids.length + ' pages, ' + referencing.size + ' fichier(s) référencé(s) par le contenu.');
  return ids;
}

// ── Analyse d'une page ───────────────────────────────────────────────────────

function extrairePrincipal(html) {
  const i = html.indexOf('<main');
  const j = html.indexOf('</main>', i);
  if (i < 0 || j < 0) return '';
  return html.slice(html.indexOf('>', i) + 1, j);
}

function analyserPage(html, id) {
  const titre = dec((html.match(/<title>([^<]*)<\/title>/) || [])[1]) || id;
  const description = dec((html.match(/<meta\s+name="description"\s+content="([^"]*)"/) || [])[1]);
  const tete = html.slice(0, html.indexOf('</head>') > 0 ? html.indexOf('</head>') : html.length);
  const css = [...tete.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1].trim()).join('\n');
  const bases = ['v2'];
  if (/<link[^>]+style-legacy\.css/.test(tete)) bases.push('legacy');
  if (/<link[^>]+conformite\.css/.test(tete)) bases.push('conformite');

  let principal = extrairePrincipal(html);
  if (!principal.trim()) bloquer('Page « ' + id + '.html » : la balise <main> est vide ou absente.');
  principal = principal
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s+/g, ' '); // le site est indenté à la main : on compresse les sauts de ligne, le HTML s'en fiche

  return { titre, description, css, bases, principal };
}

// Remplace les adresses relatives (images, documents) par les fichiers embarqués dans l'appli.
function reecrireAdresses(principal, pieces) {
  return principal.replace(/\b(src|href|poster|srcset)="([^"]*)"/g, (tout, attr, url) => {
    if (/^(#|https?:|mailto:|tel:|data:)/i.test(url)) return tout;
    if (url.startsWith('/')) return attr + '="' + SITE + url + '"';
    if (/^[\w-]+\.html(#[\w%.-]*)?$/i.test(url)) return tout; // lien interne : géré par le routeur de l'appli
    if (url.endsWith('/')) return attr + '="' + SITE + '/' + url + '"'; // dossier du site (ex. « appli/ ») : lien absolu
    // Seuls les documents PDF sont rangés dans un sous-dossier du site ; toute autre adresse
    // relative « profonde » (inattendue) reste pointée vers le site, en absolu.
    if (path.posix.dirname(url) !== '.' && !/^documents\/[\w.-]+\.pdf$/i.test(url)) return attr + '="' + SITE + '/' + url + '"';
    const fichier = path.posix.basename(url);
    const cible = IMAGES_FIXES.includes(fichier) ? 'img/' + fichier : /\.pdf$/i.test(fichier) ? 'documents/' + fichier : 'img/site/' + fichier;
    pieces[fichier] = cible;
    if (attr === 'srcset') {
      // srcset="a.png 1x, b.png 2x" : on réécrit chaque adresse.
      return attr + '="' + url.split(',').map(m => m.trim().replace(/^(\S+)/, (u) => (/^https?:/i.test(u) ? u : cible))).join(', ') + '"';
    }
    return attr + '="' + cible + '"';
  });
}

// ── Données des outils (extraites telles quelles du code du site) ────────────

function entre(html, debut, fin, page) {
  const i = html.indexOf(debut);
  if (i < 0) bloquer('Page « ' + page + ' » : bloc « ' + debut + ' » introuvable. La logique de l\'outil a été déplacée ou réécrite.');
  const j = html.indexOf(fin, i);
  if (j < 0) bloquer('Page « ' + page + ' » : fin du bloc « ' + debut + ' » introuvable.');
  return html.slice(i, j);
}

// Une fonction déclarée à la colonne 0 : de sa signature à l'accolade fermante à la colonne 0.
function fonction(html, signature, page) {
  return entre(html, signature, '\n}\n', page) + '\n}\n';
}

function motif(html, re, page, libelle) {
  const m = html.match(re);
  if (!m) bloquer('Page « ' + page + ' » : « ' + libelle + ' » introuvable.');
  return m[0];
}

function evaluer(source, page, nom) {
  try {
    return new Function('opt', '"use strict";\n' + source + '\n;return ' + nom + ';')((t, s) => ({ t, s }));
  } catch (e) {
    bloquer('Page « ' + page + ' » : les données de l\'outil n\'ont pas pu être lues (' + e.message + ').');
  }
}

function donneesOutils(pages) {
  const lireOutil = (nom) => fs.readFileSync(path.join(SOURCE, nom), 'utf8').replace(/\r\n/g, '\n');
  const diag = lireOutil('diagnostic.html');
  const donneesIceberg = entre(diag, 'var DIMS=', '/* ── ÉTAT ── */', 'diagnostic.html');
  const iceberg = evaluer(donneesIceberg, 'diagnostic.html', '({DIMS,QUESTIONS,PALIERS,PRIO})');
  const c = (re) => {
    const m = diag.match(re);
    if (!m) bloquer('Page « diagnostic.html » : constante ' + re.source + ' introuvable.');
    return Number(m[1]);
  };
  iceberg.HOURLY = c(/var HOURLY=([\d.]+)/);
  iceberg.HOURS_YEAR = c(/HOURS_YEAR=(\d+)/);
  iceberg.RAMP = c(/var RAMP=([\d.]+)/);
  if (!iceberg.QUESTIONS.length || !Object.keys(iceberg.DIMS).length) bloquer('Page « diagnostic.html » : questionnaire vide.');
  // Le calcul du score et les formats de nombres sont exécutés tels quels : l'appli ne les réécrit pas.
  iceberg.CALCUL_SRC = donneesIceberg + fonction(diag, 'function compute(){', 'diagnostic.html');
  iceberg.FORMATS_SRC = fonction(diag, 'function fmt(n)', 'diagnostic.html'); // fmt et fmtK se suivent

  // Les étapes (questions et enchaînement) et le résultat (qualification et obligations) portent des
  // fonctions : leur code source est recopié tel quel, pour que l'appli suive exactement le site —
  // y compris sur les textes juridiques, qui ne sont jamais recopiés à la main.
  const sourceEtapes = (html, page) => entre(html, 'var STEPS={', '\n};', page) + '\n};';
  const sourceCommun = (html, page) => motif(html, /var MONTHS=\[[^\]]*\];\s*function fdate\(iso\)\{[^\n]*\}/, page, 'MONTHS / fdate') + '\n' + motif(html, /function esc\(s\)\{[^\n]*\}/, page, 'esc');

  const act = lireOutil('ai-act.html');
  const sourceAct = sourceEtapes(act, 'ai-act.html');
  const iaact = {
    STEPS: evaluer(sourceAct, 'ai-act.html', 'STEPS'),
    STEPS_SRC: sourceAct,
    RESULTAT_SRC: fonction(act, 'function result(){', 'ai-act.html'),
    COMMUN_SRC: sourceCommun(act, 'ai-act.html'),
    // Le décompte d'échéances et la phrase d'état du droit que la page affiche : repris tel quel.
    COMPTEUR_SRC: entre(act, 'var DEADLINES=[', '\n})();\n', 'ai-act.html') + '\n})();\n',
    ORDER: evaluer(entre(act, 'var ORDER=', ';', 'ai-act.html') + ';', 'ai-act.html', 'ORDER'),
    DEADLINES: evaluer(entre(act, 'var DEADLINES=[', '\n];', 'ai-act.html') + '\n];', 'ai-act.html', 'DEADLINES'),
  };

  const rg = lireOutil('rgpd.html');
  const sourceRg = sourceEtapes(rg, 'rgpd.html');
  const rgpd = {
    STEPS: evaluer(sourceRg, 'rgpd.html', 'STEPS'),
    STEPS_SRC: sourceRg,
    RESULTAT_SRC: fonction(rg, 'function result(){', 'rgpd.html'),
    COMMUN_SRC: sourceCommun(rg, 'rgpd.html'),
    ORDER: evaluer(entre(rg, 'var ORDER=', ';', 'rgpd.html') + ';', 'rgpd.html', 'ORDER'),
    BASES: evaluer(entre(rg, 'var BASES={', ';', 'rgpd.html') + ';', 'rgpd.html', 'BASES'),
  };
  for (const [nom, o] of [['ia-act', iaact], ['rgpd', rgpd]]) {
    for (const id of o.ORDER) if (!o.STEPS[id]) bloquer('Outil « ' + nom + ' » : l\'étape « ' + id + ' » figure dans ORDER mais pas dans STEPS.');
  }

  return { iceberg, iaact, rgpd };
}

function coordonnees(html) {
  const premier = (re) => { const m = html.match(re); return m ? m[1] : ''; };
  const tel = premier(/href="tel:([^"]+)"/);
  const c = {
    email: premier(/href="mailto:([^"]+)"/),
    tel,
    calendly: premier(/href="(https:\/\/calendly\.com\/[^"]+)"/),
    linkedin: premier(/href="(https:\/\/(?:www\.)?linkedin\.com\/[^"]+)"/),
  };
  for (const [k, v] of Object.entries(c)) if (!v) bloquer('Coordonnée « ' + k + ' » introuvable dans le pied de page du site.');
  c.telAffiche = tel.replace(/^\+33/, '+33 ').replace(/(\d)(?=(\d{2})+\b)/g, '$1 ').replace(/\s+$/, '');
  return c;
}

function configurationBoutique() {
  const src = fs.readFileSync(path.join(SOURCE, 'boutique-config.js'), 'utf8');
  try {
    return new Function('window', src + '\n;return window.BOUTIQUE_CONFIG;')({});
  } catch (e) {
    bloquer('boutique-config.js illisible (' + e.message + ').');
  }
}

// ── Génération ───────────────────────────────────────────────────────────────

// Sérialisation sure pour un fichier <script> classique : aucun « </script> » ne peut se retrouver dans les chaînes.
function js(v) {
  return JSON.stringify(v)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

// L'écran d'entrée de l'accueil tel qu'il s'affiche avant les scripts, écrit en dur dans index.html
// entre les deux repères « ACCUEIL ». Même source que l'écran affiché par l'appli : la page d'accueil
// du site, dont on reprend l'accroche (surtitre, titre, premiers paragraphes) et le portrait — sans
// les boutons, qui demandent les liens de l'appli. Si la page change de mise en forme et qu'on ne
// s'y retrouve plus, on ne écrit rien : l'appli affichera alors seulement un message d'attente.
function accueilStatique(principal) {
  const prendre = (re) => { const m = re.exec(principal); return m ? m[1].trim() : null; };
  const surtitre = prendre(/<p class="eyebrow">(.*?)<\/p>/);
  const titre = prendre(/<h1 class="serif"[^>]*>(.*?)<\/h1>/);
  const paragraphes = [...principal.matchAll(/<p class="(hero-key|lede)"[^>]*>(.*?)<\/p>/g)].map((m) => ({ classe: m[1], html: m[2].trim() }));
  const portrait = principal.match(/<img src="([^"]+)" alt="([^"]*)"[^>]*>\s*<figcaption/);
  const legende = prendre(/<figcaption[^>]*>(.*?)<\/figcaption>/);
  if (!surtitre || !titre || paragraphes.length < 2 || !portrait || /<a\b/.test(titre + paragraphes.map((p) => p.html).join(''))) return null;
  return '<section class="heros">' +
    '<div><p class="sourcilla">' + surtitre + '</p><h1 class="titre">' + titre + '</h1>' +
    paragraphes.slice(0, 4).map((p) => '<p class="' + (p.classe === 'hero-key' ? 'texte-accroche' : 'lede') + '">' + p.html + '</p>').join('') +
    '</div>' +
    '<figure><img src="' + portrait[1] + '" alt="' + portrait[2] + '" width="220" height="275" fetchpriority="high">' +
    (legende ? '<figcaption>' + legende + '</figcaption>' : '') + '</figure>' +
    '</section>';
}

function phaseGeneration(ids) {
  const pieces = {};
  const pages = {};
  for (const id of ids) {
    const page = analyserPage(fs.readFileSync(path.join(SOURCE, id + '.html'), 'utf8'), id);
    page.principal = reecrireAdresses(page.principal, pieces);
    page.lecture = !SPECIALES.has(id);
    pages[id] = page;
  }

  // Toute l'analyse passe avant la première écriture : en cas d'arrêt, l'appli reste intacte.
  const sourceDe = (origine) => {
    // Même rangement que la phase de téléchargement : images fixes à plat, autres images dans img/, PDF dans documents/.
    const src = IMAGES_FIXES.includes(origine) ? path.join(SOURCE, origine)
      : path.join(SOURCE, /\.pdf$/i.test(origine) ? 'documents' : 'img', origine);
    if (!fs.existsSync(src)) bloquer('Fichier référencé par une page mais non téléchargé : ' + origine + ' (relancez sans --local).');
    return src;
  };
  const aCopier = new Map(Object.entries(pieces).map(([origine, cible]) => [cible, sourceDe(origine)]));
  for (const nom of IMAGES_FIXES) aCopier.set('img/' + nom, sourceDe(nom));

  const css = {};
  for (const [cle, nom] of Object.entries(FEUILLES)) {
    const fichier = path.join(SOURCE, nom);
    if (!fs.existsSync(fichier)) bloquer('Feuille de style « ' + nom + ' » absente de site-src/ (relancez sans --local).');
    css[cle] = fs.readFileSync(fichier, 'utf8');
  }

  // Les fichiers générés portent une date (celle de la synchronisation qui a changé leur contenu :
  // voir « Écritures »), en première clé pour qu'elle se lise d'un coup d'œil.
  const synchro = new Date().toISOString();
  const donnees = {
    site: SITE,
    coordonnees: coordonnees(fs.readFileSync(path.join(SOURCE, 'index.html'), 'utf8')),
    boutique: configurationBoutique(),
    ...donneesOutils(pages),
  };
  // Deux fichiers de contenu. L'un tient ce dont l'appli a besoin dès l'ouverture : les pages que
  // ses écrans reprennent (accueil, offres, contact…). L'autre tient les pages de lecture du site
  // (articles, méthode, pages légales) : l'appli les charge après le premier affichage, pour
  // commencer plus vite — et les range aussitôt pour qu'elles soient là hors ligne.
  // Exception : l'article dont le simulateur de retour tire sa méthode, utilisé dès l'accueil.
  const pagesEcrans = {}, pagesLecture = {};
  for (const [id, page] of Object.entries(pages)) (page.lecture && !NECESSAIRES_DEMARRAGE.has(id) ? pagesLecture : pagesEcrans)[id] = page;
  if (!Object.keys(pagesLecture).length) bloquer('Aucune page de lecture trouvée parmi les pages du site.');
  const contenu = { site: SITE, css, lecture: Object.keys(pagesLecture), pages: pagesEcrans };
  const pagesALire = { pages: pagesLecture };

  // JSON ne sait pas porter des fonctions : les étapes passent par un marqueur, remplacé par leur code source.
  const marqueur = { iaact: '"__ETAPES_IAACT__"', rgpd: '"__ETAPES_RGPD__"' };
  const brut = { iaact: { STEPS: donnees.iaact.STEPS_SRC }, rgpd: { STEPS: donnees.rgpd.STEPS_SRC } };
  donnees.iaact.STEPS = marqueur.iaact.slice(1, -1);
  donnees.rgpd.STEPS = marqueur.rgpd.slice(1, -1);
  delete donnees.iaact.STEPS_SRC;
  delete donnees.rgpd.STEPS_SRC;
  const codeEtapes = (source) => '(function(){var opt=function(t,s){return{t:t,s:s}};\n' + source + '\nreturn STEPS;})()';
  const texteDonnees = (date) => js({ synchro: date, ...donnees })
    .replace(marqueur.iaact, () => codeEtapes(brut.iaact.STEPS))
    .replace(marqueur.rgpd, () => codeEtapes(brut.rgpd.STEPS));

  // ── Écritures ──
  for (const [cible, src] of aCopier) {
    const dest = path.join(APPLI, cible);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
  fs.mkdirSync(path.join(APPLI, 'js'), { recursive: true });
  const empreinte = (nom) => createHash('sha1').update(fs.readFileSync(path.join(APPLI, 'js', nom))).digest('hex').slice(0, 10);
  // Un fichier généré ne change que si son contenu change : sa date est celle de la synchronisation
  // qui a produit ce contenu, pas celle d'aujourd'hui. Son adresse porte l'empreinte de ce contenu
  // (voir juste après) : inchangé, il garde la même adresse, et les applications déjà installées ne
  // retéléchargent rien lors d'une remise en ligne sans changement.
  const ecrire = (nom, globale, corps) => {
    const chemin = path.join(APPLI, 'js', nom);
    const actuel = fs.existsSync(chemin) ? fs.readFileSync(chemin, 'utf8') : '';
    const precedente = (/— synchronisé le (\S+)\./.exec(actuel) || [])[1];
    const texte = (date) => '// Fichier généré par outils/synchroniser.mjs — ne pas modifier à la main.\n// Source : ' + SITE + ' — synchronisé le ' + date + '.\n' + globale + ' = ' + corps(date) + ';\n';
    fs.writeFileSync(chemin, texte(precedente && texte(precedente) === actuel ? precedente : synchro));
  };
  ecrire('donnees.js', 'window.TU_DONNEES', texteDonnees);
  ecrire('pages.js', 'window.TU_PAGES', (date) => js({ synchro: date, ...pagesALire }));
  // L'appli charge elle-même les pages de lecture, à l'adresse datée inscrite dans contenu.js.
  contenu.pagesUrl = 'js/pages.js?v=' + empreinte('pages.js');
  ecrire('contenu.js', 'window.TU_CONTENU', (date) => js({ synchro: date, ...contenu }));

  // L'adresse de ces fichiers porte l'empreinte de leur contenu : dès qu'ils changent, l'adresse
  // change, et chaque navigateur recharge la nouvelle version au lieu de garder l'ancienne en
  // cache. Un fichier inchangé garde la même adresse.
  const index = path.join(APPLI, 'index.html');
  if (fs.existsSync(index)) {
    const hero = pages.index ? accueilStatique(pages.index.principal) : null;
    fs.writeFileSync(index, fs.readFileSync(index, 'utf8')
      .replace(/js\/donnees\.js\?v=[^"']*/, () => 'js/donnees.js?v=' + empreinte('donnees.js'))
      .replace(/js\/contenu\.js\?v=[^"']*/, () => 'js/contenu.js?v=' + empreinte('contenu.js'))
      .replace(/(<!-- ACCUEIL:DÉBUT -->)[\s\S]*?(<!-- ACCUEIL:FIN -->)/, (tout, debut, fin) => debut + (hero ? '\n        ' + hero + '\n        ' : '') + fin));
    if (!hero) log('  Remarque : écran d\'entrée de l\'accueil non reconnu dans la page d\'accueil du site — l\'appli n\'affichera qu\'un message d\'attente avant les scripts.');
  }

  // Inventaire des images et documents embarqués. Le service worker le lit pour tout mettre en cache
  // dès la première visite : l'appli est entièrement disponible hors ligne, images comprises.
  const lister = (dossier) => {
    const base = path.join(APPLI, dossier);
    if (!fs.existsSync(base)) return [];
    const trouves = [];
    const visiter = (d, relatif) => {
      for (const nom of fs.readdirSync(d).sort()) {
        const enfant = path.join(d, nom);
        if (fs.statSync(enfant).isDirectory()) visiter(enfant, relatif + nom + '/');
        else trouves.push(relatif + nom);
      }
    };
    visiter(base, dossier + '/');     // chemins relatifs à la racine de l'appli : « img/… », « documents/… »
    return trouves;
  };
  const inventaire = [...lister('img'), ...lister('documents')];
  if (!inventaire.length) bloquer('Aucune image trouvée dans appli/img : lancez d\'abord outils/generer-icones.py.');
  // « scripts » : les fichiers que la page ne référence pas (l\'appli les charge elle-même) et que le
  // service worker doit pourtant mettre en cache pour que tout soit disponible hors ligne.
  fs.writeFileSync(path.join(APPLI, 'fichiers.json'), JSON.stringify({ scripts: [contenu.pagesUrl], fichiers: inventaire }, null, 1) + '\n');

  const taille = (f) => Math.round(fs.statSync(path.join(APPLI, 'js', f)).size / 1024);
  const lecture = ids.filter(id => pages[id].lecture);
  log('Généré : js/donnees.js (' + taille('donnees.js') + ' Ko), js/contenu.js (' + taille('contenu.js') + ' Ko), js/pages.js (' + taille('pages.js') + ' Ko), ' + Object.keys(pieces).length + ' fichier(s) de contenu, fichiers.json (' + inventaire.length + ' images et documents).');
  // Même comptage que outils/controle-generation.mjs : une page de lecture nécessaire dès l'ouverture
  // (NECESSAIRES_DEMARRAGE) reste une page de lecture, mais ne compte pas parmi celles chargées ensuite.
  log('  ' + lecture.length + ' pages de lecture (' + lecture.filter((id) => !NECESSAIRES_DEMARRAGE.has(id)).length + ' chargées après le premier affichage), ' + (ids.length - lecture.length) + ' pages reprises dans les écrans de l\'appli.');
}

async function main() {
  if (!LOCAL) {
    if (fs.existsSync(SOURCE)) fs.rmSync(SOURCE, { recursive: true, force: true });
    fs.mkdirSync(SOURCE, { recursive: true });
  } else if (!fs.existsSync(path.join(SOURCE, 'index.html'))) {
    bloquer('Dossier site-src/ vide : lancez d\'abord le script sans --local.');
  }
  const ids = LOCAL
    ? fs.readdirSync(SOURCE).filter(n => n.endsWith('.html')).map(n => n.replace(/\.html$/, '')).sort((a, b) => (a === 'index' ? -1 : b === 'index' ? 1 : a.localeCompare(b)))
    : await phaseTelechargement();
  phaseGeneration(ids);
}

main().catch(e => bloquer(String(e && e.message || e)));
