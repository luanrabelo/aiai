// Ficha da espécie: coluna da direita (resumo) e modal (tudo).
import { getLang, locale, tr } from "./i18n.js";
import { h, category, categoryName, SOURCES, TRENDS, colorOf, shade, num, plural, pct, hh, baseName, recordedAt, seconds, skeleton, link, textButton } from "./util.js";
import * as api from "./api.js";
import { codeOf, commonName, fichaFailed, need, retry, stateOf, taxonOf, taxonomyOf, trendOf } from "./sources.js";
import { impact, inPlace, term, terms, value } from "./terms.js";
import { biomesMap, countPoints, drawable, newArea, pointsLegend, stateName, statesMap, worldMap } from "./maps.js";

// ---------- Blocos que se redesenham quando o dado chega ----------

const live = new Set();
function block(cls, sci, sources, draw) {
  const el = h("div", { class: cls });
  let last;
  const base = { iucnDetails: "iucn", salveFicha: "salve", salvePoints: "salve" };
  const item = { el, sci, paint() {
    const now = [...sources.flatMap((s) => [api.peek(s, sci), stateOf(base[s] || s)]), fichaFailed.has(sci)];
    if (last && now.every((x, i) => x === last[i])) return;
    last = now;
    el.replaceChildren(...[draw()].flat(Infinity).filter(Boolean));
  } };
  item.paint();
  live.add(item);
  return el;
}
export function repaint(names) {
  for (const item of live) {
    if (!item.el.isConnected) live.delete(item);
    else if (!names.length || names.includes(item.sci)) item.paint();
  }
}

// ---------- Peças pequenas ----------

const PROBLEM = {
  offline: "Proxy da IUCN não encontrado",
  failed: "Falha na consulta",
  paused: "A IUCN pediu uma pausa; continua sozinho em instantes",
  loading: "Consultando…",
};

export function badge(source, sci, size = "size-7 text-[11px]") {
  if (!api.isSpecies(sci)) return h("span");
  const code = codeOf(source, sci), state = stateOf(source);
  if (!code) {
    const waiting = state === "loading" || state === "paused";
    return h("span", { class: `block rounded-full bg-skeleton ${size} ${waiting ? "animate-pulse" : ""}`, "data-tip": `${SOURCES[source]}: ${tr(PROBLEM[state])}` });
  }
  return h("span", { class: `grid shrink-0 place-items-center rounded-full font-bold ${size} ${colorOf(code)}`, "data-tip": `${SOURCES[source]}: ${category(code)}` }, code === "none" ? "–" : code);
}

/** Seta da tendência populacional segundo o SALVE ou a IUCN. */
export function trend(source, sci, withText) {
  if (!api.isSpecies(sci)) return h("span");
  const code = codeOf(source, sci), info = source === "salve" ? "salveInfo" : "iucn";
  if (code === "none") return h("span", {}, withText && "–");
  if (!code || !api.peek(info, sci)) return ["failed", "offline"].includes(stateOf(info)) ? h("span", { class: "text-muted" }, "–") : skeleton(withText ? "h-5 w-28" : "mx-auto h-4 w-4");
  const t = TRENDS[trendOf(source, sci)];
  if (!t) return h("span", { class: "text-muted", "data-tip": `${SOURCES[source]}: ${tr("tendência não informada")}` }, withText ? tr("Não informada") : "–");
  return h("span", { class: `font-bold ${t.class}`, "data-tip": withText ? null : `${SOURCES[source]}, ${tr("Tendência populacional").toLowerCase()}: ${tr(t.text).toLowerCase()}`, "aria-label": tr(t.text) },
    h("span", { class: "text-lg leading-none" }, t.icon), withText && ` ${tr(t.text)}`);
}

const heading = (text, note) => h("h3", { class: "mb-2 text-base font-bold" }, tr(text), note && h("span", { class: "ml-2 text-xs font-normal text-muted" }, tr(note)));
const facts = (entries, cls = "grid grid-cols-2 gap-x-4 gap-y-1.5") => h("dl", { class: `${cls} text-sm` },
  entries.filter(([, v]) => v).map(([k, v]) => h("div", { class: "min-w-0" }, h("dt", { class: "text-xs text-muted" }, tr(k)), h("dd", { class: "break-words" }, v))));

// ---------- Fotos ----------

