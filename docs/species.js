// Ficha da espécie: coluna da direita (resumo) e modal (tudo).
import { h, CATEGORIES, SOURCES, TRENDS, colorOf, shade, num, plural, pct, hh, baseName, recordedAt, seconds, skeleton, link, textButton } from "./util.js";
import * as api from "./api.js";
import { codeOf, commonName, need, retry, stateOf, taxonOf } from "./sources.js";
import { biomesMap, statesMap, worldMap } from "./maps.js";

// ---------- Blocos que se redesenham quando o dado chega ----------

const live = new Set();
function block(cls, sci, sources, draw) {
  const el = h("div", { class: cls });
  let last;
  const item = { el, sci, paint() {
    const now = JSON.stringify(sources.map((s) => [api.peek(s, sci) ?? null, stateOf(s === "iucnDetails" ? "iucn" : s)]));
    if (now === last) return;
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
    return h("span", { class: `block rounded-full bg-skeleton ${size} ${waiting ? "animate-pulse" : ""}`, "data-tip": `${SOURCES[source]}: ${PROBLEM[state]}` });
  }
  return h("span", { class: `grid shrink-0 place-items-center rounded-full font-bold ${size} ${colorOf(code)}`, "data-tip": `${SOURCES[source]}: ${CATEGORIES[code] || code}` }, code === "none" ? "–" : code);
}

export function trend(sci, withText) {
  const r = api.peek("iucn", sci);
  if (!api.isSpecies(sci)) return h("span");
  if (!r) return skeleton(withText ? "h-5 w-28" : "mx-auto h-5 w-5");
  const t = TRENDS[r.trend];
  if (!t) return h("span", { class: "text-muted", "data-tip": "Tendência não informada pela IUCN" }, withText ? "Não informada" : "–");
  return h("span", { class: `font-bold ${t.class}`, "data-tip": withText ? null : `Tendência populacional: ${t.text.toLowerCase()}`, "aria-label": t.text },
    h("span", { class: "text-lg leading-none" }, t.icon), withText && ` ${t.text}`);
}

const heading = (text, note) => h("h3", { class: "mb-2 text-base font-bold" }, text, note && h("span", { class: "ml-2 text-xs font-normal text-muted" }, note));
const facts = (entries, cls = "grid grid-cols-2 gap-x-4 gap-y-1.5") => h("dl", { class: `${cls} text-sm` },
  entries.filter(([, v]) => v).map(([k, v]) => h("div", { class: "min-w-0" }, h("dt", { class: "text-xs text-muted" }, k), h("dd", { class: "break-words" }, v))));

// ---------- Fotos ----------

/** Um relógio só para todas as fotos da página. */
const ticking = new Set();
const still = matchMedia("(prefers-reduced-motion: reduce)");
setInterval(() => {
  if (document.hidden || still.matches) return;
  for (const t of ticking) t.el.isConnected ? t.tick() : t.seen && ticking.delete(t);
}, 3000);
function every3s(el, tick) {
  const t = { el, tick, seen: false };
  ticking.add(t);
  requestAnimationFrame(() => { t.seen = true; });
}

/** Foto redonda das listas: troca a cada 3 segundos com transição suave. */
export function roundPhoto(sci) {
  const el = h("span", { class: "relative block size-12 shrink-0 overflow-hidden rounded-full bg-faint" });
  let photos, i = 0;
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
  return { el, paint, next() { if (photos?.length > 1 && !el.matches(":hover")) show(photos[(i = (i + 1) % photos.length)].thumb); } };
}

function carousel(sci, height) {
  return block("", sci, ["photos"], () => {
    const photos = api.peek("photos", sci);
    if (!photos) return [skeleton(`w-full !rounded-none ${height}`), h("div", { class: "mt-0.5 flex gap-0.5" }, Array.from({ length: 6 }, () => skeleton("h-10 flex-1 !rounded-none")))];
    if (!photos.length) return h("p", { class: "p-4 text-sm text-muted" }, "O iNaturalist não tem fotos com licença aberta para esta espécie.");
    let current = 0;
    const img = h("img", { class: `block w-full object-cover ${height}` });
    const credit = h("p", { class: "px-4 pt-1.5 text-xs" });
    const thumbs = photos.map((p, i) => h("button", { type: "button", class: "h-10 min-w-8 max-w-16 flex-1 opacity-60 aria-[current=true]:opacity-100 aria-[current=true]:shadow-[0_3px_#14181d]", "aria-label": `Foto ${i + 1} de ${photos.length}`, onmouseenter: () => go(i), onclick: () => go(i) },
      h("img", { src: p.thumb, alt: "", class: "size-full object-cover" })));
    const go = (i) => {
      current = (i + photos.length) % photos.length;
      img.src = photos[current].src;
      img.alt = `${sci}, foto ${current + 1} de ${photos.length}`;
      credit.replaceChildren(link(photos[current].page, photos[current].credit, "!text-muted"));
      thumbs.forEach((b, j) => b.setAttribute("aria-current", String(j === current)));
    };
    go(0);
    const arrow = (side, label, step, text) => h("button", { type: "button", "aria-label": label, class: `absolute top-1/2 h-10 w-9 -translate-y-1/2 bg-white text-2xl leading-none ${side}`, onclick: () => go(current + step) }, text);
    const box = h("div", { "data-carousel": sci }, h("div", { class: "relative bg-faint" }, img,
      photos.length > 1 && [arrow("left-0", "Foto anterior", -1, "‹"), arrow("right-0", "Próxima foto", 1, "›")]),
      photos.length > 1 && h("div", { class: "mt-0.5 flex gap-0.5 overflow-x-auto pb-1" }, thumbs), credit);
    if (photos.length > 1) every3s(box, () => { if (!box.matches(":hover, :focus-within")) go(current + 1); });
    return box;
  });
}

// ---------- Conservação ----------

function statusCard(source, sci) {
  const r = api.peek(source, sci), code = codeOf(source, sci), state = stateOf(source);
  const title = h("h4", { class: "text-sm font-bold" }, source === "salve" ? "SALVE (Brasil)" : "IUCN (global)");
  if (!code) {
    return h("section", { class: "min-w-0" }, title, state === "loading" || state === "paused"
      ? [h("div", { class: "my-2 flex items-center gap-2", "data-tip": PROBLEM[state] }, skeleton("size-9 !rounded-full"), skeleton("h-4 w-24")), skeleton("h-3 w-20")]
      : h("p", { class: "mt-1 text-sm text-muted" }, `${PROBLEM[state]}. `, textButton("Tentar de novo", () => retry(source))));
  }
  const url = source === "salve" ? r.doi && `https://doi.org/${r.doi}` : r.url || `https://www.iucnredlist.org/search?query=${encodeURIComponent(sci)}`;
  const text = code === "none" ? (source === "salve" ? "Sem ficha: pode não ocorrer no Brasil" : "Sem avaliação com este nome") : CATEGORIES[code] || code;
  return h("section", { class: "min-w-0" }, title,
    h("div", { class: "my-2 flex items-center gap-2 font-semibold leading-tight" }, badge(source, sci, "size-9 text-sm"), text),
    r.found && facts([["Listada como", r.name !== sci && r.name], [source === "salve" ? "Avaliação" : "Publicação", r.period || r.year], ["Critérios", r.criteria]], "grid gap-1"),
    source === "iucn" && r.found && h("div", { class: "mt-1 text-sm" }, h("p", { class: "text-xs text-muted" }, "Tendência populacional"), trend(sci, true)),
    url && h("p", { class: "mt-1.5 text-sm" }, link(url, source === "salve" ? "Ficha do ICMBio" : "Página na Red List")));
}
const statuses = (sci) => block("grid grid-cols-2 gap-4", sci, ["salve", "iucn"], () => [statusCard("salve", sci), statusCard("iucn", sci)]);

const brazilMaps = (sci) => block("", sci, ["salve"], () => {
  const r = api.peek("salve", sci);
  const title = heading("Distribuição no Brasil", "SALVE/ICMBio");
  if (!r) return stateOf("salve") === "failed" ? [title, h("p", { class: "text-sm text-muted" }, "Falha na consulta.")]
    : [title, h("div", { class: "grid grid-cols-2 gap-4" }, skeleton("aspect-square w-full"), skeleton("aspect-square w-full"))];
  if (!r.found) return [title, h("p", { class: "text-sm text-muted" }, "Sem ficha no SALVE com este nome.")];
  return [title, h("div", { class: "grid grid-cols-2 gap-4" }, biomesMap(r.biomes), statesMap(r.states))];
});

// ---------- Taxonomia, horários e detecções ----------

const lineage = (sci) => block("", sci, ["ncbi"], () => {
  const t = api.peek("ncbi", sci), title = heading("Taxonomia", "NCBI");
  if (!t) return [title, stateOf("ncbi") === "failed" ? h("p", { class: "text-sm text-muted" }, "Falha na consulta.") : h("div", { class: "grid grid-cols-2 gap-3" }, Array.from({ length: 6 }, () => skeleton("h-7 w-full")))];
  if (!t.id) return [title, h("p", { class: "text-sm text-muted" }, "Sem registro com este nome.")];
  return [title, facts([["Filo", t.phylum], ["Classe", t.class], ["Ordem", t.order], ["Família", t.family], ["Gênero", t.genus && h("i", {}, t.genus)], ["Nome no NCBI", t.name !== sci && h("i", {}, t.name)]]),
    h("p", { class: "mt-1.5 text-sm" }, link(`https://www.ncbi.nlm.nih.gov/Taxonomy/Browser/wwwtax.cgi?id=${t.id}`, `TaxID ${t.id}`))];
});

function hours(s) {
  if (!s.hours.some(Boolean)) return null;
  const peak = Math.max(...s.hours);
  return h("section", {}, heading("Horas do dia"),
    h("div", { class: "grid grid-cols-[repeat(24,1fr)] gap-0.5" },
      s.hours.map((n, i) => h("span", { class: "h-6 bg-faint", style: n ? `background:${shade(n, peak)}` : null, "data-tip": n ? `${hh(i)}: ${plural(n, "áudio", "áudios")}` : null })),
      [0, 6, 12, 18].map((i) => h("span", { class: "text-xs text-muted", style: `grid-column:${i + 1} / span 6` }, hh(i)))));
}

/** Posição de cada detecção dentro da gravação. */
export const minuteTrack = (hits, end, cls = "") => h("span", { class: `relative block h-2.5 overflow-hidden bg-faint ${cls}` }, hits.filter((d) => Number.isFinite(d.start)).map((d) =>
  h("span", { class: "absolute inset-y-0 min-w-0.5 bg-blue opacity-75", style: `left:${(d.start / end) * 100}%;width:${(((d.end - d.start) || 0) / end) * 100}%`, "data-tip": `${seconds(d.start)} a ${seconds(d.end)}, Confidence ${pct(d.conf)}` })));

function where(s, files, end) {
  const found = files.map((f) => ({ file: f.file, hit: f.species.find((x) => x.sci === s.sci) })).filter((f) => f.hit).sort((a, b) => b.hit.max - a.hit.max);
  return h("section", {}, heading(`Detectada em ${plural(found.length, "áudio", "áudios")}`),
    h("ol", {}, found.map(({ file, hit }) => {
      const at = recordedAt(file);
      return h("li", { class: "grid grid-cols-[minmax(84px,auto)_minmax(0,1fr)_36px] items-center gap-2.5 py-0.5", "data-tip": file },
        h("span", { class: "break-all" }, at ? `${at.label} ${at.time}` : baseName(file)), minuteTrack(hit.hits, end), h("span", { class: "text-right font-semibold" }, pct(hit.max)));
    })));
}

const names = (s, titleClass, id) => block("", s.sci, ["inat", "ncbi"], () => {
  const t = taxonOf(s.sci);
  return [t.family && h("p", { class: "text-sm text-muted" }, `${t.order} · ${t.family}`),
    h("h2", { class: `font-bold leading-tight tracking-tight ${titleClass}`, id }, commonName(s)),
    h("p", { class: "text-muted" }, h("i", {}, s.sci), api.isSpecies(s.sci) && s.common && ` · ${s.common}`)];
});

// ---------- Coluna da direita ----------

export function renderDetail(box, s, { files, end, open }) {
  if (!s) return box.replaceChildren(h("p", { class: "p-4 text-muted" }, "Nenhuma espécie com esses filtros."));
  const real = api.isSpecies(s.sci);
  box.replaceChildren(...[
    real && carousel(s.sci, "h-56"),
    h("div", { class: "grid gap-5 p-4" }, names(s, "text-2xl"),
      real && h("button", { type: "button", class: "rounded border border-ink px-3 py-1.5 text-center font-semibold hover:bg-faint", onclick: () => open(s.sci) }, "Ver ficha completa"),
      real && statuses(s.sci), real && brazilMaps(s.sci), hours(s), where(s, files, end)),
  ].filter(Boolean));
  box.scrollTop = 0;
  need(s.sci);
}

// ---------- Modal ----------

/** Textos da IUCN chegam em HTML: aproveita só os parágrafos, como texto puro. */
function paragraphs(html) {
  const doc = new DOMParser().parseFromString((html || "").replace(/<\/p>|<br\s*\/?>/gi, "\n"), "text/html");
  return doc.body.textContent.split(/\n+/).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const TEXTS = [["rationale", "Justificativa da categoria"], ["range", "Distribuição"], ["population", "População"], ["habitats", "Hábitat e ecologia"], ["threats", "Ameaças"], ["measures", "Ações de conservação"], ["use", "Uso e comércio"]];
const LISTS = [["habitats", "Hábitats"], ["threats", "Ameaças"], ["actions", "Ações de conservação"], ["uses", "Usos"], ["systems", "Sistemas"], ["realms", "Reinos biogeográficos"]];

const iucnDetails = (sci) => block("grid gap-8", sci, ["iucn", "iucnDetails"], () => {
  const r = api.peek("iucn", sci), d = api.peek("iucnDetails", sci), state = stateOf("iucn");
  const mapTitle = heading("Distribuição global por país", "IUCN");
  if (r && !r.found) return h("p", { class: "text-muted" }, "A IUCN não tem avaliação global com este nome.");
  if (!d) {
    if (state === "offline" || state === "failed") return h("p", { class: "text-muted" }, `${PROBLEM[state]}. `, textButton("Tentar de novo", () => { retry("iucn"); setTimeout(() => need(sci), 1500); }));
    return [h("section", {}, mapTitle, skeleton("aspect-[2/1] w-full")), h("div", { class: "grid gap-2" }, Array.from({ length: 7 }, () => skeleton("h-4 w-full")))];
  }
  const [low, high] = d.elevation;
  const texts = TEXTS.map(([k, title]) => [title, paragraphs(d.texts[k])]).filter(([, p]) => p.length);
  return [
    h("section", {}, mapTitle, d.countries.length ? worldMap(d.countries) : h("p", { class: "text-sm text-muted" }, "Sem países informados."),
      h("p", { class: "mt-1.5 text-sm" }, link(r.url, "Ver a área de distribuição detalhada no site da IUCN"))),
    h("section", {}, heading("População e ecologia", "IUCN, termos em inglês"),
      facts([["Tamanho da população", d.populationSize && `${d.populationSize} indivíduos maduros`], ["Tempo de geração", d.generationLength && `${d.generationLength} anos`],
        ["Altitude", (low != null || high != null) && `${low ?? "?"} a ${high ?? "?"} m`]], "mb-3 grid gap-x-6 gap-y-2 md:grid-cols-3"),
      h("div", { lang: "en", class: "grid gap-x-6 gap-y-4 md:grid-cols-2" }, LISTS.filter(([k]) => d[k].length).map(([k, title]) =>
        h("div", {}, h("h4", { lang: "pt-BR", class: "text-sm font-bold" }, title), h("ul", { class: "list-disc pl-4 text-sm" }, d[k].map((x) => h("li", {}, x))))))),
    texts.length && h("section", {}, heading("Avaliação da IUCN", "texto original em inglês"),
      h("div", { lang: "en", class: "grid max-w-[75ch] gap-4" }, texts.map(([title, ps]) =>
        h("div", {}, h("h4", { lang: "pt-BR", class: "text-sm font-bold" }, title), ps.map((p) => h("p", { class: "mb-1.5 text-base leading-relaxed" }, p)))))),
    d.citation && h("p", { lang: "en", class: "border-t border-line pt-3 text-xs text-muted" }, d.citation),
  ];
});

export function openModal(s, { files, end, report }) {
  const dialog = document.getElementById("modal");
  const real = api.isSpecies(s.sci);
  const button = "rounded border border-ink px-3 py-1.5 font-semibold hover:bg-faint";
  dialog.replaceChildren(
    h("header", { class: "sticky top-0 z-10 flex items-start gap-3 border-b-2 border-ink bg-white px-5 py-3" },
      h("div", { class: "min-w-0 flex-1" }, names(s, "text-2xl", "modal-title")),
      h("button", { type: "button", class: button, onclick: (e) => report(s, e.currentTarget) }, "Relatório PDF"),
      h("button", { type: "button", class: `${button} bg-ink text-white hover:!bg-black`, onclick: () => dialog.close() }, "Fechar")),
    h("div", { class: "grid gap-8 p-5 lg:grid-cols-[360px_minmax(0,1fr)]" },
      h("div", { class: "grid content-start gap-7" }, real && [h("div", { class: "border border-line pb-2" }, carousel(s.sci, "h-64")), statuses(s.sci), lineage(s.sci)], hours(s), where(s, files, end)),
      real ? h("div", { class: "grid content-start gap-8" }, brazilMaps(s.sci), iucnDetails(s.sci))
        : h("p", { class: "text-muted" }, "O BirdNET classificou este som como ruído, não como espécie.")));
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  need(s.sci);
}
