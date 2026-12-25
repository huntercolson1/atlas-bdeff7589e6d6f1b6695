// Pages, addresses and going back.
// An address is #page/part/part?key=value. Every visited page keeps its scroll position and its own state,
// so Back returns to exactly the same view. The filter lives in the address and travels between pages.
import { $, $$, html, icon } from "./dom.js";
import { heard, settleAddress } from "./links.js";
import { showPath } from "./path.js";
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
  settleAddress();
  if (current) current.hash = location.hash;
  noted();
  if (current?.view.layout === "app") where();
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
  else visit(hash);
};
export const here = () => location.href;
// Another page in the place of this one. Safari would hand the state of the old entry to the new one, and with it "a sheet is open".
export const swap = (hash) => {
  history.replaceState(null, "");
  location.replace(hash);
};

// ---------- Back closes what lies on top
/* Whatever opens over a page (a sheet, a menu, the search) is a step in the history with the address of that page: { ...state, sheet: 1 }.
   So Back puts away the top one and nothing else. Closed any other way it takes its step along, and a link in it takes the step’s place. */
const level = () => history.state?.sheet || 0;
const bare = () => JSON.stringify({ ...history.state, sheet: undefined });
let layers = []; // what is open now, the top one last
let beneath = ""; // the state of the page they lie on
let address = ""; // where the reader was a moment ago: a filter set in a sheet belongs to the page beneath it too
let was = 0; // how many of the steps the reader stood on
let returning = 0; // on the way back over a step nothing is left of
let after = null; // where to go when that is done
let quiet = false;
let bound = location.hash; // the address the reader asked for last. On a slow connection its page may still be on the way
export const noted = () => (address = location.hash);
/* Two entries of the history may stand on different pages (js/links.js). The browser then need not say that the part after “#” has
   changed as well, so it is said here. Should it say it after all, once is enough. */
let said = "";
addEventListener(
  "hashchange",
  (e) => {
    if (e.isTrusted && said && said === e.newURL) e.stopImmediatePropagation();
    if (e.isTrusted) said = "";
    Object.assign(heard, { hash: location.hash, page: location.pathname });
  },
  true,
);
addEventListener("popstate", () => {
  const [from, to] = [heard.hash, location.href];
  if (location.hash === from || location.pathname === heard.page) return;
  setTimeout(() => {
    if (heard.hash !== from || location.href !== to) return;
    said = to;
    dispatchEvent(new HashChangeEvent("hashchange", { oldURL: to.split("#")[0] + from, newURL: to }));
    setTimeout(() => (said = ""), 300);
  });
});
function visit(hash) {
  bound = hash;
  if (returning) after = () => visit(hash);
  else if (level()) swap(hash);
  else location.hash = hash;
}
function look() {
  const now = $$("dialog[open]:not(.viewer), .pop", $("#layer"));
  layers = [...layers.filter((n) => now.includes(n)), ...now.filter((n) => !layers.includes(n))];
  if (returning) return;
  if (layers.length > level()) {
    if (!level()) beneath = bare();
    while (layers.length > level()) history.pushState({ ...history.state, sheet: level() + 1 }, "");
    was = level();
    noted();
  } else if (layers.length < level()) setTimeout(tidy); // what closed it may lead somewhere
}
function tidy() {
  if (returning || layers.length >= level()) return;
  if (bare() === beneath) retreat(level() - layers.length);
  else history.replaceState({ ...history.state, sheet: undefined }, "");
}
function retreat(steps) {
  returning = setTimeout(() => {
    history.replaceState({ ...history.state, sheet: undefined }, ""); // there was nothing to go back to
    arrived();
  }, 800);
  history.go(-steps);
}
function arrived() {
  clearTimeout(returning);
  returning = 0;
  was = level();
  look();
  after?.();
  after = null;
}
addEventListener(
  "popstate",
  () => {
    if ((was || level()) && bare() === beneath && location.hash !== address) {
      quiet = true;
      history.replaceState(history.state, "", address || location.pathname + location.search);
    }
    noted();
    was = level();
    if (returning) return arrived();
    if (level() > layers.length) return retreat(level() - layers.length); // Forward: what was there is closed
    for (const node of layers.slice(level()).reverse()) node.matches("dialog") ? node.close() : closePopover(true);
  },
  true,
);
addEventListener(
  "hashchange",
  (e) => {
    if (quiet) e.stopImmediatePropagation(); // still the same page
    quiet = false;
  },
  true,
);
addEventListener("click", (e) => {
  const link = (level() || returning) && !e.defaultPrevented && !e.button && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) && e.target.closest?.('a[href^="#"]');
  if (!link || link.target) return;
  e.preventDefault();
  go(link.getAttribute("href"));
});

