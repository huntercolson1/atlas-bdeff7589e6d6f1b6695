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
import { EVENT_TYPES, GENERATIONS, P, PRECISION, datesOf, doubt, evidence, everyone, genOf, loadResearch, research, stops, thumbOf, smallOf, sizeOf } from "./model.js";
import { curl, own, placeName, plain, plural } from "./names.js";
import { activeParts, clearFilter, matcher, onFilter, openFilter, readFilter } from "./filter.js";
import { createSheet } from "./sheet.js";
import { createTimeline, decade } from "./places-timeline.js";
import { ONLY, Y, countyOf, createMap, familiesIn, gapText, gather, isIn, isSpot, latOf, legsBetween, nameOf, peopleIn, portOf, radius, routeOf } from "./geo.js";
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
const WHAT = { Birth: "Born", Baptism: "Baptized", Marriage: "Married", Death: "Died", Burial: "Buried", Census: "In a census", Residence: "Lived here", Migration: "Moved", Military: "Military service", Property: "Land or property", Estate: "Will or estate", Civic: "Civic record", Family: "Family record", Other: "Recorded" };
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
    if (S.person) return (s) => idOf(s) === S.person;
    const match = matcher();
    const fits = new Map();
    for (const p of everyone) fits.set(p.person.id, match(p));
    return (s) =>
      fits.get(idOf(s)) &&
      (!S.name || P[s.person].person.surname === S.name) &&
      (skip === "where" || !S.where || s.state === S.where || s.country === S.where) &&
      (!S.gen || P[s.person].person.ids.some((id) => genOf(id) === +S.gen)) &&
      (!S.settled || !s.lead);
  };
  const typed = (s) => !S.types.length || s.types.some((t) => S.types.includes(t));
  const ranged = (s) => !S.range || (s.year >= S.range[0] && s.year <= S.range[1]);
  let sign = "";
  function work() {
    const now = JSON.stringify([S.person, S.types, S.name, S.where, S.gen, S.settled, ["family", "sure", "born", "place", "how", "story", "picture"].map((k) => params.get(k)), research.ready]);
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
    if (pick.unmapped) return { stops: made.base.filter((s) => !s.mapped) };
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
    const on = S.person ? -1 : family.length === 1 ? family[0] : family.length ? -1 : 0;
    if (tabs.children.length !== SITE.branches.length + 1)
      tabs.innerHTML = String(html`<button type="button" data-family="0">Everyone</button>${SITE.branches.map(([, name], i) => html`<button type="button" data-family="${i + 1}">${name}</button>`)}`);
    for (const b of tabs.children) +b.dataset.family === on ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current");
  }
  tabs.onclick = (e) => {
    const b = e.target.closest("[data-family]");
    if (!b) return;
    const family = b.dataset.family === "0" ? "" : b.dataset.family;
    if (S.person) return visit(null, { person: "", map: "", family });
    setParams({ family });
  };
  const filterButton = el(html`<button type="button" class="btn plain filterbtn" aria-haspopup="dialog" aria-expanded="false">${icon("list-filter")}<span>Filter</span><span class="count" hidden></span></button>`);
  filterButton.onclick = () => openMore();
  const typesButton = el(html`<button type="button" class="btn plain" aria-haspopup="dialog" aria-expanded="false" aria-label="Event types">${icon("calendar")}<span>Event types</span><span class="count" hidden></span></button>`);
  typesButton.onclick = () => openTypes();
  const shareButton = el(html`<button type="button" class="btn plain only" aria-label="Share" data-tip="Share">${icon("share")}</button>`);
  shareButton.onclick = async () => {
    keepCamera(true);
    (await import("./share.js")).share({ title: S.person ? `Places of ${P[S.person].short}` : "Places" });
  };
  const views = segmented({ label: "Show as", options: [{ value: "map", label: "Map" }, { value: "list", label: "List" }], value: S.list ? "list" : "map", onChange: (v) => setParams({ view: v === "list" ? "list" : "" }) });
  const flip = el(html`<button type="button" class="btn plain only placesflip"></button>`);
  flip.onclick = () => setParams({ view: S.list ? "" : "list" });
  $(".acts", node).append(filterButton, typesButton, shareButton, views, flip);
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
    const text = S.person
      ? plural(made.shown.filter(typed).length, "event")
      : `${peopleIn(made.shown).size} of ${people(everyone.length)}, ${plural(made.shown.length, "event")}`;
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
    const countries = by((s) => s.country).sort((a, b) => b.count - a.count);
    const states = by((s) => s.state !== s.country && s.state).sort((a, b) => a.value.localeCompare(b.value));
    row(
      "Happened in",
      select({
        label: "Happened in",
        showLabel: false,
        options: [
          { value: "", label: "Any place" },
          ...countries.map((o) => ({ value: o.value, label: o.value, count: o.count, group: "Countries" })),
          ...states.map((o) => ({ value: o.value, label: o.value, count: o.count, group: "States and regions" })),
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
  const showEverything = () => {
    auto = true;
    params.delete("map");
    replace("#" + pathOf(S.pick));
    fit();
  };

  // ---------- The map
  const covered = () => (side.hidden ? {} : narrow.matches ? { bottom: Math.max(0, Math.min(sheet?.height() || 0, innerHeight * 0.6) - below()) } : { right: PANEL });
  // How much of the page lies under the map: the years and the tab bar
  const below = () => Math.max(0, innerHeight - mapBox.getBoundingClientRect().bottom);
  function openMap() {
    if (map) return;
    map = createMap(mapBox, {
      label: "Map. Arrow keys move it, plus and minus zoom.",
      inset: covered,
      avoid: () => [$(".zoom", node), $(".placescorner", node)],
      onMark(m) {
        // A second press on the chosen marker lets go of it.
        if (m.on && S.pick) return shut();
        if (S.person) return visit({ in: [m.key], level: map.level });
        visit(m.stops.length === 1 ? { event: m.stops[0] } : { in: [m.key], level: m.parts.size > 1 ? map.level : null });
      },
      onNote: (key) => visit({ in: [key] }),
      onRest: () => keepCamera(),
    });
    mapBox.prepend(map.node);
    // A voyage starts in a port that only the map files know, so a route is drawn again once they are here.
    map.whenReady().then(() => {
      if (!map || !S.person) return;
      drawMap();
      if (auto) fit({ animate: false, pick: !!S.pick && !S.pick.unmapped });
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
  function notesNow() {
    const by = new Map();
    for (const s of made.base) if (s.precision === "state") by.set(s.state + ONLY, [...(by.get(s.state + ONLY) || []), s]);
    return [...by].map(([key, list]) => {
      const now = S.person ? list : list.filter((s) => made.now.has(s.n));
      const n = peopleIn(now).size;
      const { state, country } = list[0];
      return {
        key,
        state,
        country,
        n,
        short: S.person ? yearsOf(list) : `+${n}`,
        long: S.person ? `${yearsOf(list)}, place not known` : `Place not known: ${people(n)}`,
        title: S.person ? `${state}, place not known, ${yearsOf(list)}` : `${state}, place not known: ${people(n)}`,
        on: S.pick?.in?.includes(key),
        at: S.person ? { x: list[0].lon, y: Y(list[0].lat) } : null,
      };
    });
  }
  function drawMap(keep) {
    if (!map || S.list) return;
    const route = S.person ? routeOf(made.base) : null;
    const states = new Set(made.base.filter((s) => s.mapped).map(regionOf));
    const only = S.pick?.in && made.chosen.stops[0];
    const asked = only && (S.pick.in[0] === only.state + ONLY || S.pick.in[0] === only.state) ? regionOf(only) : S.pick?.event?.precision === "state" ? regionOf(S.pick.event) : "";
    map.update(
      {
        marks: marksAt,
        legs: (level, marks) => (route ? legsBetween(route, marks, gapText).map((l) => ({ ...l, dim: S.year != null && (l.sail ?? l.to.stops?.[0]?.year ?? 0) > S.year })) : []),
        notes: notesNow(),
        ours: states,
        shaded: new Set(made.base.filter((s) => s.precision === "state").map(regionOf)),
        chosen: asked,
      },
      { keep },
    );
    const lost = made.base.filter((s) => !s.mapped && ranged(s)).length;
    const button = $("[data-unmapped]", node);
    button.hidden = !lost;
    button.textContent = `${plural(lost, "event")} not on the map`;
    button.setAttribute("aria-pressed", String(!!S.pick?.unmapped));
    const none = $(".placesnone", node);
    none.hidden = !!made.shown.length;
    if (!made.shown.length && none.now !== chips.now) (none.now = chips.now), none.replaceChildren(nothing());
  }
  function fit({ animate = true, pick = false } = {}) {
    if (!map) return;
    let points = (pick && made.chosen ? made.chosen.stops : made.shown).filter((s) => s.mapped);
    if (!points.length) points = (S.person ? made.base : events()).filter((s) => s.mapped);
    const known = points.filter(isSpot);
    let list = known.length ? known : points;
    // One record far away should not shrink the whole map.
    if (!S.person && !pick) {
      const n = new Map();
      for (const s of list) n.set(s.state, (n.get(s.state) || 0) + 1);
      const main = list.filter((s) => n.get(s.state) / list.length >= 0.02);
      if (main.length) list = main;
    }
    const all = S.person ? [...points, ...points.map(portOf).filter(Boolean)] : list;
    map.show(all, { pad: narrow.matches ? (S.person ? 58 : 34) : S.person ? 90 : 56, most: known.length ? (pick ? 160 : 90) : 34, animate });
  }
  const spotOf = (s) => ({ x: s.lon, y: Y(s.lat) });
  function reveal(list) {
    const points = list.filter((s) => s.mapped);
    if (!map || !points.length || map.sees(points, 24)) return;
    const { x, y } = spotOf(points[0]);
    map.camera.reveal(x, y, { margin: narrow.matches ? 48 : 90 });
  }
  function nothing() {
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
        <li><span class="keyshade" aria-hidden="true"></span><span>Some records name only the state</span></li>
        <li><span class="keyline" aria-hidden="true"></span><span>From one recorded place to the next. The route is not recorded</span></li>
      </ul><ul class="keyfamilies">${SITE.branches.map(([, name], i) => html`<li><span class="swatch f${(i % 4) + 1}"></span><span>${name}</span></li>`)}<li><span class="swatch keyboth"></span><span>Several families</span></li></ul>
      <p class="soft small">A number counts people. Borders are today’s, from <a class="link" href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a> and the US Census Bureau.</p></div>`),
      { label: "Key to the map", align: "end" },
    );
  }

  // ---------- One event, in the panel and in the list
  const inPlace = (s, short) => {
    if (!s.mapped) return S.pick?.unmapped ? curl(s.place) : html`${curl(s.place)} <span class="soft">(not on the map)</span>`;
    if (s.precision === "state") return `${s.state}, place not known`;
    return curl(short ? s.place.replace(`, ${s.state}`, "") : s.place);
  };
  const details = (s) => {
    const p = P[s.person];
    const place = s.mapped && s.full !== s.place && !/state only/.test(s.full) && s.full;
    return html`<div class="placetext"><p>${curl(s.text)}</p>${s.precision !== "place" && html`<p class="soft small">${s.precision === "area" ? "Only the county or area is known, so the marker is approximate" : PRECISION[s.precision]}.</p>`}${place && html`<p class="soft small">Recorded as ${curl(place)}</p>`}${s.lead && html`<p class="soft small">${p.proven ? "We’re not sure about this event yet." : `We’re not sure yet that ${curl(p.first)} belongs in this tree. ${evidence(p).text}`}</p>`}${sourceFold(s.sources)}</div>`;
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
      const vague = notesNow().filter((n) => n.n);
      return {
        name: "Not on the map",
        shut: "Close",
        images: [],
        head: html`<h2 class="heading" tabindex="-1">${list.length ? `${plural(list.length, "event")} not on the map` : "Not on the map"}</h2>${list.length > 0 && html`<p class="soft">The records name more than one possible place, or none exact enough to point to.</p>`}`,
        body: html`${vague.length ? part("Only the state is known", html`<ul>${vague.map((n) => html`<li><button type="button" class="pair" data-in="${n.key}"><span class="name">${n.state}</span><span>${people(n.n)}</span></button></li>`)}</ul>`) : ""}${list.length ? part("Not on the map", entries(list, { who: !S.person })) : ""}`,
      };
    }
    if (pick) {
      const all = made.chosen.stops;
      const title = pick.in.length === 1 && pick.level == null ? pick.in[0].replace(ONLY, "") : all.length ? nameOf(all) : pick.in[0];
      const [short, ...rest] = title.split(", ");
      const list = all.filter((s) => made.now.has(s.n));
      const live = list.filter((s) => made.liveSet.has(s.n));
      const old = list.filter((s) => !made.liveSet.has(s.n));
      const one = new Set(all.map((s) => s.place)).size === 1;
      const states = [...new Set(all.map((s) => s.state))];
      const only = pick.in[0].endsWith(ONLY);
      const area = !only && all.length && all.every((s) => s.precision === "area");
      const count = S.year != null ? `${people(peopleIn(list).size)} in ${S.year}${old.length ? ", from the last recorded place" : ""}` : list.length ? `${people(peopleIn(list).size)}, ${plural(list.length, "event")}, ${yearsOf(list)}` : "";
      const near = rest.join(", ") || (states.length === 1 && states[0] !== short ? states[0] : "");
      const names = new Set([...all.map((s) => s.place), ...(pick.level == null ? [pick.in[0]] : [])]);
      return {
        name: title,
        shut: "Close",
        images: photosIn(names),
        head: html`<h2 class="heading" tabindex="-1">${curl(short)}</h2>${near && html`<p class="soft">${curl(near)}</p>`}${only && html`<p class="soft">Only the state is known, not the place in it</p>`}${area && html`<p class="soft">Only the county or area is known</p>`}<p class="soft">${count}</p>`,
        body: html`${!S.list && made.chosen.spots > 1 ? html`<div class="buttons"><button type="button" class="btn" data-closer>${icon("plus")}Zoom in on these ${made.chosen.spots} places</button></div>` : ""}
          ${live.length ? part(S.year != null ? `In ${S.year}` : "In date order", entries(live, { who: !S.person, where: !one && !only && (states.length === 1 ? "short" : true) })) : ""}
          ${old.length ? part("Earlier", html`<ul>${old.sort((a, b) => b.year - a.year).map(lastly)}</ul>`) : ""}
          ${!list.length ? html`<section class="section"><p class="soft">${all.length ? "Nothing here in these years." : "Nothing here with this filter."}</p></section>` : ""}`,
      };
    }
    if (p) {
      const { sorted } = routeOf(made.base);
      const lost = sorted.filter((s) => !s.mapped).length;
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
    if (b.dataset.in) visit({ in: [b.dataset.in] });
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
    const by = (items, key) => {
      const m = new Map();
      for (const s of items) m.set(key(s), [...(m.get(key(s)) || []), s]);
      return [...m];
    };
    if (S.byTime) return by([...list].sort(inOrder), (s) => decade(s.year)).map(([d, items]) => ({ title: `${d}s`, items: [{ items }] }));
    const most = (a, b) => b[1].length - a[1].length || String(a[0]).localeCompare(String(b[0]));
    const states = by(list.filter((s) => s.mapped), (s) => s.state).sort(most);
    const off = list.filter((s) => !s.mapped);
    return [
      ...states.map(([state, items]) => ({
        title: state === items[0].country || items[0].country === "United States" ? state : `${state}, ${items[0].country}`,
        part: state,
        items: by(items, (s) => (s.precision === "state" ? "" : countyOf(s) || s.place.replace(`, ${s.state}`, "")))
          .sort((a, b) => !a[0] - !b[0] || most(a, b))
          .map(([name, inside]) => ({ title: name || "Place not known", part: name ? (countyOf(inside[0]) ? `${name}, ${state}` : inside[0].place) : state + ONLY, items: inside.sort(inOrder) })),
      })),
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
    const head = el(html`<header class="placeshead"><h2 class="subheading">${S.year != null ? `${people(peopleIn(list).size)} in ${S.year}` : `${plural(list.length, "event")}, ${people(peopleIn(list).size)}`}</h2></header>`);
    const place = (s) => (S.byTime || !s.mapped ? inPlace(s) : inPlace(s, true));
    const row = (s, single) =>
      html`<li><button type="button" data-event="${s.n}"><span class="year">${s.year}</span><span class="name">${curl(P[s.person].short)}</span><span class="did">${S.year != null && !made.liveSet.has(s.n) ? `Last recorded here in ${s.year}` : what(s)}${!single && html`<span class="soft">, ${place(s)}</span>`}</span></button></li>`;
    const text = String(
      html`${groupsOf(list).map((g) => html`<section><h3 class="subheading">${g.part ? html`<button type="button" data-in="${g.part}">${g.title}</button>` : g.title}<span class="soft">${g.items.reduce((n, x) => n + x.items.length, 0)}</span></h3>${g.items.map((x) => {
        const single = new Set(x.items.map((s) => s.place)).size === 1 && !S.byTime && x.items[0].mapped;
        return html`${x.title && html`<h4>${thumb(x.items, x.part)}<button type="button" data-in="${x.part}">${curl(single && x.items[0].precision !== "state" ? x.items[0].place.replace(`, ${x.items[0].state}`, "") : x.title)}</button><span class="soft">${x.items.length}</span></h4>`}<ul>${x.items.map((s) => row(s, single))}</ul>`;
      })}</section>`)}`,
    );
    if (text === listNow) return;
    listNow = text;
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
    if (b?.dataset.in) visit({ in: [b.dataset.in] });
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
        ? html`<button type="button" data-event="${step.n}">${what(step)}, <span class="name">${curl(P[step.person].short)}</span>${!step.mapped && html`, not on the map`}</button>`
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
    flip.innerHTML = String(icon(S.list ? "map" : "list"));
    flip.setAttribute("aria-label", S.list ? "Show the map" : "Show the list");
    flip.dataset.tip = S.list ? "Map" : "List";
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
    } else if (!S.map && (first || S.person !== before.person || (!S.pick && before.pick) || S.pick?.in?.join() !== before.pick?.in?.join())) {
      if (!map.camera.size().w) return void requestAnimationFrame(() => map && place({ before, first, reason }));
      auto = true;
      fit({ animate: !first, pick: !!S.pick && !S.pick.unmapped });
    } else if (made.shown.some((s) => s.mapped) && !map.sees(made.shown.filter((s) => s.mapped))) fit();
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
  const onPrint = (e) => {
    if (S.list || !map) return;
    const { copy, box } = map.figure();
    e.detail.sheets.push({ title: S.person ? `Places of ${curl(P[S.person].short)}` : "Places", sub: [...parts().map(([l]) => l), S.year].filter(Boolean).join(", "), figure: copy, box });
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
      showEverything();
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
