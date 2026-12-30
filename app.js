import * as D from './dati.js';
import * as A from './avvisi.js';
import { api, adesso, ora, durata, SenzaRete } from './dati.js';

const main = document.getElementById('contenuto');
const pulito = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// h`...` protegge ogni valore; ciò che è già HTML passa con grezzo().
const grezzo = s => ({ html: s });
const h = (t, ...v) => grezzo(t.reduce((a, x, i) => a + x + (i < v.length ? [v[i]].flat().map(y => y?.html ?? (y === false || y == null ? '' : pulito(y))).join('') : ''), ''));
const ic = {
  cerca: '<circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4"/>', ind: '<path d="M15 5l-7 7 7 7"/>', qui: '<circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  stella: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.500 9.700l5.900-.8z"/>', gira: '<path d="M7 4v15M3.500 15.500 7 19l3.500-3.500M17 20V5M13.500 8.500 17 5l3.500 3.500"/>',
  bus: '<rect x="5" y="3.5" width="14" height="14" rx="2.5"/><path d="M5 11.500h14M8 17.500V20M16 17.500V20M8.500 14.500h.01M15.500 14.500h.01"/>', linee: '<circle cx="6" cy="5.500" r="2.200"/><circle cx="18" cy="18.500" r="2.200"/><path d="M8.200 5.500H15a3.200 3.200 0 0 1 0 6.500H9a3.200 3.200 0 0 0 0 6.500h6.800"/>', altro: '<path d="M5 7h14M5 12h14M5 17h14"/>', palo: '<circle cx="12" cy="7" r="4"/><path d="M12 11v10M8.500 21h7"/>',
  mappa: '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
};
const icona = n => grezzo(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ic[n]}</svg>`);
const ln = x => h`<span class="ln">${x}</span>`;
const nav = p => { location.hash = p; };
const urlVai = (da, a, extra = {}) => '#/vai?' + new URLSearchParams({ ...(da && { da: da.rif, dn: da.nome }), ...(a && { a: a.rif, an: a.nome }), ...extra });
const minuscola = s => /^(Via|Viale|Corso|Piazza|Piazzale|Largo|Contrada|Bivio|Località)\b/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
const circa = x => x.stimato ? 'circa ' : '';
const doveSta = f => f.fonte === 'regione' ? 'Il quadro orario del Consorzio salta questa fermata: ce la dà la Regione, e gli orari qui sono stimati.' : !f.punto ? 'Posizione sconosciuta.' : f.incertezza_m > 50 ? `Posizione approssimata: può essere fino a ${f.incertezza_m} metri più in là.` : f.giudizio === 'contraddetta' ? 'Posizione da confermare: può essere più in là.' : f.giudizio === 'concorde' ? '' : 'Posizione indicativa: guardati intorno.';

let stato = null, giro = 0, mappaViva = null, orologio = null;
// Le fermate spostate dagli utenti valgono subito, senza aspettare una nuova pubblicazione.
const conUtenti = (f, v) => { const s = v?.fermate.find(x => x.fermata === f.id); return s ? { ...f, punto: [s.lat, s.lon], segno: s.segno, verificata: true, incertezza_m: 0, persone: s.come === 'utenti' ? s.persone : 0 } : f; };
const fa = n => n < 1 ? 'adesso' : n === 1 ? 'un minuto fa' : `${n} minuti fa`;
const persone = n => n === 1 ? 'una persona' : `${n} persone`;
const inRitardo = n => n > 1 ? `, circa ${n} minuti di ritardo` : n < -1 ? `, circa ${-n} minuti di anticipo` : ', in orario';
const caricaStato = () => api('stato').then(s => (stato = s)).catch(() => stato);
const dataOrari = s => s ? `Orari previsti, controllati il ${D.giornoLungo(s, true).replace(/^\S+ /, '')}.` : 'Orari previsti.';

// Le schermate d'attesa si vedono solo se l'attesa è vera: sotto i 180 ms sarebbero un lampo.
let tardi = null;
function attesa(html, titolo) { clearTimeout(tardi); const n = giro; tardi = setTimeout(() => { if (n === giro) mostra(html, titolo); }, 180); }
let daRipristinare = 0; // dove si era arrivati nella pagina a cui si torna
function mostra(html, titolo, { intera = false, fuoco = true, casa = false } = {}) {
  clearTimeout(tardi);
  document.body.classList.toggle('casa', casa);
  if (mappaViva) { mappaViva.stop(); mappaViva.remove(); mappaViva = null; }
  document.body.classList.toggle('intera', intera);
  main.innerHTML = html.html;
  document.title = titolo ? `${titolo} · Pulman` : 'Pulman, i bus di Cosenza, Rende e Unical';
  if (fuoco) { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
}
const rimetti = () => { if (daRipristinare) window.scrollTo(0, daRipristinare); daRipristinare = 0; };
const testa = (dietro = 'Indietro', destra = '') => h`<div class="testa"><button class="ind" data-dietro>${icona('ind')}${dietro}</button>${destra}</div>`;
function guasto(e, riprova) {
  const senza = e instanceof SenzaRete;
  mostra(h`${testa()}<h1>${senza ? 'Non c’è rete' : 'Qualcosa non va'}</h1>
    <p style="margin-top:12px">${senza ? 'La prima volta serve la connessione per scaricare gli orari. Dopo, l’app funziona anche senza.' : (e.stato === 404 ? 'Questa pagina non esiste più: forse l’orario è cambiato.' : 'Riprova fra poco.')}</p>
    ${salvateHtml()}<button class="b" id="riprova">Riprova</button>`, 'Problema');
  document.getElementById('riprova').onclick = riprova;
}
const salvateHtml = () => D.preferite().length ? h`<h2>Le tue fermate</h2>${D.preferite().map(f => h`<a class="fr" href="#/fermata/${f.id}"><b>${f.nome}</b><br><span class="g">${f.comune}</span></a>`)}` : '';

// ---------------------------------------------------------------- quando arriva davvero
// Un bus visto prima di questa fermata deve ancora passare, anche se il suo orario è scaduto.
const arrivoDi = (x, v, t) => { const b = A.visto(v, x.corsa, x.giorno); return b && b.k < x.k ? Math.max(t.minuti, x.minuti + Math.max(0, b.ritardo)) : x.minuti; };
const passatoDi = (x, v) => { const b = A.visto(v, x.corsa, x.giorno); return !!b && b.k >= x.k; };
const segnaleDi = (x, v) => { const b = A.visto(v, x.corsa, x.giorno), m = A.mancato(v, x.corsa, x.giorno); return b ? h`<span class="vivo">Visto ${fa(A.minutiFa(v, b))}${inRitardo(b.ritardo)}</span>` : m ? h`<span class="vivo no">${m.persone === 1 ? 'Una persona dice' : `${m.persone} persone dicono`} che non è passato</span>` : ''; };

// ---------------------------------------------------------------- casa: mappa, dove vai, fermate vicine
// La mappa si crea una volta sola e resta: tornare a casa è istantaneo.
let sfondo = null;
async function mappaCasa(n) {
  if (sfondo) return sfondo;
  const M = await import('./mappa.js');
  if (sfondo || n !== giro) return sfondo;
  const L = window.L, m = M.creaMappa(document.getElementById('fondo'), { zoomControl: false }).setView([39.328, 16.24], 14);
  const tela = L.canvas({ padding: .3, tolerance: 14 }), bus = L.layerGroup().addTo(m), segni = [];
  sfondo = { m, io: null, vai(p, z = 16) { m.setView(p, z, { animate: false }); }, me(p) { this.io?.remove(); this.io = M.segnaposto(m, p, '#2f6fd0'); },
    async bus(v) {
      const corse = v?.bus.length ? await Promise.all(v.bus.map(b => api(`corse/${encodeURIComponent(b.corsa)}`).then(c => ({ b, c }), () => null))) : [];
      bus.clearLayers();
      for (const x of corse) {
        const p = x && x.b.k < x.c.fermate.length - 1 && A.minutiFa(v, x.b) < 30 && x.c.fermate[x.b.k].punto;
        if (p) L.marker(p, { icon: L.divIcon({ className: 'busvivo', html: h`<b>${x.c.linea}</b>`.html, iconSize: [46, 30] }), title: `${x.c.linea} per ${x.c.verso}` }).on('click', () => nav(`#/corsa/${x.b.corsa}?g=${x.b.giorno}`)).addTo(bus);
      }
    } };
  api('fermate').then(({ fermate }) => {
    for (const f of fermate) if (f.punto) segni.push(L.circleMarker(f.punto, { renderer: tela, radius: 6, color: '#a8452a', weight: 2.5, fillColor: '#fff', fillOpacity: 1 }).on('click', () => nav(`#/fermata/${f.id}`)).addTo(m));
    // Un punto con ⇅ serve tutti e due i sensi: senza, sembrerebbe che manchi un verso.
    const doppie = L.layerGroup(fermate.filter(f => f.punto && f.due_versi).map(f => L.marker(f.punto, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'duesensi', html: '⇅', iconSize: [22, 22] }) })));
    const misura = () => { const z = m.getZoom(); segni.forEach(s => s.setRadius(z < 14 ? 3 : z < 16 ? 6 : 10)); if (z >= 16) doppie.addTo(m); else doppie.remove(); };
    m.on('zoomend', misura); misura();
  }).catch(() => {});
  return sfondo;
}
const DI_CASA = [{ nome: 'Università', sotto: 'Unical, Pensiline', rif: 'rende-unical-pensiline-via-savinio' }, { nome: 'Autostazione', sotto: 'Cosenza', rif: 'cosenza-autostazione' }, { nome: 'Metropolis', sotto: 'Roges', rif: 'rende-roges-metropolis' }];
const cartaHtml = (f, p, v, t, quante = 3) => {
  const x = p.partenze.filter(x => (!f.solo || f.solo.has(`${x.linea}|${x.verso}`)) && arrivoDi(x, v, t) >= t.minuti && !passatoDi(x, v)).sort((a, b) => arrivoDi(a, v, t) - arrivoDi(b, v, t)).slice(0, quante), poi = D.prossimoGiorno(p);
  return h`<section class="carta"><a class="nome" href="#/fermata/${f.id}"><b>${f.nome}</b><span class="g p">${f.minuti ? `${f.minuti} min a piedi` : f.comune}</span></a>
    ${x.map(y => { const m = arrivoDi(y, v, t) - t.minuti; return h`<a class="arr" href="#/corsa/${y.corsa}?da=${f.id}&g=${y.giorno}">${ln(y.linea)}<span>${y.verso}${segnaleDi(y, v)}</span><b>${m >= 60 ? ora(arrivoDi(y, v, t)) : m ? h`${m}<small> min</small>` : 'ora'}</b></a>`; })}
    ${x.length ? '' : h`<p class="g p" style="padding:6px 0 10px">${poi ? `Per oggi basta. Si riparte ${D.giornoUmano(poi)}.` : 'Nessuna corsa nelle prossime due settimane.'}</p>`}</section>`;
};
async function casa(n) {
  const rec = D.recenti(), mete = [...D.posti(), ...rec, ...DI_CASA].filter((p, i, a) => a.findIndex(q => q.rif === p.rif) === i).slice(0, 7);
  mostra(h`<div class="maniglia"></div>
    <a class="campo" href="#/cerca">${icona('cerca')}<span>Dove vai?</span></a>
    <div class="mete">${mete.map(p => h`<a href="${urlVai(D.posizioneNota() ? { rif: D.posizioneNota().slice(0, 2).map(x => x.toFixed(6)).join(','), nome: 'La tua posizione' } : null, p)}">${p.nome}</a>`)}<a href="#/cerca?per=salva" aria-label="Aggiungi un posto tuo">+ Aggiungi</a></div>
    <div id="vicino" aria-live="polite"></div>`, '', { casa: true });
  main.insertAdjacentHTML('afterbegin', h`<button class="tondo centra" id="centra" aria-label="Fermate vicino a me">${icona('qui')}</button>`.html);
  const dico = x => { const e = document.getElementById('vicino'); if (e && n === giro) e.innerHTML = x.html; };
  let v = null, scelte = null, titolo = '';
  const disegna = async () => {
    const t = adesso();
    try {
      const carte = await Promise.all(scelte.map(async f => [f, await api(`fermate/${f.id}/partenze`, { giorno: t.giorno })]));
      if (n !== giro) return;
      // La mappa dietro mostra i bus; la scheda, le fermate con qualcosa in arrivo per prime.
      dico(h`${titolo ? h`<h2>${titolo}</h2>` : ''}${carte.map(([f, p]) => cartaHtml({ ...p.fermata, ...f }, p, v, t))}${D.posizioneNota() ? '' : h`<button class="b s" id="attiva">${icona('qui')}Mostra le fermate vicino a me</button>`}`);
      const a = document.getElementById('attiva'); if (a) a.onclick = () => trova(true);
      rimetti();
    } catch (e) {
      if (e.stato === 404) { scelte = [{ id: 'cosenza-autostazione' }]; return disegna(); } // una fermata salvata che non c'è più
      dico(h`<p class="g" style="padding:14px 0">${e instanceof SenzaRete ? 'Per la prima apertura serve la rete.' : 'Gli orari non si caricano: riprova fra poco.'}</p>`);
    }
  };
  const salvate = () => { const x = [...D.preferite(), D.leggi('ultima', null)].filter(Boolean).filter((f, i, a) => a.findIndex(g => g.id === f.id) === i).slice(0, 4); return x.length ? x.map(f => ({ id: f.id })) : [{ id: 'cosenza-autostazione' }]; };
  const intorno = async p => {
    const { fermate } = await api('intorno', { lat: p[0], lon: p[1], quante: 12 });
    if (fermate[0].metri > 3000) { titolo = 'Sei lontano da queste linee'; scelte = salvate(); return false; }
    const mie = salvate().filter(f => D.preferite().some(x => x.id === f.id) && !fermate.some(g => g.id === f.id)).slice(0, 2);
    // Una fermata più lontana serve solo se da lì passa qualcosa che dalle più vicine non c'è.
    const t = adesso(), offerte = new Set(), utili = [];
    const tutte = await Promise.all(fermate.filter(f => f.metri < 900).map(async f => [f, await api(`fermate/${f.id}/partenze`, { giorno: t.giorno })]));
    for (const [f, q] of tutte) {
      const nuove = q.partenze.filter(x => x.minuti >= t.minuti && x.minuti < t.minuti + 90).map(x => `${x.linea}|${x.verso}`).filter(x => !offerte.has(x));
      if (nuove.length && utili.length < 3) { nuove.forEach(x => offerte.add(x)); utili.push({ ...f, solo: new Set(nuove) }); }
    }
    titolo = ''; scelte = [...(utili.length ? utili : fermate.slice(0, 2)), ...mie];
    return true;
  };
  async function trova(chiesto) {
    try {
      const p = await D.dovesonoOra();
      const qui = await intorno(p);
      if (n !== giro) return;
      disegna();
      const s = await mappaCasa(n); s?.me(p.slice(0, 2)); if (qui) s?.vai(p.slice(0, 2));
    } catch (e) { if (chiesto && n === giro) { titolo = e.message || ''; disegna(); } }
  }
  if (D.posizioneNota()) await intorno(D.posizioneNota()).catch(() => { scelte = salvate(); }); else scelte = salvate();
  await disegna();
  document.getElementById('centra').onclick = () => trova(true);
  A.vivi().then(x => { v = x; if (n !== giro) return; if (v) disegna(); sfondo?.bus(v); });
  mappaCasa(n).then(async s => {
    if (!s || n !== giro) return;
    s.m.invalidateSize({ animate: false });
    if (!D.posizioneNota() && !s.io) { const f = (await api('fermate')).fermate.find(x => x.id === scelte[0].id); if (f?.punto) s.vai(f.punto); }
    s.bus(v);
  });
  D.permessoPosizione().then(si => { if (si && n === giro) trova(false); });
  let ultimo = adesso().minuti;
  orologio = setInterval(async () => { if (document.hidden || adesso().minuti === ultimo) return; ultimo = adesso().minuti; v = await A.vivi(); if (n === giro) { disegna(); sfondo?.bus(v); } }, 3000);
  // A schermo fermo si preparano ricerca e strade: la prima domanda trova tutto pronto.
  setTimeout(() => { if (n === giro) api('cerca', { q: 'via' }).then(() => api('vicine', { lat: 39.33, lon: 16.24, quante: 1 })).catch(() => {}); }, 900);
}