// ---------- Rendering
const kept = new Map(); // history entry -> { y, state }
let current = null; // { name, view, key }
let serial = Date.now();
const last = {}; // section -> { hash, key }, so that a section opens where the reader left it
const keep = () => {
  if (!current) return;
  kept.delete(current.key); // the latest stands last
  kept.set(current.key, { y: scrollY, state: current.view.leave?.() });
  if (!current.view.passing) last[current.section] = { hash: current.hash, key: current.key };
};
let resumed = null;
// Open a section from the main navigation: its last view, with whatever filter is on now.
export function openSection(section) {
  if (current?.section === section) keep(); // still on the screen, while the page asked for since is loading
  const at = last[section];
  if (!at) return false;
  const [to, asked] = at.hash.slice(1).split("?");
  const next = new URLSearchParams(asked || "");
  for (const k of KEPT) params.has(k) ? next.set(k, params.get(k)) : next.delete(k);
  resumed = kept.get(at.key);
  go("#" + to + (next.size ? "?" + next.toString().replaceAll("%2C", ",") : ""));
  return true;
}
// The name of the site: always the whole tree as it was at the start, with nobody picked and no filter on.
// Back returns to the page it was pressed on.
export function goHome() {
  const there = ["", "family"].includes(path()) && !params.size;
  for (const k of [...params.keys()]) params.delete(k);
  if (there) current?.view.again?.();
  else visit("#family");
}
// The section link of the page already open: back to its beginning.
export const again = () => current?.view.again?.();

let turns = 0;
let title = "";
// The section asked for last, which may not be on the screen yet
export const heading = () => (pages[parse(bound)[0]] || pages.family).section;
const markMenu = (section, inside) => {
  for (const a of $$(".nav a")) {
    if (a.dataset.section === section) a.setAttribute("aria-current", inside ? "true" : "page");
    else a.removeAttribute("aria-current");
  }
};
// A press is answered at once: the menu shows where it leads, and a line runs under it when the page takes a moment.
let waiting = 0;
async function render() {
  const turn = ++turns;
  bound = location.hash;
  clearTimeout(waiting);
  waiting = setTimeout(() => document.body.classList.add("loading"), 180);
  try {
    await draw(turn);
  } finally {
    if (turn === turns) {
      clearTimeout(waiting);
      document.body.classList.remove("loading");
    }
  }
}
async function draw(turn) {
  const [name, ...rest] = parse();
  const page = pages[name] || pages.family;
  markMenu(page.section, rest.length > 0);
  const view = (await page.load()).default;
  if (turn !== turns) return; // the reader has already moved on
  document.body.dataset.section = page.section;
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
  settleAddress();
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
  above = null;
  noted();
  document.body.dataset.layout = view.layout;
  title = view.title?.(args, name) || "";
  if (!(same && view.update && view.update(args, memo?.state, name) !== false)) {
    was?.view.close?.();
    root.replaceChildren();
    root.removeAttribute("aria-busy");
    await view.open(root, args, memo?.state, name);
    if (current.key !== key) return;
    where(); // before the scroll: the bar takes room of its own
    scrollTo({ top: memo?.y || 0, behavior: "instant" });
    if (was && !back) ($("h1", root) || root).focus({ preventScroll: true });
  } else {
    where();
    if (view.layout === "page") scrollTo({ top: memo?.y || 0, behavior: "instant" });
  }
  document.title = title ? `${title}, ${SITE.title}` : SITE.title;
  title ||= { family: "Tree", places: "Places", people: "People", stories: "Stories", records: "Records" }[page.section];
  for (const fn of watchers) fn(KEPT);
}

// A page inside a section says which list it belongs to. The bar under the menu shows the way there (js/path.js).
let above = null;
export const backLink = (label, hash) => {
  above = { label, hash };
  if (current) queueMicrotask(where);
  return "";
};
function where() {
  if (!current) return;
  const [name, ...args] = parse();
  showPath({ name: pages[name] ? name : "family", args: pages[name] ? args : [], section: current.section, above, from: history.state?.from, layout: current.view.layout, root: $("#view"), title: current.view.title?.(pages[name] ? args : [], name) || "" });
}
document.addEventListener("click", (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || !e.target.closest("[data-back]")) return;
  e.preventDefault();
  history.back();
});

export async function start() {
  history.scrollRestoration = "manual";
  new MutationObserver(look).observe($("#layer"), { childList: true, subtree: true, attributeFilter: ["open"] });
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
  await render();
  // Refreshed with a sheet open
  beneath = bare();
  if (level()) retreat(level());
}
let failed = console.error;
export const onFail = (fn) => (failed = fn);
