// Pages, addresses and going back.
// An address is #page/part/part?key=value. Every visited page keeps its scroll position and its own state,
// so Back returns to exactly the same view. The filter lives in the address and travels between pages.
import { $, $$, html, icon } from "./dom.js";
import { SITE } from "./site.js";
import { closePopover } from "./ui.js";

const pages = {}; // name -> { section, load }
export const register = (name, section, load) => (pages[name] = { section, load });
/* A view is { section, layout: "app" | "page", title(params), open(root, params, saved), update?(params), leave?(), close?() }
   open    draws the page. `saved` is whatever leave() returned when the reader last left this history entry.
   update  is called instead when only the parameters change; return false to draw afresh. */

// ---------- Address
// An address cut off in the middle of a letter stays as it was written, instead of stopping the page.
const plain = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
export const parse = (hash = location.hash) => hash.replace(/^#/, "").split("?")[0].split("/").map(plain);
const KEPT = ["family", "sure", "born", "place", "how", "story", "picture"]; // the filter stays on from page to page
export const params = new URLSearchParams();
const written = () => params.toString().replaceAll("%2C", ",");
const withParams = (path) => "#" + path + (params.size ? "?" + written() : "");
const path = () => location.hash.slice(1).split("?")[0];
const rewrite = (to) => {
  history.replaceState(history.state, "", withParams(to));
  if (current) current.hash = location.hash;
};
const watchers = new Set();
export const onParams = (fn) => (watchers.add(fn), () => watchers.delete(fn));
// Change the part of the address after "?" without adding a step to the history.
export function setParams(changes) {
  for (const [k, v] of Object.entries(changes)) v == null || v === "" ? params.delete(k) : params.set(k, v);
  rewrite(path());
  for (const fn of watchers) fn(Object.keys(changes));
}
// Change the address without adding a step to the history.
export const replace = (hash) => rewrite(hash.replace(/^#/, "").split("?")[0]);
export const go = (hash) => {
  if (location.hash === hash) render();
  else location.hash = hash;
};
export const here = () => location.href;

// ---------- Rendering
const kept = new Map(); // history entry -> { y, state }
let current = null; // { name, view, key }
let serial = Date.now();
const last = {}; // section -> { hash, key }, so that a section opens where the reader left it
const keep = () => {
  if (!current) return;
  kept.delete(current.key); // the latest stands last
  kept.set(current.key, { y: scrollY, state: current.view.leave?.() });
  last[current.section] = { hash: current.hash, key: current.key };
};
let resumed = null;
// Open a section from the main navigation: its last view, with whatever filter is on now.
export function openSection(section) {
  const at = last[section];
  if (!at) return false;
  const [to, asked] = at.hash.slice(1).split("?");
  const next = new URLSearchParams(asked || "");
  for (const k of KEPT) params.has(k) ? next.set(k, params.get(k)) : next.delete(k);
  resumed = kept.get(at.key);
  go("#" + to + (next.size ? "?" + next.toString().replaceAll("%2C", ",") : ""));
  return true;
}
// The section link of the page already open: back to its beginning.
export const again = () => current?.view.again?.();

let turns = 0;
let title = "";
const markSection = (section, inside) => {
  document.body.dataset.section = section;
  for (const a of $$(".nav a")) {
    if (a.dataset.section === section) a.setAttribute("aria-current", inside ? "true" : "page");
    else a.removeAttribute("aria-current");
  }
};
async function render() {
  const [name, ...rest] = parse();
  const page = pages[name] || pages.family;
  const turn = ++turns;
  const view = (await page.load()).default;
  if (turn !== turns) return; // the reader has already moved on
  markSection(page.section, rest.length > 0);
  const same = current?.view === view;
  let key = history.state?.key;
  const back = key != null && kept.has(key);
  const asked = location.hash.split("?")[1];
  if (!current || back || asked != null) {
    for (const k of [...params.keys()]) params.delete(k);
    for (const [k, v] of new URLSearchParams(asked || "")) params.set(k, v);
  } else if (current.section !== page.section)
    for (const k of [...params.keys()]) if (!KEPT.includes(k)) params.delete(k);
  if (key == null) {
    key = ++serial;
    const from = current && { title, hash: current.hash };
    history.replaceState({ ...history.state, key, from }, "", withParams(path()));
  }
  closePopover();
  for (const d of document.querySelectorAll("dialog[open]:not(.viewer)")) d.close();
  if (same && current.key === key && back === false) return;
  if (current && current.key !== key) keep();
  const args = pages[name] ? rest : [];
  const memo = back ? kept.get(key) : resumed;
  resumed = null;
  const root = $("#view");
  const was = current;
  current = { name, view, key, section: page.section, hash: location.hash };
  document.body.dataset.layout = view.layout;
  title = view.title?.(args, name) || "";
  if (!(same && view.update && view.update(args, memo?.state, name) !== false)) {
    was?.view.close?.();
    root.replaceChildren();
    root.removeAttribute("aria-busy");
    await view.open(root, args, memo?.state, name);
    if (current.key !== key) return;
    scrollTo({ top: memo?.y || 0, behavior: "instant" });
    if (was && !back) ($("h1", root) || root).focus({ preventScroll: true });
  } else if (view.layout === "page") scrollTo({ top: memo?.y || 0, behavior: "instant" });
  document.title = title ? `${title}, ${SITE.title}` : SITE.title;
  title ||= { family: "Tree", places: "Places", people: "People", stories: "Stories", records: "Records" }[page.section];
  for (const fn of watchers) fn(KEPT);
}

// "‹ Tree": the page the reader really came from, or a sensible one after a direct link.
export const backLink = (label, hash) => {
  const from = history.state?.from;
  return html`<a class="backlink" href="${from?.hash || hash}" ${from ? html`data-back` : ""}>${icon("chevron-left")}<span>${from?.title || label}</span></a>`;
};
document.addEventListener("click", (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || !e.target.closest("[data-back]")) return;
  e.preventDefault();
  history.back();
});

export function start() {
  history.scrollRestoration = "manual";
  addEventListener("hashchange", () => render().catch(failed));
  // Refreshing the page returns to the same place, and so does going back from there.
  addEventListener("pagehide", () => {
    keep();
    try {
      sessionStorage.setItem("family:at", JSON.stringify([...kept].slice(-60)));
    } catch {
      /* not available */
    }
  });
  try {
    if (history.state?.key) for (const [key, memo] of JSON.parse(sessionStorage.getItem("family:at")) || []) kept.set(key, memo);
  } catch {
    /* not available */
  }
  return render();
}
let failed = console.error;
export const onFail = (fn) => (failed = fn);
