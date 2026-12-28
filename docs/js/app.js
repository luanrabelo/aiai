import { parseBirdnet, groupByFile } from "./csv.js";
import { h, category, forgetDates, info, RANK, RAMP, SOURCES, TRENDS, colorOf, shade, num, plural, pct, hh, baseName, nameAudios, recordedAt, skeleton, textButton } from "./util.js";
import { LANGS, getLang, locale, setLang, tr, translatePage } from "./i18n.js";
import * as api from "./api.js";
import * as sources from "./sources.js";
import { actionsOf, codeOf, commonName, taxonOf, threatsOf, trendOf, NOISE, UNPLACED } from "./sources.js";
import { combo, includes, mark } from "./ui.js";
import { openExport, refreshExport } from "./export.js";
import { badge, minuteTrack, openModal, renderDetail, repaint, roundPhoto, trend } from "./species.js";

const $ = (id) => document.getElementById(id);

const state = {
  sources: [], raw: [], source: "", total: 0, end: 60,
  all: [], visible: [], species: [], files: [],
  selected: null,
  filters: {}, // grupo -> valores marcados
};
/** Grupos de filtro: dentro de um grupo vale qualquer valor marcado; entre grupos, todos. */
const RANKS = ["order", "family", "genus", "species"];
const GROUPS = { order: "Ordem", family: "Família", genus: "Gênero", species: "Espécie", salve: "SALVE", iucn: "IUCN", trendSalve: "Tendência no SALVE", trendIucn: "Tendência na IUCN", threat: "Ameaças", audio: "Áudio" };
const STATUS = ["salve", "iucn"];
const clearFilters = (names = Object.keys(GROUPS)) => { for (const k of names) state.filters[k] = new Set(); };
clearFilters();
function valuesOf(group, sci) {
  if (RANKS.includes(group)) return [taxonOf(sci)[group]];
  if (!api.isSpecies(sci)) return [];
  if (STATUS.includes(group)) return [codeOf(group, sci)];
  if (group === "trendSalve") return [trendOf("salve", sci)];
  if (group === "trendIucn") return [trendOf("iucn", sci)];
  return threatsOf(sci).list.map((t) => t.group);
}
const labelOf = (group, v) => (STATUS.includes(group) ? category(v) : tr(group.startsWith("trend") ? TRENDS[v].text : v));
/** `skip`: grupos ignorados, para cada painel mostrar o que resta com os outros filtros. */
function passes(sci, skip = []) {
  const active = Object.keys(GROUPS).filter((g) => g !== "audio" && state.filters[g].size && !skip.includes(g));
  const hit = (g) => valuesOf(g, sci).some((v) => state.filters[g].has(v));
  const taxa = active.filter((g) => RANKS.includes(g));
  return (!taxa.length || taxa.some(hit)) && active.filter((g) => !RANKS.includes(g)).every(hit);
}
/** Clique em um valor: mostra só ele; de novo, volta a mostrar tudo. */
function only(group, value, siblings) {
  const on = state.filters[group].has(value) && siblings.reduce((n, g) => n + state.filters[g].size, 0) === 1;
  clearFilters(siblings);
  if (!on) state.filters[group].add(value);
  update();
}
const rows = new Map(); // espécie -> linhas da lista de áudios
const isRow = "group/hit";

// ---------- Carregar ----------

/** Só troca o conteúdo quando ele mudou, para não redesenhar sob o mouse. */
function swap(box, ...nodes) {
  const next = h("div", {}, nodes);
  if (next.innerHTML !== box.innerHTML) box.replaceChildren(...next.childNodes);
}

/** Desenho da página enquanto o exemplo é carregado. */
function skeletons() {
  $("taxa").replaceChildren(...taxaSkeleton());
  $("activity").replaceChildren(h("h2", { class: "mb-2 font-bold" }, tr("Detecções por dia e hora")), skeleton("h-44 w-full"));
  $("conservation").replaceChildren(skeleton("mt-3 h-32 w-full"));
  $("audios").replaceChildren(...Array.from({ length: 8 }, () => h("div", { class: "flex items-center gap-3 border-b border-line px-4 py-2" },
    skeleton("h-8 w-24"), skeleton("size-16 !rounded-full"), skeleton("h-8 flex-1"), skeleton("h-3 w-28"), skeleton("size-7 !rounded-full"), skeleton("size-7 !rounded-full"))));
  $("detail").replaceChildren(skeleton("h-56 w-full !rounded-none"), h("div", { class: "grid gap-3 p-4" }, skeleton("h-7 w-3/4"), skeleton("h-4 w-1/2"), skeleton("h-28 w-full")));
}
const taxaSkeleton = () => Array.from({ length: 14 }, (_, i) => h("div", { class: "px-4 py-1.5" }, skeleton(["h-4 w-full", "ml-3 h-4 w-3/4", "ml-6 h-4 w-1/2"][i % 3])));