/** Foto redonda das listas: aparece com transição suave. */
export function roundPhoto(sci) {
  const el = h("span", { class: "relative block size-16 shrink-0 overflow-hidden rounded-full bg-faint" });
  let photos;
  const show = (src) => {
    const img = h("img", { alt: "", class: "absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-500" });
    img.onload = () => {
      if (!el.isConnected && el.childElementCount) return;
      el.append(img);
      requestAnimationFrame(() => requestAnimationFrame(() => img.classList.remove("opacity-0")));
      setTimeout(() => { while (el.firstChild && el.firstChild !== img && el.contains(img)) el.firstChild.remove(); }, 600);
    };
    img.src = src;
  };
  const paint = () => {
    if (photos) return;
    photos = api.peek("photos", sci);
    if (!photos) {
      if (api.isSpecies(sci) && !el.childElementCount) el.append(skeleton("size-full !rounded-full"));
    } else if (photos.length) show(photos[0].thumb);
    else el.replaceChildren();
  };
  paint();
  return { el, paint };
}

/** Uma ou duas fileiras de miniaturas, sempre preenchendo a largura toda. */
function thumbRows(thumbs) {
  const split = thumbs.length > 7 ? Math.ceil(thumbs.length / 2) : thumbs.length;
  return [thumbs.slice(0, split), thumbs.slice(split)].filter((r) => r.length).map((r) => h("div", { class: "mt-0.5 flex h-11 gap-0.5" }, r));
}
/** `fill`: ocupa a altura do bloco em volta (modal). */
function carousel(sci, height, fill) {
  return block(fill ? "h-full" : "", sci, ["photos"], () => {
    const photos = api.peek("photos", sci), frame = `relative overflow-hidden bg-faint ${height}`;
    if (!photos) return h("div", { class: "flex h-full flex-col" }, h("div", { class: frame }, skeleton("size-full !rounded-none")), h("div", { class: "mt-0.5 flex gap-0.5" }, Array.from({ length: 6 }, () => skeleton("h-11 flex-1 !rounded-none"))));
    if (!photos.length) return h("p", { class: "grid h-full place-items-center bg-faint p-4 text-sm text-muted" }, tr("O iNaturalist não tem fotos com licença aberta para esta espécie."));
    let current = 0;
    const img = h("img", { class: "absolute inset-0 size-full object-cover" });
    const credit = h("a", { target: "_blank", rel: "noopener", class: "absolute inset-x-0 bottom-0 flex gap-1.5 bg-black/65 px-2.5 py-1 text-xs text-white hover:underline", "data-credit": "" });
    const thumbs = photos.map((p, i) => h("button", { type: "button", class: "relative min-w-0 flex-1 overflow-hidden opacity-60 hover:opacity-100 aria-[current=true]:opacity-100 after:pointer-events-none after:absolute after:inset-0 aria-[current=true]:after:ring-[3px] aria-[current=true]:after:ring-inset aria-[current=true]:after:ring-blue", "aria-label": tr("Foto {a} de {b}", { a: i + 1, b: photos.length }), onmouseenter: () => go(i), onclick: () => go(i) },
      h("img", { src: p.thumb, alt: "", class: "size-full object-cover" })));
    const go = (i) => {
      current = (i + photos.length) % photos.length;
      const p = photos[current];
      img.src = p.src;
      img.alt = `${sci}, ${tr("Foto {a} de {b}", { a: current + 1, b: photos.length })}`;
      credit.href = p.page;
      credit.replaceChildren(h("span", { class: "truncate" }, `${tr("Foto")}: ${p.author || tr("Autor não informado")}`), h("span", { class: "shrink-0" }, `· ${p.license}`));
      credit.setAttribute("data-tip", p.credit);
      thumbs.forEach((b, j) => b.setAttribute("aria-current", String(j === current)));
    };
    go(0);
    const arrow = (side, label, step, text) => h("button", { type: "button", "aria-label": label, class: `absolute top-1/2 h-10 w-9 -translate-y-1/2 bg-white text-2xl leading-none ${side}`, onclick: () => go(current + step) }, text);
    const box = h("div", { "data-carousel": sci, class: "flex h-full flex-col" }, h("div", { class: frame }, img, credit,
      photos.length > 1 && [arrow("left-0", tr("Foto anterior"), -1, "‹"), arrow("right-0", tr("Próxima foto"), 1, "›")]),
      photos.length > 1 && thumbRows(thumbs));
    return box;
  });
}

// ---------- Conservação ----------

