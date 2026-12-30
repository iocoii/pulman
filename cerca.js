// Ricerca di luoghi, vie, civici e fermate. Gemello di packages/luoghi/cerca.py; le voci
// arrivano già preparate da scripts/sito.py.
import { metri } from './piedi.js';
import { distanza, normalizza, parole, suono } from './testo.js';
const insieme = s => new Set(s.trim().split(/\s+/));
const VUOTE = insieme(`di del dello della dei degli delle da dal dalla a al allo alla ai alle in nel nella il lo la l i gli le un uno una per con su sul sulla e ed o d
  vicino presso davanti dietro accanto zona fermata fermate bus autobus pullman pulman linea andare vado voglio devo vorrei come arrivo arrivare arriva dove sta trova si
  portami verso fino n nei pressi c ci sono all dell nell dall sull mi serve raggiungere prendere prendo quale`);
const GENERI_VIA = insieme('via viale corso piazza piazzale piazzetta largo vico vicolo contrada strada traversa salita lungo localita');
const PESO_COMUNE = 2.6, SOGLIA = .56, SERVITO = 1200;
export const SICURA = .74;
const bigrammi = p => { const q = `^${p}$`, s = new Set(); for (let i = 0; i + 1 < q.length; i++) s.add(q.slice(i, i + 2)); return s; };
const tettoDi = n => n < 4 ? 0 : n < 7 ? 1 : n < 11 ? 2 : 3;
const metti = (m, k, v) => { const x = m.get(k); if (x) x.push(v); else m.set(k, [v]); };
const unici = v => [...new Map(v.map(x => [x.join(' '), x])).values()];
const cresce = (a, b) => a < b ? -1 : a > b ? 1 : 0;

