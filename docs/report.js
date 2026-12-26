// Relatório em PDF das identificações, com os filtros que estão na tela.
import { RAMP, RANK, TRENDS, category, num, plural, pct, hh, baseName, recordedAt, seconds } from "./util.js";
import { getLang, locale, tr } from "./i18n.js";
import * as api from "./api.js";
import { actionsOf, codeOf, commonName, need, taxonOf, threatsOf, trendOf, NOISE, UNPLACED } from "./sources.js";
import { mapImage } from "./maps.js";
import { paragraphs } from "./species.js";

const script = (src) => new Promise((ok, fail) => {
  const el = document.createElement("script");
  el.src = src; el.onload = ok; el.onerror = () => { el.remove(); fail(new Error(src)); };
  document.head.append(el);
});
let library;
const loadLibrary = () => (library ??= script("vendor/jspdf.umd.min.js").then(() => script("vendor/jspdf.plugin.autotable.min.js")).catch((e) => { library = null; throw e; }));

const M = 15, W = 180, BOTTOM = 276, INK = "#14181d", MUTED = "#5b6570", LINE = "#dfe3e7", FAINT = "#f1f3f5", BLUE = "#2370cd";
const COLOR = { EX: "#000000", EW: "#542344", RE: "#5a2d6e", CR: "#d81e05", EN: "#fc7f3f", VU: "#f9e814", NT: "#cce226", LC: "#60c659", DD: "#d1d1c6" };
const LIGHT_TEXT = ["EX", "EW", "RE", "CR"], THREATENED = ["EX", "EW", "RE", "CR", "EN", "VU"];
const SOURCE = { salve: "SALVE", iucn: "IUCN" };

/** As fontes padrão do PDF só têm letras latinas: troca o que falta por equivalente. */
const plain = (v) => String(v ?? "").replace(/[≥≤−›→↓↑ʼ′\u00a0\u2009\u202f]/g, (c) => ({ "≥": ">=", "≤": "<=", "−": "-", "›": ">", "→": "->", "↓": "", "↑": "", "ʼ": "'", "′": "'" }[c] ?? " "))
  .replace(/[^\u0000-\u00ff–—‘’“”•…]/g, (c) => c.normalize("NFD").replace(/[^\u0000-\u00ff]/g, ""));

const codeText = (source, sci) => { const c = codeOf(source, sci); return !c ? tr("não consultado") : c === "none" ? tr("sem ficha") : c; };
const trendText = (source, sci) => tr(TRENDS[trendOf(source, sci)]?.text || "").toLowerCase();
const severity = (sci) => Math.min(...["salve", "iucn"].map((s) => { const c = codeOf(s, sci); return c && c !== "none" ? RANK.indexOf(c) : 99; }));
const isThreatened = (sci) => ["salve", "iucn"].some((s) => THREATENED.includes(codeOf(s, sci)));

/** Foto recortada no formato pedido; sem foto ou sem rede, o relatório segue sem ela. */
async function photoOf(sci, ratio = 1, width = 360) {
  const p = api.peek("photos", sci)?.[0];
  if (!p) return null;
  try {
    // "reload": a cópia em cache veio de um <img> e não tem a permissão de leitura (CORS).
    const bitmap = await createImageBitmap(await (await fetch(p.src, { cache: "reload", signal: AbortSignal.timeout(12000) })).blob());
    const height = Math.round(width * ratio), scale = Math.max(width / bitmap.width, height / bitmap.height);
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    canvas.getContext("2d").drawImage(bitmap, (width - bitmap.width * scale) / 2, (height - bitmap.height * scale) / 2, bitmap.width * scale, bitmap.height * scale);
    return { data: canvas.toDataURL("image/jpeg", 0.85), credit: `${p.author || tr("Autor não informado")}, ${p.license}` };
  } catch { return null; }
}