/** Junta os CSVs abertos em state.sources. Linhas repetidas entre arquivos contam uma vez. */
function show(keepConfidence) {
  const detections = [], seen = new Set(), owner = new Map(), shared = new Set();
  let repeated = 0;
  for (const source of state.sources) {
    const mine = [];
    for (const d of source.found) {
      const key = [d.file, d.start, d.end, d.sci, d.conf].join("|");
      if (seen.has(key)) { repeated++; continue; }
      mine.push(key);
      detections.push(d);
      if (!owner.has(d.file)) owner.set(d.file, source);
      else if (owner.get(d.file) !== source) shared.add(d.file);
    }
    for (const key of mine) seen.add(key);
  }
  if (!detections.length) return welcome();
  $("welcome").hidden = true;
  $("workspace").hidden = false;
  nameAudios(detections.map((d) => d.file));

  let low = 1, high = 0, end = 0;
  for (const d of detections) {
    low = Math.min(low, d.conf);
    high = Math.max(high, d.conf);
    if (d.end > end) end = d.end;
  }
  const slider = $("confidence"), before = +slider.value;
  slider.min = Math.floor(low * 100) / 100;
  slider.value = keepConfidence ? Math.max(before, slider.min) : high >= 0.5 ? Math.max(0.5, slider.min) : slider.min;
  state.common = new Map(detections.map((d) => [d.sci, d.common]));
  Object.assign(state, { raw: detections, end: Math.max(end, 1), selected: null, source: state.sources.map((s) => s.name).join(", "), repeated, shared: shared.size });
  clearFilters();
  closeFilters();
  $("taxa-search").value = state.term = "";
  $("report").disabled = $("export").disabled = false;
  renderSources();
  update();
}
/** Um item por CSV aberto, com o botão de retirar. */
function renderSources() {
  $("files").hidden = !state.sources.length;
  $("open-label").textContent = tr(state.sources.length && !isExample() ? "Adicionar CSV" : "Abrir CSV");
  $("source").replaceChildren(...state.sources.map((s) => h("li", {},
    h("span", { class: "truncate", "data-tip": tr(s.name) }, tr(s.name)), h("span", { class: "shrink-0 text-muted" }, plural(s.found.length, "linha", "linhas")),
    h("button", { type: "button", "aria-label": tr("Retirar {nome}", { nome: tr(s.name) }), "data-tip": tr("Retirar"), onclick: () => remove(s) }, "×"))));
  $("files-note").textContent = [
    state.repeated > 0 && tr("Linhas repetidas entre os arquivos, contadas uma vez: {n}.", { n: num(state.repeated) }),
    state.shared > 0 && tr("Áudios presentes em mais de um arquivo, com as detecções unidas: {n}.", { n: num(state.shared) })].filter(Boolean).join(" ");
  $("clear").hidden = state.sources.length < 2;
}
const isExample = () => Boolean(state.sources[0]?.example);
function remove(source) {
  state.sources = state.sources.filter((s) => s !== source);
  if (!source.example) remember();
  fail("");
  show(true);
}
function fail(message) {
  $("error").hidden = !message;
  $("error").textContent = message;
}

const LAST = "aiai:last";
/** Guarda os CSVs abertos neste navegador, para reabrir com um clique; se não couberem, apenas não guarda. */
function remember() {
  try {
    if (state.sources.length) localStorage.setItem(LAST, JSON.stringify(state.sources.map(({ name, text }) => ({ name, text }))));
    else localStorage.removeItem(LAST);
  } catch { localStorage.removeItem(LAST); }
}
/** Soma os arquivos aos que já estão abertos. */
function addSources(list) {
  const kept = isExample() ? [] : state.sources, added = [], problems = [];
  for (const { name, text } of list) {
    const open = [...kept, ...added];
    if (open.some((s) => s.text === text)) { problems.push(`${name}: ${tr("este arquivo já está aberto")}`); continue; }
    let label = name;
    for (let n = 2; open.some((s) => s.name === label); n++) label = `${name} (${n})`;
    try {
      const found = parseBirdnet(text, label);
      if (found.length) added.push({ name: label, text, found });
      else problems.push(`${name}: ${tr("nenhuma detecção encontrada")}`);
    } catch (e) {
      problems.push(`${name}: ${e.message}`);
    }
  }
  fail(problems.join(". "));
  if (!added.length) return;
  if (isExample()) api.useSnapshot(); // sai do exemplo: descarta as respostas gravadas
  state.sources = [...kept, ...added];
  remember();
  show(kept.length > 0);
}
async function openFiles(files) {
  addSources(await Promise.all([...files].map(async (f) => ({ name: f.name, text: await f.text() }))));
}

async function example() {
  $("welcome").hidden = true;
  $("workspace").hidden = false;
  if (!state.raw.length) skeletons();
  fail("");
  try {
    const [{ exampleCsv }, snapshot] = await Promise.all([
      import("./example.js"),
      fetch("data/example.json").then((r) => r.json()).catch(() => ({})), // sem ele, consulta as fontes ao vivo
    ]);
    api.useSnapshot(snapshot);
    const text = exampleCsv();
    state.sources = [{ name: "Dados fictícios de exemplo", text, found: parseBirdnet(text, "exemplo"), example: true }];
  } catch {
    fail(tr("Não foi possível carregar o exemplo."));
  }
  show();
}

