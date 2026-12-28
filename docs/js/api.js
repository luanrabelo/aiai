import { iucnEndpoints } from "./config.js";
import { getLang } from "./i18n.js";
import { pointsFrom } from "./points.js";

const INAT = "https://api.inaturalist.org/v1";
const SALVE = "https://salve.icmbio.gov.br/salve-api/public";
const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const WEEK = 7 * 24 * 3600 * 1000;

/** O BirdNET também detecta ruídos (Engine, Siren…), que não são binômios. */
export const isSpecies = (name) => /^[A-Z][a-z-]+ [a-z-]+$/.test(name);

// ---------- Memória: respostas ficam no navegador por uma semana ----------

const PREFIX = "webird4:";
const memory = new Map();
const keyOf = (source, name) => `${PREFIX}${source}:${name}`;

try { // limpa respostas de versões anteriores da página
  for (const k of Object.keys(localStorage)) if (k.startsWith("webird") && !k.startsWith(PREFIX) && !k.startsWith("webird:")) localStorage.removeItem(k);
} catch {}

export function peek(source, name) {
  const key = keyOf(source, name);
  if (!memory.has(key)) {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      // "Sem ficha" no SALVE é perguntado de novo a cada visita: pode ter sido uma falha momentânea.
      if (saved && Date.now() - saved.at < WEEK && (source !== "salve" || saved.value.found)) memory.set(key, saved.value);
    } catch {}
  }
  return memory.get(key);
}

function save(source, name, value, persist = true) {
  const key = keyOf(source, name);
  memory.set(key, value);
  if (persist) try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), value })); } catch {}
  return value;
}

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(40000) });
  if (res.ok) return res.json();
  const error = new Error(`HTTP ${res.status}`);
  if (res.status === 429) error.retryAfter = (await res.json().catch(() => ({}))).retryAfter || 60;
  throw error;
}

// ---------- iNaturalist: nome comum e fotos ----------

const licensed = (p) => p && p.license_code && (p.medium_url || p.url);

/** O nome comum muda com o idioma; o resto do registro, não. */
const withName = (saved, t, lang) => ({ id: t.id, names: { ...saved?.names, [lang]: t.preferred_common_name || null } });
export const commonOf = (name, lang = getLang()) => peek("inat", name)?.names?.[lang] || null;
export const lacksName = (name, lang) => { const r = peek("inat", name); return Boolean(r?.id) && !((typeof lang === "string" ? lang : getLang()) in r.names); };
const inatLocale = (lang) => (lang === "pt" ? "pt-BR" : lang);

export async function fetchInat(name, lang = getLang()) { // o da pergunta: pode mudar antes de a resposta chegar
  const { results } = await getJson(`${INAT}/taxa?q=${encodeURIComponent(name)}&rank=species&per_page=10&locale=${inatLocale(lang)}`);
  const t = results.find((r) => r.name === name) || results.find((r) => r.matched_term === name);
  return save("inat", name, t ? withName(null, t, lang) : { id: null });
}
const taxaByName = async (names, lang = getLang()) => {
  const known = names.filter((n) => peek("inat", n)?.id);
  const results = known.length ? (await getJson(`${INAT}/taxa/${known.map((n) => peek("inat", n).id).join(",")}?locale=${inatLocale(lang)}`)).results : [];
  for (const n of known) save("inat", n, withName(peek("inat", n), results.find((r) => r.id === peek("inat", n).id) || { id: peek("inat", n).id }, lang));
  return results;
};
/** Nomes no idioma escolhido, até 30 espécies já conhecidas por consulta. */
export const fetchNamesBatch = async (names, lang) => { await taxaByName(names, lang); };

/** "(c) Fulano, some rights reserved (CC BY-NC), uploaded by…" vira autor e licença. */
function creditOf(p) {
  const full = p.attribution || "";
  const author = full.replace(/^\(c\)\s*/i, "").split(/,\s*(?:some|no|all) rights reserved/i)[0].trim();
  return { author: author || null, license: p.license_code === "cc0" ? "CC0" : p.license_code.toUpperCase().replace("CC-", "CC "), credit: full };
}

/** Até 30 táxons por consulta. Sem licença aberta = direitos reservados: não exibimos. */
export async function fetchPhotosBatch(names) {
  const results = await taxaByName(names);
  for (const name of names) {
    const taxon = results.find((r) => r.id === peek("inat", name)?.id);
    save("photos", name, (taxon?.taxon_photos || []).map((p) => p.photo).filter(licensed).map((p) => ({
      src: p.medium_url || p.url.replace("square", "medium"),
      thumb: p.square_url || p.url,
      ...creditOf(p),
      page: `https://www.inaturalist.org/photos/${p.id}`,
    })));
  }
}

