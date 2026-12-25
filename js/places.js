// Places: a map or a list, and the years below them. One filtered list of events feeds all of it.
//   #places                              everyone, everywhere
//   #places/in/Kentucky                  one state, county, town or country; several joined with +
//   #places/in/Grant County, Kentucky/13 the group of markers around it, as gathered at that zoom
//   #places/event/12-1810-birth          one event
//   #places/unmapped                     events without a point on the map
//   #places?person=12                    one person’s way (also #places/person/12)
// After the question mark, besides the shared filter: view=list, by=time, types, name, where, gen, settled,
// years=1750-1810, at=1790 (one year), map=latitude,longitude,zoom.
import { quietArt } from "./art.js";
import { $, $$, el, html, icon, memory, narrow, say } from "./dom.js";
import { EVENT_TYPES, GENERATIONS, P, PRECISION, datesOf, everyone, genOf, isStrong, levelText, loadResearch, research, stops, thumbOf, smallOf, sizeOf, weakLink, loadTexts, texts } from "./model.js";
import { bare, curl, placeName, plural } from "./names.js";
import { activeParts, clearFilter, matcher, onFilter, openFilter, readFilter } from "./filter.js";
import { createSheet } from "./sheet.js";
import { createTimeline, decade } from "./places-timeline.js";
import { ONLY, Y, countyOf, createMap, eitherOf, familiesIn, gapText, gather, isIn, isSpot, keysOf, latOf, legsBetween, nameOf, peopleIn, portOf, possibly, radius, routeOf, shapesOf, torn } from "./geo.js";
import { go, params, parse, replace, setParams } from "./router.js";
import { SITE } from "./site.js";
import { popover, segmented, select, sourceFold, toggleRow } from "./ui.js";
import { findImage, imageUrl } from "./viewer.js";
import { kinship } from "./you.js";

const PANEL = 312;
const OWN = ["types", "name", "where", "gen", "settled", "years", "at"]; // what this page adds to the shared filter
let page = null;