export class Cercatore {
  constructor(voci, orario) {
    this.orario = orario;
    this.fermate = orario.fermate.flatMap((f, i) => f.punto ? [[i, f.punto]] : []);
    this.voci = voci.map(v => ({ ...v, varianti: v.varianti.map(x => x.split(' ')), contesto: new Set(v.contesto), tipi: new Set(v.tipi) }));
    this.comuni = new Set(this.voci.flatMap(v => parole(v.comune)).filter(w => !VUOTE.has(w)));
    const conta = new Map();
    this.nelNome = new Map(); this.nelContesto = new Map();
    this.voci.forEach((v, i) => {
      for (const w of new Set(v.varianti.flat())) { conta.set(w, (conta.get(w) || 0) + 1); metti(this.nelNome, w, i); }
      for (const w of new Set([...v.contesto, ...v.tipi])) metti(this.nelContesto, w, i);
    });
    this.massimo = Math.log(this.voci.length);
    this.idf = new Map([...conta].map(([w, n]) => [w, Math.log(this.voci.length / n)]));
    this.note = new Set([...this.nelNome.keys(), ...this.nelContesto.keys()]);
    this.vocabolario = [...this.note].sort(cresce);
    this.perSuono = new Map(); this.perBigramma = new Map(); this.ricordo = new Map();
    this.vocabolario.forEach((w, n) => { metti(this.perSuono, suono(w), w); for (const b of bigrammi(w)) metti(this.perBigramma, b, n); });
  }
  peso(w) { return VUOTE.has(w) ? .05 : this.comuni.has(w) ? PESO_COMUNE : GENERI_VIA.has(w) ? 1.2 : Math.max(1, this.idf.get(w) ?? this.massimo); }
  simili(q, ultima) {
    const k = q + (ultima ? '+' : '');
    if (!this.ricordo.has(k)) { if (this.ricordo.size > 5000) this.ricordo.clear(); this.ricordo.set(k, this.calcolaSimili(q, ultima)); }
    return this.ricordo.get(k);
  }
  calcolaSimili(q, ultima) {
    const out = new Map(), segna = (w, s) => { if (s > (out.get(w) ?? 0)) out.set(w, s); };
    if (this.note.has(q)) segna(q, 1);
    if (/\d/.test(q)) { // i numeri non hanno refusi: 12 non è 13
      for (const w of this.vocabolario) if (w !== q && w.startsWith(q) && /^\d/.test(w) && /^[a-z]+$/.test(w.slice(q.length))) segna(w, .85);
      return out;
    }
    const chiave = suono(q), comuni = new Map();
    if (q.length >= 3) for (const w of this.perSuono.get(chiave) || []) segna(w, .93);
    for (const b of bigrammi(q)) for (const n of this.perBigramma.get(b) || []) comuni.set(n, (comuni.get(n) || 0) + 1);
    for (const [n, quanti] of comuni) {
      const w = this.vocabolario[n];
      if (out.has(w) || /^\d/.test(w)) continue;
      if (w.startsWith(q) && q.length >= 2) { segna(w, (ultima ? .74 : .68) + .2 * q.length / w.length); continue; }
      if (q.length === 1) { if (w[0] === q && !ultima) segna(w, .62); continue; }
      const lungo = Math.max(q.length, w.length), tetto = tettoDi(Math.min(q.length, w.length));
      if (tetto && quanti >= lungo + 1 - 3 * tetto) {
        let d = distanza(q, w, tetto);
        if (d > tetto && chiave) { const l = Math.max(1, tetto - 1), d2 = distanza(chiave, suono(w), l); d = d2 <= l ? d2 + .6 : 99; }
        if (d <= tetto + .6) { segna(w, 1 - 1.15 * d / lungo - (w[0] !== q[0] ? .04 : 0)); continue; }
      }
      if (ultima && q.length >= 5 && w.length > q.length && distanza(q, w.slice(0, q.length), 1) <= 1) segna(w, .66);
    }
    if (q.length === 1 && this.note.has(q)) segna(q, 1);
    return new Map([...out].filter(x => x[1] >= .55));
  }
  letture(testo) {
    const base = parole(testo).filter(w => !/^\d{5}$/.test(w)), out = [base];
    for (const fila of unici([base, testo.toLowerCase().match(/[a-z0-9]+/g) || []])) for (let i = 0; i + 1 < fila.length; i++) {
      const unita = fila[i] + fila[i + 1];
      if (unita.length >= 6 && (this.note.has(unita) || this.perSuono.has(suono(unita)))) out.push([...fila.slice(0, i), unita, ...fila.slice(i + 2)]);
    }
    base.forEach((w, i) => {
      if (this.note.has(w) || w.length < 7) return;
      for (let k = 3; k < w.length - 1; k++) {
        const due = parole(`${w.slice(0, k)} ${w.slice(k)}`);
        if (due.length === 2 && due.every(x => this.note.has(x)) && !VUOTE.has(due[0])) out.push([...base.slice(0, i), ...due, ...base.slice(i + 1)]);
      }
    });
    return unici(out.filter(x => x.length)).slice(0, 8);
  }
  cerca(testo, { vicinoA = null, soloFermate = false, limite = 8 } = {}) {
    testo = testo.slice(0, 120);
    const migliori = new Map();
    for (const q of this.letture(testo)) for (const [i, t] of this.valuta(q, vicinoA, soloFermate, testo)) if (!migliori.has(i) || t.punteggio > migliori.get(i).punteggio) migliori.set(i, t);
    return this.senzaDoppioni([...migliori.values()].sort((a, b) => b.punteggio - a.punteggio || cresce(a.voce.nome, b.voce.nome) || cresce(a.voce.id, b.voce.id)), limite);
  }
  *valuta(q, vicinoA, soloFermate, testo) {
    const aperta = !testo.endsWith(' '), simili = q.map((w, k) => this.simili(w, aperta && k === q.length - 1));
    const pesi = simili.map((s, k) => { let w = q[k], m = -1; for (const [x, v] of s) if (v > m) { m = v; w = x; } return this.peso(w); });
    const candidati = new Map();
    simili.forEach((s, k) => {
      if (pesi[k] < .1 && q.length > 1) return;
      const voci = new Set();
      for (const w of s.keys()) { for (const i of this.nelNome.get(w) || []) voci.add(i); for (const i of this.nelContesto.get(w) || []) voci.add(i); }
      for (const i of voci) candidati.set(i, (candidati.get(i) || 0) + Math.round(pesi[k] * 10));
    });
    let civico = null, tetto = 0;
    for (let k = q.length - 1; k > 0 && civico === null; k--) if (/^\d{1,4}[a-z]?$/.test(q[k])) civico = k;
    for (const x of candidati.values()) if (x > tetto) tetto = x;
    for (const [i, forza] of candidati) {
      const v = this.voci[i];
      if (forza < tetto * .45 || (soloFermate && v.genere !== 'fermata')) continue;
      const t = this.punteggio(v, q, simili, pesi, civico, vicinoA);
      if (t.punteggio >= SOGLIA) yield [i, t];
    }
  }
  punteggio(v, q, simili, pesi, civico, vicinoA) {
    let migliore = 0, numero = '';
    const forte = (s, dove) => { let m = 0; for (const [w, x] of s) if (x > m && dove.has(w)) m = x; return m; };
    for (const vari of v.varianti) {
      const nelNome = new Set(vari), usate = new Map();
      let preso = 0, totale = 0, nomePreso = 0, questo = '';
      simili.forEach((s, k) => {
        const p = pesi[k];
        let w = '', forza = 0;
        for (const [x, y] of s) if (nelNome.has(x) && (y > forza || (y === forza && x > w))) { w = x; forza = y; }
        if (forza && !usate.has(w)) { usate.set(w, forza); nomePreso += p * forza; }
        else forza = Math.max(.97 * forte(s, v.contesto), .94 * forte(s, v.tipi));
        if (forza === 0 && k === civico && v.genere === 'via') { questo = q[k]; return; } // è il civico
        preso += p * forza; totale += p;
      });
      if (!totale) continue;
      const pesiNome = new Map([...nelNome].map(w => [w, this.peso(w)]));
      if (v.genere === 'via') for (const w of vari.slice(1, -1)) pesiNome.set(w, pesiNome.get(w) * .25);
      let sopra = 0, sotto = 0;
      for (const [w, f] of usate) sopra += pesiNome.get(w) * f;
      for (const x of pesiNome.values()) sotto += x;
      const punti = .8 * preso / totale + .16 * sopra / sotto - (nomePreso === 0 ? .04 : 0);
      if (punti > migliore) { migliore = punti; numero = questo; }
    }
    migliore += .006 * v.peso - Math.min(.1, .02 * Math.max(0, v.lontana - 1)) + .05 * v.servizio;
    if (vicinoA && v.punto) migliore += .05 * Math.exp(-metri(vicinoA, v.punto) / 1500);
    const t = { voce: v, punteggio: migliore, civico: '', punto: v.punto, precisione: 'esatta' };
    if (numero) { t.civico = numero; [t.punto, t.precisione] = this.posizioneCivico(v, numero); t.punteggio += { esatta: .03, vicina: .01, via: 0 }[t.precisione]; }
    return t;
  }
  posizioneCivico(v, numero) {
    if (Object.hasOwn(v.civici, numero)) return [v.civici[numero], 'esatta'];
    const n = parseInt(numero, 10), noti = Object.entries(v.civici).flatMap(([k, p]) => /^\d/.test(k) ? [[parseInt(k, 10), p]] : []).sort((a, b) => a[0] - b[0] || a[1][0] - b[1][0] || a[1][1] - b[1][1]);
    const giusto = noti.find(x => x[0] === n);
    if (giusto) return [giusto[1], 'esatta'];
    const sotto = noti.filter(x => x[0] < n).at(-1), sopra = noti.find(x => x[0] > n);
    const vicino = (punti, p) => punti.reduce((a, b) => metri(b, p) < metri(a, p) ? b : a);
    if (sotto && sopra && sopra[0] - sotto[0] <= 120) {
      const k = (n - sotto[0]) / (sopra[0] - sotto[0]), stima = [0, 1].map(i => sotto[1][i] + (sopra[1][i] - sotto[1][i]) * k);
      return [vicino(v.punti.length ? v.punti : [stima], stima), 'vicina'];
    }
    const prossimo = noti.reduce((a, b) => !a || Math.abs(b[0] - n) < Math.abs(a[0] - n) ? b : a, null);
    return prossimo && Math.abs(prossimo[0] - n) <= 20 ? [prossimo[1], 'vicina'] : [v.punto, 'via'];
  }
  senzaDoppioni(trovati, limite) {
    const out = [];
    for (const t of trovati) {
      const nome = normalizza(t.voce.nome);
      if (!out.some(u => t.voce.punto && u.voce.punto && metri(t.voce.punto, u.voce.punto) < 400 && nome === normalizza(u.voce.nome) && (t.voce.genere === 'fermata') === (u.voce.genere === 'fermata'))) out.push(t);
      if (out.length === limite) break;
    }
    return out.filter(t => t.punteggio >= out[0].punteggio - .24); // molto più debole = rumore
  }
  fermateVicine(p, raggio = SERVITO, quante = 3) {
    return this.fermate.map(([i, q]) => [metri(p, q), i]).filter(x => x[0] <= raggio).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, quante).map(([d, i]) => [this.orario.fermate[i], d]);
  }
}