// ---------------------------------------------------------------- sono sul bus
async function sulBus(n) {
  const mio = A.aBordo();
  if (mio) return nav(`#/corsa/${mio.corsa}?g=${mio.giorno}`);
  mostra(h`${testa()}<h1>Su quale bus sei?</h1><div id="quali" aria-live="polite"><p class="attesa">Guardo dove sei e quali bus passano adesso…</p></div>
    <p class="p g" style="margin-top:16px">Agli altri arriva solo fra quali fermate è il bus, mai la tua posizione né chi sei.</p>`, 'Sono sul bus');
  const el = document.getElementById('quali'), scrivi = x => { if (n === giro) el.innerHTML = x.html; };
  try {
    const [p, { corse }] = await Promise.all([D.dovesonoOra(true), api('inviaggio')]);
    if (n !== giro) return;
    const forse = A.forseSopra(corse, p), scelte = forse.slice(0, 5);
    if (!scelte.length) return scrivi(h`<p style="padding:14px 0">Non vedo bus di queste linee sulla strada dove sei adesso.</p><button class="b" id="ancora">Riprova</button>`), document.getElementById('ancora').onclick = () => instrada();
    scrivi(h`${scelte.map(({ c, k }, i) => h`<button class="scelta" data-i="${i}">${ln(c.linea)}<span><b>${c.verso}</b><span class="g p">${k < c.fermate.length - 1 ? `Prossima: ${c.fermate[k + 1].nome}, prevista alle ${ora(c.fermate[k + 1].minuti)}` : 'Al capolinea'}</span></span></button>`)}<p role="status" id="esito" class="p"></p>`);
    el.onclick = async e => {
      const b = e.target.closest('[data-i]');
      if (!b || b.disabled) return;
      const { c } = scelte[+b.dataset.i];
      el.querySelectorAll('button').forEach(x => { x.disabled = true; }); b.classList.add('presa'); navigator.vibrate?.(15);
      try { await A.sali(c, c.giorno, p); if (n === giro) { history.replaceState(null, '', `#/corsa/${c.corsa}?g=${c.giorno}`); instrada(); } }
      catch (g) { el.querySelectorAll('button').forEach(x => { x.disabled = false; }); b.classList.remove('presa'); document.getElementById('esito').textContent = g instanceof SenzaRete ? 'Manca la rete: riprova quando torna.' : `Non è andata: ${g.message}.`; }
    };
  } catch (e) { scrivi(h`<p style="padding:14px 0">${e.message || 'Non riesco a capire dove sei.'}</p><button class="b" id="ancora">Riprova</button>`); const a = document.getElementById('ancora'); if (a) a.onclick = () => instrada(); }
}

