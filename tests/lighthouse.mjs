#!/usr/bin/env node
// Think'UP — mesure de l'appli avec Lighthouse (performance, accessibilité, bonnes pratiques).
//
//   node tests/lighthouse.mjs            → mesure téléphone (réseau et processeur bridés)
//   node tests/lighthouse.mjs bureau     → mesure ordinateur, sans bridage
//
// Nécessite : l'appli servie (python outils/serveur-local.py) et Lighthouse installé
// (npm install -g lighthouse). Le navigateur utilisé est celui de Playwright.
// Le rapport complet est écrit dans tests/lighthouse-<profil>.json.

import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bureau = process.argv[2] === 'bureau';
const URL_APPLI = 'http://127.0.0.1:8790/';
const sortie = path.join(RACINE, 'tests', `lighthouse-${bureau ? 'bureau' : 'telephone'}.json`);

const executer = (commande, arguments_) => execFileSync(commande, arguments_, { encoding: 'utf8' }).trim();
// Sous Windows, « npm » est un script de commande : on passe par l'interpréteur du système.
const lighthouse = path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'lighthouse', 'cli', 'index.js');
if (!fs.existsSync(lighthouse)) {
  console.error('Lighthouse introuvable : npm install -g lighthouse');
  process.exit(2);
}
process.env.CHROME_PATH = executer('python', ['-I', '-X', 'utf8', '-c',
  'from playwright.sync_api import sync_playwright\nwith sync_playwright() as p: print(p.chromium.executable_path)']);

// Le téléphone (réseau et processeur bridés) est le réglage par défaut de Lighthouse ; l'ordinateur s'obtient par « desktop ».
const options = bureau ? ['--preset=desktop'] : [];
execFileSync(process.execPath, [
  lighthouse, URL_APPLI,
  '--only-categories=performance,accessibility,best-practices',
  ...options,
  '--output=json', `--output-path=${sortie}`,
  '--quiet', '--chrome-flags=--headless=new --no-sandbox',
], { stdio: 'inherit' });

const rapport = JSON.parse(fs.readFileSync(sortie, 'utf8'));
const note = (cle) => Math.round((rapport.categories[cle]?.score ?? 0) * 100);
const audit = (cle) => rapport.audits[cle];

console.log(`\nLighthouse — ${bureau ? 'ordinateur' : 'téléphone (réseau et processeur bridés)'}`);
console.log(`  Performance        ${note('performance')}/100`);
console.log(`  Accessibilité      ${note('accessibility')}/100`);
console.log(`  Bonnes pratiques   ${note('best-practices')}/100`);
for (const [cle, libelle] of [
  ['first-contentful-paint', 'Premier affichage'],
  ['largest-contentful-paint', 'Premier grand élément affiché'],
  ['total-blocking-time', 'Temps de blocage'],
  ['cumulative-layout-shift', 'Décalage de mise en page'],
  ['speed-index', 'Indice de vitesse'],
]) {
  if (audit(cle)) console.log(`  ${libelle.padEnd(34)} ${audit(cle).displayValue}`);
}
const aTravailler = Object.values(rapport.audits).filter((a) => a.score !== null && a.score < 1 && !['informative', 'notApplicable'].includes(a.scoreDisplayMode));
if (aTravailler.length) {
  console.log('\nPoints à travailler :');
  for (const a of aTravailler) {
    console.log(`  - [${a.id}] ${a.title}${a.displayValue ? ' — ' + a.displayValue : ''}`);
    for (const element of (Array.isArray(a.details?.items) ? a.details.items : []).slice(0, 4)) {
      const quoi = element.node?.snippet || element.node?.selector || element.url || element.source || '';
      const pourquoi = element.node?.explanation || element.node?.failureSummary || '';
      if (quoi || pourquoi) console.log(`      · ${String(quoi).slice(0, 140)} ${String(pourquoi).replace(/\s+/g, ' ').slice(0, 260)}`);
    }
  }
}
