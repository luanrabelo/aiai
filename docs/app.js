import { parseBirdnet, groupByFile } from "./csv.js";
import { h, CATEGORIES, RANK, RAMP, SOURCES, colorOf, shade, num, plural, pct, hh, baseName, recordedAt, skeleton, textButton } from "./util.js";
import * as api from "./api.js";
import * as sources from "./sources.js";
import { codeOf, commonName, taxonOf, NOISE, UNPLACED } from "./sources.js";
import { badge, minuteTrack, openModal, renderDetail, repaint, roundPhoto, trend } from "./species.js";

const $ = (id) => document.getElementById(id);

const state = {
  raw: [], source: "", total: 0, end: 60,
  all: [], visible: [], species: [], files: [],
  selected: null,
  status: null, // { source, code }: filtro por categoria
  taxon: null, // { rank, name }: filtro por ordem, família, gênero ou espécie
};
const rows = new Map(); // espécie -> linhas da lista de áudios
const isRow = "group/hit";

// ---------- Carregar ----------

/** Desenho da página enquanto o CSV é lido. */
function skeletons() {
  $("taxa").replaceChildren(...taxaSkeleton());
  $("activity").replaceChildren(h("h2", { class: "mb-2 font-bold" }, "Detecções por dia e hora"), skeleton("h-44 w-full"));
  $("conservation").replaceChildren(skeleton("mt-3 h-32 w-full"));
  $("audios").replaceChildren(...Array.from({ length: 8 }, () => h("div", { class: "flex items-center gap-3 border-b border-line px-4 py-2" },
    skeleton("h-8 w-24"), skeleton("size-12 !rounded-full"), skeleton("h-8 flex-1"), skeleton("h-3 w-28"), skeleton("size-7 !rounded-full"), skeleton("size-7 !rounded-full"))));
  $("detail").replaceChildren(skeleton("h-56 w-full !rounded-none"), h("div", { class: "grid gap-3 p-4" }, skeleton("h-7 w-3/4"), skeleton("h-4 w-1/2"), skeleton("h-28 w-full")));
}
const taxaSkeleton = () => Array.from({ length: 14 }, (_, i) => h("div", { class: "px-4 py-1.5" }, skeleton(["h-4 w-full", "ml-3 h-4 w-3/4", "ml-6 h-4 w-1/2"][i % 3])));

function show(list) {
  const detections = [], problems = [];
  for (const { name, text } of list) {
    try {
      const found = parseBirdnet(text, name);
      if (!found.length) problems.push(`${name}: nenhuma detecção encontrada`);
      for (const d of found) detections.push(d);
    } catch (e) {
      problems.push(`${name}: ${e.message}`);
    }
  }
  fail(problems.join(". "));
  if (!detections.length) return false;

  let low = 1, high = 0, end = 0;
  for (const d of detections) {
    low = Math.min(low, d.conf);
    high = Math.max(high, d.conf);
    if (d.end > end) end = d.end;
  }
  const slider = $("confidence");
  slider.min = Math.floor(low * 100) / 100;
  slider.value = high >= 0.5 ? Math.max(0.5, slider.min) : slider.min;
  Object.assign(state, { raw: detections, end: Math.max(end, 1), selected: null, status: null, taxon: null, source: list.map((s) => s.name).join(", ") });
  $("search").value = "";
  $("report").disabled = false;
  $("source").textContent = state.source;
  update();
  return true;
}
function fail(message) {
  $("error").hidden = !message;
  $("error").textContent = message;
}

async function openFiles(files) {
  const list = await Promise.all([...files].map(async (f) => ({ name: f.name, text: await f.text() })));
  if (!list.length || !show(list)) return;
  // Reabre sozinho na próxima visita; se não couber, apenas não guarda.
  try { localStorage.setItem("webird:last", JSON.stringify(list)); } catch { localStorage.removeItem("webird:last"); }
}

