// Records: pictures and documents, sources, questions, the research log, the archive, working notes, downloads and coverage.
// Every list is built from the data, so a new record, category or collection appears without a change here.
/* Addresses
   #records                          the gallery wall (wall.js), with the reader’s search and filter
   #records/pictures                 the same pictures and documents as a list
   #records/images  #records/documents   only photographs and maps, only documents
   #records/sources  /questions  /leads  /log  /archive  /notes  /files  /coverage
   #records/source/ID  /question/N  /document/KEY  /item/N  /log/N  /notes/ID
   #records/archive/SOURCE           the archive, only what belongs to one source
   #records/image/ID                 the viewer, over the list the picture is in (viewer.js)
   Older: report, scans, photographs, downloads, charts */
import { quietArt } from "./art.js";
import { $, $$, el, html, icon, raw } from "./dom.js";
import { P, branchLabel, childOf, cutNote, datesOf, everyone, evidence, familyOf, genOf, isAbove, isMale, isStrong, levels, lineStyle, loadResearch, maxGen, relatives, research, stories } from "./model.js";
import { cap, curl, otherFields, plain, plural, sentence } from "./names.js";
import { filterButton, filterChips, filtered, isFiltered, nothingLeft, onFilter } from "./filter.js";
import { backLink, params, parse, replace, setParams } from "./router.js";
import { SITE } from "./site.js";
import { empty, familyClass, menu, personLink, personRow, printPage, searchField, segmented, select, sourceFold, toast, lost } from "./ui.js";
import { closeTo, docKey, documentsWith, findImage, imageIn, imageUrl, listIn, mend, openImage, picture, indexed, readingOf } from "./viewer.js";
import { kinship } from "./you.js";

// ---------- The pages, in the order of their tabs
const PAGES = {
  gallery: { label: () => "Gallery", has: () => wallCode !== false && enough(), draw: drawGallery, filter: true },
  pictures: { label: () => (both() ? "Pictures and documents" : named("images") || named("documents") || "Pictures"), has: () => looks().length, draw: drawPictures, filter: true },
  sources: { label: () => named("sources") || "Sources", has: () => research.sources.length, draw: drawSources, filter: true },
  questions: { label: () => named("questions") || "Questions", has: () => research.questions.length + leads().length, draw: drawQuestions, filter: true },
  log: { label: () => named("log") || "Research log", has: () => research.log.length, draw: drawLog, filter: true },
  archive: { label: () => named("archive") || "Archive", has: () => research.archive.length, draw: drawArchive, filter: true },
  notes: { label: () => named("notes") || "Research notes", has: () => research.notebooks.length + research.essays.length + noteLists().length, draw: drawNotes },
  files: { label: () => named("files") || "Downloads", has: () => research.files.length, draw: drawFiles },
  coverage: { label: () => named("coverage") || "Coverage", has: () => 1, draw: drawCoverage },
};
// Parts of a page that have an address of their own.
const PARTS = { images: "pictures", documents: "pictures", leads: "questions" };
const ALIASES = { photographs: "images", scans: "images", report: "coverage", downloads: "files", charts: "files", source: "sources", question: "questions", document: "documents", item: "archive", image: "pictures" };
const DETAILS = { source: drawSource, question: drawQuestion, document: drawDocument, item: drawItem, log: drawEntry, notes: drawNote };

const named = (key) => SITE.records.find(([k]) => k === key)?.[1];
const tabs = () => Object.keys(PAGES).filter((key) => (research.ready ? PAGES[key].has() : named(key) || (["gallery", "pictures"].includes(key) && (named("images") || named("documents")))));
const labelOf = (key) => PAGES[PARTS[key] || key].label();
// The gallery is only ever drawn at its own address, where its code has been loaded.
const firstList = () => tabs().find((k) => k !== "gallery");
export const recordTabs = () => tabs().map((key) => ({ label: labelOf(key), url: urlOf(key) }));
const urlOf = (key) => (key === "gallery" ? "#records" : "#records/" + key);

const isDetail = ([tab, ...rest]) => !!DETAILS[tab] && rest.length > 0;
function whichList([tab, ...rest]) {
  if (tab === "image") return listWith(findImage(rest.join("/")));
  const key = ALIASES[tab] || tab || "gallery";
  if (PARTS[key]) return partsOf(PARTS[key]).includes(key) ? key : PARTS[key];
  return PAGES[key]?.has() ? key : firstList();
}
const partsOf = (key) => (key === "pictures" ? (both() ? ["images", "documents"] : []) : leads().length && research.questions.length ? ["leads"] : []);

// ---------- Opening and leaving
let wallCode; // the gallery's own file, loaded when it is first shown; false where it can't run, which leaves the lists
let wall = null; // the gallery on screen
async function loadWall() {
  if (wallCode !== undefined) return;
  try {
    wallCode = await import("./wall.js");
    if (!wallCode.canHang()) throw new Error("no gallery here");
    if (!$('link[href*="css/wall.css"]'))
      await new Promise((done) => {
        const sheet = el(html`<link rel="stylesheet" href="css/wall.css">`);
        sheet.onload = sheet.onerror = done;
        document.head.append(sheet);
      });
  } catch (error) {
    console.warn(error);
    wallCode = false;
  }
}
// A handful of pictures is quicker to see in the list.
const enough = () => looks().length >= 30;
const onWall = (args) => wallCode !== false && (!research.ready || enough()) && (!args.length || (args.length === 1 && args[0] === "gallery"));
let body = null; // the part under the tabs
let list = null; // the list on screen, if there is one
let counting = null; // what the page lists, so that the filter counts that and not people
let title = "";
const LIST = ["q", "sort", "type", "status", "result", "collection", "source", "format"]; // what a list keeps in the address
export default {
  section: "records",
  // The gallery fills the window; everything else is a page that scrolls.
  get layout() {
    return onWall(parse().slice(1)) ? "app" : "page";
  },
  title(args) {
    if (!args[0]) return "Records";
    if (isDetail(args)) return research.ready ? brief(titleOf(args)) : labelOf(ALIASES[args[0]] || args[0]);
    const key = ALIASES[args[0]] || args[0];
    return PAGES[PARTS[key] || key] ? labelOf(key) : "Records";
  },
  async open(root, args, saved, name) {
    // The router read the address before it waited for this file. It may have changed since, and the page is drawn only once.
    const [at, ...now] = parse();
    if (at === name) args = now;
    list = counting = null;
    const gallery = onWall(args);
    if (!research.ready || (gallery && !wallCode)) {
      const wait = el(html`<div class="page recpage" aria-busy="true"><h1 class="title" tabindex="-1">Records</h1><p class="vh" role="status">Loading the records</p><div class="rec-waiting ${isDetail(args) ? "" : "rec-grid"}">${Array.from({ length: 8 }, () => html`<span class="wait"></span>`)}</div></div>`);
      if (isDetail(args)) wait.classList.add("rec-one");
      root.append(wait);
      await Promise.all([loadResearch(), gallery && loadWall()]);
      if (!wait.isConnected) return; // the reader has already moved on
      wait.remove();
      // The name of a record is only known now.
      requestAnimationFrame(() => (document.title = `${this.title(args)}, ${SITE.title}`));
    }
    mend();
    const page = el(html`<div class="page recpage"></div>`);
    root.append(page);
    if (isDetail(args)) {
      clean();
      page.classList.add("rec-one");
      DETAILS[args[0]](page, args.slice(1));
    } else {
      const key = whichList(args);
      if (!saved) uncarried();
      if (key === "gallery") page.classList.add("rec-gallery");
      else document.body.dataset.layout = "page";
      if (args[0] === "archive" && args[1]) setParams({ source: args.slice(1).join("/") });
      page.append(head(key), (body = el(html`<div class="rec-body"></div>`)));
      PAGES[PARTS[key] || key].draw(body, key, key === "gallery" ? saved?.wall : saved?.list);
    }
    // Opened passages stay open on the way back.
    const folds = $$("details", page);
    for (const n of saved?.open || []) if (folds[n]) folds[n].open = true;
    if (args[0] === "image") {
      openImage(args.slice(1).join("/"), listIn(page), { direct: true, opener: null });
      params.delete("with"); // the second picture belongs to the viewer, not to the list
      closeTo("#records/" + (whichList(args) === "pictures" ? "pictures" : whichList(args)));
    }
  },
  close() {
    wall?.end();
    wall = null;
  },
  leave: () => ({ wall: wall?.leave(), list: list && { ...list }, open: $$(".recpage details").flatMap((d, n) => (d.open ? [n] : [])) }),
};
const clean = () => LIST.some((k) => params.has(k)) && setParams(Object.fromEntries(LIST.map((k) => [k, ""])));
// Words typed over one list don't belong to the next one, unless the link itself asked for them.
function uncarried() {
  const from = history.state?.from?.hash || "";
  if (!from.startsWith("#records")) return;
  const before = new URLSearchParams(from.split("?")[1] || "");
  const drop = LIST.filter((k) => params.has(k) && before.get(k) === params.get(k));
  if (drop.length) setParams(Object.fromEntries(drop.map((k) => [k, ""])));
}