/** Página sem dados: é assim que ela sempre começa. */
function welcome() {
  Object.assign(state, { sources: [], raw: [], source: "", repeated: 0, shared: 0 });
  $("report").disabled = $("export").disabled = true;
  $("workspace").hidden = true;
  $("welcome").hidden = false;
  renderSources();
  let last = [];
  try { last = JSON.parse(localStorage.getItem(LAST)) || []; } catch {}
  $("welcome").replaceChildren(h("div", { class: "drop" },
    h("h2", {}, tr("Abra seus CSVs do BirdNET para começar")),
    h("p", {}, tr("Arraste um ou mais arquivos para esta página ou escolha no seu computador. Eles são reunidos em um só painel, e você pode adicionar outros depois.")),
    h("div", { class: "drop-actions" },
      h("button", { type: "button", class: "drop-main", onclick: () => $("file").click() }, tr("Escolher CSV")),
      last.length > 0 && h("button", { type: "button", id: "reopen", "data-tip": last.map((s) => s.name).join(", "), onclick: () => addSources(last) }, last.length > 1 ? tr("Reabrir os últimos {n} arquivos", { n: last.length }) : tr("Reabrir {nome}", { nome: last[0].name })),
      h("button", { type: "button", onclick: example }, tr("Ver com dados de exemplo"))),
    h("p", { class: "drop-note" }, tr("Os arquivos são lidos no navegador e não são enviados a nenhum servidor; só os nomes das espécies são consultados no iNaturalist, NCBI, SALVE e IUCN."))));
}

// ---------- Filtro e agregação ----------