// ---------------------------------------------------------------- ricerca
const DOMANDE = { a: 'Dove vai?', da: 'Da dove parti?', fermata: 'Quale fermata?', salva: 'Quale posto vuoi salvare?' };
function dettaglio(r) {
  if (r.genere === 'fuori') return 'Fuori dalla zona servita da queste linee.';
  const luogo = [r.quartiere, r.comune].filter(Boolean).join(', ');
  const civico = r.precisione === 'via' ? ' Il numero civico non è nei nostri dati: ti porto a metà della via.' : r.precisione === 'vicina' ? ' Posizione del civico approssimata.' : '';
  if (r.genere === 'fermata') return `Fermata${r.comune ? ` a ${r.comune}` : ''}, ${r.linee.length > 1 ? 'linee' : 'linea'} ${r.linee.join(', ')}.${r.punto ? '' : ' Posizione sconosciuta.'}`;
  const v = r.vicine[0];
  const bus = v ? ` Fermata più vicina: ${v.nome}, circa ${v.minuti} min a piedi.` : ' Nessuna fermata di queste linee qui vicino.';
  return `${r.tipo === 'Via' ? '' : r.tipo + ', '}${luogo || 'fuori comune'}.${civico}${bus}`;
}
async function cerca(n, q) {
  const per = q.get('per') || 'a', solo = per === 'fermata';
  const altro = per === 'da' ? { rif: q.get('a'), nome: q.get('an') } : { rif: q.get('da'), nome: q.get('dn') };
  mostra(h`${testa()}<h1><label for="q">${DOMANDE[per]}</label></h1>
    <div class="campo">${icona('cerca')}<input id="q" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" placeholder="${solo ? 'Nome della fermata' : 'Un luogo, una via, una fermata'}" value="${q.get('q') || ''}"></div>
    ${per === 'da' || solo ? h`<button class="piu" id="qui">${icona('qui')}&nbsp;${solo ? 'Fermate vicino a me' : 'Da dove sono adesso'}</button>` : ''}
    <div id="r" aria-live="polite"></div>
    ${solo ? '' : h`<a class="b s" href="#/mappa?${new URLSearchParams([...q].filter(([k]) => k !== 'q'))}&scegli=1">${icona('mappa')}Scegli sulla mappa</a>`}`, DOMANDE[per]);
  const campo = document.getElementById('q'), ris = document.getElementById('r');
  let trovati = [], freno = null, ctl = null;
  const scegli = r => {
    const posto = { nome: r.nome, sotto: r.quartiere || r.comune || '', rif: r.rif || D.riferimento(r) };
    if (!posto.rif && r.genere !== 'fermata') return;
    if (solo) return nav(`#/fermata/${r.id}`);
    if (per === 'salva') {
      const nome = prompt('Come lo chiami?', posto.nome);
      if (nome === null) return;
      D.scrivi('posti', [{ ...posto, nome: nome.trim() || posto.nome, sotto: posto.nome }, ...D.posti().filter(p => p.rif !== posto.rif)].slice(0, 6));
      return nav('#/');
    }
    D.ricorda(posto);
    const url = per === 'da' ? urlVai(posto, altro) : urlVai(altro.rif ? altro : null, posto);
    history.replaceState(null, '', url); instrada();
  };
  const elenco = (voci, titolo) => {
    trovati = voci;
    ris.innerHTML = h`${titolo ? h`<h2>${titolo}</h2>` : ''}${voci.map((r, i) => h`<button class="fr" data-i="${i}"><b>${r.nome}</b><br><span class="g">${r.sotto ?? dettaglio(r)}</span></button>`)}`.html;
  };
  const vuoto = () => {
    if (solo) return elenco(D.preferite().map(f => ({ ...f, sotto: f.comune })), D.preferite().length ? 'Le tue fermate' : '');
    const v = [...D.posti(), ...D.recenti()].filter((p, i, a) => a.findIndex(x => x.rif === p.rif) === i && p.rif !== altro.rif);
    if (per === 'da' && !v.some(p => p.rif === 'cosenza-autostazione')) v.push({ nome: 'Autostazione', sotto: 'Cosenza', rif: 'cosenza-autostazione' });
    elenco(v, v.length && per !== 'da' ? 'Di recente' : '');
  };
  const aggiorna = async () => { // true solo se l'elenco mostrato risponde a ciò che è scritto adesso
    const testo = campo.value.trim();
    ctl?.abort();
    if (testo.length < 2) return vuoto(), false;
    ctl = new AbortController();
    try {
      const d = await api('cerca', { q: campo.value, solo_fermate: solo || null }, ctl.signal);
      if (n !== giro) return false;
      if (!d.risultati.length) {
        trovati = [];
        ris.innerHTML = h`<p style="padding:14px 0"><b>Non trovo “${testo}”.</b><br><span class="g">Prova con il nome della via o di un posto vicino${solo ? '' : ', oppure toccalo sulla mappa'}. Conosco Cosenza, Rende e i comuni intorno.</span></p>`.html;
      } else if (d.sicuro) elenco(d.risultati);
      else elenco(d.risultati, 'Forse cercavi');
      return campo.value.trim() === testo;
    } catch (e) {
      if (e.name === 'AbortError') return false;
      trovati = [];
      ris.innerHTML = h`<p style="padding:14px 0">Non riesco a cercare: ${e instanceof SenzaRete ? 'manca la rete' : 'riprova fra poco'}.</p>`.html;
      return false;
    }
  };
  campo.oninput = () => { clearTimeout(freno); freno = setTimeout(aggiorna, 40); };
  campo.onkeydown = e => { if (e.key === 'Enter' && campo.value.trim().length > 1) { e.preventDefault(); clearTimeout(freno); aggiorna().then(ok => ok && trovati[0] && scegli(trovati[0])); } };
  ris.onclick = e => { const b = e.target.closest('[data-i]'); if (b) scegli(trovati[+b.dataset.i]); };
  const qui = document.getElementById('qui');
  if (qui) qui.onclick = async () => {
    if (!ris.innerHTML) ris.innerHTML = '<p class="attesa">Cerco dove sei…</p>';
    try {
      const [lat, lon] = await D.dovesonoOra();
      if (!solo) return scegli({ nome: 'La tua posizione', sotto: '', rif: `${lat.toFixed(6)},${lon.toFixed(6)}` });
      const v = (await api('vicine', { lat, lon, quante: 8 })).fermate;
      if (n !== giro) return;
      if (v.length) elenco(v.map(f => ({ ...f, sotto: `${f.minuti || 1} min a piedi, ${f.linee.length > 1 ? 'linee' : 'linea'} ${f.linee.join(', ')}` })), 'Vicino a te');
      else ris.innerHTML = '<p style="padding:14px 0">Non ci sono fermate di queste linee entro due chilometri da te.</p>';
    } catch (e) { if (n === giro) ris.innerHTML = h`<p style="padding:14px 0">${e.message || 'Non riesco a cercare.'}</p>`.html; }
  };
  if (!solo) campo.focus();
  if (campo.value) aggiorna(); else {
    vuoto();
    if (solo && await D.permessoPosizione() && n === giro && !campo.value) qui.click();
  }
}