async function start() {
  skeletons();
  try {
    const last = JSON.parse(localStorage.getItem("webird:last"));
    if (last && show(last)) return;
  } catch {}
  try {
    const res = await fetch("exemplo.csv");
    if (!res.ok) throw 0;
    show([{ name: "exemplo.csv", text: await res.text() }]);
    $("source").textContent = "Dados de exemplo. Abra ou arraste o seu CSV.";
  } catch {
    welcome();
  }
}

/** Primeira visita, sem dados de exemplo publicados. */
function welcome() {
  for (const id of ["taxa", "activity", "conservation", "detail"]) $(id).replaceChildren();
  $("taxa-note").textContent = "Aparece quando você abrir um CSV";
  $("audios").replaceChildren(h("div", { class: "mx-auto max-w-[52ch] px-4 py-16" },
    h("h2", { class: "text-2xl font-bold leading-tight tracking-tight" }, "Abra um CSV do BirdNET para começar"),
    h("p", { class: "mb-5 mt-3 leading-relaxed" }, "Arraste o arquivo para esta página ou escolha no seu computador. Ele é lido no navegador e não é enviado a nenhum servidor; só os nomes das espécies são consultados no iNaturalist, NCBI, SALVE e IUCN."),
    h("button", { type: "button", class: "rounded bg-ink px-3.5 py-1.5 font-semibold text-white", onclick: () => $("file").click() }, "Escolher CSV")));
}

// ---------- Filtro e agregação ----------

function update() {
  const min = +$("confidence").value;
  const term = $("search").value.trim().toLowerCase();
  $("confidence-value").textContent = `${Math.round(min * 100)}%`;

  const matches = (d) => !term ||
    `${d.sci}\n${d.common}\n${api.peek("inat", d.sci)?.common || ""}\n${baseName(d.file)}`.toLowerCase().includes(term);
  const base = state.raw.filter((d) => d.conf >= min && matches(d));
  // Cada filtro mostra as contagens que restam com os outros filtros aplicados.
  const byStatus = (d) => !state.status || (api.isSpecies(d.sci) && codeOf(state.status.source, d.sci) === state.status.code);
  const byTaxon = (d) => !state.taxon || taxonOf(d.sci)[state.taxon.rank] === state.taxon.name;
  state.all = summarize(base);
  state.forStatus = summarize(base.filter(byTaxon));
  state.forTaxa = summarize(base.filter(byStatus));
  state.visible = base.filter((d) => byStatus(d) && byTaxon(d));
  state.species = summarize(state.visible);
  const when = (f) => { const at = recordedAt(f.file); return at ? at.day + at.time : ""; };
  state.files = groupByFile(state.visible).sort((a, b) => when(a).localeCompare(when(b)));
  state.total = state.files.reduce((n, f) => n + f.species.length, 0);
  if (!state.species.some((s) => s.sci === state.selected)) {
    state.selected = state.files.flatMap((f) => f.species).find((s) => api.isSpecies(s.sci))?.sci ?? state.species[0]?.sci ?? null;
  }
  rows.clear();
  watcher.disconnect();
  onScreen.clear();
  renderActivity();
  renderConservation();
  renderTaxa();
  renderFilters();
  renderAudios();
  showDetail();
  sources.kick();
}

function summarize(detections) {
  const map = new Map();
  for (const d of detections) {
    let s = map.get(d.sci);
    if (!s) map.set(d.sci, (s = { sci: d.sci, common: d.common, max: 0, files: new Set(), hours: Array(24).fill(0) }));
    s.max = Math.max(s.max, d.conf);
    if (s.files.has(d.file)) continue;
    s.files.add(d.file);
    const at = recordedAt(d.file);
    if (at) s.hours[at.hour]++;
  }
  return [...map.values()].sort((a, b) => b.files.size - a.files.size || b.max - a.max);
}

// ---------- Mapa de horários ----------