const shareButton = (what) => {
  const b = el(html`<button type="button" class="btn plain only" aria-label="Share" data-tip="Share">${icon("share")}</button>`);
  b.onclick = async () => (await import("./share.js")).share({ title: what() });
  return b;
};
const HOW = "How we did this";
function head(key) {
  const at = PARTS[key] || key;
  const node = el(
    html`<header><div class="rec-top"><h1 class="title" tabindex="-1">Records</h1><a class="link" href="#how" hidden>${HOW}</a></div><div class="rec-head"><nav class="tabs" aria-label="Records">${tabs().map((k) => html`<a href="${urlOf(k)}" ${k === at ? raw('aria-current="page"') : ""}>${labelOf(k)}</a>`)}<a href="#how">${HOW}</a><button type="button" aria-haspopup="menu" hidden>More</button></nav><div class="rec-acts"></div></div></header>`,
  );
  // The tabs that fit, the open one always among them. The others are under More.
  const strip = $("nav", node);
  const links = $$("a", strip);
  const more = $("button", strip);
  more.onclick = () => menu(more, links.filter((a) => a.hidden).map((a) => ({ label: a.textContent, href: a.getAttribute("href") })), { label: "More records" });
  const tight = () => strip.scrollWidth > strip.clientWidth;
  new ResizeObserver(() => {
    strip.classList.remove("short");
    for (const a of links) a.hidden = false;
    more.hidden = true;
    if (tight()) links.at(-1).hidden = true; // this one also has a place beside the title
    if (tight()) {
      more.hidden = false;
      const others = links.filter((a) => !a.hasAttribute("aria-current"));
      for (const a of [...others].reverse()) if (tight()) a.hidden = true;
      // Behind a long name there may be a short one that still fits.
      for (const a of others) if (a.hidden) ((a.hidden = false), (a.hidden = tight()));
    }
    strip.classList.toggle("short", tight()); // the narrowest phones: the long name of the page itself
    // Where it is under More, a plain link beside the title says it.
    $(".rec-top a", node).hidden = !links.at(-1).hidden;
  }).observe(strip);
  if (PAGES[at].filter) $(".rec-acts", node).append(filterButton(() => counting));
  $(".rec-acts", node).append(shareButton(() => labelOf(at)));
  return node;
}
// From one part of a page to another, without a step in the history.
function part(key) {
  clean();
  replace("#records/" + key);
  list = counting = null;
  body.replaceChildren();
  PAGES[PARTS[key] || key].draw(body, key);
  $('.seg [aria-checked="true"]', body)?.focus({ preventScroll: true });
}

