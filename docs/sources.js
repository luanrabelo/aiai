// Consultas em segundo plano: o que pedir, em que ordem e em que ritmo.
import * as api from "./api.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wanted = () => [], onScreen = () => [], changed = () => {};
let proxy; // undefined: procurando; null: indisponível; texto: endereço

/** Processa `next()` até acabar; respeita pausas pedidas pela fonte e para após 3 falhas seguidas. */
function pump(next, run, delay) {
  let busy = false, errors = 0;
  const kick = async () => {
    if (busy || kick.failed) return;
    busy = true;
    for (let job; (job = next()); ) {
      try {
        const calls = await run(job);
        errors = 0;
        changed([].concat(job));
        if (calls === 0) continue; // veio do cache do proxy: não gastou o limite da fonte
      } catch (e) {
        if (e.retryAfter) {
          kick.paused = true;
          changed([]);
          await sleep((e.retryAfter + 1) * 1000);
          kick.paused = false;
          continue;
        }
        if (++errors >= 3) {
          kick.failed = true;
          if (kick === pumps.ncbi) pumps.iucn();
          setTimeout(() => kick.failed && kick.retry(), 60000);
          break;
        }
        await sleep(2000 * errors);
      }
      await sleep(delay);
    }
    busy = false;
    changed(kick.failed ? wanted() : []);
  };
  kick.retry = () => { kick.failed = false; errors = 0; changed(wanted()); kick(); };
  return kick;
}

const missing = (source, names = wanted()) => names.filter((n) => api.isSpecies(n) && !api.peek(source, n));
const batch = (source, size, names) => { const n = missing(source, names).slice(0, size); return n.length ? n : null; };
const visibleFirst = () => [...new Set([...onScreen(), ...wanted()])];

export const pumps = {
  ncbi: pump(() => batch("ncbi", 100), async (n) => { await api.fetchNcbiBatch(n); pumps.iucn(); }, 500),
  salve: pump(() => batch("salve", 25), api.fetchSalveBatch, 300),
  // Espera a taxonomia: se a IUCN não conhece o nome, tenta o nome aceito no NCBI.
  iucn: pump(() => proxy && missing("iucn", visibleFirst()).find((n) => api.peek("ncbi", n) || pumps.ncbi.failed),
    (n) => api.fetchIucn(proxy, n), 800),
  // O iNaturalist pede cerca de 60 consultas por minuto.
  inat: pump(() => missing("inat", visibleFirst())[0], async (n) => { await api.fetchInat(n); pumps.photos(); }, 900),
  photos: pump(() => batch("photos", 30, onScreen().filter((n) => api.peek("inat", n))), api.fetchPhotosBatch, 1500),
};

export function start(options) {
  ({ wanted, onScreen, changed } = options);
  connect();
}
export function kick() {
  pumps.ncbi(); pumps.salve(); pumps.iucn(); pumps.inat(); pumps.photos();
}

async function connect() {
  proxy = undefined;
  proxy = await api.findIucnProxy();
  changed(wanted());
  pumps.iucn();
}
export function retry(source) {
  pumps[source].retry();
  if (source === "iucn") connect();
}

/** loading | paused | failed | offline */
export function stateOf(source) {
  if (source === "iucn" && proxy === null) return "offline";
  const p = pumps[source];
  return p.failed ? "failed" : p.paused ? "paused" : "loading";
}

/** Prioriza o que a ficha aberta precisa. */
export async function need(name) {
  if (!api.isSpecies(name)) return;
  const tasks = [
    (async () => { if (!api.peek("inat", name)) await api.fetchInat(name); if (!api.peek("photos", name)) await api.fetchPhotosBatch([name]); })(),
    (async () => { const s = api.peek("salve", name); if (s && !s.found && !s.checked) await api.fetchSalveSynonym(name); })(),
    (async () => {
      const r = api.peek("iucn", name);
      if (proxy && (!r || (r.found && !api.peek("iucnDetails", name)))) await api.fetchIucn(proxy, name);
    })(),
  ];
  await Promise.all(tasks.map((t) => t.then(() => changed([name]), () => {})));
}

export const codeOf = (source, name) => {
  const r = api.peek(source, name);
  return r ? (r.found ? r.category || "NE" : "none") : null;
};

export const NOISE = "Sons não biológicos", UNPLACED = "Sem registro no NCBI";
export function taxonOf(sci) {
  if (!api.isSpecies(sci)) return { order: NOISE, species: sci };
  const t = api.peek("ncbi", sci);
  if (!t) return { species: sci };
  return t.id ? { ...t, species: sci } : { order: UNPLACED, species: sci };
}
export const commonName = (s) => (api.isSpecies(s.sci) ? api.peek("inat", s.sci)?.common || s.common : "Som não biológico");
