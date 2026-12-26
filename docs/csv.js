// Leitura de CSV do BirdNET (vírgula, ponto e vírgula ou tab; aspas; BOM).
import { tr } from "./i18n.js";

function parseRows(text) {
  text = text.replace(/^\uFEFF/, "");
  const header = text.slice(0, text.search(/\r?\n|$/));
  const sep = [",", ";", "\t"].sort((a, b) => header.split(b).length - header.split(a).length)[0];
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const number = (s) => (s?.trim() ? Number(s.trim().replace(",", ".")) : NaN);

/** Devolve as detecções; `fallbackFile` é usado quando não há coluna File. */
export function parseBirdnet(text, fallbackFile) {
  const [head = [], ...rows] = parseRows(text);
  const names = head.map((h) => h.trim().toLowerCase());
  const col = (name) => names.indexOf(name);
  const [start, end, sci, common, conf, file] =
    ["start (s)", "end (s)", "scientific name", "common name", "confidence", "file"].map(col);
  if (sci < 0 || conf < 0) {
    throw new Error(tr("O arquivo não parece ser do BirdNET. Colunas não encontradas: {cols}", { cols: [sci < 0 && "Scientific name", conf < 0 && "Confidence"].filter(Boolean).join(", ") }));
  }
  return rows
    .map((r) => ({
      start: number(r[start]),
      end: number(r[end]),
      sci: (r[sci] || "").trim(),
      common: (r[common] || "").trim(),
      conf: number(r[conf]),
      file: (r[file] || "").trim() || fallbackFile,
    }))
    .filter((d) => d.sci && Number.isFinite(d.conf));
}

/** Agrupa por File e, dentro de cada áudio, por espécie. */
export function groupByFile(detections) {
  const files = new Map();
  for (const d of detections) {
    if (!files.has(d.file)) files.set(d.file, new Map());
    const species = files.get(d.file);
    if (!species.has(d.sci)) species.set(d.sci, { sci: d.sci, common: d.common, max: 0, hits: [] });
    const s = species.get(d.sci);
    s.hits.push(d);
    s.max = Math.max(s.max, d.conf);
  }
  return [...files]
    .map(([file, species]) => ({ file, species: [...species.values()].sort((a, b) => b.max - a.max) }))
    .sort((a, b) => a.file.localeCompare(b.file, "pt-BR", { numeric: true }));
}