function renderActivity() {
  const days = new Map(), hours = Array(24).fill(0);
  for (const { file, species } of state.files) {
    const at = recordedAt(file);
    if (!at) continue;
    if (!days.has(at.day)) days.set(at.day, { label: at.label, hours: Array(24).fill(0), audios: Array(24).fill(0) });
    const day = days.get(at.day);
    day.hours[at.hour] += species.length;
    day.audios[at.hour]++;
    hours[at.hour] += species.length;
  }
  const title = h("h2", { class: "mb-2 flex flex-wrap items-center justify-between gap-x-3 font-bold" },
    h("span", {}, "Detecções por dia e hora ", h("span", { class: "text-xs font-normal text-muted", id: "totals", "data-tip": "Uma detecção é uma espécie em um áudio" }, `${num(state.total)} em ${plural(state.files.length, "áudio", "áudios")}`)),
    days.size > 0 && h("span", { class: "flex items-center gap-0.5 text-xs font-normal text-muted", "aria-hidden": "true" }, "menos", h("span", { class: "w-1" }), RAMP.map((c) => h("span", { class: "h-2.5 w-3", style: `background:${c}` })), h("span", { class: "w-1" }), "mais"));
  if (!days.size) {
    $("activity").replaceChildren(title, h("p", { class: "text-sm text-muted" }, state.visible.length ? "Os nomes dos áudios não trazem data e hora (AAAAMMDD_HHMMSS)." : "Nenhuma detecção com esses filtros."));
    return;
  }
  const top = Math.max(...hours);
  const max = Math.max(...[...days.values()].flatMap((d) => d.hours));
  const axis = (text) => h("span", { class: "self-end text-xs leading-[15px] text-muted" }, text);
  $("activity").replaceChildren(title,
    h("div", { class: "grid max-h-60 grid-cols-[38px_repeat(24,minmax(0,1fr))] gap-px overflow-y-auto md:gap-0.5" },
      axis("Total"),
      hours.map((n, i) => h("span", { class: "group flex h-11 items-end", "data-tip": `${hh(i)}: ${num(n)} detecções no total` },
        h("span", { class: "w-full rounded-t-[3px] bg-blue group-hover:bg-blue-dark", style: `height:${(n / top) * 100}%` }))),
      [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, d]) => [
        axis(d.label),
        d.hours.map((n, i) => n
          ? h("button", { type: "button", class: "h-[15px] hover:outline hover:outline-2 hover:outline-ink", style: `background:${shade(n, max)}`, "data-cell": `${day} ${i}`, "data-tip": `${d.label}, ${hh(i)}: ${plural(n, "detecção", "detecções")} em ${plural(d.audios[i], "áudio", "áudios")}. Clique para ver.`, "aria-label": `${d.label}, ${hh(i)}: ${n} detecções`, onclick: () => goToHour(day, i) })
          : h("span", { class: "h-[15px] bg-faint" })),
      ]),
      axis(""), hours.map((_, i) => h("span", { class: "whitespace-nowrap text-xs leading-[15px] text-muted" }, i % 3 ? "" : hh(i)))));
}

// ---------- Conservação ----------

const WAITING = { offline: "proxy não encontrado", failed: "falha na consulta", paused: "pausa da IUCN" };