// ---------------------------------------------------------------- percorso
const finoA = n => n === 'dove sei' ? h`fino a <b>dove sei</b>` : /^Autostazione/.test(n) ? h`fino all’<b>${n}</b>` : h`fino a <b>${n}</b>`;
const nomeCorto = n => n === 'La tua posizione' ? 'dove sei' : n;
function frase(v, i, t, quando) {
  const bus = v.tratti.filter(x => x.tipo === 'bus');
  if (!bus.length) return `Vai a piedi: ${durata(v.durata)}.`;
  const g = v.giorno !== t.giorno ? `${D.giornoUmano(v.giorno)}, ` : '';
  const f = `prendi il ${bus[0].linea} delle ${ora(bus[0].parte)}. Arrivi alle ${ora(v.arriva)}.`;
  return g ? g[0].toUpperCase() + g.slice(1) + f : f[0].toUpperCase() + f.slice(1);
}
const fermateHtml = (l, { base, giorno, evidenzia, adessoMin } = {}) => h`<ol class="ferm">${l.map((f, i) => {
  const capo = i === 0 || i === l.length - 1, passata = adessoMin != null && f.minuti < adessoMin;
  const nome = h`${f.nome}${f.stimato ? h` <span class="g p">(orario stimato)</span>` : ''}${f.a_richiesta && capo ? h` <span class="g p">(a richiesta)</span>` : ''}`;
  return h`<li class="${capo ? 'capo' : 'st'}${passata ? ' pas' : ''}${f.id === evidenzia ? ' qui' : ''}"><time>${f.stimato ? '~' : ''}${ora(f.minuti)}</time><i></i><span>${base ? h`<a href="#/fermata/${f.id}?g=${giorno}">${nome}</a>` : nome}</span></li>`;
})}</ol>`;
function passiHtml(v, da, a) {
  const passi = [];
  v.tratti.forEach((t, i) => {
    if (t.tipo === 'piedi') {
      const meta = t.a ? minuscola(t.a) : nomeCorto(a.nome);
      const inizio = i === 0 && !v.solo_piedi ? h`Parti alle <b>${ora(t.parte)}</b> e vai` : i === 0 ? 'Vai' : 'Vai';
      passi.push(h`${inizio} a piedi ${t.a ? h`alla fermata <b>${meta}</b>` : finoA(meta)}, ${durata(t.minuti)} (${t.metri < 1000 ? Math.round(t.metri / 10) * 10 + ' metri' : (t.metri / 1000).toFixed(1).replace('.', ',') + ' km'}).`);
      return;
    }
    const f0 = t.fermate[0], f1 = t.fermate.at(-1), n = t.fermate.length - 1;
    const prima = v.tratti.slice(0, i).some(x => x.tipo === 'bus');
    passi.push(h`${i === 0 ? h`Da <b>${minuscola(f0.nome)}</b>${t.corsia ? h`, <b>corsia ${t.corsia}</b>,` : ''} prendi` : prima && v.tratti[i - 1].tipo === 'bus' ? 'Nella stessa fermata prendi' : 'Prendi'} il ${ln(t.linea)} ${circa(f0)}delle <b>${ora(t.parte)}</b> per ${t.verso}${t.corsia && i > 0 ? h`, <b>corsia ${t.corsia}</b>` : ''}. ${n === 1 ? 'Una fermata' : n + ' fermate'}, ${durata(t.arriva - t.parte)}.
      ${f0.a_richiesta ? h`<br><span class="g p">Fermata a richiesta: fai segno all’autista.</span>` : ''}${fermateHtml(t.fermate)}`);
    passi.push(h`Scendi a <b>${minuscola(f1.nome)}</b> ${circa(f1)}alle <b>${ora(t.arriva)}</b>.${f1.a_richiesta && !t.capolinea ? ' È a richiesta: prenotala per tempo.' : ''}${i === v.tratti.length - 1 ? ' Sei arrivato.' : ''}`);
  });
  return h`<ol class="passi">${passi.map(p => h`<li>${p}</li>`)}</ol>`;
}
async function vai(n, q) {
  const da = { rif: q.get('da'), nome: q.get('dn') || 'Partenza' }, a = { rif: q.get('a'), nome: q.get('an') || 'Arrivo' };
  if (!a.rif) return nav('#/cerca');
  if (!da.rif) { history.replaceState(null, '', '#/cerca?' + new URLSearchParams({ per: 'da', a: a.rif, an: a.nome })); return instrada(); }
  const t = adesso(), modo = q.get('m') || 'ora', giorno = q.get('g') || t.giorno, oraScelta = q.get('o') || D.ora2(t.minuti);
  const cambia = x => { const p = new URLSearchParams(q); Object.entries(x).forEach(([k, v]) => v == null ? p.delete(k) : p.set(k, v)); history.replaceState(null, '', '#/vai?' + p); instrada(false); };
  const cima = h`${testa('Indietro')}
    <div class="tratta"><button class="e" data-e="da"><span class="g">Da</span><b>${da.nome}</b></button><button class="e" data-e="a"><span class="g">A</span><b>${a.nome}</b></button><button class="gira" aria-label="Inverti partenza e arrivo">${icona('gira')}</button></div>
    <div class="quando"><select id="m" aria-label="Quando"><option value="ora"${modo === 'ora' ? grezzo(' selected') : ''}>Parto adesso</option><option value="parti"${modo === 'parti' ? grezzo(' selected') : ''}>Parto alle</option><option value="entro"${modo === 'entro' ? grezzo(' selected') : ''}>Arrivo entro le</option></select>
      ${modo === 'ora' ? '' : h`<input id="o" type="time" value="${oraScelta}" aria-label="Ora"><input id="g" type="date" value="${giorno}" min="${t.giorno}" aria-label="Giorno">`}</div>`;
  const attacca = () => {
    main.querySelectorAll('[data-e]').forEach(b => b.onclick = () => nav('#/cerca?' + new URLSearchParams({ per: b.dataset.e, ...Object.fromEntries(q) })));
    main.querySelector('.gira').onclick = () => cambia({ da: a.rif, dn: a.nome, a: da.rif, an: da.nome });
    document.getElementById('m').onchange = e => cambia({ m: e.target.value, o: e.target.value === 'ora' ? null : oraScelta, g: e.target.value === 'ora' ? null : giorno });
    const o = document.getElementById('o'), g = document.getElementById('g');
    if (o) { o.onchange = () => o.value && cambia({ o: o.value }); g.onchange = () => g.value && cambia({ g: g.value }); }
  };
  mostra(h`${cima}<p class="attesa" role="status">Cerco il percorso…</p>`, 'Percorso');
  attacca();
  let d;
  try { d = await api('percorsi', { da: da.rif, a: a.rif, giorno, ora: modo === 'ora' ? null : oraScelta, arriva_entro: modo === 'entro' || null }); }
  catch (e) { if (n === giro) guasto(e, () => instrada()); return; }
  if (n !== giro) return;
  if (!d.viaggi.length) {
    const testi = { partenza_lontana: ['Da qui non parte nessun bus', `Entro un quarto d’ora a piedi da ${nomeCorto(da.nome)} non ci sono fermate di queste linee.`], arrivo_lontano: ['Fin lì il bus non arriva', `Entro un quarto d’ora a piedi da ${a.nome} non ci sono fermate di queste linee.`] };
    const [titolo, testo] = testi[d.motivo] || ['Non trovo un bus', `Nei prossimi giorni non c’è un viaggio sensato con queste linee${modo === 'entro' ? ' entro quell’ora' : ''}.`];
    mostra(h`${cima}<h1>${titolo}</h1><p style="margin-top:12px">${testo}</p>`, titolo, { fuoco: false });
    return attacca();
  }
  let scelto = d.consigliato;
  const disegna = () => {
    const v = d.viaggi[scelto], q2 = adesso(), primo = v.tratti.find(x => x.tipo === 'bus');
    const manca = v.giorno === q2.giorno ? v.parte - q2.minuti : null;
    const consiglio = v.solo_piedi ? (d.motivo === 'vicino' ? 'È vicino: con il bus non faresti prima.' : '') : manca == null || modo !== 'ora' ? '' : manca < 0 ? 'Dovevi già essere in cammino: guarda le partenze dopo.' : manca <= 1 ? 'Esci adesso.' : manca <= 90 ? `Hai ${durata(manca)} prima di muoverti.` : '';
    const altri = d.viaggi.map((x, i) => [x, i]);
    mostra(h`${cima}<h1>${frase(v, scelto, q2, modo)}</h1>${consiglio ? h`<p class="g" style="margin-top:10px">${consiglio}</p>` : ''}
      ${passiHtml(v, da, a)}<div id="mappa" class="riquadro" role="img" aria-label="Mappa del percorso"></div>
      ${v.tratti.some(x => x.tracciato_su_strada === false) ? h`<p class="nota" style="margin-top:8px">Dove la linea è dritta non conosciamo la strada precisa del bus.</p>` : ''}
      ${altri.length > 1 ? h`<h2>${modo === 'entro' ? 'Altre partenze' : 'Se non ti va bene'}</h2>${altri.map(([x, i]) => h`<button class="opz" data-v="${i}" aria-current="${i === scelto}"><b>${ora(x.parte)} – ${ora(x.arriva)}</b><span>${durata(x.durata)}</span><span class="g p">${x.giorno !== (modo === 'ora' ? q2.giorno : giorno) ? D.giornoUmano(x.giorno) + ', ' : ''}${x.solo_piedi ? 'a piedi' : h`${x.tratti.filter(y => y.tipo === 'bus').map((y, k) => h`${k ? ' poi ' : ''}${ln(y.linea)}`)} ${x.cambi ? (x.cambi === 1 ? 'un cambio' : x.cambi + ' cambi') : 'diretto'}${x.minuti_piedi ? `, ${x.minuti_piedi} min a piedi` : ''}`}</span></button>`)}` : ''}
      <p class="nota">${dataOrari(d.controllato)} ${primo ? 'Il traffico non è calcolato.' : ''}</p>`, 'Percorso', { fuoco: false });
    attacca();
    main.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { scelto = +b.dataset.v; disegna(); window.scrollTo({ top: 0 }); });
    import('./mappa.js').then(M => {
      const el = document.getElementById('mappa');
      if (n !== giro || !el || mappaViva) return;
      mappaViva = M.creaMappa(el, { scrollWheelZoom: false, dragging: true });
      M.disegnaTratti(mappaViva, v.tratti);
      const f = v.tratti.at(-1).tracciato?.at(-1), i0 = v.tratti[0].tracciato?.[0];
      if (i0) M.segnaposto(mappaViva, i0); if (f) M.segnaposto(mappaViva, f, '#a8452a');
    });
  };
  disegna();
}

