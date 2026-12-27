// Mapas em SVG. docs/data/maps.json traz as malhas já simplificadas e projetadas:
// estados e biomas do IBGE, países da Natural Earth.
import { h, info, plural, skeleton } from "./util.js";
import { getLang, locale, tr } from "./i18n.js";

let maps;
const load = () => (maps ??= fetch("data/maps.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch((e) => { maps = null; throw e; }));

const NS = "http://www.w3.org/2000/svg";
function svg(viewBox, label, cls) {
  const el = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ viewBox, role: "img", "aria-label": label, class: cls })) el.setAttribute(k, v);
  return el;
}
function shape(d, fill, tip) {
  const p = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({ d, fill, stroke: "#fff", "stroke-width": "1", "vector-effect": "non-scaling-stroke", "data-tip": tip })) if (v != null) p.setAttribute(k, v);
  return p;
}
const OFF = "#dde2e7", ON = "#2370cd", SOFT = "#9cc3f2"; // SOFT: fundo dos mapas com pontos
const DOT = "#c4161c", PAST = "#14181d";

const STATES = {
  AC: "Acre", AL: "Alagoas", AM: "Amazonas", AP: "Amapá", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás",
  MA: "Maranhão", MG: "Minas Gerais", MS: "Mato Grosso do Sul", MT: "Mato Grosso", PA: "Pará", PB: "Paraíba", PE: "Pernambuco", PI: "Piauí",
  PR: "Paraná", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RO: "Rondônia", RR: "Roraima", RS: "Rio Grande do Sul", SC: "Santa Catarina",
  SE: "Sergipe", SP: "São Paulo", TO: "Tocantins",
};

/** Desenha quando a malha chega; até lá, um bloco de carregamento. */
function frame(ratio, fill, draw) {
  const size = fill ? "aspect-square lg:aspect-auto lg:min-h-0 lg:flex-1" : ratio;
  const box = h("div", { class: `w-full ${size}` }, skeleton("size-full"));
  load().then((m) => box.replaceChildren(...draw(m)), () => box.replaceChildren(h("p", { class: "text-sm text-muted" }, tr("Não foi possível carregar o mapa."))));
  return box;
}

const KY = 10.2, KX = KY * Math.cos((14 * Math.PI) / 180); // projeção da malha do Brasil
/** Pontos na projeção de maps.json, num só traço: são centenas por espécie. */
function dots(list, color, size) {
  const p = document.createElementNS(NS, "path");
  const d = list.map(([lon, lat]) => `M${((lon + 74.2) * KX).toFixed(1)},${((5.5 - lat) * KY).toFixed(1)}h0`).join("");
  for (const [k, v] of Object.entries({ d, fill: "none", stroke: color, "stroke-width": size, "stroke-linecap": "round", "pointer-events": "none", "data-dots": list.length })) p.setAttribute(k, v);
  return p;
}

/** Área escolhida: { biomes, states }, conjuntos vazios quando vale tudo. */
export const newArea = () => ({ biomes: new Set(), states: new Set() });
const chosen = (area) => Boolean(area && (area.biomes.size || area.states.size));

const probe = document.createElement("canvas").getContext("2d"), paths = {}, placed = new WeakMap();
/** Estado e bioma de um ponto. No litoral, a malha simplificada pode deixá-lo de fora: vale a região mais próxima. */
function regionOf(m, kind, [lon, lat]) {
  const shapes = (paths[kind] ??= Object.entries(m.brazil[kind]).map(([k, d]) => [k, new Path2D(d)]));
  const x = (lon + 74.2) * KX, y = (5.5 - lat) * KY;
  for (const r of [0, 1, 2, 3, 5]) {
    for (let a = 0; a < (r ? 8 : 1); a++) {
      const hit = shapes.find(([, path]) => probe.isPointInPath(path, x + r * Math.cos((a * Math.PI) / 4), y + r * Math.sin((a * Math.PI) / 4)));
      if (hit) return hit[0];
    }
  }
  return null;
}
const place = (m, list) => {
  if (!placed.has(list)) placed.set(list, list.map((p) => ({ states: regionOf(m, "states", p), biomes: regionOf(m, "biomes", p) })));
  return placed.get(list);
};
/** Só os pontos dentro dos biomas e estados escolhidos. */
function within(m, points, area) {
  if (!hasPoints(points) || !chosen(area)) return points;
  const keep = (list) => { const at = place(m, list); return list.filter((_, i) => ["states", "biomes"].every((k) => !area[k].size || area[k].has(at[i][k]))); };
  return { records: keep(points.records), historic: keep(points.historic) };
}
/** Registros (atuais e históricos) no total, na área e em cada estado e bioma. */
export async function countPoints(points, area) {
  if (!hasPoints(points)) return null;
  const m = await load(), all = [...place(m, points.records), ...place(m, points.historic)], shown = within(m, points, area), by = { states: {}, biomes: {} };
  for (const p of all) for (const k of ["states", "biomes"]) if (p[k]) by[k][p[k]] = (by[k][p[k]] || 0) + 1;
  return { ...by, total: all.length, shown: shown.records.length + shown.historic.length };
}
export const stateName = (code) => STATES[code] || code;
/** Quais nomes têm desenho no mapa. */
export const drawable = async (kind, names) => { const m = await load(); return names.filter((n) => n in m.brazil[kind]); };

