// Relatório em PDF das identificações, com os filtros que estão na tela.
import { RAMP, RANK, TRENDS, category, num, plural, pct, hh, baseName, recordedAt, forgetDates, seconds } from "./util.js";
import { getLang, inLang, locale, tr } from "./i18n.js";
import * as api from "./api.js";
import { actionsOf, codeOf, loadNames, nameIn, need, taxonOf, taxonomyOf, threatsOf, trendOf, NOISE, UNPLACED } from "./sources.js";
import { countPoints, mapImage } from "./maps.js";
import { paragraphs } from "./species.js";

const script = (src) => new Promise((ok, fail) => {
  const el = document.createElement("script");
  el.src = src; el.onload = ok; el.onerror = () => { el.remove(); fail(new Error(src)); };
  document.head.append(el);
});
let library;
const loadLibrary = () => (library ??= script("vendor/jspdf.umd.min.js").then(() => script("vendor/jspdf.plugin.autotable.min.js")).catch((e) => { library = null; throw e; }));

const M = 15, W = 180, BOTTOM = 276, INK = "#142c50", MUTED = "#4a6281", LINE = "#d6e2f2", FAINT = "#edf4ff", BLUE = "#2156db", STRONG = "#204475", SOFT = "#8fa9cc";
const COLOR = { EX: "#000000", EW: "#542344", RE: "#5a2d6e", CR: "#d81e05", EN: "#fc7f3f", VU: "#f9e814", NT: "#cce226", LC: "#60c659", DD: "#d1d1c6" };
const LIGHT_TEXT = ["EX", "EW", "RE", "CR"], THREATENED = ["EX", "EW", "RE", "CR", "EN", "VU"];
const SOURCE = { salve: "SALVE", iucn: "IUCN" };

/** As fontes padrão do PDF só têm letras latinas: troca o que falta por equivalente. */
const plain = (v) => String(v ?? "").replace(/[≥≤−›→↓↑ʼ′\u00a0\u2009\u202f]/g, (c) => ({ "≥": ">=", "≤": "<=", "−": "-", "›": ">", "→": "->", "↓": "", "↑": "", "ʼ": "'", "′": "'" }[c] ?? " "))
  .replace(/[^\u0000-\u00ff–—‘’“”•…]/g, (c) => c.normalize("NFD").replace(/[^\u0000-\u00ff]/g, ""));

/** Nome comum no idioma do relatório (ver drawIn). */
const commonIn = (s) => nameIn(s, getLang());
/** Marca um nome científico para sair em itálico em p.rich. */
const MARK = "\u0001", italic = (sci) => MARK + sci + MARK;
const codeText = (source, sci) => { const c = codeOf(source, sci); return !c ? tr("não consultado") : c === "none" ? tr("sem ficha") : c; };
const trendText = (source, sci) => tr(TRENDS[trendOf(source, sci)]?.text || "").toLowerCase();
const severity = (sci) => Math.min(...["salve", "iucn"].map((s) => { const c = codeOf(s, sci); return c && c !== "none" ? RANK.indexOf(c) : 99; }));
const isThreatened = (sci) => ["salve", "iucn"].some((s) => THREATENED.includes(codeOf(s, sci)));

/** Foto recortada no formato pedido; sem foto ou sem rede, o relatório segue sem ela. */
async function photoOf(sci, ratio = 1, width = 360, round = false) {
  const p = api.peek("photos", sci)?.[0];
  if (!p) return null;
  try {
    // "reload": a cópia em cache veio de um <img> e não tem a permissão de leitura (CORS).
    const bitmap = await createImageBitmap(await (await fetch(p.src, { cache: "reload", signal: AbortSignal.timeout(12000) })).blob());
    const height = Math.round(width * ratio), scale = Math.max(width / bitmap.width, height / bitmap.height);
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const pen = canvas.getContext("2d");
    if (round) { pen.fillStyle = "#ffffff"; pen.fillRect(0, 0, width, height); pen.arc(width / 2, height / 2, width / 2, 0, 2 * Math.PI); pen.clip(); }
    pen.drawImage(bitmap, (width - bitmap.width * scale) / 2, (height - bitmap.height * scale) / 2, bitmap.width * scale, bitmap.height * scale);
    return { data: canvas.toDataURL("image/jpeg", 0.85), get credit() { return `${p.author?.replace(/^no rights reserved,\s*uploaded by\s*/i, "") || tr("Autor não informado")}, ${p.license}`; } };
  } catch { return null; }
}