// ---------------------------------------------------------------- partenze
async function fermata(n, id, q) {
  const giorno = q.get('g') || adesso().giorno;
  attesa(h`${testa()}<p class="attesa" role="status">Leggo le partenze…</p>`, 'Partenze');
  let p;
  try { p = await api(`fermate/${encodeURIComponent(id)}/partenze`, { giorno }); }
  catch (e) { if (n === giro) guasto(e, () => instrada()); return; }
  let vivi = await Promise.race([A.vivi(), new Promise(si => setTimeout(si, 1200, null))]);
  if (n !== giro) return;
  let f = conUtenti(p.fermata, vivi);
  D.scrivi('ultima', { id: f.id, nome: f.nome });
  let linea = null, mostraPassate = false;
  const vaiGiorno = g => { history.replaceState(null, '', `#/fermata/${f.id}?g=${g}`); instrada(false); };
  const disegna = () => {
    const t = adesso(), oggi = giorno === t.giorno, tutte = p.partenze.filter(x => !linea || x.linea === linea);
    const arrivo = x => oggi ? arrivoDi(x, vivi, t) : x.minuti, passato = x => passatoDi(x, vivi);
    const passate = oggi ? tutte.filter(x => arrivo(x) < t.minuti || passato(x)) : [], dopo = oggi ? tutte.filter(x => arrivo(x) >= t.minuti && !passato(x)).sort((a, b) => arrivo(a) - arrivo(b)) : tutte;
    // Senza segnalazioni non si sa se è passato: per dieci minuti resta in vista.
    const forse = passate.filter(x => t.minuti - x.minuti <= 10 && !passato(x));
    const pref = D.preferite().some(x => x.id === f.id), [primo, ...resto] = dopo;
    const sotto = x => [x.corsia && `corsia ${x.corsia}`, x.a_richiesta && 'a richiesta', x.stimato && 'orario stimato', x.ultima && 'ultima corsa'].filter(Boolean).join(', ');
    const segnale = x => segnaleDi(x, vivi);
    const link = x => `#/corsa/${x.corsa}?da=${f.id}&g=${x.giorno}`;
    const riga = (x, pas) => { const m = arrivo(x) - t.minuti; return h`<a class="riga${pas ? ' pas' : ''}" href="${link(x)}">${ln(x.linea)}<span><b>${x.verso}</b><span class="d">${sotto(x)}</span>${segnale(x)}</span><span class="o">${oggi && !pas && m < 60 ? h`${m ? m + ' min' : 'adesso'}<span>${ora(x.minuti)}</span>` : (x.stimato ? '~' : '') + ora(x.minuti)}</span></a>`; };
    const m1 = primo && arrivo(primo) - t.minuti, poi = D.prossimoGiorno(p, linea);
    const y = window.scrollY;
    mostra(h`${testa('Indietro', h`<button class="tondo" id="stella" aria-pressed="${pref}" aria-label="${pref ? 'Togli dalle' : 'Aggiungi alle'} fermate salvate">${icona('stella')}</button>`)}
      <h1>${f.nome}</h1><p class="g" style="margin-top:4px">${f.comune}${f.punto ? h`${f.comune ? ' · ' : ''}<a href="#/mappa?f=${f.id}">sulla mappa</a>` : ''}</p>
      ${f.due_versi ? h`<p class="g p">⇅ Vale per tutti e due i sensi: qui passano sia i bus dell’andata sia quelli del ritorno.</p>` : ''}
      ${f.verificata ? (f.persone ? h`<p class="g p">Posizione confermata da ${persone(f.persone)}.</p>` : '') : h`<p class="g p">${doveSta(f)}${A.attivo() ? h` <a href="#/segnala/${f.id}">${f.giudizio === 'concorde' ? 'Non è qui? Segnalalo' : 'Sai dov’è di preciso?'}</a>` : ''}</p>`}
      <div class="giorno"><button class="ind" id="ieri" ${giorno <= t.giorno ? grezzo('disabled style="visibility:hidden"') : ''} aria-label="Giorno prima">${icona('ind')}</button><b>${oggi ? `Oggi, ${D.giornoLungo(giorno)}` : D.giornoUmano(giorno)}</b><button class="ind" id="domani" aria-label="Giorno dopo" style="transform:scaleX(-1)">${icona('ind')}</button></div>
      ${f.linee.length > 1 ? h`<div class="chip" role="group" aria-label="Linee"><button data-l="" aria-pressed="${!linea}">Tutte</button>${f.linee.map(x => h`<button data-l="${x}" aria-pressed="${linea === x}">${x}</button>`)}</div>` : ''}
      ${passate.length ? h`<button class="piu" id="passate" aria-expanded="${mostraPassate}">${passate.length === 1 ? 'Una corsa già partita' : passate.length + ' corse già partite'}: ${mostraPassate ? 'nascondi' : 'mostra'}</button>${mostraPassate ? passate.map(x => riga(x, true)) : ''}` : ''}
      ${forse.length && !mostraPassate ? h`<p class="g p" style="margin-top:10px">${A.attivo() ? 'Passati da poco, oppure in ritardo. Se aspetti ancora, apri e dillo agli altri.' : 'Passati da poco, oppure in ritardo.'}</p>${forse.map(x => riga(x, true))}` : ''}
      ${primo && oggi ? h`<a class="primo" href="${link(primo)}"><span>${ln(primo.linea)}<b>${primo.verso}</b><span class="g">${primo.stimato ? 'circa alle ' : 'alle '}${ora(primo.minuti)}${sotto(primo) ? ', ' + sotto(primo) : ''}</span>${segnale(primo)}</span><span class="m${m1 >= 60 ? ' ora' : ''}">${m1 >= 60 ? ora(primo.minuti) : m1 || 'ora'}${m1 >= 60 ? '' : m1 ? h`<small>${m1 === 1 ? 'minuto' : 'minuti'}</small>` : ''}</span></a>` : primo ? riga(primo) : ''}
      ${primo && oggi && A.attivo() && m1 < 30 ? h`<a class="piu" href="${link(primo)}&bus=1">L’hai preso? Dillo a chi aspetta</a>` : ''}
      ${resto.map(x => riga(x))}
      ${primo ? '' : h`<p style="padding:20px 0"><b>${passate.length ? 'Per oggi non passa più nulla' : 'Nessuna corsa ' + D.giornoUmano(giorno)}${linea ? ` della linea ${linea}` : ''}.</b>${poi ? h`<br><button class="piu" id="prossimo">Vedi ${D.giornoUmano(poi)}</button>` : ''}</p>`}
      <a class="b s" href="${urlVai({ rif: f.id, nome: f.nome }, null).replace('#/vai', '#/cerca')}">Vai da qui a…</a>
      ${A.attivo() ? h`<a class="piu" href="#/problema?${new URLSearchParams({ dove: `Fermata ${f.nome}, ${f.comune} (${f.id})` })}">C’è un errore in questa pagina?</a>` : ''}
      <p class="nota">${dataOrari(p.controllato)}</p>`, f.nome, { fuoco: false });
    window.scrollTo(0, y);
    main.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { linea = b.dataset.l || null; disegna(); });
    const su = (i, fn) => { const e = document.getElementById(i); if (e) e.onclick = fn; };
    su('stella', () => { D.cambiaPreferita(f); disegna(); });
    su('passate', () => { mostraPassate = !mostraPassate; disegna(); });
    su('prossimo', () => vaiGiorno(poi));
    su('ieri', () => vaiGiorno(D.piuGiorni(giorno, -1))); su('domani', () => vaiGiorno(D.piuGiorni(giorno, 1)));
  };
  disegna(); window.scrollTo(0, 0); main.focus({ preventScroll: true }); rimetti();
  // Ogni minuto, e solo a schermo acceso: orologio e avvistamenti.
  let ultimo = adesso().minuti;
  const rinfresca = async () => { const v = await A.vivi(); if (n !== giro) return; vivi = v; f = conUtenti(p.fermata, v); disegna(); };
  if (!vivi) rinfresca();
  orologio = setInterval(() => { if (!document.hidden && adesso().minuti !== ultimo) { ultimo = adesso().minuti; rinfresca(); } }, 5000);
}

// ---------------------------------------------------------------- corsa e linee
async function corsa(n, id, q) {
  attesa(h`${testa()}<p class="attesa" role="status">Leggo la corsa…</p>`, 'Corsa');
  let c;
  try { c = await api(`corse/${encodeURIComponent(id)}`); } catch (e) { if (n === giro) guasto(e, () => instrada()); return; }
  if (n !== giro) return;
  const t = adesso(), giorno = q.get('g') || t.giorno, stima = c.fermate.some(f => f.stimato);
  // Una corsa della notte prima conta oltre le 24.
  const min = giorno === t.giorno ? t.minuti : giorno === D.piuGiorni(t.giorno, -1) ? t.minuti + 1440 : null;
  const inCorsa = A.attivo() && min !== null && min >= c.fermate[0].minuti - 15 && min <= c.fermate.at(-1).minuti + 60;
  mostra(h`${testa()}<h1>${ln(c.linea)} per ${c.verso}</h1><p class="g" style="margin-top:8px">${D.giornoUmano(giorno)[0].toUpperCase() + D.giornoUmano(giorno).slice(1)}, dalle ${ora(c.fermate[0].minuti)} alle ${ora(c.fermate.at(-1).minuti)}. ${c.fermate.length} fermate.</p>
    ${inCorsa ? h`<section id="vivo" class="avviso" aria-live="polite"></section>` : ''}
    ${fermateHtml(c.fermate, { base: true, giorno, evidenzia: q.get('da'), adessoMin: min })}
    ${stima ? h`<p class="nota">~ Il Consorzio non ha scritto questo orario: lo stimiamo dalle fermate vicine.</p>` : ''}
    <div id="mappa" class="riquadro" role="img" aria-label="Percorso della corsa"></div>
    ${A.attivo() ? h`<a class="piu" href="#/problema?${new URLSearchParams({ dove: `Linea ${c.linea} per ${c.verso}, ${giorno}, dalle ${ora(c.fermate[0].minuti)} (${c.corsa})` })}">Un orario è sbagliato?</a>` : ''}
    <p class="nota">Percorso su strada indicativo. ${dataOrari(stato?.controllato)}</p>`, `Linea ${c.linea}`);
  if (inCorsa) corsaViva(n, c, giorno, q);
  const M = await import('./mappa.js'), el = document.getElementById('mappa');
  if (n === giro && el) { mappaViva = M.creaMappa(el, { scrollWheelZoom: false }); M.disegnaTratti(mappaViva, [{ tipo: 'bus', ...c }]); }
}
// Dov'è stato visto il bus, e come dirlo agli altri.
async function corsaViva(n, c, giorno, q) {
  const el = document.getElementById('vivo'), qui = c.fermate.findIndex(f => f.id === q.get('da'));
  let detto = '', occupato = false;
  const disegna = v => {
    const b = A.visto(v, c.corsa, giorno), m = A.mancato(v, c.corsa, giorno), mio = A.aBordo()?.corsa === c.corsa, f = b && c.fermate[b.k], dopo = b && c.fermate[b.k + 1];
    const passata = b && qui >= 0 && qui < b.k;
    el.innerHTML = h`${b ? h`<b>${dopo ? `Visto fra ${minuscola(f.nome)} e ${minuscola(dopo.nome)}` : `Arrivato a ${minuscola(f.nome)}`}</b><br>${fa(A.minutiFa(v, b))[0].toUpperCase() + fa(A.minutiFa(v, b)).slice(1)}, da ${persone(b.persone)}${inRitardo(b.ritardo)}.${passata ? ' Dalla tua fermata è già passato.' : ''}${b.contro ? ' Qualcuno dice che non è vero.' : ''}` : v ? 'Nessuno ha ancora segnalato questo bus.' : 'Senza rete non vedo dov’è il bus.'}
      ${m ? h`<br>${m.persone === 1 ? 'Una persona dice' : `${m.persone} persone dicono`} che non è passato da ${minuscola(c.fermate[m.k].nome)}.` : ''}
      <p role="status" class="p" style="margin-top:6px">${detto}</p>
      ${mio ? h`<button class="b s" id="scendi">Sono sceso, smetti di condividere</button>` : h`<button class="b" id="sali">${icona('qui')}Sono su questo bus</button>
      <p class="p g" style="margin-top:8px">Agli altri arriva solo fra quali fermate è il bus, mai la tua posizione né chi sei. Finché tieni l’app aperta si aggiorna da solo.</p>`}
      <div class="due">${mio || qui < 0 ? '' : h`<button class="piu" id="mancato">Non è passato</button>`}${b && !mio ? h`<button class="piu" id="falso">Non è vero</button>` : ''}</div>`.html;
    const su = (i, fn) => { const x = document.getElementById(i); if (x) x.onclick = async () => {
      if (occupato) return;
      occupato = true; detto = 'Un attimo…'; disegna(v);
      try { detto = await fn(); } catch (e) { detto = (e instanceof SenzaRete ? 'Manca la rete: riprova quando torna' : e.message[0].toUpperCase() + e.message.slice(1)).replace(/\.$/, '') + '.'; }
      occupato = false;
      const nuovi = await A.vivi(true);
      if (n === giro) disegna(nuovi);
    }; };
    su('sali', async () => { const p = await D.dovesono(true); await A.sali(c, giorno, p); return 'Grazie! Chi aspetta adesso lo vede.'; });
    su('scendi', async () => { A.scendi(); return 'Hai smesso di condividere. Grazie!'; });
    su('mancato', async () => { await A.invia('mancato', { corsa: c.corsa, giorno, k: qui }); return 'Grazie, l’ho scritto per chi aspetta.'; });
    su('falso', async () => { await A.invia('smentita', { corsa: c.corsa, giorno }); return 'Grazie. Se lo dice anche un’altra persona, l’avvistamento sparisce.'; });
  };
  disegna(await A.vivi());
  if (q.get('bus')) el.scrollIntoView({ block: 'center' });
  orologio = setInterval(async () => { if (document.hidden || occupato) return; const v = await A.vivi(); if (n === giro) disegna(v); }, 30000);
}
async function linee(n) {
  attesa(h`${testa()}<h1>Le linee</h1><p class="attesa">Leggo…</p>`, 'Linee');
  try {
    const d = await api('linee');
    if (n !== giro) return;
    mostra(h`${testa()}<h1>Le linee</h1><div style="margin-top:14px">${d.linee.map(x => h`<a class="riga" href="#/linea/${x.linea}" style="grid-template-columns:3.2rem minmax(0,1fr)">${ln(x.linea)}<span><b>${x.destinazioni.slice(0, 2).join(' · ')}</b><span class="d">${x.destinazioni.slice(2).join(' · ')}</span></span></a>`)}</div>`, 'Linee');
  } catch (e) { if (n === giro) guasto(e, () => instrada()); }
}
async function linea(n, nome, q) {
  const giorno = q.get('g') || adesso().giorno;
  attesa(h`${testa()}<h1>Linea ${nome}</h1><p class="attesa">Leggo…</p>`, `Linea ${nome}`);
  let d;
  try { d = await api(`linee/${encodeURIComponent(nome)}`, { giorno }); } catch (e) { if (n === giro) guasto(e, () => instrada()); return; }
  if (n !== giro) return;
  const t = adesso(), oggi = giorno === t.giorno;
  let k = 0;
  const disegna = () => {
    const v = d.versi[k];
    mostra(h`${testa()}<h1>Linea ${nome}</h1><div class="giorno"><b>${oggi ? 'Oggi' : D.giornoUmano(giorno)}</b><a class="piu" href="#/linea/${nome}?g=${D.piuGiorni(giorno, 1)}">Giorno dopo</a></div>
      ${v ? h`<div class="chip" role="group" aria-label="Destinazione">${d.versi.map((x, i) => h`<button data-k="${i}" aria-pressed="${i === k}">${x.verso}</button>`)}</div>
      <h2>Partenze</h2>${v.corse.map(c => h`<a class="riga${oggi && c.minuti < t.minuti ? ' pas' : ''}" style="grid-template-columns:1fr auto;min-height:50px" href="#/corsa/${c.corsa}?g=${giorno}"><span>da ${minuscola(c.da)}</span><span class="o">${ora(c.minuti)}</span></a>`)}
      <h2>Percorso più comune</h2><div id="mappa" class="riquadro" role="img" aria-label="Percorso della linea"></div>` : h`<p style="padding:20px 0"><b>Nessuna corsa ${D.giornoUmano(giorno)}.</b></p>`}
      <p class="nota">${dataOrari(stato?.controllato)}</p>`, `Linea ${nome}`, { fuoco: false });
    main.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { k = +b.dataset.k; disegna(); });
    if (v) import('./mappa.js').then(M => { const el = document.getElementById('mappa'); if (n === giro && el && !mappaViva) { mappaViva = M.creaMappa(el, { scrollWheelZoom: false }); M.disegnaTratti(mappaViva, [{ tipo: 'bus', ...v }]); } });
  };
  disegna();
}