function update() {
  const min = +$("confidence").value;
  $("confidence-value").textContent = `${Math.round(min * 100)}%`;

  state.pool = [...new Set(state.raw.filter((d) => d.conf >= min).map((d) => d.sci))];
  state.audios = [...new Set(state.raw.map((d) => d.file))];
  const { audio } = state.filters;
  const base = state.raw.filter((d) => d.conf >= min && (!audio.size || audio.has(baseName(d.file))));
  // Cada painel mostra as contagens que restam com os filtros dos outros.
  state.all = summarize(base);
  state.forStatus = state.all.filter((s) => passes(s.sci, STATUS));
  state.forTaxa = state.all.filter((s) => passes(s.sci, RANKS));
  const kept = new Set(state.all.filter((s) => passes(s.sci)).map((s) => s.sci));
  state.visible = base.filter((d) => kept.has(d.sci));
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
  renderFilterPanel();
  renderAudios();
  showDetail();
  sources.kick();
  dropTips();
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
  $("total-hits").textContent = num(state.total);
  $("counts").textContent = [plural(state.files.length, "áudio", "áudios"), plural(state.species.filter((s) => api.isSpecies(s.sci)).length, "espécie", "espécies")].join(" · ");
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
    h("span", { class: "flex items-center gap-1.5" }, tr("Detecções por dia e hora"), h("span", { class: "text-xs font-normal text-muted", id: "totals" }, tr("{a} em {b}", { a: num(state.total), b: plural(state.files.length, "áudio", "áudios") })),
      info(tr("Uma detecção é uma espécie em um áudio. As barras somam cada hora do dia; os quadrados mostram cada dia. Clique em um quadrado para ir até os áudios."))),
    days.size > 0 && h("span", { class: "flex items-center gap-0.5 text-xs font-normal text-muted", "aria-hidden": "true" }, tr("menos"), h("span", { class: "w-1" }), RAMP.map((c) => h("span", { class: "h-2.5 w-3", style: `background:${c}` })), h("span", { class: "w-1" }), tr("mais")));
  if (!days.size) {
    $("activity").replaceChildren(title, h("p", { class: "text-sm text-muted" }, state.visible.length ? tr("Os nomes dos áudios não trazem data e hora (AAAAMMDD_HHMMSS).") : tr("Nenhuma detecção com esses filtros.")));
    return;
  }
  const top = Math.max(...hours);
  const max = Math.max(...[...days.values()].flatMap((d) => d.hours));
  const axis = (text) => h("span", { class: "self-end text-xs leading-[15px] text-muted" }, text);
  $("activity").replaceChildren(title,
    h("div", { class: "grid max-h-60 min-h-0 flex-1 grid-rows-[minmax(44px,1fr)] auto-rows-[15px] grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-px overflow-y-auto md:gap-0.5" },
      axis(tr("Total")),
      hours.map((n, i) => h("span", { class: "group flex items-end", "data-tip": tr("{h}: {n} no total", { h: hh(i), n: plural(n, "detecção", "detecções") }) },
        h("span", { class: "w-full rounded-t-[3px] bg-blue group-hover:bg-blue-dark", style: `height:${(n / top) * 100}%` }))),
      [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, d]) => [
        axis(d.label),
        d.hours.map((n, i) => n
          ? h("button", { type: "button", class: "h-[15px] hover:outline hover:outline-2 hover:outline-ink", style: `background:${shade(n, max)}`, "data-cell": `${day} ${i}`, "data-tip": `${d.label}, ${hh(i)}: ${tr("{a} em {b}", { a: plural(n, "detecção", "detecções"), b: plural(d.audios[i], "áudio", "áudios") })}. ${tr("Clique para ver.")}`, "aria-label": `${d.label}, ${hh(i)}: ${plural(n, "detecção", "detecções")}`, onclick: () => goToHour(day, i) })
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
    const note = !waiting ? tr(label) : st === "failed" || st === "offline" ? textButton(`${tr(WAITING[st])}, ${tr("tentar de novo")}`, () => sources.retry(source))
      : `${tr("{a} de {b}", { a: done, b: names.length })}${st === "paused" ? `, ${tr(WAITING.paused)}` : ""}`;
    return h("tr", { class: "border-t border-line", "data-row": source },
      h("th", { scope: "row", class: "text-left font-bold" }, SOURCES[source], h("span", { class: "block text-xs font-normal text-muted" }, note)),
      codes.map((c) => {
        const n = counts[source][c], on = state.filters[source].has(c);
        return h("td", { class: "p-0.5 text-center" }, n ? h("button", {
          type: "button", class: "h-full min-h-9 w-full rounded text-lg font-bold hover:bg-faint aria-pressed:bg-ink aria-pressed:text-white", "aria-pressed": String(on), "data-source": source, "data-code": c,
          "aria-label": `${SOURCES[source]}, ${category(c)}: ${plural(n, "espécie", "espécies")}`, "data-tip": `${category(c)}: ${plural(n, "espécie", "espécies")}. ${tr("Clique para filtrar.")}`,
          onclick: () => only(source, c, STATUS),
        }, num(n)) : waiting ? skeleton("mx-auto h-4 w-4") : h("span", { class: "text-lg text-[#8b949e]" }, "0"));
      }));
  };
  // As linhas dividem por igual a altura do mapa de horários ao lado.
  swap($("conservation"), h("table", { class: "h-full w-full table-fixed border-collapse" },
    h("thead", {}, h("tr", { class: "h-9" }, h("td", { class: "w-[74px]" }), codes.map((c) => h("th", { scope: "col", class: "pb-1.5" },
      h("span", { class: `mx-auto grid size-7 place-items-center rounded-full text-xs ${colorOf(c)}`, "data-tip": category(c), "aria-label": category(c) }, c === "none" ? "–" : c))))),
    h("tbody", {}, row("salve", tr("Brasil")), row("iucn", tr("global")))));
}

// ---------- Taxonomia ----------

const dot = (source, sci) => {
  const code = codeOf(source, sci);
  return h("span", { class: `size-3 rounded-full ${code ? colorOf(code) : "animate-pulse bg-skeleton"}`, "data-tip": `${SOURCES[source]}: ${code ? category(code) : tr("Consultando…")}` });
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
  $("taxa-note").replaceChildren(sources.stateOf("ncbi") === "failed" ? textButton(tr("NCBI falhou, tentar de novo"), () => sources.retry("ncbi"))
    : waiting ? tr("Consultando, faltam {n} espécies", { n: waiting }) : `${plural(total.family.size, "família", "famílias")}, ${plural(total.genus.size, "gênero", "gêneros")}, ${plural(total.species.size, "espécie", "espécies")}`);
  if (!root.size) { $("taxa").replaceChildren(...(waiting ? taxaSkeleton() : [])); return; }

  const term = $("taxa-search").value.trim();
  const last = (name) => [NOISE, UNPLACED].includes(name);
  const alphabetical = (nodes) => [...nodes].sort(([a], [b]) => last(a) - last(b) || tr(a).localeCompare(tr(b), locale()));
  const hits = (name, node) => includes(tr(name), term) || (node.rank === "species" && includes(speciesNames(name), term));
  const item = (name, node, genus) => {
    const { rank } = node, leaf = rank === "species";
    const label = leaf && !term && name.startsWith(`${genus} `) ? name.replace(genus, `${genus[0]}.`) : name;
    const common = leaf && term && !includes(name, term) && includes(speciesNames(name), term) && speciesNames(name);
    return h("button", {
      type: "button", "data-rank": rank, "data-sci": leaf ? name : null, "aria-pressed": String(state.filters[rank].has(name)), "aria-current": leaf && name === state.selected ? "true" : null,
      "aria-label": leaf ? name : `${tr(name)}: ${node.genera ? `${plural(node.genera, "gênero", "gêneros")}, ` : ""}${plural(node.species, "espécie", "espécies")}`,
      class: `grid w-full grid-cols-[minmax(0,1fr)_40px_40px] items-center py-[3px] pr-4 text-left hover:bg-faint aria-pressed:!bg-ink aria-pressed:!text-white [&[aria-pressed=true]_mark]:text-ink ${TAXON[rank]}`,
      onclick: () => only(rank, name, RANKS),
    }, h("span", { class: "break-words" }, mark(tr(label), term), common && h("span", { class: "block text-xs not-italic" }, mark(common, term))),
      leaf ? api.isSpecies(name) && h("span", { class: "col-span-2 flex justify-end gap-1.5" }, dot("salve", name), dot("iucn", name))
        : [h("span", { class: "text-right not-italic" }, node.genera ? num(node.genera) : ""), h("span", { class: "text-right not-italic" }, num(node.species))]);
  };
  // Na busca, mostra o que combina, os táxons acima e tudo que está dentro dele.
  const branch = (children, genus, inside) => alphabetical(children).flatMap(([name, node]) => {
    const hit = inside || !term || hits(name, node);
    const below = branch(node.children, node.rank === "genus" ? name : genus, hit);
    return hit || below.length ? [item(name, node, genus), ...below] : [];
  });
  const box = $("taxa"), scroll = box.dataset.term === term ? box.scrollTop : 0;
  const sections = alphabetical(root).map((entry) => branch([entry])).filter((x) => x.length).map((x) => h("section", {}, x));
  swap(box, ...(sections.length ? sections : [h("p", { class: "px-4 py-3 text-sm text-muted" }, tr("Nenhum táxon com “{term}”.", { term }))]));
  box.dataset.term = term;
  box.scrollTop = scroll;
}
const speciesNames = (sci) => (api.isSpecies(sci) ? [...new Set([api.commonOf(sci), state.common.get(sci)].filter(Boolean))].join(" · ") : "");

/** Sugestões da busca: táxons, espécies e áudios. */
function suggest(term) {
  const out = new Map(), add = (o, rank) => { if (!out.has(o.value)) out.set(o.value, { ...o, rank }); };
  for (const sci of state.pool || []) {
    const t = taxonOf(sci), names = speciesNames(sci);
    for (const r of ["order", "family", "genus"]) if (t[r] && includes(t[r], term)) add({ value: t[r], kind: tr(GROUPS[r]), group: r }, 0);
    if (includes(sci, term) || includes(names, term)) add({ value: sci, note: names, kind: tr(api.isSpecies(sci) ? tr("Espécie") : tr("Som")), group: "species" }, 1);
  }
  for (const file of state.audios || []) if (includes(baseName(file), term)) add({ value: baseName(file), kind: tr("Áudio"), group: "audio" }, 2);
  const starts = (o) => (includes(o.value.slice(0, term.length), term) ? 0 : 1);
  return [...out.values()].sort((a, b) => starts(a) - starts(b) || a.rank - b.rank || a.value.localeCompare(b.value)).slice(0, 10);
}

/** Filtros ativos, sempre visíveis e removíveis. */
function renderFilters() {
  const chip = (label, clear) => h("button", { type: "button", class: "rounded bg-ink px-2.5 py-0.5 font-semibold text-white", "aria-label": tr("Remover filtro {f}", { f: label }), onclick: () => { clear(); update(); } }, label, h("span", { class: "ml-2", "aria-hidden": "true" }, "×"));
  const active = Object.keys(GROUPS).flatMap((g) => [...state.filters[g]].map((v) => [g, v]));
  const chips = active.map(([g, v]) => chip(RANKS.includes(g) || ["threat", "audio"].includes(g) ? tr(v) : `${tr(GROUPS[g])}: ${labelOf(g, v)}`, () => state.filters[g].delete(v)));
  $("filters").hidden = !chips.length;
  $("filters").replaceChildren(tr("Filtrando por"), ...chips, ...(chips.length > 1 ? [textButton(tr("Limpar todos"), () => { clearFilters(); update(); })] : []));
  $("filter-button").dataset.active = String(active.length > 0);
  $("filter-button").textContent = active.length ? `${tr("Filtros")} (${active.length})` : tr("Filtros");
}

/** Lista com caixas de seleção. Redesenha só as opções, para não perder a busca nem o foco. */
let optionTerm = "";
function renderFilterPanel() {
  const panel = $("filter-panel");
  if (panel.hidden) return;
  if (!panel.childElementCount) {
    const input = h("input", { type: "search", placeholder: tr("Buscar filtro"), "aria-label": tr("Buscar filtro"), class: "h-8 w-full rounded border border-[#8b949e] px-2" });
    input.addEventListener("input", () => { optionTerm = input.value.trim(); renderFilterPanel(); });
    panel.append(h("div", { class: "border-b border-line p-2.5" }, input), h("div", { "data-options": "", class: "max-h-[min(420px,55vh)] overflow-y-auto px-2.5 pb-2.5" }),
      h("div", { class: "flex justify-between border-t border-line px-2.5 py-2" }, textButton(tr("Limpar filtros"), () => { clearFilters(); update(); }), textButton(tr("Fechar"), () => { closeFilters(); $("filter-button").focus(); })));
  }
  const box = panel.querySelector("[data-options]"), scroll = box.scrollTop, focused = box.contains(document.activeElement) && document.activeElement.dataset.key;
  const groups = ["salve", "iucn", "trendSalve", "trendIucn", "threat", "order", "family"].map((g) => {
    const counts = new Map([...state.filters[g]].map((v) => [v, 0]));
    for (const { sci } of state.all) if (passes(sci, RANKS.includes(g) ? RANKS : [g])) for (const v of valuesOf(g, sci)) if (v) counts.set(v, (counts.get(v) || 0) + 1);
    const order = STATUS.includes(g) ? (a, b) => RANK.indexOf(a) - RANK.indexOf(b) : (a, b) => labelOf(g, a).localeCompare(labelOf(g, b), locale());
    const values = [...counts.keys()].filter((v) => !optionTerm || includes(labelOf(g, v), optionTerm) || includes(tr(GROUPS[g]), optionTerm)).sort(order);
    return values.length && h("div", { role: "group", "aria-label": tr(GROUPS[g]), class: "pt-3" }, h("p", { class: "pb-0.5 font-bold" }, tr(GROUPS[g])), values.map((v) =>
      h("label", { class: "flex cursor-pointer items-center gap-2 py-0.5 hover:bg-faint" },
        h("input", { type: "checkbox", class: "size-4 shrink-0 accent-blue", checked: state.filters[g].has(v), "data-key": `${g}:${v}`, onchange: (e) => { state.filters[g][e.target.checked ? "add" : "delete"](v); update(); } }),
        STATUS.includes(g) && h("span", { class: `size-3 shrink-0 rounded-full ${colorOf(v)}` }),
        h("span", { class: "min-w-0 flex-1" }, mark(labelOf(g, v), optionTerm)), h("span", { class: "text-xs text-muted" }, num(counts.get(v))))));
  }).filter(Boolean);
  box.replaceChildren(...(groups.length ? groups : [h("p", { class: "pt-3 text-sm text-muted" }, tr("Nenhum filtro com esse nome."))]));
  box.scrollTop = scroll;
  if (focused) [...box.querySelectorAll("[data-key]")].find((x) => x.dataset.key === focused)?.focus();
}
function closeFilters() {
  $("filter-panel").hidden = true;
  $("filter-button").setAttribute("aria-expanded", "false");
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
    new Date(y, m - 1, d).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    h("span", { class: "ml-2.5 text-sm font-normal text-muted" }, `${plural(files.length, tr("áudio"), tr("áudios"))}, ${plural(species.size, tr("espécie"), tr("espécies"))}`));
}

