/** Cria elementos sempre com texto puro: CSV e APIs nunca viram HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k in el && k !== "style") el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

export const CATEGORIES = {
  EX: "Extinta", EW: "Extinta na natureza", RE: "Regionalmente extinta",
  CR: "Criticamente em perigo", EN: "Em perigo", VU: "Vulnerável",
  NT: "Quase ameaçada", LC: "Menos preocupante", DD: "Dados insuficientes",
  NA: "Não aplicável", NE: "Não avaliada", none: "Sem ficha ou avaliação com este nome",
};
export const RANK = Object.keys(CATEGORIES);
export const SOURCES = { salve: "SALVE", iucn: "IUCN" };
export const TRENDS = {
  Increasing: { icon: "↑", text: "Aumentando", class: "text-[#1b7a2f]" },
  Decreasing: { icon: "↓", text: "Diminuindo", class: "text-[#b3180a]" },
  Stable: { icon: "→", text: "Estável", class: "text-ink" },
  Unknown: { icon: "?", text: "Desconhecida", class: "text-muted" },
};
/** Categorias antigas da IUCN ainda aparecem em algumas avaliações. */
const COLORS = {
  EX: "bg-iucn-ex text-white", EW: "bg-iucn-ew text-white", RE: "bg-iucn-re text-white", CR: "bg-iucn-cr text-white",
  EN: "bg-iucn-en text-ink", VU: "bg-iucn-vu text-ink", NT: "bg-iucn-nt text-ink", LC: "bg-iucn-lc text-ink", DD: "bg-iucn-dd text-ink",
};
export const colorOf = (code) => COLORS[code] || "bg-white text-ink ring-1 ring-inset ring-[#8b949e]";

export const RAMP = ["#cce3fd", "#9dc8f7", "#519ced", "#2370cd", "#0e3d7e"];
export const shade = (value, max) => RAMP[Math.min(4, Math.ceil(Math.sqrt(value / max) * 5) - 1)];

export const num = (n) => n.toLocaleString("pt-BR");
export const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
export const pct = (n) => `${Math.floor(n * 100)}%`;
export const hh = (i) => `${String(i).padStart(2, "0")}h`;
export const baseName = (p) => p.split(/[\\/]/).pop();
export const seconds = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "?");

/** Data no nome do gravador, ex.: 20231206_105000.WAV */
const times = new Map();
export function recordedAt(path) {
  if (!times.has(path)) {
    const m = /(\d{4})(\d{2})(\d{2})[_-](\d{2})(\d{2})\d{2}/.exec(baseName(path));
    times.set(path, m && +m[4] < 24
      ? { day: `${m[1]}-${m[2]}-${m[3]}`, label: `${m[3]}/${m[2]}`, date: `${m[3]}/${m[2]}/${m[1]}`, hour: +m[4], time: `${m[4]}:${m[5]}` } : null);
  }
  return times.get(path);
}

/** Bloco cinza pulsante no lugar do dado que ainda não chegou. */
export const skeleton = (cls) => h("span", { class: `block animate-pulse rounded bg-skeleton ${cls}`, "aria-hidden": "true" });
export const link = (href, text, cls = "") => h("a", { href, target: "_blank", rel: "noopener", class: `text-blue-dark underline underline-offset-2 ${cls}` }, text);
export const textButton = (text, onclick) => h("button", { type: "button", class: "text-blue-dark underline underline-offset-2", onclick }, text);