// ---------------------------------------------------------------- mappa
async function mappa(n, q) {
  const scegli = q.get('scegli');
  mostra(h`<div class="testa"><button class="ind" data-dietro>${icona('ind')}Indietro</button><button class="tondo" id="qui" aria-label="Dove sono">${icona('qui')}</button></div>
    <div id="mappa"></div><div class="scheda" id="scheda" aria-live="polite"><p class="g">${scegli ? 'Tocca il punto sulla mappa.' : 'Tocca una fermata per vedere le partenze.'}</p></div>`, 'Mappa', { intera: true });
  const M = await import('./mappa.js');
  if (n !== giro) return;
  const m = mappaViva = M.creaMappa(document.getElementById('mappa')).setView([39.328, 16.24], 13);
  const L = window.L, scheda = document.getElementById('scheda');
  let segno = null;
  const vai = (posto) => {
    const per = q.get('per') || 'a', altro = per === 'da' ? { rif: q.get('a'), nome: q.get('an') } : { rif: q.get('da'), nome: q.get('dn') };
    if (per === 'salva') {
      const nome = prompt('Come lo chiami?', posto.nome);
      if (nome === null) return;
      D.scrivi('posti', [{ ...posto, nome: nome.trim() || posto.nome }, ...D.posti()].slice(0, 6));
      return nav('#/');
    }
    nav(per === 'da' ? urlVai(posto, altro.rif ? altro : null) : urlVai(altro.rif ? altro : null, posto));
  };
  const punto = p => {
    segno?.remove(); segno = M.segnaposto(m, p, '#a8452a');
    scheda.innerHTML = h`<b>Punto sulla mappa</b><button class="b" id="ok">${{ da: 'Parti da qui', salva: 'Salva questo posto' }[q.get('per')] || 'Vai qui'}</button>`.html;
    document.getElementById('ok').onclick = () => vai({ nome: 'Punto sulla mappa', sotto: '', rif: `${p.lat.toFixed(6)},${p.lng.toFixed(6)}` });
  };
  m.on('click', e => punto(e.latlng));
  document.getElementById('qui').onclick = async () => {
    try { const [lat, lon] = await D.dovesono(); if (n !== giro) return; M.segnaposto(m, [lat, lon], '#2f6fd0'); m.setView([lat, lon], 16); }
    catch (e) { scheda.innerHTML = h`<p>${e.message}</p>`.html; }
  };
  try {
    const [{ fermate: note }, v] = await Promise.all([api('fermate'), Promise.race([A.vivi(), new Promise(si => setTimeout(si, 1200, null))])]), fermate = note.map(f => conUtenti(f, v));
    if (n !== giro) return;
    const tela = L.canvas({ padding: .3, tolerance: 12 }), segni = [];
    const mostraF = f => {
      scheda.innerHTML = h`<b>${f.nome}</b> <span class="g">${f.comune}</span><br><span class="p">${f.linee.map(x => h`${ln(x)} `)}</span>${f.verificata || !doveSta(f) ? '' : h`<br><span class="g p">${doveSta(f)}</span>`}
        ${scegli ? h`<button class="b" id="ok">${q.get('per') === 'da' ? 'Parti da qui' : 'Vai qui'}</button>` : h`<a class="b" href="#/fermata/${f.id}">Vedi le partenze</a>`}`.html;
      const ok = document.getElementById('ok'); if (ok) ok.onclick = () => vai({ nome: f.nome, sotto: f.comune, rif: f.id });
    };
    for (const f of fermate) if (f.punto) {
      const s = L.circleMarker(f.punto, { renderer: tela, radius: 5, color: '#a8452a', weight: 2, fillColor: '#fff', fillOpacity: 1 }).addTo(m);
      s.on('click', e => { L.DomEvent.stopPropagation(e); segno?.remove(); mostraF(f); });
      segni.push(s);
      if (f.id === q.get('f')) { m.setView(f.punto, 16); mostraF(f); segno = M.segnaposto(m, f.punto, '#a8452a'); }
    }
    const misura = () => segni.forEach(s => s.setRadius(m.getZoom() < 13 ? 3 : m.getZoom() < 15 ? 5 : 8));
    m.on('zoomend', misura); misura();
  } catch { scheda.innerHTML = '<p>Le fermate non si caricano: controlla la rete.</p>'; }
}

