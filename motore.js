// Risponde alle domande dell'app senza un server: orari, ricerca e percorsi si calcolano
// sul telefono. Gemello di apps/api/servizio.py; tests/test_motore.py confronta le risposte.
import { Grafo, metri, minutiAPiedi } from './piedi.js';
import { Cercatore, SICURA } from './cerca.js';
import { Pianificatore, consigliato, viaggio, piuGiorni, A_PIEDI_MAX, GIORNO } from './viaggi.js';
const SCARTO_TRACCIATO = 130;
const ora = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`;
const sei = p => p && p.map(x => Math.round(x * 1e6) / 1e6);
const cresce = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const uguali = (p, q) => p[0] === q[0] && p[1] === q[1];
const errore = (stato, testo) => Object.assign(new Error(testo), { stato });

class Orario {
  constructor(d) {
    Object.assign(this, { versione: d.versione, controllato: d.controllato, linee: d.linee, fermate: d.fermate, base: Date.parse(d.base), servizi: d.servizi });
    this.corse = d.corse.map(([id, linea, verso, servizio, sequenza, minuti, stimati, richiesta]) => ({ id, linea, verso, servizio, fermate: d.sequenze[sequenza], minuti, stimati: new Set(stimati), richiesta: new Set(richiesta) }));
    this.perId = new Map(this.fermate.map((f, i) => [f.id, i]));
    this.perCorsa = new Map(this.corse.map((c, i) => [c.id, i]));
    this.passaggi = this.fermate.map(() => []);
    this.corse.forEach((c, ci) => c.fermate.forEach((f, k) => this.passaggi[f].push([ci, k])));
  }
  attiva(servizio, giorno) { return this.servizi[servizio][Math.round((Date.parse(giorno) - this.base) / 864e5)] === '1'; }
}

export class Motore {
  // `leggi(nome)` restituisce un file di dati: ciò che pesa si carica solo quando serve.
  constructor(leggi) { this.leggi = leggi; this.pronti = new Map(); }
  uno(nome, fai) {
    if (!this.pronti.has(nome)) this.pronti.set(nome, fai().catch(e => { this.pronti.delete(nome); throw e; }));
    return this.pronti.get(nome);
  }
  dati() { return this.uno('orario', async () => { const d = await this.leggi('orario'); return { ...d, o: new Orario(d), autostazione: d.fermate.findIndex(f => f.nome === 'Autostazione') }; }); }
  tracciati() { return this.uno('tracciati', () => this.leggi('tracciati')); }
  cercatore() { return this.uno('cercatore', async () => new Cercatore(await this.leggi('luoghi'), (await this.dati()).o)); }
  piano() { return this.uno('piano', async () => { const d = await this.dati(); return new Pianificatore(d.o, d.cambi, new Grafo(await this.leggi('piedi'))); }); }

  async rispondi(percorso, q = {}, adesso) {
    const [cosa, id, dopo] = percorso.split('/'), chi = id && decodeURIComponent(id);
    const giorno = q.giorno || adesso.giorno;
    if (!/^\d{4}-\d\d-\d\d$/.test(giorno) || Number.isNaN(Date.parse(giorno))) throw errore(422, 'giorno non valido');
    if (cosa === 'stato') return this.stato(adesso);
    if (cosa === 'cerca') return this.cerca(q.q, q.lat != null ? [+q.lat, +q.lon] : null, !!q.solo_fermate);
    if (cosa === 'vicine') return { fermate: await this.vicine([+q.lat, +q.lon], +(q.quante || 5)) };
    if (cosa === 'intorno') return this.intorno([+q.lat, +q.lon], +(q.quante || 4));
    if (cosa === 'inviaggio') return this.inViaggio(adesso);
    if (cosa === 'fermate') return dopo ? this.partenze(chi, giorno) : { fermate: (await this.dati()).o.fermate };
    if (cosa === 'corse') return this.corsa(chi);
    if (cosa === 'linee') return chi ? this.linea(chi, giorno) : this.linee();
    if (cosa === 'percorsi') { const [h, m] = (q.ora || '').split(':'); return this.percorsi(q.da, q.a, giorno, q.ora ? +h * 60 + +m : adesso.minuti, !!q.arriva_entro); }
    throw errore(404, 'richiesta sconosciuta');
  }
  async stato(adesso) { const { o } = await this.dati(); return { versione: o.versione, controllato: o.controllato, linee: o.linee, corse: o.corse.length, fermate: o.fermate.length, oggi: adesso.giorno, adesso: ora(adesso.minuti) }; }

  // ---- ricerca
  async cerca(testo, vicinoA, soloFermate) {
    const c = await this.cercatore(), trovati = c.cerca(testo, { vicinoA, soloFermate });
    return { risultati: trovati.map(t => this.trovato(c, t)), sicuro: trovati.length > 0 && trovati[0].punteggio >= SICURA };
  }
  trovato(c, t) {
    const v = t.voce, out = { id: v.id, nome: t.civico ? `${v.nome} ${t.civico}` : v.nome, tipo: v.tipo, genere: v.genere, comune: v.comune, quartiere: v.quartiere, punto: sei(t.punto), precisione: t.precisione, vicine: [], servito: false };
    if (v.genere === 'fermata') return { ...out, ...c.orario.fermate[c.orario.perId.get(v.id)], servito: true };
    if (v.genere !== 'fuori' && t.punto) {
      out.vicine = c.fermateVicine(t.punto).map(([f, d]) => ({ id: f.id, nome: f.nome, comune: f.comune, linee: f.linee, minuti: Math.max(1, minutiAPiedi(d * 1.3)) }));
      out.servito = out.vicine.length > 0;
    }
    return out;
  }
  async vicine(p, quante) {
    const g = await this.piano(), { o } = await this.dati();
    return [...g.vicine(g.grafo.da(p, 2000), 2000)].sort((a, b) => a[1] - b[1]).slice(0, quante).map(([i, m]) => ({ ...o.fermate[i], metri: Math.round(m), minuti: minutiAPiedi(m) }));
  }

  // In linea d'aria, senza caricare le strade: serve ad aprire l'app all'istante.
  async intorno(p, quante) {
    const { o } = await this.dati();
    return { fermate: o.fermate.filter(f => f.punto).map(f => [metri(p, f.punto), f]).sort((a, b) => a[0] - b[0]).slice(0, quante).map(([d, f]) => ({ ...f, metri: Math.round(d), minuti: Math.max(1, minutiAPiedi(d * 1.3)) })) };
  }
  async inViaggio(adesso) { // le corse che possono essere per strada adesso, col percorso
    const { o } = await this.dati(), out = [];
    for (const [giorno, m] of [[adesso.giorno, adesso.minuti], [piuGiorni(adesso.giorno, -1), adesso.minuti + GIORNO]])
      for (const c of o.corse) if (c.minuti[0] - 10 <= m && m <= c.minuti.at(-1) + 60 && o.attiva(c.servizio, giorno)) out.push({ ...(await this.corsa(c.id)), giorno });
    return { corse: out };
  }

  // ---- partenze
  async partenze(fid, giorno) {
    const { o, corsie, autostazione } = await this.dati(), i = o.perId.get(fid);
    if (i === undefined) throw errore(404, 'fermata sconosciuta');
    const ieri = piuGiorni(giorno, -1), righe = [], viste = new Set(), partenze = [], ultime = new Map();
    for (const [ci, k] of o.passaggi[i]) {
      const c = o.corse[ci];
      if (k === c.fermate.length - 1) continue; // al capolinea il bus arriva, non parte
      for (const [g, scarto] of [[giorno, 0], [ieri, GIORNO]]) { const m = c.minuti[k] - scarto; if (m >= 0 && o.attiva(c.servizio, g)) righe.push([m, ci, k, g]); }
    }
    righe.sort((a, b) => a[0] - b[0] || cresce(o.corse[a[1]].linea, o.corse[b[1]].linea) || a[1] - b[1]);
    for (const [m, ci, k, g] of righe) {
      const c = o.corse[ci], chiave = [m, c.linea, c.fermate.at(-1)].join();
      if (viste.has(chiave)) continue;
      viste.add(chiave);
      const r = { corsa: c.id, k, giorno: g, linea: c.linea, verso: c.verso, minuti: m, ora: ora(m), stimato: c.stimati.has(k), a_richiesta: c.richiesta.has(k), corsia: i === autostazione ? corsie[c.linea] ?? null : null, ultima: false };
      partenze.push(r); ultime.set(c.linea + '|' + c.verso, r);
    }
    for (const r of ultime.values()) r.ultima = true;
    const successivi = {}, partono = o.passaggi[i].filter(([ci, k]) => k < o.corse[ci].fermate.length - 1).map(([ci]) => o.corse[ci]);
    for (let n = 1; n < 15; n++) { const g = piuGiorni(giorno, n); for (const c of partono) if (!(c.linea in successivi) && o.attiva(c.servizio, g)) successivi[c.linea] = g; }
    return { fermata: o.fermate[i], giorno, totale: partenze.length, passate: 0, partenze, successivi, versione: o.versione, controllato: o.controllato };
  }

  // ---- corse e linee
  suStrada(o, tracciati, fermate) {
    const note = fermate.map(i => o.fermate[i]).filter(f => f.punto), out = [];
    let vero = true;
    for (let i = 1; i < note.length; i++) {
      const a = note[i - 1], b = note[i];
      if (uguali(a.punto, b.punto)) continue;
      let t = tracciati[`${a.id}>${b.id}`];
      if (!t || metri(a.punto, t[0]) > SCARTO_TRACCIATO || metri(b.punto, t.at(-1)) > SCARTO_TRACCIATO) { vero = false; t = [a.punto, b.punto]; }
      out.push(...(out.length && uguali(out.at(-1), t[0]) ? t.slice(1) : t));
    }
    return [out, vero];
  }
  fermateCorsa(o, c, da, a, scarto = 0) {
    return c.fermate.slice(da, a + 1).map((i, n) => { const k = da + n, f = o.fermate[i]; return { id: f.id, nome: f.nome, comune: f.comune, punto: f.punto, minuti: c.minuti[k] - scarto, ora: ora(c.minuti[k]), stimato: c.stimati.has(k), a_richiesta: c.richiesta.has(k) }; });
  }
  async corsa(cid) {
    const { o } = await this.dati(), c = o.corse[o.perCorsa.get(cid)];
    if (!c) throw errore(404, 'corsa sconosciuta');
    const [tracciato, vero] = this.suStrada(o, await this.tracciati(), c.fermate);
    return { corsa: c.id, linea: c.linea, verso: c.verso, fermate: this.fermateCorsa(o, c, 0, c.fermate.length - 1), tracciato, tracciato_su_strada: vero };
  }
  async linee() {
    const { o } = await this.dati();
    return { linee: o.linee.map(linea => {
      const n = new Map();
      for (const c of o.corse) if (c.linea === linea) n.set(c.verso, (n.get(c.verso) || 0) + 1);
      return { linea, corse: [...n.values()].reduce((a, b) => a + b, 0), destinazioni: [...n].sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]) };
    }) };
  }
  async linea(nome, giorno) {
    const { o } = await this.dati(), tracciati = await this.tracciati(), gruppi = new Map();
    if (!o.linee.includes(nome)) throw errore(404, 'linea sconosciuta');
    for (const c of o.corse) if (c.linea === nome && o.attiva(c.servizio, giorno)) { if (!gruppi.has(c.verso)) gruppi.set(c.verso, []); gruppi.get(c.verso).push(c); }
    return { linea: nome, giorno, versi: [...gruppi].sort((a, b) => b[1].length - a[1].length).map(([verso, corse]) => {
      const conti = new Map();
      for (const c of corse) { const k = c.fermate.join(); conti.set(k, [(conti.get(k)?.[0] || 0) + 1, c.fermate]); }
      const tipica = [...conti.values()].reduce((a, b) => b[0] > a[0] || (b[0] === a[0] && b[1].length > a[1].length) ? b : a)[1], [tracciato, vero] = this.suStrada(o, tracciati, tipica);
      return { verso, corse: corse.map(c => ({ corsa: c.id, ora: ora(c.minuti[0]), minuti: c.minuti[0], da: o.fermate[c.fermate[0]].nome })), fermate: tipica.map(f => o.fermate[f]), tracciato, tracciato_su_strada: vero };
    }) };
  }

  // ---- percorsi
  estremo(o, testo) { // "39.30,16.25" oppure l'id di una fermata
    const i = o.perId.get(testo);
    if (i !== undefined) return { punto: o.fermate[i].punto, fermata: i };
    const p = String(testo).split(',').map(x => x.trim() ? Number(x) : NaN);
    if (p.length !== 2 || !p.every(Number.isFinite) || Math.abs(p[0]) > 90 || Math.abs(p[1]) > 180) throw errore(422, 'posto non riconosciuto');
    return { punto: p, fermata: null };
  }
  async percorsi(testoDa, testoA, giorno, minuto, entro) {
    const [d, tracciati, piano] = await Promise.all([this.dati(), this.tracciati(), this.piano()]), { o } = d;
    const da = this.estremo(o, testoDa), a = this.estremo(o, testoA);
    const viaggi = piano.cerca(da.punto, a.punto, giorno, minuto, { fermataDa: da.fermata, fermataA: a.fermata, arrivaEntro: entro });
    const vicine = (p, r) => o.fermate.filter(f => f.punto && metri(p, f.punto) <= r).sort((x, y) => metri(p, x.punto) - metri(p, y.punto));
    const comune = e => e.fermata !== null ? o.fermate[e.fermata].comune : e.punto ? vicine(e.punto, 1500)[0]?.comune ?? '' : '';
    let motivo = null;
    if (!viaggi.some(v => !v.soloPiedi)) {
      const lontano = e => e.fermata === null && e.punto && !piano.vicine(piano.grafo.da(e.punto, A_PIEDI_MAX), A_PIEDI_MAX).size;
      motivo = viaggi[0]?.minutiPiedi <= 25 ? 'vicino' : lontano(da) ? 'partenza_lontana' : lontano(a) ? 'arrivo_lontano' : 'nessun_viaggio';
    }
    const raggi = new Map();
    return { viaggi: viaggi.map(v => this.inChiaro(d, tracciati, piano.grafo, v, da, a, raggi)), consigliato: consigliato(viaggi, giorno, minuto, entro), motivo, giorno, dentro_cosenza: comune(da) === 'Cosenza' && comune(a) === 'Cosenza', versione: o.versione, controllato: o.controllato };
  }
  inChiaro({ o, corsie, autostazione }, tracciati, grafo, v, da, a, raggi) {
    // "Arrivo entro le 5": si può partire la sera prima, e i minuti si contano da quel giorno.
    if (v.parte < 0) v = viaggio(piuGiorni(v.giorno, -1), v.parte + GIORNO, v.arriva + GIORNO, v.tratti.map(t => t.bus ? { ...t, parte: t.parte + GIORNO, arriva: t.arriva + GIORNO } : t));
    const tratti = [];
    let t = v.parte;
    for (const x of v.tratti) {
      if (x.bus) {
        const c = o.corse[x.corsa], [tracciato, vero] = this.suStrada(o, tracciati, c.fermate.slice(x.sale, x.scende + 1));
        tratti.push({ tipo: 'bus', linea: c.linea, verso: c.verso, corsa: c.id, parte: x.parte, arriva: x.arriva, ora_parte: ora(x.parte), ora_arriva: ora(x.arriva), fermate: this.fermateCorsa(o, c, x.sale, x.scende, c.minuti[x.sale] - x.parte), corsia: c.fermate[x.sale] === autostazione ? corsie[c.linea] ?? null : null, tracciato, tracciato_su_strada: vero, capolinea: x.scende === c.fermate.length - 1 });
        t = x.arriva;
        continue;
      }
      if (x.minuti === 0 && v.tratti.length > 1) continue;
      const p = x.da !== null ? o.fermate[x.da].punto : da.punto, q = x.a !== null ? o.fermate[x.a].punto : a.punto;
      let linea = [];
      if (p && q) {
        const k = p.join();
        if (!raggi.has(k) || raggi.get(k).limite < x.metri) raggi.set(k, grafo.da(p, Math.max(x.metri + 50, 1500)));
        linea = raggi.get(k).linea(q).map(sei);
      }
      tratti.push({ tipo: 'piedi', metri: Math.round(x.metri), minuti: x.minuti, parte: t, arriva: t + x.minuti, ora_parte: ora(t), ora_arriva: ora(t + x.minuti), da: x.da !== null ? o.fermate[x.da].nome : null, a: x.a !== null ? o.fermate[x.a].nome : null, tracciato: linea });
      t += x.minuti;
    }
    return { giorno: v.giorno, parte: v.parte, arriva: v.arriva, ora_parte: ora(v.parte), ora_arriva: ora(v.arriva), durata: v.arriva - v.parte, cambi: v.cambi, minuti_piedi: v.minutiPiedi, solo_piedi: v.soloPiedi, tratti };
  }
}
