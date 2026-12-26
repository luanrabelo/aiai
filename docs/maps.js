// Mapas em SVG. docs/maps.json traz as malhas já simplificadas e projetadas:
// estados e biomas do IBGE, países da Natural Earth.
import { h, skeleton } from "./util.js";

let maps;
const load = () => (maps ??= fetch("maps.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch((e) => { maps = null; throw e; }));

const NS = "http://www.w3.org/2000/svg";
function svg(viewBox, label, cls) {
  const el = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ viewBox, role: "img", "aria-label": label, class: cls })) el.setAttribute(k, v);
  return el;
}
function shape(d, fill, tip) {
  const p = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({ d, fill, stroke: "#fff", "stroke-width": "1", "vector-effect": "non-scaling-stroke", "data-tip": tip })) p.setAttribute(k, v);
  return p;
}
const OFF = "#dde2e7", ON = "#2370cd";

const STATES = {
  AC: "Acre", AL: "Alagoas", AM: "Amazonas", AP: "Amapá", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás",
  MA: "Maranhão", MG: "Minas Gerais", MS: "Mato Grosso do Sul", MT: "Mato Grosso", PA: "Pará", PB: "Paraíba", PE: "Pernambuco", PI: "Piauí",
  PR: "Paraná", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RO: "Rondônia", RR: "Roraima", RS: "Rio Grande do Sul", SC: "Santa Catarina",
  SE: "Sergipe", SP: "São Paulo", TO: "Tocantins",
};

/** Desenha quando a malha chega; até lá, um bloco de carregamento. */
function frame(ratio, draw) {
  const box = h("div", { class: "w-full" }, skeleton(`w-full ${ratio}`));
  load().then((m) => box.replaceChildren(...draw(m)), () => box.replaceChildren(h("p", { class: "text-sm text-muted" }, "Não foi possível carregar o mapa.")));
  return box;
}

function brazil(kind, present, title) {
  const on = new Set(present);
  return h("figure", { class: "min-w-0" },
    h("figcaption", { class: "mb-1 text-sm font-semibold" }, title),
    frame("aspect-square", ({ brazil: b }) => {
      const el = svg(b.viewBox, `${title}: ${present.join(", ") || "sem informação"}`, "block h-auto w-full");
      for (const [k, d] of Object.entries(b[kind])) el.append(shape(d, on.has(k) ? ON : OFF, `${STATES[k] || k}: ${on.has(k) ? "ocorre" : "sem registro"}`));
      return [el];
    }),
    h("p", { class: "mt-1 text-xs text-muted" }, present.join(", ") || "Sem informação"));
}
export const statesMap = (states) => brazil("states", states, "Por estado");
export const biomesMap = (biomes) => brazil("biomes", biomes, "Por bioma");

const regions = new Intl.DisplayNames("pt-BR", { type: "region" });
const countryName = (c) => { try { return regions.of(c.code.slice(0, 2)) || c.name; } catch { return c.name; } };
const KINDS = {
  native: { color: ON, text: "Nativa" },
  introduced: { color: "#eb6834", text: "Introduzida ou outra origem" },
  extinct: { color: "#5b6570", text: "Extinta ou possivelmente extinta" },
};
const kindOf = (c) => (/extinct/i.test(c.presence || "") ? "extinct" : /native|reintroduced/i.test(c.origin || "native") ? "native" : "introduced");

/** Países de ocorrência informados pela IUCN, com o mapa enquadrado na área ocupada. */
export function worldMap(countries) {
  const byCode = new Map();
  for (const c of countries) {
    const code = c.code.slice(0, 2), kind = kindOf(c);
    if (!byCode.has(code) || kind === "native") byCode.set(code, { name: countryName(c), kind });
  }
  const used = Object.keys(KINDS).filter((k) => [...byCode.values()].some((c) => c.kind === k));
  return h("figure", {},
    frame("aspect-[2/1]", ({ world: w }) => {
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
      const el = svg(view, `Países de ocorrência: ${[...byCode.values()].map((c) => c.name).join(", ")}`, "block h-auto w-full bg-faint");
      for (const [code, d] of Object.entries(w.countries)) {
        const c = byCode.get(code);
        el.append(shape(d, c ? KINDS[c.kind].color : "#cfd5db", c ? `${c.name}: ${KINDS[c.kind].text.toLowerCase()}` : null));
      }
      return [el];
    }),
    h("ul", { class: "mt-2 flex flex-wrap gap-x-4 text-xs text-muted" }, used.map((k) =>
      h("li", { class: "flex items-center gap-1.5" }, h("span", { class: "size-2.5", style: `background:${KINDS[k].color}` }), KINDS[k].text))),
    h("p", { class: "mt-1 text-xs text-muted" }, `${byCode.size} ${byCode.size === 1 ? "país ou território" : "países e territórios"}: ${[...byCode.values()].map((c) => c.name).sort((a, b) => a.localeCompare(b, "pt-BR")).join(", ")}`));
}
