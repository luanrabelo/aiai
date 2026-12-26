// Relatório em PDF das identificações, com os filtros que estão na tela.
import { CATEGORIES, TRENDS, RANK, num, pct, baseName, recordedAt, seconds } from "./util.js";
import * as api from "./api.js";
import { codeOf, commonName, taxonOf } from "./sources.js";

const script = (src) => new Promise((ok, fail) => {
  const el = document.createElement("script");
  el.src = src; el.onload = ok; el.onerror = () => fail(new Error(src));
  document.head.append(el);
});
let library;
const loadLibrary = () => (library ??= script("vendor/jspdf.umd.min.js").then(() => script("vendor/jspdf.plugin.autotable.min.js")).catch((e) => { library = null; throw e; }));

const status = (source, sci) => {
  if (!api.isSpecies(sci)) return "";
  const code = codeOf(source, sci);
  return !code ? "não consultado" : code === "none" ? "sem ficha" : code;
};
const trendText = (sci) => TRENDS[api.peek("iucn", sci)?.trend]?.text || (api.isSpecies(sci) ? "-" : "");

/** { files, species, source, filters, only }: `only` gera o relatório de uma espécie. */
export async function createReport({ files, species, source, filters, only }) {
  await loadLibrary();
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  const M = 14, W = 210 - 2 * M;
  let y = 18;
  const text = (value, size = 10, style = "normal", gap = 1.5) => {
    doc.setFont("helvetica", style).setFontSize(size);
    const lines = doc.splitTextToSize(value, W), step = size * 0.42;
    if (y + lines.length * step > 275) { doc.addPage(); y = 18; }
    doc.text(lines, M, y);
    y += lines.length * step + gap;
  };
  const table = (options) => {
    doc.autoTable({
      startY: y, margin: { left: M, right: M, top: 16, bottom: 22 }, theme: "grid",
      styles: { font: "helvetica", fontSize: 8, cellPadding: 1.4, textColor: 20, lineColor: 220, lineWidth: 0.1 },
      headStyles: { fillColor: [20, 24, 29], textColor: 255 }, ...options,
    });
    y = doc.lastAutoTable.finalY + 8;
  };
  const section = (title) => { if (y > 250) { doc.addPage(); y = 18; } text(title, 13, "bold", 2); };

  if (only) {
    species = species.filter((s) => s.sci === only);
    files = files.map((f) => ({ ...f, species: f.species.filter((s) => s.sci === only) })).filter((f) => f.species.length);
  }
  const days = files.map((f) => recordedAt(f.file)).filter(Boolean).sort((a, b) => a.day.localeCompare(b.day));
  const real = species.filter((s) => api.isSpecies(s.sci));
  const total = files.reduce((n, f) => n + f.species.length, 0);

  text(only ? `${commonName(species[0])} (${only})` : "Relatório de identificações acústicas", 18, "bold", 2);
  text(`Identificações do BirdNET. Gerado em ${new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}.`, 9);
  text(`Dados: ${source}`, 9);
  if (days.length) text(`Gravações: ${days[0].date} a ${days.at(-1).date}`, 9);
  text(`Filtros: ${filters.join("; ")}`, 9, "normal", 5);
  text(`${num(files.length)} áudios, ${num(total)} detecções (uma espécie em um áudio)${only ? "" : `, ${num(real.length)} espécies em ${num(new Set(real.map((s) => taxonOf(s.sci).family).filter(Boolean)).size)} famílias`}.`, 11, "bold", 6);

  text("As identificações são automáticas e precisam de confirmação por especialista. Categorias: SALVE/ICMBio e IUCN Red List. Taxonomia: NCBI. Nomes comuns: iNaturalist.", 8, "normal", 6);

  if (only) {
    const salve = api.peek("salve", only), iucn = api.peek("iucn", only), t = taxonOf(only);
    const full = (src) => { const c = status(src, only); return CATEGORIES[c] ? `${CATEGORIES[c]} (${c})` : c; };
    section("Espécie");
    table({ showHead: "never", columnStyles: { 0: { fontStyle: "bold", cellWidth: 45 } }, body: [
      ["Ordem e família", [t.order, t.family].filter(Boolean).join(", ")],
      ["SALVE (Brasil)", [full("salve"), salve?.period && `avaliação ${salve.period}`].filter(Boolean).join(", ")],
      ["IUCN (global)", [full("iucn"), iucn?.year && `publicação ${iucn.year}`].filter(Boolean).join(", ")],
      ["Tendência populacional", trendText(only)],
      ["Biomas", (salve?.biomes || []).join(", ")], ["Estados", (salve?.states || []).join(", ")],
    ].filter(([, v]) => v) });
  } else {
    section("Conservação: espécies por categoria");
    const count = (src, c) => real.filter((s) => codeOf(src, s.sci) === c).length;
    const codes = RANK.filter((c) => count("salve", c) || count("iucn", c));
    const waiting = (src) => real.filter((s) => !codeOf(src, s.sci)).length;
    table({ head: [["", ...codes.map((c) => (c === "none" ? "Sem ficha" : c)), "Não consultadas"]],
      body: [["SALVE", ...codes.map((c) => count("salve", c)), waiting("salve")], ["IUCN", ...codes.map((c) => count("iucn", c)), waiting("iucn")]] });
    section("Espécies identificadas");
    table({ head: [["Espécie", "Nome comum", "Ordem", "Família", "Áudios", "Conf. máx.", "SALVE", "IUCN", "Tendência"]],
      columnStyles: { 0: { fontStyle: "italic" }, 4: { halign: "right" }, 5: { halign: "right" } },
      body: species.map((s) => { const t = taxonOf(s.sci); return [s.sci, commonName(s), t.order || "", t.family || "", s.files.size, pct(s.max), status("salve", s.sci), status("iucn", s.sci), trendText(s.sci)]; }) });
  }

  section("Identificações por áudio");
  table({ head: [["Data", "Hora", "Áudio", ...(only ? [] : ["Espécie"]), "Trechos na gravação", "Conf. máx."]],
    columnStyles: only ? { 4: { halign: "right" } } : { 3: { fontStyle: "italic" }, 5: { halign: "right" } },
    body: files.flatMap(({ file, species: list }) => list.map((s) => {
      const at = recordedAt(file);
      const spans = [...new Set(s.hits.map((d) => seconds(d.start)))];
      return [at?.date || "", at?.time || "", baseName(file), ...(only ? [] : [s.sci]), spans.length > 6 ? `${spans.slice(0, 6).join(", ")} e mais ${spans.length - 6}` : spans.join(", "), pct(s.max)];
    })) });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i).setFont("helvetica", "normal").setFontSize(8).setTextColor(90);
    doc.text("Desenvolvido por Luan Rabelo e Renato Moreira-Oliveira", M, 285);
    doc.text("Instituto Tecnológico Vale", M, 289);
    doc.text(`${i} de ${pages}`, 210 - M, 287, { align: "right" });
  }
  doc.save(only ? `webird-${only.replace(" ", "-").toLowerCase()}.pdf` : "webird-relatorio.pdf");
}