// ---------------------------------------------------------------- dov'è di preciso una fermata
async function segnala(n, id) {
  let f;
  try { f = (await api('fermate')).fermate.find(x => x.id === id); } catch (e) { if (n === giro) guasto(e, () => instrada()); return; }
  if (n !== giro) return;
  if (!f) return guasto(Object.assign(new Error(), { stato: 404 }), () => nav('#/'));
  mostra(h`<div class="testa"><button class="ind" data-dietro>${icona('ind')}Indietro</button></div>
    <div class="mirino"><div id="mappa"></div><span aria-hidden="true"></span></div>
    <div class="scheda"><h1 style="font-size:1.3rem">Dov’è ${minuscola(f.nome)}?</h1>
      <p class="g p" id="aiuto" role="status">Sposta la mappa finché il segno è sulla fermata.</p>
      <button class="piu" id="sono">${icona('qui')}&nbsp;Sono alla fermata adesso</button>
      <label class="p" style="display:flex;align-items:center;gap:10px">Che cosa c’è? <select id="segno"><option value="">Scegli</option><option value="pensilina">Pensilina o panchina</option><option value="palina">Solo un palo col cartello</option><option value="niente">Nessun segno</option></select></label>
      <button class="b" id="invia">Invia la posizione</button></div>`, 'Segnala la fermata', { intera: true });
  const M = await import('./mappa.js');
  if (n !== giro) return;
  const m = mappaViva = M.creaMappa(document.getElementById('mappa')).setView(f.punto || [39.408, 16.25], f.punto ? 18 : 15);
  if (f.punto) window.L.circle(f.punto, { radius: f.incertezza_m || 15, color: '#a8452a', weight: 1.5, fillOpacity: .08, interactive: false }).addTo(m);
  const dico = t => { document.getElementById('aiuto').textContent = t; };
  let precisione = null;
  m.on('dragstart', () => { precisione = null; });
  document.getElementById('sono').onclick = async () => {
    dico('Cerco dove sei…');
    try {
      const [lat, lon, acc] = await D.dovesono();
      if (n !== giro) return;
      precisione = Math.round(acc); m.setView([lat, lon], 18);
      dico(acc > 30 ? `Il telefono ti colloca entro ${precisione} metri: sistema tu il segno sulla fermata.` : 'Controlla che il segno sia sulla fermata, poi invia.');
    } catch (e) { dico(e.message); }
  };
  document.getElementById('invia').onclick = async e => {
    const segno = document.getElementById('segno').value;
    if (!segno) return dico('Prima dimmi che cosa c’è alla fermata.');
    const b = e.currentTarget, c = m.getCenter();
    b.disabled = true;
    try {
      const r = await A.invia('posizione', { fermata: f.id, lat: c.lat, lon: c.lng, precisione_m: precisione, segno });
      mostra(h`${testa()}<h1>Grazie, l’ho ricevuta.</h1><p style="margin-top:12px">${r.spostata ? 'Eravate già in tre a dire lo stesso punto: la fermata adesso è lì per tutti.' : 'Quando tre persone, in giorni diversi, indicano lo stesso punto, la fermata si sposta da sola.'}</p><a class="b" href="#/fermata/${f.id}">Torna alle partenze</a>`, 'Grazie');
    } catch (g) { b.disabled = false; dico(g instanceof SenzaRete ? 'Manca la rete: riprova quando torna.' : g.message + '.'); }
  };
}

// ---------------------------------------------------------------- errori e moderatori
const campoTesto = (id, nome, lungo, max) => h`<label class="p" style="display:block;margin-top:16px">${nome}${lungo ? h`<textarea id="${id}" rows="4" maxlength="${max}"></textarea>` : h`<input id="${id}" maxlength="${max}" autocomplete="off">`}</label>`;
function modulo(titolo, sotto, campi, bottone, manda, grazie) {
  mostra(h`${testa()}<h1>${titolo}</h1><div style="margin-top:12px">${sotto}</div>${campi.map(c => campoTesto(...c))}<p role="status" id="esito" class="p" style="margin-top:10px"></p><button class="b" id="manda">${bottone}</button>`, titolo);
  document.getElementById('manda').onclick = async e => {
    const b = e.currentTarget, v = Object.fromEntries(campi.map(([id]) => [id, document.getElementById(id).value.trim()])), esito = document.getElementById('esito');
    if (Object.values(v).some(x => !x)) { esito.textContent = 'Manca qualcosa: riempi tutti i campi.'; return; }
    b.disabled = true;
    try { await manda(v); mostra(h`${testa()}<h1>Grazie, è arrivato.</h1><p style="margin-top:12px">${grazie}</p><a class="b" href="#/">Torna all’inizio</a>`, 'Grazie'); }
    catch (g) { b.disabled = false; esito.textContent = g instanceof SenzaRete ? 'Manca la rete: riprova quando torna.' : `Non è andata: ${g.message}.`; }
  };
}
const spento = () => mostra(h`${testa()}<h1>Non ancora</h1><p style="margin-top:12px">Le segnalazioni non sono ancora aperte.</p>`, 'Non ancora');
const problema = q => { const dove = q.get('dove') || 'App'; modulo('Che cosa non va?', h`<p class="g">${dove.replace(/ \([^)]*\)$/, '')}</p>`, [['testo', 'Scrivi che cosa hai visto e che cosa dovrebbe esserci', true, 1000]], 'Invia', v => A.invia('problema', { dove: dove.slice(0, 200), ...v }), 'Lo legge un moderatore.'); };
const moderatori = () => modulo('Cerchiamo moderatori', h`<p>Prendi spesso questi bus? Bastano pochi minuti ogni tanto: leggi gli errori segnalati, sistemi le fermate fuori posto e togli gli scherzi. Il resto lo fa l’app da sola.</p><p class="g p" style="margin-top:10px">Nome e contatto li vede solo chi gestisce Pulman, per risponderti, e si cancellano appena decide.</p>`,
  [['nome', 'Come ti chiami', false, 80], ['contatto', 'Dove ti rispondo: email, Telegram o Instagram', false, 120], ['perche', 'Quali bus prendi e perché ti va di farlo', true, 1000]], 'Mi candido', v => A.invia('candidatura', v), 'Se va bene ti arriva un link personale per moderare.');

async function moderazione(n, q) {
  if (q.get('chiave')) { D.scrivi('chiave', q.get('chiave')); history.replaceState(null, '', '#/moderazione'); } // la chiave non resta nella barra né nella cronologia
  const chiave = D.leggi('chiave', '');
  const entra = testo => { mostra(h`${testa()}<h1>Moderazione</h1><p role="status" style="margin-top:12px">${testo}</p>${campoTesto('k', 'Chiave personale', false, 100)}<button class="b" id="entra">Entra</button>`, 'Moderazione'); document.getElementById('entra').onclick = () => { D.scrivi('chiave', document.getElementById('k').value.trim()); instrada(); }; };
  if (!chiave) return entra('Apri il link che hai ricevuto, oppure incolla la tua chiave.');
  let d, fermate;
  try { [d, { fermate }] = await Promise.all([A.modera(chiave), api('fermate')]); }
  catch (e) { if (n !== giro) return; return e.stato === 401 ? entra('Questa chiave non vale più.') : guasto(e, () => instrada()); }
  if (n !== giro) return;
  const nomi = new Map(fermate.map(f => [f.id, f])), data = x => new Date(x).toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const azioni = [], tasto = (testo, corpo, conferma) => h`<button class="piu" data-az="${azioni.push([corpo, conferma]) - 1}">${testo}</button>`;
  const blocca = chi => tasto('Blocca chi l’ha mandata', { azione: 'blocca', chi }, 'Blocco questo telefono? Le sue segnalazioni spariscono tutte.');
  const mediano = v => [...v].sort((a, b) => a - b)[v.length >> 1];
  const daFare = d.problemi.length + d.posizioni.length + (d.candidature?.length || 0);
  mostra(h`${testa()}<h1>${daFare ? `${daFare} ${daFare === 1 ? 'cosa' : 'cose'} da guardare` : 'Niente da fare'}</h1><p class="g">${d.capo ? 'Sei il proprietario' : `Ciao ${d.nome}`}. Le fermate spostate si possono sempre rimettere com’erano.</p><p role="status" id="esito" class="p"></p>
    ${d.candidature?.length ? h`<h2>Candidature</h2>${d.candidature.map(c => h`<div class="fr"><b>${c.nome}</b>, ${c.contatto}<br>${c.perche}<div class="due">${tasto('Accogli', { azione: 'accogli', id: c.id, nome: c.nome })}${tasto('Rifiuta', { azione: 'rifiuta', id: c.id }, 'La candidatura e il contatto si cancellano. Procedo?')}</div></div>`)}` : ''}
    ${d.problemi.length ? h`<h2>Errori segnalati</h2>${d.problemi.map(p => h`<div class="fr"><span class="g p">${p.dove}, ${data(p.quando)}</span><br>${p.testo}<div class="due">${tasto('Risolto', { azione: 'risolto', id: p.id })}${tasto('Non è un errore', { azione: 'scartato', id: p.id })}${blocca(p.chi)}</div></div>`)}` : ''}
    ${d.posizioni.length ? h`<h2>Fermate forse fuori posto</h2>${d.posizioni.map(p => { const f = nomi.get(p.fermata), c = [mediano(p.punti.map(x => x.lat)), mediano(p.punti.map(x => x.lon))]; return h`<div class="fr"><b>${f?.nome || p.fermata}</b> <span class="g">${f?.comune || ''}</span><br>${p.punti.length === 1 ? 'Una segnalazione' : p.punti.length + ' segnalazioni'}, ${{ pensilina: 'con pensilina', palina: 'con un palo', niente: 'senza segno' }[p.punti[0].segno]}.
      <div class="due"><a class="piu" target="_blank" rel="noopener" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${c.join(',')}">Guarda il punto</a>${tasto('Sposta lì', { azione: 'sposta', fermata: p.fermata, lat: c[0], lon: c[1], segno: p.punti[0].segno })}${tasto('È già giusta', { azione: 'rimetti', fermata: p.fermata })}${p.punti.length === 1 ? blocca(p.punti[0].chi) : ''}</div></div>`; })}` : ''}
    ${d.bus.length ? h`<h2>Bus visti adesso</h2>${d.bus.map(b => h`<div class="fr">${b.corsa.replace(/^tri-line-/, 'Linea ')}, ${data(b.quando)}, ${persone(b.persone)}<div class="due">${tasto('Togli', { azione: 'togli_bus', corsa: b.corsa, giorno: b.giorno })}</div></div>`)}` : ''}
    ${d.spostate.length ? h`<h2>Fermate spostate</h2>${d.spostate.map(s => h`<div class="fr"><b>${nomi.get(s.fermata)?.nome || s.fermata}</b><br><span class="g p">${s.come === 'utenti' ? `Da ${persone(s.persone)}` : 'Da un moderatore'}, ${data(s.quando)}</span><div class="due">${tasto('Rimetti com’era', { azione: 'rimetti', fermata: s.fermata })}</div></div>`)}` : ''}
    ${d.capo ? h`<h2>Moderatori</h2>${d.moderatori.map(x => h`<div class="fr">${x.nome}<div class="due">${tasto('Togli l’accesso', { azione: 'revoca', id: x.id }, `Tolgo l’accesso a ${x.nome}?`)}</div></div>`)}<button class="piu" id="invita">Invita qualcuno che conosci</button>${d.bloccati.map(x => h`<div class="fr">Bloccato ${x.chi.slice(0, 6)} da ${x.da}<div class="due">${tasto('Sblocca', { azione: 'sblocca', chi: x.chi })}</div></div>`)}` : ''}
    ${d.diario.length ? h`<h2>Ultime decisioni</h2>${d.diario.slice(0, 15).map(x => h`<p class="p g">${data(x.quando)}, ${x.da}: ${x.azione}</p>`)}` : ''}
    <button class="b s" id="esci">Esci da questo telefono</button>`, 'Moderazione', { fuoco: false });
  const fai = async corpo => {
    try {
      const r = await A.modera(chiave, corpo);
      if (!r.chiave) return instrada(false);
      const link = `${location.href.split('#')[0]}#/moderazione?chiave=${r.chiave}`;
      mostra(h`${testa()}<h1>${corpo.nome} può moderare</h1><p style="margin-top:12px">Mandale o mandagli questo link. Si vede solo adesso, e chi ce l’ha può moderare.</p><textarea rows="4" readonly id="link">${link}</textarea><button class="b" id="copia">Copia il link</button><button class="b s" id="fatto">Fatto</button>`, 'Link');
      document.getElementById('fatto').onclick = () => instrada();
      document.getElementById('copia').onclick = e => navigator.clipboard.writeText(link).then(() => { e.target.textContent = 'Copiato'; }, () => document.getElementById('link').select());
    } catch (e) { document.getElementById('esito').textContent = e instanceof SenzaRete ? 'Manca la rete.' : `Non è andata: ${e.message}.`; }
  };
  main.querySelectorAll('[data-az]').forEach(b => b.onclick = () => { const [corpo, conferma] = azioni[+b.dataset.az]; if (!conferma || confirm(conferma)) fai(corpo); });
  const invita = document.getElementById('invita'); if (invita) invita.onclick = () => { const nome = prompt('Come si chiama?')?.trim(); if (nome) fai({ azione: 'accogli', nome }); };
  document.getElementById('esci').onclick = () => { D.scrivi('chiave', ''); nav('#/'); };
}

