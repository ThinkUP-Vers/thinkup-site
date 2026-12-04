#!/usr/bin/env node
// Parité appli ↔ site pour les trois outils.
//
// Le code du site (scripts en ligne de diagnostic.html, ai-act.html, rgpd.html) est exécuté
// ici avec un faux document, pour toutes les combinaisons de réponses possibles, et son
// résultat est comparé à celui de l'appli (appli/js/moteurs.js). Toute différence est une
// erreur : l'appli doit dire exactement ce que dit le site.
//
//   node tests/parite-outils.mjs

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lire = (f) => fs.readFileSync(path.join(RACINE, f), 'utf8').replace(/\r\n/g, '\n');
const echecs = [];
let verifications = 0, differences = 0;
const verbeux = process.argv.includes('--verbeux');

// Comparaison stricte, sans sérialisation : la sérialisation ne sert qu'à décrire une différence.
function identiques(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k) || !identiques(a[k], b[k])) return false;
  }
  return true;
}

function egal(appli, site, libelle) {
  verifications++;
  if (identiques(appli, site)) return;
  differences++;
  if (echecs.length < 25) echec(libelle + '\n      site : ' + JSON.stringify(site) + '\n      appli : ' + JSON.stringify(appli));
}
function echec(message) { echecs.push(message); }

// ── L'appli, hors navigateur ─────────────────────────────────────────────────
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(lire('appli/js/donnees.js'), ctx);
vm.runInContext(lire('appli/js/moteurs.js'), ctx);
const D = ctx.window.TU_DONNEES;
const M = ctx.window.TU.moteurs;

// ── Le site, avec un faux document ───────────────────────────────────────────
// Un faux élément : il retient ce que le site y écrit. Les enfants ajoutés (barres, feuille de route)
// sont perdus quand le site vide l'élément, comme dans un vrai document.
function elementFactice(id) {
  return {
    id, textContent: '', value: '', style: {}, disabled: false, checked: false, enfants: [],
    children: [],
    get innerHTML() { return this._html || ''; },
    set innerHTML(v) { this._html = v; if (v === '') this.enfants.length = 0; },
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, setAttribute() {}, getAttribute() { return null; }, scrollIntoView() {},
    appendChild(enfant) { this.enfants.push(enfant.innerHTML); }
  };
}

function contexteSite(fichier) {
  const html = lire('site-src/' + fichier);
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(s => !s.trim().startsWith('{'));
  if (scripts.length !== 1) throw new Error(fichier + ' : 1 script attendu, ' + scripts.length + ' trouvés.');
  const elements = new Map();
  let horloge = 0;
  const c = {
    window: { scrollTo() {} }, console,
    document: {
      getElementById(id) { if (!elements.has(id)) elements.set(id, elementFactice(id)); return elements.get(id); },
      createElement() { return { className: '', innerHTML: '', setAttribute() {} }; },
      querySelectorAll() { return []; }
    },
    // Les temporisations sont exécutées immédiatement ; l'horloge avance de 16 s par image, le compteur atteint sa valeur finale.
    setTimeout: (f) => { f(); return 0; },
    requestAnimationFrame: (f) => { horloge += 16000; return f(horloge); },
    alert() {}, navigator: {}, location: { href: 'https://think-up.fr/diagnostic.html' }
  };
  vm.createContext(c);
  vm.runInContext(scripts[0], c, { filename: fichier });
  return c;
}