function renderConservation() {
  const names = state.forStatus.map((s) => s.sci).filter(api.isSpecies);
  const tally = (source) => names.reduce((n, sci) => { const c = codeOf(source, sci); if (c) n[c] = (n[c] || 0) + 1; return n; }, {});
  const counts = { salve: tally("salve"), iucn: tally("iucn") };
  const base = ["CR", "EN", "VU", "NT", "LC", "DD", "none"];
  const codes = RANK.filter((c) => base.includes(c) || counts.salve[c] || counts.iucn[c]);
  const row = (source, label) => {
    const done = Object.values(counts[source]).reduce((a, b) => a + b, 0), waiting = done < names.length, st = sources.stateOf(source);
    const note = !waiting ? label : st === "failed" || st === "offline" ? textButton(`${WAITING[st]}, tentar de novo`, () => sources.retry(source))
      : `${done} de ${names.length}${st === "paused" ? `, ${WAITING.paused}` : ""}`;
    return h("tr", { class: "border-t border-line", "data-source": source },
      h("th", { scope: "row", class: "py-1 text-left font-bold" }, SOURCES[source], h("span", { class: "block text-xs font-normal text-muted" }, note)),
      codes.map((c) => {
        const n = counts[source][c], on = state.status?.source === source && state.status.code === c;
        return h("td", { class: "text-center" }, n ? h("button", {
          type: "button", class: "h-8 w-full rounded-sm font-bold hover:bg-faint aria-pressed:bg-ink aria-pressed:text-white", "aria-pressed": String(on), "data-code": c,
          "aria-label": `${SOURCES[source]}, ${CATEGORIES[c]}: ${plural(n, "espécie", "espécies")}`, "data-tip": `${CATEGORIES[c]}. Clique para filtrar.`,
          onclick: () => { state.status = on ? null : { source, code: c }; update(); },
        }, num(n)) : waiting ? skeleton("mx-auto h-4 w-4") : h("span", { class: "text-[#8b949e]" }, "0"));
      }));
  };
  $("conservation").replaceChildren(h("table", { class: "mt-2.5 w-full table-fixed border-collapse" },
    h("thead", {}, h("tr", {}, h("td", { class: "w-[74px]" }), codes.map((c) => h("th", { scope: "col", class: "pb-1.5" },
      h("span", { class: `mx-auto grid size-6 place-items-center rounded-full text-[11px] ${colorOf(c)}`, "data-tip": CATEGORIES[c], "aria-label": CATEGORIES[c] }, c === "none" ? "–" : c))))),
    h("tbody", {}, row("salve", "Brasil"), row("iucn", "global"))));
}

// ---------- Taxonomia ----------

const dot = (source, sci) => {
  const code = codeOf(source, sci);
  return h("span", { class: `size-3 rounded-full ${code ? colorOf(code) : "animate-pulse bg-skeleton"}`, "data-tip": `${SOURCES[source]}: ${code ? CATEGORIES[code] || code : "consultando…"}` });
};
const TAXON = {
  order: "sticky top-0 z-[1] bg-white pl-4 pt-2 font-bold", family: "pl-6 font-semibold", genus: "pl-8 italic", species: "pl-11 italic text-muted aria-[current=true]:bg-blue-pick aria-[current=true]:text-ink",
};

