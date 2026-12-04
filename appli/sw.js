/* Think'UP — service worker.
 *
 * Rôle : l'application démarre instantanément, fonctionne hors ligne, et récupère quand
 * même ce qui a changé sur le serveur.
 *
 *  - la page elle-même (index.html) : réseau d'abord. En ligne, on sert la dernière
 *    version publiée ; hors ligne, la dernière vue.
 *  - les fichiers (styles, scripts, images, documents) : cache d'abord, puis vérification
 *    en tâche de fond. Un fichier modifié sur le serveur remplace la copie locale au coup
 *    d'après, même si son adresse n'a pas changé.
 *  - les documents et images ouverts directement (autre onglet, lecture dans le navigateur) :
 *    le fichier lui-même, jamais la page d'application.
 *  - tout ce qui n'est pas dans le dossier de l'appli (site, formulaire, paiement, agenda) :
 *    le navigateur fait ce qu'il fait d'habitude.
 *
 * Le cache est nommé d'après la version portée par index.html (js/app.js?v=…) : une nouvelle
 * version ouvre un cache neuf et les anciens sont supprimés. L'adresse du service worker porte la
 * même version (outils/empaqueter.py la calcule sur app.js et sur ce fichier) : jamais un cache,
 * celui de l'hébergeur compris, ne peut servir un worker périmé. */

var PREFIXE = 'tu-appli-';
var PORTEE = self.location.href.replace(/sw\.js.*$/, '');

var version = null;
var cachePromise = null;

var HORS_LIGNE = '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>Hors ligne — Think\'UP</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#faf7f3;color:#2a241f;' +
  'font-family:Georgia,serif;padding:24px;text-align:center}h1{font-weight:400;font-size:1.6rem;margin:0 0 12px}' +
  'p{font-family:system-ui,sans-serif;font-size:1rem;color:#4a413a;margin:0;line-height:1.6}</style></head>' +
  '<body><div><h1>Vous êtes hors ligne</h1><p>L\'application n\'a pas encore été chargée sur cet appareil.<br>Connectez-vous une première fois, elle sera ensuite disponible sans réseau.</p></div></body></html>';