// ── 1. Indice Iceberg : toutes les réponses possibles (4^8 = 65 536) ─────────
{
  const site = contexteSite('diagnostic.html');
  egal(typeof site.compute, 'function', 'compute() du site accessible');
  const nb = site.QUESTIONS.length;
  egal(nb, 8, 'huit questions sur le site');
  const curseur = new Array(nb).fill(0);
  const paliers = new Set();
  let combinaisons = 0;
  for (;;) {
    site.answers = curseur.slice();
    const attendu = site.compute();
    egal(M.iceberg.calculer(curseur.slice()), attendu, 'Indice Iceberg — calcul, réponses ' + curseur.join(''));
    paliers.add(attendu.palier.name);

    // Affichage : ce que le site écrit dans sa page, comparé à ce que l'appli prépare.
    site.showResult();
    const el = site.document.getElementById;
    const r = M.iceberg.resultat(curseur.slice());
    const tag = 'Indice Iceberg — réponses ' + curseur.join('');
    egal([M.fmt(r.heures), r.potentiel, r.palier.name, r.palierEtape, r.palier.txt],
      [el('d-hours').textContent, el('d-euro').innerHTML, el('d-palier').textContent, el('d-palier-etape').textContent, el('d-palier-txt').textContent], tag + ' — heures, potentiel, palier');
    egal([r.prio.etiquette, r.prio.titre, r.prio.texte], [el('d-prio-etape').textContent, el('d-prio-title').textContent, el('d-prio-txt').textContent], tag + ' — priorité n°1');
    egal([r.amorce, r.seuil, r.seuilLecture], [el('d-amorce').innerHTML, el('d-pay-num').textContent, el('d-pay-txt').innerHTML], tag + ' — business case et seuil');
    egal([r.formulaire.effectif, r.formulaire.stade, r.formulaire.contexte], [el('d-eff').value, el('d-stade').value, el('d-ctx').value], tag + ' — restitution envoyée');

    // Les deux blocs que le site construit élément par élément (barres, feuille de route) sont
    // relus dans son HTML : on le fait sur un échantillon régulier, le reste est comparé en texte.
    combinaisons++;
    if (combinaisons % 8 !== 0) {
      let k = nb - 1;
      while (k >= 0 && ++curseur[k] === 4) { curseur[k] = 0; k--; }
      if (k < 0) break;
      continue;
    }
    if (verbeux && combinaisons % 16384 === 0) process.stderr.write('  … ' + combinaisons.toLocaleString('fr-FR') + ' combinaisons\n');

    const barres = el('d-bars').enfants.map((h) => {
      const m = /^<div class="d-bar-top"><span class="d-bar-lbl( weak)?">([^<]*)<\/span><span class="d-bar-val">(\d+)<\/span>/.exec(h);
      return m && { libelle: m[2], valeur: Number(m[3]), faible: !!m[1] };
    });
    egal(r.barres.map((b) => ({ libelle: b.libelle + (b.faible ? ' · point faible' : ''), valeur: b.valeur, faible: b.faible })), barres, tag + ' — barres par levier');
    const feuille = el('d-road').enfants.map((h) => {
      const m = /^<span class="d-road-num">([^<]*)<\/span><div class="d-road-body"><span class="d-etape-tag">Étape ([^<]*)<\/span><div class="d-road-title">([^<]*)<\/div><p class="d-road-txt">([^<]*)<\/p>/.exec(h);
      return m && { num: m[1], etape: m[2], titre: m[3], texte: m[4] };
    });
    egal(r.feuille, feuille, tag + ' — feuille de route');

    let i = nb - 1;
    while (i >= 0 && ++curseur[i] === 4) { curseur[i] = 0; i--; }
    if (i < 0) break;
  }
  egal(combinaisons, 65536, 'toutes les combinaisons parcourues');
  egal(paliers.size, 4, 'les 4 paliers sont atteints par au moins une combinaison');
  console.log('Indice Iceberg   ' + combinaisons.toLocaleString('fr-FR') + ' combinaisons de réponses : calcul et affichage identiques au site.');
}

// ── 2 et 3. IA Act et RGPD : tous les chemins de réponses ────────────────────
function sourceFonction(html, signature) {
  const i = html.indexOf(signature);
  if (i < 0) throw new Error('Fonction « ' + signature + ' » introuvable sur le site.');
  return html.slice(i, html.indexOf('\n}\n', i) + 3);
}

function listeDesChemins(STEPS, premier) {
  const chemins = [];
  (function parcourir(id, etat) {
    if (id === 'R') { chemins.push(etat); return; }
    const e = STEPS[id];
    if (e.field) { parcourir(e.next(etat), etat); return; }
    for (const o of e.opts) {
      const s = Object.assign({}, etat, { [id]: o.s });
      parcourir(e.next(s), s);
    }
  })(premier, { nom: 'Système test' });
  return chemins;
}

