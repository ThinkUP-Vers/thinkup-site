#!/usr/bin/env node
// Dit ce qui pèse sur le plus grand élément du premier écran (LCP) : lequel, et où part le temps.
//   node tests/lcp.mjs [telephone|bureau]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fichier = path.join(RACINE, 'tests', `lighthouse-${process.argv[2] === 'bureau' ? 'bureau' : 'telephone'}.json`);
const rapport = JSON.parse(fs.readFileSync(fichier, 'utf8'));

const note = (cle) => Math.round((rapport.categories[cle]?.score ?? 0) * 100);
console.log(`Notes — performance ${note('performance')}/100 · accessibilité ${note('accessibility')}/100 · bonnes pratiques ${note('best-practices')}/100`);
const lcp = rapport.audits['largest-contentful-paint-element'];
if (lcp?.details?.items?.[0]) {
  const item = lcp.details.items[0];
  console.log('Élément LCP :', item.items?.[0]?.node?.snippet?.replace(/\s+/g, ' ').slice(0, 160));
  for (const phase of item.items?.[1]?.items || []) console.log(`  ${phase.phase}: ${Math.round(phase.timing)} ms`);
}
console.log('Premier affichage :', rapport.audits['first-contentful-paint']?.displayValue, '· LCP :', rapport.audits['largest-contentful-paint']?.displayValue);
const reseau = rapport.audits['network-requests']?.details?.items || [];
const parResource = {};
for (const r of reseau) {
  const type = r.resourceType;
  parResource[type] = parResource[type] || { n: 0, transfert: 0 };
  parResource[type].n++;
  parResource[type].transfert += r.transferSize || 0;
}
console.log('Réseau :');
for (const [type, v] of Object.entries(parResource).sort((a, b) => b[1].transfert - a[1].transfert)) console.log(`  ${type.padEnd(14)} ${String(v.n).padStart(2)} fichier(s)  ${Math.round(v.transfert / 1024)} Ko transférés`);
console.log('Total transféré :', Math.round(reseau.reduce((s, r) => s + (r.transferSize || 0), 0) / 1024), 'Ko en', reseau.length, 'requêtes');
console.log('Plus longues ressources :');
for (const r of reseau.slice().sort((a, b) => (b.networkEndTime - b.networkRequestTime) - (a.networkEndTime - a.networkRequestTime)).slice(0, 6)) {
  console.log(`  ${String(Math.round((r.networkEndTime - r.networkRequestTime))).padStart(5)} ms  fin à ${String(Math.round(r.networkEndTime)).padStart(5)} ms  ${Math.round((r.transferSize || 0) / 1024)} Ko  ${r.url.replace(/^https?:\/\/[^/]+\//, '')}`);
}
console.log('Scripts (durée d\'exécution) :');
for (const b of rapport.audits['bootup-time']?.details?.items || []) if (b.total > 30) console.log(`  ${String(Math.round(b.total)).padStart(4)} ms  ${b.url.replace(/^https?:\/\/[^/]+\//, '')}`);