/** Página, cursor vertical e as peças de desenho. */
function sheet() {
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4", compress: true });
  const p = { doc, y: 18 };
  p.font = (size, style = "normal", color = INK) => doc.setFont("helvetica", style).setFontSize(size).setTextColor(color);
  p.put = (text, x, y, options) => doc.text(plain(text), x, y, options);
  p.lines = (text, width) => doc.splitTextToSize(plain(text), width);
  p.room = (height) => { if (p.y + height > BOTTOM) { doc.addPage(); p.y = 18; } };
  p.text = (value, { size = 9.5, style = "normal", color = INK, x = M, width = W, gap = 2 } = {}) => {
    p.font(size, style, color);
    const step = size * 0.46;
    for (const line of p.lines(value, width)) {
      p.room(step);
      p.font(size, style, color); // a página nova pode ter mudado a fonte
      doc.text(line, x, p.y + step * 0.75);
      p.y += step;
    }
    p.y += gap;
  };
  p.section = (title, note, keep = 40) => {
    p.y += 5;
    p.room(keep);
    p.text(title, { size: 13, style: "bold", gap: note ? 0.6 : 2.5 });
    if (note) p.text(note, { size: 8.5, color: MUTED, gap: 2.5 });
  };
  p.rule = () => { doc.setDrawColor(LINE).setLineWidth(0.2).line(M, p.y, M + W, p.y); };
  p.badge = (code, x, y, r = 2.6) => {
    if (COLOR[code]) doc.setFillColor(COLOR[code]).circle(x, y, r, "F");
    else doc.setDrawColor("#8b949e").setLineWidth(0.2).circle(x, y, r - 0.1, "S");
    p.font(r * 2.45, "bold", LIGHT_TEXT.includes(code) ? "#ffffff" : INK);
    p.put(code && code !== "none" ? code : "–", x, y + r * 0.32, { align: "center" });
  };
  p.table = (options) => {
    doc.autoTable({
      startY: p.y, margin: { left: M, right: M, top: 16, bottom: 22 }, theme: "plain",
      styles: { font: "helvetica", fontSize: 8, cellPadding: { top: 1.3, bottom: 1.3, left: 1.5, right: 1.5 }, textColor: INK, lineColor: LINE, lineWidth: { bottom: 0.2 }, overflow: "linebreak" },
      headStyles: { fontStyle: "bold", textColor: INK, lineColor: INK, lineWidth: { bottom: 0.3 } }, rowPageBreak: "avoid", ...options,
    });
    p.y = doc.lastAutoTable.finalY + 5;
  };
  /** Números de destaque lado a lado. */
  p.figures = (items) => {
    const w = W / items.length;
    p.room(20);
    items.forEach(([label, value], i) => {
      const x = M + i * w + (i ? 4 : 0);
      if (i) doc.setDrawColor(LINE).setLineWidth(0.2).line(M + i * w, p.y, M + i * w, p.y + 14);
      p.font(18, "bold"); p.put(value, x, p.y + 6.5);
      p.font(8, "normal", MUTED); doc.text(p.lines(label, w - 6), x, p.y + 11);
    });
    p.y += 19;
  };
  p.head = (kind, title, italic, meta) => {
    p.font(11, "bold"); p.put("weBIRD", M, p.y);
    p.font(9, "normal", MUTED); p.put(kind, M + W, p.y, { align: "right" });
    p.y += 3; p.rule(); p.y += 7;
    p.text(title, { size: 20, style: "bold", gap: italic ? 0 : 2 });
    if (italic) p.text(italic, { size: 12, style: "italic", color: MUTED, gap: 3 });
    for (const [label, value] of meta) {
      p.font(9, "bold", MUTED);
      const w = doc.getTextWidth(plain(`${label}: `)), at = p.y;
      p.put(`${label}:`, M, at + 3.1);
      p.text(value, { size: 9, x: M + w + 0.5, width: W - w - 0.5, gap: 0.8 });
    }
    p.y += 5;
  };
  /** Barras por hora do dia. */
  p.hours = (hours, height = 22) => {
    const left = 12, w = (W - left) / 24, top = Math.max(...hours, 1);
    p.room(height + 8);
    hours.forEach((n, i) => {
      const x = M + left + i * w, high = (n / top) * height;
      doc.setFillColor(n ? BLUE : LINE).rect(x, p.y + height - Math.max(high, 0.2), w - 0.6, Math.max(high, 0.2), "F");
    });
    p.font(7, "normal", MUTED);
    p.put(num(top), M + left - 2, p.y + 2.4, { align: "right" });
    p.put("0", M + left - 2, p.y + height, { align: "right" });
    p.y += height;
    return { left, w };
  };
  p.hourAxis = ({ left, w }) => { p.font(7, "normal", MUTED); for (let i = 0; i < 24; i += 3) p.put(hh(i), M + left + i * w, p.y + 3.2); p.y += 6; };
  p.save = (name) => {
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i).setDrawColor(LINE).setLineWidth(0.2).line(M, 281, M + W, 281);
      p.font(7.5, "normal", MUTED);
      p.put(tr("Desenvolvido por Luan Rabelo e Renato Moreira-Oliveira"), M, 285);
      p.put("Instituto Tecnológico Vale", M, 288.5);
      p.put(tr("{a} de {b}", { a: i, b: pages }), M + W, 287, { align: "right" });
    }
    doc.save(name);
  };
  return p;
}

