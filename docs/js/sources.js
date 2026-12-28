// Consultas em segundo plano: o que pedir, em que ordem e em que ritmo.
import * as api from "./api.js";
import { tr } from "./i18n.js";
import { inPlace, terms, threatGroup } from "./terms.js";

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
  salve: pump(() => batch("salve", 25), async (n) => { await api.fetchSalveBatch(n); pumps.salveInfo(); }, 300),
  // Tendência, ameaças e ações ficam na ficha, que é lida espécie por espécie.
  salveInfo: pump(() => missing("salveInfo", visibleFirst()).find((n) => api.peek("salve", n)?.found), async (n) => { await api.fetchSalveInfo(n); }, 250),
  // Espera a taxonomia: se a IUCN não conhece o nome, tenta o nome aceito no NCBI.
  iucn: pump(() => proxy && missing("iucn", visibleFirst()).find((n) => api.peek("ncbi", n) || pumps.ncbi.failed),
    (n) => api.fetchIucn(proxy, n), 800),
  // O iNaturalist pede cerca de 60 consultas por minuto.
  inat: pump(() => missing("inat", visibleFirst())[0], async (n) => { await api.fetchInat(n); pumps.photos(); }, 900),
  // Ao trocar de idioma, busca só os nomes, muitos por vez.
  names: pump(() => { const n = visibleFirst().filter(api.lacksName).slice(0, 30); return n.length ? n : null; }, api.fetchNamesBatch, 1500),
  photos: pump(() => batch("photos", 30, onScreen().filter((n) => api.peek("inat", n))), api.fetchPhotosBatch, 1500),
};

