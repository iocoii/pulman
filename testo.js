// Riduce ciò che la gente scrive a parole confrontabili. Gemello di packages/luoghi/testo.py.
const ABBREVIAZIONI = new Map(Object.entries({
  v: 'via', vle: 'viale', vl: 'viale', pzza: 'piazza', pza: 'piazza', pz: 'piazza', pzz: 'piazza', ple: 'piazzale', pzle: 'piazzale',
  cso: 'corso', cda: 'contrada', ctr: 'contrada', ctrada: 'contrada', lgo: 'largo', vco: 'vico', vic: 'vico', trav: 'traversa', loc: 'localita', str: 'strada',
  fraz: 'frazione', staz: 'stazione', osp: 'ospedale', univ: 'universita', uni: 'universita', ist: 'istituto', sc: 'scuola', farm: 'farmacia',
  supermkt: 'supermercato', market: 'supermercato', comm: 'commerciale', cc: 'centro commerciale', ss: 'strada statale', sp: 'strada provinciale',
  flli: 'fratelli', gen: 'generale', dott: 'dottor', prof: 'professor', ing: 'ingegner', avv: 'avvocato', mons: 'monsignor', ten: 'tenente',
  cap: 'capitano', giov: 'giovanni', gius: 'giuseppe', vitt: 'vittorio', eman: 'emanuele', xke: 'perche', nr: 'n', num: 'n', numero: 'n', civico: 'n',
}));
const NUMERI = new Map(Object.entries({
  primo: 1, secondo: 2, terzo: 3, quarto: 4, quinto: 5, sesto: 6, settimo: 7, ottavo: 8, nono: 9, decimo: 10, prima: 1, seconda: 2, terza: 3,
  uno: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14,
  quindici: 15, sedici: 16, diciassette: 17, diciotto: 18, diciannove: 19, duemila: 2000, ventitreesimo: 23,
}));
for (const [nome, d] of [['venti', 20], ['trenta', 30], ['quaranta', 40], ['cinquanta', 50]]) {
  NUMERI.set(nome, d);
  ['uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove'].forEach((u, i) => NUMERI.set((u === 'uno' || u === 'otto' ? nome.slice(0, -1) : nome) + u, d + i + 1));
}
const VALORI = { i: 1, v: 5, x: 10 }, SANTI = new Set(['s', 'santa', 'santo', 'sant', 'sta', 'sto']);
function romano(p) {
  if (!/^(x{0,3})(ix|iv|v?i{0,3})$/.test(p)) return null;
  let tot = 0;
  for (let i = 0; i < p.length; i++) tot += VALORI[p[i + 1]] > VALORI[p[i]] ? -VALORI[p[i]] : VALORI[p[i]];
  return tot;
}
export const senzaAccenti = s => s.replaceAll('ß', 'ss').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

export function parole(testo) {
  let s = senzaAccenti(testo).replace(/[\u2019`\u00b4]/g, "'");
  s = s.replace(/\b(v\.\s?le|v\.\s?lo|v\.\s?co|p\.\s?zza|p\.\s?za|p\.\s?zle|c\.\s?so|c\.\s?da|c\.\s?c|f\.\s?lli|l\.\s?go|s\.\s?s|s\.\s?p|s\.\s?ta|s\.\s?to)\b\.?/g, m => m.replace(/[.\s]/g, '') + ' ');
  s = s.replace(/\b(?:[a-z]\.\s?){3,}/g, m => m.replace(/[.\s]/g, '') + ' ');
  s = s.replace(/(\d)\s*[°ºª]/g, '$1 ').replace(/\bn\s*[.°º]+\s*(?=\d)/g, 'n ').replace(/([a-z])'(?=[a-z])/g, "$1' ");
  s = s.replace(/([a-z]{3,})(\d)/g, '$1 $2').replace(/(\d)([a-z]{3,})/g, '$1 $2');
  const grezze = s.match(/[a-z0-9]+/g) || [], out = [];
  grezze.forEach((p, i) => {
    const poi = grezze[i + 1] || '', r = i > 0 && p !== 'v' ? romano(p) : null;
    if (SANTI.has(p)) out.push('san');
    else if (p === 'ss' && poi && !/^\d+$/.test(poi)) out.push('santissima');
    else if (i === 0 && p === 'v' && poi) out.push('via');
    else if (r !== null) out.push(String(r));
    else if (NUMERI.has(p)) out.push(String(NUMERI.get(p)));
    else if (ABBREVIAZIONI.has(p)) out.push(...ABBREVIAZIONI.get(p).split(' '));
    else out.push(p);
  });
  return out;
}
export const normalizza = t => parole(t).join(' ');

const SUONI = [['ph', 'f'], ['ck', 'c'], ['ch', 'c'], ['gh', 'g'], ['th', 't'], ['qu', 'cu'], ['sc', 's'], ['gn', 'ni'], ['gl', 'l'], ['j', 'i'], ['y', 'i'], ['k', 'c'], ['w', 'v'], ['x', 's'], ['z', 's'], ['h', ''], ['q', 'c']];
export function suono(p) {
  for (const [a, b] of SUONI) p = p.replaceAll(a, b);
  return p.replace(/(.)\1+/g, '$1');
}
// Damerau-Levenshtein con tetto: oltre `limite` non serve sapere quanto.
export function distanza(a, b, limite) {
  if (Math.abs(a.length - b.length) > limite) return limite + 1;
  let prima = [], riga = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nuova = [i];
    let minimo = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(riga[j] + 1, nuova[j - 1] + 1, riga[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prima[j - 2] + 1);
      nuova.push(v);
      if (v < minimo) minimo = v;
    }
    if (minimo > limite) return limite + 1;
    prima = riga; riga = nuova;
  }
  return riga[b.length];
}