function statusCard(source, sci) {
  const r = api.peek(source, sci), code = codeOf(source, sci), state = stateOf(source);
  const title = h("h4", { class: "text-sm font-bold" }, `${SOURCES[source]} (${tr(source === "salve" ? tr("Brasil") : tr("global"))})`);
  if (!code) {
    return h("section", { class: "min-w-0" }, title, state === "loading" || state === "paused"
      ? [h("div", { class: "my-2 flex items-center gap-2", "data-tip": tr(PROBLEM[state]) }, skeleton("size-9 !rounded-full"), skeleton("h-4 w-24")), skeleton("h-3 w-20")]
      : h("p", { class: "mt-1 text-sm text-muted" }, `${tr(PROBLEM[state])}. `, textButton(tr("Tentar de novo"), () => retry(source))));
  }
  const url = source === "salve" ? r.doi && `https://doi.org/${r.doi}` : r.url || `https://www.iucnredlist.org/search?query=${encodeURIComponent(sci)}`;
  const text = code === "none" ? (source === "salve" ? tr("Sem ficha: pode não ocorrer no Brasil") : tr("Sem avaliação com este nome")) : category(code);
  return h("section", { class: "min-w-0" }, title,
    h("div", { class: "my-2 flex items-center gap-2 font-semibold leading-tight" }, badge(source, sci, "size-9 text-sm"), text),
    r.found && facts([[tr("Listada como"), r.name !== sci && r.name], [source === "salve" ? tr("Avaliação") : tr("Publicação"), r.period || r.year], [tr("Critérios"), r.criteria]], "grid gap-1"),
    r.found && h("div", { class: "mt-1 text-sm" }, h("p", { class: "text-xs text-muted" }, tr("Tendência populacional")), trend(source, sci, true)),
    url && h("p", { class: "mt-1.5 text-sm" }, link(url, source === "salve" ? tr("Ficha do ICMBio") : tr("Página na Red List"))));
}
const statuses = (sci) => block("grid grid-cols-2 gap-4", sci, ["salve", "salveInfo", "iucn"], () => [statusCard("salve", sci), statusCard("iucn", sci)]);

const brazilMaps = (sci) => block("", sci, ["salve", "salvePoints"], () => {
  const r = api.peek("salve", sci), points = api.peek("salvePoints", sci);
  const title = heading(tr("Distribuição no Brasil"), "SALVE/ICMBio");
  if (!r) return stateOf("salve") === "failed" ? [title, h("p", { class: "text-sm text-muted" }, `${tr("Falha na consulta")}.`)]
    : [title, h("div", { class: "grid grid-cols-2 gap-4" }, skeleton("aspect-square w-full"), skeleton("aspect-square w-full"))];
  if (!r.found) return [title, h("p", { class: "text-sm text-muted" }, tr("Sem ficha no SALVE com este nome."))];
  return [title, h("div", { class: "grid grid-cols-2 gap-4" }, biomesMap(r.biomes, false, points), statesMap(r.states, false, points)), pointsLegend(points)];
});

// ---------- Taxonomia, horários e detecções ----------

/** Classificação lado a lado nas três fontes; em negrito, onde elas divergem. */
const lineages = (sci) => block("", sci, ["ncbi", "salve", "salveFicha", "iucn", "iucnDetails"], () => {
  const rows = taxonomyOf(sci), t = api.peek("ncbi", sci), some = rows.some((r) => r.differs);
  const waiting = { ncbi: !t && stateOf("ncbi") === "loading", salve: !api.peek("salve", sci) || (api.peek("salve", sci).found && !api.peek("salveFicha", sci) && !fichaFailed.has(sci)), iucn: !api.peek("iucn", sci) && stateOf("iucn") === "loading" };
  return [heading(tr("Taxonomia")), h("table", { class: "taxonomy" },
    h("thead", {}, h("tr", {}, h("td", {}), ["NCBI", "SALVE", "IUCN"].map((x) => h("th", { scope: "col" }, x)))),
    h("tbody", {}, rows.map((r) => h("tr", { class: r.differs ? "differs" : "" }, h("th", { scope: "row" }, tr(r.title)),
      ["ncbi", "salve", "iucn"].map((k) => h("td", { class: ["genus", "species"].includes(r.rank) ? "italic" : "" }, r[k] || (waiting[k] ? skeleton("h-3 w-16") : "–"))))))),
    some && h("p", { class: "mt-1.5 text-xs text-muted" }, tr("Em destaque, os níveis em que as fontes divergem.")),
    t?.id && h("p", { class: "mt-1.5 text-sm" }, link(`https://www.ncbi.nlm.nih.gov/Taxonomy/Browser/wwwtax.cgi?id=${t.id}`, `NCBI TaxID ${t.id}`))];
});

