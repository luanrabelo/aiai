// Baixar CSV: escolha das colunas, prévia e arquivo com os dados do BirdNET e das fontes.
import { h, category, num, plural, baseName, recordedAt, seconds, SOURCES, TRENDS } from "./util.js";
import { getLang, tr } from "./i18n.js";
import * as api from "./api.js";
import { actionsOf, codeOf, loadNames, nameIn, taxonOf, threatsOf, trendOf, NOISE, UNPLACED } from "./sources.js";

const PREVIEW = 60, SAVED = "webird:csv";

const taxon = (rank) => (r) => { const v = taxonOf(r.sci)[rank]; return v === NOISE || v === UNPLACED ? tr(v) : v; };
const status = (source) => (r) => { const c = r.real && codeOf(source, r.sci); return r.real ? (!c ? tr("não consultado") : c === "none" ? tr("sem ficha") : c) : ""; };
const statusName = (source) => (r) => { const c = r.real && codeOf(source, r.sci); return c && c !== "none" ? category(c) : ""; };
const trendName = (source) => (r) => tr((r.real && TRENDS[trendOf(source, r.sci)]?.text) || "");
const salve = (r) => (r.real && api.peek("salve", r.sci)) || {}, iucn = (r) => (r.real && api.peek("iucn", r.sci)) || {};

/** Colunas na ordem do arquivo: [id, título, valor, vem marcada?, só neste tipo de linha]. */
const GROUPS = [
  ["Gravação", [
    ["audio", "Áudio", (r) => baseName(r.file), true],
    ["date", "Data", (r) => recordedAt(r.file)?.day, true],
    ["time", "Hora", (r) => recordedAt(r.file)?.time, true],
    ["path", "Caminho do arquivo", (r) => r.file],
  ]],
  ["Taxonomia", [
    ["kingdom", "Reino", taxon("kingdom")], ["phylum", "Filo", taxon("phylum")], ["class", "Classe", taxon("class")],
    ["order", "Ordem", taxon("order"), true], ["family", "Família", taxon("family"), true], ["genus", "Gênero", taxon("genus"), true],
    ["species", "Espécie", (r) => r.sci, true],
    ["portuguese", "Nome comum em português", (r) => (r.real ? nameIn(r, "pt") : tr("Som não biológico")), true],
    ["common", "Nome comum no BirdNET", (r) => r.common],
    ["taxid", "TaxID do NCBI", (r) => r.real && api.peek("ncbi", r.sci)?.id],
  ]],
  ["Detecção", [
    ["spans", "Trechos na gravação", (r) => [...new Set(r.hits.map((d) => d.start).sort((a, b) => a - b).map(seconds))].join("; "), true, "species"],
    ["hits", "Número de trechos", (r) => r.hits.length, false, "species"],
    ["start", "Início (s)", (r) => r.hits[0].start, true, "hit"], ["end", "Fim (s)", (r) => r.hits[0].end, true, "hit"],
    ["confidence", "Confiança", (r) => r.max, true],
  ]],
  ["SALVE (Brasil)", [
    ["salve", "SALVE: categoria", status("salve"), true], ["salveName", "SALVE: nome da categoria", statusName("salve")], ["salveCriteria", "SALVE: critérios", (r) => salve(r).criteria],
    ["salveTrend", "SALVE: tendência populacional", trendName("salve"), true], ["salvePeriod", "SALVE: avaliação", (r) => salve(r).period],
    ["biomes", "SALVE: biomas", (r) => salve(r).biomes?.map((b) => tr(b)).join("; ")], ["states", "SALVE: estados", (r) => salve(r).states?.join("; ")],
    ["salveUrl", "SALVE: link da ficha", (r) => salve(r).doi && `https://doi.org/${salve(r).doi}`],
  ]],
  ["IUCN (global)", [
    ["iucn", "IUCN: categoria", status("iucn"), true], ["iucnName", "IUCN: nome da categoria", statusName("iucn")], ["iucnCriteria", "IUCN: critérios", (r) => iucn(r).criteria],
    ["iucnTrend", "IUCN: tendência populacional", trendName("iucn"), true], ["iucnYear", "IUCN: publicação", (r) => iucn(r).year], ["iucnUrl", "IUCN: link da avaliação", (r) => iucn(r).url],
  ]],
  ["Ameaças e ações", [
    ["threats", "Ameaças", (r) => r.real && threatsOf(r.sci).list.map((t) => tr(t.group)).join("; "), true],
    ["needed", "Ações necessárias", (r) => r.real && actionsOf(r.sci).needed.join("; ")],
    ["existing", "Ações existentes", (r) => r.real && actionsOf(r.sci).existing.join("; ")],
  ]],
];
const COLUMNS = GROUPS.flatMap(([, list]) => list);