function audio({ file, species }) {
  const at = recordedAt(file);
  return h("article", { class: "scroll-mt-9 gap-x-3 border-b border-line md:grid md:grid-cols-[116px_minmax(0,1fr)]", "data-audio": "" },
    h("header", { class: "flex min-w-0 items-baseline gap-2.5 px-4 pt-2 md:block md:pr-0", "data-tip": file },
      h("h4", { class: "truncate text-lg font-bold leading-tight" }, at ? at.time : mark(baseName(file), state.term)), at && h("p", { class: "truncate text-xs text-muted" }, mark(baseName(file).replace(/\.\w+$/, ""), state.term))),
    h("div", { class: "divide-y divide-faint" }, species.map((s) => row(s))));
}

function row(s) {
  const photo = roundPhoto(s.sci), real = api.isSpecies(s.sci);
  const names = h("span", { class: "min-w-0" }), cells = STATUS.map(() => h("span", { class: "flex flex-col items-center gap-0.5 self-start pt-1 text-center" }));
  const extra = [tr("Ameaças"), tr("Ações")].map((label) => ({ label, el: h("span", { class: "col-start-2 -col-end-1 min-w-0 text-xs xl:col-auto xl:self-start xl:pt-1" }) }));
  const el = h("button", {
    type: "button", "data-sci": s.sci, "aria-current": s.sci === state.selected ? "true" : null, "aria-haspopup": "dialog",
    class: `${isRow} grid w-full grid-cols-[64px_minmax(0,1fr)_48px_32px_32px] items-center gap-x-2.5 gap-y-1 px-4 py-2 text-left hover:bg-faint aria-[current=true]:bg-blue-pick md:grid-cols-[64px_minmax(0,1fr)_76px_60px_60px] md:gap-x-3 md:pl-0 xl:grid-cols-[64px_minmax(0,1.15fr)_76px_60px_60px_minmax(0,1fr)_minmax(0,1.1fr)]`,
    onclick: () => { select(s.sci); openSpecies(s.sci); },
  }, photo.el, names,
    h("span", { class: "self-start pt-1.5 text-center font-semibold" }, pct(s.max), minuteTrack(s.hits, state.end, "mt-1.5 group-hover/hit:bg-white group-aria-[current=true]/hit:bg-white")),
    cells, real && extra.map((x) => x.el));
  const view = { el, photo, paint() {
    const t = taxonOf(s.sci), hl = (text) => mark(text, state.term);
    photo.paint();
    names.replaceChildren(...[
      real && (t.order ? h("span", { class: "block text-xs text-muted" }, hl([t.id && t.order, t.family].filter(Boolean).join(" · ") || tr(UNPLACED))) : skeleton("mb-0.5 h-3 w-32")),
      h("span", { class: "line-clamp-2 font-semibold" }, hl(commonName(s))), h("i", { class: "block truncate text-sm text-muted" }, hl(s.sci))].filter(Boolean));
    if (!real) return;
    STATUS.forEach((source, i) => cells[i].replaceChildren(badge(source, s.sci), trend(source, s.sci)));
    const threats = threatsOf(s.sci), actions = actionsOf(s.sci);
    paintExtra(extra[0], threats.list.length && [[null, threats.list.map((x) => tr(x.group))]], threats.waiting, threats.list.map((x) => `${tr(x.group)} (${x.sources.join(tr(" e "))})`).join("; "));
    const lines = [[tr("Necessárias"), actions.needed], [tr("Existentes"), actions.existing]].filter(([, l]) => l.length);
    paintExtra(extra[1], lines.length && lines, actions.waiting, lines.map(([k, l]) => `${k}: ${l.join(", ")}`).join(". "));
  } };
  view.paint();
  if (!rows.has(s.sci)) rows.set(s.sci, []);
  rows.get(s.sci).push(view);
  el.view = view;
  if (api.isSpecies(s.sci)) watcher.observe(el);
  return el;
}