/** Mapas com escolha de biomas e estados: valem os pontos dentro do que estiver marcado. */
function areaMaps(s, points, area) {
  const maps = h("div", { class: "area-maps" }), panel = h("div", { class: "area-panel" }), count = h("p", { class: "text-sm font-semibold", "aria-live": "polite" });
  const toggle = (kind, name) => { if (!area[kind].delete(name)) area[kind].add(name); draw(); };
  const group = (kind, title, names, by) => names.length > 0 && h("fieldset", {}, h("legend", {}, tr(title)),
    h("div", { class: kind }, names.map((n) => h("label", { "data-tip": kind === "states" ? stateName(n) : null }, h("input", { type: "checkbox", checked: area[kind].has(n), "data-area": n, onchange: () => { toggle(kind, n); } }),
      h("span", { class: "min-w-0 flex-1" }, tr(n)), by && h("span", { class: "text-xs text-muted" }, num(by[kind][n] || 0))))));
  async function draw() {
    const [by, biomes, states] = await Promise.all([countPoints(points, area), drawable("biomes", s.biomes), drawable("states", s.states)]).catch(() => [null, [], []]);
    const focus = panel.contains(document.activeElement) && document.activeElement.dataset.area, any = area.biomes.size + area.states.size > 0;
    count.textContent = !by ? "" : any ? tr("{a} de {b} registros na área escolhida", { a: num(by.shown), b: num(by.total) }) : plural(by.total, "registro", "registros");
    panel.replaceChildren(...[h("p", { class: "text-xs text-muted" }, tr("Marque para ver só essas áreas, ou clique no mapa. O relatório PDF segue esta escolha.")), count,
      any && h("button", { type: "button", class: "area-clear", onclick: () => { area.biomes.clear(); area.states.clear(); draw(); } }, tr("Mostrar tudo")),
      group("biomes", "Biomas", biomes, by), group("states", "Estados", states, by)].filter(Boolean));
    if (focus) panel.querySelector(`[data-area="${focus}"]`)?.focus();
    maps.replaceChildren(biomesMap(s.biomes, true, points, area, toggle), statesMap(s.states, true, points, area, toggle));
  }
  draw();
  return h("div", { class: "area" }, panel, h("div", { class: "flex min-h-0 min-w-0 flex-col" }, maps, pointsLegend(points)));
}

function hours(s) {
  if (!s.hours.some(Boolean)) return null;
  const peak = Math.max(...s.hours);
  return h("section", {}, heading(tr("Horas do dia")),
    h("div", { class: "grid grid-cols-[repeat(24,1fr)] gap-0.5" },
      s.hours.map((n, i) => h("span", { class: "h-6 bg-faint", style: n ? `background:${shade(n, peak)}` : null, "data-tip": n ? `${hh(i)}: ${plural(n, "áudio", "áudios")}` : null })),
      [0, 6, 12, 18].map((i) => h("span", { class: "text-xs text-muted", style: `grid-column:${i + 1} / span 6` }, hh(i)))));
}

/** Posição de cada detecção dentro da gravação. */
export const minuteTrack = (hits, end, cls = "") => h("span", { class: `relative block h-2.5 overflow-hidden bg-faint ${cls}` }, hits.filter((d) => Number.isFinite(d.start)).map((d) =>
  h("span", { class: "absolute inset-y-0 min-w-0.5 bg-blue opacity-75", style: `left:${(d.start / end) * 100}%;width:${(((d.end - d.start) || 0) / end) * 100}%`, "data-tip": tr("{a} a {b}, Confidence {c}", { a: seconds(d.start), b: seconds(d.end), c: pct(d.conf) }) })));

function where(s, files, end, cls = "") {
  const found = files.map((f) => ({ file: f.file, hit: f.species.find((x) => x.sci === s.sci) })).filter((f) => f.hit).sort((a, b) => b.hit.max - a.hit.max);
  return h("section", {}, heading(tr("Detectada em {n}", { n: plural(found.length, "áudio", "áudios") })),
    h("ol", { class: cls }, found.map(({ file, hit }) => {
      const at = recordedAt(file);
      return h("li", { class: "grid break-inside-avoid grid-cols-[minmax(84px,auto)_minmax(0,1fr)_36px] items-center gap-2.5 py-0.5" },
        h("span", { class: "break-all", "data-tip": file }, at ? `${at.label} ${at.time}` : baseName(file)), minuteTrack(hit.hits, end), h("span", { class: "text-right font-semibold" }, pct(hit.max)));
    })));
}

const names = (s, titleClass, id) => block("", s.sci, ["inat", "ncbi"], () => {
  const t = taxonOf(s.sci);
  return [t.family && h("p", { class: "text-sm text-muted" }, `${t.order} · ${t.family}`),
    h("h2", { class: `font-bold leading-tight tracking-tight ${titleClass}`, id }, commonName(s)),
    h("p", { class: "text-muted" }, h("i", {}, s.sci), api.isSpecies(s.sci) && s.common && s.common.toLowerCase() !== commonName(s).toLowerCase() && ` · ${s.common}`)];
});

// ---------- Coluna da direita ----------

export function renderDetail(box, s, { files, end, open }) {
  if (!s) return box.replaceChildren(h("p", { class: "p-4 text-muted" }, tr("Nenhuma espécie com esses filtros.")));
  const real = api.isSpecies(s.sci);
  box.replaceChildren(...[
    real && carousel(s.sci, "h-56"),
    h("div", { class: "grid gap-5 p-4" }, names(s, "text-2xl"),
      real && h("button", { type: "button", class: "rounded border border-ink px-3 py-1.5 text-center font-semibold hover:bg-faint", onclick: () => open(s.sci) }, tr("Ver ficha completa")),
      real && statuses(s.sci), real && brazilMaps(s.sci), hours(s), where(s, files, end)),
  ].filter(Boolean));
  box.scrollTop = 0;
  need(s.sci);
}