// ---------- IUCN: sempre pela API oficial, através do proxy que guarda a key ----------

export async function findIucnProxy() {
  for (const url of iucnEndpoints) {
    try {
      if ((await getJson(`${url}?ping`)).ready) return url;
    } catch {}
  }
  return null;
}

export async function fetchIucn(endpoint, name) {
  const ask = (n) => getJson(`${endpoint}?name=${encodeURIComponent(n)}`);
  let r = await ask(name);
  const accepted = peek("ncbi", name)?.name;
  if (!r.found && accepted && accepted !== name && isSpecies(accepted)) r = await ask(accepted);
  const { details, calls, ...core } = r;
  // Os textos são longos: ficam só na memória para não lotar o navegador.
  if (details) save("iucnDetails", name, details, false);
  if (details) {
    core.threats = details.threats;
    core.actions = details.actions;
    core.inPlace = details.inPlace || [];
  }
  // Proxy antigo não manda os códigos: não guarda, para completar quando ele for atualizado.
  save("iucn", name, core, !details || Boolean(details.inPlace));
  return calls;
}

// ---------- SALVE ----------

const plain = (html) => {
  const doc = new DOMParser().parseFromString(html || "", "text/html");
  return (doc.querySelector("i") || doc.body).textContent.trim();
};
const list = (text) => (text || "").split(",").map((s) => s.trim()).filter(Boolean);

async function searchSalve(query) {
  const json = await getJson(`${SALVE}/search?q=${encodeURIComponent(query)}&paginationPageSize=100`);
  if (json.status !== 200) throw new Error(`SALVE respondeu ${json.status}`);
  return (json.data || []).filter((r) => !r.st_excluida).map((r) => ({
    found: true,
    id: r.id_ficha_publicada || r.id_ficha,
    name: plain(r.nm_cientifico),
    former: plain(r.nm_cientifico_anterior),
    common: (r.no_comum || "").split(/[,;]/)[0].trim(),
    level: r.co_nivel_taxonomico,
    category: r.cd_categoria_final || null,
    criteria: r.ds_criterio_aval_iucn_final || null,
    period: r.de_periodo_avaliacao || null,
    biomes: list(r.no_bioma),
    states: list(r.sg_estado),
    doi: r.ds_doi || null,
  }));
}

/** Vários nomes por consulta, separados por vírgula. */
export async function fetchSalveBatch(names) {
  let rows = await searchSalve(names.join(","));
  if (!rows.length) { // o SALVE às vezes responde vazio: confirma antes de concluir que não há ficha
    await new Promise((r) => setTimeout(r, 1500));
    rows = await searchSalve(names.join(","));
  }
  for (const name of names) {
    save("salve", name, rows.find((r) => r.name === name) || rows.find((r) => r.former === name) || { found: false });
  }
}

/** Busca individual: encontra fichas em que o nome só aparece como sinônimo. */
export async function fetchSalveSynonym(name) {
  const row = (await searchSalve(name)).find((r) => r.level === "ESPECIE");
  return save("salve", name, row || { found: false, checked: true });
}

const section = async (id, name, again = 2) => {
  const json = await getJson(`${SALVE}/fichaHtml?idFicha=${encodeURIComponent(id)}&section=${name}`);
  if (json.status !== 200) throw Object.assign(new Error(`SALVE respondeu ${json.status}: ${json.msg}`), { badId: /id da ficha/i.test(json.msg) });
  const data = Array.isArray(json.data) ? {} : json.data || {};
  // Só as referências têm tabela em objeto. Em outra seção é resposta trocada do SALVE: pergunta de novo.
  if (name !== "bibliographicReferences" && data.table && !Array.isArray(data.table)) {
    if (!again) throw new Error("Resposta inesperada do SALVE");
    await new Promise((r) => setTimeout(r, 600));
    return section(id, name, again - 1);
  }
  return data;
};
const SALVE_TRENDS = [[/declin|diminu|decresc/i, "Decreasing"], [/est[áa]vel/i, "Stable"], [/aument|cresc/i, "Increasing"], [/desconhec/i, "Unknown"]];