function paintExtra({ el, label }, lines, waiting, tip) {
  el.classList.toggle("max-xl:hidden", !lines);
  if (lines) el.setAttribute("data-tip", tip); else el.removeAttribute("data-tip");
  el.replaceChildren(...(lines ? [h("span", { class: "line-clamp-4" }, h("b", { class: "xl:hidden" }, `${label}: `), lines.map(([k, l], i) => [i > 0 && " ", k && h("b", { class: "font-semibold" }, `${k}: `), l.join(", "), i < lines.length - 1 && "."]))]
    : [waiting ? skeleton("h-3 w-4/5") : h("span", { class: "text-muted" }, tr("Sem registro"))]));
}

function goToHour(day, hour) {
  const i = state.files.findIndex(({ file }) => recordedAt(file)?.day === day && recordedAt(file).hour === hour);
  if (i < 0) return;
  if (i + 10 > shown) appendAudios(i + CHUNK);
  $("audios").querySelectorAll("[data-audio]")[i].scrollIntoView({ block: "start" });
}

// Só as linhas visíveis têm prioridade nas consultas.
const onScreen = new Set();
const watcher = new IntersectionObserver((entries) => {
  for (const e of entries) onScreen[e.isIntersecting ? "add" : "delete"](e.target);
  sources.kick();
}, { rootMargin: "100px" });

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
  openModal(state.species.find((s) => s.sci === sci), { files: state.files, end: state.end, report: (s, button, area) => report(button, s.sci, area) });
}

