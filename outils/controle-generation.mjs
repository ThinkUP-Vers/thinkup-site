#!/usr/bin/env node
// Contrôle de la génération : relit les fichiers générés et vérifie qu'ils sont complets et
// cohérents entre eux. À lancer après outils/synchroniser.mjs.
//   node outils/controle-generation.mjs

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APPLI = path.join(RACINE, 'appli');
const erreurs = [];
const verifier = (ok, message) => { if (!ok) erreurs.push(message); };

// Mêmes listes que outils/synchroniser.mjs (SPECIALES, NECESSAIRES_DEMARRAGE) : les pages que les
// écrans de l'appli reprennent, et la page de lecture dont l'appli a besoin dès l'ouverture.
const ECRANS_APPLI = new Set(['index', 'offres', 'boutique', 'contact', 'ressources', 'blog', 'diagnostic', 'ai-act', 'rgpd']);
const LECTURE_OUVERTURE = new Set(['calculer-roi-ia']);

const brut = {
  donnees: fs.readFileSync(path.join(APPLI, 'js', 'donnees.js'), 'utf8'),
  contenu: fs.readFileSync(path.join(APPLI, 'js', 'contenu.js'), 'utf8'),
  pages: fs.readFileSync(path.join(APPLI, 'js', 'pages.js'), 'utf8'),
};
for (const [nom, texte] of Object.entries(brut)) verifier(!/<\/script/i.test(texte), nom + '.js contient « </script » : le fichier casserait la page.');

const ctx = { window: {} };
vm.createContext(ctx);
for (const texte of Object.values(brut)) vm.runInContext(texte, ctx);
const D = ctx.window.TU_DONNEES;
const C = ctx.window.TU_CONTENU;
const P = ctx.window.TU_PAGES;

