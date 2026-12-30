// Dati: domande al motore, orologio di Roma, cose salvate sul telefono.
const ROMA = 'Europe/Rome';

export class SenzaRete extends Error {}

// Le risposte le calcola il telefono (operaio.js). Se il browser non sa usare un thread a
// parte per i moduli, il motore gira qui: più lento, stesse risposte.
let operaio = null, contatore = 0, diretto = null;
const attese = new Map();
function rispondi({ data: { n, ok, errore, stato, rete } }) {
  const a = attese.get(n);
  attese.delete(n);
  if (!a) return;
  if (errore === undefined) a.si(ok); else a.no(rete ? new SenzaRete() : Object.assign(new Error(errore), { stato }));
}
async function senzaOperaio(m) {
  diretto ??= Promise.all([import('./motore.js'), import('./lettore.js')]).then(([a, b]) => new a.Motore(b.lettore()));
  try { rispondi({ data: { n: m.n, ok: await (await diretto).rispondi(m.percorso, m.parametri, m.adesso) } }); }
  catch (e) { rispondi({ data: { n: m.n, errore: e.message, stato: e.stato, rete: e.rete } }); }
}
try {
  operaio = new Worker(new URL('operaio.js', import.meta.url), { type: 'module' });
  operaio.onmessage = rispondi;
  operaio.onerror = () => { operaio = null; for (const a of attese.values()) senzaOperaio(a.m); };
} catch { operaio = null; }
// Le partenze e le corse di un giorno non cambiano: chi torna indietro le rivede all'istante.
const gia = new Map();
export function api(percorso, parametri = {}, segnale) {
  if (!/^(fermate|corse|linee)/.test(percorso)) return chiedi(percorso, parametri, segnale);
  const k = percorso + JSON.stringify(parametri);
  if (!gia.has(k)) { if (gia.size > 150) gia.delete(gia.keys().next().value); gia.set(k, chiedi(percorso, parametri).catch(e => { gia.delete(k); throw e; })); }
  return gia.get(k);
}
function chiedi(percorso, parametri = {}, segnale) {
  if (percorso.startsWith('mappa/')) return import('./lettore.js').then(l => l.riquadro(percorso.slice(6))).catch(e => { throw e.rete ? new SenzaRete() : e; });
  return new Promise((si, no) => {
    const m = { n: ++contatore, percorso, parametri, adesso: adesso() };
    attese.set(m.n, { si, no, m });
    segnale?.addEventListener('abort', () => { attese.delete(m.n); no(new DOMException('annullata', 'AbortError')); });
    if (operaio) operaio.postMessage(m); else senzaOperaio(m);
  });
}

// L'orario è quello di Cosenza anche se il telefono è impostato su un altro fuso.
const parti = new Intl.DateTimeFormat('en-CA', { timeZone: ROMA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function adesso() {
  const p = Object.fromEntries(parti.formatToParts(new Date()).map(x => [x.type, x.value]));
  return { giorno: `${p.year}-${p.month}-${p.day}`, minuti: +p.hour * 60 + +p.minute };
}
export function piuGiorni(giorno, n) {
  const d = new Date(giorno + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function giornoLungo(giorno, anno = false) {
  return new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', ...(anno && { year: 'numeric' }) }).format(new Date(giorno + 'T12:00:00Z'));
}
export function giornoUmano(giorno) {
  const oggi = adesso().giorno;
  if (giorno === oggi) return 'oggi';
  if (giorno === piuGiorni(oggi, 1)) return 'domani';
  return giornoLungo(giorno);
}
export const ora = m => { m = ((m % 1440) + 1440) % 1440; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
export const prossimoGiorno = (p, linea) => (linea ? p.successivi?.[linea] : Object.values(p.successivi || {}).sort()[0]) || null;
export const ora2 = m => ora(m).padStart(5, '0');
export function durata(m) {
  if (m < 60) return m === 1 ? '1 minuto' : `${m} minuti`;
  const h = Math.floor(m / 60), r = m % 60;
  return (h === 1 ? "un'ora" : `${h} ore`) + (r ? ` e ${r} min` : '');
}

// Memoria locale. Se il browser la nega l'app funziona lo stesso, senza ricordare.
const temporanea = {};
export function leggi(chiave, altrimenti) {
  try { return JSON.parse(localStorage.getItem('pulman.' + chiave)) ?? altrimenti; } catch { return temporanea[chiave] ?? altrimenti; }
}
export function scrivi(chiave, valore) {
  temporanea[chiave] = valore;
  try { localStorage.setItem('pulman.' + chiave, JSON.stringify(valore)); } catch { /* memoria piena o negata */ }
}

export const preferite = () => leggi('fermate', []);
export const posti = () => leggi('posti', []);
export const recenti = () => leggi('recenti', []);
export function ricorda(posto) {
  scrivi('recenti', [posto, ...recenti().filter(p => p.rif !== posto.rif)].slice(0, 6));
}
export function cambiaPreferita(f) {
  const lista = preferite(), c = lista.some(x => x.id === f.id);
  scrivi('fermate', c ? lista.filter(x => x.id !== f.id) : [...lista, { id: f.id, nome: f.nome, comune: f.comune }]);
  return !c;
}

// "39.3,16.2" o id di fermata: come l'API vuole gli estremi di un viaggio.
export const riferimento = r => r.genere === 'fermata' ? r.id : r.punto && r.punto.map(x => x.toFixed(6)).join(',');

export function dovesono(fresca = false) {
  return new Promise((si, no) => {
    if (!navigator.geolocation) return no(new Error('Questo telefono non dà la posizione.'));
    navigator.geolocation.getCurrentPosition(
      p => si([p.coords.latitude, p.coords.longitude, p.coords.accuracy]),
      e => no(new Error(e.code === 1 ? 'Non ho il permesso di vedere dove sei. Scrivi da dove parti.' : 'Non riesco a capire dove sei. Scrivi da dove parti.')),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: fresca ? 5000 : 60000 });
  });
}

// Chiede il permesso solo quando la persona tocca qualcosa; se l'ha già dato lo si usa.
let ultimaPosizione = null;
export const posizioneNota = () => ultimaPosizione;
export async function permessoPosizione() {
  try { return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch { return !!leggi('posizione', false); }
}
export async function dovesonoOra(fresca) {
  const p = await dovesono(fresca);
  scrivi('posizione', true);
  return (ultimaPosizione = p);
}
