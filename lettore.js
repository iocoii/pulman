// Legge i file di dati pubblicati accanto all'app. L'indice dice quali valgono.
const BASE = new URL('data/', import.meta.url);
let indice = null;
async function prendi(f) {
  let r;
  try { r = await fetch(new URL(f, BASE)); } catch { throw Object.assign(new Error('senza rete'), { rete: true }); }
  if (!r.ok) throw Object.assign(new Error('dati non raggiungibili'), { rete: true });
  return r.json();
}
export const leggiIndice = () => (indice ??= prendi('indice.json').catch(e => { indice = null; throw e; }));
export const lettore = () => async nome => prendi((await leggiIndice()).file[nome]);
let mappa = null;
export async function riquadro(k) {
  const i = await leggiIndice();
  mappa ??= prendi(i.file.nomi).then(d => ({ nomi: d.nomi, ci: new Set(d.riquadri) })).catch(e => { mappa = null; throw e; });
  const m = await mappa;
  return k === 'nomi' ? m.nomi : m.ci.has(k) ? prendi(`${i.mappa}/${k.replaceAll('/', '-')}.json`) : {};
}