// ---------- Modal ----------

/** Os textos chegam em HTML: aproveita só os parágrafos, como texto puro. */
export function paragraphs(html) {
  const doc = new DOMParser().parseFromString((html || "").replace(/<\/(p|li|div|h\d)>|<br\s*\/?>/gi, "\n"), "text/html");
  return doc.body.textContent.split(/\n+/).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
}
const oneLine = (html) => paragraphs(html).join(" ");
const sub = (text) => h("h4", { class: "mb-1 text-sm font-bold" }, tr(text));
/** Texto corrido justificado, com hifenização no idioma certo. */
const prose = (html, lang = "pt-BR") => paragraphs(html).map((p) => h("p", { lang, class: "mb-1.5 hyphens-auto text-justify leading-relaxed" }, p));
const bullets = (items) => items.length > 0 && h("ul", { class: "mb-1.5 list-disc pl-4" }, items.map((x) => h("li", {}, x)));
/** Assunto com lista e texto; some quando a fonte não informa nada. */
const topic = (title, ...content) => { const c = content.flat(Infinity).filter(Boolean); return c.length > 0 && h("section", {}, sub(title), c); };
const more = (title, ...content) => h("details", { class: "border-t border-line pt-2" }, h("summary", { class: "cursor-pointer font-semibold" }, tr(title)), h("div", { class: "pt-2" }, content));
const paragraphsSkeleton = () => h("div", { class: "grid gap-2" }, Array.from({ length: 9 }, () => skeleton("h-4 w-full")));
const table = (head, rows) => h("table", { class: "w-full text-left text-sm" }, h("thead", {}, h("tr", {}, head.map((t) => h("th", { class: "pb-1 pr-3 text-xs font-normal text-muted" }, tr(t))))),
  h("tbody", {}, rows.map((r) => h("tr", { class: "border-t border-line align-top" }, r.map((c) => h("td", { class: "py-1 pr-3" }, c || ""))))));
/** "Vulnerável (VU)" no idioma escolhido. */
const brazilCategory = (html) => { const text = oneLine(html), code = /\(([A-Z]{2})\)$/.exec(text)?.[1]; return code && category(code) !== code ? categoryName(code) : text; };
const none = (v) => v && !/^(null|desconhecid[oa])$/i.test(v);
const deepest = (path) => (path || "").split("|").at(-1).replace(/^[\d.]+\s*-\s*/, "").trim();

/** Caminho da ameaça sem os números; o primeiro nível é genérico demais e só fica se for o único. */
const units = (v) => v && v.replace("Ano(s)", tr("anos")).replace("(s)", "s").replace(/(\d)[.,](\d+)/g, (m, a, b) => `${a}${getLang() === "en" ? "." : ","}${b}`).toLowerCase();
const threatPath = (path) => { const p = (path || "").split("|").map(deepest); return p.slice(p.length > 1 ? 1 : 0).join(" › "); };