/** O que as listas mostram da ficha: tendência, ameaças e ações. */
function saveSalveInfo(name, { population, threats, conservation }) {
  save("salveInfo", name, {
    trend: SALVE_TRENDS.find(([re]) => re.test(population.populationTrend || ""))?.[1] || null,
    threats: (threats.table || []).map((t) => t.type?.description).filter(Boolean),
    actions: (conservation.conservationActionsTable || []).map((a) => ({ name: a.name, situation: a.situation || "" })),
  });
}
/** O SALVE troca os códigos das fichas de tempos em tempos: se o guardado não vale mais, busca o novo e repete. */
const renewing = {};
async function withFicha(name, read) {
  const { id } = peek("salve", name);
  try {
    return await read(id);
  } catch (e) {
    if (!e.badId) throw e;
    if (peek("salve", name).id === id) await (renewing[name] ??= renew(name).finally(() => { delete renewing[name]; }));
    return read(peek("salve", name).id);
  }
}
async function renew(name) {
  const saved = peek("salve", name), row = (await searchSalve(saved.name)).find((r) => r.name === saved.name);
  if (!row) throw new Error("SALVE não devolveu a ficha");
  save("salve", name, row);
}
const readSections = async (id, names) => Object.fromEntries(await Promise.all(names.map(async (n) => [n, await section(id, n)])));

export async function fetchSalveInfo(name) {
  saveSalveInfo(name, await withFicha(name, (id) => readSections(id, ["population", "threats", "conservation"])));
}
/** Pontos do mapa oficial: { records, historic }, ou { none: true } quando não há mapa legível. Só na memória. */
export async function fetchSalvePoints(name) {
  const map = (peek("salveFicha", name)?.distribution || await withFicha(name, (id) => section(id, "distribution"))).distributionMap;
  save("salvePoints", name, (map?.image && await pointsFrom(map.image)) || { none: true }, false);
}
/** Ficha inteira, para o modal. É longa: fica só na memória. */
export async function fetchSalveFicha(name) {
  const first = await withFicha(name, (id) => readSections(id, ["header", "distribution", "population", "threats", "conservation"]));
  const rest = await withFicha(name, (id) => readSections(id, ["naturalHistory", "uses", "research", "taxonomicClassification", "bibliographicReferences"]));
  saveSalveInfo(name, first);
  save("salveFicha", name, { ...first, ...rest }, false);
}

// ---------- NCBI: taxonomia ----------

const RANKS = ["kingdom", "phylum", "class", "order", "family", "genus"];

async function eutils(tool, params) {
  const res = await fetch(`${EUTILS}/${tool}.fcgi`, {
    method: "POST", body: new URLSearchParams({ db: "taxonomy", ...params }), signal: AbortSignal.timeout(40000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

/** Linhagem de até 100 espécies por vez; reconhece sinônimos registrados no NCBI. */
export async function fetchNcbiBatch(names) {
  const search = await (await eutils("esearch", {
    retmode: "json", retmax: 500, term: names.map((n) => `"${n}"[All Names]`).join(" OR "),
  })).json();
  const ids = search.esearchresult?.idlist;
  if (!ids) throw new Error("Resposta inesperada do NCBI");
  const found = new Map();
  if (ids.length) {
    await new Promise((r) => setTimeout(r, 400)); // o NCBI aceita até 3 consultas por segundo
    const xml = new DOMParser().parseFromString(await (await eutils("efetch", { retmode: "xml", id: ids.join(",") })).text(), "text/xml");
    if (xml.querySelector("parsererror")) throw new Error("XML inválido do NCBI");
    const text = (el, tag) => [...el.children].find((c) => c.tagName === tag)?.textContent;
    for (const t of xml.documentElement.children) {
      if (t.tagName !== "Taxon") continue;
      const taxon = { id: text(t, "TaxId"), name: text(t, "ScientificName") };
      for (const l of t.querySelectorAll("LineageEx > Taxon")) {
        if (RANKS.includes(text(l, "Rank"))) taxon[text(l, "Rank")] = text(l, "ScientificName");
      }
      const others = [...t.querySelectorAll("OtherNames > *")].map((o) => text(o, "DispName") || o.textContent.trim());
      for (const n of names) {
        if (taxon.name === n || (!found.has(n) && others.some((o) => o === n || o.startsWith(`${n} `)))) found.set(n, taxon);
      }
    }
  }
  for (const n of names) save("ncbi", n, found.get(n) || { id: null });
}

/** Troca as respostas em memória pelas do exemplo, ou por nenhuma (dados do usuário). */
export function useSnapshot(snapshot = {}) {
  memory.clear();
  for (const [key, value] of Object.entries(snapshot)) memory.set(key, value);
}