function parcours(nom, fichier, premier, attendu) {
  const donnees = D[nom];
  egal(sourceFonction(lire('site-src/' + fichier), 'function result(){'), donnees.RESULTAT_SRC, nom + ' : la fonction result() extraite est identique à celle du site');

  // Le code du site, équipé de sondes qui lisent ses propres variables.
  const ancreVerdict = 'var h=\'<div class="c-verdict \'+cls+\'">\'+';
  const sondeVerdict = '__sonde.verdict={niveau:niveau,cls:cls,texte:texte' + (nom === 'rgpd' ? ',alertes:alertes,actions:actions' : '') + '};';
  let source = donnees.RESULTAT_SRC;
  for (const [avant, apres] of (nom === 'iaact'
    ? [['var obl=[];', 'var obl=[];__sonde.obl=obl;'], [ancreVerdict, sondeVerdict + ancreVerdict]]
    : [[ancreVerdict, sondeVerdict + ancreVerdict]])) {
    if (!source.includes(avant)) throw new Error(nom + ' : ancre d\'instrumentation introuvable (« ' + avant + ' ») — le code de l\'outil a changé, le test est à réviser.');
    source = source.replace(avant, apres);
  }
  const sonde = {};
  const site = new Function('__sonde', donnees.COMMUN_SRC + '\n;var app={innerHTML:""},prog={style:{}},step={},back={};' +
    'var bouton={addEventListener:function(){}};' +
    'var document={getElementById:function(id){return id==="save"?bouton:(id==="reg"?{scrollIntoView:function(){}}:null);}};' +
    'var state={};\n' + source + '\n;return function(etat){state=etat;result();};')(sonde);

  const chemins = listeDesChemins(donnees.STEPS, premier);
  egal(chemins.length, attendu.chemins, nom + ' : nombre de chemins de réponses');
  const qualifications = new Set();
  let avec = 0, sans = 0;
  for (const etat of chemins) {
    for (const k of Object.keys(sonde)) delete sonde[k];
    site(etat);
    const tag = nom + ' — ' + JSON.stringify(etat);
    if (nom === 'iaact') {
      const o = M.iaact.resultat(etat);
      egal({ cls: o.cls, niveau: o.niveau, nom: o.nom, texte: o.texte, obl: o.obl.map((x) => [x.t, x.r]) },
        { cls: sonde.verdict.cls, niveau: sonde.verdict.niveau, nom: etat.nom, texte: sonde.verdict.texte, obl: sonde.obl.map((x) => [x[0], x[1]]) }, tag);
      qualifications.add(o.niveau);
    } else {
      const o = M.rgpd.resultat(etat);
      egal({ cls: o.cls, niveau: o.niveau, nom: o.nom, texte: o.texte, alertes: o.alertes.map((x) => [x.t, x.r, x.cls]), actions: o.actions.map((x) => [x.t, x.r]) },
        { cls: sonde.verdict.cls, niveau: sonde.verdict.niveau, nom: etat.nom, texte: sonde.verdict.texte, alertes: sonde.verdict.alertes.map((x) => [x[0], x[1], x[2]]), actions: sonde.verdict.actions.map((x) => [x[0], x[1]]) }, tag);
      if (o.alertes.length) avec++; else sans++;
      qualifications.add(o.cls);
    }
  }
  egal(qualifications.size, attendu.qualifications, nom + ' : toutes les qualifications sont atteintes (' + [...qualifications].join(' / ') + ')');
  const detail = nom === 'rgpd' ? ' (' + avec.toLocaleString('fr-FR') + ' chemins avec points à traiter, ' + sans.toLocaleString('fr-FR') + ' sans)' : ' (' + qualifications.size + ' qualifications distinctes)';
  console.log((nom === 'iaact' ? 'IA Act           ' : 'RGPD            ') + chemins.length.toLocaleString('fr-FR').padStart(6) + ' chemins de réponses : qualification, textes et obligations identiques au site.' + detail);
}

// 3 rôles × (5 pratiques interdites + 1 annexe I + 10 passages directs à l'article 50 + 5 domaines × 75 chemins d'exemption) = 2 298.
parcours('iaact', 'ai-act.html', 'nom', { chemins: 2298, qualifications: 6 });
parcours('rgpd', 'rgpd.html', 'nom', { chemins: 86400, qualifications: 3 });

// ── 4. Simulateur de retour : exemple chiffré de l'article ───────────────────
{
  const r = M.roi.calculer(M.roi.EXEMPLE);
  egal([r.volume, r.liberees, r.gain], [720, 504, 17640], 'ROI — volume, heures libérées et gain de l\'exemple de l\'article');
  egal([Math.round(r.roi1 * 100), Math.round(r.roi2 * 100)], [80, 880], 'ROI — retour des années 1 et 2 de l\'exemple, calculés avec la formule de l\'article');
  egal([M.roi.calculer({ miseEnPlace: 0, maintenance: 0 }).roi1, M.roi.calculer({ maintenance: 0 }).roi2], [null, null], 'ROI — retour incalculable laissé vide plutôt qu\'infini');
  egal(M.roi.calculer({ heures: 'abc', personnes: -2, taux: 300 }).volume, 0, 'ROI — saisies aberrantes ramenées à des bornes saines');
}

// ── Bilan ────────────────────────────────────────────────────────────────────
console.log('\n' + verifications.toLocaleString('fr-FR') + ' comparaisons.');
if (differences) {
  console.error('\nÉCHEC — ' + differences.toLocaleString('fr-FR') + ' différence(s) entre l\'appli et le site. ' + echecs.length + ' première(s) :\n - ' + echecs.join('\n - '));
  process.exit(1);
}
console.log('Parité appli ↔ site vérifiée.');