const salveFicha = (sci) => block("", sci, ["salve", "salveFicha"], () => {
  const r = api.peek("salve", sci), f = api.peek("salveFicha", sci);
  if (r && !r.found) return null;
  const title = heading(tr("Ficha do SALVE"), tr("ICMBio, Brasil, textos em português"));
  if (fichaFailed.has(sci) || (!r && stateOf("salve") === "failed")) return [title, h("p", { class: "text-muted" }, `${tr("Falha na consulta")}. `, textButton(tr("Tentar de novo"), () => need(sci, true)))];
  if (!f) return [title, paragraphsSkeleton()];
  const { header = {}, distribution: d = {}, population: p = {}, threats: t = {}, conservation: c = {}, naturalHistory: n = {}, uses: u = {}, research: q = {}, taxonomicClassification: x = {} } = f;
  const refs = f.bibliographicReferences?.table || {};
  const references = [...new Set(Object.values(refs).flat().filter((v) => typeof v === "string").map(oneLine))];
  const areas = new Map();
  for (const a of c.UCPresenceTable || []) areas.set(a.sphere, [...(areas.get(a.sphere) || []), a.name]);
  const nAreas = (c.UCPresenceTable || []).length;
  const body = (n.reproduction?.table || []).map((m) => [m.name.replace("Senelidade", "Senilidade"), [none(m.male) && !/null/.test(m.male) && tr("macho {v}", { v: units(m.male) }), none(m.female) && !/null/.test(m.female) && tr("fêmea {v}", { v: units(m.female) })].filter(Boolean).join(", ")]);
  const threats = (t.table || []).map((a) => [threatPath(a.type?.description), a.type?.coverage && a.type.coverage.replace(/ - null/g, "")].filter(Boolean).join(": "));
  const actions = (c.conservationActionsTable || []).map((a) => `${tr(a.name)}${a.situation ? `: ${tr(a.situation).toLowerCase()}` : ""}${a.actionPanName ? ` (${a.actionPanName})` : ""}`);
  const image = d.distributionMap?.image;
  return [title, h("div", { class: "grid gap-4" },
    facts([[tr("Publicação da ficha"), header.publicationDate], [tr("Endêmica do Brasil"), tr(d.endemicOfBrazil)], [tr("Migratória"), tr(n.migratorySpecie)], [tr("Tempo geracional"), none(p.generationalTime) && units(p.generationalTime)],
      [tr("Hábito alimentar"), (n.foodHabit?.table || []).map((a) => tr(a.type)).join(", ")], [tr("Dieta especialista"), tr(n.foodHabit?.specialist?.yn)], [tr("Restrita a hábitat primário"), tr(n.restrictedPrimaryHabitat)],
      [tr("Em lista oficial de ameaçadas"), tr(c.officialListPresence)], [tr("Convenções e listas"), (c.conventionPresenceTable || []).map((a) => a.name).join(", ")],
      [tr("Ninhada"), units(n.reproduction?.offspringSize)], [tr("Incubação ou gestação"), units(n.reproduction?.gestationTime)], [tr("Intervalo entre nascimentos"), units(n.reproduction?.birthInterval)], ...body,
      [tr("Outros nomes comuns"), x.commonNames], [tr("Nomes científicos antigos"), x.oldNames && h("i", {}, x.oldNames)]]),
    topic(tr("Justificativa da categoria"), prose(header.justificative)),
    topic(tr("Ameaças"), bullets(threats), prose(t.description)),
    topic(tr("Ações de conservação"), bullets(actions), prose(c.description)),
    topic(tr("População"), prose(p.populationObservations)),
    topic(tr("Distribuição global"), prose(d.globalDistribution)),
    topic(tr("Distribuição nacional"), prose(d.nationalDistribution)),
    topic(tr("História natural"), bullets((n.habitats?.table || []).map((a) => deepest(a.habitat))), prose(n.description), prose(n.habitatObservations), prose(n.foodHabit?.observations), prose(n.reproduction?.observations)),
    topic(tr("Usos"), bullets((u.table || []).map((a) => deepest(a.type))), prose(u.description)),
    topic(tr("Pesquisa"), bullets((q.table || []).map((a) => `${tr(a.theme)}: ${tr(a.situation || "").toLowerCase()}`)), prose(q.description)),
    topic(tr("Notas taxonômicas"), prose(x.taxonomicNotes)),
    (c.historyTable || []).length > 0 && topic(tr("Histórico de avaliações"), table([tr("Ano"), tr("Abrangência"), tr("Categoria"), tr("Critério")], c.historyTable.map((a) => [a.year, [tr(a.type), a.coverage].filter(Boolean).join(": "), brazilCategory(a.category), a.criteria]))),
    image && more(tr("Mapa de distribuição do ICMBio"), h("img", { src: image, alt: `${tr("Mapa de distribuição do ICMBio")}: ${sci}`, loading: "lazy", class: "w-full border border-line" })),
    nAreas > 0 && more(tr("{n} unidades de conservação e terras indígenas com registro", { n: num(nAreas) }), [...areas].map(([sphere, list]) => [sub(`${tr(sphere)} (${num(list.length)})`), h("p", { class: "mb-2 text-sm" }, list.join("; "))])),
    p.geneticCharacteristics && more(tr("Genética"), prose(p.geneticCharacteristics)),
    d.watersheds && more(tr("Bacias hidrográficas"), h("p", { class: "text-sm" }, d.watersheds.replace(/Sub-bacia /g, ""))),
    references.length > 0 && more(tr("Referências ({n})", { n: num(references.length) }), h("ul", { class: "grid gap-1.5 text-xs" }, references.map((a) => h("li", { class: "break-words" }, a)))),
    header.citation && h("p", { class: "border-t border-line pt-2 text-xs text-muted" }, oneLine(header.citation)))];
});

const change = (direction, percent) => direction && none(value(direction)) && ((what) => (percent ? tr("{a} de {p}%", { a: what, p: percent }) : what))(tr({ Reduction: "redução", Increase: "aumento" }[direction] || direction.toLowerCase()));
const range = (v, unit) => v && v !== "U" && `${((n) => (n.length === 2 ? tr("{a} a {b}", { a: n[0], b: n[1] }) : n.join("-")))(String(v).split("-").map((n) => (Number.isFinite(+n) ? num(+n) : n)))} ${unit}`;

