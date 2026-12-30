// Tutta l'app sta sul telefono: senza rete funzionano orari, ricerca e percorsi.
const GUSCIO = 'pulman-guscio-99297b1d16', DATI = 'pulman-dati-3';
const FILE = ['./', 'index.html', 'stile.css', 'app.js', 'dati.js', 'avvisi.js', 'lettore.js', 'operaio.js', 'motore.js', 'cerca.js', 'testo.js', 'viaggi.js', 'piedi.js', 'mappa.js', 'manifest.webmanifest',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'font/FiraSans-Regular.woff2', 'font/FiraSans-SemiBold.woff2',
  'font/FiraSansCondensed-SemiBold.woff2', 'font/NotoSerif-Regular.woff2', 'icone/icona.svg', 'icone/icona-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(GUSCIO).then(c => c.addAll(FILE.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(x => x.startsWith('pulman-') && ![GUSCIO, DATI].includes(x)).map(x => caches.delete(x))))
  .then(() => self.clients.claim())
  // La prima volta la pagina ha già letto i dati senza passare di qui: si mettono da parte adesso.
  .then(() => { const u = new URL('data/indice.json', registration.scope).href; return fetch(u, { cache: 'no-cache' }).then(r => completa(buona(r), u)); }).catch(() => {})));
const conTempo = (r, ms) => Promise.race([fetch(r), new Promise((_, no) => setTimeout(() => no(new Error('lenta')), ms))]);
const buona = r => { if (!r.ok) throw new Error(r.status); return r; };

let inCorso = null;
// L'indice nuovo si salva solo quando tutti i suoi file sono già qui: senza rete non
// può mai puntare a qualcosa che manca.
async function completa(indice, url) {
  const c = await caches.open(DATI), d = await indice.clone().json(), base = new URL('.', url);
  const file = Object.values(d.file).map(f => new URL(f, base).href);
  for (const f of file) if (!(await c.match(f))) await c.put(f, buona(await fetch(f)));
  await c.put(url, indice);
  for (const r of await c.keys()) if (r.url !== url && !file.includes(r.url) && !r.url.includes(`/${d.mappa}/`)) await c.delete(r);
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), qui = new URL(registration.scope);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(qui.pathname)) return;
  const p = u.pathname.slice(qui.pathname.length);
  if (p === 'data/indice.json') {
    let finito; e.waitUntil(new Promise(si => { finito = si; }));
    e.respondWith((async () => {
      try {
        const r = buona(await conTempo(new Request(u.href, { cache: 'no-cache' }), 4000)), copia = r.clone();
        inCorso ??= completa(copia, u.href).catch(() => {}).finally(() => { inCorso = null; });
        inCorso.then(finito);
        return r;
      } catch { finito(); return (await (await caches.open(DATI)).match(u.href)) || Response.error(); }
    })());
  } else if (p.startsWith('data/')) { // il nome contiene l'impronta: una copia è sempre giusta
    e.respondWith(caches.open(DATI).then(async c => (await c.match(u.href)) || fetch(e.request).then(r => { if (r.ok) e.waitUntil(c.put(u.href, r.clone())); return r; })));
  } else if (!p.startsWith('avvisi/')) {
    // Tutti i file del guscio sono della stessa versione; la nuova arriva con il prossimo sw.js.
    e.respondWith(caches.open(GUSCIO).then(async c => (await c.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' && (await c.match('index.html'))) || fetch(e.request)));
  }
});
