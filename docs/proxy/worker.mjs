// Proxy da IUCN Red List (Cloudflare Worker).
// A key vem do segredo IUCN_API_KEY e nunca é enviada ao navegador.
// Só atende GET /api/iucn?name=Genero epiteto, para não virar um proxy aberto.

const IUCN = "https://api.iucnredlist.org/api/v4";
const NAME = /^([A-Z][a-z-]{1,40}) ([a-z-]{2,40})$/;
const MONTH = 30 * 24 * 3600;

class UpstreamError extends Error {
  constructor(status, retryAfter) {
    super(`IUCN respondeu ${status}`);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/** Cache da Cloudflare; o servidor local passa o seu em env.STORE. */
const edgeStore = {
  async get(path) {
    const hit = await globalThis.caches?.default.match(`${IUCN}${path}`);
    return hit && hit.json();
  },
  async put(path, value) {
    await globalThis.caches?.default.put(`${IUCN}${path}`,
      new Response(JSON.stringify(value), { headers: { "Cache-Control": `max-age=${MONTH}` } }));
  },
};

/** Consulta a IUCN uma vez por mês para cada endereço. 404 vira { missing: true }. */
async function upstream(path, env, usage) {
  const store = env.STORE || edgeStore;
  const saved = await store.get(path);
  if (saved) return saved;
  usage.calls++;
  const res = await fetch(`${IUCN}${path}`, {
    headers: { Authorization: `Bearer ${env.IUCN_API_KEY}`, Accept: "application/json" },
  });
  if (!res.ok && res.status !== 404) throw new UpstreamError(res.status, res.headers.get("Retry-After"));
  const value = res.ok ? await res.json() : { missing: true };
  await store.put(path, value);
  return value;
}

const label = (x) => x?.description?.en || null;
/** Classificações com o código, que a página usa para traduzir. */
const coded = (list, extra = () => ({})) => {
  const seen = new Map();
  for (const x of list || []) if (x.code != null && !seen.has(x.code)) seen.set(x.code, { code: x.code, name: label(x), ...extra(x) });
  return [...seen.values()];
};
const SUPPLEMENTARY = ["movement_patterns", "congregatory", "estimated_extent_of_occurence", "estimated_area_of_occupancy", "number_of_locations",
  "no_of_subpopulations", "no_of_individuals_in_largest_subpopulation", "population_severely_fragmented", "population_continuing_decline", "extreme_fluctuations",
  "past_reduction_or_increase", "past_percent_change", "ongoing_reduction_or_increase", "ongoing_percent_change", "future_reduction_or_increase", "future_percent_change"];

async function species(genus, epithet, env, usage) {
  const data = await upstream(`/taxa/scientific_name?genus_name=${genus}&species_name=${epithet}`, env, usage);
  const current = (data.assessments || []).find((a) => a.latest && a.scopes?.some((s) => s.code === "1"));
  if (!current) return { found: false };
  const a = await upstream(`/assessment/${current.assessment_id}`, env, usage);
  const extra = a.supplementary_info || {}, docs = a.documentation || {};
  return {
    found: true,
    name: data.taxon?.scientific_name,
    category: current.red_list_category_code,
    criteria: current.criteria || null,
    year: current.year_published,
    url: current.url,
    trend: label(a.population_trend),
    details: {
      citation: a.citation || null,
      populationSize: extra.population_size || null,
      generationLength: extra.generational_length || null,
      elevation: [extra.lower_elevation_limit ?? null, extra.upper_elevation_limit ?? null],
      assessed: a.assessment_date || null,
      extra: Object.fromEntries(SUPPLEMENTARY.filter((k) => extra[k] != null).map((k) => [k, extra[k]])),
      realms: coded(a.biogeographical_realms),
      systems: coded(a.systems),
      habitats: coded(a.habitats, (x) => ({ suitability: x.suitability, major: x.majorImportance === "Yes" })),
      threats: coded(a.threats, (x) => ({ timing: x.timing, score: x.score })),
      stresses: coded(a.stresses),
      actions: coded(a.conservation_actions),
      researches: coded(a.researches),
      inPlace: (extra.conservation_actions_in_place || []).flatMap((g) => g.actions).filter((x) => /^Yes/.test(x.value)).map((x) => x.name),
      uses: coded(a.use_and_trade),
      authority: a.taxon?.authority || null,
      taxonomy: Object.fromEntries(["kingdom", "phylum", "class", "order", "family", "genus"].map((r) => [r, a.taxon?.[`${r}_name`] || null])),
      synonyms: [...new Set((a.taxon?.synonyms || []).map((s) => s.name).filter(Boolean))],
      credits: (a.credits || []).map((c) => ({ type: c.credit_type_name, name: c.full })),
      history: (data.assessments || []).filter((x) => x.scopes?.some((s) => s.code === "1")).map((x) => ({ year: x.year_published, category: x.red_list_category_code, url: x.url })),
      references: (a.references || []).map((r) => r.citation).filter(Boolean),
      countries: (a.locations || []).map((l) => ({
        code: l.code, name: label(l), origin: l.origin, presence: l.presence, seasonality: l.seasonality,
      })),
      texts: {
        rationale: docs.rationale, range: docs.range, population: docs.population, habitats: docs.habitats,
        threats: docs.threats, measures: docs.measures, use: docs.use_trade,
        trend: docs.trend_justification, taxonomy: docs.taxonomic_notes, identification: extra.identification_information,
      },
    },
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    const url = new URL(request.url);
    const headers = { "Content-Type": "application/json; charset=utf-8", Vary: "Origin" };
    const reply = (status, body, extra) =>
      new Response(JSON.stringify(body), { status, headers: { ...headers, ...extra } });

    // Navegadores omitem Origin em GET da mesma origem (servidor local).
    if (env.LOCAL !== "1" && !allowed.includes(origin)) return reply(403, { error: "Origem não autorizada" });
    if (origin && allowed.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "GET") return reply(405, { error: "Método não permitido" });
    if (url.pathname !== "/api/iucn") return reply(404, { error: "Rota inexistente" });

    // Diz se o proxy está pronto sem gastar uma consulta da IUCN.
    if (url.searchParams.has("ping")) return reply(200, { ready: Boolean(env.IUCN_API_KEY) });

    const match = NAME.exec(url.searchParams.get("name") || "");
    if (!match) return reply(400, { error: "Nome científico inválido" });
    if (!env.IUCN_API_KEY) return reply(500, { error: "IUCN_API_KEY não configurada" });

    try {
      // `calls` diz à página quantas consultas a IUCN recebeu, para ela dosar o ritmo.
      const usage = { calls: 0 };
      const found = await species(match[1], match[2], env, usage);
      return reply(200, { ...found, calls: usage.calls }, { "Cache-Control": "no-cache" });
    } catch (e) {
      if (e instanceof UpstreamError && e.status === 429) {
        const wait = Number(e.retryAfter) || 60;
        return reply(429, { error: e.message, retryAfter: wait }, { "Retry-After": String(wait) });
      }
      return reply(502, { error: e instanceof UpstreamError ? e.message : "IUCN inacessível" });
    }
  },
};