function renderTaxa() {
  const root = new Map(), total = { family: new Set(), genus: new Set(), species: new Set() };
  let waiting = 0;
  for (const s of state.forTaxa) {
    const t = taxonOf(s.sci);
    if (!t.order) { waiting++; continue; }
    if (api.isSpecies(s.sci)) for (const k in total) if (t[k]) total[k].add(t[k]);
    // Ordem > família > gênero > espécie; níveis ausentes são pulados.
    let level = root;
    const above = [];
    for (const rank of ["order", "family", "genus", "species"]) {
      if (!t[rank]) continue;
      if (!level.has(t[rank])) {
        level.set(t[rank], { rank, class: t.class, species: 0, genera: 0, children: new Map() });
        if (rank === "genus") for (const n of above) n.genera++;
      }
      const node = level.get(t[rank]);
      node.species++;
      above.push(node);
      level = node.children;
    }
  }
  $("taxa-note").replaceChildren(sources.stateOf("ncbi") === "failed" ? textButton("NCBI falhou, tentar de novo", () => sources.retry("ncbi"))
    : waiting ? `Consultando, faltam ${waiting} espécies` : `${plural(total.family.size, "família", "famílias")}, ${plural(total.genus.size, "gênero", "gêneros")}, ${plural(total.species.size, "espécie", "espécies")}`);
  if (!root.size) { $("taxa").replaceChildren(...(waiting ? taxaSkeleton() : [])); return; }

  const last = (name) => [NOISE, UNPLACED].includes(name);
  const item = (name, node, genus) => {
    const { rank } = node, leaf = rank === "species";
    const label = leaf && name.startsWith(`${genus} `) ? name.replace(genus, `${genus[0]}.`) : name;
    const on = state.taxon?.rank === rank && state.taxon.name === name;
    return h("button", {
      type: "button", "data-rank": rank, "data-sci": leaf ? name : null, "aria-pressed": String(on), "aria-current": leaf && name === state.selected ? "true" : null,
      "aria-label": leaf ? name : `${name}: ${node.genera ? `${plural(node.genera, "gênero", "gêneros")}, ` : ""}${plural(node.species, "espécie", "espécies")}`,
      class: `grid w-full grid-cols-[minmax(0,1fr)_40px_40px] items-center py-[3px] pr-4 text-left hover:bg-faint aria-pressed:!bg-ink aria-pressed:!text-white ${TAXON[rank]}`,
      onclick: () => { state.taxon = on ? null : { rank, name }; update(); },
    }, h("span", { class: "break-words" }, label),
      leaf ? api.isSpecies(name) && h("span", { class: "col-span-2 flex justify-end gap-1.5" }, dot("salve", name), dot("iucn", name))
        : [h("span", { class: "text-right not-italic" }, node.genera ? num(node.genera) : ""), h("span", { class: "text-right not-italic" }, num(node.species))]);
  };
  const branch = (children, genus) => [...children].sort(([a, x], [b, y]) => y.species - x.species || a.localeCompare(b)).flatMap(([name, node]) =>
    [item(name, node, genus), ...branch(node.children, node.rank === "genus" ? name : genus)]);
  const scroll = $("taxa").scrollTop;
  $("taxa").replaceChildren(...[...root]
    .sort(([a, x], [b, y]) => last(a) - last(b) || (x.class !== "Aves") - (y.class !== "Aves") || y.species - x.species || a.localeCompare(b))
    .map(([name, node]) => h("section", {}, item(name, node), branch(node.children))));
  $("taxa").scrollTop = scroll;
}

/** Filtros ativos, sempre visíveis e removíveis. */
function renderFilters() {
  const chip = (label, clear) => h("button", { type: "button", class: "rounded bg-ink px-2.5 py-0.5 font-semibold text-white", "aria-label": `Remover filtro ${label}`, onclick: () => { clear(); update(); } }, label, h("span", { class: "ml-2", "aria-hidden": "true" }, "×"));
  const chips = [
    state.taxon && chip(state.taxon.name, () => { state.taxon = null; }),
    state.status && chip(`${SOURCES[state.status.source]}: ${CATEGORIES[state.status.code]}`, () => { state.status = null; }),
  ].filter(Boolean);
  $("filters").hidden = !chips.length;
  $("filters").replaceChildren("Filtrando por", ...chips);
}

// ---------- Áudios (agrupados por File e dia, sempre abertos) ----------

const CHUNK = 40;
let shown = 0;
const more = new IntersectionObserver((e) => e[0].isIntersecting && appendAudios(), { rootMargin: "600px" });
const sentinel = h("div", { class: "h-px" });

function renderAudios() {
  shown = 0;
  $("audios").replaceChildren(sentinel);
  $("audio-panel").scrollTop = 0;
  appendAudios();
}

function appendAudios(until = shown + CHUNK) {
  more.unobserve(sentinel);
  for (let i = shown; i < Math.min(until, state.files.length); i++) {
    const day = recordedAt(state.files[i].file)?.day;
    if (day && (!i || day !== recordedAt(state.files[i - 1].file)?.day)) sentinel.before(dayHeading(day));
    sentinel.before(audio(state.files[i]));
  }
  shown = Math.min(state.files.length, Math.max(shown, until));
  if (shown < state.files.length) more.observe(sentinel);
}