// ── Données des outils ──
verifier(!!D, 'donnees.js ne définit pas TU_DONNEES.');
if (D) {
  for (const k of ['email', 'tel', 'telAffiche', 'calendly', 'linkedin']) verifier(!!D.coordonnees?.[k], 'coordonnée manquante : ' + k);
  verifier(/^[+\d\s]+$/.test(D.coordonnees.telAffiche || ''), 'téléphone affiché mal formé : ' + D.coordonnees?.telAffiche);

  const I = D.iceberg || {};
  verifier(I.QUESTIONS?.length === 8, 'Indice Iceberg : ' + I.QUESTIONS?.length + ' questions (8 attendues).');
  verifier(Object.keys(I.DIMS || {}).length === 5, 'Indice Iceberg : 5 leviers attendus.');
  verifier(I.PALIERS?.length === 4, 'Indice Iceberg : 4 paliers attendus.');
  verifier(Object.keys(I.PRIO || {}).length === 5, 'Indice Iceberg : 5 priorités attendues.');
  for (const k of ['HOURLY', 'HOURS_YEAR', 'RAMP']) verifier(Number.isFinite(I[k]) && I[k] > 0, 'Indice Iceberg : constante ' + k + ' manquante.');
  const total = Object.values(I.DIMS || {}).reduce((s, d) => s + d.weight, 0);
  verifier(Math.abs(total - 1) < 1e-9, 'Indice Iceberg : la somme des poids des leviers vaut ' + total + ' (1 attendu).');
  for (const q of I.QUESTIONS || []) {
    if (q.context) continue;
    verifier(!!I.DIMS[q.dim], 'Indice Iceberg : question sans levier « ' + q.dim + ' ».');
    for (const o of q.opts) verifier(o.p >= 0 && o.p <= 3, 'Indice Iceberg : option hors barème 0–3.');
  }

  for (const [nom, o, attendu] of [['IA Act', D.iaact, 8], ['RGPD', D.rgpd, 9]]) {
    verifier(o?.ORDER?.length === attendu, nom + ' : ' + o?.ORDER?.length + ' étapes dans ORDER (' + attendu + ' attendues).');
    for (const id of o?.ORDER || []) {
      const e = o.STEPS[id];
      verifier(!!e, nom + ' : étape « ' + id + ' » absente de STEPS.');
      if (!e) continue;
      verifier(!!e.q, nom + ' : étape « ' + id + ' » sans question.');
      verifier(!!e.field || e.opts?.length >= 2, nom + ' : étape « ' + id + ' » sans options.');
      verifier(typeof e.next === 'function', nom + ' : étape « ' + id + ' » sans fonction next.');
    }
    // Parcours depuis la première étape : chaque étape doit être atteignable, chaque sortie doit exister ou être « R » (résultat).
    const vues = new Set([o.ORDER[0]]);
    const file = [o.ORDER[0]];
    let sorties = 0;
    while (file.length) {
      const id = file.pop();
      const e = o.STEPS[id];
      if (!e) continue;
      const candidates = e.field ? [e.next({ nom: 'x' })] : e.opts.map((x) => e.next({ nom: 'x', [id]: x.s }));
      for (const s of candidates) {
        sorties++;
        if (s === 'R') continue;
        if (!o.STEPS[s]) { erreurs.push(nom + ' : « next » pointe vers une étape inconnue « ' + s + ' » (depuis ' + id + ').'); continue; }
        if (!vues.has(s)) { vues.add(s); file.push(s); }
      }
    }
    verifier(vues.size === o.ORDER.length, nom + ' : ' + vues.size + ' étapes atteignables sur ' + o.ORDER.length + ' (étapes ignorées : ' + o.ORDER.filter((id) => !vues.has(id)).join(', ') + ').');
    verifier(sorties > 0, nom + ' : aucune sortie calculée.');
  }
  verifier(Array.isArray(D.iaact?.DEADLINES) && D.iaact.DEADLINES.length === 4, 'IA Act : 4 échéances attendues.');
  // Le décompte d'échéances de la page IA Act doit tourner avec un faux document et produire 4 cartes.
  try {
    const sorties = { cnt: { innerHTML: '' }, asof: { innerHTML: '' } };
    new Function('document', D.iaact.COMPTEUR_SRC)({ getElementById: (id) => sorties[id] || null });
    const cartes = [...sorties.cnt.innerHTML.matchAll(/<div class="c-count-card"><div class="c-count-n[^"]*">([^<]*)<\/div><div class="c-count-d">([^<]*)<\/div><div class="c-count-l">([^<]*)<\/div><\/div>/g)];
    verifier(cartes.length === 4, 'IA Act : le décompte produit ' + cartes.length + ' cartes (4 attendues).');
    verifier(sorties.asof.innerHTML.length > 40, 'IA Act : phrase d\'état du droit vide.');
  } catch (e) {
    erreurs.push('IA Act : le décompte d\'échéances ne s\'exécute pas (' + e.message + ').');
  }
  verifier(Object.keys(D.rgpd?.BASES || {}).length === 6, 'RGPD : 6 bases légales attendues.');
  verifier(!!D.boutique?.offres?.atelier && !!D.boutique?.offres?.diagnostic, 'Boutique : configuration des offres atelier/diagnostic manquante.');
}

// ── Contenu des pages ──
verifier(!!C, 'contenu.js ne définit pas TU_CONTENU.');
verifier(!!P, 'pages.js ne définit pas TU_PAGES.');
if (C && P) {
  for (const k of ['v2', 'legacy', 'conformite']) verifier((C.css?.[k] || '').length > 1000, 'Feuille de style « ' + k + ' » vide ou trop courte.');
  verifier(/--paper\s*:\s*#/.test(C.css.v2), 'Feuille v2 : jetons de couleur (--paper) introuvables.');

  // D'un côté les pages reprises par les écrans de l'appli, de l'autre les pages de lecture : rien ne manque, rien ne se répète.
  const ecrans = Object.keys(C.pages || {});
  const lecture = C.lecture || [];
  for (const id of [...ECRANS_APPLI, ...LECTURE_OUVERTURE]) verifier(ecrans.includes(id), 'page « ' + id + ' » absente de contenu.js (nécessaire dès l\'ouverture).');
  verifier(ecrans.every((id) => ECRANS_APPLI.has(id) || LECTURE_OUVERTURE.has(id)), 'contenu.js tient des pages qui ne sont ni des écrans ni nécessaires à l\'ouverture : ' + ecrans.filter((id) => !ECRANS_APPLI.has(id) && !LECTURE_OUVERTURE.has(id)).join(', '));
  verifier(ecrans.every((id) => !lecture.includes(id)), 'pages à la fois dans contenu.js et annoncées comme pages de lecture : ' + ecrans.filter((id) => lecture.includes(id)).join(', '));
  verifier(lecture.length >= 20, 'contenu.js annonce ' + lecture.length + ' pages de lecture (20 attendues au minimum).');
  const dansPages = Object.keys(P.pages || {});
  verifier(dansPages.length === lecture.length && lecture.every((id) => dansPages.includes(id)), 'pages.js contient ' + dansPages.length + ' pages pour ' + lecture.length + ' annoncées.');
  // L'adresse datée inscrite dans contenu.js doit être celle du fichier pages.js effectivement écrit.
  const empreinte = createHash('sha1').update(Buffer.from(brut.pages, 'utf8')).digest('hex').slice(0, 10);
  verifier(C.pagesUrl === 'js/pages.js?v=' + empreinte, 'l\'adresse des pages de lecture ne correspond pas au fichier (« ' + C.pagesUrl + ' » attendu « js/pages.js?v=' + empreinte + ' »).');

  const toutes = Object.assign({}, C.pages, P.pages);
  const manquantes = [];
  for (const [id, p] of Object.entries(toutes)) {
    verifier((p.principal || '').length > 200, 'page « ' + id + ' » : contenu principal trop court (' + (p.principal || '').length + ' signes).');
    verifier(!!p.titre, 'page « ' + id + ' » : sans titre.');
    verifier(Array.isArray(p.bases) && p.bases.length > 0, 'page « ' + id + ' » : feuilles de style du site non précisées.');
    if (/<script\b/i.test(p.principal)) manquantes.push(id + ' (balise script)');
    // Aucune adresse relative orpheline : tout doit pointer vers l'appli ou vers le site en absolu.
    for (const m of p.principal.matchAll(/\b(?:src|href|poster)="([^"]+)"/g)) {
      const u = m[1];
      if (/^(#|https?:|mailto:|tel:|data:|img\/|documents\/)/i.test(u)) continue;
      if (/^[\w-]+\.html(#[\w%.-]*)?$/i.test(u)) continue;
      manquantes.push(id + ' → ' + u);
    }
    // Un lien vers une page du site doit avoir sa destination : écran de l'appli ou page de lecture.
    for (const m of p.principal.matchAll(/\bhref="([\w-]+)\.html/g)) {
      const cible = m[1];
      verifier(ecrans.includes(cible) || lecture.includes(cible), 'page « ' + id + ' » : lien vers « ' + cible + '.html », absente de la synchronisation.');
    }
  }
  verifier(manquantes.length === 0, 'adresses non résolues : ' + manquantes.slice(0, 8).join(' ; '));

  // Les fichiers vers lesquels pointe le contenu doivent exister dans l'appli.
  const fichiers = new Set();
  for (const p of Object.values(toutes)) for (const m of p.principal.matchAll(/\b(?:src|href|poster)="((?:img|documents)\/[^"]+)"/g)) fichiers.add(m[1]);
  for (const f of fichiers) verifier(fs.existsSync(path.join(APPLI, f)), 'fichier référencé absent de l\'appli : ' + f);

  // Inventaire lu par le service worker : toute image ou tout document de l'appli doit y figurer,
  // ainsi que tout ce que référencent l'accueil et le manifeste — et les pages de lecture,
  // que la page ne référence pas mais qu'il faut avoir hors ligne.
  const inventaire = JSON.parse(fs.readFileSync(path.join(APPLI, 'fichiers.json'), 'utf8'));
  verifier((inventaire.fichiers || []).length > 0, 'fichiers.json : inventaire des images vide.');
  for (const f of inventaire.fichiers || []) verifier(fs.existsSync(path.join(APPLI, f)), 'fichiers.json : « ' + f + ' » listé mais absent.');
  verifier(JSON.stringify(inventaire.scripts || []) === JSON.stringify([C.pagesUrl]), 'fichiers.json : les pages de lecture à mettre en cache ne correspondent pas à l\'adresse de contenu.js.');
  const attendus = new Set(fichiers);
  for (const fichier of ['index.html', 'manifest.webmanifest']) {
    for (const m of fs.readFileSync(path.join(APPLI, fichier), 'utf8').matchAll(/(?:src|href)"?\s*[:=]\s*"((?:img|documents)\/[^"]+)"/g)) attendus.add(m[1]);
  }
  const oublis = [...attendus].filter((f) => !(inventaire.fichiers || []).includes(f));
  verifier(oublis.length === 0, 'images référencées mais absentes de fichiers.json : ' + oublis.join(', '));

  // L'écran d'entrée écrit en dur dans index.html doit être celui de la page d'accueil synchronisée
  // (même titre, même portrait) : sinon, index.html a été modifié à la main, ou la page a changé
  // sans nouvelle synchronisation.
  const indexHtml = fs.readFileSync(path.join(APPLI, 'index.html'), 'utf8');
  const entre = /<!-- ACCUEIL:DÉBUT -->([\s\S]*?)<!-- ACCUEIL:FIN -->/.exec(indexHtml) || [];
  const sansBalises = (h) => String(h || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  verifier(entre[1] && entre[1].includes('<section'), 'index.html : écran d\'entrée de l\'accueil absent (l\'appli n\'affichera qu\'un message d\'attente avant les scripts).');
  if (entre[1] && entre[1].includes('<section')) {
    const pageAccueil = C.pages.index.principal;
    const titreStatique = sansBalises((/<h1 class="titre">(.*?)<\/h1>/.exec(entre[1]) || [])[1]);
    const titreSite = sansBalises((/<h1 class="serif"[^>]*>(.*?)<\/h1>/.exec(pageAccueil) || [])[1]);
    verifier(titreStatique && titreStatique === titreSite, `index.html : l'écran d'entrée (« ${titreStatique.slice(0, 50)} ») n'est plus celui de la page d'accueil (« ${titreSite.slice(0, 50)} ») — relancez la synchronisation.`);
    const portraitStatique = /<img src="([^"]+)"/.exec(entre[1]);
    verifier(portraitStatique && fs.existsSync(path.join(APPLI, portraitStatique[1])), 'index.html : le portrait de l\'écran d\'entrée est introuvable.');
    verifier(!/<a\b|<script|<button/.test(entre[1]), 'index.html : l\'écran d\'entrée ne doit contenir ni lien, ni bouton, ni script (ils ont besoin des scripts de l\'appli).');
  }
  // Les icônes affichées par l'appli sont des symboles de index.html : chacun doit exister.
  for (const nom of ['accueil', 'outils', 'offres', 'ressources', 'contact', 'retour', 'menu']) verifier(indexHtml.includes(`<symbol id="i-${nom}"`), `index.html : dessin de l'icône « ${nom} » absent.`);
  const symboles = new Set([...indexHtml.matchAll(/<symbol id="i-([\w-]+)"/g)].map((m) => m[1]));
  for (const nom of ['noyau.js', 'moteurs.js', 'lecteur.js', 'vues.js', 'vues-outils.js', 'app.js']) {
    for (const m of fs.readFileSync(path.join(APPLI, 'js', nom), 'utf8').matchAll(/\bic\('([\w-]+)'\)/g)) {
      verifier(symboles.has(m[1]), `appli/js/${nom} : icône « ${m[1]} » demandée, absente de index.html.`);
    }
  }
}

// ── Résultat ──
const taille = (t) => Math.round(zlib.gzipSync(Buffer.from(t)).length / 1024) + ' Ko gzip';
if (D && C && P) {
  const lecture = C.lecture || [];
  console.log('Coordonnées        ' + [D.coordonnees.email, D.coordonnees.telAffiche].join(' · '));
  console.log('Indice Iceberg     ' + D.iceberg.QUESTIONS.length + ' questions · ' + Object.keys(D.iceberg.DIMS).length + ' leviers · ' + D.iceberg.PALIERS.length + ' paliers');
  console.log('IA Act             ' + Object.keys(D.iaact.STEPS).length + ' étapes · ' + D.iaact.DEADLINES.length + ' échéances');
  console.log('RGPD               ' + Object.keys(D.rgpd.STEPS).length + ' étapes · ' + Object.keys(D.rgpd.BASES).length + ' bases légales');
  console.log('Boutique           atelier ' + D.boutique.offres.atelier.prixEUR + ' € · diagnostic ' + D.boutique.offres.diagnostic.prixEUR + ' € · paiement en ligne ' + (D.boutique.offres.atelier.paymentUrl ? 'activé' : 'non configuré'));
  // Même comptage que outils/synchroniser.mjs : une page de lecture nécessaire dès l'ouverture reste
  // une page de lecture, mais ne compte pas parmi celles chargées après le premier affichage.
  const presentes = Object.keys(C.pages || {}).filter((id) => LECTURE_OUVERTURE.has(id)).length;
  console.log('Pages              ' + (lecture.length + presentes) + ' pages de lecture (' + lecture.length + ' chargées après le premier affichage), ' + (Object.keys(C.pages || {}).length - presentes) + ' reprises dans les écrans');
  console.log('Poids              au démarrage : donnees.js ' + taille(brut.donnees) + ' + contenu.js ' + taille(brut.contenu) + ' · ensuite : pages.js ' + taille(brut.pages));
}
if (erreurs.length) {
  console.error('\n' + erreurs.length + ' anomalie(s) :\n - ' + erreurs.join('\n - '));
  process.exit(1);
}
console.log('\nGénération conforme.');