// ---------- Events
// The living have no places here, whatever a record says.
const events = () => (events.list ??= stops.filter((s) => !P[s.person].person.living));
const idOf = (s) => P[s.person].person.id;
const wordly = Object.fromEntries(EVENT_TYPES);
const WHAT = { Community: "In the community", Birth: "Born", Baptism: "Baptized", Marriage: "Married", Death: "Died", Burial: "Buried", Census: "In a census", Residence: "Lived here", Migration: "Moved", Military: "Military service", Property: "Land or property", Estate: "Will or estate", Civic: "Civic record", Family: "Family record", Other: "Recorded" };
const unsettled = (s) => ["Lead", "Probable", "Speculative"].includes(s.label) && P[s.person].proven;
const what = (s) => s.types.map((t) => WHAT[t] || t).map((t, i) => (i ? t.toLowerCase() : t)).join(" and ") + (unsettled(s) ? "?" : "");
const yearsOf = (list) => {
  const all = list.map((s) => s.year);
  const [a, b] = [Math.min(...all), Math.max(...all)];
  return a === b ? String(a) : `${a} to ${b}`;
};
const inOrder = (a, b) => a.year - b.year || a.n - b.n;
const people = (n) => plural(n, "person", "people");
// An address for an event that stays the same when others are added
const keyed = () => {
  if (keyed.byKey) return keyed;
  keyed.byKey = new Map();
  keyed.of = new Map();
  for (const s of events()) {
    const plainKey = `${idOf(s)}-${s.year}-${s.types[0].toLowerCase()}`;
    let key = plainKey;
    for (let i = 2; keyed.byKey.has(key); i++) key = `${plainKey}-${i}`;
    keyed.byKey.set(key, s);
    keyed.of.set(s.n, key);
  }
  return keyed;
};
const regionOf = (s) => `${s.state}|${s.country}`;
// Three shades for how many people were recorded somewhere in an area. The key says the same.
const shadeFor = (n) => (n > 14 ? 3 : n > 4 ? 2 : 1);
const grouped = (list, key) => {
  const m = new Map();
  for (const s of list) m.set(key(s), [...(m.get(key(s)) || []), s]);
  return m;
};
// Which side of the ocean, for the way over to the other one
const sideOf = (s) => (s.lon < -30 ? "America" : s.lon < 45 && s.lat > 34 ? "Europe" : s.country);
// The filter by place also finds events that only may have happened there. They are always marked as such.
const mayBeIn = (s, name) => s.state === name || s.country === name || (torn(s) && s.areas.some((a) => a.state === name || a.country === name));
// A town the records name and we have no point for yet. A county or an old name of the area itself is no such town.
const townOf = (s) => {
  const [first, ...rest] = s.precision === "state" && !/ or |\//.test(s.place) ? s.place.split(", ") : [];
  return rest.length && first !== s.areas[0]?.name ? first.replace(/ \(.*$/, "") : "";
};
const HER = (p) => (p.sex === "F" ? "her" : p.sex === "M" ? "his" : "their");

// ---------- Photographs of a place, or of the ship a record names. Display data only: { image, places, ship?, note? }
const pictured = () => SITE.display.placeImages || [];
const namesPlace = (entry, names) => (entry.places || []).some((n) => names.has(n) || names.has(placeName(n)));
const photosIn = (names) => pictured().filter((x) => namesPlace(x, names));
const shipsFor = (list) => pictured().filter((x) => x.ship && list.some((s) => s.types.includes("Migration") && s.text.includes(x.ship)));
const photo = (x, extra = "") => {
  const image = findImage(x.image);
  if (!image) return "";
  const [w, h] = sizeOf(image.file);
  return html`<figure class="placephoto ${extra}"><a href="${imageUrl(image.id)}" aria-label="Open the picture: ${curl(image.title)}"><img src="${thumbOf(image.file)}" width="${w}" height="${h}" alt="" decoding="async"></a><figcaption><span>${curl(image.title)}</span>${x.note && html`<span>${curl(x.note)}</span>`}<span class="soft">${curl(image.caption)}</span></figcaption></figure>`;
};
const photos = (list) => (list.length ? html`<div class="placephotos" data-gallery>${list.map((x, i) => photo(x, i ? "small" : ""))}</div>` : "");

// ---------- What the address asks for
function read(args) {
  const [kind, rest, more] = args;
  const id = P[+params.get("person")] ? P[+params.get("person")].person.id : kind === "person" && P[+rest] ? P[+rest].person.id : 0;
  const [a, b] = (params.get("years") || "").split("-").map(Number);
  const [lat, lon, k] = (params.get("map") || "").split(",").map(Number);
  let pick = null;
  if (kind === "in" && rest) pick = { in: rest.split("+"), level: more == null || more === "" ? null : +more };
  else if (kind === "event" && keyed().byKey.has(rest)) pick = { event: keyed().byKey.get(rest) };
  else if (kind === "unmapped") pick = { unmapped: true };
  return {
    pick,
    person: id && !P[id].living ? id : 0,
    hidden: !!id && P[id].living, // asked for someone living, whose places stay private
    list: params.get("view") === "list",
    byTime: params.get("by") === "time",
    types: (params.get("types") || "").split(",").filter(Boolean),
    name: params.get("name") || "",
    where: params.get("where") || "",
    gen: params.get("gen") || "",
    settled: params.has("settled"),
    range: a && b && b > a ? [a, b] : null,
    year: +params.get("at") || null,
    map: lat && lon && k ? { lat, lon, k } : null,
  };
}
const pathOf = (pick) =>
  !pick ? "places" : pick.unmapped ? "places/unmapped" : pick.event ? `places/event/${keyed().of.get(pick.event.n)}` : `places/in/${pick.in.map(encodeURIComponent).join("+")}${pick.level != null ? "/" + pick.level : ""}`;

function build(root, args, saved) {
  let S = read(args);
  let step = null; // the event reached with Previous or Next
  let made = {}; // everything worked out from the filter: base, range, moment
  const node = el(html`<div class="placespage">
    <h1 class="vh" tabindex="-1">Places</h1>
    <div class="tools"><nav class="tabs" aria-label="Families"></nav><div class="acts"></div></div>
    <div class="chips" role="group" aria-label="Filter that is on" hidden></div>
    <div class="placesbody">
      <div class="placesmap" hidden>
        <div class="zoom on-map" role="group" aria-label="Zoom">
          <button type="button" class="btn plain only" data-zoom="out" aria-label="Zoom out" data-tip="Zoom out">${icon("minus")}</button>
          <button type="button" class="btn plain only" data-zoom="in" aria-label="Zoom in" data-tip="Zoom in">${icon("plus")}</button>
          <button type="button" class="btn plain only" data-zoom="fit" aria-label="Show everything" data-tip="Show everything">${icon("maximize")}</button>
        </div>
        <div class="placescorner"><span class="placesborders">Today’s borders</span><button type="button" class="btn on-map" data-unmapped></button><button type="button" class="btn on-map" data-key aria-haspopup="dialog" aria-expanded="false">Key</button></div>
        <button type="button" class="btn on-map placesway" hidden><span></span></button>
        <div class="placesnone" hidden></div>
      </div>
      <div class="placeslist" tabindex="-1" hidden></div>
    </div>
    <aside class="side" aria-label="Chosen place" hidden><button type="button" class="grip" aria-label="Make the sheet taller"></button><button type="button" class="btn plain only close" data-shut>${icon("x")}</button><div class="panel"></div></aside>
  </div>`);
  root.append(node);
  const mapBox = $(".placesmap", node);
  const listBox = $(".placeslist", node);
  const side = $(".side", node);
  const panel = $(".panel", node);
  let map = null;
  let sheet = null;

  // ---------- One filtered list
  const passes = (skip) => {
    if (S.hidden) return () => false;
    if (S.person) return (s) => idOf(s) === S.person;
    const match = matcher();
    const fits = new Map();
    for (const p of everyone) fits.set(p.person.id, match(p));
    return (s) =>
      fits.get(idOf(s)) &&
      (!S.name || P[s.person].person.surname === S.name) &&
      (skip === "where" || !S.where || mayBeIn(s, S.where)) &&
      (!S.gen || P[s.person].person.ids.some((id) => genOf(id) === +S.gen)) &&
      (!S.settled || !s.lead);
  };
  const typed = (s) => !S.types.length || s.types.some((t) => S.types.includes(t));
  const ranged = (s) => !S.range || (s.year >= S.range[0] && s.year <= S.range[1]);
  let sign = "";
  function work() {
    const now = JSON.stringify([S.person, S.hidden, S.types, S.name, S.where, S.gen, S.settled, ["family", "sure", "born", "place", "how", "story", "picture"].map((k) => params.get(k)), research.ready]);
    if (now !== sign) {
      sign = now;
      const all = events().filter(passes());
      // A route never leaves a stop out: other kinds of event are only drawn paler.
      made = { ...made, all, base: S.person ? all : all.filter(typed), groups: new Map() };
      made.years = made.base.filter(typed).map((s) => s.year);
      made.last = null;
    }
    made.shown = made.base.filter(ranged);
    const { live, old } = moment();
    made.live = live;
    made.old = old;
    made.now = new Map([...live, ...old].map((s) => [s.n, s]));
  }
  // In one year: what happened then, and for everyone else still living the place they were last recorded in.
  function moment() {
    if (S.year == null) return { live: made.shown, old: [] };
    const trail = time.trail;
    const live = made.shown.filter((s) => s.year <= S.year && s.year > S.year - trail);
    const seen = peopleIn(live);
    const last = new Map();
    for (const s of made.shown) {
      if (s.year > S.year || seen.has(idOf(s))) continue;
      const was = last.get(idOf(s));
      if (!was || inOrder(was, s) <= 0) last.set(idOf(s), s);
    }
    return { live, old: S.person ? made.shown.filter((s) => s.year <= S.year - trail) : [...last.values()].filter((s) => S.year <= until(P[s.person], s)) };
  }
  // Without a year of death, a last record says little after a lifetime.
  const until = (p, s) => p.death.year || Math.min(p.birth.year ? p.birth.year + 80 : 9999, s.year + 40);
  const groupsAt = (level) => {
    if (!made.groups.has(level)) made.groups.set(level, gather(made.base, level));
    return made.groups.get(level);
  };

  // ---------- The chosen place, event or everything unmapped
  function chosen() {
    const { pick } = S;
    if (!pick) return null;
    if (pick.unmapped) return { stops: made.base.filter((s) => !s.shown) };
    if (pick.event) return { stops: [pick.event] };
    if (pick.level != null) {
      const g = groupsAt(pick.level).find((g) => g.parts.has(pick.in[0]));
      if (g) return { stops: g.stops, spots: g.spots };
    }
    const list = made.base.filter((s) => pick.in.some((part) => isIn(s, part)));
    return { stops: list, spots: new Set(list.filter(isSpot).map((s) => s.lon + "," + s.lat)).size };
  }

  // ---------- Tools
  const tabs = $(".tabs", node);
  function paintTabs() {
    const { family } = readFilter();
    const on = S.person || S.hidden ? -1 : family.length === 1 ? family[0] : family.length ? -1 : 0;
    if (tabs.children.length !== SITE.branches.length + 1)
      tabs.innerHTML = String(html`<button type="button" data-family="0">Everyone</button>${SITE.branches.map(([, name], i) => html`<button type="button" data-family="${i + 1}">${name}</button>`)}`);
    for (const b of tabs.children) +b.dataset.family === on ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current");
  }
  tabs.onclick = (e) => {
    const b = e.target.closest("[data-family]");
    if (!b) return;
    const family = b.dataset.family === "0" ? "" : b.dataset.family;
    if (S.person || S.hidden) return visit(null, { person: "", map: "", family });
    setParams({ family });
  };
  const filterButton = el(html`<button type="button" class="btn plain filterbtn" aria-haspopup="dialog" aria-expanded="false">${icon("list-filter")}<span>Filter</span><span class="count" hidden></span></button>`);
  filterButton.onclick = () => openMore();
  const typesButton = el(html`<button type="button" class="btn plain" aria-haspopup="dialog" aria-expanded="false" aria-label="Event types"><span class="wider">Event types</span><span class="tight">Types</span><span class="count" hidden></span>${icon("chevron-down")}</button>`);
  typesButton.onclick = () => openTypes();
  const shareButton = el(html`<button type="button" class="btn plain only" aria-label="Share" data-tip="Share">${icon("share")}</button>`);
  shareButton.onclick = async () => {
    keepCamera(true);
    (await import("./share.js")).share({ title: S.person ? `Places of ${P[S.person].short}` : "Places" });
  };
  const views = segmented({ label: "Show as", options: [{ value: "map", label: "Map" }, { value: "list", label: "List" }], value: S.list ? "list" : "map", onChange: (v) => setParams({ view: v === "list" ? "list" : "" }) });
  $(".acts", node).append(filterButton, typesButton, shareButton, views);
  const mark = (button, n) => {
    $(".count", button).textContent = n;
    $(".count", button).hidden = !n;
  };

  // Every part that is on, with the change that takes it off
  function parts() {
    const own = [
      ...S.types.map((t) => [wordly[t] || t, { types: S.types.filter((x) => x !== t).join(",") }]),
      S.range && [`${S.range[0]} to ${S.range[1]}`, { years: "" }],
    ];
    if (S.person) return [[curl(P[S.person].short), "everyone"], ...own].filter(Boolean);
    if (S.hidden) return [];
    return [
      ...activeParts(),
      S.name && [`Name ${S.name}`, { name: "" }],
      S.where && [`Events in ${S.where}`, { where: "" }],
      S.gen && [GENERATIONS(+S.gen), { gen: "" }],
      S.settled && ["Uncertain events hidden", { settled: "" }],
      ...own,
    ].filter(Boolean);
  }
  const clearAll = () => {
    if (S.person) return visit(null, { person: "", map: "", ...Object.fromEntries(OWN.map((k) => [k, ""])) });
    for (const k of OWN) params.delete(k);
    clearFilter();
  };
  const chips = $(".chips", node);
  function paintChips() {
    const list = parts();
    chips.hidden = !list.length;
    const maybe = S.where ? made.shown.filter((s) => possibly(s, S.where)).length : 0;
    const text = S.person
      ? plural(made.shown.filter(typed).length, "event")
      : `${peopleIn(made.shown).size} of ${people(everyone.length)}, ${plural(made.shown.length, "event")}${maybe ? `, ${maybe} of them only possibly there` : ""}`;
    const now = JSON.stringify([list.map((x) => x[0]), text]);
    if (chips.now === now) return;
    chips.now = now;
    chips.replaceChildren(
      ...list.map(([label, change]) => {
        const b = el(html`<button type="button" class="btn chip" aria-label="${change === "everyone" ? `${label}: show everyone again` : `Take off ${label}`}">${label}${icon("x")}</button>`);
        b.onclick = () => (change === "everyone" ? shut() : setParams(change));
        return b;
      }),
    );
    if (!list.length) return;
    if (list.length > 1 || !S.person) {
      const clear = el(html`<button type="button" class="btn plain">Clear all</button>`);
      clear.onclick = clearAll;
      chips.append(clear);
    }
    chips.append(el(html`<span class="soft small" role="status">${text}</span>`));
  }

  // The shared filter, with what only events have: a name, where they happened, how far back
  function openMore() {
    openFilter(filterButton);
    const holder = $(".filterbody")?.parentElement;
    if (!holder) return;
    const add = () => holder.isConnected && !$(".placesfilter", holder) && $(".filterbody", holder)?.append(moreFilter());
    add();
    // “Clear” in the shared filter draws it afresh, and means these parts as well.
    const watch = new MutationObserver(() => {
      if ($(".placesfilter", holder) || !$(".filterbody", holder)) return;
      setParams(Object.fromEntries(OWN.map((k) => [k, ""])));
      add();
    });
    watch.observe(holder, { childList: true });
    const gone = new MutationObserver(() => holder.isConnected || (watch.disconnect(), gone.disconnect()));
    gone.observe($("#layer"), { childList: true });
  }
  function moreFilter() {
    const box = el(html`<fieldset class="placesfilter"><legend class="label">Events</legend></fieldset>`);
    const all = events();
    const by = (key) => {
      const n = new Map();
      for (const s of all) for (const k of [key(s)].flat()) if (k) n.set(k, (n.get(k) || new Set()).add(idOf(s)));
      return [...n].map(([value, set]) => ({ value, set, count: set.size }));
    };
    const names = by((s) => P[s.person].person.surname).sort((a, b) => a.value.localeCompare(b.value));
    const row = (label, control) => {
      const line = el(html`<div class="placesrow"><span>${label}</span></div>`);
      line.append(control);
      box.append(line);
    };
    const everyoneWith = by(idOf).map((o) => P[o.value]).sort((a, b) => a.name.localeCompare(b.name));
    row(
      "Name",
      select({
        label: "Name",
        showLabel: false,
        searchable: true,
        options: [
          { value: "", label: "Any name" },
          ...names.map((o) => ({ value: "n:" + o.value, label: o.value, count: o.count, group: "Family names" })),
          ...everyoneWith.map((p) => ({ value: "p:" + p.id, label: curl(p.short), note: p.years, group: "One person’s places" })),
        ],
        value: S.person ? "p:" + S.person : S.name ? "n:" + S.name : "",
        initial: "",
        onChange: (v) => {
          if (v[0] !== "p") return setParams({ name: v.slice(2) });
          $(".filtersheet")?.close();
          visit(null, { person: v.slice(2), map: "", name: "" });
        },
      }),
    );
    // Someone who only may have been there is counted and said to be so.
    const where = (states) => {
      const sure = new Map(by((s) => [states ? s.state !== s.country && s.state : s.country].filter((k) => k && !possibly(s, k))).map((o) => [o.value, o.set]));
      return by((s) => [...new Set([s, ...(torn(s) ? s.areas : [])].map((x) => (states ? x.state !== x.country && x.state : x.country)))]).map((o) => {
        const more = o.count - (sure.get(o.value)?.size || 0);
        return { value: o.value, label: o.value, count: o.count, note: more ? `${more === o.count ? (more > 1 ? "all" : "") : more} only possible`.trim() : "" };
      });
    };
    const countries = where(false).sort((a, b) => b.count - a.count);
    const states = where(true).sort((a, b) => a.value.localeCompare(b.value));
    row(
      "Happened in",
      select({
        label: "Happened in",
        showLabel: false,
        options: [
          { value: "", label: "Any place" },
          ...countries.map((o) => ({ ...o, group: "Countries" })),
          ...states.map((o) => ({ ...o, group: "States and regions" })),
        ],
        value: S.where,
        initial: "",
        onChange: (v) => setParams({ where: v }),
      }),
    );
    const gens = by((s) => P[s.person].person.ids.map((id) => String(genOf(id)))).sort((a, b) => a.value - b.value);
    row(
      "Generation",
      select({
        label: "Generation",
        showLabel: false,
        searchable: false,
        options: [{ value: "", label: "Any" }, ...gens.map((o) => ({ value: o.value, label: GENERATIONS(+o.value), count: o.count }))],
        value: S.gen,
        initial: "",
        onChange: (v) => setParams({ gen: v }),
      }),
    );
    box.append(toggleRow({ label: "Hide uncertain events", on: S.settled, onChange: (on) => setParams({ settled: on ? "1" : "" }) }));
    return box;
  }
  function openTypes() {
    const pool = made.all.filter(ranged);
    const n = new Map();
    for (const s of pool) for (const t of new Set(s.types)) n.set(t, (n.get(t) || 0) + 1);
    const list = [...new Set([...EVENT_TYPES.map(([t]) => t), ...n.keys()])].filter((t) => n.get(t) || S.types.includes(t));
    const body = el(html`<div class="placestypes"><fieldset><legend class="vh">Event types</legend>${list.map((t) => html`<label class="item"><input type="checkbox" value="${t}" ${S.types.includes(t) ? html`checked` : ""}><span class="box">${icon("check")}</span><span class="grow">${wordly[t] || t}</span><span class="end">${n.get(t) || 0}</span></label>`)}</fieldset><footer class="menufoot"><span class="soft small" role="status"></span><button type="button" class="btn plain">Clear</button></footer></div>`);
    const foot = () => {
      $(".menufoot span", body).textContent = plural(pool.filter(typed).length, "event");
      $(".menufoot button", body).disabled = !S.types.length;
    };
    body.onchange = () => {
      setParams({ types: $$("input:checked", body).map((x) => x.value).join(",") });
      foot();
    };
    $(".menufoot button", body).onclick = () => {
      for (const x of $$("input", body)) x.checked = false;
      setParams({ types: "" });
      foot();
    };
    foot();
    popover(typesButton, body, { label: "Event types", align: "end" });
    $("input", body)?.focus({ preventScroll: true });
  }

  // ---------- Moving through the page
  let auto = true; // the map still stands where the page put it
  let writing = 0;
  const cameraText = () => {
    const c = map?.camera.get();
    const { w, h } = map?.camera.size() || {};
    if (!w) return "";
    return `${latOf((h / 2 - c.y) / c.k).toFixed(4)},${((w / 2 - c.x) / c.k).toFixed(4)},${+c.k.toPrecision(4)}`;
  };
  function keepCamera(now) {
    clearTimeout(writing);
    if (auto || !map || S.list) return;
    const put = () => {
      const text = cameraText();
      if (!text || !node.isConnected || params.get("map") === text) return;
      params.set("map", text);
      replace("#" + pathOf(S.pick));
    };
    if (now) put();
    else writing = setTimeout(put, 250);
  }
  // A new step in the history, so that Back undoes exactly this
  function visit(pick, changes = {}) {
    time.stop(false);
    clearTimeout(writing);
    const next = new URLSearchParams(params);
    if (map && !S.list && cameraText()) next.set("map", cameraText());
    if (S.year != null && time.year !== false) next.set("at", S.year);
    for (const [k, v] of Object.entries(changes)) v === "" ? next.delete(k) : next.set(k, v);
    go(`#${pathOf(pick)}?${next.toString().replaceAll("%2C", ",")}`);
  }
  // The cross: one step back if that is where the reader came from, otherwise simply without the choice.
  function shut() {
    const from = history.state?.from?.hash;
    const less = (text) => {
      const q = new URLSearchParams(text || "");
      for (const k of ["map", "person"]) q.delete(k);
      return q.toString();
    };
    const target = S.pick && S.person ? `places` : "places";
    if (from && from.slice(1).split("?")[0] === target && less(from.split("?")[1]) === less(params.toString()) && !(S.pick && S.person)) {
      const back = new URLSearchParams(from.split("?")[1] || "");
      if (S.pick || !back.has("person")) return history.back();
    }
    if (S.person && !S.pick) return visit(null, { person: "", map: "" });
    replace("#places");
    refresh([]);
  }
  const showEverything = (every = true) => {
    auto = true;
    params.delete("map");
    replace("#" + pathOf(S.pick));
    fit({ every });
  };

  // ---------- The map
  // On a phone the buttons in the corner take the whole last row, so no marker is put there.
  const covered = () => (side.hidden ? (narrow.matches ? { bottom: 56 } : {}) : narrow.matches ? { bottom: Math.max(0, Math.min(sheet?.height() || 0, innerHeight * 0.6) - below()) } : { right: PANEL });
  // How much of the page lies under the map: the years and the tab bar
  const below = () => Math.max(0, innerHeight - mapBox.getBoundingClientRect().bottom);
  function openMap() {
    if (map) return;
    map = createMap(mapBox, {
      label: "Map. Arrow keys move it, plus and minus zoom.",
      inset: covered,
      avoid: () => [$(".zoom", node), $(".placescorner", node), way],
      onMark(m) {
        // A second press on the chosen marker lets go of it.
        if (m.on && S.pick) return shut();
        if (S.person) return visit({ in: [m.key], level: map.level });
        visit(m.stops.length === 1 ? { event: m.stops[0] } : { in: [m.key], level: m.parts.size > 1 ? map.level : null });
      },
      onNote(key) {
        const n = notesNow().find((n) => n.key === key);
        if (n?.on && S.pick) return shut();
        visit(n?.event ? { event: n.event } : { in: [key] });
      },
      onRest() {
        keepCamera();
        paintWay();
      },
    });
    mapBox.prepend(map.node);
    // A voyage starts in a port, and an area has a frame, that only the map files know: then the map is drawn and placed again.
    map.ready([...events().flatMap(shapesOf)]).then(() => {
      if (!map || S.list) return;
      drawMap();
      if (auto && (S.person || S.pick)) fit({ animate: false, pick: !!S.pick && !S.pick.unmapped });
    }, () => {});
    for (const type of ["pointerdown", "wheel", "keydown"])
      map.node.addEventListener(type, () => (auto = false), { passive: true, capture: true });
  }
  const titleOf = (g, list) => {
    const words = [`${nameOf(g.stops, { long: true })}: ${people(peopleIn(list).size)}`];
    if (S.year == null) words[0] += `, ${plural(list.length, "event")}, ${yearsOf(list)}`;
    else {
      const now = list.filter((s) => made.liveSet.has(s.n));
      words[0] += now.length ? `, ${plural(now.length, "event")} in ${S.year}` : `, last recorded here in ${yearsOf(list)}`;
    }
    if (list.every((s) => s.precision === "area")) words.push("Only the county or area is known");
    if (list.every((s) => s.lead)) words.push("Not confirmed yet");
    return words.join(". ") + ".";
  };
  function marksAt(level) {
    const on = new Set(made.chosen?.stops.map((s) => s.n));
    const some = !!on.size && !S.pick?.unmapped;
    const alone = groupsAt(level).filter((g) => g.stops.some((s) => on.has(s.n))).length === 1;
    return groupsAt(level).map((g) => {
      const list = g.stops.filter((s) => made.now.has(s.n));
      const n = S.person ? +!!g.stops.length : peopleIn(list).size;
      const hot = S.year != null && list.some((s) => made.liveSet.has(s.n));
      const own = step && list.includes(step);
      const shown = S.person ? g.stops : list;
      return {
        ...g,
        r: S.person ? 7.5 : radius(n),
        n,
        families: familiesIn(shown),
        open: shown.length > 0 && shown.every((s) => s.lead),
        area: shown.length > 0 && shown.every((s) => s.precision === "area"),
        old: S.year != null && !hot && !S.person,
        hot: hot && !S.person,
        on: some && g.stops.some((s) => on.has(s.n)) && (!S.pick?.event || g.stops.includes(S.pick.event)),
        dim: !!S.person && !g.stops.some((s) => typed(s) && made.now.has(s.n)),
        label: S.person ? yearsOf(g.stops) : own ? `${step.year} ${what(step)}` : some && alone && g.stops.some((s) => on.has(s.n)) ? nameOf(g.stops) : "",
        name: S.person ? "" : nameOf(g.stops),
        title: n ? titleOf(g, shown) : "",
      };
    });
  }
  // Places known only by state, region or country: how many were recorded there, and how many more may have been
  const countIn = (list, name) => {
    const sure = peopleIn(list.filter((s) => !possibly(s, name)));
    const all = peopleIn(list);
    return { n: sure.size, all: all.size, more: all.size - sure.size };
  };
  const countText = ({ n, more }) => (n ? `${people(n)}${more ? `, ${more} more possible` : ""}` : `${people(more)}, possibly`);
  // The event the reader has stepped to or opened
  const told = () => step || S.pick?.event;
  function notesNow() {
    if (S.person) return stopsNow();
    const one = told();
    const by = new Map();
    for (const s of one && !made.base.includes(one) ? [...made.base, one] : made.base)
      for (const a of s.areas) (by.get(a.name + ONLY) || by.set(a.name + ONLY, { area: a, list: [] }).get(a.name + ONLY)).list.push(s);
    return [...by].map(([key, { area, list }]) => {
      const now = countIn(list.filter((s) => made.now.has(s.n)), area.name);
      const here = one && list.includes(one);
      const words = here ? `${one.year} ${what(one)}${possibly(one, area.name) ? ", possibly" : ""}` : "";
      return {
        ...now,
        all: Math.max(now.all, +!!here),
        key,
        state: area.name,
        kind: area.kind,
        parts: [keysOf(area)],
        short: words || (now.n ? `+${now.n}` : `${now.more} possible`),
        long: words || countText(now),
        about: "exact place not known",
        title: `${area.name}, exact place not known: ${words || countText(now)}`,
        on: here || !!S.pick?.in?.includes(key),
        maybe: here && possibly(one, area.name),
      };
    });
  }
  // On one person’s way: a dot in each area, and one for each place it may have been
  function stopsNow() {
    const by = new Map();
    for (const s of made.base) {
      const key = !s.areas.length ? "" : torn(s) ? `event ${s.n}` : s.areas[0].name + ONLY;
      if (key) by.set(key, [...(by.get(key) || []), s]);
    }
    return [...by].map(([key, list]) => {
      const [s] = list;
      const maybe = torn(s);
      const did = what(s).replace("?", "").replace("Lived here", "Lived");
      const state = maybe ? `${did}${s.types.includes("Migration") ? " to" : " in"} ${eitherOf(s)},` : s.areas[0].name;
      const point = list.find((s) => s.mapped);
      return {
        key,
        state,
        kind: s.areas[0].kind,
        event: maybe ? s : null,
        parts: maybe ? s.areas.map(keysOf) : [shapesOf(s)],
        n: 1,
        all: 1,
        short: yearsOf(list),
        long: yearsOf(list),
        about: maybe ? "more than one place is possible" : "place not known",
        title: maybe ? `${state} ${s.year}. More than one place is possible` : `${state}, place not known, ${yearsOf(list)}`,
        on: maybe ? S.pick?.event === s : !!S.pick?.in?.includes(key) || list.includes(S.pick?.event),
        stop: true,
        maybe,
        at: point ? { x: point.lon, y: Y(point.lat) } : null,
      };
    });
  }
  // What the land says about the years and the filter that are on
  function shadesNow() {
    const now = [...made.now.values()];
    const by = new Map();
    for (const s of now) if (!torn(s)) for (const key of shapesOf(s)) by.set(key, (by.get(key) || new Set()).add(idOf(s)));
    // Two shires of one country: the country is certain, the shire isn't, so nothing is shaded for it but the stripes.
    return {
      tint: new Map([...by].map(([key, set]) => [key, S.person ? 2 : shadeFor(set.size)])),
      hatch: new Set([...now.filter(torn).flatMap(shapesOf).filter((key) => !by.has(key)), ...[told()].filter((s) => s && torn(s)).flatMap(shapesOf)]),
      ours: new Set(now.filter((s) => s.shown && !torn(s)).flatMap((s) => (s.areas.length ? shapesOf(s) : [regionOf(s)]))),
    };
  }
  function drawMap(keep) {
    if (!map || S.list) return;
    const route = S.person ? routeOf(made.base) : null;
    const only = S.pick?.in && made.chosen.stops[0];
    const area = only && only.areas.find((a) => S.pick.in[0] === a.name + ONLY);
    const asked = area ? area.shapes.map((x) => x.join("|")) : only && S.pick.in[0] === only.state ? [regionOf(only)] : [];
    map.update(
      {
        marks: marksAt,
        legs: (level, marks) => (route ? legsBetween(route, marks, gapText).map((l) => ({ ...l, dim: S.year != null && (l.sail ?? l.to.stops?.[0]?.year ?? 0) > S.year })) : []),
        notes: notesNow(),
        ...shadesNow(),
        chosen: new Set(told() ? shapesOf(told()) : asked),
      },
      { keep },
    );
    paintWay();
    const lost = made.base.filter((s) => !s.shown && ranged(s)).length;
    const button = $("[data-unmapped]", node);
    button.hidden = !lost;
    button.textContent = `${plural(lost, "event")} not on the map`;
    button.setAttribute("aria-pressed", String(!!S.pick?.unmapped));
    const none = $(".placesnone", node);
    const why = S.hidden ? "hidden" : chips.now;
    none.hidden = !!made.shown.length;
    if (!made.shown.length && none.now !== why) (none.now = why), none.replaceChildren(nothing());
  }
  // An event known only by an area is looked for in the middle of it, or in all of it.
  const pointsOf = (list) => list.flatMap((s) => (s.mapped ? [s] : map.middlesOf(s)));
  function fit({ animate = true, pick = false, every = false } = {}) {
    if (!map) return;
    const some = pick && made.chosen?.stops.length ? made.chosen.stops : S.person || made.shown.length ? made.shown : [];
    const asked = some.length ? some : S.person ? made.base : events();
    const known = asked.filter(isSpot);
    let list = known;
    if (S.person && !pick) list = [...asked.flatMap((s) => (s.mapped ? [s] : map.framesOf(s))), ...asked.map(portOf).filter(Boolean)];
    else if (!known.length) {
      // An area that was opened is shown by itself, not with the other places its events may belong to.
      const names = pick && S.pick?.in ? S.pick.in.filter((k) => k.endsWith(ONLY)).map((k) => k.replace(ONLY, "")) : [];
      list = asked.flatMap((s) => map.framesOf(names.length ? { areas: s.areas.filter((a) => names.includes(a.name)) } : s));
      if (!list.length) list = asked.filter((s) => s.mapped);
      if (!list.length) list = events().filter(isSpot);
    } else if (!pick && !every) {
      // The page opens where most of the family was, on one side of the ocean, and one record far away doesn't shrink the whole map.
      const sides = [...grouped(list, sideOf).values()].sort((a, b) => b.length - a.length);
      if (sides[0].length / list.length > 0.6) list = sides[0];
      const n = new Map();
      for (const s of list) for (const key of new Set([s.state, `in ${s.country}`])) n.set(key, (n.get(key) || 0) + 1);
      const main = list.filter((s) => n.get(s.state) / list.length >= 0.02 || (s.country !== "United States" && n.get(`in ${s.country}`) > 2));
      if (main.length) list = main;
    }
    map.show(list, { pad: narrow.matches ? (S.person ? 58 : 34) : S.person ? 90 : 56, most: known.length ? (pick ? 160 : 90) : 60, animate, whole: !S.person && !pick });
  }
  function reveal(list) {
    const points = map ? pointsOf(list) : [];
    if (!points.length || map.sees(points, 24)) return;
    const [p] = points;
    // Just past the edge the map moves a little; from the other side of the ocean the event comes to the middle.
    const { w, h } = map.camera.size();
    map.camera.reveal(p.x ?? p.lon, p.y ?? Y(p.lat), { margin: map.sees([p], -160) ? (narrow.matches ? 48 : 90) : Math.min(w, h) * 0.4 });
  }
  // The other side of the ocean, when nothing of it is in view: a way over at the edge of the map
  const way = $(".placesway", node);
  function paintWay() {
    if (!map || S.list) return;
    const list = [...made.now.values()].filter((s) => s.mapped);
    const { w } = map.camera.size();
    const c = map.camera.get();
    const away = [...grouped(list, sideOf)].filter(([, all]) => !map.sees(all, 0)).sort((a, b) => b[1].length - a[1].length)[0];
    way.hidden = !away || !w || S.hidden;
    if (way.hidden) return;
    const [name, all] = away;
    const right = all[0].lon * c.k + c.x > w / 2;
    const n = peopleIn(all).size;
    const now = `${name}|${n}|${right}`;
    way.go = all;
    if (way.now === now) return;
    way.now = now;
    way.classList.toggle("left", !right);
    way.innerHTML = String(html`${!right && icon("arrow-left")}<span>${name} <span class="soft">${n}</span></span>${right && icon("arrow-right")}`);
    way.setAttribute("aria-label", `Go to ${name}, ${people(n)}`);
  }
  way.onclick = () => {
    const spots = way.go.filter(isSpot);
    map.show(spots.length ? spots : way.go, { pad: narrow.matches ? 44 : 72, most: 40, whole: true });
    map.node.focus({ preventScroll: true });
  };
  function nothing() {
    if (S.hidden) {
      const box = el(html`<div class="empty">${quietArt("places")}<h2 class="subheading">Places of living people aren’t shown</h2><p class="soft">We keep them private.</p><div class="buttons"><button type="button" class="btn">Show everyone else</button></div></div>`);
      $("button", box).onclick = () => visit(null, { person: "", map: "" });
      return box;
    }
    const list = parts();
    const box = el(html`<div class="empty">${quietArt("places")}<h2 class="subheading">Nothing recorded here</h2><p class="soft">${list.length ? `The filter is set to ${list.map(([l]) => l).join(", ")}.` : "No event has a place yet."}</p><div class="buttons"></div></div>`);
    const last = list.at(-1);
    if (last) {
      const b = el(html`<button type="button" class="btn">Take off “${last[0]}”</button>`);
      b.onclick = () => (last[1] === "everyone" ? shut() : setParams(last[1]));
      $(".buttons", box).append(b);
    }
    if (list.length > 1) {
      const b = el(html`<button type="button" class="btn plain">Clear all</button>`);
      b.onclick = clearAll;
      $(".buttons", box).append(b);
    }
    return box;
  }
  function openKey(anchor) {
    const pin = (cls) => html`<span class="pin ${cls}" aria-hidden="true"><span></span></span>`;
    popover(
      anchor,
      el(html`<div class="placeskey geomap-key"><h2 class="vh">Key</h2><ul>
        <li>${pin("one")}<span>The town or place is known</span></li>
        <li>${pin("one area")}<span>Approximate: only the county or area is known</span></li>
        <li>${pin("one open")}<span>Uncertain: we’re not sure about the person or the event yet</span></li>
        <li><span class="keyshade" aria-hidden="true"><i></i><i></i><i></i></span><span>Colored area: we only know the state, region or country. Darker is more people: 1 to 4, 5 to 14, 15 or more</span></li>
        <li><span class="keyshade maybe" aria-hidden="true"></span><span>Striped area: one of two or more possible places</span></li>
        <li><b aria-hidden="true">+19</b><span>19 more people, exact place not known</span></li>
        <li><span class="keyline" aria-hidden="true"></span><span>From one recorded place to the next. The route is not recorded</span></li>
      </ul><ul class="keyfamilies">${SITE.branches.map(([, name], i) => html`<li><span class="swatch f${(i % 4) + 1}"></span><span>${name}</span></li>`)}<li><span class="swatch keyboth"></span><span>Several families</span></li></ul>
      <p class="soft small">A number counts people. Borders are today’s, from <a class="link" href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a> and the US Census Bureau.</p></div>`),
      { label: "Key to the map", align: "end" },
    );
  }

  // ---------- One event, in the panel and in the list
  const kindIn = (list, key) => list.flatMap((s) => s.areas).find((a) => a.name + ONLY === key)?.kind || "state";
  const inPlace = (s, short) => {
    if (!s.shown) return S.pick?.unmapped ? curl(s.place) : html`${curl(s.place)} <span class="soft">(not on the map)</span>`;
    if (s.precision === "state") return / or |\//.test(s.place) || s.areas[0]?.name !== s.place.split(", ")[0] ? curl(s.place) : `${curl(s.place)}, place not known`;
    return curl(short && s.state ? s.place.replace(`, ${s.state}`, "") : s.place);
  };
  // How well the place is known, in one line
  const howWell = (s) => {
    const town = townOf(s);
    if (town) return `We haven’t put ${curl(town)} on the map yet`;
    return s.precision === "area" ? "Only the county or area is known, so the marker is approximate" : s.only || PRECISION[s.precision];
  };
  const LOOSE = { Probable: "only probable", Conditional: "not confirmed yet", Speculative: "only possible", Unresolved: "still open" };
  function whyUnsure(p) {
    if (p.proven) return "We’re not sure about this event yet.";
    const weak = weakLink(p.id);
    // A father and a son of one name are told apart by the year.
    const same = weak && bare(P[weak].short) === bare(p.short);
    const through = weak ? `the link through ${curl(bare(P[weak].short))}${same ? ` (${datesOf(P[weak]).split(", ")[0]})` : ""} is ${LOOSE[P[weak].status] || "still open"}` : "";
    const self = p.sex === "F" ? "herself" : p.sex === "M" ? "himself" : "";
    if (isStrong(p) && weak) return `We’re ${p.status === "Confirmed" ? "sure" : "fairly sure"} about ${curl(p.first)}${self && ` ${self}`}, but ${through}.`;
    return `We’re not sure yet that ${curl(p.first)} belongs in this tree. ${curl(SITE.display.evidenceNote?.[p.id] || levelText(p.status))}${through && ` And ${through}${P[weak].status === p.status ? " too" : ""}.`}`;
  }
  const details = (s) => {
    const p = P[s.person];
    const place = s.mapped && s.full !== s.place && !/state only/.test(s.full) && s.full;
    return html`<div class="placetext"><p>${curl(s.text)}</p>${s.precision !== "place" && html`<p class="soft small">${howWell(s)}.</p>`}${place && html`<p class="soft small">Recorded as ${curl(place)}</p>`}${s.lead && html`<p class="soft small">${whyUnsure(p)}</p>`}${sourceFold(s.sources)}</div>`;
  };
  function entry(s, { who = true, where = true, open = false } = {}) {
    const p = P[s.person];
    return html`<li class="placeevent" data-n="${s.n}"><time>${s.year}</time><div>${who && html`<a class="name" href="#person/${idOf(s)}">${curl(p.short)}</a>`}<details class="fold" ${open ? html`open` : ""}><summary><span>${what(s)}${where && html`, ${inPlace(s, where === "short")}`}</span>${icon("chevron-right")}</summary>${details(s)}</details></div></li>`;
  }
  const lastly = (s) =>
    html`<li><a class="pair" href="#person/${idOf(s)}"><span class="name">${curl(P[s.person].short)}</span><span>last recorded here in ${s.year}</span></a></li>`;
  const part = (title, body, extra = "") => html`<section class="section ${extra}"><h3>${title}</h3>${body}</section>`;
  const entries = (list, options) => html`<ol class="placeevents">${[...list].sort(inOrder).map((s) => entry(s, { open: list.length < 3, ...options }))}</ol>`;

  function panelOf() {
    const p = S.person && P[S.person];
    const { pick } = S;
    if (pick?.event) {
      const s = pick.event;
      const who = P[s.person];
      const near = s.mapped ? made.base.filter((o) => o !== s && o.mapped && o.lon === s.lon && o.lat === s.lat) : [];
      return {
        name: `${what(s)}, ${curl(who.short)}`,
        shut: "Close",
        images: [...photosIn(new Set([s.place])), ...shipsFor([s])],
        head: html`<h2 class="heading" tabindex="-1">${curl(who.short)}</h2><p class="soft">${what(s)}, ${s.year}</p><p class="soft">${inPlace(s)}</p>`,
        body: html`<div class="buttons"><a class="btn" href="#person/${idOf(s)}">Open ${HER(who)} page</a>${!S.person && who.person.stops.length > 1 && html`<button type="button" class="btn" data-person="${idOf(s)}">Show ${HER(who)} route</button>`}</div>
          <section class="section">${details(s)}</section>
          ${near.length ? part("Also recorded here", entries(near, { where: new Set(near.map((o) => o.place)).size > 1 && "short", open: false })) : ""}`,
      };
    }
    if (pick?.unmapped) {
      const list = made.chosen.stops.filter(ranged);
      const vague = notesNow().filter((n) => n.all).sort((a, b) => b.n - a.n || b.all - a.all || a.state.localeCompare(b.state));
      return {
        name: "Not on the map",
        shut: "Close",
        images: [],
        head: html`<h2 class="heading" tabindex="-1">${list.length ? `${plural(list.length, "event")} not on the map` : "Not on the map"}</h2>${list.length > 0 && html`<p class="soft">The records don’t name a place we could point to.</p>`}`,
        body: html`${list.length ? html`<section class="section">${entries(list, { who: !S.person })}</section>` : ""}${vague.length ? part("On the map as a colored area", html`<p class="soft">We only know the state, region or country.</p><ul>${vague.map((n) => html`<li><button type="button" class="pair" data-in="${n.key}"><span class="name">${n.state}</span><span>${countText(n)}</span></button></li>`)}</ul>`) : ""}`,
      };
    }
    if (pick) {
      const all = made.chosen.stops;
      const title = pick.in.length === 1 && pick.level == null ? pick.in[0].replace(ONLY, "") : all.length && all.every(torn) ? eitherOf(all[0]) : all.length ? nameOf(all) : pick.in[0];
      const [short, ...rest] = title.split(", ");
      const list = all.filter((s) => made.now.has(s.n));
      const live = list.filter((s) => made.liveSet.has(s.n));
      const old = list.filter((s) => !made.liveSet.has(s.n));
      const one = new Set(all.map((s) => s.place)).size === 1;
      const states = [...new Set(all.map((s) => s.state))];
      const only = pick.in[0].endsWith(ONLY);
      const area = !only && all.length && all.every((s) => s.precision === "area");
      // Of an area, first what was recorded there, then what only may have been
      const here = only ? pick.in[0].replace(ONLY, "") : "";
      const maybe = here ? live.filter((s) => possibly(s, here)) : [];
      const sure = live.filter((s) => !maybe.includes(s));
      const tally = countIn(list, here);
      const count = S.year == null && maybe.length ? `${tally.n ? `${people(tally.n)}, ${plural(sure.length, "event")}, ${yearsOf(sure)}` : ""}` : S.year != null ? `${people(peopleIn(list).size)} in ${S.year}${old.length ? ", from the last recorded place" : ""}` : list.length ? `${people(peopleIn(list).size)}, ${plural(list.length, "event")}, ${yearsOf(list)}` : "";
      const near = rest.join(", ") || (states.length === 1 && states[0] !== short ? states[0] : "");
      const names = new Set([...all.map((s) => s.place), ...(pick.level == null ? [pick.in[0]] : [])]);
      return {
        name: title,
        shut: "Close",
        images: photosIn(names),
        head: html`<h2 class="heading" tabindex="-1">${curl(short)}</h2>${near && html`<p class="soft">${curl(near)}</p>`}${only && (sure.length || !maybe.length) && html`<p class="soft">Only the ${kindIn(all, pick.in[0])} is known, not the place in it</p>`}${area && html`<p class="soft">Only the county or area is known</p>`}${count && html`<p class="soft">${count}</p>`}${maybe.length > 0 && tally.more > 0 && html`<p class="soft">${tally.n ? `${tally.more} more ${tally.more > 1 ? "people" : "person"}` : people(tally.more)} may have been here</p>`}`,
        body: html`${!S.list && made.chosen.spots > 1 ? html`<div class="buttons"><button type="button" class="btn" data-closer>${icon("plus")}Zoom in on these ${made.chosen.spots} places</button></div>` : ""}
          ${maybe.length ? [[sure, "Recorded in"], [maybe, "Possibly"]].map(([some, word]) => some.length > 0 && part(html`${word} ${curl(here)} <span class="soft">(${some.length})</span>`, entries(some, { where: true }))) : ""}
          ${live.length && !maybe.length ? part(S.year != null ? `In ${S.year}` : "In date order", entries(live, { who: !S.person, where: !one && !only && (states.length === 1 ? "short" : true) })) : ""}
          ${old.length ? part("Earlier", html`<ul>${old.sort((a, b) => b.year - a.year).map(lastly)}</ul>`) : ""}
          ${!list.length ? html`<section class="section"><p class="soft">${all.length ? "Nothing here in these years." : "Nothing here with this filter."}</p></section>` : ""}`,
      };
    }
    if (p) {
      const { sorted } = routeOf(made.base);
      const lost = sorted.filter((s) => !s.shown).length;
      return {
        name: p.name,
        shut: "Show everyone again",
        images: [],
        head: html`<h2 class="heading" tabindex="-1">${curl(p.name)}</h2><p class="soft">${datesOf(p)}</p>${p.id > 1 && html`<p class="soft">${kinship(p)}</p>`}`,
        body: html`<div class="buttons"><a class="btn" href="#person/${p.id}">Open ${HER(p)} page</a><a class="btn" href="#family/${p.id}">Show in the tree</a></div>
          ${sorted.length ? part("Recorded places", html`<ol class="placeevents route">${sorted.map((s) => entry(s, { who: false }))}</ol>`) : html`<section class="section"><p class="soft">No event of ${HER(p)} life has a recorded place yet.</p></section>`}
          ${sorted.length > 1 && html`<p class="soft small placesend">The way from one place to the next is not recorded.${lost ? ` ${plural(lost, "stop")} could not be put on the map.` : ""}</p>`}`,
      };
    }
    return null;
  }
  let panelNow = "";
  let shownFor = "";
  function paintPanel() {
    const now = panelOf();
    node.classList.toggle("has-panel", !!now);
    if (!now) {
      panelNow = shownFor = "";
      side.hidden = true;
      sheet?.end();
      sheet = null;
      side.removeAttribute("style");
      return;
    }
    // The picture is part of the first drawing or comes with nothing below it yet, so nothing moves.
    const waiting = now.images.length && !research.ready && !research.failed;
    if (waiting) loadResearch().catch(() => (research.failed = true)).then(() => node.isConnected && paintPanel());
    const text = String(html`<header class="who-head">${now.head}</header>${waiting ? "" : html`${photos(now.images)}${now.body}`}`);
    const key = pathOf(S.pick) + S.person;
    if (text !== panelNow) {
      const top = panel.scrollTop;
      const open = key === shownFor ? $$("details[open]", panel).map((d) => d.closest("[data-n]")?.dataset.n) : [];
      panel.innerHTML = panelNow = text;
      for (const n of open) $(`[data-n="${n}"] details`, panel)?.setAttribute("open", "");
      panel.scrollTop = key === shownFor ? top : 0;
    }
    const button = $("[data-shut]", side);
    button.setAttribute("aria-label", now.shut);
    button.dataset.tip = now.shut;
    side.setAttribute("aria-label", now.name);
    if (key !== shownFor) say(now.name);
    shownFor = key;
    const fresh = side.hidden;
    side.hidden = false;
    if (narrow.matches && !sheet) {
      const full = () => Math.round(innerHeight * 0.86);
      sheet = createSheet({
        node: side,
        handle: $(".grip", side),
        body: panel,
        stops: () => {
          side.style.height = full() + "px";
          return [0, Math.min(252, full()), Math.round(innerHeight * 0.56), full()];
        },
        onRest: (h) => h === 0 && (S.pick || S.person) && shut(),
      });
      sheet.to(1, { animate: fresh });
    }
  }
  side.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if ("shut" in b.dataset) shut();
    if (b.dataset.person) visit(null, { person: b.dataset.person, map: "", view: "" });
    if (b.dataset.in) visit({ in: b.dataset.in.split("+") });
    if ("closer" in b.dataset) {
      auto = false;
      map.show(made.chosen.stops.filter(isSpot), { pad: narrow.matches ? 40 : 90, most: 1200 });
    }
  });
  // Opening an entry shows where it was.
  side.addEventListener("toggle", (e) => {
    const n = e.target.matches?.(".fold[open]") && e.target.closest("[data-n]")?.dataset.n;
    if (n && !S.list && e.isTrusted && side.dataset.ready) reveal([stops[n]]);
  }, true);

  // ---------- The list
  function groupsOf(list) {
    const by = (items, key) => [...grouped(items, key)];
    if (S.byTime) return by([...list].sort(inOrder), (s) => decade(s.year)).map(([d, items]) => ({ title: `${d}s`, items: [{ items }] }));
    const most = (a, b) => b[1].length - a[1].length || String(a[0]).localeCompare(String(b[0]));
    // Two states, or a state and "Europe". Two counties of one state stay in their state.
    const split = (s) => torn(s) && !(s.areas.length > 1 && s.state);
    const states = by(list.filter((s) => s.shown && !split(s)), (s) => s.state || s.place).sort(most);
    const several = by(list.filter(split), (s) => (s.areas.length > 1 ? s.areas.map((a) => a.name).sort().join(" or ") : s.place)).sort(most);
    const off = list.filter((s) => !s.shown);
    return [
      ...states.map(([state, items]) => {
        const { country } = items[0];
        const groups = by(items, (s) => (s.precision === "state" ? (!s.state || s.areas[0]?.name === s.place.split(", ")[0] && s.areas[0].name === state ? "" : s.place.replace(`, ${state}`, "")) : countyOf(s) || s.place.replace(`, ${s.state}`, "")));
        return {
          title: !country || !items[0].state || state === country || country === "United States" ? state : `${state}, ${country}`,
          part: state,
          items: groups
            .sort((a, b) => !a[0] - !b[0] || most(a, b))
            .map(([name, inside]) => ({ title: name || (groups.length > 1 ? "Place not known" : ""), part: name ? (countyOf(inside[0]) ? `${name}, ${state}` : inside[0].place) : items[0].state ? state + ONLY : state, items: inside.sort(inOrder) })),
        };
      }),
      several.length && { title: "More than one possible place", items: several.map(([title, items]) => ({ title, part: [...new Set(items.map((s) => s.place))].join("+"), items: items.sort(inOrder) })) },
      off.length && { title: "Not on the map", items: [{ items: off.sort(inOrder) }] },
    ].filter(Boolean);
  }
  const thumb = (items, part) => {
    const x = photosIn(new Set([...items.map((s) => s.place), part].filter(Boolean)))[0];
    if (!x) return "";
    const image = research.ready && findImage(x.image);
    if (research.ready && !image) return "";
    return html`<span class="placethumb">${image && html`<img src="${smallOf(image.file)}" alt="" width="44" height="44" decoding="async">`}</span>`;
  };
  let listNow = "";
  function drawList() {
    const list = [...made.now.values()];
    const on = [S.person && `Places of ${curl(P[S.person].short)}`, ...(S.person ? parts().slice(1) : parts()).map(([l]) => l)].filter(Boolean).join(", ");
    const head = el(html`<header class="placeshead">${on && html`<p class="onpaper">${on}</p>`}<h2 class="subheading">${S.year != null ? `${people(peopleIn(list).size)} in ${S.year}` : `${plural(list.length, "event")}, ${people(peopleIn(list).size)}`}</h2></header>`);
    const place = (s) => (S.byTime || !s.shown ? inPlace(s) : inPlace(s, true));
    const row = (s, single) =>
      html`<li><button type="button" data-event="${s.n}"><span class="year">${s.year}</span><span class="name">${curl(P[s.person].short)}</span><span class="did">${S.year != null && !made.liveSet.has(s.n) ? `Last recorded here in ${s.year}` : what(s)}${!single && html`<span class="soft">, ${place(s)}</span>`}</span></button></li>`;
    const text = String(
      html`${groupsOf(list).map((g) => html`<section><h3 class="subheading">${g.part ? html`<button type="button" data-in="${g.part}">${g.title}</button>` : g.title}<span class="soft">${g.items.reduce((n, x) => n + x.items.length, 0)}</span></h3>${g.items.map((x) => {
        const single = new Set(x.items.map((s) => s.place)).size === 1 && !S.byTime && x.items[0].shown && !!x.title;
        return html`${x.title && html`<h4>${thumb(x.items, x.part)}<button type="button" data-in="${x.part}">${curl(single && x.items[0].precision !== "state" ? x.items[0].place.replace(`, ${x.items[0].state}`, "") : x.title)}</button><span class="soft">${x.items.length}</span></h4>`}<ul>${x.items.map((s) => row(s, single))}</ul>`;
      })}</section>`)}`,
    );
    if (text === listNow) return;
    listNow = text;
    if (S.hidden) return listBox.replaceChildren(nothing());
    const order = segmented({ label: "Group by", options: [{ value: "place", label: "By place" }, { value: "time", label: "By decade" }], value: S.byTime ? "time" : "place", onChange: (v) => setParams({ by: v === "time" ? "time" : "" }) });
    const focused = listBox.contains(document.activeElement) && document.activeElement.closest(".seg");
    head.append(order);
    const body = el(html`<div class="placesrows"></div>`);
    body.innerHTML = text;
    listBox.replaceChildren(head, list.length ? body : nothing());
    if (focused) $("[aria-checked=true]", order)?.focus({ preventScroll: true });
    if (!research.ready && pictured().length) loadResearch().catch(() => {}).then(() => node.isConnected && S.list && refresh(["pictures"]));
  }
  listBox.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.event) visit({ event: stops[b.dataset.event] });
    if (b?.dataset.in) visit({ in: b.dataset.in.split("+") });
  });

  // ---------- The years
  const everyYear = events().map((s) => s.year);
  const time = createTimeline({
    first: Math.min(...everyYear),
    last: Math.max(...everyYear),
    speed: memory.get("pace", "5"),
    onSpeed: (v) => memory.set("pace", v),
    onPlay(on) {
      step = null;
      node.classList.toggle("playing", on);
    },
    onRange(range, done) {
      step = null;
      if (S.year != null && range && (S.year < range[0] || S.year > range[1])) S.year = null;
      setTime({ range }, done);
    },
    onAll() {
      step = null;
      setTime({ range: null, year: null }, true);
    },
    onYear(year, { playing, done }) {
      if (!playing || year !== S.year) step = null;
      setTime({ year }, done);
    },
    onStep(by) {
      const list = made.shown.filter(typed).sort(inOrder);
      if (!list.length) return;
      let i;
      const at = step ? list.indexOf(step) : -1;
      if (at >= 0) i = at + by;
      else if (S.year == null) i = by > 0 ? 0 : list.length - 1;
      else i = by > 0 ? list.findIndex((s) => s.year >= S.year) : list.findLastIndex((s) => s.year <= S.year);
      if (i < 0 || i >= list.length) return say("No more events in these years");
      step = list[i];
      setTime({ year: step.year }, true);
      reveal([step]);
      say(`${step.year}, ${what(step)}, ${P[step.person].short}`);
    },
  });
  node.append(time.node);
  // Browsers limit how often an address may change, so it is written when the reader lets go.
  function setTime(change, done) {
    Object.assign(S, change);
    if (done) {
      S.range ? params.set("years", S.range.join("-")) : params.delete("years");
      S.year != null ? params.set("at", S.year) : params.delete("at");
      replace("#" + pathOf(S.pick));
    }
    compute();
    paintTime();
    if (S.list) drawList();
    else drawMap(!step && !done);
    paintPanel();
    if (!time.playing) paintChips();
  }
  function compute() {
    work();
    made.liveSet = new Set(made.live.map((s) => s.n));
    made.chosen = chosen();
  }
  function paintTime() {
    const list = [...made.now.values()];
    const now = made.live.filter(typed).length;
    const count = made.shown.filter(typed).length;
    const all = made.years;
    time.set({
      years: all,
      range: S.range,
      year: S.year,
      title: S.year != null ? String(S.year) : S.range ? S.range.join("–") : all.length ? [...new Set([Math.min(...all), Math.max(...all)])].join("–") : "",
      says: step
        ? html`<button type="button" data-event="${step.n}">${what(step)}, <span class="name">${curl(P[step.person].short)}</span>${!step.shown && html`, not on the map`}</button>`
        : S.year != null
          ? html`<span>${S.person ? plural(now, "event") : `${people(peopleIn(list).size)}, ${plural(now, "event")}`}</span>`
          : html`<span>${plural(count, "event")}</span>`,
    });
  }
  time.node.addEventListener("click", (e) => {
    const b = e.target.closest("[data-event]");
    if (b) visit({ event: stops[b.dataset.event] });
  });

  // ---------- Everything follows from the address
  let shape = "";
  let was = {};
  function refresh(reason, { memo, args, first = false } = {}) {
    const before = S;
    S = read(args || pathArgs());
    if (step && step.year !== S.year) step = null;
    const now = JSON.stringify([pathOf(S.pick), params.toString(), research.ready]);
    if (!first && !reason?.length && now === shape) return;
    shape = now;
    compute();
    paintTabs();
    paintChips();
    mark(filterButton, parts().length - S.types.length - (S.range ? 1 : 0) - (S.person ? 1 : 0));
    mark(typesButton, S.types.length);
    filterButton.setAttribute("aria-label", "Filter");
    views.value = S.list ? "list" : "map";
    node.classList.toggle("as-list", S.list);
    paintTime();
    const opened = mapBox.hidden && !S.list;
    mapBox.hidden = S.list;
    listBox.hidden = !S.list;
    if (S.list) {
      drawList();
      if (memo?.scroll != null) listBox.scrollTop = memo.scroll;
    } else openMap();
    paintPanel();
    if (S.list) return;
    drawMap();
    place({ before, memo, first: first || (opened && !was.map), reason });
    was.map = true;
  }
  const pathArgs = () => parse().slice(1);
  // Where the map stands: where the address says, else on what was asked for, else where it was.
  function place({ before, first, reason }) {
    const text = params.get("map");
    if (S.map && text !== cameraText()) {
      const { w, h } = map.camera.size();
      if (!w) return void requestAnimationFrame(() => map && place({ before, first, reason }));
      auto = false;
      const { k } = S.map;
      map.camera.moveTo({ k, x: w / 2 - S.map.lon * k, y: h / 2 - Y(S.map.lat) * k }, { animate: !first });
    } else if (!S.map && (first || S.person !== before.person || S.hidden !== before.hidden || (!S.pick && before.pick) || S.pick?.in?.join() !== before.pick?.in?.join())) {
      if (!map.camera.size().w) return void requestAnimationFrame(() => map && place({ before, first, reason }));
      auto = true;
      fit({ animate: !first, pick: !!S.pick && !S.pick.unmapped });
    } else if (made.shown.some((s) => s.mapped) && !map.sees(made.shown.filter((s) => s.mapped))) fit({ every: true });
    if (S.pick && made.chosen && pathOf(S.pick) !== pathOf(before.pick)) {
      const list = made.chosen.stops;
      requestAnimationFrame(() => map && !first && reveal(list));
    }
  }

  mapBox.addEventListener("click", (e) => {
    const zoom = e.target.closest("[data-zoom]")?.dataset.zoom;
    if (zoom === "fit") showEverything();
    else if (zoom) {
      auto = false;
      map.camera.zoomBy(zoom === "in" ? 1.6 : 1 / 1.6);
    }
    if (e.target.closest("[data-unmapped]")) S.pick?.unmapped ? shut() : visit({ unmapped: true });
    if (e.target.closest("[data-key]")) openKey(e.target.closest("[data-key]"));
  });
  const keys = (e) => {
    if (e.defaultPrevented || e.target.closest?.("input, textarea, dialog, .pop") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape" && (S.pick || S.person)) return shut();
    if (!map || S.list) return;
    const by = { "+": 1.6, "=": 1.6, "-": 1 / 1.6, _: 1 / 1.6 }[e.key];
    if (by) {
      auto = false;
      map.camera.zoomBy(by);
    }
    if (e.key === "0") showEverything();
  };
  document.addEventListener("keydown", keys);
  const stopFilter = onFilter((changed) => (node.isConnected ? refresh([], { changed }) : stopFilter()));
  const redraw = () => paintPanel();
  // The map doesn't wait for the plain wording of the events. What is open by then gets it in place, so nothing moves or closes.
  if (!texts.ready)
    loadTexts().then(() => {
      for (const li of $$(".placeevent[data-n]", node)) {
        const line = $(".placetext > p", li);
        if (line) line.textContent = curl(stops[li.dataset.n].text);
      }
    }, console.warn);
  addEventListener("you", redraw);
  let small = narrow.matches;
  const resized = () => {
    if (narrow.matches === small) return;
    small = narrow.matches;
    sheet?.end();
    sheet = null;
    side.removeAttribute("style");
    side.hidden = true;
    paintPanel();
    drawMap();
  };
  addEventListener("resize", resized);
  const leaving = () => keepCamera(true);
  addEventListener("pagehide", leaving);
  const SHEET = [968, 580]; // the room on a sheet, as in js/print.js
  const onPrint = (e) => {
    if (S.list || !map) return;
    const title = S.person ? `Places of ${curl(P[S.person].short)}` : "Places";
    const about = [...parts().slice(S.person ? 1 : 0).map(([l]) => l), S.year];
    const sheet = ({ copy, box }, side) => e.detail.sheets.push({ title, sub: [...about, side].filter(Boolean).join(", "), figure: copy, box });
    // Paper gets every place. What the screen shows comes first if the reader chose it, then a sheet for each side of the ocean.
    const all = [...made.now.values()].flatMap((s) => (s.mapped ? [s] : (S.person ? map.framesOf(s) : map.middlesOf(s)).map(({ x, y }) => ({ lon: x, lat: latOf(y), country: s.country }))));
    const whole = all.every((s) => map.sees([s], 0));
    if ((whole && !narrow.matches) || S.pick || !auto) sheet(map.figure(null, ...SHEET));
    if (whole && !narrow.matches) return;
    const sides = S.person ? [["", all]] : [...grouped(all, sideOf)].sort((a, b) => b[1].length - a[1].length);
    for (const [side, list] of sides) sheet(map.figure(list, ...SHEET), sides.length > 1 ? side : "");
  };
  document.addEventListener("printout", onPrint);

  refresh([], { first: true, memo: saved, args });
  if (saved?.panel) panel.scrollTop = saved.panel;
  requestAnimationFrame(() => (side.dataset.ready = "1"));

  return {
    go(next, memo) {
      time.stop(false);
      refresh(["address"], { memo, args: next });
      if (memo?.panel) panel.scrollTop = memo.panel;
    },
    leave: () => ({ scroll: listBox.scrollTop, panel: panel.scrollTop }),
    again() {
      visit(null, { person: "", map: "", view: "", at: "", years: "" });
      showEverything(false);
    },
    close() {
      stopFilter();
      clearTimeout(writing);
      time.end();
      sheet?.end();
      map?.end();
      map = null;
      document.removeEventListener("keydown", keys);
      removeEventListener("you", redraw);
      removeEventListener("resize", resized);
      removeEventListener("pagehide", leaving);
      document.removeEventListener("printout", onPrint);
      page = null;
    },
  };
}

export default {
  section: "places",
  layout: "app",
  title(args) {
    const S = read(args);
    if (S.pick?.event) return `${curl(P[S.pick.event.person].short)}, ${S.pick.event.year}`;
    if (S.pick?.in) return curl(S.pick.in[0].replace(ONLY, ""));
    return S.person ? `Places of ${curl(P[S.person].short)}` : "Places";
  },
  open(root, args, saved) {
    page = build(root, args, saved);
  },
  update: (args, saved) => (page ? page.go(args, saved) : false),
  leave: () => page?.leave(),
  again: () => page?.again(),
  close: () => page?.close(),
};