/** Pergunta o idioma do relatório; devolve null se a pessoa desistir. O da página já vem em foco. */
function askLanguage() {
  const dialog = $("report-lang");
  dialog.replaceChildren(
    h("div", { class: "flex items-start gap-4" }, h("h2", { id: "report-lang-title" }, tr("Em qual idioma você quer o relatório?")),
      h("button", { type: "button", class: "species-close", "aria-label": tr("Fechar"), onclick: () => dialog.close() }, "×")),
    h("div", { class: "report-langs" }, Object.entries(LANGS).map(([code, [name, flag]]) => h("button", { type: "button", lang: code, "data-report": code, onclick: () => dialog.close(code) },
      h("img", { src: `img/flags/${flag}.png`, alt: "", width: 36 }), name))));
  dialog.returnValue = "";
  dialog.showModal();
  dialog.querySelector(`[data-report="${getLang()}"]`).focus();
  return new Promise((done) => dialog.addEventListener("close", () => done(dialog.returnValue || null), { once: true }));
}

async function report(button, only, area) {
  const lang = await askLanguage();
  if (!lang) return;
  const label = button.textContent;
  button.disabled = true;
  button.textContent = tr("Gerando PDF…");
  try {
    // Nomes, filtros e datas são traduzidos só na hora de desenhar, no idioma do relatório.
    const { source } = state, confidence = $("confidence-value").textContent, chosen = Object.keys(GROUPS).filter((g) => state.filters[g].size).map((g) => [g, [...state.filters[g]]]);
    const { createReport } = await import("./report.js");
    await createReport({
      files: state.files, species: state.species, source: () => tr(source), only, area, lang,
      filters: () => [`${tr("Confiança mínima")}: ${confidence}`, ...chosen.map(([g, values]) => `${tr(GROUPS[g])}: ${values.map((v) => labelOf(g, v)).join(", ")}`)],
    });
    button.textContent = label;
  } catch (e) {
    console.error(e);
    button.textContent = tr("Falha ao gerar, tentar de novo");
  }
  button.disabled = false;
}

// ---------- Eventos ----------

let summaryTimer;
/** Chamado quando uma consulta responde: atualiza só o que depende daquelas espécies. */
function changed(names) {
  for (const n of names) for (const v of rows.get(n) || []) v.paint();
  repaint(names);
  refreshExport();
  dropTips();
  summaryTimer ??= setTimeout(() => { summaryTimer = null; if (state.raw.length) { renderConservation(); renderTaxa(); renderFilterPanel(); } }, 250);
}

