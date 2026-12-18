// Service worker de la publication : permet d'installer le jeu comme une application et d'y jouer hors connexion.
// tools/publier.py le copie en sw.js en remplaçant les deux valeurs ci-dessous. Il garde la page, les scripts et les
// réglages ; les fichiers du jeu et la banque d'instruments sont gardés par la page elle-même (startPublication).
// Toujours le site d'abord, la copie gardée seulement sans connexion : une mise à jour est visible tout de suite.
const COQUILLE = [/*COQUILLE*/];
const BASE = 'rpg95-appli:' + new URL('./', self.location).pathname + ':';
const NOM = BASE + '/*VERSION*/';

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(NOM);
  await c.addAll(COQUILLE.map(u => new Request(u, { cache: 'no-cache' })));   // tout ou rien : jamais deux versions mêlées
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith(BASE) && n !== NOM) await caches.delete(n);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), ici = new URL('./', self.location);
  if (e.request.method !== 'GET' || u.origin !== ici.origin || !u.pathname.startsWith(ici.pathname)) return;
  const nom = u.pathname.slice(ici.pathname.length), page = e.request.mode === 'navigate';
  if (/^(jeu|sons)\//.test(nom) && nom !== 'jeu/liste.json') return;
  e.respondWith(fetch(e.request).catch(async err => {
    const c = await caches.open(NOM);
    const r = page ? await c.match('./') : await c.match(e.request);
    if (r) return r;
    throw err;
  }));
});