function dayHeading(day) {
  const files = state.files.filter((f) => recordedAt(f.file)?.day === day);
  const species = new Set(files.flatMap((f) => f.species.map((s) => s.sci)));
  const [y, m, d] = day.split("-").map(Number);
  return h("h3", { class: "border-b border-line px-4 pb-1.5 pt-4 text-[16px] font-bold first-letter:uppercase", "data-day": day },
    new Date(y, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    h("span", { class: "ml-2.5 text-sm font-normal text-muted" }, `${plural(files.length, "áudio", "áudios")}, ${plural(species.size, "espécie", "espécies")}`));
}

function audio({ file, species }) {
  const at = recordedAt(file);
  return h("article", { class: "scroll-mt-9 gap-x-3 border-b border-line md:grid md:grid-cols-[132px_minmax(0,1fr)]", "data-audio": "" },
    h("header", { class: "flex min-w-0 items-baseline gap-2.5 px-4 pt-2 md:block md:pr-0", "data-tip": file },
      h("h4", { class: "truncate text-lg font-bold leading-tight" }, at ? at.time : baseName(file)), at && h("p", { class: "truncate text-xs text-muted" }, baseName(file).replace(/\.\w+$/, ""))),
    h("div", { class: "divide-y divide-faint" }, species.map((s) => row(s))));
}

function row(s) {
  const photo = roundPhoto(s.sci);
  const names = h("span", { class: "min-w-0" }), cells = ["salve", "iucn", "trend"].map(() => h("span", { class: "flex justify-center text-center" }));
  const el = h("button", {
    type: "button", "data-sci": s.sci, "aria-current": s.sci === state.selected ? "true" : null, "aria-haspopup": "dialog",
    class: `${isRow} grid w-full grid-cols-[48px_minmax(0,1fr)_40px_28px_28px_28px] items-center gap-x-2.5 px-4 py-1.5 text-left hover:bg-faint aria-[current=true]:bg-blue-pick md:grid-cols-[48px_minmax(0,1fr)_minmax(70px,.45fr)_44px_44px_44px_64px] md:gap-x-3 md:pl-0`,
    onclick: () => { select(s.sci); openSpecies(s.sci); },
  }, photo.el, names,
    minuteTrack(s.hits, state.end, "max-md:order-1 max-md:col-span-full max-md:mt-1.5 group-hover/hit:bg-white group-aria-[current=true]/hit:bg-white"),
    h("span", { class: "text-center font-semibold" }, pct(s.max)), cells);
  const view = { el, photo, paint() {
    const t = taxonOf(s.sci), real = api.isSpecies(s.sci);
    photo.paint();
    names.replaceChildren(...[
      real && (t.order ? h("span", { class: "block truncate text-xs text-muted" }, [t.id && t.order, t.family].filter(Boolean).join(" · ") || UNPLACED) : skeleton("mb-0.5 h-3 w-32")),
      h("span", { class: "block truncate font-semibold" }, commonName(s)), h("i", { class: "block truncate text-sm text-muted" }, s.sci)].filter(Boolean));
    cells[0].replaceChildren(badge("salve", s.sci));
    cells[1].replaceChildren(badge("iucn", s.sci));
    cells[2].replaceChildren(trend(s.sci));
  } };
  view.paint();
  if (!rows.has(s.sci)) rows.set(s.sci, []);
  rows.get(s.sci).push(view);
  el.view = view;
  if (api.isSpecies(s.sci)) watcher.observe(el);
  return el;
}

function goToHour(day, hour) {
  const i = state.files.findIndex(({ file }) => recordedAt(file)?.day === day && recordedAt(file).hour === hour);
  if (i < 0) return;
  if (i + 10 > shown) appendAudios(i + CHUNK);
  $("audios").querySelectorAll("[data-audio]")[i].scrollIntoView({ block: "start" });
}

// Só as linhas visíveis trocam de foto e têm prioridade nas consultas.
const onScreen = new Set();
const watcher = new IntersectionObserver((entries) => {
  for (const e of entries) onScreen[e.isIntersecting ? "add" : "delete"](e.target);
  sources.kick();
}, { rootMargin: "100px" });
setInterval(() => {
  if (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const el of onScreen) el.view.photo.next();
}, 3000);

// ---------- Espécie escolhida ----------

const showDetail = () => renderDetail($("detail"), state.species.find((s) => s.sci === state.selected), { files: state.files, end: state.end, open: openSpecies });

function select(sci) {
  if (state.selected === sci) return;
  state.selected = sci;
  for (const el of document.querySelectorAll("#audios [data-sci], #taxa [data-sci]")) {
    if (el.dataset.sci === sci) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current");
  }
  showDetail();
}

function openSpecies(sci) {
  openModal(state.species.find((s) => s.sci === sci), { files: state.files, end: state.end, report: (s, button) => report(button, s.sci) });
}

async function report(button, only) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = "Gerando PDF…";
  try {
    const { createReport } = await import("./report.js");
    const term = $("search").value.trim();
    await createReport({
      files: state.files, species: state.species, source: state.source, only,
      filters: [`Confidence mínima ${$("confidence-value").textContent}`, term && `busca "${term}"`, state.taxon && `táxon ${state.taxon.name}`,
        state.status && `${SOURCES[state.status.source]}: ${CATEGORIES[state.status.code]}`].filter(Boolean),
    });
    button.textContent = label;
  } catch (e) {
    console.error(e);
    button.textContent = "Falha ao gerar, tentar de novo";
  }
  button.disabled = false;
}