let frame;
const queueUpdate = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
$("confidence").addEventListener("input", queueUpdate);
/** Digitar mostra o que combina na árvore e destaca o termo nas linhas; escolher uma sugestão filtra a página. */
function typed() {
  state.term = $("taxa-search").value.trim();
  if (!state.raw.length) return;
  renderTaxa();
  for (const views of rows.values()) for (const v of views) v.paint();
}
$("taxa-search").addEventListener("input", typed);
combo($("taxa-search"), suggest, (o) => { state.term = o.value; if (o.group === "audio") $("taxa-search").value = ""; clearFilters([...RANKS, "audio"]); state.filters[o.group].add(o.value); update(); });
for (const [code, [name, flag]] of Object.entries(LANGS)) $("lang").append(h("button", {
  type: "button", lang: code, "data-lang": code, "data-tip": name, "aria-label": name, "aria-pressed": String(code === getLang()),
  class: "flex h-full items-center gap-1.5 rounded-sm px-2 text-xs font-semibold text-muted hover:bg-faint aria-pressed:bg-faint aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_#8b949e]",
}, h("img", { src: `img/flags/${flag}.png`, alt: "", width: 18 }), code.toUpperCase()));
$("lang").addEventListener("click", (e) => {
  const picked = e.target.closest("[data-lang]")?.dataset.lang;
  if (!picked || picked === getLang()) return;
  setLang(picked);
  for (const b of $("lang").children) b.setAttribute("aria-pressed", String(b.dataset.lang === picked));
  forgetDates();
  translatePage();
  closeFilters();
  $("filter-panel").replaceChildren();
  $("modal").replaceChildren();
  $("filter-button").textContent = tr("Filtros");
  fail("");
  if (!state.raw.length) return welcome();
  renderSources();
  update();
});
$("example").addEventListener("click", example);
$("clear").addEventListener("click", () => { state.sources = []; remember(); fail(""); welcome(); });
$("tour").addEventListener("click", async () => {
  savedView = null; layout({ left: true, right: true, charts: true });
  if (!state.raw.length) await example();
  (await import("./tour.js")).startTour();
});
$("filter-button").addEventListener("click", () => {
  if (!$("filter-panel").hidden) return closeFilters();
  if (!state.raw.length) return;
  $("filter-panel").hidden = false;
  $("filter-button").setAttribute("aria-expanded", "true");
  renderFilterPanel();
  $("filter-panel").querySelector("input").focus();
});
addEventListener("pointerdown", (e) => { if (!e.target.closest("#filter-panel, #filter-button")) closeFilters(); });
$("filter-panel").addEventListener("keydown", (e) => { if (e.key === "Escape") { closeFilters(); $("filter-button").focus(); } });
$("report").addEventListener("click", (e) => report(e.currentTarget));
$("report-lang").addEventListener("click", (e) => { if (e.target === $("report-lang")) $("report-lang").close(); });
$("export").addEventListener("click", () => openExport(state.files));
$("export-modal").addEventListener("click", (e) => { if (e.target === $("export-modal")) $("export-modal").close(); });
$("file").addEventListener("change", async (e) => { await openFiles(e.target.files); e.target.value = ""; });
$("modal").addEventListener("click", (e) => { if (e.target === $("modal")) $("modal").close(); });
const dragging = (on) => { document.body.style.outline = on ? "4px solid #2370cd" : ""; document.body.style.outlineOffset = "-4px"; };
addEventListener("dragover", (e) => { e.preventDefault(); dragging(true); });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) dragging(false); });
addEventListener("drop", (e) => { e.preventDefault(); dragging(false); openFiles(e.dataTransfer.files); });

// Dicas de tudo que tem data-tip, inclusive o que ainda vai ser criado.
window.tippy?.delegate(document.body, {
  target: "[data-tip]", theme: "aiai", maxWidth: 320, delay: [120, 0], duration: [120, 80], ignoreAttributes: true, allowHTML: false,
  appendTo: (el) => el.closest("dialog") || document.body, // o modal fica acima da página
  onShow(tip) {
    const text = tip.reference.getAttribute("data-tip");
    if (!text || !tip.reference.isConnected) return false;
    tip.setContent(text);
  },
});
/** Fecha a dica cujo elemento foi redesenhado. */
const dropTips = () => { for (const el of document.querySelectorAll("[data-tippy-root]")) if (!el._tippy.reference.isConnected) el._tippy.destroy(); };

sources.start({
  wanted: () => [...new Set([state.selected, ...state.all.map((s) => s.sci)])].filter(Boolean),
  onScreen: () => [...new Set([...onScreen].map((el) => el.dataset.sci))],
  changed,
});
translatePage();
welcome();

// ---------- Painéis ----------

/** No celular, a taxonomia começa recolhida. */
const treeToggle = h("button", { type: "button", id: "tree-toggle", "aria-controls": "taxa", "aria-expanded": "false", "aria-labelledby": "t-taxa", onclick: () => {
  const open = treeToggle.getAttribute("aria-expanded") !== "true";
  treeToggle.setAttribute("aria-expanded", String(open));
  treeToggle.textContent = open ? "⌃" : "⌄";
} }, "⌄");
$("t-taxa").parentElement.append(treeToggle);

const PANELS = { left: "without-left", right: "without-right", charts: "compact" }; // classe quando escondido
let view = { left: true, right: true, charts: false }, savedView = null;
function layout(next) {
  view = next;
  for (const [key, hidden] of Object.entries(PANELS)) {
    $("workspace").classList.toggle(hidden, !view[key]);
    $(`view-${key}`).setAttribute("aria-expanded", String(view[key]));
  }
  $("view-focus").setAttribute("aria-pressed", String(Boolean(savedView)));
  const label = $("view-focus").querySelector("span");
  label.dataset.t = savedView ? "Restaurar" : "Foco";
  label.textContent = tr(label.dataset.t);
}
for (const key of Object.keys(PANELS)) $(`view-${key}`).addEventListener("click", () => {
  savedView = null;
  layout({ ...view, [key]: !view[key] });
});
$("view-focus").addEventListener("click", () => {
  const previous = savedView;
  savedView = previous ? null : view;
  layout(previous || { left: false, right: false, charts: false });
});
layout(view);

// ---------- Logo ampliada ----------

const closeBrand = h("button", { type: "button", onclick: () => brandPreview.close() }, "×");
const brandPreview = h("dialog", { id: "brand-preview", "aria-label": "AIAI - Acoustic Identification Artificial Intelligence", onclick: (e) => { if (e.target === brandPreview) brandPreview.close(); } }, closeBrand, h("img", { src: "img/AIAI-completa.svg", alt: "AIAI - Acoustic Identification Artificial Intelligence" }));
document.body.append(brandPreview);
$("brand").addEventListener("click", () => {
  closeBrand.setAttribute("aria-label", tr("Fechar"));
  brandPreview.showModal();
});