const iucnFicha = (sci) => block("", sci, ["iucn", "iucnDetails", "salve"], () => {
  const r = api.peek("iucn", sci), d = api.peek("iucnDetails", sci), state = stateOf("iucn");
  const title = heading(tr("Ficha da IUCN"), tr("global, textos em inglês"));
  if (r && !r.found) return [title, h("p", { class: "text-muted" }, tr("A IUCN não tem avaliação global com este nome."))];
  if (!d) {
    if (state !== "offline" && state !== "failed") return [title, paragraphsSkeleton()];
    return [title, r?.found && statusCard("iucn", sci),
      h("p", { class:"assessment-note" },tr("Ficha detalhada indisponível.")+" ",
        textButton(tr("Tentar de novo"), () => { retry("iucn"); setTimeout(() => need(sci,true),1500); }))];
  }
  const [low, high] = d.elevation, e = d.extra || {}, en = (html) => prose(html, "en");
  const threats = d.threats.map((x) => { const about = [value(x.timing), impact(x.score)].filter(Boolean).join(", "); return term("threats", x) + (about ? `: ${about}` : ""); });
  const credits = (type) => (d.credits || []).filter((c) => c.type === type && c.name).map((c) => c.name).join(", ");
  return [title, h("div", { class: "grid gap-4" },
    facts([[tr("Data da avaliação"), d.assessed && new Date(d.assessed).toLocaleDateString(locale(), { dateStyle: "medium", timeZone: "UTC" })], [tr("Indivíduos maduros"), range(d.populationSize, "")], ["Tempo de geração", d.generationLength && `${num(+d.generationLength)} ${tr("anos")}`],
      [tr("Altitude"), (low != null || high != null) && (low == null ? tr("até {n} m", { n: num(+high) }) : high == null ? tr("a partir de {n} m", { n: num(+low) }) : `${tr("{a} a {b}", { a: num(+low), b: num(+high) })} m`)], ["Extensão de ocorrência", range(e.estimated_extent_of_occurence, "km²")], ["Área de ocupação", range(e.estimated_area_of_occupancy, "km²")],
      [tr("Migração"), value(e.movement_patterns)], [tr("Declínio contínuo"), value(e.population_continuing_decline)], [tr("População muito fragmentada"), value(e.population_severely_fragmented)], [tr("Flutuações extremas"), value(e.extreme_fluctuations)],
      [tr("Mudança passada"), change(e.past_reduction_or_increase, e.past_percent_change)], [tr("Mudança em curso"), change(e.ongoing_reduction_or_increase, e.ongoing_percent_change)], [tr("Mudança futura"), change(e.future_reduction_or_increase, e.future_percent_change)],
      [tr("Subpopulações"), range(e.no_of_subpopulations, "")], ["Maior subpopulação", range(e.no_of_individuals_in_largest_subpopulation, tr("indivíduos"))], ["Locais", range(e.number_of_locations, "")],
      [tr("Sistemas"), terms("systems", d.systems).join(", ")], [tr("Reinos biogeográficos"), terms("realms", d.realms).join(", ")], [tr("Autoria do nome"), d.authority]]),
    topic(tr("Justificativa da categoria"), en(d.texts.rationale)),
    topic(tr("Ameaças"), bullets([...new Set(threats)]), en(d.texts.threats)),
    topic(tr("Efeitos das ameaças"), bullets(terms("stresses", d.stresses))),
    (d.actions.length > 0 || d.inPlace?.length > 0 || d.texts.measures) && topic(tr("Ações de conservação"), d.inPlace?.length > 0 && [h("p", { class: "text-xs text-muted" }, tr("Existentes")), bullets(d.inPlace.map(inPlace))],
      d.actions.length > 0 && [h("p", { class: "text-xs text-muted" }, tr("Necessárias")), bullets(terms("actions", d.actions))], en(d.texts.measures)),
    topic(tr("População"), en(d.texts.population), en(d.texts.trend)),
    topic(tr("Distribuição"), en(d.texts.range)),
    topic(tr("Hábitat e ecologia"), bullets(terms("habitats", d.habitats)), en(d.texts.habitats)),
    topic(tr("Uso e comércio"), bullets(terms("uses", d.uses)), en(d.texts.use)),
    topic(tr("Pesquisas necessárias"), bullets(terms("researches", d.researches))),
    topic(tr("Identificação"), en(d.texts.identification)),
    topic(tr("Notas taxonômicas"), d.synonyms?.length > 0 && h("p", { class: "mb-1.5" }, `${tr("Sinônimos")}: `, h("i", {}, d.synonyms.join("; "))), en(d.texts.taxonomy)),
    d.history?.length > 0 && topic(tr("Histórico de avaliações globais"), table([tr("Ano"), tr("Categoria")], d.history.map((a) => [link(a.url, a.year), categoryName(a.category)]))),
    api.peek("salve", sci)?.found && d.countries.length > 0 && h("section", {}, sub(tr("Distribuição global")), worldMap(d.countries)),
    h("p", { class: "text-sm" }, link(r.url, tr("Ver a área de distribuição detalhada no site da IUCN"))),
    (credits("assessor") || credits("evaluator")) && facts([[tr("Avaliação"), credits("assessor")], [tr("Revisão"), credits("evaluator")]]),
    d.references?.length > 0 && more(tr("Referências ({n})", { n: num(d.references.length) }), h("ul", { lang: "en", class: "grid gap-1.5 text-xs" }, d.references.map((a) => h("li", { class: "break-words" }, oneLine(a))))),
    d.citation && h("p", { lang: "en", class: "border-t border-line pt-2 text-xs text-muted" }, d.citation))];
});