// ---------- Eventos ----------

let summaryTimer;
/** Chamado quando uma consulta responde: atualiza só o que depende daquelas espécies. */
function changed(names) {
  for (const n of names) for (const v of rows.get(n) || []) v.paint();
  repaint(names);
  summaryTimer ??= setTimeout(() => { summaryTimer = null; if (state.raw.length) { renderConservation(); renderTaxa(); } }, 250);
}

let frame;
const queueUpdate = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
$("confidence").addEventListener("input", queueUpdate);
$("search").addEventListener("input", queueUpdate);
$("report").addEventListener("click", (e) => report(e.currentTarget));
$("file").addEventListener("change", async (e) => { await openFiles(e.target.files); e.target.value = ""; });
$("modal").addEventListener("click", (e) => { if (e.target === $("modal")) $("modal").close(); });
const dragging = (on) => { document.body.style.outline = on ? "4px solid #2370cd" : ""; document.body.style.outlineOffset = "-4px"; };
addEventListener("dragover", (e) => { e.preventDefault(); dragging(true); });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) dragging(false); });
addEventListener("drop", (e) => { e.preventDefault(); dragging(false); openFiles(e.dataTransfer.files); });

const tip = $("tip");
function showTip(e) {
  const el = e.target.closest?.("[data-tip]");
  tip.hidden = !el;
  if (!el) return;
  (el.closest("dialog") || document.body).append(tip); // o modal fica acima da página
  tip.textContent = el.getAttribute("data-tip");
  const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
  tip.style.left = `${Math.max(4, Math.min(innerWidth - t.width - 4, r.left + r.width / 2 - t.width / 2))}px`;
  tip.style.top = `${r.top - t.height - 6 < 0 ? r.bottom + 6 : r.top - t.height - 6}px`;
}
addEventListener("pointerover", showTip);
addEventListener("focusin", showTip);
addEventListener("scroll", () => { tip.hidden = true; }, true);

sources.start({
  wanted: () => [...new Set([state.selected, ...state.all.map((s) => s.sci)])].filter(Boolean),
  onScreen: () => [...new Set([...onScreen].map((el) => el.dataset.sci))],
  changed,
});
start();
