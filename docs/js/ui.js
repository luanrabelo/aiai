// Busca: destaque do termo e lista de sugestões.
import { h } from "./util.js";
import { tr } from "./i18n.js";

/** Minúsculas sem acento, letra por letra, para as posições valerem no texto original. */
export const fold = (text) => Array.from(text || "", (c) => (c.length > 1 ? c : c.normalize("NFD")[0].toLowerCase())).join("");
export const includes = (text, term) => fold(text).includes(fold(term));

/** Texto com todas as ocorrências do termo destacadas. */
export function mark(text, term) {
  const t = fold(term).trim();
  if (!t || !text) return [text];
  const low = fold(text), out = [];
  let from = 0;
  for (let i; (i = low.indexOf(t, from)) >= 0; from = i + t.length) out.push(text.slice(from, i), h("mark", {}, text.slice(i, i + t.length)));
  return [...out, text.slice(from)].filter(Boolean);
}

/** Autocomplete. `options(term)` devolve [{ value, note, kind }]; `pick` recebe a escolhida. */
let ids = 0;
export function combo(input, options, pick) {
  const id = `combo-${++ids}`;
  const list = h("ul", { id, role: "listbox", class: "absolute inset-x-0 top-full z-20 mt-1 max-h-80 min-w-64 overflow-y-auto rounded border border-line bg-white py-1 shadow-lg", hidden: true });
  input.after(list);
  for (const [k, v] of Object.entries({ role: "combobox", "aria-autocomplete": "list", "aria-controls": id, "aria-expanded": "false", autocomplete: "off" })) input.setAttribute(k, v);
  let found = [], at = -1;
  const close = () => { list.hidden = true; at = -1; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); };
  const choose = (o) => { input.value = o.value; close(); pick(o); };
  const move = (i) => {
    at = (i + found.length) % found.length;
    [...list.children].forEach((li, j) => li.setAttribute("aria-selected", String(j === at)));
    list.children[at].scrollIntoView({ block: "nearest" });
    input.setAttribute("aria-activedescendant", list.children[at].id);
  };
  const open = () => {
    const term = input.value.trim();
    found = term ? options(term) : [];
    if (!found.length) return close();
    at = -1;
    list.replaceChildren(...found.map((o, i) => h("li", {
      id: `${id}-${i}`, role: "option", "aria-selected": "false", class: "flex cursor-pointer items-baseline justify-between gap-3 px-3 py-1.5 hover:bg-faint aria-selected:bg-blue-pick",
      onpointerdown: (e) => { e.preventDefault(); choose(o); },
    }, h("span", { class: "min-w-0" }, h("span", { class: "block break-words font-semibold" }, mark(o.value, term)), o.note && h("span", { class: "block text-xs text-muted" }, mark(o.note, term))),
      h("span", { class: "shrink-0 text-xs text-muted" }, o.kind))));
    list.setAttribute("aria-label", tr("Sugestões"));
    list.hidden = false;
    list.scrollTop = 0;
    input.setAttribute("aria-expanded", "true");
  };
  input.addEventListener("input", open);
  input.addEventListener("focus", open);
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (e) => {
    if (list.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); move(at < 0 && e.key === "ArrowUp" ? found.length - 1 : at + (e.key === "ArrowDown" ? 1 : -1)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(found[Math.max(at, 0)]); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
  });
}