const today = () => new Date().toLocaleDateString(locale(), { dateStyle: "long" });
const speciesList = (names, max = 6) => (names.length > max ? tr("{l} e mais {n}", { l: names.slice(0, max).join(", "), n: names.length - max }) : names.join(", "));
const spans = (hits) => { const all = [...new Set([...hits].sort((a, b) => a.start - b.start).map((d) => seconds(d.start)))]; return speciesList(all); };

function sources(p, extra = []) {
  p.section(tr("Métodos e fontes"), null, 45);
  const small = { size: 8.5, gap: 1.8 };
  p.text(tr("As espécies foram identificadas automaticamente pelo BirdNET. A Confidence é uma pontuação do modelo, não a probabilidade de acerto. Confirme as identificações com especialista antes de usá-las, em especial as de espécies ameaçadas, com poucas detecções ou fora da área conhecida."), small);
  p.text(`${tr("Uma detecção é uma espécie em um áudio, mesmo que ela apareça em vários trechos.")} ${tr("Taxonomia: NCBI Taxonomy. Nomes comuns e fotos: iNaturalist.")} ${tr("Consultado em {d}.", { d: today() })}`, small);
  for (const line of ["BirdNET: Kahl, S., Wood, C. M., Eibl, M., Klinck, H. (2021). BirdNET: A deep learning solution for avian diversity monitoring. Ecological Informatics, 61, 101236.",
    "SALVE: Instituto Chico Mendes de Conservação da Biodiversidade (ICMBio). Sistema de Avaliação do Risco de Extinção da Biodiversidade. https://salve.icmbio.gov.br",
    "IUCN: The IUCN Red List of Threatened Species. https://www.iucnredlist.org", ...extra]) p.text(line, { size: 8, color: MUTED, gap: 1.2 });
}

const fileSlug = (sci) => `webird-${sci.replace(/ /g, "-").toLowerCase()}.pdf`;

/** { files, species, source, filters, only }: `only` gera o relatório de uma espécie. */
export async function createReport({ files, species, source, filters, only }) {
  await loadLibrary();
  // Depois de trocar de idioma, alguns nomes comuns podem ainda não ter chegado.
  const names = species.map((s) => s.sci).filter((n) => (!only || n === only) && api.lacksName(n));
  for (let i = 0; i < names.length; i += 30) await api.fetchNamesBatch(names.slice(i, i + 30)).catch(() => {});
  return only ? speciesReport(files, species.find((s) => s.sci === only), source, filters) : fullReport(files, species, source, filters);
}

// ---------- Relatório geral ----------

