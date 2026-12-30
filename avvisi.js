// Dove sono stati visti i bus, e le segnalazioni. Senza servizio configurato l'app resta
// intera e questi pulsanti non compaiono.
import { leggiIndice } from './lettore.js';
import { leggi, scrivi, adesso, piuGiorni, SenzaRete } from './dati.js';
import { metri } from './piedi.js';
let base = '', ultimi = null, letti = 0, attesa = null;
export const pronto = leggiIndice().then(i => { base = i.avvisi ? new URL(i.avvisi, document.baseURI).href : ''; return !!base; }).catch(() => false);
export const attivo = () => !!base;
function io() {
  let c = leggi('io', null);
  if (!c) { c = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join(''); scrivi('io', c); }
  return c;
}
async function chiama(via, corpo, chiave) {
  let r;
  try { r = await fetch(base + via, { method: corpo ? 'POST' : 'GET', headers: { ...(corpo && { 'Content-Type': 'application/json' }), ...(chiave && { Authorization: 'Bearer ' + chiave }) }, body: corpo && JSON.stringify(corpo) }); } catch { throw new SenzaRete(); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.errore || 'non è andata: riprova'), { stato: r.status });
  return d;
}
export const invia = async (via, corpo) => { const d = await chiama(via, { ...corpo, chi: io() }); ultimi = null; return d; };
export const modera = (chiave, corpo) => chiama('moderazione', corpo, chiave);
export async function vivi(subito = false) {
  await pronto;
  if (!base) return null;
  if (!subito && ultimi && Date.now() - letti < 25000) return ultimi;
  attesa ??= chiama('vivi').then(d => { letti = Date.now(); ultimi = { ...d, scarto: Date.now() - d.ora }; return ultimi; }).catch(() => ultimi).finally(() => { attesa = null; });
  return attesa;
}
export const visto = (v, corsa, giorno) => v?.bus.find(b => b.corsa === corsa && b.giorno === giorno);
export const mancato = (v, corsa, giorno) => v?.mancati.find(b => b.corsa === corsa && b.giorno === giorno);
export const minutiFa = (v, b) => Math.max(0, Math.round((Date.now() - v.scarto - b.quando) / 60000));

const FUORI = 400; // metri dalla strada del bus: le posizioni delle fermate non sono perfette
// Fra quali fermate si trova chi è sul bus. Ai giri che ripassano dallo stesso punto decide l'ora.
export const dove = (c, punto, minuti) => collocato(c, punto, minuti)?.k ?? null;
function collocato(c, punto, minuti) {
  const conPunto = c.fermate.map((f, k) => ({ ...f, k })).filter(f => f.punto);
  let i = 0, meglio = null;
  const linea = c.tracciato || [];
  for (let s = 0; s + 1 < conPunto.length; s++) {
    const a = conPunto[s], b = conPunto[s + 1];
    // Il tratto di strada fra le due fermate, se c'è; altrimenti la retta.
    const da = i; let fine = da, d = Infinity;
    for (let j = da; j < linea.length; j++) { const x = metri(linea[j], b.punto); if (x < d) { d = x; fine = j; } if (d < 150 && x > d + 400) break; }
    const pezzo = fine > da ? linea.slice(da, fine + 1) : [a.punto, b.punto];
    i = fine;
    let lontano = Infinity;
    for (let j = 1; j < pezzo.length; j++) lontano = Math.min(lontano, dalSegmento(punto, pezzo[j - 1], pezzo[j]));
    const fuoriOra = minuti < a.minuti ? a.minuti - minuti : Math.max(0, minuti - b.minuti);
    const costo = lontano + 12 * Math.min(fuoriOra, 60);
    if (lontano <= FUORI && (!meglio || costo < meglio.costo)) meglio = { costo, k: metri(punto, b.punto) < 60 ? b.k : a.k };
  }
  return meglio;
}
// Le corse su cui si può essere adesso, dalla più probabile: strada vicina e ora giusta.
export function forseSopra(corse, punto) {
  return corse.flatMap(c => { const m = minutiCorsa(c.giorno), x = m === null ? null : collocato(c, punto, m); return x ? [{ c, ...x }] : []; }).sort((a, b) => a.costo - b.costo);
}
function dalSegmento(p, a, b) {
  const k = Math.cos(p[0] * Math.PI / 180), bx = (b[1] - a[1]) * k, by = b[0] - a[0], n = bx * bx + by * by;
  const t = n ? Math.min(1, Math.max(0, ((p[1] - a[1]) * k * bx + (p[0] - a[0]) * by) / n)) : 0;
  return metri(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
}
export function minutiCorsa(giorno) { // minuti dalla mezzanotte del giorno della corsa
  const t = adesso();
  return t.giorno === giorno ? t.minuti : giorno === piuGiorni(t.giorno, -1) ? t.minuti + 1440 : null;
}

// ---- a bordo: finché l'app è aperta aggiorna da sola quando si supera una fermata
let bordo = null;
const ascolta = new Set();
export const aBordo = () => bordo && { corsa: bordo.c.corsa, linea: bordo.c.linea, verso: bordo.c.verso, giorno: bordo.giorno };
export const quandoCambia = fn => { ascolta.add(fn); };
const avvisa = () => ascolta.forEach(fn => fn(aBordo()));
export function scendi() { if (bordo) { navigator.geolocation.clearWatch(bordo.guardia); bordo = null; avvisa(); } }
export async function sali(c, giorno, punto) {
  const k = dove(c, punto, minutiCorsa(giorno) ?? -1e9);
  if (k === null) throw new Error('Non sembri sulla strada di questo bus. Se ci sei appena salito, riprova fra un minuto');
  const r = await invia('avvistamento', { corsa: c.corsa, giorno, k });
  scendi();
  bordo = { c, giorno, k, inviato: Date.now(), fuori: 0 };
  bordo.guardia = navigator.geolocation.watchPosition(p => aggiorna([p.coords.latitude, p.coords.longitude], p.coords.accuracy), () => {}, { enableHighAccuracy: true, maximumAge: 15000 });
  avvisa();
  return { k, ...r };
}
async function aggiorna(punto, precisione) {
  const b = bordo, m = b && minutiCorsa(b.giorno);
  if (!b || precisione > 200) return;
  if (m === null || m > b.c.fermate.at(-1).minuti + 60) return scendi();
  const k = dove(b.c, punto, m);
  if (k === null) { if (++b.fuori >= 5) scendi(); return; } // è sceso, o ha cambiato strada
  b.fuori = 0;
  if (k < b.k || (k === b.k && Date.now() - b.inviato < 180000) || b.invio) return;
  b.invio = true;
  try { await invia('avvistamento', { corsa: b.c.corsa, giorno: b.giorno, k }); b.k = k; b.inviato = Date.now(); } catch { /* si riprova alla prossima posizione */ }
  b.invio = false;
  if (k >= b.c.fermate.length - 1) scendi();
}
