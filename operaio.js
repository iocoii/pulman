// Fa i conti in un thread a parte, così lo schermo non si blocca mentre cerca.
import { Motore } from './motore.js';
import { lettore } from './lettore.js';
const motore = new Motore(lettore());
onmessage = async ({ data: { n, percorso, parametri, adesso } }) => {
  try { postMessage({ n, ok: await motore.rispondi(percorso, parametri, adesso) }); }
  catch (e) { postMessage({ n, errore: e.message, stato: e.stato, rete: !!e.rete }); }
};