async function fullReport(files, species, source, filters) {
  const real = species.filter((s) => api.isSpecies(s.sci));
  const days = [...new Set(files.map((f) => recordedAt(f.file)?.day).filter(Boolean))].sort();
  const dateOf = (day) => recordedAt(files.find((f) => recordedAt(f.file)?.day === day).file);
  const total = files.reduce((n, f) => n + f.species.length, 0);
  const priority = real.filter((s) => severity(s.sci) <= RANK.indexOf("NT")).sort((a, b) => severity(a.sci) - severity(b.sci) || b.files.size - a.files.size);
  const cards = priority.slice(0, 12);
  // Garante nome (e foto, nos cartões) das espécies em destaque, mesmo que a página ainda não as tenha buscado.
  for (const s of new Set([...cards, ...real.slice(0, 10)])) if (!api.peek("inat", s.sci)) await api.fetchInat(s.sci).catch(() => {});
  const missing = cards.map((s) => s.sci).filter((n) => api.peek("inat", n) && !api.peek("photos", n));
  if (missing.length) await api.fetchPhotosBatch(missing).catch(() => {});
  const photos = new Map(await Promise.all(cards.map(async (s) => [s.sci, await photoOf(s.sci)])));

  const p = sheet(), { doc } = p;
  p.head(tr("Relatório de identificações acústicas"), tr("Relatório de identificações acústicas"), null, [
    [tr("Dados"), source], ...(days.length ? [[tr("Gravações"), days.length > 1 ? tr("{a} a {b}", { a: dateOf(days[0]).date, b: dateOf(days.at(-1)).date }) : dateOf(days[0]).date]] : []),
    [tr("Filtros"), filters.join("; ")], [tr("Gerado em"), new Date().toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" })]]);
  const threatened = real.filter((s) => isThreatened(s.sci)).sort((a, b) => severity(a.sci) - severity(b.sci));
  const families = new Set(real.map((s) => taxonOf(s.sci).family).filter(Boolean));
  p.figures([[tr("Áudios"), num(files.length)], [tr("Detecções"), num(total)], [tr("Espécies"), num(real.length)], [tr("Famílias"), num(families.size)], [tr("Ameaçadas"), num(threatened.length)]]);

  // Principais resultados
  const hours = Array(24).fill(0), grid = new Map(days.map((d) => [d, Array(24).fill(0)]));
  for (const f of files) { const at = recordedAt(f.file); if (at) { hours[at.hour] += f.species.length; grid.get(at.day)[at.hour] += f.species.length; } }
  const top = real[0], peak = hours.indexOf(Math.max(...hours));
  const declining = real.filter((s) => ["salve", "iucn"].some((x) => trendOf(x, s.sci) === "Decreasing"));
  const outside = real.filter((s) => codeOf("salve", s.sci) === "none"), pending = real.filter((s) => !codeOf("salve", s.sci) || !codeOf("iucn", s.sci));
  const count = (list) => plural(list.length, "espécie", "espécies");
  const findings = [
    top && tr("A espécie mais frequente foi {a} ({s}), em {n}.", { a: commonName(top), s: top.sci, n: plural(top.files.size, "áudio", "áudios") }),
    days.length && tr("A maior atividade foi às {h}, com {n}.", { h: hh(peak), n: plural(hours[peak], "detecção", "detecções") }),
    real.length && (threatened.length ? tr("{n} com categoria de ameaça (VU, EN ou CR) no SALVE ou na IUCN: {l}.", { n: count(threatened), l: speciesList(threatened.map((s) => s.sci)) }) : tr("Nenhuma espécie em categoria de ameaça (VU, EN ou CR) entre as consultadas.")),
    declining.length && tr("{n} com população em declínio segundo pelo menos uma das fontes.", { n: count(declining) }),
    outside.length && tr("{n} sem ficha no SALVE: podem não ocorrer no Brasil, vale conferir a identificação.", { n: count(outside) }),
    pending.length && tr("{n} ainda sem resposta das fontes de conservação quando este relatório foi gerado.", { n: count(pending) }),
  ].filter(Boolean);
  p.section(tr("Principais resultados"));
  for (const f of findings) { p.room(6); doc.setFillColor(BLUE).circle(M + 1, p.y + 2.1, 0.7, "F"); p.text(f, { size: 10, x: M + 5, width: W - 5, gap: 1.6 }); }

  // Atividade: barras por hora e, com poucos dias, o mapa de dia por hora
  if (days.length) {
    const rows = days.length <= 20 ? days : [];
    p.section(tr("Atividade"), tr("Detecções por hora do dia"), 36 + rows.length * 5);
    const axis = p.hours(hours);
    p.y += 1.2;
    const max = Math.max(...[...grid.values()].flat(), 1);
    for (const day of rows) {
      p.font(7, "normal", MUTED); p.put(dateOf(day).label, M, p.y + 3.1);
      grid.get(day).forEach((n, i) => doc.setFillColor(n ? RAMP[Math.min(4, Math.ceil(Math.sqrt(n / max) * 5) - 1)] : FAINT).rect(M + axis.left + i * axis.w, p.y, axis.w - 0.6, 4.2, "F"));
      p.y += 4.8;
    }
    p.hourAxis(axis);
  }

  // Espécies mais frequentes
  const frequent = real.slice(0, 10);
  if (frequent.length) {
    p.section(tr("Espécies mais frequentes"), tr("número de áudios"), 16 + frequent.length * 6);
    for (const s of frequent) {
      p.font(8.5); const name = p.lines(commonName(s), 62)[0]; doc.text(name, M, p.y + 3.4);
      const at = M + doc.getTextWidth(name) + 1.5;
      p.font(7.5, "italic", MUTED); const sci = p.lines(s.sci, 88 - (at - M))[0]; if (sci.length > 6) doc.text(sci, at, p.y + 3.4);
      const w = (s.files.size / frequent[0].files.size) * 78;
      doc.setFillColor(BLUE).rect(M + 90, p.y + 0.6, w, 3.6, "F");
      p.font(8.5, "bold"); p.put(num(s.files.size), M + 91.5 + w, p.y + 3.5);
      p.y += 5.6;
    }
  }

  // Conservação
  if (real.length) {
    const tally = (src, c) => real.filter((s) => codeOf(src, s.sci) === c).length;
    const codes = RANK.filter((c) => ["CR", "EN", "VU", "NT", "LC", "DD", "none"].includes(c) || tally("salve", c) || tally("iucn", c));
    p.section(tr("Conservação"), tr("espécies por categoria"), 38);
    const left = 26, w = (W - left) / codes.length;
    codes.forEach((c, i) => {
      const x = M + left + (i + 0.5) * w;
      p.badge(c, x, p.y + 3, 3);
      p.font(6.5, "normal", MUTED);
      doc.text(p.lines(c === "none" ? tr("Sem ficha") : category(c), w - 1.5).slice(0, 2), x, p.y + 9, { align: "center" });
    });
    p.y += 14;
    for (const [src, where] of [["salve", "Brasil"], ["iucn", "global"]]) {
      p.rule();
      p.font(9, "bold"); p.put(SOURCE[src], M, p.y + 5);
      p.font(7.5, "normal", MUTED); p.put(tr(where), M + 13, p.y + 5);
      codes.forEach((c, i) => { const n = tally(src, c); p.font(11, n ? "bold" : "normal", n ? INK : "#8b949e"); p.put(num(n), M + left + (i + 0.5) * w, p.y + 5.3, { align: "center" }); });
      p.y += 8;
    }
    p.rule(); p.y += 3;
  }

  // Cartões das espécies ameaçadas e quase ameaçadas
  if (cards.length) {
    p.section(tr("Espécies de interesse para a conservação"), [tr("Ameaçadas ou quase ameaçadas no SALVE ou na IUCN, da mais para a menos crítica."),
      priority.length > cards.length && tr("Mostradas {a} de {b}; as demais estão na tabela a seguir.", { a: cards.length, b: priority.length })].filter(Boolean).join(" "), 55);
    for (const s of cards) card(p, s, photos.get(s.sci));
  }

  // Tabela de espécies, por ordem
  const known = (o) => ![NOISE, UNPLACED].includes(o) && o;
  const sorted = species.map((s) => ({ s, t: taxonOf(s.sci) })).sort((a, b) => !known(a.t.order) - !known(b.t.order) || (a.t.order || "").localeCompare(b.t.order || "") || (a.t.family || "").localeCompare(b.t.family || "") || a.s.sci.localeCompare(b.s.sci));
  const body = [];
  sorted.forEach(({ s, t }, i) => {
    const order = tr(t.order || UNPLACED);
    if (!i || order !== tr(sorted[i - 1].t.order || UNPLACED)) body.push([{ content: plain(order), colSpan: 7, styles: { fontStyle: "bold", fillColor: FAINT } }]);
    const isReal = api.isSpecies(s.sci);
    const mark = (src) => ({ content: isReal ? plain(codeOf(src, s.sci) && codeOf(src, s.sci) !== "none" ? trendText(src, s.sci) || " " : codeText(src, s.sci)) : "", code: isReal ? codeOf(src, s.sci) : undefined, styles: { cellPadding: { top: 1.3, bottom: 1.3, left: isReal ? 7.4 : 1.5, right: 0 } } });
    body.push([{ content: plain(s.sci), styles: { fontStyle: "italic" } }, plain(commonName(s)), plain(t.family || ""), num(s.files.size), pct(s.max), mark("salve"), mark("iucn")]);
  });
  p.section(tr("Espécies identificadas"));
  p.table({
    head: [[tr("Espécie"), tr("Nome comum"), tr("Família"), tr("Áudios"), tr("Conf. máx."), "SALVE", "IUCN"].map(plain)], body,
    columnStyles: { 0: { cellWidth: 35, fontSize: 7.5 }, 1: { cellWidth: 39, fontSize: 7.5 }, 2: { fontSize: 7.5 }, 3: { halign: "right", cellWidth: 17.5 }, 4: { halign: "right", cellWidth: 17.5 }, 5: { cellWidth: 23.9, fontSize: 7.5 }, 6: { cellWidth: 23.9, fontSize: 7.5 } },
    didParseCell: (d) => {
      if (d.section === "head") d.cell.styles.fontSize = 7.5;
      if (d.section === "head" && [3, 4].includes(d.column.index)) d.cell.styles.halign = "right";
    },
    didDrawCell: (d) => { if (d.section === "body" && d.cell.raw?.code) p.badge(d.cell.raw.code, d.cell.x + 4.2, d.cell.y + 3, 2.3); },
  });

  detections(p, files);
  const credits = cards.map((s) => photos.get(s.sci) && `${s.sci}: ${photos.get(s.sci).credit}`).filter(Boolean);
  sources(p, credits.length ? [`${tr("Fotos")}: ${credits.join("; ")}.`] : []);
  p.save("webird-report.pdf".replace("report", { en: "report", pt: "relatorio", es: "informe" }[getLang()]));
}

function card(p, s, photo) {
  const { doc } = p, x = M + 31, width = W - 31;
  const salve = api.peek("salve", s.sci), threats = threatsOf(s.sci).list.map((t) => tr(t.group)), actions = actionsOf(s.sci), t = taxonOf(s.sci);
  const facts = [[tr("Ameaças"), threats.join(", ") || tr("Sem registro")], [tr("Ações necessárias"), actions.needed.join(", ")], [tr("Ações existentes"), actions.existing.join(", ")],
    [tr("Biomas"), (salve?.biomes || []).map((b) => tr(b)).join(", ")]].filter(([, v]) => v);
  // O rótulo em negrito ocupa o começo da primeira linha; o valor continua embaixo dele.
  p.font(8, "bold");
  const indents = facts.map(([k]) => doc.getTextWidth(plain(`${k}:`)) + 1.2);
  p.font(8);
  const blocks = facts.map(([, v], i) => {
    const first = p.lines(v, width - indents[i])[0], rest = plain(v).slice(first.length).trim();
    return [first, ...(rest ? p.lines(rest, width) : [])];
  });
  const height = Math.max(31, 21 + blocks.reduce((n, b) => n + b.length * 3.6 + 0.8, 0));
  p.room(height + 4);
  const top = p.y;
  if (photo) doc.addImage(photo.data, "JPEG", M, top, 27, 27);
  else doc.setFillColor(FAINT).rect(M, top, 27, 27, "F");
  p.font(11, "bold"); p.put(p.lines(commonName(s), width - 34)[0], x, top + 3.6);
  p.font(8.5, "bold"); p.put(`${plural(s.files.size, "áudio", "áudios")}, ${pct(s.max)}`, M + W, top + 3.6, { align: "right" });
  p.font(8.5, "italic", MUTED); p.put(s.sci, x, top + 8);
  const wide = doc.getTextWidth(s.sci);
  p.font(8.5, "normal", MUTED); p.put([t.order, t.family].filter(Boolean).join(", "), x + wide + 2.5, top + 8);
  ["salve", "iucn"].forEach((src, i) => {
    const at = x + i * (width / 2), code = codeOf(src, s.sci);
    p.badge(code, at + 2.8, top + 13.8, 2.8);
    p.font(8, "bold"); p.put(SOURCE[src], at + 7.2, top + 13);
    p.font(8); p.put([!code || code === "none" ? codeText(src, s.sci) : category(code), trendText(src, s.sci)].filter(Boolean).join(", "), at + 7.2, top + 16.6);
  });
  let y = top + 22.5;
  facts.forEach(([k], i) => {
    p.font(8, "bold"); p.put(`${k}:`, x, y);
    p.font(8);
    for (const [j, line] of blocks[i].entries()) { doc.text(line, x + (j ? 0 : indents[i]), y); y += 3.6; }
    y += 0.8;
  });
  p.y = top + height;
  p.rule();
  p.y += 4;
}

function detections(p, files, only) {
  p.section(tr("Identificações por áudio"));
  p.table({
    head: [[tr("Data"), tr("Hora"), tr("Áudio"), ...(only ? [] : [tr("Espécie")]), tr("Trechos na gravação"), tr("Conf. máx.")].map(plain)],
    columnStyles: only ? { 4: { halign: "right" } } : { 0: { cellWidth: 21 }, 1: { cellWidth: 12 }, 2: { cellWidth: 40 }, 3: { fontStyle: "italic", cellWidth: 42 }, 5: { halign: "right", cellWidth: 18 } },
    didParseCell: (d) => { if (d.section === "head" && d.column.index === (only ? 4 : 5)) d.cell.styles.halign = "right"; },
    body: files.flatMap(({ file, species: list }) => list.map((s) => {
      const at = recordedAt(file);
      return [at?.date || "", at?.time || "", plain(baseName(file)), ...(only ? [] : [plain(s.sci)]), plain(spans(s.hits)), pct(s.max)];
    })),
  });
}

// ---------- Relatório de uma espécie ----------

async function speciesReport(allFiles, s, source, filters) {
  const { sci } = s, isReal = api.isSpecies(sci);
  if (isReal) await need(sci, true);
  const files = allFiles.map((f) => ({ ...f, species: f.species.filter((x) => x.sci === sci) })).filter((f) => f.species.length);
  const salve = api.peek("salve", sci), iucn = api.peek("iucn", sci), details = api.peek("iucnDetails", sci), ficha = api.peek("salveFicha", sci), t = taxonOf(sci);
  const map = (kind, values) => (values?.length ? mapImage(kind, values, api.peek("salvePoints", sci)).catch(() => null) : null);
  const [photo, biomes, states, world] = await Promise.all([photoOf(sci, 0.75, 900), map("biomes", salve?.biomes), map("states", salve?.states), map("world", details?.countries)]);
  const p = sheet(), { doc } = p;
  p.head(tr("Relatório da espécie"), commonName(s), isReal ? sci : null, [[tr("Dados"), source], [tr("Filtros"), filters.join("; ")], [tr("Gerado em"), new Date().toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" })]]);
  const days = new Set(files.map((f) => recordedAt(f.file)?.day).filter(Boolean)), peak = s.hours.some(Boolean) ? hh(s.hours.indexOf(Math.max(...s.hours))) : "–";
  p.figures([[tr("Áudios com a espécie"), num(files.length)], [tr("Confidence máxima"), pct(s.max)], [tr("Dias com registro"), num(days.size)], [tr("Hora de pico"), peak]]);

  if (isReal) {
    // Foto à esquerda, dados à direita
    const top = p.y, left = photo ? 76 : 0;
    if (photo) {
      doc.addImage(photo.data, "JPEG", M, top, 70, 52.5);
      p.font(7, "normal", MUTED); doc.text(p.lines(`${tr("Foto")}: ${photo.credit}`, 70), M, top + 56);
    }
    ["salve", "iucn"].forEach((src, i) => {
      const x = M + left + i * ((W - left) / 2), code = codeOf(src, sci);
      p.badge(code, x + 4, top + 4.5, 4);
      p.font(9, "bold"); p.put(`${SOURCE[src]} (${tr(src === "salve" ? "Brasil" : "global")})`, x + 10, top + 3.4);
      p.font(8.5); doc.text(p.lines(!code || code === "none" ? codeText(src, sci) : category(code), (W - left) / 2 - 12), x + 10, top + 7.4);
    });
    const actions = actionsOf(sci), threats = threatsOf(sci).list;
    doc.autoTable({
      startY: top + 13, margin: { left: M + left, right: M, bottom: 22 }, theme: "plain", showHead: "never",
      styles: { font: "helvetica", fontSize: 8, cellPadding: { top: 1.1, bottom: 1.1, left: 0, right: 2 }, textColor: INK, lineColor: LINE, lineWidth: { top: 0.2 } },
      columnStyles: { 0: { fontStyle: "bold", cellWidth: 36 } },
      body: [[tr("Ordem e família"), [t.order, t.family].filter(Boolean).join(", ")],
        [tr("Avaliação"), [salve?.period && `SALVE ${salve.period}`, iucn?.year && `IUCN ${iucn.year}`].filter(Boolean).join("; ")],
        [tr("Critérios"), [salve?.criteria && `SALVE: ${salve.criteria}`, iucn?.criteria && `IUCN: ${iucn.criteria}`].filter(Boolean).join("; ")],
        [tr("Tendência populacional"), ["salve", "iucn"].map((x) => trendText(x, sci) && `${SOURCE[x]}: ${trendText(x, sci)}`).filter(Boolean).join("; ")],
        [tr("Ameaças"), threats.map((x) => `${tr(x.group)} (${x.sources.join(tr(" e "))})`).join("; ") || tr("Sem registro")],
        [tr("Ações necessárias"), actions.needed.join("; ")], [tr("Ações existentes"), actions.existing.join("; ")]].filter(([, v]) => v).map((r) => r.map(plain)),
    });
    p.y = Math.max(doc.lastAutoTable.finalY, photo ? top + 60 : 0) + 3;

    // Mapas
    const maps = [[tr("Por bioma"), biomes, salve?.biomes?.map((x) => tr(x)).join(", ")], [tr("Por estado"), states, salve?.states?.join(", ")]].filter(([, m]) => m);
    if (maps.length || world) {
      p.section(tr("Distribuição"), [maps.length && "SALVE/ICMBio", world && "IUCN"].filter(Boolean).join(", "), 75);
      const w = maps.length && world ? 48 : maps.length ? 70 : 0, at = p.y;
      let deep = 0;
      maps.forEach(([title, m, names], i) => {
        const x = M + i * (w + 4);
        p.font(8, "bold"); p.put(title, x, at + 3);
        doc.addImage(m.data, "PNG", x, at + 5, w, w * m.ratio);
        p.font(7, "normal", MUTED); const list = p.lines(names, w); doc.text(list, x, at + 8.5 + w * m.ratio);
        deep = Math.max(deep, 9 + w * m.ratio + list.length * 3);
      });
      if (world) {
        const x = M + maps.length * (w + 4), wide = maps.length ? W - (x - M) : 140;
        p.font(8, "bold"); p.put(tr("Por país"), x, at + 3);
        doc.addImage(world.data, "PNG", x, at + 5, wide, wide * world.ratio);
        deep = Math.max(deep, 8 + wide * world.ratio);
      }
      p.y = at + deep;
      const points = api.peek("salvePoints", sci);
      if (maps.length && points?.records) {
        p.y += 0.5;
        p.text([points.records.length && tr("Em vermelho, os registros de ocorrência."), points.historic.length && tr("Em preto, os registros históricos."), tr("Pontos lidos da imagem do mapa oficial do SALVE; posição aproximada.")].filter(Boolean).join(" "), { size: 7.5, color: MUTED, gap: 1 });
      }
    }
  }
  if (days.size) { p.section(tr("Atividade"), tr("número de áudios"), 34); p.hourAxis(p.hours(s.hours, 18)); }
  detections(p, files, true);
  const text = (title, html) => { const list = paragraphs(html); if (list.length) { p.section(title); for (const x of list) p.text(x, { size: 9, gap: 1.6 }); } };
  if (isReal) {
    text(tr("Justificativa do SALVE (em português)"), ficha?.header?.justificative);
    text(tr("Justificativa da IUCN (em inglês)"), details?.texts?.rationale);
  }
  sources(p, [ficha?.header?.citation && paragraphs(ficha.header.citation).join(" ").replace(/_+\/_+\/_+/, new Date().toLocaleDateString("pt-BR")), details?.citation].filter(Boolean));
  p.save(fileSlug(sci));
}
