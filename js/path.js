// Where you are: a bar under the menu that stays while the page scrolls, or the row of tabs in the tree and on the map. "‹ Back", and the way down to this page.
// For a person it is the line itself, so it is as long as they are far back. A page names the list above it with
// backLink() in js/router.js, and everything else is worked out here from the address.
import { $, $$, el, html, icon } from "./dom.js";
import { P, lineTo, stops } from "./model.js";
import { curl } from "./names.js";
import { closePopover, popover } from "./ui.js";

const SECTIONS = { family: ["Tree", "#family"], places: ["Places", "#places"], people: ["People", "#people"], stories: ["Stories", "#stories"], records: ["Records", "#records"] };
const tree = SECTIONS.family;
// From the starting person up to someone. In the tree a step picks that person, elsewhere it opens their page.
// By the name they went by. A father and son with the same first name get their middle names too.
const called = (p) => curl(p.name).match(/“([^”/]+)”/)?.[1] || curl(p.first);
const label = (k, ids) => {
  if (P[k].unknown) return "Unknown";
  const same = ids.some((o) => o !== k && (o === k >> 1 || o >> 1 === k) && called(P[o]) === called(P[k]));
  const middle = same && curl(P[k].name).match(/^(\S+ [\p{L}.]+) \p{L}/u)?.[1];
  return middle || called(P[k]);
};
const steps = (id, page) => [...lineTo(id)].reverse().map((k, i, ids) => ({ label: label(k, ids), full: curl(P[k].name), note: P[k].living ? "Living" : P[k].years, hash: `#${page}/${k}` }));
const known = (id) => /^\d+$/.test(id || "") && P[+id];

// A place lies inside others: Kentucky › Grant County › Williamstown. Only the ones that have a page of their own are links.
const leads = (part) => /^[^,]+ County, [^,]+$/.test(part) || stops.some((s) => s.shown && [s.state, s.country, s.place].includes(part));
function placeSteps([kind, rest = ""], title) {
  if (kind === "event" || kind === "unmapped") return [{ label: kind === "event" ? title : "Not on the map" }];
  if (kind !== "in" || !rest) return [];
  const all = rest.split("+").map((part) => part.replace(" (state only)", ""));
  if (all.length > 1) return [{ label: `${curl(all[0].split(", ")[0])} and ${all.length - 1} more` }];
  const parts = all[0].split(", ");
  return parts.map((label, i) => ({ label: curl(label), part: parts.slice(i).join(", ") })).reverse().filter((s) => s.part === all[0] || leads(s.part)).map((s) => ({ label: s.label, hash: "#places/in/" + encodeURIComponent(s.part) }));
}

function wayTo(name, args, section, above, root, title) {
  if (name === "places") return [{ label: "Places", hash: "#places" }, ...placeSteps(args, title)];
  if (name === "family" || name === "branch") {
    const id = name === "branch" ? args[1] || args[0] : args[0];
    return known(id) && +id > 1 ? [{ label: tree[0], hash: tree[1] }, ...steps(+id, "family")] : null;
  }
  if (name === "person" && known(args[0])) return [{ label: tree[0], hash: tree[1] }, ...steps(+args[0], "person")];
  if (name === "line" && known(args[0])) return [{ label: tree[0], hash: tree[1] }, ...steps(+args[0], "person"), { label: "The line" }];
  if (!above) return null;
  const [label, hash] = SECTIONS[section];
  const heading = $("h1", root)?.textContent.trim();
  return [{ label, hash }, ...(above.hash !== hash ? [above] : []), ...(heading ? [{ label: heading }] : [])];
}

let bar;
let way = [];
// The middle folds into "…" when there is no room: the beginning and where you are now say the most.
function fit() {
  if (!bar || bar.hidden) return;
  const list = $("ol", bar);
  const items = $$("li[data-at]", list);
  const more = $(".gap", list);
  for (const li of items) li.hidden = false;
  more.hidden = true;
  list.classList.add("whole"); // nothing is cut short while this measures
  const tight = () => list.scrollWidth > list.clientWidth + 1;
  if (tight() && items.length > 2) {
    more.hidden = false;
    for (const li of [...items.slice(1, -1), items[0]]) {
      li.hidden = true;
      if (!tight()) break;
    }
  }
  list.classList.remove("whole");
}
function whole(button) {
  const content = el(html`<ol class="wayup">${way.map((s, i) => html`<li style="--deep:${Math.min(i, 14)}">${i === way.length - 1 ? html`<span class="item" aria-current="page"><span class="name">${s.full || s.label}</span>${s.note && html`<span class="soft">${s.note}</span>`}</span>` : html`<a class="item" href="${s.hash}"><span class="name">${s.full || s.label}</span>${s.note && html`<span class="soft">${s.note}</span>`}</a>`}</li>`)}</ol>`);
  content.addEventListener("click", (e) => e.target.closest("a") && closePopover());
  popover(button, content, { label: "The whole way here", className: "waybox" });
}
export function showPath({ name, args, section, above, from, layout, root, title }) {
  bar ||= $("#path");
  if (!bar) return;
  watch.observe(bar);
  const held = bar.contains(document.activeElement);
  // In the tree and on the map it takes the place of the family tabs, so nothing is covered and nothing moves.
  const tools = layout === "app" && $(".tools", root);
  if (tools) tools.firstElementChild !== bar && tools.prepend(bar);
  else if (!bar.previousElementSibling?.matches(".topbar")) $(".topbar").after(bar);
  way = wayTo(name, args, section, above, root, title) || [];
  bar.hidden = way.length < 2;
  document.body.dataset.path = bar.hidden || tools ? "" : "bar";
  if (bar.hidden) return bar.replaceChildren();
  const last = way.length - 1;
  bar.replaceChildren(
    ...el(html`<div>${from && html`<a class="backlink" href="${from.hash}" data-back aria-label="Back to ${from.title}" data-tip="Back to ${from.title}">${icon("chevron-left")}<span>Back</span></a>`}<ol>${way.map((s, i) => html`<li data-at="${i}">${i === last ? html`<span aria-current="page">${s.label}</span>` : html`<a href="${s.hash}" ${s.full ? html`data-tip="${s.full}${s.note ? `, ${s.note}` : ""}"` : ""}>${s.label}</a>`}</li>${i === 0 && html`<li class="gap" hidden><button type="button" aria-label="Show the whole way here" aria-haspopup="dialog">${icon("ellipsis")}</button></li>`}`)}</ol></div>`).childNodes,
  );
  $(".gap button", bar).onclick = (e) => whole(e.currentTarget);
  fit();
  if (held) $("a", bar)?.focus({ preventScroll: true });
}
const watch = new ResizeObserver(fit);
document.fonts?.ready.then(fit);
