// Mappa di sfondo disegnata sul telefono dai riquadri OSM serviti da noi: nessun sito esterno.
import { api } from './dati.js';
const L = window.L;
const MONDO = 4096, LARGO = 11, FINE = 14;
const cache = new Map();
const riquadro = k => {
  if (!cache.has(k)) {
    cache.set(k, api('mappa/' + k).catch(e => { cache.delete(k); throw e; }));
    if (cache.size > 160) cache.delete(cache.keys().next().value);
  }
  return cache.get(k);
};
const SPESSORE = { 1: [2.6, 4.5, 9, 16], 2: [2.2, 3.6, 8, 15], 3: [1.3, 2.6, 6.5, 13], 4: [0, 1.4, 4.4, 10], 5: [0, .7, 2.2, 6], 6: [0, .5, 1.2, 2] };

const Sfondo = L.GridLayer.extend({
  createTile(c, fatto) {
    const lato = this.getTileSize().x, dpr = Math.min(2, window.devicePixelRatio || 1);
    const tela = document.createElement('canvas');
    tela.width = tela.height = lato * dpr;
    const base = c.z >= 13 ? FINE : LARGO;
    this._disegna(tela, c, base, lato, dpr).then(() => fatto(null, tela), e => fatto(e, tela));
    return tela;
  },
  async _disegna(tela, c, base, lato, dpr) {
    const g = tela.getContext('2d'), d = c.z - base, pezzi = [];
    if (d >= 0) pezzi.push([c.x >> d, c.y >> d]);
    else for (let i = 0; i < 2 ** -d; i++) for (let j = 0; j < 2 ** -d; j++) pezzi.push([c.x * 2 ** -d + i, c.y * 2 ** -d + j]);
    const scala = lato * dpr * 2 ** d / MONDO;
    const tutti = await Promise.all(pezzi.map(async ([x, y]) => [await riquadro(`${base}/${x}/${y}`), (x * 2 ** d - c.x) * lato * dpr, (y * 2 ** d - c.y) * lato * dpr]));
    const quota = c.z <= 12 ? 0 : c.z <= 14 ? 1 : c.z <= 16 ? 2 : 3;
    const traccia = (p, ox, oy) => { g.moveTo(p[0] * scala + ox, p[1] * scala + oy); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] * scala + ox, p[i + 1] * scala + oy); };
    const area = (strato, colore) => { g.fillStyle = colore; for (const [q, x, y] of tutti) for (const [p] of q[strato] || []) { g.beginPath(); traccia(p, x, y); g.fill(); } };
    g.fillStyle = '#f7f3ef'; g.fillRect(0, 0, tela.width, tela.height);
    g.lineJoin = g.lineCap = 'round';
    area('v', '#e4ecd9'); area('a', '#bcd9e8');
    g.strokeStyle = '#bcd9e8';
    for (const [q, x, y] of tutti) for (const [grande, p] of q.w || []) { g.lineWidth = (grande ? 3 : 1) * dpr * (1 + quota * .6); g.beginPath(); traccia(p, x, y); g.stroke(); }
    if (c.z >= 15) area('e', '#eae1da');
    area('p', '#fffdfb');
    for (const bordo of [true, false]) for (const classe of [6, 5, 4, 3, 2, 1]) {
      const s = SPESSORE[classe][quota] * dpr;
      if (!s || (bordo && classe === 6)) continue;
      g.lineWidth = bordo ? s + 1.6 * dpr : s;
      g.strokeStyle = bordo ? '#dccfc6' : classe === 1 ? '#f0cfa8' : classe === 2 ? '#f7e3c4' : classe === 6 ? '#cfc2ba' : '#fff';
      g.beginPath();
      for (const [q, x, y] of tutti) for (const [k, , p] of q.s || []) if (k === classe) traccia(p, x, y);
      g.stroke();
    }
    g.strokeStyle = '#b5aaa3'; g.lineWidth = 1.2 * dpr; g.setLineDash([5 * dpr, 4 * dpr]);
    g.beginPath(); for (const [q, x, y] of tutti) for (const [p] of q.f || []) traccia(p, x, y); g.stroke(); g.setLineDash([]);
    if (c.z >= 15) this._nomi(g, tutti, scala, dpr, tela.width, c.z);
  },
  _nomi(g, tutti, scala, dpr, lato, z) {
    // Un nome solo dove il tratto dritto è lungo abbastanza da contenerlo.
    g.font = `600 ${(z >= 17 ? 13 : 11.5) * dpr}px "Fira Sans",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const messi = [];
    for (const [q, ox, oy] of tutti) for (const [classe, nome, p] of q.s || []) {
      if (!nome || (classe === 4 && z < 16)) continue;
      const largo = g.measureText(nome).width;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const x1 = p[i] * scala + ox, y1 = p[i + 1] * scala + oy, x2 = p[i + 2] * scala + ox, y2 = p[i + 3] * scala + oy;
        const x = (x1 + x2) / 2, y = (y1 + y2) / 2, m = largo / 2;
        if (Math.hypot(x2 - x1, y2 - y1) < largo * 1.05 || x < m || y < m || x > lato - m || y > lato - m) continue;
        if (messi.some(([a, b, n]) => Math.hypot(a - x, b - y) < (n === nome ? 260 : 60) * dpr)) continue;
        let ang = Math.atan2(y2 - y1, x2 - x1);
        if (Math.abs(ang) > Math.PI / 2) ang += Math.PI;
        g.save(); g.translate(x, y); g.rotate(ang);
        g.lineWidth = 3 * dpr; g.strokeStyle = '#fffc'; g.strokeText(nome, 0, 0); g.fillStyle = '#6b615c'; g.fillText(nome, 0, 0); g.restore();
        messi.push([x, y, nome]);
        break;
      }
    }
  },
});

export function creaMappa(el, opzioni = {}) {
  let viva = true;
  const m = L.map(el, { zoomControl: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false, minZoom: 11, maxZoom: 18, maxBounds: [[39.1, 15.95], [39.57, 16.55]], ...opzioni });
  new Sfondo({ minZoom: 11, maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
  m.attributionControl.setPrefix(false);
  L.control.zoom({ position: 'bottomright', zoomInTitle: 'Ingrandisci', zoomOutTitle: 'Riduci' }).addTo(m);
  m.on('unload', () => { viva = false; });
  api('mappa/nomi').then(nomi => {
    if (!viva) return;
    const strato = L.layerGroup().addTo(m);
    const aggiorna = () => {
      strato.clearLayers();
      const z = m.getZoom(), b = m.getBounds(), presi = [];
      if (z >= 17) return;
      for (const [nome, lat, lon, peso] of nomi) {
        if (peso < (z < 12 ? 9 : z < 13 ? 7 : z < 14 ? 6 : 5) || !b.contains([lat, lon])) continue;
        const p = m.latLngToContainerPoint([lat, lon]);
        if (presi.some(q => Math.abs(q.x - p.x) < 80 && Math.abs(q.y - p.y) < 22)) continue;
        presi.push(p);
        const e = document.createElement('span'); e.textContent = nome;
        L.marker([lat, lon], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'paese' + (peso >= 9 ? ' gr' : ''), html: e }) }).addTo(strato);
      }
    };
    m.on('moveend', aggiorna); aggiorna();
  }).catch(() => {});
  return m;
}

const palla = (p, o) => L.circleMarker(p, { radius: 6, color: '#a8452a', weight: 2.5, fillColor: '#fff', fillOpacity: 1, ...o });

export function disegnaTratti(m, tratti, bordi = [24, 24]) {
  const tutto = L.latLngBounds([]);
  for (const t of tratti) {
    if (!t.tracciato?.length) continue;
    const piedi = t.tipo === 'piedi';
    if (!piedi) L.polyline(t.tracciato, { color: '#fff', weight: 9, opacity: .9 }).addTo(m);
    L.polyline(t.tracciato, piedi ? { color: '#5b514c', weight: 4, dashArray: '1 8' } : { color: '#a8452a', weight: 5 }).addTo(m);
    t.tracciato.forEach(p => tutto.extend(p));
  }
  for (const t of tratti) {
    const f = (t.fermate || []).filter(x => x.punto);
    f.forEach((x, i) => {
      const capo = i === 0 || i === f.length - 1;
      const c = palla(x.punto, capo ? { radius: 8 } : { radius: 3.5, weight: 1.5 }).addTo(m);
      const e = document.createElement('span'); e.textContent = `${x.ora ? x.ora + ' ' : ''}${x.nome}`;
      c.bindTooltip(e, { direction: 'top', offset: [0, -6] });
    });
  }
  if (tutto.isValid()) m.fitBounds(tutto, { padding: bordi, maxZoom: 16 });
  return tutto;
}
export const segnaposto = (m, p, colore = '#2a2422') => palla(p, { radius: 8, color: '#fff', weight: 3, fillColor: colore }).addTo(m);
