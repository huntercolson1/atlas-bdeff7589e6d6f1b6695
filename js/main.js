// Start here. Loads the family, draws the page for the current address, then fetches the research in the background.
import { $, el, html, narrow } from "./dom.js";
import { loadFamily } from "./model.js";
import { arrive, reset } from "./reset.js";
import { again, goHome, heading, onFail, openSection, parse, register, start } from "./router.js";
import { empty } from "./ui.js";
import "./print.js";

// Each page loads the first time it is opened, then stays in memory.
const tree = () => import("./tree.js");
register("family", "family", tree);
register("branch", "family", tree);
register("line", "family", () => import("./journey.js"));
register("places", "places", () => import("./places.js"));
register("people", "people", () => import("./people.js"));
register("person", "people", () => import("./person.js"));
register("stories", "stories", () => import("./stories.js"));
register("records", "records", () => import("./records.js"));
register("how", "records", () => import("./how.js"));

// Search is fetched the first time it is wanted. What someone types until it opens goes into its field.
let search;
let fetching;
async function ask() {
  if (search) return search.openSearch();
  if (fetching) return;
  fetching = true;
  let typed = "";
  const keep = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Backspace") typed = typed.slice(0, -1);
    else if (e.key.length === 1) typed += e.key;
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  addEventListener("keydown", keep, true);
  try {
    search = await import("./search.js");
    search.openSearch(typed);
  } finally {
    fetching = false;
    removeEventListener("keydown", keep, true);
  }
}

document.addEventListener("click", async (e) => {
  if (e.target.closest("[data-search]")) ask();
  if (e.target.closest("[data-over]")) return reset();
  if (e.target.closest("[data-you]")) (await import("./you.js")).chooseYou();
  if (e.target.closest("[data-skip]")) {
    e.preventDefault();
    $("#view").focus();
  }
  if (e.target.closest(".brand") && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
    e.preventDefault();
    return goHome();
  }
  // The section already open: go back to its beginning.
  const link = !e.metaKey && !e.ctrlKey && !e.shiftKey && e.target.closest(".nav a");
  const to = link && link.dataset.section;
  if (link && heading() === to && link.getAttribute("aria-current") !== "true") {
    e.preventDefault();
    if (document.body.dataset.section !== to) return; // on its way
    if (document.body.dataset.layout === "page") scrollTo({ top: 0, behavior: narrow.matches ? "smooth" : "instant" });
    else again();
  } else if (link && heading() !== to && openSection(to)) e.preventDefault();
});
// Firefox sometimes moves the focus to a link just below the window and leaves the page where it is. The focus has moved by the next frame.
document.addEventListener("keydown", (e) => {
  if (e.key !== "Tab") return;
  requestAnimationFrame(() => {
    const at = document.activeElement;
    if (!at || at === document.body || at.closest("dialog, svg, .pop")) return;
    const { top, bottom, height } = at.getBoundingClientRect();
    if (height < innerHeight && (bottom > innerHeight || top < 0)) at.scrollIntoView({ block: "center" });
  });
});
document.addEventListener("keydown", (e) => {
  const typing = e.target.closest?.("input, textarea, [contenteditable]");
  if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) {
    if ($("dialog[open]:not(.palette)")) return;
    e.preventDefault();
    ask();
  }
});

const fail = (error) => {
  console.error(error);
  document.body.dataset.layout = "page";
  $("#view").replaceChildren(
    el(html`<div class="page">${empty("This page didn’t load", "Check the connection, then try again.", html`<button class="btn" data-retry>Try again</button>`)}</div>`),
  );
  $("[data-retry]").onclick = () => location.reload();
};
onFail(fail);
// #reset can be sent to someone who is stuck. It comes before everything else, so it works even when the page wouldn’t open.
const over = () => parse()[0] === "reset";
addEventListener("hashchange", (e) => {
  if (!over()) return;
  e.stopImmediatePropagation();
  reset({ from: new URL(e.oldURL).hash });
});
if (over()) reset({ from: null });
else try {
  await loadFamily();
  await Promise.all(['500 16px "STIX Two Text"', '500 14px "Hanken Grotesk"'].map((f) => document.fonts.load(f)));
  await start();
  (await import("./you.js")).paintYou();
  arrive();
  import("./viewer.js").catch(console.warn);
  // The other pages come one after another while nothing else happens, so that the first press on each opens it at once.
  if (!navigator.connection?.saveData) {
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
    const rest = [() => import("./people.js"), () => import("./person.js"), () => import("./stories.js"), () => import("./records.js"), () => import("./places.js"), () => import("./search.js")];
    const next = () => rest.length && idle(() => rest.shift()().then(next, console.warn));
    setTimeout(next, 600);
  }
} catch (error) {
  fail(error);
}