function info() {
  mostra(h`${testa()}<h1>Che cos’è Pulman</h1>
    <p style="margin-top:14px">Un’app indipendente che legge gli orari pubblicati dal Consorzio Autolinee TPL e ti dice come arrivare. Non è del Consorzio e gli orari sono quelli previsti.${A.attivo() ? ' Dov’è davvero un bus lo sa solo se qualcuno a bordo lo segnala.' : ' Non sa se un bus è in ritardo.'}</p>
    <h2>Che cosa c’è</h2><p>${stato ? `Linee ${stato.linee.join(', ')}: ${stato.corse} corse e ${stato.fermate} fermate fra Cosenza, Rende, l’Unical e i comuni vicini.` : 'Le linee fra Cosenza, Rende e l’Unical.'}</p>
    <h2>Che cosa manca</h2><p>I bus urbani di Cosenza. Finché qualcuno non le controlla sul posto, le fermate hanno una posizione indicativa${A.attivo() ? ': se sai dove sono di preciso, puoi segnalarlo dalla loro pagina' : ''}.</p>
    ${A.attivo() ? h`<h2>Dai una mano</h2><p>Cerchiamo persone che controllino le segnalazioni.</p><a class="piu" href="#/moderatori">Diventa moderatore</a>` : ''}
    <h2>I tuoi dati</h2><p>Ricerche, percorsi e posizione restano su questo telefono: i conti si fanno qui. Anche posti e fermate salvate.${A.attivo() ? ' Se segnali un bus inviamo solo la corsa e fra quali fermate è; se segnali una fermata, il punto che scegli. Al posto del tuo nome c’è un numero a caso, creato da questo telefono, che serve a contare le persone. Dopo una settimana quel numero viene tolto e restano solo i dati, anonimi, per misurare i ritardi. Resta soltanto per chi è stato bloccato.' : ''} Il sito è ospitato da GitHub${A.attivo() ? ' e le segnalazioni da Cloudflare, che vedono' : ', che vede'} l’indirizzo di rete di chi si collega.</p>
    <button class="b s" id="svuota">Cancella posti e fermate salvate</button>
    <h2>Fonti</h2><p>Orari: <a href="https://www.consorzioautolineetpl.it">Consorzio Autolinee TPL</a>. Posizione delle fermate: GTFS della Regione Calabria. Numeri civici: <a href="https://www.anncsu.gov.it">ANNCSU</a>, Agenzia delle Entrate e Istat. Strade, luoghi e mappa: © collaboratori di <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, licenza ODbL.</p>
    <p class="nota">${dataOrari(stato?.controllato)} Versione ${stato?.versione || 'sconosciuta'}.</p>`, 'Informazioni');
  document.getElementById('svuota').onclick = e => { if (confirm('Cancello i posti, le fermate e le ricerche recenti?')) { ['posti', 'fermate', 'recenti', 'ultima'].forEach(k => D.scrivi(k, null)); e.target.textContent = 'Cancellato'; } };
}

// ---------------------------------------------------------------- strade dell'app
function instrada(nuova = true) {
  const n = ++giro;
  clearInterval(orologio);
  const [via, resto = ''] = location.hash.replace(/^#/, '').split(/\?(.*)/s), q = new URLSearchParams(resto);
  const [, pagina, id] = via.split('/');
  const p = { '': () => casa(n), bus: () => A.attivo() ? sulBus(n) : spento(), cerca: () => cerca(n, q), vai: () => vai(n, q), fermata: () => fermata(n, decodeURIComponent(id), q), corsa: () => corsa(n, decodeURIComponent(id), q), linee: () => linee(n), linea: () => linea(n, decodeURIComponent(id), q), mappa: () => mappa(n, q), segnala: () => A.attivo() ? segnala(n, decodeURIComponent(id)) : spento(), problema: () => A.attivo() ? problema(q) : spento(), moderatori: () => A.attivo() ? moderatori() : spento(), moderazione: () => A.attivo() ? moderazione(n, q) : spento(), info }[pagina || ''];
  (p || (() => casa(n)))();
  segnaBarra(pagina || '');
}
// Tornando indietro si ritrova la pagina dov'era. `strada` è la fila delle pagine aperte.
const strada = [[location.hash, 0]];
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.addEventListener('scroll', () => { if (strada.at(-1)[0] === location.hash) strada.at(-1)[1] = window.scrollY; }, { passive: true });
window.addEventListener('hashchange', () => {
  if (versioneNuova && !A.aBordo()) return location.reload();
  if (strada.at(-2)?.[0] === location.hash) { strada.pop(); daRipristinare = strada.at(-1)[1]; } else { strada.push([location.hash, 0]); daRipristinare = 0; }
  instrada();
});
main.addEventListener('click', e => { if (e.target.closest('[data-dietro]')) { if (strada.length > 1) history.back(); else nav('#/'); } });
// La barra in basso, a portata di pollice.
const barraGiu = document.getElementById('barra');
function segnaBarra(pagina) {
  const voci = [['', 'cerca', 'Vai'], ['cerca?per=fermata', 'palo', 'Fermate'], ...(A.attivo() ? [['bus', 'bus', 'Sono sul bus']] : []), ['linee', 'linee', 'Linee'], ['info', 'altro', 'Altro']];
  const qual = { '': '', vai: '', cerca: /per=fermata/.test(location.hash) ? 'cerca?per=fermata' : '', fermata: 'cerca?per=fermata', corsa: A.aBordo() ? 'bus' : 'linee', bus: 'bus', linee: 'linee', linea: 'linee' }[pagina] ?? 'info';
  barraGiu.innerHTML = h`${voci.map(([dove, i, nome]) => h`<a href="#/${dove}"${dove === qual ? grezzo(' aria-current="page"') : ''}>${icona(i)}<span>${nome}</span></a>`)}`.html;
}
// Appena il dito tocca una fermata o una corsa se ne preparano i dati, prima che si alzi.
document.addEventListener('pointerdown', e => {
  const m = e.target.closest?.('a[href]')?.getAttribute('href').match(/^#\/(fermata|corsa)\/([^?]+)(?:.*[?&]g=([\d-]+))?/);
  if (m) api(m[1] === 'corsa' ? `corse/${m[2]}` : `fermate/${m[2]}/partenze`, m[1] === 'corsa' ? {} : { giorno: m[3] || adesso().giorno }).catch(() => {});
}, { passive: true });
const avvisaRete = () => { const r = document.getElementById('rete'); r.hidden = navigator.onLine; r.textContent = 'Senza rete: orari e percorsi ci sono, gli avvistamenti dei bus no.'; };
window.addEventListener('online', avvisaRete); window.addEventListener('offline', avvisaRete); avvisaRete();
document.addEventListener('visibilitychange', () => { if (!document.hidden && /^#\/(fermata|$)|^$/.test(location.hash)) instrada(); });
// Una versione nuova dell'app o dell'orario si usa appena si cambia pagina, mai a metà di una.
let versioneNuova = false;
if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { versioneNuova = true; });
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
const barra = b => { const e = document.getElementById('bordo'); e.hidden = !b; if (b) { e.innerHTML = h`<a href="#/corsa/${b.corsa}?g=${b.giorno}">Condividi il ${b.linea} per ${b.verso}</a><button>Smetti</button>`.html; e.querySelector('button').onclick = () => { A.scendi(); if (/^#\/corsa/.test(location.hash)) instrada(false); }; } };
A.quandoCambia(barra);
Promise.all([caricaStato(), A.pronto]).then(() => { if (!location.hash || location.hash === '#/' || /^#\/(info|segnala|problema|moder)/.test(location.hash)) instrada(); });
instrada();