/** Mapas ao lado das fotos, com a mesma altura: Brasil (SALVE) ou, sem ficha, mundo (IUCN). */
const topMaps = (sci, area) => block("flex min-h-0 flex-col lg:h-full", sci, ["salve", "salvePoints", "iucn", "iucnDetails"], () => {
  const points = api.peek("salvePoints", sci);
  const s = api.peek("salve", sci), r = api.peek("iucn", sci), d = api.peek("iucnDetails", sci);
  const busy = (x) => ["loading", "paused"].includes(stateOf(x));
  if (s?.found) return [heading(tr("Distribuição no Brasil"), "SALVE/ICMBio"), areaMaps(s, points, area)];
  if (d?.countries.length) return [heading(tr("Distribuição global"), "IUCN"), h("div", { class: "flex min-h-0 flex-1 flex-col [&>figure]:flex-1" }, worldMap(d.countries, true))];
  if ((!s && busy("salve")) || (!r && busy("iucn")) || (r?.found && !d && busy("iucn"))) return [heading(tr("Distribuição")), skeleton("min-h-64 w-full flex-1")];
  return [heading(tr("Distribuição")), h("p", { class: "text-muted" }, tr("O SALVE e a IUCN não informam a distribuição desta espécie."))];
});

export function openModal(s, { files, end, report }) {
  const dialog = document.getElementById("modal");
  const real = api.isSpecies(s.sci), area = newArea();

  // Uma coluna por ficha; sem SALVE, a da IUCN ocupa a largura toda.
  const fichas = real && block("", s.sci, ["salve"], () => {
    const both = api.peek("salve", s.sci)?.found !== false;
    return h("div", { class: `grid items-start gap-x-10 gap-y-8 ${both ? "lg:grid-cols-2" : ""}` }, both && salveFicha(s.sci), iucnFicha(s.sci));
  });
  const recordings = where(s,files,end,"gap-x-10 md:columns-2");
  const overview = real && h("div",{class:"species-overview"},
    carousel(s.sci,"h-72 lg:h-auto lg:min-h-0 lg:flex-1",true),
    h("div",{class:"species-facts"},statuses(s.sci),hours(s),lineages(s.sci)));
  const pages = real ? [
    ["Visão geral",overview],["Distribuição",topMaps(s.sci,area)],
    ["Conservação",fichas],["Áudios",recordings]
  ] : [["Áudios",h("div",{},h("p",{class:"mb-4 text-muted"},tr("O BirdNET classificou este som como ruído, não como espécie.")),recordings)]];
  const sections=pages.map(([label,content],i)=>h("section",{id:"species-page-"+i,hidden:i>0,"aria-label":tr(label)},content));
  const tabs=pages.map(([label],i)=>h("button",{type:"button","aria-controls":sections[i].id,"aria-pressed":String(i===0),onclick:()=>{
    sections.forEach((section,j)=>{
      section.hidden=i!==j;
      tabs[j].setAttribute("aria-pressed",String(i===j));
    });
    body.scrollTop=0;
  }},tr(label)));
  const body = h("div",{class:"species-body"},sections);
  dialog.replaceChildren(
    h("div",{class:"species-head"},
      h("header",{},
        h("div",{class:"min-w-0 flex-1"},names(s,"text-2xl","modal-title")),
        h("button",{type:"button",class:"species-pdf",onclick:e=>report(s,e.currentTarget,area)},tr("Relatório PDF")),
        h("button",{type:"button",class:"species-close","aria-label":tr("Fechar"),title:tr("Fechar"),onclick:()=>dialog.close()},"×")),
      real?h("nav",{"aria-label":commonName(s)},tabs):h("div",{})),
    body);
  if (!dialog.open) dialog.showModal();
  body.scrollTop = 0;
  need(s.sci, true);
}
