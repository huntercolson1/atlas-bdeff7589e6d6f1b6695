// One filter for the whole site. It lives in the address, so it survives going back, refreshing and sharing.
// The tree, fan and timeline dim people it leaves out; places, people and records hide them.
import { $, $$, clamp, el, html, icon, narrow } from "./dom.js";
import { P, everyone, familyOf, levels, loadResearch, stops } from "./model.js";
import { quietArt } from "./art.js";
import { onParams, params, parse, setParams } from "./router.js";
import { countyOf } from "./geo.js";
import { cap, plural } from "./names.js";
import { SITE } from "./site.js";
import { dialog, popover, segmented, select, sideways } from "./ui.js";

const listOf = (key) => (params.get(key) || "").split(",").filter(Boolean);
const HOW = { born: ["Born in", /^(Birth|Baptism)$/], lived: ["Lived in", /./], died: ["Died in", /^(Death|Burial)$/] };
const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");

export function readFilter() {
  const [a, b] = (params.get("born") || "").split("-").map(Number);
  return {
    family: listOf("family").map(Number),
    sure: listOf("sure"),
    born: a && b ? [a, b] : null,
    place: params.get("place") || "",
    how: HOW[params.get("how")] ? params.get("how") : "lived",
    story: params.has("story"),
    picture: params.has("picture"),
    work: params.get("work") || "",
    who: P[params.get("who")]?.person || null, // one person’s records
  };
}
const countyIn = (s) => (s.mapped && countyOf(s) ? `${countyOf(s)}, ${s.state}` : "");
// The counties, states and countries of someone's life: from their events, and from the profile where no event names the place.
const endOf = (place) => (place || "").replace(/\s*\([^)]*\)/g, "").replace(/,? (USA|United States)$/, "").split(", ").at(-1).trim();
const placesOf = (p, how) =>
  new Set([
    ...p.person.stops.filter((s) => s.types.some((t) => HOW[how][1].test(t))).flatMap((s) => [countyIn(s), s.state, s.country]),
    ...(p.living ? [] : [how !== "died" && endOf(p.birth.place), how !== "born" && endOf(p.death.place)]),
  ]);
const inPlace = (p, place, how) => placesOf(p, how).has(place);
// ---------- The same work
/* "Pioneer farmer (Oil Springs)" and "Farmer / Pioneer" were both farmers. What the data itself doubts counts for nobody.
   Answers [{ job, said }]: the work everyone who did it shares, and the words it has in this person's entry. */
const EXTRA = /^(?:(?:later|retired|pioneer|frontier|colonial|early|major|public|local) )+(?=\w)/i;
const UNSURE = /\b(?:presumed|inferred|probable|possible|tradition|unconfirmed|lead|verify)\b/i;
const tradeOf = (said) => {
  const job = said.toLowerCase();
  if (/^farm ?(?:labou?r(?:er)?|hand|helper)\b/.test(job)) return "farm laborer";
  if (/^(?:housewife|keeping house|homemaker)$/.test(job)) return "homemaker";
  if (/teacher$/.test(job)) return "teacher";
  return job.match(/ (farmer|planter|landowner|homemaker|miller|mariner|merchant)$/)?.[1] || job;
};
export const tradesOf = (p) => {
  const found = new Map();
  if (p.living) return [];
  for (const text of p.person.facts.filter(([label]) => label === "Work").flatMap(([, v]) => [v].flat()))
    for (const part of String(text || "").replace(/\([^)]*\)/g, (note) => (UNSURE.test(note) ? " (?)" : "")).split(/\s*[/;,]\s*|\s+and\s+/)) {
      if (part.includes("(?)")) continue;
      const said = part.replace(/\s+/g, " ").trim().replace(EXTRA, "").replace(/ (?:in|at|for) .*$/, "");
      if (said.length > 3 && !/^(?:retired|none|unknown|pioneer|at home|retired household)$/i.test(said) && !found.has(tradeOf(said))) found.set(tradeOf(said), said);
    }
  return [...found].map(([job, said]) => ({ job, said }));
};
let trades; // work -> everyone who did it
export const sameWork = (job) => {
  if (!trades) {
    trades = new Map();
    for (const p of everyone) for (const t of tradesOf(p)) trades.set(t.job, (trades.get(t.job) || new Set()).add(p.person));
  }
  return trades.get(job) || new Set();
};
// skip: leave one part out, for counting what the other choices would give
export function matcher(skip) {
  const f = readFilter();
  return (p) =>
    (skip === "family" || !f.family.length || p.person.ids.some((id) => f.family.includes(familyOf(id)))) &&
    (skip === "sure" || !f.sure.length || f.sure.includes(slug(p.status))) &&
    (skip === "born" || !f.born || (p.birth.year >= f.born[0] && p.birth.year <= f.born[1])) &&
    (skip === "place" || !f.place || inPlace(p, f.place, f.how)) &&
    (!f.story || p.person.stories.length > 0) &&
    (!f.picture || p.person.images.length > 0) &&
    (!f.work || sameWork(f.work).has(p.person)) &&
    (skip === "who" || !f.who || p.person === f.who);
}
export const isFiltered = () => activeParts().length > 0;
export const filtered = () => everyone.filter(matcher());
export const onFilter = onParams;
export const clearFilter = () => setParams({ family: "", sure: "", born: "", place: "", how: "", story: "", picture: "", work: "", who: "" });