/** Página, cursor vertical e as peças de desenho. */
/** Logo em vetores, lido do SVG da página: não depende de como o navegador converte SVG em imagem. */
function drawLogo(doc, x, y, width) {
  const svg = document.querySelector("#brand svg"), k = width / svg.viewBox.baseVal.width;
  doc.setLineCap("round").setLineJoin("round");
  for (const el of svg.querySelectorAll("path")) {
    const { e = 0, f = 0 } = el.parentNode.transform.baseVal.consolidate()?.matrix || {}; // o desenho só usa translate
    const X = (v) => x + (v + e) * k, Y = (v) => y + (v + f) * k;
    const stroke = el.closest("[stroke]");
    let px = 0, py = 0; // posição atual, em unidades do SVG
    // O desenho só usa os comandos absolutos M, L, H, V, Q, C e Z.
    for (const [, letter, args] of el.getAttribute("d").matchAll(/([MLHVQCZ])([^A-Z]*)/g)) {
      const n = (args.match(/-?[\d.]+/g) || []).map(Number), size = { M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6 }[letter];
      if (letter === "Z") doc.close();
      for (let i = 0; i < n.length; i += size) {
        const v = n.slice(i, i + size), end = letter === "H" ? [v[0], py] : letter === "V" ? [px, v[0]] : v.slice(-2);
        if (letter === "M" && !i) doc.moveTo(X(end[0]), Y(end[1]));
        else if (letter === "C") doc.curveTo(X(v[0]), Y(v[1]), X(v[2]), Y(v[3]), X(v[4]), Y(v[5]));
        else if (letter === "Q") doc.curveTo(X(px + (v[0] - px) * 2 / 3), Y(py + (v[1] - py) * 2 / 3), X(end[0] + (v[0] - end[0]) * 2 / 3), Y(end[1] + (v[1] - end[1]) * 2 / 3), X(end[0]), Y(end[1]));
        else doc.lineTo(X(end[0]), Y(end[1]));
        [px, py] = end;
      }
    }
    if (stroke) doc.setDrawColor(stroke.getAttribute("stroke")).setLineWidth(stroke.getAttribute("stroke-width") * k).stroke();
    else doc.setFillColor(el.closest("[fill]").getAttribute("fill")).fillEvenOdd();
  }
  doc.setLineCap("butt").setLineJoin("miter");
}

/** Sigla e nome por extenso no cabeçalho; as iniciais (AIAI) saem em negrito e por isso ele não é traduzido. */
const TAGLINE = "Acoustic Identification Artificial Intelligence";