/** Enquadra a área escolhida, na mesma proporção do mapa inteiro. */
function viewOf({ brazil: b }, area) {
  const [, , W, H] = b.viewBox.split(" ").map(Number);
  if (!chosen(area)) return [0, 0, W, H];
  const kind = area.states.size ? "states" : "biomes";
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (const k of area[kind]) for (const [, x, y] of (b[kind][k] || "").matchAll(/([-\d.]+),([-\d.]+)/g)) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (x1 <= x0) return [0, 0, W, H];
  const width = Math.min(W, Math.max(60, (x1 - x0) * 1.15, ((y1 - y0) * 1.15 * W) / H)), height = (width * H) / W;
  const clamp = (v, max) => Math.max(0, Math.min(max, v));
  return [clamp((x0 + x1 - width) / 2, W - width), clamp((y0 + y1 - height) / 2, H - height), width, height];
}
const hasPoints = (p) => Boolean(p?.records?.length || p?.historic?.length);
/** Legenda dos pontos, comum aos dois mapas. */
export function pointsLegend(p) {
  if (!hasPoints(p)) return null;
  const item = (color, text) => h("li", { class: "flex items-center gap-1.5" }, h("span", { class: "size-2 rounded-full", style: `background:${color}` }), text);
  return h("ul", { class: "mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-muted", "data-points": p.records.length },
    p.records.length > 0 && item(DOT, tr("Registros de ocorrência")), p.historic.length > 0 && item(PAST, tr("Registros históricos")),
    info("Pontos lidos da imagem do mapa oficial do SALVE, pois a API não informa coordenadas. A posição é aproximada, e registros muito próximos podem aparecer como um só."));
}

/** `area` filtra e enquadra; `toggle(kind, nome)` recebe o clique em uma região. */
function drawBrazil(m, kind, present, title, all, size = 4.6, area, toggle) {
  const b = m.brazil, on = new Set(present), only = area?.[kind], points = within(m, all, area), view = viewOf(m, area);
  const names = only?.size ? present.filter((x) => only.has(x)) : present;
  const el = svg(view.map((v) => +v.toFixed(1)).join(" "), `${tr(title)}: ${names.map((x) => tr(x)).join(", ") || tr("Sem informação")}`, "block size-full");
  for (const [k, d] of Object.entries(b[kind])) {
    const path = shape(d, !on.has(k) ? OFF : only?.size && !only.has(k) ? "#c9d6e6" : hasPoints(all) ? SOFT : ON, `${STATES[k] || tr(k)}: ${tr(on.has(k) ? "ocorre" : "sem registro")}`);
    if (toggle && on.has(k)) { path.style.cursor = "pointer"; path.addEventListener("click", () => toggle(kind, k)); }
    el.append(path);
  }
  const dot = size * (view[2] / Number(b.viewBox.split(" ")[2])) ** 0.8; // aumenta um pouco ao aproximar
  if (hasPoints(points)) el.append(dots(points.historic, PAST, dot), dots(points.records, DOT, dot));
  return el;
}
function brazil(kind, present, title, fill, points, area, toggle) {
  const shown = area?.[kind].size ? present.filter((x) => area[kind].has(x)) : present;
  return h("figure", { class: "flex min-h-0 min-w-0 flex-col" },
    h("figcaption", { class: "mb-1 text-sm font-semibold" }, tr(title)),
    frame("aspect-square", fill, (m) => [drawBrazil(m, kind, present, title, points, fill ? 4.2 : 7, area, toggle)]),
    h("p", { class: "mt-1 text-xs text-muted" }, shown.map((x) => tr(x)).join(", ") || tr("Sem informação")));
}
export const statesMap = (states, fill, points, area, toggle) => brazil("states", states, "Por estado", fill, points, area, toggle);
export const biomesMap = (biomes, fill, points, area, toggle) => brazil("biomes", biomes, "Por bioma", fill, points, area, toggle);

