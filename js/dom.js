// Templates that escape by default, and a few shorthands.
export const $ = (q, el = document) => el.querySelector(q);
export const $$ = (q, el = document) => [...el.querySelectorAll(q)];

class Html extends String {}
export const raw = (s) => new Html(s);
const escape = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const put = (v) =>
  v == null || v === false || v === true ? "" : v instanceof Html ? v : Array.isArray(v) ? v.map(put).join("") : escape(v);
// html`<p>${text}</p>` escapes text; nested html`` and arrays of it pass through; null, false and true print nothing.
export const html = (parts, ...values) =>
  new Html(parts.reduce((out, part, i) => out + part + (i < values.length ? put(values[i]) : ""), ""));

// One element from a template.
export const el = (markup) => {
  const t = document.createElement("template");
  t.innerHTML = String(markup).trim();
  return t.content.firstElementChild;
};
export const icon = (name, extra = "") => raw(`<svg class="i ${extra}" aria-hidden="true"><use href="#i-${name}"/></svg>`);

export const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const narrow = matchMedia("(max-width: 760px)");
export const touch = matchMedia("(pointer: coarse)");
export const say = (text) => {
  $("#say").textContent = text;
};
export const clamp = (x, low, high) => Math.max(low, Math.min(high, x));

// Remember small preferences. Private windows may refuse storage; the interface works without it.
export const memory = {
  get(key, otherwise) {
    try {
      return JSON.parse(localStorage.getItem("family:" + key)) ?? otherwise;
    } catch {
      return otherwise;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem("family:" + key, JSON.stringify(value));
    } catch {
      /* not available */
    }
  },
};