// Every part that is on, in words, with the change that takes it off
export function activeParts() {
  const f = readFilter();
  const drop = (key, list, x) => ({ [key]: list.filter((y) => y !== x).join(",") });
  return [
    ...f.family.map((n) => [SITE.branches[n - 1]?.[1], drop("family", f.family, n)]),
    ...f.sure.map((s) => [levels().find((l) => slug(l) === s) || s, drop("sure", f.sure, s)]),
    f.born && [`Born ${f.born[0]} to ${f.born[1]}`, { born: "" }],
    f.place && [`${HOW[f.how][0]} ${f.place}`, { place: "", how: "" }],
    f.story && ["In a story", { story: "" }],
    f.picture && ["Has a picture", { picture: "" }],
    f.work && [cap(f.work), { work: "" }],
    f.who && [P[f.who.id].short, { who: "" }],
  ].filter((x) => x && x[0]);
}

// ---------- The button
/* what: () => { noun: [one, many], all, of(people) } on a page that lists something other than people.
   of says how much of it the given people leave (a Set; null: everyone). Then the filter counts that. */
export function filterButton(what) {
  const node = el(html`<button type="button" class="btn plain filterbtn" aria-haspopup="dialog" aria-expanded="false">${icon("list-filter")}<span>Filter</span><span class="count" hidden></span></button>`);
  const paint = () => {
    const n = activeParts().length;
    $(".count", node).textContent = n;
    $(".count", node).hidden = !n;
    node.setAttribute("aria-label", n ? `Filter, ${n} on` : "Filter");
  };
  node.onclick = () => openFilter(node, what);
  paint();
  const stop = onFilter(() => (node.isConnected ? paint() : stop()));
  return node;
}
// The words under the tools: what is on, each with its own cross.
export function filterChips({ count } = {}) {
  const node = el(html`<div class="chips" role="group" aria-label="Filter that is on"></div>`);
  const paint = () => {
    const parts = activeParts();
    node.hidden = !parts.length;
    node.replaceChildren(
      ...parts.map(([label, change]) => {
        const b = el(html`<button type="button" class="btn chip" aria-label="Take off ${label}">${label}${icon("x")}</button>`);
        b.onclick = () => setParams(change);
        return b;
      }),
    );
    if (!parts.length) return;
    const clear = el(html`<button type="button" class="btn plain">Clear all</button>`);
    clear.onclick = clearFilter;
    node.append(clear, el(html`<span class="soft small" role="status">${count ? count() : `${filtered().length} of ${everyone.length} people`}</span>`));
  };
  paint();
  const stop = onFilter(() => (node.isConnected || node.fresh ? paint() : stop()));
  node.fresh = true;
  requestAnimationFrame(() => (node.fresh = false));
  return node;
}

