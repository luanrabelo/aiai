import { locale, getLang, tr } from "./i18n.js";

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
export const category = (code) => tr(CATEGORIES[code]) || code;
export const RANK = Object.keys(CATEGORIES);
/** Categorias de antes de 2001, que só aparecem no histórico da IUCN. */
const OLD = { "LR/lc": "Baixo risco, menos preocupante", "LR/nt": "Baixo risco, quase ameaçada", "LR/cd": "Baixo risco, dependente de conservação", T: "Ameaçada", V: "Vulnerável", E: "Em perigo", R: "Rara", K: "Pouco conhecida", I: "Indeterminada", O: "Fora de perigo", "Ex": "Extinta" };
export const categoryName = (code) => { const name = tr(CATEGORIES[code] || OLD[code]); return name ? `${name} (${code})` : code; };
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

export const num = (n) => n.toLocaleString(locale());
export const plural = (n, one, many) => `${num(n)} ${tr(n === 1 ? one : many)}`;
export const pct = (n) => `${Math.floor(n * 100)}%`;
export const hh = (i) => `${String(i).padStart(2, "0")}h`;
let labels = new Map();
/** Nome do arquivo; quando dois áudios de pastas diferentes têm o mesmo nome, inclui a pasta. */
export const baseName = (p) => labels.get(p) || p.split(/[\\/]/).pop();
export function nameAudios(paths) {
  const parts = (p) => p.split(/[\\/]/).filter(Boolean), tail = (p, n) => parts(p).slice(-n).join("/");
  labels = new Map();
  let clash = [...new Set(paths)];
  for (let n = 1; clash.length; n++) {
    const count = new Map();
    for (const p of clash) count.set(tail(p, n), (count.get(tail(p, n)) || 0) + 1);
    clash = clash.filter((p) => { if (n > 1) labels.set(p, tail(p, n)); return count.get(tail(p, n)) > 1 && parts(p).length > n; });
  }
}
export const seconds = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "?");

/** Data no nome do gravador, ex.: 20231206_105000.WAV */
const times = new Map();
export const forgetDates = () => times.clear(); // ao trocar de idioma
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function recordedAt(path) {
  if (!times.has(path)) {
    const m = /(\d{4})(\d{2})(\d{2})[_-](\d{2})(\d{2})\d{2}/.exec(path.split(/[\\/]/).pop());
    times.set(path, m && +m[4] < 24 && +m[2] >= 1 && +m[2] <= 12
      ? { day: `${m[1]}-${m[2]}-${m[3]}`, ...(getLang() === "en" // sem ambiguidade entre dia e mês
        ? { label: `${m[3]} ${MONTHS[m[2] - 1]}`, date: `${m[3]} ${MONTHS[m[2] - 1]} ${m[1]}` } : { label: `${m[3]}/${m[2]}`, date: `${m[3]}/${m[2]}/${m[1]}` }), hour: +m[4], time: `${m[4]}:${m[5]}` } : null);
  }
  return times.get(path);
}

/** Bloco cinza pulsante no lugar do dado que ainda não chegou. */
export const skeleton = (cls) => h("span", { class: `block animate-pulse rounded bg-skeleton ${cls}`, "aria-hidden": "true" });
export const link = (href, text, cls = "") => h("a", { href, target: "_blank", rel: "noopener", class: `text-blue-dark underline underline-offset-2 ${cls}` }, tr(text));
export const textButton = (text, onclick) => h("button", { type: "button", class: "text-blue-dark underline underline-offset-2", onclick }, tr(text));
/** O "i" que explica cada parte do painel. */
export const info = (text) => {
  const button = h("button", { type: "button", class: "info", "data-tip": tr(text), "aria-label": tr("Ajuda") });
  button.innerHTML = '<svg viewBox="0 0 640 640" aria-hidden="true"><use href="#i-info"/></svg>';
  return button;
};
