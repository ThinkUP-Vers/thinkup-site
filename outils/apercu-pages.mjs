// Aperçu structurel des pages : titres, hiérarchie de titres, éléments interactifs, formulaires.
import fs from 'node:fs';
import path from 'node:path';
const [dir, ...names] = process.argv.slice(2);
const dec = s => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;/g, "'").replace(/&ldquo;|&rdquo;|&quot;/g, '"').replace(/&mdash;/g, '—').replace(/&rarr;/g, '→').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
for (const n of names) {
  const html = fs.readFileSync(path.join(dir, n + '.html'), 'utf8');
  const main = html.slice(html.indexOf('<main'));
  const title = dec((html.match(/<title>([^<]*)/) || [])[1] || '');
  const heads = [...main.matchAll(/<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/g)].map(m => '  ' + '  '.repeat(+m[1] - 1) + 'h' + m[1] + ' ' + dec(m[2]).slice(0, 110));
  const inter = [...main.matchAll(/<(form|button|iframe|video|audio|input|select|textarea|table|details|img|picture|blockquote)\b/gi)].map(m => m[1].toLowerCase());
  const counts = inter.reduce((a, k) => (a[k] = (a[k] || 0) + 1, a), {});
  console.log('\n##### ' + n + ' — ' + title);
  console.log('  interactifs: ' + JSON.stringify(counts));
  console.log(heads.join('\n'));
}
