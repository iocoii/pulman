// Viaggi con bus, cambi e tratti a piedi. Gemello di packages/percorsi/viaggi.py: lì sono
// spiegate le scelte. Un viaggio è { giorno, parte, arriva, tratti, cambi, minutiPiedi, ... }.
import { metri, minutiAPiedi } from './piedi.js';
export const GIORNO = 1440, A_PIEDI_MAX = 1300;
const CAMBIO = 2, MARGINE_PIEDI = 1, CAMBI_MAX = 3, A_PIEDI_POCO = 450, CAMMINATA_DIRETTA = 4000, GIORNI_AVANTI = 3, INF = 2 ** 30;
export const piuGiorni = (g, n) => { const d = new Date(g + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const giorniFra = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

export function viaggio(giorno, parte, arriva, tratti) {
  const bus = tratti.filter(t => t.bus).length, piedi = tratti.filter(t => !t.bus);
  const cambi = Math.max(0, bus - 1), minutiPiedi = piedi.reduce((s, t) => s + t.minuti, 0);
  return { giorno, parte, arriva, tratti, cambi, minutiPiedi, metriPiedi: piedi.reduce((s, t) => s + t.metri, 0), soloPiedi: !bus, fatica: arriva - parte + .6 * minutiPiedi + 7 * cambi };
}
const confronta = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
const primoDa = (v, p) => { let a = 0, b = v.length; while (a < b) { const m = (a + b) >> 1; if (v[m] < p) a = m + 1; else b = m; } return a; };

class Rete {
  constructor(n, corse) {
    const gruppi = new Map();
    for (const c of [...corse].sort((x, y) => confronta(x[2], y[2]) || x[2].length - y[2].length || x[0] - y[0])) {
      const k = c[1].join();
      if (!gruppi.has(k)) gruppi.set(k, []);
      const file = gruppi.get(k), fila = file.find(f => f.at(-1)[2].every((a, i) => a <= c[2][i]));
      if (fila) fila.push(c); else file.push([c]);
    }
    this.schemi = []; this.diFermata = Array.from({ length: n }, () => []);
    for (const file of gruppi.values()) for (const fila of file) {
      const fermate = fila[0][1];
      fermate.forEach((f, i) => this.diFermata[f].push([this.schemi.length, i]));
      this.schemi.push({ fermate, corse: fila.map(c => [c[0], c[2]]), colonne: fermate.map((_, i) => fila.map(c => c[2][i])) });
    }
  }
}

function raptor(rete, accesso, cambiPiedi, giri, tetto = INF) {
  let pronto = new Map(accesso);
  const primo = new Map(), miglior = new Map(accesso), out = [], di = (m, k) => m.get(k) ?? INF;
  for (let g = 0; g < giri; g++) {
    const coda = new Map(), arrivi = new Map(), bus = new Map(), nuovo = new Map(), piedi = new Map();
    for (const f of pronto.keys()) for (const [s, i] of rete.diFermata[f]) if (i < di(coda, s)) coda.set(s, i);
    for (const [si, inizio] of coda) {
      const schema = rete.schemi[si];
      let corsa = -1, sale = 0, tempi = null;
      for (let i = inizio; i < schema.fermate.length; i++) {
        const f = schema.fermate[i];
        if (corsa >= 0) { const t = tempi[i]; if (t < di(primo, f) && t <= tetto) { primo.set(f, t); arrivi.set(f, t); bus.set(f, [si, corsa, sale, i]); } }
        const p = pronto.get(f);
        if (p !== undefined && (corsa < 0 || p < tempi[i])) {
          const k = primoDa(schema.colonne[i], p);
          if (k < schema.corse.length && (corsa < 0 || k < corsa)) { corsa = k; sale = i; tempi = schema.corse[k][1]; }
        }
      }
    }
    for (const [f, t] of arrivi) {
      if (t + CAMBIO < di(miglior, f)) { miglior.set(f, t + CAMBIO); nuovo.set(f, t + CAMBIO); piedi.delete(f); }
      for (const [h, w] of cambiPiedi[f]) { const q = t + w + MARGINE_PIEDI; if (q < di(miglior, h)) { miglior.set(h, q); nuovo.set(h, q); piedi.set(h, f); } }
    }
    out.push({ arrivi, bus, piedi });
    if (!nuovo.size) break;
    pronto = nuovo;
  }
  return out;
}

export class Pianificatore {
  // `cambi[i]` = [[fermata, metri], ...] raggiungibili a piedi, già calcolati alla pubblicazione.
  constructor(orario, cambi, grafo) {
    Object.assign(this, { orario, grafo, reti: new Map() });
    this.cambiPiedi = cambi.map(v => v.map(([j, m]) => [j, minutiAPiedi(m)]));
    this.metriCambio = new Map(cambi.flatMap((v, i) => v.map(([j, m]) => [i + ',' + j, m])));
  }
  rete(giorno) {
    if (this.reti.has(giorno)) return this.reti.get(giorno);
    const o = this.orario, ieri = piuGiorni(giorno, -1), corse = [];
    o.corse.forEach((c, i) => { if (o.attiva(c.servizio, giorno)) corse.push([i, c.fermate, c.minuti]); });
    o.corse.forEach((c, i) => { if (c.minuti.at(-1) > GIORNO && o.attiva(c.servizio, ieri)) corse.push([i, c.fermate, c.minuti.map(m => m - GIORNO)]); });
    const n = o.fermate.length, reti = [new Rete(n, corse), new Rete(n, corse.map(([i, f, t]) => [i, [...f].reverse(), t.map(m => -m).reverse()]))];
    if (this.reti.size > 12) this.reti.clear();
    this.reti.set(giorno, reti);
    return reti;
  }
  vicine(r, limite) {
    const out = new Map();
    this.orario.fermate.forEach((f, i) => { if (f.punto && metri(r.origine, f.punto) <= limite) { const d = r.finoA(f.punto); if (d !== null && d <= limite) out.set(i, d); } });
    return out;
  }
  cerca(da, a, giorno, minuto, { fermataDa = null, fermataA = null, arrivaEntro = false, quanti = 5 } = {}) {
    const rDa = da && this.grafo.da(da, CAMMINATA_DIRETTA), rA = a && this.grafo.da(a, A_PIEDI_MAX);
    const acc = rDa ? this.vicine(rDa, A_PIEDI_MAX) : new Map(), egr = rA ? this.vicine(rA, A_PIEDI_MAX) : new Map();
    if (fermataDa !== null) acc.set(fermataDa, 0);
    if (fermataA !== null) egr.set(fermataA, 0);
    let diretto = null;
    const m = rDa && a ? rDa.finoA(a) : null;
    if (m !== null) { const w = Math.max(1, minutiAPiedi(m)), inizio = arrivaEntro ? minuto - w : minuto; diretto = viaggio(giorno, inizio, inizio + w, [{ da: null, a: null, metri: m, minuti: w }]); }
    for (let avanti = 0; avanti < (arrivaEntro ? 1 : GIORNI_AVANTI + 1); avanti++) {
      const t0 = avanti ? 0 : minuto, trovati = this.delGiorno(piuGiorni(giorno, avanti), t0, acc, egr, arrivaEntro, quanti);
      const scelti = scegli(trovati, avanti ? null : diretto, t0, arrivaEntro, quanti);
      if (scelti.length && (avanti || scelti.some(v => !v.soloPiedi))) return scelti;
      if (diretto && !avanti && diretto.minutiPiedi <= 25) return [diretto];
    }
    return diretto ? [diretto] : [];
  }
  delGiorno(giorno, t0, acc, egr, entro, quanti) {
    if (!acc.size || !egr.size) return [];
    const out = new Map(), vicini = (m, l) => new Map([...m].filter(x => x[1] <= l));
    for (const limite of [A_PIEDI_MAX, A_PIEDI_POCO]) {
      const va = vicini(acc, limite), ve = vicini(egr, limite);
      if (limite === A_PIEDI_POCO && va.size === acc.size && ve.size === egr.size) break;
      if (!va.size || !ve.size) continue;
      let t = t0;
      for (let i = 0; i <= quanti; i++) {
        const gruppo = this.pareto(giorno, t, va, ve, entro);
        if (!gruppo.length) break;
        for (const v of gruppo) out.set([v.parte, v.arriva, v.cambi, Math.round(v.metriPiedi)].join(), v);
        t = entro ? Math.max(...gruppo.map(v => v.arriva)) - 1 : Math.min(...gruppo.map(v => v.parte)) + 1;
        if (Math.abs(t - t0) > 300) break;
      }
    }
    return [...out.values()];
  }
  pareto(giorno, t, acc, egr, entro) {
    const [diritta, specchio] = this.rete(giorno), inMinuti = m => new Map([...m].map(([f, x]) => [f, minutiAPiedi(x)]));
    const [prima, seconda] = entro ? [specchio, diritta] : [diritta, specchio], [l1, l2] = entro ? [egr, acc].map(inMinuti) : [acc, egr].map(inMinuti);
    const inizio = entro ? -t : t, piu = (m, x) => new Map([...m].map(([f, w]) => [f, x + w])), out = [];
    let migliore = INF;
    raptor(prima, piu(l1, inizio), this.cambiPiedi, CAMBI_MAX + 1).forEach(({ arrivi }, k) => {
      let fine = INF;
      for (const [f, w] of l2) if (arrivi.has(f)) fine = Math.min(fine, arrivi.get(f) + w);
      if (fine >= migliore) return;
      migliore = fine;
      const v = this.ricostruisci(giorno, seconda, raptor(seconda, piu(l2, -fine), this.cambiPiedi, k + 1, -inizio), l1, acc, egr, !entro);
      if (v) out.push(v);
    });
    return out;
  }
  ricostruisci(giorno, rete, giri, fine, acc, egr, specchiata) {
    let meglio = null;
    giri.forEach(({ arrivi }, k) => { for (const [f, w] of fine) if (arrivi.has(f)) { const s = [arrivi.get(f) + w, k, w, f]; if (!meglio || confronta(s, meglio) < 0) meglio = s; } });
    if (!meglio) return null;
    let [, k, , f] = meglio;
    const ultima = f, pezzi = [];
    for (;;) {
      const [si, corsa, sale, scende] = giri[k].bus.get(f), s = rete.schemi[si], [ci, tempi] = s.corse[corsa], n = s.fermate.length - 1;
      pezzi.push(specchiata ? { bus: true, corsa: ci, sale: n - scende, scende: n - sale, parte: -tempi[scende], arriva: -tempi[sale] } : { bus: true, corsa: ci, sale, scende, parte: tempi[sale], arriva: tempi[scende] });
      f = s.fermate[sale];
      if (k === 0) break;
      k--;
      const g = giri[k].piedi.get(f);
      if (g !== undefined) { const m = this.metriCambio.get(g + ',' + f); pezzi.push({ da: specchiata ? f : g, a: specchiata ? g : f, metri: m, minuti: minutiAPiedi(m) }); f = g; }
    }
    const [prima, dopo] = specchiata ? [ultima, f] : [f, ultima];
    if (!specchiata) pezzi.reverse();
    const bus = pezzi.filter(p => p.bus), wa = minutiAPiedi(acc.get(prima)), we = minutiAPiedi(egr.get(dopo));
    return viaggio(giorno, bus[0].parte - wa, bus.at(-1).arriva + we, [{ da: null, a: prima, metri: acc.get(prima), minuti: wa }, ...pezzi, { da: dopo, a: null, metri: egr.get(dopo), minuti: we }]);
  }
}

const domina = (i, j) => i.parte >= j.parte && i.arriva <= j.arriva && i.cambi <= j.cambi && i.minutiPiedi <= j.minutiPiedi + 3
  && !(i.parte === j.parte && i.arriva === j.arriva && i.cambi === j.cambi && i.minutiPiedi === j.minutiPiedi);
function vale(v, piedi, t0, entro) {
  const w = piedi.minutiPiedi, tempo = entro ? t0 - v.parte : v.arriva - t0;
  return (tempo + 4 <= w && v.minutiPiedi < w) || (w >= 18 && v.minutiPiedi <= .5 * w && v.arriva - v.parte <= 1.3 * w);
}
function scegli(trovati, diretto, t0, entro, quanti) {
  if (diretto) trovati = trovati.filter(v => vale(v, diretto, t0, entro));
  let buoni = trovati.filter(v => !trovati.some(u => domina(u, v)));
  const minima = Math.min(...buoni.map(v => v.fatica));
  buoni = buoni.filter(v => v.fatica <= 1.5 * minima + 12);
  let puliti = buoni.filter(v => !buoni.some(u => u !== v && u.parte >= v.parte - 5 && u.arriva <= v.arriva + 5 && u.fatica + 6 < v.fatica));
  puliti.sort((x, y) => entro ? y.parte - x.parte || x.arriva - y.arriva : x.arriva - y.arriva || y.parte - x.parte);
  puliti = puliti.slice(0, quanti);
  if (diretto && (diretto.minutiPiedi <= 45 || !puliti.length)) puliti.push(diretto);
  return puliti.sort((x, y) => x.soloPiedi - y.soloPiedi || x.parte - y.parte || x.arriva - y.arriva);
}
export function consigliato(viaggi, giorno, t0, entro) {
  let k = 0, minimo = Infinity;
  viaggi.forEach((v, i) => { const c = v.fatica + Math.max(0, (entro ? t0 - v.arriva : v.parte - t0) + giorniFra(v.giorno, giorno) * GIORNO); if (c < minimo) { minimo = c; k = i; } });
  return k;
}
