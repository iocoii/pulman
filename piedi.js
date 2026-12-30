// Cammini a piedi sulle strade vere. Gemello di packages/percorsi/piedi.py.
const VELOCITA = 1.2, AGGANCIO_MAX = 400, CELLA = 300, RAD = Math.PI / 180;
export const metri = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] + b[0]) / 2 * RAD)) * 111320;
export const minutiAPiedi = m => m > 20 ? Math.ceil(m / VELOCITA / 60) : 0;
const uguali = (p, q) => p[0] === q[0] && p[1] === q[1];

class Coda { // la distanza più piccola esce per prima
  constructor() { this.v = []; }
  metti(d, n) {
    const v = this.v; let i = v.length; v.push([d, n]);
    while (i) { const p = (i - 1) >> 1; if (v[p][0] < d || (v[p][0] === d && v[p][1] <= n)) break; v[i] = v[p]; i = p; }
    v[i] = [d, n];
  }
  togli() {
    const v = this.v, primo = v[0], x = v.pop(), n = v.length;
    if (n) {
      let i = 0;
      const minore = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && minore(v[c + 1], v[c])) c++; if (!minore(v[c], x)) break; v[i] = v[c]; i = c; }
      v[i] = x;
    }
    return primo;
  }
}

class Raggiunti {
  constructor(grafo, origine, limite) {
    Object.assign(this, { grafo, origine, limite, dist: new Map(), da: new Map(), aggancio: grafo.aggancia(origine) });
    if (!this.aggancio) return;
    const [fuori, arco, , lungo] = this.aggancio, [a, b, totale] = grafo.archi[arco], coda = new Coda();
    for (const [n, d] of [[a, fuori + lungo], [b, fuori + totale - lungo]]) if (d < (this.dist.get(n) ?? Infinity)) { this.dist.set(n, d); this.da.set(n, [-1, arco]); coda.metti(d, n); }
    while (coda.v.length) {
      const [d, n] = coda.togli();
      if (d > this.dist.get(n)) continue;
      for (const [m, w, e] of grafo.adiacenti[n]) {
        const nd = d + w;
        if (nd <= limite && nd < (this.dist.get(m) ?? Infinity)) { this.dist.set(m, nd); this.da.set(m, [n, e]); coda.metti(nd, m); }
      }
    }
  }
  finoA(p) { const t = this.ultimo(p); return t && t[0] <= this.limite ? t[0] : null; }
  ultimo(p) {
    if (metri(this.origine, p) < 15) return [metri(this.origine, p), null, p];
    const fine = this.grafo.aggancia(p);
    if (!this.aggancio || !fine) return null;
    const [fuori, arco, punto, lungo] = fine, [a, b, totale] = this.grafo.archi[arco], scelte = [];
    if (arco === this.aggancio[1]) scelte.push([this.aggancio[0] + Math.abs(lungo - this.aggancio[3]) + fuori, null, punto]);
    if (this.dist.has(a)) scelte.push([this.dist.get(a) + lungo + fuori, a, punto]);
    if (this.dist.has(b)) scelte.push([this.dist.get(b) + totale - lungo + fuori, b, punto]);
    return scelte.reduce((x, y) => !x || y[0] < x[0] ? y : x, null);
  }
  linea(p) {
    const trovato = this.ultimo(p);
    if (!trovato || !this.aggancio) return [this.origine, p];
    let [, nodo, punto] = trovato;
    const pezzi = [p, punto], fine = this.grafo.aggancia(p);
    if (nodo !== null && fine) {
      pezzi.push(...this.grafo.tratto(fine[1], punto, nodo));
      for (;;) {
        const [prima, arco] = this.da.get(nodo);
        if (prima === -1) { pezzi.push(...this.grafo.tratto(arco, this.aggancio[2], nodo).reverse()); break; }
        pezzi.push(...this.grafo.forma(arco, nodo));
        nodo = prima;
      }
    }
    pezzi.push(this.aggancio[2], this.origine);
    return pezzi.reverse().filter((q, i, v) => !i || !uguali(q, v[i - 1]));
  }
}

export class Grafo {
  constructor({ nodi, archi }) {
    this.nodi = nodi; this.archi = archi;
    this.adiacenti = nodi.map(() => []);
    this.celle = new Map(); this.agganci = new Map();
    archi.forEach(([a, b, m], i) => {
      this.adiacenti[a].push([b, m, i]); this.adiacenti[b].push([a, m, i]);
      const punti = this.punti(i), celle = new Set();
      for (let j = 1; j < punti.length; j++) {
        const p = punti[j - 1], q = punti[j], passi = 1 + Math.floor(metri(p, q) / 200);
        for (let k = 0; k <= passi; k++) celle.add(this.cella(Math.trunc((p[0] + (q[0] - p[0]) * k / passi) * CELLA), Math.trunc((p[1] + (q[1] - p[1]) * k / passi) * CELLA)));
      }
      for (const c of celle) { const v = this.celle.get(c); if (v) v.push(i); else this.celle.set(c, [i]); }
    });
  }
  cella(x, y) { return x * 1e6 + y; }
  punti(i) { const [a, b, , g] = this.archi[i]; return [this.nodi[a], ...g, this.nodi[b]]; }
  static proietta(p, a, b) {
    const k = Math.cos(p[0] * RAD), bx = (b[1] - a[1]) * k, by = b[0] - a[0], n = bx * bx + by * by;
    const t = Math.min(1, Math.max(0, n === 0 ? 0 : (((p[1] - a[1]) * k) * bx + (p[0] - a[0]) * by) / n));
    return [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], t];
  }
  aggancia(p) { // [metri fuori strada, arco, punto sulla strada, metri lungo l'arco]
    const chiave = p[0] + ',' + p[1];
    if (this.agganci.has(chiave)) return this.agganci.get(chiave);
    const x = Math.trunc(p[0] * CELLA), y = Math.trunc(p[1] * CELLA);
    let m = null;
    for (const raggio of [1, 2]) {
      const visti = new Set();
      for (let dx = -raggio; dx <= raggio; dx++) for (let dy = -raggio; dy <= raggio; dy++) for (const i of this.celle.get(this.cella(x + dx, y + dy)) || []) visti.add(i);
      for (const i of visti) {
        const punti = this.punti(i);
        let fatti = 0;
        for (let j = 1; j < punti.length; j++) {
          const [q, t] = Grafo.proietta(p, punti[j - 1], punti[j]), d = metri(p, q), lungo = metri(punti[j - 1], punti[j]);
          if (!m || d < m[0]) m = [d, i, q, Math.min(this.archi[i][2], fatti + t * lungo)];
          fatti += lungo;
        }
      }
      if (m) break;
    }
    if (m && m[0] > AGGANCIO_MAX) m = null;
    this.agganci.set(chiave, m);
    return m;
  }
  forma(arco, da) { const p = this.punti(arco); return this.archi[arco][0] === da ? p : p.reverse(); }
  tratto(arco, punto, nodo) {
    const punti = this.forma(arco, nodo);
    let k = 0, minimo = Infinity;
    for (let i = 0; i + 1 < punti.length; i++) { const d = metri(punto, Grafo.proietta(punto, punti[i], punti[i + 1])[0]); if (d < minimo) { minimo = d; k = i; } }
    return [punto, ...punti.slice(0, k + 1).reverse()];
  }
  da(p, limite) { return new Raggiunti(this, p, limite); }
}