// ---------- The menu, or a sheet on a phone
const box = html`<span class="box">${icon("check")}</span>`;
// The list of places is redrawn on every letter; just before that it gets the options that fit.
let moreFor;
document.addEventListener("input", (e) => e.target.matches?.('.selectbody [aria-label="Find in Place"]') && moreFor?.(e.target.value.trim()), true);
function content(what) {
  const f = readFilter();
  const node = el(html`<div class="filterbody"></div>`);
  const listed = what?.();
  const count = (skip, test) => {
    const fits = matcher(skip);
    const some = everyone.filter((p) => fits(p) && test(p));
    return listed ? listed.of(new Set(some.map((p) => p.person))) : some.length;
  };
  const check = (key, value, label, n, on, swatch) =>
    html`<label class="item"><input type="checkbox" data-key="${key}" value="${value}" ${on ? html`checked` : ""}>${box}${swatch && html`<span class="swatch f${swatch}"></span>`}<span class="grow">${label}</span>${n != null && html`<span class="end">${n}</span>`}</label>`;
  const years = everyone.map((p) => p.birth.year).filter(Boolean);
  const low = Math.floor(Math.min(...years) / 25) * 25;
  const high = Math.ceil(Math.max(...years) / 25) * 25;
  const bins = Array.from({ length: (high - low) / 25 }, (_, i) => years.filter((y) => y >= low + i * 25 && y < low + i * 25 + 25).length);
  const top = Math.max(...bins);
  const [a, b] = f.born ? [clamp(f.born[0], low, high), clamp(f.born[1], low, high)] : [low, high];
  node.append(
    el(html`<fieldset><legend class="label">Family</legend>${SITE.branches.map(([, name], i) => check("family", i + 1, name, count("family", (p) => p.person.ids.some((id) => familyOf(id) === i + 1)), f.family.includes(i + 1), i + 1))}</fieldset>`),
    el(html`<fieldset><legend class="label">How sure we are</legend>${levels().map((l) => check("sure", slug(l), l, count("sure", (p) => p.status === l), f.sure.includes(slug(l))))}</fieldset>`),
    el(html`<fieldset class="born"><legend class="label"><span>Born</span><output>${f.born ? `${a} to ${b}` : "Any year"}</output></legend>
      <div class="bars" aria-hidden="true">${bins.map((n, i) => html`<i style="height:${Math.max(4, (n / top) * 100)}%" data-y="${low + i * 25}"></i>`)}</div>
      <div class="range"><span class="fill"></span><input type="range" min="${low}" max="${high}" step="25" value="${a}" aria-label="Born from"><input type="range" min="${low}" max="${high}" step="25" value="${b}" aria-label="Born until"></div></fieldset>`),
  );
  if (parse()[0] === "records") {
    const people = [...new Set(everyone.filter((p) => !p.living).map((p) => p.person.id))].map((id) => P[id]).sort((x, y) => x.name.localeCompare(y.name));
    const who = select({
      label: "Person",
      showLabel: false,
      searchable: true,
      value: f.who ? String(f.who.id) : "",
      options: [{ value: "", label: "Anyone" }, ...people.map((x) => ({ value: String(x.id), label: [x.name, x.years].filter(Boolean).join(", "), short: x.name }))],
      onChange: (v) => setParams({ who: v }),
    });
    const part = el(html`<fieldset class="whose"><legend class="label">Person</legend></fieldset>`);
    part.append(who);
    node.prepend(part);
  }
  const [from, to] = $$(".range input", node);
  const paintRange = () => {
    const [x, y] = [+from.value, +to.value];
    const at = (v) => ((v - low) / (high - low)) * 100 + "%";
    $(".range .fill", node).style.cssText = `left:${at(x)};right:calc(100% - ${at(y)})`;
    $("output", node).textContent = x === low && y === high ? "Any year" : `${x} to ${y}`;
    for (const bar of $$(".bars i", node)) bar.classList.toggle("on", +bar.dataset.y >= x && +bar.dataset.y < y);
    if (!held) share();
  };
  // At rest each end has the half of the line nearest to it. While one is dragged it has all the room up to the other.
  let held = false;
  const part = (input, a, b) => {
    input.min = a;
    input.max = b;
    input.style.setProperty("--a", (a - low) / (high - low));
    input.style.setProperty("--b", (b - low) / (high - low));
  };
  const share = () => {
    const [x, y] = [+from.value, +to.value];
    const middle = Math.max(x, low + Math.floor((x + y - 2 * low - 25) / 50) * 25);
    part(from, low, middle);
    part(to, middle + 25, high);
  };
  const release = () => {
    held = false;
    share();
  };
  for (const input of [from, to]) {
    input.onpointerdown = () => {
      held = true;
      part(input, input === from ? low : +from.value + 25, input === from ? +to.value - 25 : high);
      from.style.zIndex = input === from ? 1 : "";
      to.style.zIndex = input === to ? 1 : "";
    };
    // A browser that takes a touch over for the slider still says when the finger leaves.
    input.onpointerup = input.ontouchend = input.ontouchcancel = () => setTimeout(release);
  }
  const setRange = () => setParams({ born: +from.value === low && +to.value === high ? "" : `${from.value}-${to.value}` });
  from.oninput = () => ((from.value = Math.min(+from.value, +to.value - 25)), paintRange());
  to.oninput = () => ((to.value = Math.max(+to.value, +from.value + 25)), paintRange());
  from.onchange = to.onchange = setRange;
  paintRange();

  const states = new Map();
  for (const s of stops) if (s.state && !states.has(s.state)) states.set(s.state, new Set());
  for (const p of everyone) for (const state of placesOf(p, f.how)) states.get(state)?.add(p.person);
  for (const [state, people] of states) if (!people.size && state !== f.place) states.delete(state);
  const counties = new Map();
  for (const p of everyone) for (const name of placesOf(p, f.how)) if (/ (?:County|Parish), /.test(name)) counties.set(name, (counties.get(name) || new Set()).add(p.person));
  if (f.place && !states.has(f.place) && !counties.has(f.place)) counties.set(f.place, new Set());
  const rowsOf = (map, more) =>
    [...map]
      .map(([label, set]) => ({ value: label, label, count: listed ? listed.of(set) : set.size, ...more }))
      .filter((x) => x.count || x.value === f.place)
      .sort((x, y) => y.count - x.count || x.label.localeCompare(y.label));
  // The list opens with the states, and with the county that is chosen. The other counties come when someone types.
  const first = [{ value: "", label: "Anywhere" }, ...rowsOf(states)];
  const every = [...first, ...rowsOf(counties, { group: "Counties" })];
  const short = every.filter((o) => first.includes(o) || o.value === f.place);
  const where = select({ label: "Place", showLabel: false, searchable: true, options: short, value: f.place, onChange: (v) => setParams({ place: v }) });
  for (const type of ["click", "keydown"]) where.addEventListener(type, () => (where.options = short), true);
  moreFor = (typed) => (where.options = typed ? every : short);
  const row = el(html`<fieldset><legend class="label">Place</legend><div class="placerow"></div></fieldset>`);
  $(".placerow", row).append(
    where,
    segmented({ label: "What happened there", options: Object.entries({ born: "Born", lived: "Lived", died: "Died" }).map(([value, label]) => ({ value, label })), value: f.how, onChange: (v) => setParams({ how: v }) }),
  );
  node.append(row, el(html`<fieldset>${check("story", "1", "In a story", null, f.story)}${check("picture", "1", "Has a picture", null, f.picture)}</fieldset>`));
  node.onchange = (e) => {
    const { key } = e.target.dataset;
    if (!key) return;
    if (key === "story" || key === "picture") return setParams({ [key]: e.target.checked ? "1" : "" });
    setParams({ [key]: $$(`[data-key="${key}"]:checked`, node).map((x) => x.value).join(",") });
  };
  return node;
}
export function openFilter(anchor, what) {
  loadResearch().catch(() => {}); // says who has a picture
  const foot = el(html`<footer class="menufoot"><span class="soft small" role="status"></span><button type="button" class="btn plain">Clear</button></footer>`);
  const paint = () => {
    const listed = what?.();
    const some = filtered();
    const [n, all, noun] = listed ? [listed.of(isFiltered() ? new Set(some.map((p) => p.person)) : null), listed.all, listed.noun] : [some.length, everyone.length, ["person", "people"]];
    $("span", foot).textContent = `${n} of ${all} ${noun[1]}`;
    $("button", foot).disabled = !isFiltered();
    const done = $(".dialogfoot .primary", document);
    if (done) done.textContent = n ? `Show ${plural(n, ...noun)}` : listed ? `No ${noun[1]} match` : "No one matches";
  };
  let stop;
  if (narrow.matches || sideways.matches) {
    const sheet = dialog({ title: "Filter", className: "filtersheet", onClose: () => stop() });
    const body = $(".dialogbody", sheet);
    body.append(content(what));
    sheet.append(el(html`<footer class="dialogfoot"><button type="button" class="btn">Clear</button><button type="button" class="btn primary"></button></footer>`));
    const [clear, done] = $$(".dialogfoot .btn", sheet);
    clear.onclick = () => (clearFilter(), body.replaceChildren(content(what)));
    done.onclick = () => sheet.close();
  } else {
    const holder = el(html`<div class="filtermenu"><div class="scroll"></div></div>`);
    $(".scroll", holder).append(content(what));
    holder.append(foot);
    $("button", foot).onclick = () => (clearFilter(), $(".scroll", holder).replaceChildren(content(what)));
    if (!popover(anchor, holder, { label: "Filter", align: "end", done: () => stop?.() })) return;
  }
  stop = onFilter(paint);
  paint();
}
// What to say when nothing is left
export function nothingLeft(what = "No one matches", picture = "nothing") {
  const parts = activeParts();
  const node = el(html`<div class="empty">${quietArt(picture)}<h2 class="subheading">${what}</h2><p class="soft">${parts.length ? `The filter is set to ${parts.map(([l]) => l).join(", ")}.` : "Try other words."}</p><div class="buttons"></div></div>`);
  for (const [label, change] of parts.slice(-1)) {
    const b = el(html`<button type="button" class="btn">Take off “${label}”</button>`);
    b.onclick = () => setParams(change);
    $(".buttons", node).append(b);
  }
  if (parts.length > 1) {
    const b = el(html`<button type="button" class="btn plain">Clear all</button>`);
    b.onclick = clearFilter;
    $(".buttons", node).append(b);
  }
  return node;
}