function sheet() {
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4", compress: true });
  const p = { doc, y: 18 };
  p.font = (size, style = "normal", color = INK) => doc.setFont("helvetica", style).setFontSize(size).setTextColor(color);
  p.put = (text, x, y, options) => doc.text(plain(text), x, y, options);
  p.lines = (text, width) => doc.splitTextToSize(plain(text), width);
  p.room = (height) => { if (p.y + height > BOTTOM) { doc.addPage(); p.y = 22; } };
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
  /** Como p.text, com os trechos marcados por sci() em itálico. */
  p.rich = (value, { size = 9.5, x = M, width = W, gap = 2 } = {}) => {
    const step = size * 0.46;
    const words = plain(value).split(MARK).flatMap((part, i) => part.split(/(?<= )/).filter(Boolean).map((text) => ({ text, style: i % 2 ? "italic" : "normal" })));
    const wide = (w, text = w.text) => { p.font(size, w.style); return doc.getTextWidth(text); };
    const lines = [[]];
    let at = 0;
    words.forEach((w, i) => {
      // Pedaços sem espaço entre eles ("nome" e a vírgula) não se separam.
      let need = 0;
      for (let j = i; j < words.length; j++) { need += wide(words[j], words[j].text.trimEnd()); if (words[j].text.endsWith(" ")) break; }
      if (at + need > width && at && (!i || words[i - 1].text.endsWith(" "))) { lines.push([]); at = 0; }
      lines.at(-1).push({ ...w, at });
      at += wide(w);
    });
    for (const line of lines) {
      p.room(step);
      for (const w of line) { p.font(size, w.style); doc.text(w.text, x + w.at, p.y + step * 0.75); }
      p.y += step;
    }
    p.y += gap;
  };
  const sections = [];
  p.section = (title, note, keep = 40) => {
    p.y += 5;
    p.room(keep);
    sections.push({title,page:doc.getNumberOfPages(),top:p.y-3});
    doc.setFillColor(BLUE).roundedRect(M,p.y+0.4,1.3,4.9,0.6,0.6,"F");
    p.text(title, { size: 13, style: "bold", x:M+4,width:W-4,gap: note ? 0.6 : 2.5 });
    if (note) p.text(note, { x:M+4,width:W-4,size: 8.5, color: MUTED, gap: 2.5 });
  };
  p.rule = () => { doc.setDrawColor(LINE).setLineWidth(0.2).line(M, p.y, M + W, p.y); };
  p.badge = (code, x, y, r = 2.6) => {
    if (COLOR[code]) doc.setFillColor(COLOR[code]).circle(x, y, r, "F");
    else doc.setDrawColor("#8b949e").setLineWidth(0.2).circle(x, y, r - 0.1, "S");
    p.font(r * 2.45, "bold", LIGHT_TEXT.includes(code) ? "#ffffff" : INK);
    p.put(code && code !== "none" ? code : "–", x, y + r * 0.32, { align: "center" });
  };
  /** Tendência populacional: seta colorida ou "?", como na página. */
  p.trend = (trend, x, y) => {
    if (trend === "Unknown") { p.font(8, "bold", MUTED); p.put("?", x, y + 1, { align: "center" }); }
    const [dx, dy, color] = { Increasing: [0, -1, "#1b7a2f"], Decreasing: [0, 1, "#b3180a"], Stable: [1, 0, INK] }[trend] || [];
    if (!color) return;
    const r = 1.5, tip = [x + dx * r, y + dy * r];
    doc.setDrawColor(color).setLineWidth(0.45).line(x - dx * r, y - dy * r, ...tip);
    for (const side of [-1, 1]) doc.line(...tip, tip[0] - dx * 1.1 + dy * side, tip[1] - dy * 1.1 + dx * side);
  };
  p.trendLegend = (pending) => {
    p.font(8, "bold", MUTED);
    const label = `${tr("Tendência populacional")}:`;
    p.put(label, M, p.y + 2.6);
    let x = M + doc.getTextWidth(plain(label)) + 4;
    for (const key of ["Increasing", "Stable", "Decreasing", "Unknown"]) {
      const text = tr(TRENDS[key].text).toLowerCase();
      p.trend(key, x, p.y + 1.6);
      p.font(8, "normal", MUTED); p.put(text, x + 2.8, p.y + 2.6);
      x += doc.getTextWidth(plain(text)) + 8;
    }
    if (pending) p.put(`...  ${tr("não consultado")}`, x, p.y + 2.6);
    p.y += 6;
  };
  p.cell = { font: "helvetica", fontSize: 8, cellPadding: { top: 1.3, bottom: 1.3, left: 1.5, right: 1.5 }, textColor: INK, lineColor: LINE, lineWidth: { bottom: 0.2, left: 0.2, right: 0.2 }, overflow: "linebreak", valign: "middle" };
  p.table = (options) => {
    doc.autoTable({
      startY: p.y, margin: { left: M, right: M, top: 22, bottom: 22 }, theme: "plain",
      styles: p.cell,
      alternateRowStyles: {fillColor:"#f4f8ff"},
      headStyles: { fontStyle:"bold",textColor:"#ffffff",fillColor:"#204475",cellPadding:{top:2,bottom:2,left:1.5,right:1.5},lineWidth:0,overflow:"visible" }, rowPageBreak: "avoid", ...options,
    });
    p.y = doc.lastAutoTable.finalY + 5;
  };
  /** Números de destaque lado a lado. */
  p.figures = (items) => {
    const gap = 2, w = (W - gap * (items.length - 1)) / items.length, height = 20;
    p.room(height + 4);
    items.forEach(([label, value], i) => {
      const x = M + i * (w + gap), middle = x + w / 2;
      doc.setFillColor(FAINT).roundedRect(x, p.y, w, height, 2, 2, "F");
      p.font(8.5, "bold");
      const lines = p.lines(label, w - 5);
      // Altura do conjunto: número (4,3), espaço (3,2) e rótulo (2,2 e mais 3,6 por linha extra).
      const top = p.y + (height - (9.7 + (lines.length - 1) * 3.6)) / 2;
      p.font(17, "bold", BLUE); p.put(value, middle, top + 4.3, { align: "center" });
      p.font(8.5, "bold", INK); doc.text(lines, middle, top + 9.7, { align: "center" });
    });
    p.y+=24;
  };
  p.head = (kind,title,italic,meta)=>{
    p.title=title;
    p.kind=kind;
    doc.setProperties({title:"AIAI | "+plain(title),subject:plain(kind),author:"AIAI - Acoustic Identification Artificial Intelligence"});
    p.y=24;
    p.text(title,{size:21,style:"bold",gap:italic?0:2});
    if(italic) p.text(italic,{size:12,style:"italic",color:MUTED,gap:2});
    for (const [label, value] of meta) {
      p.font(9, "bold", MUTED);
      const w = doc.getTextWidth(plain(`${label}: `)), at = p.y;
      p.put(`${label}:`, M, at + 3.1);
      p.text(value, { size: 9, x: M + w + 0.5, width: W - w - 0.5, gap: 0.8 });
    }
    p.y += 3;
  };
  /** Barras por hora do dia. */
  p.hours = (hours, height = 22) => {
    const left = 12, w = (W - left) / 24, top = Math.max(...hours, 1);
    p.room(height + 8);
    for(const ratio of [0,.5,1])doc.setDrawColor(LINE).setLineWidth(.15).line(M+left,p.y+height*ratio,M+W,p.y+height*ratio);
    hours.forEach((n, i) => {
      const x = M + left + i * w, high = (n / top) * height;
      doc.setFillColor(n===top ? BLUE : n ? "#77a8f7" : LINE).rect(x, p.y + height - Math.max(high, 0.2), w - 0.6, Math.max(high, 0.2), "F");
    });
    p.font(7, "normal", MUTED);
    p.put(num(top), M + left - 2, p.y + 2.4, { align: "right" });
    p.put("0", M + left - 2, p.y + height, { align: "right" });
    p.y += height;
    return { left, w };
  };
  p.hourAxis = ({ left, w }) => { p.font(7, "normal", MUTED); for (let i = 0; i < 24; i += 3) p.put(hh(i), M + left + i * w, p.y + 3.2); p.y += 6; };
  /** À direita do cabeçalho; no relatório de uma espécie, `before` vem antes do nome por extenso. */
  p.tagline = (before) => {
    const parts = [["AIAI", "bold", INK], [" - ", "normal", MUTED], ...TAGLINE.split(/(?=[A-Z])/).flatMap((w) => [[w[0], "bold", INK], [w.slice(1), "normal", MUTED]])];
    const wide = ([text, style]) => { p.font(9, style); return doc.getTextWidth(text); };
    let x = M + W - parts.reduce((n, part) => n + wide(part), 0);
    if (before !== p.title || p.kind !== p.title) { p.font(9, "bold", MUTED); p.put(p.lines(before, x - M - 31)[0], x - 5, 11.8, { align: "right" }); doc.setDrawColor(LINE).setLineWidth(0.3).line(x - 2.5, 8.6, x - 2.5, 12.6); }
    for (const part of parts) { const w = wide(part); p.font(9, part[1], part[2]); doc.text(part[0], x, 11.8); x += w; }
  };
  p.save = (name) => {
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFillColor(BLUE).rect(0,0,210,1.6,"F");
      drawLogo(doc,M,4.2,21);
      if(i>1)doc.link(M,4,21,11,{pageNumber:1,top:0});
      p.tagline(i===1?p.kind:p.title);
      doc.setDrawColor(LINE).setLineWidth(.2).line(M,16,M+W,16);
      const links=sections.filter(a=>[tr("Espécies identificadas"),tr("Identificações por áudio"),tr("Métodos e fontes")].includes(a.title));
      let pos=M;
      for(const a of links){
        p.font(8,"bold",BLUE);
        const label=plain(a.title)+"  "+a.page;
        const tw=doc.getTextWidth(label);
        if(pos+tw>M+W-19)break;
        p.put(label,pos,285.6);
        doc.link(pos,282,tw,5,{pageNumber:a.page,top:a.top});
        pos+=tw+7;
      }
      p.font(9,"bold",INK);
      p.put(tr("{a} de {b}", { a:i,b:pages }),M+W,285.6,{align:"right"});
      for(const a of sections.filter(a=>a.page===i))doc.outline?.add(null,plain(a.title),{pageNumber:i});
      doc.setDrawColor(LINE).setLineWidth(0.2).line(M, 281, M + W, 281);
      p.font(7.2,"normal",MUTED);
      p.put(tr("Desenvolvido por Luan Rabelo e Renato Moreira-Oliveira")+"   /   Instituto Tecnológico Vale",M,291);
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
  p.text(`${tr("Uma detecção é uma espécie em um áudio, mesmo que ela apareça em vários trechos.")} ${tr("A taxonomia do NCBI foi obtida com o dataFishing (Rabelo et al., 2025).")} ${tr("Nomes comuns e fotos: iNaturalist.")} ${tr("Consultado em {d}.", { d: today() })}`, small);
  for (const line of ["BirdNET: Kahl, S., Wood, C. M., Eibl, M., Klinck, H. (2021). BirdNET: A deep learning solution for avian diversity monitoring. Ecological Informatics, 61, 101236.",
    "dataFishing: Rabelo, L., Sodré, D., Balcázar, O. D. A., do Rosário, M. F., Guimarães-Costa, A. J., Gomes, G., Sampaio, I., Vallinoto, M. (2025). dataFishing: An efficient Python tool and user-friendly web-form for mining mitochondrial and chloroplast sequences, taxonomic, and biodiversity data. Ecological Informatics, 85, 102970. https://doi.org/10.1016/j.ecoinf.2024.102970",
    "NCBI Taxonomy: National Center for Biotechnology Information. https://www.ncbi.nlm.nih.gov/taxonomy",
    "SALVE: Instituto Chico Mendes de Conservação da Biodiversidade (ICMBio). Sistema de Avaliação do Risco de Extinção da Biodiversidade. https://salve.icmbio.gov.br",
    "IUCN: The IUCN Red List of Threatened Species. https://www.iucnredlist.org", ...extra]) p.text(line, { size: 8, color: MUTED, gap: 1.2 });
}

const fileSlug = (sci) => `aiai-${sci.replace(/ /g, "-").toLowerCase()}.pdf`;

/** Desenha no idioma escolhido, sem mudar o da página. As datas guardadas dependem do idioma. */
const drawIn = (lang, draw) => { forgetDates(); try { inLang(lang, draw); } finally { forgetDates(); } };

/** { files, species, source(), filters(), only, area, lang }: `only` gera o relatório de uma espécie. */
export async function createReport({ files, species, source, filters, only, area, lang = getLang() }) {
  await loadLibrary();
  await loadNames(only ? species.filter((s) => s.sci === only) : species, lang);
  return only ? speciesReport(files, species.find((s) => s.sci === only), source, filters, area, lang) : fullReport(files, species, source, filters, lang);
}

// ---------- Relatório geral ----------

async function fullReport(files, species, source, filters, lang) {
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
  const photos = new Map(await Promise.all(cards.map(async (s) => [s.sci, await photoOf(s.sci, 1, 720, true)])));

  drawIn(lang, () => drawFull({ files, species, source: source(), filters: filters(), real, days, dateOf, total, priority, cards, photos }));
}

function drawFull({ files, species, source, filters, real, days, dateOf, total, priority, cards, photos }) {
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
    top && tr("A espécie mais frequente foi {a} ({s}), em {n}.", { a: commonIn(top), s: italic(top.sci), n: plural(top.files.size, "áudio", "áudios") }),
    days.length && tr("A maior atividade foi às {h}, com {n}.", { h: hh(peak), n: plural(hours[peak], "detecção", "detecções") }),
    real.length && (threatened.length ? tr("{n} com categoria de ameaça (VU, EN ou CR) no SALVE ou na IUCN: {l}.", { n: count(threatened), l: speciesList(threatened.map((s) => italic(s.sci))) }) : tr("Nenhuma espécie em categoria de ameaça (VU, EN ou CR) entre as consultadas.")),
    declining.length && tr("{n} com população em declínio segundo pelo menos uma das fontes.", { n: count(declining) }),
    outside.length && tr("{n} sem ficha no SALVE: podem não ocorrer no Brasil, vale conferir a identificação.", { n: count(outside) }),
    pending.length && tr("{n} ainda sem resposta das fontes de conservação quando este relatório foi gerado.", { n: count(pending) }),
  ].filter(Boolean);
  p.section(tr("Principais resultados"));
  for (const f of findings) { p.room(6); doc.setFillColor(BLUE).circle(M + 1, p.y + 2.1, 0.7, "F"); p.rich(f, { size: 10, x: M + 5, width: W - 5, gap: 1.6 }); }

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

  // Conservação
  if (real.length) {
    const tally = (src, c) => real.filter((s) => codeOf(src, s.sci) === c).length;
    const codes = RANK.filter((c) => ["CR", "EN", "VU", "NT", "LC", "DD", "none"].includes(c) || tally("salve", c) || tally("iucn", c));
    p.section(tr("Conservação"), tr("espécies por categoria"), 50);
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

  // Espécies mais frequentes
  const frequent = real.slice(0, 10);
  if (frequent.length) {
    p.section(tr("Espécies mais frequentes"), tr("número de áudios"), 16 + frequent.length * 6);
    for (const s of frequent) {
      p.font(8.5); const name = p.lines(commonIn(s), 62)[0]; doc.text(name, M, p.y + 3.4);
      const at = M + doc.getTextWidth(name) + 1.5;
      p.font(7.5, "italic", MUTED); const sci = p.lines(s.sci, 88 - (at - M))[0]; if (sci.length > 6) doc.text(sci, at, p.y + 3.4);
      const w = (s.files.size / frequent[0].files.size) * 78;
      doc.setFillColor(BLUE).rect(M + 90, p.y + 0.6, w, 3.6, "F");
      p.font(8.5, "bold"); p.put(num(s.files.size), M + 91.5 + w, p.y + 3.5);
      p.y += 5.6;
    }
  }

  // Cartões das espécies ameaçadas e quase ameaçadas
  if (cards.length) {
    p.section(tr("Espécies de interesse para a conservação"), [tr("Ameaçadas ou quase ameaçadas no SALVE ou na IUCN, da mais para a menos crítica."),
      priority.length > cards.length && tr("Mostradas {a} de {b}; as demais estão na tabela a seguir.", { a: cards.length, b: priority.length })].filter(Boolean).join(" "), 55);
    for (const s of cards) card(p, s, photos.get(s.sci));
  }

  // Tabela de espécies, do nível taxonômico mais alto para o mais baixo
  const known = (o) => ![NOISE, UNPLACED].includes(o) && o;
  const sorted = species.map((s) => ({ s, t: taxonOf(s.sci) })).sort((a, b) => !known(a.t.order) - !known(b.t.order) || (a.t.order || "").localeCompare(b.t.order || "") || (a.t.family || "").localeCompare(b.t.family || "") || a.s.sci.localeCompare(b.s.sci));
  const orderOf = (x) => x && (x.t.order || UNPLACED), familyOf = (x) => x && `${orderOf(x)}/${x.t.family || ""}`;
  p.section(tr("Espécies identificadas"));
  p.trendLegend(pending.length > 0);
  p.table({
    head: [[tr("Ordem"), tr("Família"), tr("Espécie"), tr("Nome comum"), tr("Áudios"), tr("Conf. máx."), "SALVE", "IUCN"].map(plain)],
    body: sorted.map((x, i) => {
      const { s, t } = x, before = sorted[i - 1], isLast = i === sorted.length - 1, real = api.isSpecies(s.sci);
      const mark = (src) => ({ content: "", source: real ? src : null, sci: s.sci });
      return [merged(tr(orderOf(x)), orderOf(x), orderOf(before), isLast, { fontStyle: "bold" }), merged(t.family || "", familyOf(x), familyOf(before), isLast),
        { content: plain(s.sci), styles: { fontStyle: "italic" } }, byHyphen(p, commonIn(s), 33), num(s.files.size), pct(s.max), mark("salve"), mark("iucn")];
    }),
    styles: { ...p.cell, fontSize: 7.5 },
    columnStyles: { 0: { cellWidth: 26 }, 1: { cellWidth: 25 }, 2: { cellWidth: 35 }, 4: { halign: "right", cellWidth: 17 }, 5: { halign: "right", cellWidth: 16 }, 6: { cellWidth: 12.5 }, 7: { cellWidth: 12.5 } },
    didParseCell: (d) => { if (d.section === "head" && [4, 5].includes(d.column.index)) d.cell.styles.halign = "right"; },
    // Linha forte entre ordens e, da coluna da família em diante, uma mais leve entre famílias.
    ...mergedText(p, (i) => (!i ? [] : orderOf(sorted[i]) !== orderOf(sorted[i - 1]) ? [{ x: M, width: 0.35, color: STRONG }]
      : familyOf(sorted[i]) !== familyOf(sorted[i - 1]) ? [{ x: M + 26, width: 0.25, color: SOFT }] : [])),
    didDrawCell: (d) => {
      const { source: src, sci } = d.cell.raw || {}, middle = d.cell.y + d.cell.height / 2;
      if (d.section !== "body" || !src) return;
      const code = codeOf(src, sci);
      if (!code) { p.font(7.5, "normal", MUTED); return p.put("...", d.cell.x + 2.5, middle + 0.6); }
      p.badge(code, d.cell.x + 4, middle, 2.3);
      p.trend(trendOf(src, sci), d.cell.x + 9.2, middle);
    },
  });

  detections(p, files);
  sources(p);
  p.save("aiai-report.pdf".replace("report", { en: "report", pt: "relatorio", es: "informe" }[getLang()]));
}

function card(p, s, photo) {
  const { doc } = p, D = 48, x = M + D + 5, width = W - D - 5; // D: diâmetro da foto
  const salve = api.peek("salve", s.sci), threats = threatsOf(s.sci).list.map((t) => tr(t.group)), actions = actionsOf(s.sci), t = taxonOf(s.sci);
  const facts = [[tr("Ameaças"), threats.join("; ") || tr("Sem registro")], [tr("Ações necessárias"), actions.needed.join("; ")], [tr("Ações existentes"), actions.existing.join("; ")],
    [tr("Biomas"), (salve?.biomes || []).map((b) => tr(b)).join(", ")]].filter(([, v]) => v);
  // O rótulo em negrito ocupa o começo da primeira linha; o valor continua embaixo dele.
  p.font(8, "bold");
  const indents = facts.map(([k]) => doc.getTextWidth(plain(`${k}:`)) + 1.2);
  p.font(8);
  const blocks = facts.map(([, v], i) => {
    const first = p.lines(v, width - 1.5 - indents[i])[0], rest = plain(v).slice(first.length).trim();
    return [first, ...(rest ? p.lines(rest, width - 1.5) : [])];
  });
  const inner = 19 + blocks.reduce((n, b) => n + b.length * 3.6 + 0.8, 0), caption = !photo ? [] : (p.font(7), doc.getTextWidth(plain(photo.credit)) <= D) ? [plain(photo.credit)]
    : photo.credit.split(/,(?= CC[^,]*$)/).flatMap((part) => p.lines(part.trim(), D)); // nome comprido: a licença vai inteira para a linha de baixo
  const picture = D + (caption.length && 1.2 + caption.length * 2.9), height = Math.max(picture, inner);
  p.room(height + 6);
  const top = p.y + (height - inner) / 2, middle = p.y + (height - picture) / 2 + D / 2; // centro do círculo; foto e autor ficam no meio da linha
  if (photo) {
    doc.addImage(photo.data, "JPEG", M, middle - D / 2, D, D);
    p.font(7, "normal", MUTED);
    caption.forEach((line, i) => doc.text(line, M + D / 2, middle + D / 2 + 3.3 + i * 2.9, { align: "center" }));
  } else {
    doc.setFillColor(FAINT).circle(M + D / 2, middle, D / 2, "F");
    p.font(26,"bold",BLUE);p.put(s.sci.split(" ").slice(0,2).map(x=>x[0]).join("").toUpperCase(),M+D/2,middle+3.2,{align:"center"});
  }
  p.font(11, "bold"); p.put(p.lines(commonIn(s), width - 34)[0], x, top + 3.6);
  p.font(8.5, "bold"); p.put(`${plural(s.files.size, "áudio", "áudios")}, ${pct(s.max)}`, M + W, top + 3.6, { align: "right" });
  p.font(8.5, "italic", MUTED); p.put(s.sci, x, top + 8);
  const wide = doc.getTextWidth(s.sci);
  p.font(8.5, "normal", MUTED); p.put([t.order, t.family].filter(Boolean).join(", "), x + wide + 2.5, top + 8);
  ["salve", "iucn"].forEach((src, i) => {
    const at = x + i * (width / 2), code = codeOf(src, s.sci);
    p.badge(code, at + 2.8, top + 13.8, 2.8);
    // Sem tendência há uma linha só, que fica no meio da bolinha.
    const trend = trendText(src, s.sci), base = top + (trend ? 13 : 14.8);
    p.font(8, "bold"); p.put(SOURCE[src], at + 7.2, base);
    const wide = doc.getTextWidth(SOURCE[src]) + 1.5;
    p.font(8); p.put(!code || code === "none" ? codeText(src, s.sci) : category(code), at + 7.2 + wide, base);
    if (trend) { p.trend(trendOf(src, s.sci), at + 8.7, top + 15.8); p.font(8, "normal", MUTED); p.put(tr("população: {t}", { t: trend }), at + 11.4, top + 16.8); }
  });
  let y = top + 22.5;
  facts.forEach(([k], i) => {
    p.font(8, "bold"); p.put(`${k}:`, x, y);
    p.font(8);
    for (const [j, line] of blocks[i].entries()) { doc.text(line, x + (j ? 0 : indents[i]), y); y += 3.6; }
    y += 0.8;
  });
  p.y += height + 2;
  p.rule();
  p.y += 4;
}

/** Célula que se repete nas linhas seguintes: a linha de cima sai só na primeira e o texto, no meio delas. */
const merged = (text, group, before, isLast, styles = {}) => ({ content: plain(text), group, styles: { fillColor: "#ffffff", lineWidth: { top: group === before ? 0 : 0.2, bottom: isLast ? 0.2 : 0, left: 0.2, right: 0.2 }, ...styles } });
/** Nome comprido quebra depois do hífen ou espaço, não no meio da palavra. */
function byHyphen(p, name, width) {
  p.font(7.5);
  const lines = [""];
  for (const part of plain(name).split(/(?<=[- ])/)) {
    if (lines.at(-1) && p.doc.getTextWidth(lines.at(-1) + part) > width) lines.push("");
    lines[lines.length - 1] += part;
  }
  return lines.join("\n");
}
/** Escreve o texto das células unidas uma vez, no meio do grupo; se ele continua em outra página, repete lá. */
function mergedText(p, dividers = () => []) {
  let groups = [], cuts = [];
  return {
    alternateRowStyles: {},
    willDrawCell: (d) => {
      if (d.section === "body" && !d.column.index) cuts.push(...dividers(d.row.index).map((cut) => ({ ...cut, y: d.cell.y })));
      const { cell } = d, group = d.section === "body" && cell.raw?.group;
      if (!group) return;
      const column = d.column.index, open = groups.findLast((g) => g.column === column);
      if (open?.group === group) open.bottom = cell.y + cell.height;
      else groups.push({ group, column, lines: cell.text, x: cell.x + cell.padding("left"), top: cell.y, bottom: cell.y + cell.height, size: cell.styles.fontSize, style: cell.styles.fontStyle });
      cell.text = [];
    },
    didDrawPage: () => {
      for (const g of groups) {
        const step = g.size * 0.406;
        p.font(g.size, g.style);
        g.lines.forEach((line, i) => p.doc.text(line, g.x, (g.top + g.bottom) / 2 + (i - (g.lines.length - 1) / 2) * step + g.size * 0.122));
      }
      // Linhas entre os grupos, por cima da grade; a última fecha a tabela na página.
      const end = Math.max(...groups.map((g) => g.bottom));
      if (groups.length) cuts.push({ y: end, x: M, width: 0.35, color: STRONG });
      for (const { x, y, width, color } of cuts) p.doc.setDrawColor(color).setLineWidth(width).line(x, y, M + W, y);
      groups = []; cuts = [];
    },
  };
}

function detections(p, files, only) {
  p.section(tr("Identificações por áudio"));
  const first = new Set(files.map(((row) => (f) => (row += f.species.length) - f.species.length)(0)));
  p.table({
    head: [[tr("Data"), tr("Hora"), tr("Áudio"), ...(only ? [] : [tr("Espécie")]), tr("Trechos na gravação"), tr("Conf. máx.")].map(plain)],
    columnStyles: only ? { 4: { halign: "right" } } : { 0: { cellWidth: 21 }, 1: { cellWidth: 12 }, 2: { cellWidth: 40 }, 3: { fontStyle: "italic", cellWidth: 42 }, 5: { halign: "right", cellWidth: 18 } },
    didParseCell: (d) => { if (d.section === "head" && d.column.index === (only ? 4 : 5)) d.cell.styles.halign = "right"; },
    ...mergedText(p, (i) => (i && !only && first.has(i) ? [{ x: M, width: 0.25, color: SOFT }] : [])),
    body: files.flatMap(({ file, species: list }, f) => list.map((s, i) => {
      const at = recordedAt(file);
      return [at?.date || "", at?.time || "", merged(baseName(file), file, i ? file : null, f === files.length - 1 && i === list.length - 1), ...(only ? [] : [plain(s.sci)]), plain(spans(s.hits)), pct(s.max)];
    })),
  });
}

// ---------- Relatório de uma espécie ----------

async function speciesReport(allFiles, s, source, filters, area, lang) {
  const { sci } = s, isReal = api.isSpecies(sci);
  if (isReal) await need(sci, true);
  const files = allFiles.map((f) => ({ ...f, species: f.species.filter((x) => x.sci === sci) })).filter((f) => f.species.length);
  const salve = api.peek("salve", sci), iucn = api.peek("iucn", sci), details = api.peek("iucnDetails", sci), ficha = api.peek("salveFicha", sci);
  const map = (kind, values) => (values?.length ? mapImage(kind, values, api.peek("salvePoints", sci), area).catch(() => null) : null);
  const [photo, biomes, states, world] = await Promise.all([photoOf(sci, 0.75, 900), map("biomes", salve?.biomes), map("states", salve?.states), map("world", details?.countries)]);
  const points = api.peek("salvePoints", sci), chosen = area && points?.records ? await countPoints(points, area) : null;
  drawIn(lang, () => drawSpecies({ s, sci, isReal, files, salve, iucn, details, ficha, area, photo, biomes, states, world, points, chosen, source: source(), filters: filters() }));
}

function drawSpecies({ s, sci, isReal, files, salve, iucn, details, ficha, area, photo, biomes, states, world, points, chosen, source, filters }) {
  const p = sheet(), { doc } = p;
  p.head(tr("Relatório da espécie"), commonIn(s), isReal ? sci : null, [[tr("Dados"), source], [tr("Filtros"), filters.join("; ")], [tr("Gerado em"), new Date().toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" })]]);
  const days = new Set(files.map((f) => recordedAt(f.file)?.day).filter(Boolean)), peak = s.hours.some(Boolean) ? hh(s.hours.indexOf(Math.max(...s.hours))) : "–";
  p.figures([[tr("Áudios com a espécie"), num(files.length)], [tr("Confiança máxima"), pct(s.max)], [tr("Dias com registro"), num(days.size)], [tr("Hora de pico"), peak]]);

  if (isReal) {
    // Foto à esquerda, dados à direita
    p.room(65);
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
      alternateRowStyles:{fillColor:"#f4f8ff"},
      startY: top + 13, margin: { left: M + left, right: M, top: 22, bottom: 22 }, theme: "plain", showHead: "never",
      styles: { font: "helvetica", fontSize: 8, cellPadding: { top: 1.1, bottom: 1.1, left: 0, right: 2 }, textColor: INK, lineColor: LINE, lineWidth: { top: 0.2 } },
      columnStyles: { 0: { fontStyle: "bold", cellWidth: 36 } },
      body: [[tr("Avaliação"), [salve?.period && `SALVE ${salve.period}`, iucn?.year && `IUCN ${iucn.year}`].filter(Boolean).join("; ")],
        [tr("Critérios"), [salve?.criteria && `SALVE: ${salve.criteria}`, iucn?.criteria && `IUCN: ${iucn.criteria}`].filter(Boolean).join("; ")],
        [tr("Tendência populacional"), ["salve", "iucn"].map((x) => trendText(x, sci) && `${SOURCE[x]}: ${trendText(x, sci)}`).filter(Boolean).join("; ")],
        [tr("Ameaças"), threats.map((x) => `${tr(x.group)} (${x.sources.join(tr(" e "))})`).join("; ") || tr("Sem registro")],
        [tr("Ações necessárias"), actions.needed.join("; ")], [tr("Ações existentes"), actions.existing.join("; ")]].filter(([, v]) => v).map((r) => r.map(plain)),
    });
    p.y = Math.max(doc.lastAutoTable.finalY, photo ? top + 60 : 0) + 3;

    // Taxonomia nas três fontes
    const lineage = taxonomyOf(sci), differs = lineage.some((r) => r.differs);
    p.section(tr("Taxonomia"), differs ? tr("Em destaque, os níveis em que as fontes divergem.") : null, 62);
    p.table({
      head: [["", "NCBI", "SALVE", "IUCN"]],
      body: lineage.map((r) => [{ content: plain(tr(r.title)), styles: { fontStyle: "bold" } }, ...["ncbi", "salve", "iucn"].map((k) => ({
        content: plain(r[k] || "–"), styles: { fontStyle: `${r.differs ? "bold" : ""}${["genus", "species"].includes(r.rank) ? "italic" : ""}` || "normal", ...(r.differs && { fillColor: "#fff6dc" }) } }))]),
      columnStyles: { 0: { cellWidth: 36 }, 1: { cellWidth: 48 }, 2: { cellWidth: 48 }, 3: { cellWidth: 48 } },
    });

    // Mapas
    const inArea = (kind) => (salve?.[kind] || []).filter((x) => !area?.[kind].size || area[kind].has(x));
    const filtered = area && [...area.biomes, ...area.states];
    const maps = [[tr("Por bioma"), biomes, inArea("biomes").map((x) => tr(x)).join(", ")], [tr("Por estado"), states, inArea("states").join(", ")]].filter(([, m]) => m);
    if (maps.length || world) {
      p.section(tr("Distribuição"), [maps.length && "SALVE/ICMBio", world && "IUCN"].filter(Boolean).join(", "), 75);
      const w = maps.length && world ? 48 : maps.length ? 75 : 0, at = p.y;
      let deep = 0;
      maps.forEach(([title, m, names], i) => {
        const x = M + (world ? 0 : 7) + i * (w + (world ? 4 : 14));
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
      if (maps.length && points?.records) {
        p.y += 0.5;
        if (filtered?.length) {
          const n = chosen;
          p.text(`${tr("Área escolhida")}: ${filtered.map((x) => tr(x)).join(", ")}. ${tr("{a} de {b} registros na área escolhida", { a: num(n.shown), b: num(n.total) })}.`, { size: 8, style: "bold", gap: 0.8 });
        }
        p.text([points.records.length && tr("Em vermelho, os registros de ocorrência."), points.historic.length && tr("Em preto, os registros históricos."), tr("Pontos lidos da imagem do mapa oficial do SALVE; posição aproximada.")].filter(Boolean).join(" "), { size: 7.5, color: MUTED, gap: 1 });
      }
    }
  }
  if (days.size) { p.section(tr("Atividade"), tr("número de áudios"), 42); p.hourAxis(p.hours(s.hours, 18)); }
  detections(p, files, true);
  const text = (title, html) => { const list = paragraphs(html); if (list.length) { p.section(title); for (const x of list) p.text(x, { size: 9, gap: 1.6 }); } };
  if (isReal) {
    text(tr("Justificativa do SALVE (em português)"), ficha?.header?.justificative);
    text(tr("Justificativa da IUCN (em inglês)"), details?.texts?.rationale);
  }
  sources(p, [ficha?.header?.citation && paragraphs(ficha.header.citation).join(" ").replace(/_+\/_+\/_+/, new Date().toLocaleDateString("pt-BR")), details?.citation].filter(Boolean));
  p.save(fileSlug(sci));
}