/** "hit": uma linha por trecho, como no CSV do BirdNET; "species": uma linha por espécie em cada áudio. */
const rowsOf = (files, unit) => files.flatMap(({ file, species }) => species.flatMap((s) => {
  const row = { file, sci: s.sci, common: s.common, real: api.isSpecies(s.sci) };
  return unit === "hit" ? [...s.hits].sort((a, b) => a.start - b.start).map((d) => ({ ...row, hits: [d], max: d.conf })) : [{ ...row, hits: s.hits, max: s.max }];
}));

/** Vírgula decimal com ponto e vírgula; com tab, a do idioma da página. */
const decimalComma = (sep) => sep === ";" || (sep === "\t" && getLang() !== "en");

function csvText(rows, columns, { sep, blank }) {
  const cell = (v) => {
    if (typeof v === "number") return Number.isFinite(v) ? String(v).replace(".", decimalComma(sep) ? "," : ".") : "";
    let text = v ? String(v) : "";
    if (sep === "\t") text = text.replace(/\s+/g, " ").trim(); // nenhum texto pode ter o próprio separador
    if (/^[=+@\t]/.test(text)) text = `'${text}`; // a planilha não deve executar o texto como fórmula
    return /["\r\n]/.test(text) || text.includes(sep) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = rows.map((r, i) => columns.map(([id, , get]) => (blank && id === "audio" && rows[i - 1]?.file === r.file ? "" : cell(get(r)))).join(sep));
  return `\uFEFF${[columns.map(([, title]) => cell(tr(title))).join(sep), ...lines].join("\r\n")}\r\n`;
}

let live = null;
/** Redesenha a prévia quando chega uma resposta das fontes. */
export const refreshExport = () => live?.();

export function openExport(files) {
  const dialog = document.getElementById("export-modal");
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SAVED)) || {}; } catch {}
  const options = { unit: "species", sep: getLang() === "en" ? "," : ";", blank: false, ...saved.options };
  const picked = new Set(saved.picked || COLUMNS.filter((c) => c[3]).map((c) => c[0]));
  const columnsNow = () => COLUMNS.filter(([id, , , , unit]) => picked.has(id) && (!unit || unit === options.unit));
  const sci = [...new Set(files.flatMap((f) => f.species.map((s) => s.sci)))].filter(api.isSpecies);
  let rows = rowsOf(files, options.unit);

  const list = h("div", { class: "export-columns" }), table = h("div", { class: "export-table", tabIndex: 0, role: "region", "aria-label": tr("Prévia") });
  const note = h("p", { class: "text-sm text-muted", "aria-live": "polite" }), waiting = h("p", { class: "export-wait", hidden: true });
  const save = h("button", { type: "button", class: "species-pdf", onclick: () => {
    const url = URL.createObjectURL(new Blob([csvText(rows, columnsNow(), options)], { type: "text/csv;charset=utf-8" }));
    h("a", { href: url, download: options.sep === "\t" ? "webird.tsv" : "webird.csv" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } }, tr("Baixar CSV"));

  function preview() {
    const columns = columnsNow(), shown = rows.slice(0, PREVIEW);
    const missing = sci.filter((n) => !api.peek("salve", n) || !api.peek("iucn", n) || !api.peek("ncbi", n)).length;
    waiting.hidden = !missing;
    waiting.textContent = tr("Ainda faltam respostas das fontes para {n}. A prévia se completa sozinha; se baixar agora, esses campos vão sem os dados.", { n: plural(missing, "espécie", "espécies") });
    note.textContent = [plural(rows.length, "linha", "linhas"), plural(columns.length, "coluna", "colunas"), rows.length > PREVIEW && tr("prévia das primeiras {n}", { n: PREVIEW })].filter(Boolean).join(" · ");
    save.disabled = !columns.length || !rows.length;
    if (!columns.length) return table.replaceChildren(h("p", { class: "p-6 text-muted" }, tr("Marque pelo menos uma coluna.")));
    const show = (v) => (typeof v === "number" ? (Number.isFinite(v) ? v.toLocaleString(decimalComma(options.sep) ? "pt-BR" : "en-US", { maximumFractionDigits: 4, useGrouping: false }) : "") : v || "");
    const body = shown.map((r, i) => {
      const first = shown[i - 1]?.file !== r.file;
      let span = 1;
      while (first && shown[i + span]?.file === r.file) span++;
      return h("tr", { class: first ? "first" : "" }, columns.map(([id, , get]) => (id === "audio" ? first && h("th", { scope: "row", rowSpan: span }, show(get(r))) : h("td", { class: id === "species" ? "italic" : "" }, show(get(r))))));
    });
    const { scrollLeft, scrollTop } = table;
    table.replaceChildren(h("table", {}, h("thead", {}, h("tr", {}, columns.map(([, title]) => h("th", { scope: "col" }, tr(title))))), h("tbody", {}, body)));
    Object.assign(table, { scrollLeft, scrollTop });
  }
  function changedChoice() {
    try { localStorage.setItem(SAVED, JSON.stringify({ picked: [...picked], options })); } catch {}
    preview();
  }
  function drawList() {
    list.replaceChildren(...GROUPS.map(([title, all]) => {
      const usable = all.filter(([, , , , unit]) => !unit || unit === options.unit), full = usable.every(([id]) => picked.has(id));
      return h("fieldset", {}, h("legend", {}, tr(title)),
        h("button", { type: "button", "aria-label": `${tr(title)}: ${tr(full ? "Desmarcar todas" : "Marcar todas")}`, onclick: () => { for (const [id] of usable) picked[full ? "delete" : "add"](id); drawList(); changedChoice(); } }, tr(full ? "Desmarcar todas" : "Marcar todas")),
        usable.map(([id, name]) => h("label", {}, h("input", { type: "checkbox", checked: picked.has(id), "data-column": id, onchange: (e) => {
          picked[e.target.checked ? "add" : "delete"](id);
          drawList(); changedChoice();
          list.querySelector(`[data-column="${id}"]`).focus();
        } }), tr(name))));
    }));
  }
  const choice = (label, key, values) => h("label", { class: "export-choice" }, h("span", {}, tr(label)), h("select", { onchange: (e) => {
    options[key] = e.target.value;
    if (key === "unit") { rows = rowsOf(files, options.unit); drawList(); }
    changedChoice();
  } }, values.map(([value, text]) => h("option", { value, selected: options[key] === value }, tr(text)))));

  dialog.replaceChildren(
    h("div", { class: "species-head" }, h("header", {},
      h("div", { class: "min-w-0 flex-1" }, h("h2", { id: "export-title" }, tr("Baixar CSV")), h("p", { class: "text-muted" }, tr("Escolha as colunas e confira a prévia. O arquivo segue os filtros da tela."))),
      h("button", { type: "button", class: "species-close", "aria-label": tr("Fechar"), onclick: () => dialog.close() }, "×"))),
    h("div", { class: "export-body" }, list, h("div", { class: "export-preview" }, h("div", { class: "export-options" },
      choice("Uma linha por", "unit", [["species", "espécie em cada áudio"], ["hit", "trecho detectado"]]),
      choice("Separador", "sep", [[";", "ponto e vírgula (Excel em português)"], [",", "vírgula"], ["\t", "tab (arquivo .tsv)"]]),
      h("label", { class: "export-check" }, h("input", { type: "checkbox", checked: options.blank, onchange: (e) => { options.blank = e.target.checked; changedChoice(); } }), tr("Escrever o áudio só na primeira linha dele"))),
      waiting, table)),
    h("div", { class: "export-foot" }, note, save));
  drawList();
  preview();
  dialog.showModal();
  let timer;
  live = () => { timer ??= setTimeout(() => { timer = null; if (dialog.open) preview(); }, 400); };
  dialog.addEventListener("close", () => { live = null; }, { once: true });
  loadNames(files.flatMap((f) => f.species), "pt").then(() => live?.());
}