const regions = {};
const countryName = (c) => { try { return (regions[getLang()] ??= new Intl.DisplayNames(locale(), { type: "region" })).of(c.code.slice(0, 2)) || c.name; } catch { return c.name; } };
const KINDS = {
  native: { color: ON, text: "Nativa" },
  introduced: { color: "#eb6834", text: "Introduzida ou outra origem" },
  extinct: { color: "#5b6570", text: "Extinta ou possivelmente extinta" },
};
const kindOf = (c) => (/extinct/i.test(c.presence || "") ? "extinct" : /native|reintroduced/i.test(c.origin || "native") ? "native" : "introduced");

function countriesByCode(countries) {
  const byCode = new Map();
  for (const c of countries) {
    const code = c.code.slice(0, 2), kind = kindOf(c);
    if (!byCode.has(code) || kind === "native") byCode.set(code, { name: countryName(c), kind });
  }
  return byCode;
}
const listed = (byCode) => [...byCode.values()].map((c) => c.name).sort((a, b) => a.localeCompare(b, locale())).join(", ");

function drawWorld({ world: w }, byCode) {
  let x0 = 800, y0 = 346, x1 = 0, y1 = 0;
  for (const code of byCode.keys()) {
    for (const [, x, y] of (w.countries[code] || "").matchAll(/([-\d.]+),([-\d.]+)/g)) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  let view = w.viewBox;
  if (x1 > x0) {
    const width = Math.min(800, Math.max(240, (x1 - x0) * 1.3, (y1 - y0) * 2.5)), height = width / 2;
    const clamp = (v, max) => Math.max(0, Math.min(max, v));
    view = [clamp((x0 + x1 - width) / 2, 800 - width), clamp((y0 + y1 - height) / 2, Math.max(0, 346 - height)), width, height].map(Math.round).join(" ");
  }
  const el = svg(view, `${tr("Países de ocorrência")}: ${listed(byCode)}`, "block size-full");
  for (const [code, d] of Object.entries(w.countries)) {
    const c = byCode.get(code);
    el.append(shape(d, c ? KINDS[c.kind].color : OFF, c ? `${c.name}: ${tr(KINDS[c.kind].text).toLowerCase()}` : null));
  }
  return el;
}

/** Países de ocorrência informados pela IUCN, com o mapa enquadrado na área ocupada. */
export function worldMap(countries, fill) {
  const byCode = countriesByCode(countries);
  const used = Object.keys(KINDS).filter((k) => [...byCode.values()].some((c) => c.kind === k));
  const names = listed(byCode);
  return h("figure", { class: "flex min-h-0 min-w-0 flex-col" },
    h("figcaption", { class: "mb-1 text-sm font-semibold" }, tr("Por país")),
    frame("aspect-[2/1]", fill, (m) => [drawWorld(m, byCode)]),
    h("ul", { class: "mt-2 flex flex-wrap gap-x-4 text-xs text-muted" }, used.map((k) =>
      h("li", { class: "flex items-center gap-1.5" }, h("span", { class: "size-2.5", style: `background:${KINDS[k].color}` }), tr(KINDS[k].text)))),
    h("p", { class: `mt-1 text-xs text-muted ${fill ? "line-clamp-3" : ""}`, "data-tip": fill && names.length > 200 ? names : null }, `${plural(byCode.size, "país ou território", "países e territórios")}: ${names}`));
}

/** Mapa como PNG, para o relatório. kind: "biomes", "states" ou "world". */
export async function mapImage(kind, values, points, area, width = 700) {
  const m = await load();
  const el = kind === "world" ? drawWorld(m, countriesByCode(values)) : drawBrazil(m, kind, values, "", points, 4.6, area);
  const [, , w, high] = el.getAttribute("viewBox").split(" ").map(Number), height = Math.round((width * high) / w);
  el.setAttribute("width", width);
  el.setAttribute("height", height);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(el))}`;
  await img.decode();
  const canvas = Object.assign(document.createElement("canvas"), { width, height }), c = canvas.getContext("2d");
  c.fillStyle = "#fff";
  c.fillRect(0, 0, width, height);
  c.drawImage(img, 0, 0, width, height);
  return { data: canvas.toDataURL("image/png"), ratio: height / width };
}