export function start(options) {
  ({ wanted, onScreen, changed } = options);
  connect();
}
export function kick() {
  pumps.ncbi(); pumps.salve(); pumps.salveInfo(); pumps.iucn(); pumps.inat(); pumps.names(); pumps.photos();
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

export const fichaFailed = new Set();

/** loading | paused | failed | offline */
export function stateOf(source) {
  if (source === "iucn" && proxy === null) return "offline";
  const p = pumps[source];
  return p.failed ? "failed" : p.paused ? "paused" : "loading";
}

const reading = {}; // leituras de mapa em andamento, para não baixar a mesma imagem duas vezes
/** Prioriza o que a ficha aberta precisa; `full` traz também a ficha inteira do SALVE. */
export async function need(name, full) {
  if (!api.isSpecies(name)) return;
  const tasks = [
    (async () => { if (!api.peek("inat", name)) await api.fetchInat(name); if (!api.peek("photos", name)) await api.fetchPhotosBatch([name]); })(),
    (async () => { const s = api.peek("salve", name); if (s && !s.found && !s.checked) { await api.fetchSalveSynonym(name); changed([name]); }
      if (!s) { await api.fetchSalveBatch([name]); changed([name]); }
      if (full && api.peek("salve", name).found && !api.peek("salveFicha", name)) {
        fichaFailed.delete(name);
        try { await api.fetchSalveFicha(name); } catch { fichaFailed.add(name); changed([name]); }
      }
      pumps.salveInfo();
      if (api.peek("salve", name)?.found && !api.peek("salvePoints", name)) {
        changed([name]);
        await (reading[name] ??= api.fetchSalvePoints(name).catch(() => {}).finally(() => { delete reading[name]; }));
      }
    })(),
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

/** Tendência populacional informada por cada fonte. */
export const trendOf = (source, name) => (source === "salve" ? api.peek("salveInfo", name) : api.peek("iucn", name))?.trend || null;

/** Ainda há resposta a caminho para esta espécie? */
const waitingFor = (name) => {
  const s = api.peek("salve", name);
  return (!s && !pumps.salve.failed) || (s?.found && !api.peek("salveInfo", name) && !pumps.salveInfo.failed) || (!api.peek("iucn", name) && proxy !== null && !pumps.iucn.failed);
};
/** Ameaças das duas fontes, em grupos: [{ group, sources }] */
export function threatsOf(name) {
  const groups = new Map();
  const add = (group, source) => { if (group) groups.set(group, new Set([...(groups.get(group) || []), source])); };
  for (const t of api.peek("salveInfo", name)?.threats || []) add(threatGroup(t.split("|").map((p) => /^[\d.]+/.exec(p.trim())?.[0]).filter(Boolean).at(-1)), "SALVE");
  for (const t of api.peek("iucn", name)?.threats || []) add(typeof t === "string" ? t : threatGroup(t.code), "IUCN");
  return { list: [...groups].map(([group, s]) => ({ group, sources: [...s] })), waiting: waitingFor(name) };
}
/** Ações das duas fontes: o que é necessário e o que já existe. */
export function actionsOf(name) {
  const needed = new Set(), existing = new Set();
  for (const a of api.peek("salveInfo", name)?.actions || []) {
    const text = a.name.replace("Plano de Ação Nacional (PAN)", "PAN");
    if (/necess|previst/i.test(a.situation)) needed.add(tr(text));
    else existing.add(!/conclu/i.test(a.situation) ? tr(text) : text === "PAN" ? tr("PAN (concluído)") : tr("{a} (concluída)", { a: tr(text) }));
  }
  const r = api.peek("iucn", name);
  for (const t of terms("actions", r?.actions)) needed.add(t);
  for (const t of r?.inPlace || []) existing.add(inPlace(t));
  return { needed: [...needed], existing: [...existing], waiting: waitingFor(name) };
}

export const NOISE = "Sons não biológicos", UNPLACED = "Sem registro no NCBI";
export function taxonOf(sci) {
  if (!api.isSpecies(sci)) return { order: NOISE, species: sci };
  const t = api.peek("ncbi", sci);
  if (!t) return { species: sci };
  return t.id ? { ...t, species: sci } : { order: UNPLACED, species: sci };
}
export const commonName = (s) => (api.isSpecies(s.sci) ? api.commonOf(s.sci) || s.common : tr("Som não biológico"));

const names = {}, tables = {}; // data/names-*.json: nomes comuns das espécies do BirdNET em cada idioma
/** Nome comum no idioma pedido, seja qual for o da página; sem nenhum, o do CSV. */
export function nameIn(s, lang) {
  if (!api.isSpecies(s.sci)) return tr("Som não biológico");
  const name = api.commonOf(s.sci, lang) || names[lang]?.[s.sci] || (lang === "pt" && api.peek("salve", s.sci)?.common) || s.common || s.sci;
  return name[0].toUpperCase() + name.slice(1);
}
/** Carrega a tabela de nomes do idioma e pergunta ao iNaturalist só pelo que não estiver nela. */
export async function loadNames(species, lang) {
  const table = names[lang] = await (tables[lang] ??= fetch(`data/names-${lang}.json`).then((r) => r.json()).catch(() => { tables[lang] = null; return {}; }));
  const lacking = [...new Set(species.map((s) => s.sci))].filter((n) => api.isSpecies(n) && !(n in table) && !api.commonOf(n, lang));
  const known = lacking.filter((n) => api.lacksName(n, lang)).slice(0, 30);
  if (known.length) await api.fetchNamesBatch(known, lang).catch(() => {});
  for (const n of lacking.filter((x) => !api.peek("inat", x)).slice(0, 15)) { // o iNaturalist limita as consultas por minuto
    try { await api.fetchInat(n, lang); } catch { break; }
  }
}

const RANK_NAMES = { kingdom: "Reino", phylum: "Filo", class: "Classe", order: "Ordem", family: "Família", genus: "Gênero", species: "Espécie" };
const textOf = (html) => new DOMParser().parseFromString(html || "", "text/html").body.textContent.replace(/\s+/g, " ").trim();
/** Classificação em cada fonte, do reino à espécie: [{ rank, title, ncbi, salve, iucn, differs }] */
export function taxonomyOf(sci) {
  const ncbi = api.peek("ncbi", sci), ficha = api.peek("salveFicha", sci), iucn = api.peek("iucn", sci), details = api.peek("iucnDetails", sci);
  const tree = Object.fromEntries((ficha?.taxonomicClassification?.tree || []).map((x) => [x.name, textOf(x.value)]));
  const title = (v) => v && v[0].toUpperCase() + v.slice(1).toLowerCase(); // a IUCN escreve em maiúsculas
  const rows = Object.entries(RANK_NAMES).map(([rank, name]) => {
    const row = {
      rank, title: name,
      ncbi: (ncbi?.id && (rank === "species" ? ncbi.name : ncbi[rank])) || "",
      salve: tree[name] || (rank === "species" && api.peek("salve", sci)?.name) || "",
      iucn: (rank === "species" ? iucn?.name : title(details?.taxonomy?.[rank]) || (rank === "genus" && iucn?.name?.split(" ")[0])) || "",
    };
    // Metazoa (NCBI) e Animalia são o mesmo reino.
    const names = new Set([row.ncbi, row.salve, row.iucn].filter(Boolean).map((v) => (v === "Metazoa" ? "Animalia" : v)));
    return { ...row, differs: names.size > 1 };
  });
  const salveAuthor = textOf(ficha?.header?.cientificName).replace(tree["Espécie"] || api.peek("salve", sci)?.name || "", "").trim();
  if (salveAuthor || details?.authority) rows.push({ rank: "authority", title: "Autoria do nome", ncbi: "", salve: salveAuthor, iucn: details?.authority || "", differs: false });
  return rows;
}