function lireVersion(html) {
  var m = /js\/app\.js\?v=([^"'\s]+)/.exec(html);
  return m ? m[1] : 'sans-version';
}

// Adresses des fichiers que la page référence (styles, scripts, icônes, manifeste), auxquelles
// s'ajoutent les images et documents listés dans fichiers.json : ainsi tout est disponible hors
// ligne dès la première visite, même ce que la première page n'a pas encore affiché.
async function fichiers(html) {
  var vus = {}, liste = [], m, re = /(?:src|href)="([^"]+)"/g;
  var noter = function (u) {
    if (u.indexOf(PORTEE) !== 0 || /\/sw\.js(\?|$)/.test(u) || vus[u]) return;
    vus[u] = 1;
    liste.push(u);
  };
  while ((m = re.exec(html))) {
    if (/^(#|data:|mailto:|tel:)/i.test(m[1])) continue;
    noter(new URL(m[1], PORTEE).href);
  }
  var inventaire = await fetch(new URL('fichiers.json', PORTEE), { cache: 'no-cache' })
    .then(function (res) { return res.ok ? res.json() : {}; })
    .catch(function () { return {}; });
  (inventaire.fichiers || []).concat(inventaire.scripts || []).forEach(function (u) { noter(new URL(u, PORTEE).href); });
  return liste;
}

async function cacheCourante() {
  if (!cachePromise) {
    if (!version) {
      var noms = (await caches.keys()).filter(function (n) { return n.indexOf(PREFIXE) === 0; }).sort();
      version = noms.length ? noms[noms.length - 1].slice(PREFIXE.length) : null;
    }
    if (!version) {
      var res = await fetch('index.html', { cache: 'no-cache' });
      version = lireVersion(await res.text());
    }
    cachePromise = caches.open(PREFIXE + version);
  }
  return cachePromise;
}

// Range la page dans le cache de sa version. Nouvelle version : on précharge ses fichiers et on
// retire les caches périmés. Même version : on retire seulement les fichiers datés qui ne sont
// plus référencés (les autres sont rafraîchis en tâche de fond, voir fichier()).
async function adopter(html) {
  var v = lireVersion(html);
  var changement = v !== version;
  if (changement) {
    version = v;
    cachePromise = null;
  }
  var cache = await cacheCourante();
  try {
    await cache.put(PORTEE, new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  } catch (e) { /* stockage plein : on continue sans */ }
  var attendues = await fichiers(html);
  // Nouvelle version, ou fichier du stockage local encore jamais mis en cache : on le range.
  var aRanger = changement ? attendues : [];
  if (!changement) {
    var presents = await Promise.all(attendues.map(function (u) { return cache.match(u).then(function (r) { return r ? null : u; }); }));
    aRanger = presents.filter(Boolean);
  }
  // « reload » : on passe le cache du navigateur. L'hébergeur y garde les fichiers un an ; sans cela,
  // un fichier remplacé sous le même nom (une image, un document) ne serait jamais renouvelé ici.
  await Promise.all(aRanger.map(function (u) { return ranger(cache, u); }));
  if (changement) {
    (await caches.keys()).forEach(function (n) { if (n.indexOf(PREFIXE) === 0 && n !== PREFIXE + version) caches.delete(n); });
  }
  var garde = {};
  attendues.forEach(function (u) { garde[u] = 1; });
  (await cache.keys()).forEach(function (req) {
    if (/[?&]v=/.test(req.url) && !garde[req.url]) cache.delete(req);
  });
}

async function page(req) {
  var cache = await cacheCourante();
  try {
    var res = await fetch(req, { cache: 'no-cache' });
    if (!res || !res.ok) throw new Error('HTTP ' + (res && res.status));
    // La mise en cache se fait à part : elle ne doit jamais retarder ni empêcher l'affichage.
    res.clone().text().then(adopter).catch(function () { /* on réessaiera au chargement suivant */ });
    return res;
  } catch (e) {
    var garde = await cache.match(PORTEE);
    if (garde) return garde;
    return new Response(HORS_LIGNE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}

async function fichier(req) {
  // Lecture en morceaux (documents affichés dans le navigateur) : seul le réseau sait la servir.
  // Hors ligne, on remet la copie entière d'un bloc : un lecteur accepte une réponse sans morceaux.
  if (req.headers.has('range')) {
    try { return await fetch(req); }
    catch (e) {
      var copie = await (await cacheCourante()).match(req);
      if (copie) return copie;
      throw e;
    }
  }
  var cache = await cacheCourante();
  var garde = await cache.match(req);
  // Adresse datée (« ?v=… ») : le contenu ne change jamais sous une même adresse, inutile de revérifier.
  // Les autres (images, documents) sont revérifiés en tâche de fond, sans faire attendre l'affichage.
  if (garde && /[?&]v=/.test(req.url)) return garde;
  var reseau = fetch(req, { cache: 'no-cache' }).then(function (res) {
    if (res && res.ok) cache.put(req, res.clone()).catch(function () { /* réponse non stockable */ });
    return res;
  }).catch(function () { return null; });
  return garde || (await reseau) || new Response('', { status: 504, statusText: 'Hors ligne' });
}

// Demande un fichier en passant le cache du navigateur et le range dans le stockage de l'appli.
function ranger(cache, url) {
  return fetch(url, { cache: 'reload' })
    .then(function (res) { if (res && res.ok) return cache.put(url, res); })
    .catch(function () { /* un fichier inaccessible ne bloque pas les autres */ });
}

self.addEventListener('install', function (e) {
  e.waitUntil((async function () {
    var res = await fetch('index.html', { cache: 'no-cache' });
    if (!res || !res.ok) throw new Error('index.html illisible (' + (res && res.status) + ')');
    await adopter(await res.text());
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (e) {
  e.waitUntil((async function () {
    if (!version) {
      var noms = (await caches.keys()).filter(function (n) { return n.indexOf(PREFIXE) === 0; }).sort();
      version = noms.length ? noms[noms.length - 1].slice(PREFIXE.length) : null;
    }
    if (version) {
      (await caches.keys()).forEach(function (n) { if (n.indexOf(PREFIXE) === 0 && n !== PREFIXE + version) caches.delete(n); });
    }
    await self.clients.claim();
  })());
});

// Seule l'adresse d'une page (le dossier de l'appli, un fichier .html) reçoit la page d'application.
// Un document ou une image ouvert directement — lien ouvert dans un autre onglet, lecture dans le
// navigateur — doit recevoir ce fichier : hors ligne, la page d'application n'y est d'aucun secours.
function estPage(req, url) {
  if (req.mode !== 'navigate') return false;
  var extension = /\.([a-z0-9]+)$/i.exec(url.pathname);
  return !extension || /^html?$/i.test(extension[1]);
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.href.indexOf(PORTEE) !== 0 || /\/sw\.js(\?|$)/.test(url.href)) return;
  e.respondWith(estPage(req, url) ? page(req) : fichier(req));
});