// ---------- Words
// Working notes carry private reference numbers and joined fragments. Read them as plain sentences.
const clear = (s) =>
  curl(
    String(s ?? "")
      .replace(/\s*\([bc]\d+\)/g, "")
      .replace(/ on \w+Box\b/, "")
      // "#9 Annabell Dean" and "Annabell Dean (#9)" number a person's place in the tree. The name is enough.
      .replace(/(?:#\d+\/)*#(\d+) (?=(\p{L}+))/gu, (all, n, word) => (P[n]?.first === word ? "" : all))
      .replace(/\s*\(#(\d+)\)/g, (all, n, at, text) => (P[n] && text.slice(Math.max(0, at - 40), at).includes(P[n].surname || P[n].first) ? "" : all))
      .replace(/\(—\)/g, "(surname not known)")
      .replace(/\s*->\s*/g, " → ")
      .replace(/\s*—\s*/g, ", ")
      .replace(/ · /g, ", ")
      .replace(/ +,/g, ","),
  );
const RANK = ["Open", "Reopened", "Speculative", "Probable", "Answered", "Resolved", "Disproven"];
const rank = (s) => (RANK.indexOf(s) + 100) % 100;
// The status stands beside the title, so the title doesn't need to open with it as well.
const withoutStatus = (text, status) => {
  const [, words, rest] = String(text || "").match(/^([A-Z][A-Z /()-]+):\s*(.+)$/s) || [];
  if (!words) return clear(text);
  const parts = words.split("/").map((w) => sentence(w.trim())).filter((w) => w !== status);
  return parts.every((w) => RANK.includes(w)) ? cap(clear(rest)) : `${cap(parts.join(", ").toLowerCase())}: ${clear(rest)}`;
};
export const questionTitle = (q) => withoutStatus(q.title, q.status);
const paras = (text) =>
  clear(text)
    .split(/\n+/)
    .filter((t) => t.trim())
    .map((t) => html`<p>${t}</p>`);
// A title short enough for a tab or a way back
function brief(text) {
  if (text.length <= 44) return text;
  const cut = text.split(/, | \(|: /)[0];
  return cut.length > 12 && cut.length <= 44 ? cut : text.slice(0, text.lastIndexOf(" ", 40)).replace(/[,:;]$/, "") + "…";
}
const joined = (parts, by = ", ") => parts.filter(Boolean).join(by).replace(/(?<!\.)\.\. /g, ". ");
const number = (n) => n.toLocaleString("en-US");
const yearOf = (text) => +(String(text || "").match(/\b1[0-9]\d\d\b|\b20\d\d\b/) || [0])[0];
const early = (get) => (a, b) => (yearOf(get(a)) || 9999) - (yearOf(get(b)) || 9999);
const late = (get) => (a, b) => yearOf(get(b)) - yearOf(get(a));
const byTitle = (a, b) => a.title.localeCompare(b.title, "en", { numeric: true });
export const fileSize = (bytes) =>
  !bytes ? "" : bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`;

// ---------- People in a record
const once = (ids) => [...new Set([...(ids || [])].filter((id) => P[id]).map((id) => P[id].person.id))].sort((a, b) => a - b);
const whom = (ids, most = 3) => {
  const all = once(ids);
  const some = all.length === most + 1 ? all : all.slice(0, most);
  return joined(some.map((id) => curl(P[id].short))) + (all.length > some.length ? ` and ${all.length - some.length} others` : "");
};
const nameWords = (ids) => once(ids).map((id) => [P[id].name, P[id].maiden, ...P[id].alt].join(" ")).join(" ");
const sourceWords = (ids) => ids.map((id) => research.byId[id]).filter(Boolean).map((s) => s.title + " " + s.where).join(" ");
const ofSources = (ids) => ids.flatMap((id) => [...(research.byId[id]?.people || [])]);
const archivePeople = (a) => once([...a.pages.flatMap((p) => research.image[p.image]?.people || []), ...ofSources(a.sources)]);
// Whom a search was about: a place in the tree, a name, or else the people its sources are cited for.
const logPeople = (l) => {
  if (l.people) return l.people;
  const text = `${l.title} ${l.text}`;
  const found = [...text.matchAll(/#(\d+)/g)].map((m) => +m[1]);
  for (const p of everyone) if (!p.living && (text.includes(p.name) || text.includes(p.short))) found.push(p.id);
  return (l.people = once(found.length ? found : ofSources(l.sources)));
};

// “12 of 257 records with 15 pictures”: the pictures are named when a record can have several or none, because the viewer counts pictures.
const tally = (n, all, noun, pictures = n) => (n === all ? plural(all, ...noun) : `${number(n)} of ${plural(all, ...noun)}`) + (pictures === n ? "" : ` with ${plural(pictures, "picture")}`);

// ---------- One list with search, filter, choices and order
/* items, noun, words(item): text to search, people(item): whom the shared filter looks at
   choices  [{ key, label, all, of(item) -> value or [values], name(value), order(a, b) }]
   sorts    [{ value, label, by(a, b), group(item) -> heading }]; the first is the default
   block(items, sort) -> what a run of items looks like. before: controls ahead of the search field */
function listing(root, { items, noun, words, people, choices = [], sorts = [], block, before, note, find, foot, images }, saved) {
  const state = (list = saved || Object.fromEntries(LIST.filter((k) => params.has(k)).map((k) => [k, params.get(k)])));
  const text = new Map(items.map((item) => [item, plain(words(item))]));
  const valuesOf = (c, item) => [c.of(item)].flat().filter((v) => v != null && v !== "").map(String);
  let kin = null; // the people the shared filter leaves, or null when it is off
  const about = new Map(); // item -> whom it is about
  const concerns = (item, some) => {
    if (!about.has(item)) about.set(item, people(item).map((id) => P[id]?.person));
    return about.get(item).some((person) => some.has(person));
  };
  counting = { noun, all: items.length, of: (some) => ((kin = some), items.filter((item) => passes(item)).length) };
  const passes = (item, except) =>
    (!kin || concerns(item, kin)) &&
    plain(state.q || "").split(/\s+/).every((w) => text.get(item).includes(w)) &&
    choices.every((c) => c === except || !state[c.key] || valuesOf(c, item).includes(state[c.key]));
  const optionsOf = (c) => {
    const count = new Map();
    for (const item of items) {
      const on = passes(item, c);
      for (const v of new Set(valuesOf(c, item))) count.set(v, (count.get(v) || 0) + (on ? 1 : 0));
    }
    const some = [...count].filter(([v, n]) => n || v === state[c.key]);
    some.sort(c.order ? (a, b) => c.order(a[0], b[0]) : (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return [{ value: "", label: c.all }, ...some.map(([value, n]) => ({ value, label: c.name ? c.name(value) : value, count: n }))];
  };
  let later;
  const change = (key) => (value) => {
    state[key] = value;
    show();
    // Browsers limit how often an address may change, so typing writes it down after a pause.
    clearTimeout(later);
    later = setTimeout(() => root.isConnected && list === state && setParams({ [key]: value }), key === "q" ? 350 : 0);
  };
  const field = searchField({ label: find || `Search ${noun[1]}`, value: state.q || "", onInput: change("q") });
  const useful = choices.filter((c) => state[c.key] || new Set(items.flatMap((i) => valuesOf(c, i))).size > 1);
  const picks = useful.map((c) => select({ label: c.label, showLabel: false, options: optionsOf(c), value: state[c.key] || "", initial: "", onChange: change(c.key) }));
  const order = sorts.length > 1 && items.length > 6 && select({ label: "Order", showLabel: false, options: sorts.map(({ value, label }) => ({ value, label })), value: state.sort || sorts[0].value, onChange: (v) => change("sort")(v === sorts[0].value ? "" : v) });
  const bar = el(html`<div class="rec-bar"><div class="rec-picks"></div><p class="soft small rec-count" role="status"></p></div>`);
  $(".rec-picks", bar).append(...[before, field, ...picks, order].filter(Boolean));
  const out = el(html`<div class="rec-results" data-gallery></div>`);
  let found = [];
  const counted = () => tally(found.length, items.length, noun, images && new Set(found.flatMap(images)).size);
  const chips = filterChips({ count: counted });
  root.append(bar, chips, ...(note ? [el(html`<p class="soft rec-note">${note}</p>`)] : []), out, ...(foot ? [el(foot)] : []));

  function show() {
    kin = isFiltered() ? new Set(filtered().map((p) => p.person)) : null;
    const sort = sorts.find((s) => s.value === state.sort) || sorts[0] || {};
    found = items.filter((item) => passes(item));
    if (sort.by) found.sort(sort.by);
    useful.forEach((c, i) => (picks[i].options = optionsOf(c)));
    $(".rec-count", bar).textContent = counted();
    const status = $('[role="status"]', chips);
    if (status) status.textContent = counted();
    if (!found.length) return nothing();
    const groups = new Map();
    for (const item of found) {
      const name = sort.group?.(item) || "";
      groups.has(name) ? groups.get(name).push(item) : groups.set(name, [item]);
    }
    out.innerHTML = [...groups]
      .map(([name, some]) => (name && groups.size > 1 ? html`<section class="rec-group"><h2>${name} <span>${number(some.length)}</span></h2>${block(some, sort)}</section>` : html`<section class="rec-group">${name ? html`<h2>${name}</h2>` : groups.size > 1 ? html`<h2>Other <span>${number(some.length)}</span></h2>` : ""}${block(some, sort)}</section>`))
      .join("");
  }
  function nothing() {
    const own = !!state.q || choices.some((c) => state[c.key]);
    const box = isFiltered() ? nothingLeft(`No ${noun[1]} match`) : el(empty(`No ${noun[1]} match`, "Try other words.", html`<div class="buttons"></div>`, quietArt("nothing")));
    if (own) {
      const b = el(html`<button type="button" class="btn">Clear the search</button>`);
      b.onclick = () => {
        state.q = field.value = "";
        for (const c of choices) state[c.key] = "";
        for (const p of picks) p.reset();
        setParams(Object.fromEntries(["q", ...choices.map((c) => c.key)].map((k) => [k, ""])));
        show();
      };
      $(".buttons", box).append(b);
    }
    out.replaceChildren(box);
  }
  const stop = onFilter((keys) => {
    if (!root.isConnected || list !== state) return stop();
    if (!keys.every((k) => LIST.includes(k))) show();
  });
  show();
}
// Plain rows: what it is, a word or two beside it, and whom it is about.
const rows = (items) => html`<ul class="rec-rows">${items}</ul>`;
const row = (href, name, under, beside, people) =>
  html`<li><div><h3 class="name"><a href="${href}">${name}</a></h3>${under && html`<p class="soft">${under}</p>`}</div>${beside != null && html`<p class="soft small rec-beside">${beside}</p>`}<p class="soft small rec-whom">${people}</p></li>`;

// ---------- The gallery
function drawGallery(root, key, saved) {
  const items = wallCode.wallItems();
  const text = new Map(items.map((i) => [i, plain(i.words)]));
  const noun = items.some((i) => i.images.length > 1) ? ["record", "records"] : ["picture", "pictures"];
  let q = params.get("q") || "";
  const counted = () => ((some) => tally(some.length, items.length, noun, new Set(some.flatMap((i) => i.images)).size))(wall?.shown || items); // the filter is drawn before the wall
  const field = searchField({ label: "Search", value: q, onInput: (v) => (setQuery(v), show()) });
  const bar = el(html`<div class="rec-bar"><div class="rec-picks"></div><p class="soft small rec-count" role="status"></p></div>`);
  $(".rec-picks", bar).append(field);
  const chips = filterChips({ count: counted });
  const room = el(html`<div class="rec-wall"></div>`);
  root.append(bar, chips, room);
  try {
    wall = wallCode.createWall(room, { items, saved });
  } catch (error) {
    // The list instead of an empty page
    console.warn(error);
    wallCode = false;
    document.body.dataset.layout = "page";
    const page = root.closest(".recpage");
    page.classList.remove("rec-gallery");
    $("header", page).replaceWith(head("pictures"));
    root.replaceChildren();
    return drawPictures(root, "pictures");
  }
  const mine = wall;
  let later;
  function setQuery(v) {
    q = v;
    clearTimeout(later);
    later = setTimeout(() => wall === mine && setParams({ q }), 350);
  }
  const fits = (kin) => {
    const words = plain(q).split(/\s+/).filter(Boolean);
    return !kin && !words.length ? null : (i) => (!kin || i.people.some((id) => kin.has(P[id]?.person))) && words.every((w) => text.get(i).includes(w));
  };
  counting = { noun, all: items.length, of: (kin) => items.filter(fits(kin) || Boolean).length };
  function show() {
    wall.filter(fits(isFiltered() ? new Set(filtered().map((p) => p.person)) : null));
    $(".rec-count", bar).textContent = counted();
    const status = $('[role="status"]', chips);
    if (status) status.textContent = counted();
  }
  const stop = onFilter((keys) => {
    if (wall !== mine) return stop();
    if (!keys.every((k) => LIST.includes(k))) show();
  });
  if (q || isFiltered()) show();
  else $(".rec-count", bar).textContent = counted();
}

// ---------- Pictures and documents
const isPhoto = (kind) => /photo|portrait|map|picture|drawing/i.test(kind || "");
let looking = null;
// Everything that can be looked at, once: documents, then pictures no document or archive record already shows.
function looks() {
  if (looking) return looking;
  const placed = new Set([...research.documents.flatMap((d) => d.images), ...research.archive.flatMap((a) => a.pages.map((p) => p.image))]);
  const loose = research.images.filter((i) => research.gallery.includes(i) || !placed.has(i.id));
  const known = new Set([...research.images.map((i) => i.file), ...research.archive.flatMap((a) => a.pages.map((p) => p.file))]);
  const unlisted = Object.keys(research.sizes || {}).filter((file) => !known.has(file)).map(findImage).filter(Boolean);
  const ofImage = (i, photo) => ({
    title: clear(i.title),
    kind: i.kind || "",
    // Only a date the data gives: a year in a title may be the photographer’s, or someone’s birth.
    year: i.year || i.sources.map((id) => research.byId[id]?.year).find(Boolean) || "",
    family: i.group || "",
    images: [i.id],
    people: i.people,
    photo,
    words: [i.title, i.caption, i.group, i.kind, nameWords(i.people), sourceWords(i.sources), i.file].join(" "),
  });
  looking = [
    ...loose.map((i) => ofImage(i, isPhoto(i.kind))),
    ...research.documents.map((d) => ({
      doc: d,
      title: clear(d.title),
      kind: d.kind,
      year: d.year,
      family: "",
      images: d.images.filter(findImage),
      people: d.people,
      photo: false,
      words: [d.year, d.kind, d.title, d.text, nameWords(d.people), sourceWords(d.sources), d.sources.join(" ")].join(" "),
    })),
    ...unlisted.map((i) => ({ ...ofImage(i, false), stray: true })),
  ];
  return looking;
}
const both = () => research.ready ? looks().some((x) => x.photo) && looks().some((x) => !x.photo) : !!(named("images") && named("documents"));
function tile({ href, images, title: name, under, photo }) {
  const [w, h] = research.sizes?.[findImage(images[0])?.file] || [4, 3];
  return html`<li class="${photo ? "photo" : ""}">${picture(images[0], { near: true, more: images.slice(1), className: w / h > 5 ? "strip" : "" })}<h3 class="name"><a href="${href}" ${href.startsWith("#records/image/") ? raw('tabindex="-1" data-same') : ""}>${name}</a></h3>${under && html`<p class="soft small">${under}</p>`}</li>`;
}
function pictureBlock(items, kinds) {
  const seen = items.filter((x) => x.images.length);
  const told = items.filter((x) => !x.images.length);
  return html`${seen.length > 0 && html`<ul class="rec-grid">${seen.map((x) => tile({ ...x, href: x.doc ? `#records/document/${docKey(x.doc)}` : imageUrl(x.images[0]), under: joined([((kinds && !x.photo) || x.year) && x.kind, x.year, x.images.length > 1 && `${x.images.length} pages`]) }))}</ul>`}
    ${told.length > 0 && html`<div class="rec-told">${seen.length > 0 && html`<h3 class="soft">Described here, without a picture</h3>`}${rows(told.map((x) => row(`#records/document/${docKey(x.doc)}`, x.title, clear(x.doc.text), joined([x.kind, x.year]), whom(x.people))))}</div>`}`;
}
function drawPictures(root, key, saved) {
  const all = looks();
  const split = both();
  const maps = research.images.some((i) => isPhoto(i.kind) && /map/i.test(i.kind));
  const photos = maps ? "Photographs and maps" : "Photographs";
  const items = key === "images" ? all.filter((x) => x.photo) : key === "documents" ? all.filter((x) => !x.photo) : all;
  const families = !split && items.some((x) => x.family);
  const kindOf = (x) => (x.stray ? (x.kind ? x.kind + "s" : "Other pictures") : split ? (x.photo ? photos : "Documents") : x.family);
  const kinds = new Set(items.map((x) => x.kind)).size > 1;
  const year = (x) => x.year;
  listing(
    root,
    {
      items,
      noun: key === "images" ? ["picture", "pictures"] : key === "documents" ? ["document", "documents"] : split ? ["record", "records"] : ["picture", "pictures"],
      find: "Search",
      words: (x) => x.words,
      people: (x) => x.people,
      images: (x) => x.images,
      before: split && segmented({ label: "Show", options: [["pictures", "All"], ["images", "Photographs"], ["documents", "Documents"]].map(([value, label]) => ({ value, label })), value: key, onChange: part }),
      choices: [
        { key: "type", label: "Type", all: "All types", of: (x) => x.kind },
        { key: "collection", label: "Family", all: "All families", of: (x) => x.family },
      ],
      sorts: [
        ...(key === "pictures" && (split || families) ? [{ value: "", label: split ? "Photographs first" : "By family", group: kindOf }] : []),
        ...(items.some(year)
          ? [
              { value: "old", label: "Oldest first", by: early(year) },
              { value: "new", label: "Newest first", by: late(year) },
            ]
          : []),
        { value: "title", label: "By title", by: byTitle },
      ],
      note: split && key === "images" && SITE.imagesNote,
      block: (some) => pictureBlock(some, kinds),
    },
    saved,
  );
}
function drawArchive(root, key, saved) {
  // In each collection, what can be seen comes before what can only be named.
  const order = [...new Set(research.archive.map((a) => a.branch))];
  const seen = (a) => (a.pages.some((p) => p.image) ? 0 : a.pages.length ? 1 : 2);
  const format = (a) => (!a.pages.length ? "No picture here" : a.pages.some((p) => p.image) ? "Pictures" : a.pages[0].file.split(".").pop().toUpperCase());
  listing(
    root,
    {
      items: [...research.archive].sort((a, b) => order.indexOf(a.branch) - order.indexOf(b.branch) || seen(a) - seen(b)),
      noun: ["record", "records"],
      find: "Search the archive",
      note: "Everything collected during the research, including supporting pages and records checked to rule out a match.",
      words: (a) => [a.title, a.branch, branchLabel(a.branch), a.filename, a.rights, ...a.sources, sourceWords(a.sources), nameWords(archivePeople(a))].join(" "),
      people: archivePeople,
      images: (a) => a.pages.map((p) => p.image).filter(Boolean),
      choices: [
        { key: "collection", label: "Collection", all: "All collections", of: (a) => a.branch, name: (x) => clear(branchLabel(x)) },
        { key: "source", label: "Source", all: "All sources", of: (a) => a.sources, name: (id) => clear(research.byId[id]?.title || id) },
        { key: "format", label: "Format", all: "All formats", of: format },
      ],
      sorts: [
        { value: "", label: "By collection", group: (a) => clear(branchLabel(a.branch)) },
        { value: "title", label: "By title", by: byTitle },
      ],
      block(items) {
        const shown = items.filter((a) => seen(a) === 0);
        const others = items.filter((a) => seen(a));
        // The same reason usually holds for a run of records. Say it once, above them.
        const why = [...new Set(others.map((a) => (a.pages.length ? "" : a.reason)).filter(Boolean))];
        return html`${shown.length > 0 && html`<ul class="rec-grid small">${shown.map((a) => {
          const images = a.pages.map((p) => p.image).filter(Boolean);
          return tile({ href: `#records/item/${a.id}`, images, title: clear(a.title), under: joined([a.pages.length > 1 && `${a.pages.length} pages`]) });
        })}</ul>`}${others.length > 0 && html`<div class="rec-told">${why.map((w) => html`<p class="soft">${clear(w)}</p>`)}${rows(others.map((a) => row(`#records/item/${a.id}`, clear(a.title), "", format(a), whom(archivePeople(a)))))}</div>`}`;
      },
    },
    saved,
  );
}
// Where a picture with its own address is found when it's closed
function listWith(image) {
  if (!image) return firstList();
  const at = looks().find((x) => x.images.includes(image.id));
  if (at) return !both() ? "pictures" : at.photo ? "images" : at.stray ? "pictures" : "documents";
  return research.archive.some((a) => a.pages.some((p) => p.image === image.id)) ? "archive" : firstList();
}

// ---------- The shape of one record
const section = (name, content, extra = "") => html`<section class="rec-part"><div class="rec-parthead"><h2 class="subheading">${name}</h2>${extra}</div>${content}</section>`;
const aside = (name, content) => html`<section class="section"><h3>${name}</h3>${content}</section>`;
const facts = (pairs) => {
  const list = pairs.map(([k, v]) => [k, [v].flat().filter(Boolean).join(", ")]).filter(([, v]) => v);
  return list.length ? html`<dl class="rec-facts">${list.map(([k, v]) => html`<div><dt>${k}</dt><dd>${clear(v)}</dd></div>`)}</dl>` : "";
};
const outside = (url, { label = "Open the source", primary } = {}) =>
  /^https?:\/\//.test(url || "") && html`<a class="btn ${primary ? "primary" : ""}" href="${url}" target="_blank" rel="noopener noreferrer">${label}${icon("external-link")}</a>`;
const links = (items) => html`<ul class="rec-links">${items.map(([href, name, note]) => html`<li><a class="pair" href="${href}"><span class="name">${name}</span>${note && html`<span>${note}</span>`}</a></li>`)}</ul>`;
const persons = (ids) => html`<ul class="rec-links">${once(ids).map((id) => html`<li>${personRow(P[id])}</li>`)}</ul>`;
// A source with its name, where it is kept, and nothing that looks like a verdict
const cited = (ids) => {
  const found = [...new Set(ids)];
  return html`<ul class="rec-cited">${found.map((id) => {
    const s = research.byId[id];
    return s ? html`<li><a class="link name" href="#records/source/${encodeURIComponent(s.id)}">${clear(s.title)}</a><span class="soft small">${clear(s.where)}</span></li>` : html`<li class="soft">${id}</li>`;
  })}</ul>`;
};
const shots = (ids) => {
  const found = [...new Set(ids)].map(findImage).filter(Boolean);
  return found.length ? html`<ul class="rec-shots ${found.length === 1 ? "single" : ""}" data-gallery>${found.map((i) => html`<li>${picture(i.id, { sizes: "720px" })}${found.length > 1 && html`<p class="small soft">${clear(i.title)}</p>`}${cutNote(i.file) && html`<p class="small soft">${cutNote(i.file)}</p>`}</li>`)}</ul>` : "";
};
function record(page, { back, name, under, status, buttons = [], main, side }) {
  const node = el(html`<article>${backLink(...back)}
    <header class="rec-title"><h1 class="title ${name.length > 72 ? "long" : ""}" tabindex="-1">${name}</h1>${under && html`<p class="soft">${under}</p>`}${status}<div class="buttons">${buttons}</div></header>
    <div class="rec-cols"><div class="rec-main">${main}</div>${side ? html`<aside class="rec-aside">${side}</aside>` : ""}</div></article>`);
  const paper = el(html`<button type="button" class="btn plain only" aria-label="Print" data-tip="Print">${icon("printer")}</button>`);
  paper.onclick = printPage;
  $(".rec-title .buttons", node).append(shareButton(() => name), paper);
  if (!$(".rec-main", node).children.length) $(".rec-main", node).remove();
  page.append(node);
  return node;
}
const backTo = (key) => [labelOf(key), "#records/" + key];
function missing(page, key) {
  page.append(el(html`<div>${backLink(...backTo(key))}<h1 class="vh" tabindex="-1">Not found</h1>${empty("This record isn’t here", "The address may be out of date.", html`<div class="buttons"><a class="btn" href="#records/${key}">See ${labelOf(key).toLowerCase()}</a></div>`)}</div>`));
}
function titleOf([kind, ...rest]) {
  const id = rest.join("/");
  const at = {
    source: () => clear(sourceAt(id)?.title),
    question: () => research.questions[+id] && questionTitle(research.questions[+id]),
    document: () => clear(research.documents.find((d) => docKey(d) === id)?.title),
    item: () => clear(research.archive.find((a) => String(a.id) === id)?.title),
    log: () => research.log[+id] && entryTitle(research.log[+id]),
    notes: () => clear([...research.notebooks, ...research.essays, ...noteLists()].find((n) => n.id === id)?.title),
  }[kind]?.();
  return at || "Not found";
}
const sourceAt = (id) => (Object.hasOwn(research.byId, id) ? research.byId[id] : null);

// ---------- A document
function drawDocument(page, rest) {
  const doc = research.documents.find((d) => docKey(d) === rest.join("/"));
  if (!doc) return missing(page, "documents");
  const order = [...research.documents].sort(early((d) => d.year));
  const at = order.indexOf(doc);
  const turn = (d, word) => d && html`<a href="#records/document/${docKey(d)}"><span class="soft small">${word}, ${d.year}</span><span class="name">${clear(d.title)}</span></a>`;
  const first = research.byId[doc.sources[0]];
  record(page, {
    back: backTo("documents"),
    name: clear(doc.title),
    under: joined([doc.kind, doc.year]),
    buttons: [outside(first?.url, { primary: true })],
    main: html`${shots(doc.images)}<div class="reading">${paras(doc.text)}</div>${doc.sources.length > 0 && section("Sources", cited(doc.sources))}
      <nav class="rec-turn" aria-label="More documents">${turn(order[at - 1], "Earlier")}${turn(order[at + 1], "Later")}</nav>`,
    side: doc.people.length > 0 && aside("People", persons(doc.people)),
  });
}
// ---------- An archive record
function drawItem(page, [id]) {
  const a = research.archive.find((x) => String(x.id) === id);
  if (!a) return missing(page, "archive");
  const images = a.pages.map((p) => p.image).filter(Boolean);
  const files = a.pages.filter((p) => !p.image);
  const who = archivePeople(a);
  record(page, {
    back: backTo("archive"),
    name: clear(a.title),
    under: clear(branchLabel(a.branch)),
    buttons: files.map((p, i) => html`<a class="btn" href="${p.file}" target="_blank" rel="noopener noreferrer">Open ${files.length > 1 ? `file ${i + 1}, ` : "the "}${p.file.split(".").pop().toUpperCase()}${icon("external-link")}</a>`),
    main: html`${shots(images)}${!a.pages.length && section("No picture here", html`<div class="rec-text">${a.reason ? paras(a.reason) : html`<p>Only its name is recorded here.</p>`}</div>`)}${a.sources.length > 0 && section("Sources", cited(a.sources))}`,
    side: html`${who.length > 0 && aside(a.sources.length ? "People its sources are used for" : "People", persons(who))}${aside("Details", facts([["Collection", branchLabel(a.collection || a.branch)], ["File name", a.filename], ["Rights", a.rights], ...otherFields(a, ["title", "branch", "collection", "working", "filename", "rights", "reason", "sources", "pages"])]))}`,
  });
  const said = files.map((p, i) => readingOf(p.file, files.length > 1 ? `What file ${i + 1} says` : undefined)).filter(Boolean);
  if (!said.length) return;
  // A record without pictures or sources has no main column yet.
  if (!$(".rec-main", page)) $(".rec-cols", page).prepend(el(html`<div class="rec-main"></div>`));
  const main = $(".rec-main", page);
  const cites = $(".rec-part", main);
  if (cites) cites.before(...said);
  else main.append(...said);
}

// ---------- Sources
function drawSources(root, key, saved) {
  const beside = research.sources.some((s) => s.kind || s.year);
  listing(
    root,
    {
      items: research.sources,
      noun: ["source", "sources"],
      words: (s) => [s.id, s.title, s.where, s.kind, s.year, s.summary, s.citation, s.transcription, branchLabel(s.branch), ...s.facts.flat(2), nameWords(s.people)].join(" "),
      people: (s) => [...s.people],
      choices: [
        { key: "type", label: "Type", all: "All types", of: (s) => s.kind },
        { key: "collection", label: "Family", all: "All families", of: (s) => s.branch, name: branchLabel },
      ],
      sorts: [
        { value: "", label: "By title", by: byTitle },
        ...(research.sources.some((s) => s.year)
          ? [
              { value: "old", label: "Oldest first", by: early((s) => s.year) },
              { value: "new", label: "Newest first", by: late((s) => s.year) },
            ]
          : []),
        ...(research.sources.some((s) => s.kind) ? [{ value: "type", label: "By type", by: (a, b) => a.kind.localeCompare(b.kind) || byTitle(a, b), group: (s) => s.kind }] : []),
        ...(research.sources.some((s) => s.branch) ? [{ value: "family", label: "By family", by: (a, b) => a.branch.localeCompare(b.branch) || byTitle(a, b), group: (s) => branchLabel(s.branch) }] : []),
        { value: "used", label: "Most used", by: (a, b) => b.people.size - a.people.size },
      ],
      block: (items) => rows(items.map((s) => row(`#records/source/${encodeURIComponent(s.id)}`, clear(s.title), clear(s.where), beside ? joined([s.kind, clear(s.year)]) : null, whom(s.people)))),
    },
    saved,
  );
}
const picturesOf = (s) => [
  ...new Set([
    ...s.images,
    ...research.documents.filter((d) => d.sources[0] === s.id).flatMap((d) => d.images),
    ...research.archive.filter((a) => a.sources.includes(s.id)).flatMap((a) => a.pages.map((p) => p.image).filter(Boolean)),
  ]),
];
// Everything in the family record that cites this source, person by person.
function uses(id) {
  const cites = (x) => x?.sources?.includes(id);
  const out = [];
  const unsure = (status) => (status && !["Confirmed", "Root"].includes(status) ? status.toLowerCase() : "");
  for (const { person } of everyone) {
    const p = P[person.id];
    const says = [];
    for (const e of person.events) if (cites(e)) says.push([joined([e.type, e.date]), joined([e.place, e.text], ". ")]);
    const seen = new Set();
    for (const n of person.ids) {
      const link = P[n].link;
      if (!cites(link) || seen.has(link)) continue;
      seen.add(link);
      says.push([joined([`${isMale(n) ? "Father" : "Mother"} of ${P[childOf(n)].name}`, (evidence(P[n]).label || "").toLowerCase()]), link.reasoning]);
    }
    for (const u of person.unions) if (cites(u)) says.push([joined([u.label, u.date, unsure(u.status)]), joined([P[u.partner] && `With ${P[u.partner].name}`, u.place, u.note], ". ")]);
    for (const a of person.alternatives) if (cites(a)) says.push([`Another candidate: ${a.name}`, a.text]);
    if (person.living) says.length = 0; // nothing is said about the living
    if (says.length || person.sources.includes(id) || person.stops.some(cites)) out.push([p, says]);
  }
  return out;
}
function drawSource(page, rest) {
  const id = rest.join("/");
  const s = sourceAt(id);
  if (!s) return missing(page, "sources");
  const used = uses(id);
  const has = (x) => x.sources.includes(id);
  const files = research.archive.filter(has);
  const kin = relatives.filter(has);
  const told = stories.filter(has);
  const asked = research.questions.filter(has);
  const logged = research.log.map((l, n) => [l, n]).filter(([l]) => has(l));
  const books = research.notebooks.filter(has);
  const essays = research.essays.filter((e) => e.sources?.includes(id));
  const docs = research.documents.filter(has);
  const also = [
    ...docs.map((d) => [`#records/document/${docKey(d)}`, clear(d.title), joined([d.kind, d.year])]),
    ...told.map((t) => [t.url, clear(t.title), "Story"]),
    ...asked.map((q) => [q.url, questionTitle(q), joined(["Question", q.status.toLowerCase(), q.against?.includes(id) && "speaks against"])]),
    ...logged.map(([l, n]) => [`#records/log/${n}`, entryTitle(l), "Research log"]),
    ...books.map((b) => [`#records/notes/${b.id}`, clear(b.title), "Research notes"]),
    ...essays.map((e) => [`#records/notes/${e.id}`, clear(e.title), "Background"]),
    ...kin.map((r) => [r.url, clear(r.name), "Relative"]),
  ];
  const long = s.where.length > 140;
  const citation = clear(s.citation || joined([s.title, s.where, s.url].map((x) => String(x || "").replace(/\.$/, "")), ". "));
  const node = record(page, {
    back: backTo("sources"),
    name: clear(s.title),
    under: joined([!(long && s.summary) && clear(s.where), joined([s.kind, clear(s.year)])], ". "),
    buttons: [outside(s.url, { primary: true }), files.length > 1 && html`<a class="btn" href="#records/archive/${encodeURIComponent(s.id)}">See all ${files.length} archive records</a>`],
    main: html`${shots(picturesOf(s).slice(0, 12))}
      ${s.summary && section("What it shows", html`<div class="rec-text">${paras(s.summary)}</div>`)}
      ${s.significance && section("Research note", html`<div class="rec-text">${paras(s.significance)}</div>`)}
      ${s.transcription && (indexed(s) ? section("What the index says", html`<dl class="rec-facts">${indexed(s).map(([k, v]) => html`<div><dt>${k}</dt><dd>${curl(v)}</dd></div>`)}</dl>`) : section("Transcription", html`<div class="rec-text rec-script">${paras(s.transcription)}</div>`))}
      ${used.length > 0 &&
      section(
        "Where it is used",
        html`${lost("Some of what the records say")}<ul class="rec-uses">${used.map(([p, says]) => html`<li><p>${personLink(p.id, p.short)} <span class="soft small">${datesOf(p)}</span></p>${says.length > 0 ? says.map(([what, text]) => html`<p class="soft">${what && html`<b>${clear(cap(what))}</b>`}${what && text ? ". " : ""}${clear(text)}</p>`) : html`<p class="soft">Named among the sources on this page</p>`}</li>`)}</ul>`,
      )}
      ${also.length > 0 && section("Also in", links(also))}
      ${section("Citation", html`<p class="rec-text rec-citation">${citation}</p>`, html`<button type="button" class="btn" data-copy>Copy</button>`)}`,
    side: html`${s.people.size > 0 && aside("People", persons(s.people))}${aside("Details", facts([["Family", s.branch && branchLabel(s.branch)], ...s.facts.filter(([k, v]) => v && v !== s.where), ["Rights", s.rights], ["Reference", s.id]]))}`,
  });
  $("[data-copy]", node).onclick = async () => {
    try {
      await navigator.clipboard.writeText(citation);
      toast("Citation copied");
    } catch {
      getSelection().selectAllChildren($(".rec-citation", node));
      toast("Selected. Copy it from here.");
    }
  };
}

// ---------- Questions, and the people who are still only proposed
const MEANING = {
  Open: "Still an open question.",
  Reopened: "We thought this was answered, but it’s being looked at again.",
  Speculative: "A lead to follow, not a finding.",
  Probable: "Likely, but still being checked.",
  Answered: "Answered by the records we found.",
  Resolved: "Answered by the records we have so far.",
  Disproven: "The records we’ve found point the other way.",
};
const leads = () => everyone.filter((p) => p.id > 1 && !p.proven);
const proposal = (p) => `${isStrong(p) ? "" : "Proposed "}${isMale(p.id) ? "father" : "mother"} of ${curl(P[childOf(p.id)].short)}`;
const familyName = (p) => SITE.branches[familyOf(p.id) - 1]?.[1] || "";
function drawQuestions(root, key, saved) {
  const parts = research.questions.length && leads().length;
  const before = parts && segmented({ label: "Show", options: [{ value: "questions", label: "Questions" }, { value: "leads", label: "Possible ancestors" }], value: key, onChange: part });
  if (key === "leads" || !research.questions.length) return drawLeads(root, before, saved);
  listing(
    root,
    {
      before,
      items: research.questions,
      noun: ["question", "questions"],
      words: (q) => [q.title, q.text, q.result, q.next, q.status, branchLabel(q.branch), nameWords(q.people), ...q.sources].join(" "),
      people: (q) => q.people,
      choices: [
        { key: "status", label: "Status", all: "Any status", of: (q) => q.status, order: (a, b) => rank(a) - rank(b) },
        { key: "collection", label: "Family", all: "All families", of: (q) => q.branch, name: branchLabel },
      ],
      sorts: [
        { value: "", label: "By status", by: (a, b) => rank(a.status) - rank(b.status), group: (q) => q.status },
        ...(new Set(research.questions.map((q) => q.branch)).size > 1 ? [{ value: "family", label: "By family", by: (a, b) => a.branch.localeCompare(b.branch), group: (q) => branchLabel(q.branch) }] : []),
        { value: "title", label: "By title", by: (a, b) => questionTitle(a).localeCompare(questionTitle(b)) },
      ],
      block: (items, sort) => rows(items.map((q) => row(q.url, questionTitle(q), withoutStatus(q.result || q.text, q.status), sort.value ? q.status : null, whom(q.people)))),
    },
    saved,
  );
}
function drawLeads(root, before, saved) {
  const order = levels();
  const others = everyone.flatMap(({ person }) => person.alternatives.map((a) => [P[person.id], a]));
  listing(
    root,
    {
      before,
      items: leads(),
      noun: ["person", "people"],
      note: "People who may belong in the tree. We don’t have enough to say for sure.",
      words: (p) => [nameWords([p.id]), p.years, p.status, P[childOf(p.id)].name, p.link?.reasoning, p.branch].join(" "),
      people: (p) => [p.id],
      choices: [{ key: "status", label: "How sure we are", all: "However sure", of: (p) => p.status, order: (a, b) => order.indexOf(a) - order.indexOf(b) }],
      sorts: [
        { value: "", label: "Closest first", by: (a, b) => a.id - b.id, group: (p) => cap(plural(genOf(p.id), "generation")) + " back" },
        { value: "family", label: "By family", by: (a, b) => familyOf(a.id) - familyOf(b.id) || a.id - b.id, group: (p) => familyName(p) && familyName(p) + " family" },
        { value: "name", label: "By surname", by: (a, b) => (a.surname || a.name).localeCompare(b.surname || b.name) || a.id - b.id },
      ],
      block: (items) => rows(items.map((p) => row(`#person/${p.id}`, curl(p.short), html`${cap(proposal(p))}. ${evidence(p).text}`, datesOf(p), kinship(p)))),
      foot:
        others.length > 0 &&
        html`<section class="rec-group"><h2>Other candidates <span>${others.length}</span></h2>${rows(others.map(([p, a]) => html`<li><div><h3 class="name">${clear(a.name)}</h3><p class="soft">${clear(a.text)}</p>${sourceFold(a.sources || [])}</div><p class="soft small rec-whom">For a parent of ${personLink(p.id, p.short)}</p></li>`))}</section>`,
    },
    saved,
  );
}
function drawQuestion(page, [n]) {
  const q = research.questions[+n];
  if (!q) return missing(page, "questions");
  const against = q.against || [];
  const support = q.sources.filter((id) => !against.includes(id));
  record(page, {
    back: backTo("questions"),
    name: questionTitle(q),
    status: html`<p class="sure"><b>${q.status}.</b> ${MEANING[q.status] || ""}</p>`,
    main: html`${q.text && section(q.status !== "Answered" && (q.result || q.next || q.sources.length) ? "What is proposed" : "What we know", html`<div class="rec-text">${paras(q.text)}</div>`)}
      ${q.result && section("Where it stands", html`<div class="rec-text"><p>${withoutStatus(q.result, q.status)}</p></div>`)}
      ${support.length > 0 && section(against.length ? "Sources for it" : "Sources", cited(support))}
      ${against.length > 0 && section("Sources against it", cited(against))}
      ${q.next && section("Next step", html`<div class="rec-text">${paras(q.next)}</div>`)}`,
    side: html`${q.people.length > 0 && aside("People", persons(q.people))}${facts([["Family", q.branch && branchLabel(q.branch)], ...otherFields(q, "n url title status branch text result next people sources against".split(" "))])}`,
  });
}

// ---------- Research log
// "John Colson (#4)" names a position in the tree.
const entryTitle = (l) => {
  const listed = [...String(l.title).matchAll(/#(\d+)/g)].map((m) => +m[1]);
  return listed.length && /^[#\d\s,/&]+$/.test(l.title) && listed.every((n) => P[n]) ? whom(listed, 9) : clear(l.title);
};
function drawLog(root, key, saved) {
  const items = research.log.map((l, n) => ({ ...l, n, people: logPeople(l), title: entryTitle(l) }));
  const families = new Set(items.map((l) => l.branch)).size > 1;
  listing(
    root,
    {
      items,
      noun: ["entry", "entries"],
      find: "Search the log",
      note: SITE.display.logNote,
      words: (l) => [l.date, l.title, l.where, l.query, l.text, l.result, branchLabel(l.branch), nameWords(l.people), ...l.sources].join(" "),
      people: (l) => l.people,
      choices: [
        { key: "result", label: "Result", all: "Any result", of: (l) => l.result },
        { key: "collection", label: "Family", all: "All families", of: (l) => l.branch, name: branchLabel },
      ],
      sorts: [
        ...(families ? [{ value: "", label: "By family", group: (l) => branchLabel(l.branch) }] : []),
        { value: families ? "result" : "", label: "By result", by: (a, b) => a.result.localeCompare(b.result), group: (l) => l.result },
        { value: "title", label: "By subject", by: byTitle },
      ],
      block: (some, sort) => rows(some.map((l) => row(`#records/log/${l.n}`, l.title, clear(l.text), sort.label === "By result" ? null : l.result, clear(l.where)))),
    },
    saved,
  );
}
function drawEntry(page, [n]) {
  const l = research.log[+n];
  if (!l) return missing(page, "log");
  const who = logPeople(l);
  record(page, {
    back: backTo("log"),
    name: entryTitle(l),
    under: joined([l.date && `Searched ${l.date}`, l.result && `Result: ${l.result.toLowerCase()}`], ". "),
    main: html`${l.query && section("What was looked for", html`<div class="rec-text">${paras(l.query)}</div>`)}${l.text && section("What was found", html`<div class="rec-text">${paras(l.text)}</div>`)}${l.sources.length > 0 && section("Sources", cited(l.sources))}`,
    side: html`${who.length > 0 && aside("People", persons(who))}${aside("Details", facts([["Where", l.where], ["Family", l.branch && branchLabel(l.branch)], ...otherFields(l, "date title branch where query text result sources people".split(" "))]))}`,
  });
}

// ---------- Research notes
const slug = (s) => plain(s).replace(/[^a-z0-9]+/g, "-");
const noteLists = () =>
  [
    { id: "timeline", title: "Historical timeline", items: research.timeline },
    { id: "surnames", title: "Surnames", items: research.surnames },
    ...research.lists.map(([name, items]) => ({ id: slug(name), title: name, items })),
  ].filter((n) => n.items?.length);
const rounds = () => [...new Set(research.notebooks.map((b) => b.round))].sort((a, b) => b - a);
const roundName = (r, all) => (all.length < 2 ? "Studies" : r === all[0] ? "Latest studies" : r === all.at(-1) ? "Earliest studies" : "Follow-up studies");
function drawNotes(root) {
  const all = rounds();
  const group = (name, items) => items.length > 0 && html`<section class="rec-group"><h2>${name}</h2>${rows(items.map(([id, name, note]) => html`<li><div><h3 class="name"><a href="#records/${id}">${clear(name)}</a></h3>${note && html`<p class="soft">${clear(note)}</p>`}</div></li>`))}</section>`;
  root.append(
    el(html`<div class="rec-results"><p class="soft rec-note">Working notes, kept as they were written. Later records answered some of these questions. Each person’s page has the latest view.</p>
    ${[...new Set(all.map((r) => roundName(r, all)))].map((name) => group(name, all.filter((r) => roundName(r, all) === name).flatMap((r) => research.notebooks.filter((b) => b.round === r)).map((b) => ["notes/" + b.id, b.title, b.note])))}
    ${group("Military and regional histories", research.essays.map((e) => ["notes/" + e.id, e.title, ""]))}
    ${group("Lists", noteLists().map((n) => ["notes/" + n.id, n.title, plural(n.items.length, "entry", "entries")]))}</div>`),
  );
}
function drawNote(page, [id]) {
  const book = research.notebooks.find((b) => b.id === id);
  const essay = research.essays.find((e) => e.id === id);
  const found = noteLists().find((n) => n.id === id);
  if (book) return drawNotebook(page, book);
  if (essay) return drawEssay(page, essay);
  if (found) return drawNoteList(page, found);
  missing(page, "notes");
}
function drawEssay(page, e) {
  const who = (e.ancestors || []).map((a) => ({ ...a, id: +String(a.key).replace(/\D+/g, "") || 0 }));
  record(page, {
    back: backTo("notes"),
    name: clear(e.title),
    main: html`<div class="reading">${paras(e.essay)}</div>
      ${e.campaigns?.length > 0 && section("Dates", dated(e.campaigns.map((c) => [c.date, c.event])))}
      ${who.length > 0 && section("In the family", html`<ul class="rec-uses">${who.map((a) => html`<li><p>${P[a.id] ? personLink(a.id, P[a.id].short) : html`<span class="name">${clear(a.name)}</span>`} <span class="soft small">${clear(a.status)}</span></p><p class="soft">${clear(a.service)}</p></li>`)}</ul>`)}
      ${facts(otherFields(e, ["id", "title", "essay", "sources", "campaigns", "ancestors"]))}
      ${e.sources?.length > 0 && section("Sources", cited(e.sources))}`,
  });
}
const dated = (items) => html`<ol class="rec-dated">${items.map(([when, what, more]) => html`<li><span class="soft">${clear(when)}</span><div><p>${clear(what)}</p>${more}</div></li>`)}</ol>`;
function drawNoteList(page, found) {
  const line = (x) =>
    x.surname
      ? html`<li><h2 class="name">${x.surname}</h2><div class="rec-text"><p>${clear(x.origin)}</p>${paras(x.meaning)}${x.variants?.length > 1 && html`<p class="soft">Also written ${x.variants.join(", ")}</p>`}${facts(otherFields(x, ["surname", "origin", "meaning", "variants", "sources"]))}${sourceFold(x.sources || [])}</div></li>`
      : x.event
        ? html`<li><h2 class="name">${x.year}</h2><div class="rec-text">${paras(x.event)}<p class="soft small">${joined([clear(x.region), whom(x.people || [], 6)], ". ")}</p>${facts(otherFields(x, ["year", "event", "region", "people", "sources"]))}${sourceFold(x.sources || [])}</div></li>`
        : html`<li><h2 class="name">${clear(branchLabel(x.branch))}</h2><div class="rec-text">${paras(x.note)}${facts(otherFields(x, ["branch", "note", "sources"]))}${sourceFold(x.sources || [])}</div></li>`;
  record(page, { back: backTo("notes"), name: found.title, under: plural(found.items.length, "entry", "entries"), main: html`<ul class="rec-entries">${found.items.map(line)}</ul>` });
}

// A notebook keeps everything the researcher wrote down for one study.
const KNOWN = "title text sources people id name story issues facts events parent child role confidence reasoning a b date place note relation why_it_matters branch ids proposal test target query result url what".split(" ");
const quiet = (...parts) => joined(parts.map((x) => clear(x))) && html`<p class="soft">${joined(parts.map((x) => clear(x)))}</p>`;
const CHAPTERS = [
  ["stories", "Family stories", (s) => [s.title, paras(s.text)]],
  [
    "people",
    "People and events",
    (a) => [
      a.name,
      html`${paras(a.story)}${a.issues && html`<p><b>Still unclear.</b> ${clear(a.issues)}</p>`}${facts(a.facts || [])}${a.events?.length > 0 && dated(a.events.map((e) => [e.date, e.what, html`${quiet(e.place)}${sourceFold(e.sources || [])}`]))}`,
      P[a.id] && `#person/${a.id}`,
    ],
  ],
  ["links", "Parents and children", (l) => !l.parent || !l.child ? [l.note || l.reasoning, ""] : [`${l.parent} and ${l.child}`, html`${quiet(l.role, l.confidence)}${paras(l.reasoning)}`]],
  ["spouses", "Couples", (l) => !l.a || !l.b ? [l.note, ""] : [`${l.a} and ${l.b}`, html`${quiet(l.date, l.place)}${paras(l.note)}`]],
  ["collateral", "Relatives and associates", (c) => [c.name, html`${quiet(cap(c.relation))}${paras(c.why_it_matters)}`]],
  ["candidates", "Other possibilities", (c) => [c.name, html`${paras(c.proposal)}${quiet(c.confidence)}${paras(c.test)}`]],
  ["logs", "Searches", (l) => [l.target, html`${quiet(l.query)}${paras(l.result)}<p class="soft small">${l.date}${/^https?:\/\/\S+$/.test(l.url) && html` <a class="link" target="_blank" rel="noopener noreferrer" href="${l.url}">Open the reference</a>`}</p>`]],
];
function drawNotebook(page, b) {
  const known = CHAPTERS.map(([key]) => key);
  const more = Object.entries(b)
    .filter(([key, v]) => !known.includes(key) && !["sources", "counted"].includes(key) && Array.isArray(v) && v.length && typeof v[0] === "object")
    .map(([key]) => [key, sentence(key), (x) => [x.title || x.name || "", ""]]);
  const chapters = [...CHAPTERS, ...more].filter(([key]) => b[key]?.length);
  const contents = [...chapters.map(([key, name]) => [key, name, b[key].length]), ...(b.sources?.length ? [["sources", "Sources", b.sources.length]] : [])];
  const all = rounds();
  const node = record(page, {
    back: backTo("notes"),
    name: clear(b.title),
    under: `${all.length > 1 && b.round !== all[0] ? "Earlier working notes" : "Working notes"}. Each person’s page has the latest view.`,
    main: html`${b.note && html`<div class="reading">${paras(b.note)}</div>`}${facts(b.counted || [])}
      ${chapters.map(
        ([key, name, draw]) => html`<section class="rec-part" data-chapter="${key}"><h2 class="heading" tabindex="-1">${name}</h2><ul class="rec-entries">${b[key].map((x) => {
          const [head, text, to] = draw(x);
          return html`<li><h3 class="name">${to ? html`<a class="link" href="${to}">${clear(head)}</a>` : clear(head)}</h3><div class="rec-text">${text}${facts(otherFields(x, KNOWN))}${sourceFold(x.sources || [])}</div></li>`;
        })}</ul></section>`,
      )}
      ${b.sources?.length > 0 && html`<section class="rec-part" data-chapter="sources"><h2 class="heading" tabindex="-1">Sources</h2>${cited(b.sources)}</section>`}`,
    side: html`<nav class="section rec-contents" aria-label="Contents"><h3>Contents</h3><ul>${contents.map(([key, name, n]) => html`<li><button type="button" class="pair" data-to="${key}"><span>${name}</span><span>${n}</span></button></li>`)}</ul></nav>`,
  });
  node.classList.add("rec-book");
  $(".rec-contents", node).onclick = (e) => {
    const to = e.target.closest("[data-to]")?.dataset.to;
    if (!to) return;
    const head = $(`[data-chapter="${to}"] > h2`, node);
    head.scrollIntoView({ block: "start", behavior: "smooth" });
    head.focus({ preventScroll: true });
  };
  // The contents show where the reader is.
  const buttons = $$("[data-to]", node);
  const watch = new IntersectionObserver(
    () => {
      if (!node.isConnected) return watch.disconnect();
      const now = $$("[data-chapter]", node).filter((s) => s.getBoundingClientRect().top < 160).at(-1)?.dataset.chapter;
      for (const x of buttons) x.dataset.to === now ? x.setAttribute("aria-current", "true") : x.removeAttribute("aria-current");
    },
    { rootMargin: "-140px 0px -70% 0px" },
  );
  for (const s of $$("[data-chapter]", node)) watch.observe(s);
}

// ---------- Coverage: counted from the tree every time it is drawn
export function coverage() {
  const above = everyone.filter((p) => p.id > 1);
  const best = (p, test) => p.ids.some((id) => test(P[id]));
  const proven = above.filter((p) => best(p, (x) => x.proven));
  const solid = proven.filter((p) => best(p, (x) => x.proven && x.solid));
  const spots = Object.keys(P).map(Number);
  return {
    all: above.length,
    solid: solid.length,
    likely: proven.length - solid.length,
    leads: above.length - proven.length,
    generations: Array.from({ length: maxGen() }, (_, i) => {
      const here = spots.filter((id) => genOf(id) === i + 1);
      return { gen: i + 1, proven: here.filter((id) => P[id].proven).length, found: here.length, possible: 2 ** (i + 1) };
    }),
    branches: SITE.branches.map(([id, name]) => {
      const here = above.filter((p) => p.ids.some((n) => isAbove(n, id)));
      const ok = here.filter((p) => p.ids.some((n) => isAbove(n, id) && P[n].proven));
      const deep = ok.flatMap((p) => p.ids.filter((n) => isAbove(n, id) && P[n].proven)).sort((a, b) => genOf(b) - genOf(a) || a - b)[0];
      return { id, name, proven: ok.length, leads: here.length - ok.length, deep };
    }),
    strengths: [...spots.filter((id) => id > 1).reduce((m, id) => m.set(P[id].status, [...(m.get(P[id].status) || []), id]), new Map())].sort((a, b) => b[1].length - a[1].length),
  };
}
const MEANS = {
  Confirmed: "The records state or directly support the link to the child.",
  "Highly probable": "Several consistent records support it.",
  Probable: "Persuasive, but incomplete.",
  Conditional: "Named in the records, but not yet part of the count.",
  Speculative: "A lead. Nothing we’ve found proves it yet.",
  Unresolved: "We’re missing records, or the ones we have point somewhere else.",
};
const percent = (x) => (x >= 0.995 ? "100%" : x >= 0.1 ? Math.round(x * 100) + "%" : x > 0 ? (x * 100).toFixed(1) + "%" : "0%");
function drawCoverage(root) {
  const c = coverage();
  const [before, after] = [SITE.display.coverageNote].flat();
  const shared = everyone.some((p) => p.ids.length > 1);
  const table = (name, heads, lines) => html`<div class="rec-scroll" tabindex="0" role="group" aria-label="${name}"><table><thead><tr>${heads.map(([h, n]) => html`<th scope="col" class="${n === 1 ? "n" : n || ""}">${h}</th>`)}</tr></thead><tbody>${lines}</tbody></table></div>`;
  root.append(
    el(html`<div class="rec-coverage"><div class="rec-text"><h2 class="heading">How much of the tree is confirmed</h2>
    <p>${before && before + " "}Of ${number(c.all)} ancestors and candidates, ${number(c.solid)} have confirmed links all the way down the tree. ${number(c.likely)} more have a path that is at least highly probable. ${number(c.leads)} are still leads.</p>
    <p class="soft">The ratings are from the family research as of ${SITE.asOf}.${after && " " + after}</p>
    <p><a class="link" href="#how/ratings">${HOW}</a></p></div>
    ${section(
      "Generations",
      html`${table(
        "Generations",
        [["Generation"], ["Supported", 1], ["Leads", 1], ["Possible", "n rec-possible"], ["Share found"]],
        c.generations.map((g) => html`<tr><th scope="row">${g.gen}</th><td class="n">${g.proven}</td><td class="n">${g.found - g.proven || ""}</td><td class="n soft rec-possible">${number(g.possible)}</td><td><span class="rec-share"><svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="6" class="none"/><rect width="${(100 * g.found) / g.possible}" height="6" class="lead"/><rect width="${(100 * g.proven) / g.possible}" height="6" class="ok"/></svg><span>${percent(g.found / g.possible)}</span></span></td></tr>`),
      )}<p class="soft small rec-under">${html`<span class="rec-key"><i class="ok"></i>Supported</span><span class="rec-key"><i class="lead"></i>Leads</span>`}</p>${shared && html`<p class="soft small">When two lines share an ancestor, that person is counted here on each of them.</p>`}`,
    )}
    ${section(
      "Families",
      table(
        "Families",
        [["Family"], ["Supported", 1], ["Leads", 1], ["Furthest supported line reaches"]],
        c.branches.map((b, i) => html`<tr><th scope="row"><a class="rec-family f${(i % 4) + 1}" href="#branch/${b.id}"><span class="swatch"></span><span class="link">${branchLabel(b.name)}</span></a></th><td class="n">${b.proven}</td><td class="n">${b.leads || ""}</td><td>${b.deep && html`${personLink(b.deep, P[b.deep].short)} <span class="soft small">${plural(genOf(b.deep), "generation")} back</span>`}</td></tr>`),
      ),
    )}
    ${section(
      "How sure each link is",
      html`<p class="soft">Each person’s link to their child is rated on its own, so a confirmed link can sit further back than one we’re not sure about.</p>${table(
        "How sure each link is",
        [["Rating"], ["Links", 1], ["What it means"]],
        c.strengths.map(([status, ids]) => html`<tr><th scope="row"><span class="rec-line ${lineStyle(P[ids[0]])}"></span>${status}</th><td class="n">${ids.length}</td><td class="soft">${MEANS[status] || ""}</td></tr>`),
      )}`,
    )}</div>`),
  );
}

// ---------- Downloads
const TYPES = { GED: "GEDCOM", MD: "Text", TXT: "Text", XLSX: "Excel" };
function drawFiles(root) {
  const groups = [...new Set(research.files.map((f) => f.group))];
  const link = (f, [label, file]) => {
    const size = fileSize(research.bytes[file]);
    const type = TYPES[label.toUpperCase()] || label;
    const opens = /\.pdf$/i.test(file);
    return html`<a class="btn" href="downloads/${encodeURIComponent(file)}" aria-label="${f.title}, ${type}${size && ", " + size}" ${opens ? raw('target="_blank" rel="noopener noreferrer"') : raw("download")}>${icon(opens ? "external-link" : "download")}${type}${size && html`<span class="rec-size">${size}</span>`}</a>`;
  };
  root.append(
    el(html`<div class="rec-results">${SITE.display.filesNote && html`<p class="soft rec-note">${SITE.display.filesNote}</p>`}
    ${groups.map((g) => html`<section class="rec-group"><h2>${g}</h2><ul class="rec-rows rec-files">${research.files.filter((f) => f.group === g).map((f) => html`<li><div><h3 class="name">${clear(f.title)}</h3><p class="soft">${clear(f.description)}</p></div><div class="buttons">${f.links.map((x) => link(f, x))}</div></li>`)}</ul></section>`)}</div>`),
  );
}
