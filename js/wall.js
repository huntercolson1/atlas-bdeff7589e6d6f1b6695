// The gallery wall: every scan, photograph and document lies on one open surface to drag, zoom and open.
// Only the pieces near the view are in the page. Where things are comes from the layout, how they are seen from camera.js.
/* createWall(root, { items, onOpen, saved, by, onArrange }) -> { node, go(id), filter(fn), arrange(by), leave(), end(), by, shown }
     items      what wallItems() returns
     onOpen     (item, { list, opener }): show item.image. list: every picture on the wall in its order. Without it viewer.js opens.
     saved      what leave() returned: the same arrangement, the same spot, the same zoom
     by         "time" | "family" | "place" | "kind", when nothing is saved. onArrange(by) hears of a change
     filter     fn(item) -> true to stay, or null for everything. Returns how many are left
   A piece grows into the open viewer when the viewer marks its picture with [data-picture] (or .vw-turn, as today). */
import { $, calm, clamp, el, html, icon, narrow, say, touch } from "./dom.js";
import { P, branchLabel, cutNote, familyOf, everyone, research, sizeOf, smallOf, stops, thumbOf } from "./model.js";
import { cap, curl } from "./names.js";
import { createCamera, settle, speed } from "./camera.js";
import { SITE } from "./site.js";
import { select } from "./ui.js";
import { docKey, findImage, imageUrl, openImage } from "./viewer.js";

// ---------- What hangs on the wall
const YEAR = "(1[5-9]\\d\\d|20\\d\\d)";
const DAY = `(c\\. )?(?:\\d{1,2} \\p{L}+ )?${YEAR}`;
const CENSUS = new RegExp(`\\b${YEAR} (?:U\\.? ?S\\.? )?(?:Federal )?census\\b`, "i");
const DATED = [new RegExp(`(?:^| · |(?<!\\p{L} \\d{1,2}), )${DAY}(?= · |, |$)`, "u"), new RegExp(`\\(${DAY}\\)$`, "u")];
// Only a date that stands by itself: a census names its own year, and ", 1925," or "(17 March 1958)" is nothing else.
// A year among other words may be a photographer’s or someone’s birth, so that piece stays undated.
export function dateIn(title) {
  const census = String(title || "").match(CENSUS);
  if (census) return { year: +census[1], when: census[1] };
  for (const form of DATED) {
    const m = String(title || "").match(form);
    if (m) return { year: +m[2], when: (m[1] || "") + m[2] };
  }
  return null;
}
const given = (value) => {
  const year = +(String(value || "").match(new RegExp(YEAR)) || [])[1];
  return year ? { year, when: String(value) } : null;
};
const tidy = (s) => curl(String(s || "").replaceAll(" · ", ", ").replace(/\s*—\s*/g, ", "));
// "…, frame 98" and "…, frame 99" are pages of one record.
const PAGE = /(?:,| ·)\s*(?:(?:frame|page|image|part) \d+(?:, (?:left|right))?|(?:first|second|third|next|last|left|right) page(?: detail)?|continuation|\d+[–-]\d+)$/i;
const stem = (title) => title.replace(PAGE, "");

// Places as the family’s own events name them: "Bath County" stands for "Bath County, Kentucky" when there is only one.
function gazetteer() {
  const full = new Map();
  const states = new Set();
  const names = new Set(everyone.map((p) => p.person.surname));
  const within = (a, b) => a.split(", ").every((part) => b.split(", ").includes(part));
  const learn = (part, tail) => {
    const had = full.get(part);
    if (had === undefined || (had && within(had, tail))) full.set(part, tail);
    else if (had && !within(tail, had)) full.set(part, ""); // two places of that name: neither
  };
  for (const stop of stops) {
    if (stop.state) states.add(stop.state);
    const parts = stop.place.split(", ");
    parts.slice(0, -1).forEach((part, i) => part.length > 3 && !names.has(part) && learn(part, parts.slice(i).join(", ")));
  }
  const known = [...full].filter(([, tail]) => tail);
  // "Adams" alone between two commas is Adams County
  const plainly = new Map(known.flatMap(([name, tail]) => (/ (County|Township|Parish)$/.test(name) ? [[name.replace(/ \w+$/, ""), tail]] : [])));
  const regionOf = (name) => {
    const parts = name.split(", ");
    const at = parts.findIndex((p) => /\b(County|Parish)$/.test(p));
    return parts.slice(at >= 0 ? at : parts.at(-1).length < 4 ? -2 : -1).join(", ");
  };
  const whole = (name) => new RegExp(`(?<![\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "u");
  const COUNTY = /((?:\p{Lu}[\p{L}.’'-]+ )+County)(?:, (\p{Lu}\p{L}+(?: \p{Lu}\p{L}+)?)(?=,|\.|;|$))?/u;
  return (texts, loose) => {
    for (const text of texts.filter(Boolean)) {
      const m = text.match(COUNTY);
      if (m?.[2]) return `${m[1]}, ${m[2]}`;
      let best = null;
      for (const [name, tail] of known) {
        const at = text.search(whole(name));
        if (at >= 0 && (!best || at < best.at || (at === best.at && name.length > best.name.length))) best = { at, name, tail };
      }
      if (best) return regionOf(best.tail);
      if (m) return m[1];
      const part = text.split(/, | · /).find((p) => plainly.has(p));
      if (part) return regionOf(plainly.get(part));
    }
    // Failing that, the one state or country the title or the collection names
    const found = [...states].filter((s) => loose.some((t) => t && whole(s).test(t)));
    return found.length === 1 ? found[0] : "";
  };
}
// The family of the people in it, or else of the only family whose surnames the collection or the title carries.
function familyIn(people, texts) {
  const count = new Map();
  for (const id of people) if (P[id] && familyOf(id)) count.set(familyOf(id), (count.get(familyOf(id)) || 0) + 1);
  let at = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
  for (const text of texts) {
    if (at || !text) continue;
    const found = new Set(everyone.filter((p) => p.person.surname && familyOf(p.id) && new RegExp(`(?<![\\p{L}])${p.person.surname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "u").test(text)).map((p) => familyOf(p.id)));
    if (found.size === 1) [at] = found;
  }
  return at ? branchLabel(SITE.branches[at - 1][1]) : "";
}
const KINDS = [[/census/i, "Census page"], [/passenger|manifest|aboard/i, "Ship record"], [/pension|roster|militia|casualt|verlustliste/i, "Military record"]];
const kindIn = (kind, title, other = "Picture") => (kind && kind !== "Record" ? kind : KINDS.find(([words]) => words.test(title))?.[1] || kind || other);

// Made while searching: sheets of many small frames, and rows of page headings. They stay in the archive.
const isWorking = (x) => x.working === true || /\bcontact sheet\b|\bcensus headings\b/i.test(x.title || "");

// Everything with a picture, once: documents, then the records of the archive, then pictures that belong to neither.
export function wallItems() {
  const items = [];
  const used = new Set(); // files
  for (const a of research.archive) if (isWorking(a)) for (const { file } of a.pages) used.add(file);
  for (const i of research.images) if (isWorking(i)) used.add(i.file);
  // A scan that breaks off shows nothing here. The lists have it, with a note.
  for (const i of [...research.images, ...research.gallery]) if (cutNote(i.file)) used.add(i.file);
  const placeIn = gazetteer();
  const fresh = (ids) => ids.map(findImage).filter((i) => i && !used.has(i.file) && used.add(i.file));
  const pictures = (a) => a.pages.map((p) => p.image).filter(Boolean);
  const source = (ids) => research.byId[ids?.[0]];
  function add(id, url, title, { date, kind, people = [], sources = [], group = "", pages, more = [], text = "" }) {
    const all = [...pages, ...more];
    // A line cut from a page says little on a wall. The page itself goes in front when there is one.
    const front = all.find((i) => { const [w, h] = sizeOf(i.file); return w / h < 5; }) || all[0];
    const cite = source(sources);
    const about = [title, ...pages.map((i) => i.title), ...pages.map((i) => i.caption), cite?.title, cite?.where];
    const when = date || (cite && given(cite.year)) || dateIn(title) || dateIn(cite?.title) || { year: 0, when: "" };
    items.push({
      id, url,
      image: front.id,
      file: front.file,
      thumbnail: thumbOf(front.file),
      small: smallOf(front.file),
      size: sizeOf(front.file),
      title: tidy(title),
      ...when,
      place: placeIn(about, [title, group]),
      people: [...new Set([...people, ...pages.flatMap((i) => i.people || [])])],
      family: familyIn(people.length ? people : pages.flatMap((i) => i.people || []), [group, title]),
      kind: kindIn(kind, title),
      pages: pages.length,
      images: [front.id, ...all.filter((i) => i !== front).map((i) => i.id)],
      sources,
      words: [title, when.when, kind, group, text, ...all.flatMap((i) => [i.title, i.caption]), ...sources.map((s) => research.byId[s]?.title), ...people.map((p) => P[p]?.name)].filter(Boolean).join(" "),
    });
  }
  for (const d of research.documents) {
    const pages = d.images.map(findImage).filter(Boolean);
    if (!pages.length) continue;
    for (const i of pages) used.add(i.file);
    // Other copies and details of the same source are opened with it.
    const more = fresh(research.archive.filter((a) => a.sources[0] === d.sources[0]).flatMap(pictures));
    add(`document/${docKey(d)}`, `#records/document/${docKey(d)}`, d.title, { date: given(d.year), kind: d.kind, people: d.people, sources: d.sources, pages, more, text: d.text });
  }
  const plates = research.gallery.filter((i) => !used.has(i.file) && used.add(i.file));
  const sets = new Map();
  for (const a of research.archive.filter((a) => !isWorking(a))) {
    const pages = fresh(pictures(a));
    if (!pages.length) continue;
    const key = [stem(a.title), a.branch, a.sources[0]].join("|");
    sets.has(key) ? sets.get(key).pages.push(...pages) : sets.set(key, { a, pages });
  }
  for (const { a, pages } of sets.values()) add(`item/${a.id}`, `#records/item/${a.id}`, stem(a.title), { kind: kindIn("", stem(a.title), "Other page"), sources: a.sources, group: a.branch, pages });
  const loose = [...plates, ...fresh([...research.images.map((i) => i.id), ...Object.keys(research.sizes || {})])];
  for (const i of loose) add(i.id, imageUrl(i.id), i.title, { kind: i.kind, people: i.people, sources: i.sources, group: i.group, pages: [i] });
  return items;
}

// ---------- Order: each arrangement names the group of a piece and says which group comes first
const LAST = "\uffff";
const many = (name) => (/ or /.test(name) ? name.split(" or ").map((n) => n + "s").join(" and ") : /s$/.test(name) ? name : /x$/.test(name) ? name + "es" : name + "s");
const byYear = (a, b) => (a.year || 9999) - (b.year || 9999) || a.title.localeCompare(b.title, "en", { numeric: true });
const WAYS = {
  time: {
    label: "Time",
    none: "No date",
    of(items) {
      const years = new Set(items.map((i) => i.year).filter(Boolean));
      return years.size > 8 ? (i) => (i.year ? `${Math.floor(i.year / 10) * 10}s` : "") : (i) => (i.year ? String(i.year) : "");
    },
    rank: (name) => name,
  },
  family: {
    label: "Family",
    none: "No family named",
    of: () => (i) => i.family,
    rank: (name) => String(SITE.branches.findIndex(([, n]) => branchLabel(n) === name) + 1 || 99).padStart(3, "0") + name,
  },
  place: { label: "Place", none: "No place named", of: () => (i) => i.place, rank: (name) => name.split(", ").reverse().join(", ") },
  kind: { label: "Type", none: "Other", of: () => (i) => i.kind, rank: (name, some) => (/photo|portrait|\bmap\b|drawing/i.test(name) ? "0" : /^Other/.test(name) ? "2" : "1") + String(99999 - some.length) + name, say: many }, // what there is to look at, then what there is to read
};
function grouped(items, by) {
  const way = WAYS[by];
  const of = way.of(items);
  const groups = new Map();
  for (const item of items) {
    const name = of(item) || "";
    groups.has(name) ? groups.get(name).push(item) : groups.set(name, [item]);
  }
  return [...groups]
    .map(([name, some]) => ({ name: name ? (way.say?.(name) ?? name) : way.none, rank: name ? way.rank(name, some) : LAST, items: some.sort(byYear) }))
    .sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0));
}

// ---------- Where each piece lies. One unit is one pixel at 100 percent.
const COL = 204; // a column with the air beside it
const AIR = 26;
const BAND = 38; // room above a row in which a group starts
const AREA = 164 * 164; // every piece covers about the same surface, so a wide map isn’t larger than a tall page
const TALL = 204;
function chance(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (n) => ((Math.imul(h ^ (n * 0x9e3779b9), 2654435761) >>> 0) / 2 ** 32) * 2 - 1; // -1 to 1, always the same
}
function measure(item, cols) {
  const r = item.size[0] / item.size[1];
  const span = Math.min(cols, r > 12 ? 3 : r > 4.5 ? 2 : 1);
  const most = span * COL - AIR;
  let w = span > 1 ? most : Math.min(most, Math.sqrt(AREA * r));
  if (w / r > TALL) w = TALL * r;
  return { w, h: w / r, span };
}
let ruler = null;
const widthOf = (text, font = '500 16px "STIX Two Text", Georgia, serif') => {
  ruler ??= document.createElement("canvas").getContext("2d");
  if (ruler.font !== font) ruler.font = font;
  return ruler.measureText(text).width;
};
// What takes a place in a row: one piece, or a few lines cut from pages, which are low and wide, one above the other.
function blocksOf(group, cols, { under, mix }) {
  const blocks = [];
  for (const item of group.items) {
    const box = { item, ...measure(item, cols) };
    const last = box.span > 1 && (mix ? blocks : blocks.slice(-1)).find((b) => b.span === box.span && b.h + under + box.h < TALL * 1.15);
    if (last) (last.parts.push(box), (last.h += under + box.h));
    else blocks.push({ span: box.span, h: box.h, parts: [box] });
  }
  return blocks;
}
/* near    how large the wall is seen at first
   under   room under a piece for its name
   mix     pieces of one group may change places */
function arrange(groups, cols, { near, under, mix }) {
  const spots = new Map();
  const rows = [];
  const labels = [];
  const order = [];
  let row = null;
  let col = 0;
  const line = () => ((col = 0), rows.push((row = { cells: [], band: 0, h: 0 })), row);
  // One group follows the other like words in a text, so no row is left half empty.
  groups.forEach((group, g) => {
    const blocks = blocksOf(group, cols, { under, mix });
    const words = Math.min(cols, Math.ceil((widthOf(`${group.name} ${group.items.length}`) + 16) / near / COL));
    if (!row || col + Math.max(words, blocks[0].span) > cols) line();
    row.band = BAND;
    const start = col;
    labels.push({ name: group.name, n: group.items.length, x: col * COL, row });
    for (const block of blocks) {
      if (col + block.span > cols) line();
      let up = block.h; // the names under a row stand on one line
      for (const { item, w, h, span } of block.parts) {
        const c = chance(item.id);
        const spot = { item, g, row, at: order.length, w, h, x: col * COL + (span * COL - AIR) / 2 + (span > 1 ? 0 : c(1) * 4), up: up - h / 2, tilt: c(3) * (span > 1 ? 0.2 : 1), room: span * COL - 16 };
        up -= h + under;
        row.cells.push(spot);
        spots.set(item.id, spot);
        order.push(spot);
      }
      row.h = Math.max(row.h, block.h);
      col += block.span;
    }
    // The next name on this line starts after this one ends.
    if (labels.at(-1).row === row) col = Math.max(col, start + words);
  });
  let y = 0;
  rows.forEach((r, i) => {
    r.i = i;
    r.top = y;
    y += r.band + r.h;
    for (const s of r.cells) s.y = y - s.up;
    y += under;
    r.end = y;
  });
  labels.forEach((l, i) => {
    l.y = l.row.top + l.row.band - 12;
    l.room = labels[i + 1]?.row === l.row ? labels[i + 1].x - l.x : cols * COL - l.x;
  });
  return { spots, rows, labels, order, cols, under, w: Math.max(1, cols * COL - AIR), h: Math.max(1, y - 12) };
}

// A title of at most two lines
function brief(text) {
  if (text.length <= 50) return text;
  let out = "";
  for (const part of text.split(/(?=, | \()/)) {
    if ((out + part).length > 50) break;
    out += part;
  }
  return out.length > 14 ? out : text.slice(0, text.lastIndexOf(" ", 47)).replace(/[,:;(]+$/, "") + "…";
}
const counted = (item) => (item.pages > 1 ? `${item.pages} pages` : "");
const under = (item) => [item.when, counted(item)].filter(Boolean).join(", ");
// The name under a piece. Its year follows, so the title needn’t say it too.
const bare = ({ title, when, year }) => {
  if (!when) return title;
  const said = new RegExp(`^(?:c\\. )?${year}(?: census)?$`);
  const parts = title.split(", ").filter((part) => !said.test(part));
  return cap(parts.join(", ").replace(new RegExp(`^${year} census[.,]? |(?: in|,)? \\(?(?:c\\. )?${year}\\)?$`, "g"), "")) || title;
};
// As much of it as goes on two lines together with the year
function caption(item, room, font) {
  const after = under(item) && `, ${under(item)}`;
  const fits = (text) => {
    let lines = 1;
    let line = "";
    for (const word of (text + after).split(" ")) {
      if (widthOf(word, font) > room) return false;
      const longer = line ? `${line} ${word}` : word;
      if (widthOf(longer, font) <= room) line = longer;
      else (lines++, (line = word));
    }
    return lines <= 2;
  };
  let text = bare(item);
  if (fits(text)) return text;
  const parts = text.split(/(?=, | \()/);
  while (parts.length > 1) {
    parts.pop();
    if (fits(parts.join("")) && parts.join("").length > 12) return parts.join("");
  }
  while (text.includes(" ") && !fits(text + "…")) text = text.slice(0, text.lastIndexOf(" ")).replace(/[,:;(]+$/, "");
  return text + "…";
}
const spoken = (item, title = item.title) => [title, item.when || "undated", counted(item)].filter(Boolean).join(", ");

// ---------- The wall
const CLOSEST = 6;
const GLIDE = 325; // ms: how far a flick still goes is its speed times this (camera.js)
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
// False in a browser too old for it: the Records page then shows its plain grid.
export const canHang = () => "ResizeObserver" in window && "decode" in Image.prototype && "createImageBitmap" in window && "animate" in Element.prototype && CSS.supports("translate", "1px") && CSS.supports("inset", "0");
export function createWall(root, { items, onOpen, saved, by, onArrange } = {}) {
  const byId = new Map(items.map((i) => [i.id, i]));
  let way = WAYS[saved?.by] ? saved.by : WAYS[by] ? by : new Set(items.map(WAYS.kind.of(items))).size > 1 ? "kind" : "time";
  let passes = null;
  let lay = null;
  let cam = null;
  let current = null; // the piece the Tab key reaches
  let roamed = false; // the reader has moved the wall
  let over = false;

  const node = el(html`<section class="wall" aria-label="Gallery">
    <div class="wall-stage" role="application" aria-label="Pictures. The arrow keys move from one to the next, Enter opens."><div class="wall-world"></div></div>
    <p class="wall-here" aria-hidden="true" hidden></p>
    <p class="wall-none soft" hidden>No pictures match</p>
    <div class="wall-bar noprint">
    <div class="zoom on-map noprint" role="group" aria-label="Zoom">
      <button type="button" class="btn plain only" data-zoom="out" aria-label="Zoom out" data-tip="Zoom out">${icon("minus")}</button>
      <button type="button" class="btn plain only" data-zoom="in" aria-label="Zoom in" data-tip="Zoom in">${icon("plus")}</button>
      <button type="button" class="btn plain only" data-zoom="fit" aria-label="Show everything" data-tip="Show everything">${icon("maximize")}</button>
    </div>
    <div class="wall-tools noprint"><button type="button" class="btn on-map only wall-all" data-zoom="fit" aria-label="Show everything">${icon("maximize")}</button></div>
    </div>
    <div class="wall-list vh"></div>
  </section>`);
  const stage = $(".wall-stage", node);
  const world = $(".wall-world", node);
  const here = $(".wall-here", node);
  root.append(node);

  // ---------- Shape
  const size = () => ({ w: stage.clientWidth, h: stage.clientHeight });
  const inset = () => ({ bottom: narrow.matches ? 60 : 56 });
  // How close the first look is: two or three pieces across on a phone, natural size on a laptop.
  const natural = () => {
    const { w } = size();
    return w < 620 ? (w + 24) / (2.6 * COL) : 1;
  };
  const columns = (n) => {
    const { w, h } = size();
    const least = w < 620 ? 3 : 4;
    return clamp(Math.round(Math.sqrt(n * 1.25 * (w / Math.max(200, h - 56)))), Math.min(least, n), 80);
  };
  // Under every piece there is room for two lines from the first look on.
  const LINE = () => (narrow.matches || touch.matches ? 20 : 18);
  const lines = () => 4 + 2 * LINE();
  // As many columns as show the whole wall largest on this screen
  const compose = () => {
    const near = natural();
    const how = { near, under: Math.ceil(8 + lines() / near + 14), mix: way !== "time" };
    const groups = grouped(items.filter((i) => !passes || passes(i)), way);
    const spans = groups.flatMap((g) => g.items).map((i) => measure(i, 3).span);
    const least = Math.max(1, ...new Set(spans));
    const about = columns(spans.reduce((a, b) => a + b, 0));
    let best = null;
    for (const cols of new Set([1, 0.8, 0.9, 1.12, 1.25, 1.4].map((f) => Math.max(least, Math.round(about * f))))) {
      const next = arrange(groups, cols, how);
      const k = whole(next);
      if (!best || k > best.k * 1.03) best = { k, next };
    }
    return best.next;
  };

  // ---------- Pieces in the page
  const nodes = new Map(); // id -> { spot, a, paper, level, want }
  const ghosts = new Set(); // on their way out
  let held = null; // the piece under a finger stays, or the browser would lose the touch
  let away = null; // the piece that is open in the viewer
  function mount(spot) {
    const { item } = spot;
    let n = nodes.get(item.id);
    if (!n) {
      const a = el(html`<a class="wall-piece" draggable="false" tabindex="-1" href="${imageUrl(item.image)}" data-id="${item.id}" aria-label="${spoken(item, brief(item.title))}"><span class="wall-paper"></span><span class="wall-words"><span class="wall-title"></span><span class="soft">${under(item) && `, ${under(item)}`}</span></span></a>`);
      if (item.pages > 1) a.classList.add("many");
      n = { a, paper: $(".wall-paper", a), level: -1, want: 0 };
      nodes.set(item.id, n);
      world.append(a);
    }
    n.spot = spot;
    n.a.style.cssText = `left:${(spot.x - spot.w / 2).toFixed(1)}px;top:${(spot.y - spot.h / 2).toFixed(1)}px;width:${spot.w.toFixed(1)}px;height:${spot.h.toFixed(1)}px;--tilt:${spot.tilt.toFixed(2)}deg;--room:${spot.room}px;--high:${spot.h.toFixed(1)}px`;
    n.a.tabIndex = item.id === current ? 0 : -1;
    n.a.classList.toggle("away", item.id === away);
    entitle(n);
    tip(n);
    return n;
  }
  function unmount(id) {
    nodes.get(id)?.a.remove();
    nodes.delete(id);
    waiting.delete(id);
  }
  let font = "";
  function entitle(n) {
    font ||= `400 ${getComputedStyle(node).getPropertyValue("--ts").trim() || "13px"} "Hanken Grotesk", sans-serif`;
    const text = caption(n.spot.item, n.spot.room * (back || natural()) - 2, font);
    if (n.text === text) return;
    $(".wall-title", n.a).textContent = n.text = text;
    // What is written under it comes first in what is read out, so it can also be asked for by voice.
    const seen = [text, under(n.spot.item)].filter(Boolean).join(", ");
    const { item } = n.spot;
    n.a.setAttribute("aria-label", [seen, text !== bare(item) && item.title, !item.when && "undated", counted(item)].filter(Boolean).join(", "));
  }
  const tip = (n) => (words === "none" || n.text !== bare(n.spot.item) ? (n.a.dataset.tip = [n.spot.item.title, under(n.spot.item)].filter(Boolean).join(", ")) : delete n.a.dataset.tip);

  // ---------- Pictures: from far away to close up a tiny copy, the small picture, the preview, the scan itself.
  // What counts on a phone is the memory of the unpacked pictures: about 0.1, 0.3 and 2.7 MB each, and a scan can take 100.
  const [TINY, SMALL, PREVIEW, SCAN] = [0, 1, 2, 3];
  const SHARP = Math.min(devicePixelRatio || 1, 2);
  const MANY = items.length > 150; // only then are tiny copies worth making
  const TINY_SIZE = 0.7;
  const SCANS = touch.matches ? 16e6 : 60e6; // pixels of all scans in the page together
  const tiny = new Map(); // file -> address of the tiny copy
  const waiting = new Set();
  const failed = new Map();
  let loading = 0;
  let moved = -1e4; // when the wall last moved
  const previewWidth = ([w, h]) => (w / h > 3 ? Math.min(w, (260 * w) / h) : Math.min(w, 720, (960 * w) / h));
  const smallWidth = ([w, h]) => (w / h > 3 ? Math.min(w, (130 * w) / h) : Math.min(w, 240, (320 * w) / h));
  function level(spot, calmly) {
    const px = spot.w * cam.get().k * SHARP;
    const near = previewWidth(spot.item.size);
    if (calmly && px > near * 1.2 && spot.item.size[0] > near * 1.2 && inView(spot) && affords(spot)) return SCAN;
    if (px > smallWidth(spot.item.size) * 1.15) return PREVIEW;
    return MANY && px < spot.w * TINY_SIZE * 1.15 ? TINY : SMALL;
  }
  // The scans nearest to the middle come first, as many as there is room for.
  function affords(spot) {
    const c = cam.get();
    const { w, h } = size();
    const far = (s) => Math.hypot(s.x * c.k + c.x - w / 2, s.y * c.k + c.y - h / 2);
    let room = SCANS - spot.item.size[0] * spot.item.size[1];
    for (const { spot: s } of nodes.values()) if (s !== spot && inView(s) && far(s) < far(spot)) room -= s.item.size[0] * s.item.size[1];
    return room >= 0;
  }
  function feed(calmly) {
    for (const [id, n] of nodes) {
      const want = level(n.spot, calmly);
      if (n.busy) continue; // it asks again when it has arrived
      if (n.level < 0 || want > n.level || (calmly && want < n.level)) {
        if (n.level === SCAN) (n.paper.querySelector(".close")?.remove(), (n.level = PREVIEW));
        if (want === n.level) continue;
        n.want = want;
        waiting.add(id);
      }
    }
    pump();
  }
  function pump() {
    // One at a time while the wall moves: smoothness first, pictures as soon as it slows down
    const most = performance.now() - moved < 120 ? 1 : touch.matches ? 4 : 6;
    while (loading < most && waiting.size) {
      const c = cam.get();
      const { w, h } = size();
      const [mx, my] = [(w / 2 - c.x) / c.k, (h / 2 - c.y) / c.k];
      let next = null;
      let best = Infinity;
      for (const id of waiting) {
        const n = nodes.get(id);
        if (!n) {
          waiting.delete(id);
          continue;
        }
        const d = Math.hypot(n.spot.x - mx, n.spot.y - my) + (n.want === SCAN ? 1e6 : 0);
        if (d < best) [best, next] = [d, id];
      }
      if (!next) return;
      waiting.delete(next);
      loading++;
      const n = nodes.get(next);
      n.busy = true;
      load(n).finally(() => {
        loading--;
        n.busy = false;
        if (over) return;
        // One that failed waits for its next try in load(). Asked for at once it fails at once, and that never ends.
        if (!n.missed && nodes.get(next) === n && level(n.spot, false) > Math.max(n.level, 0)) ((n.want = level(n.spot, false)), waiting.add(next));
        pump();
      });
    }
  }
  async function picture(src) {
    const img = new Image();
    img.alt = "";
    img.draggable = false;
    img.src = src;
    await img.decode();
    return img;
  }
  // Made small away from the main thread, so that a flick across the wall stays smooth.
  async function shrink({ small, file }, w, h) {
    const image = await createImageBitmap(await (await fetch(small)).blob(), { resizeWidth: Math.max(1, Math.round(w * TINY_SIZE)), resizeHeight: Math.max(1, Math.round(h * TINY_SIZE)), resizeQuality: "medium" });
    const sheet = document.createElement("canvas");
    [sheet.width, sheet.height] = [image.width, image.height];
    const pen = sheet.getContext("2d", { alpha: false });
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, image.width, image.height);
    pen.drawImage(image, 0, 0);
    image.close();
    const blob = await new Promise((done) => sheet.toBlob(done, "image/jpeg", 0.82));
    sheet.width = sheet.height = 0;
    if (blob && !over && !tiny.has(file)) tiny.set(file, URL.createObjectURL(blob));
  }
  async function load(n) {
    const { item, w, h } = n.spot;
    const want = n.want;
    n.missed = false;
    try {
      if (want === SCAN) {
        if (n.level < PREVIEW) show(n, await picture(item.thumbnail), PREVIEW);
        const scan = await picture(item.file);
        // By now the reader may have moved on. Then it is not worth its memory.
        return level(n.spot, true) === SCAN && show(n, scan, SCAN);
      }
      if (want === PREVIEW) return show(n, await picture(item.thumbnail), PREVIEW);
      if (want === TINY && !tiny.has(item.file)) await shrink(item, w, h).catch(() => {});
      const src = want === TINY && tiny.get(item.file);
      show(n, await picture(src || item.small).catch(() => picture(item.thumbnail)), src ? TINY : SMALL);
    } catch {
      // Try once more later. The paper stays, and opening it still works.
      n.missed = true;
      const times = (failed.get(item.id) || 0) + 1;
      failed.set(item.id, times);
      if (times < 3) setTimeout(() => !over && nodes.get(item.id) === n && (waiting.add(item.id), pump()), 1500 * times);
    }
  }
  function show(n, img, at) {
    if (over || nodes.get(n.spot.item.id) !== n) return;
    img.className = at === SCAN ? "close" : "";
    if (at === SCAN) {
      n.paper.querySelector(".close")?.remove();
      n.paper.append(img);
    } else {
      const old = [...n.paper.children];
      // It fades in only at rest and close by. Safari gives every fading picture a layer of its own, and hundreds of them stop it for seconds.
      if (!old.length && performance.now() - moved > 250 && !node.classList.contains("far")) img.className = "first";
      n.paper.append(img);
      for (const x of old) x.remove();
    }
    n.level = at;
  }

  // ---------- What is near
  const inView = (s, more = 0, c = cam.get()) => {
    const { x, y, k } = c;
    const { w, h } = size();
    return (s.x + s.w / 2) * k + x > -more && (s.x - s.w / 2) * k + x < w + more && (s.y + s.h / 2) * k + y > -more && (s.y - s.h / 2) * k + y < h + more;
  };
  let swept = null;
  let later = 0;
  function sweep(force) {
    if (!lay || !cam) return;
    const c = cam.get();
    const { w, h } = size();
    if (!force && swept && Math.abs(c.k / swept.k - 1) < 0.12 && Math.abs(c.x - swept.x) < w * 0.15 && Math.abs(c.y - swept.y) < h * 0.15) return;
    swept = c;
    const pad = 0.35;
    const [x0, x1] = [(-c.x - w * pad) / c.k, (w + w * pad - c.x) / c.k];
    const [y0, y1] = [(-c.y - h * pad) / c.k, (h + h * pad - c.y) / c.k];
    const keep = new Set([current, held, away].filter((id) => lay.spots.has(id)));
    const fresh = [];
    let i = rowAt(y0);
    for (; i < lay.rows.length && lay.rows[i].top < y1; i++)
      for (const s of lay.rows[i].cells)
        if (s.x + s.w / 2 > x0 && s.x - s.w / 2 < x1) {
          keep.add(s.item.id);
          if (!nodes.has(s.item.id)) fresh.push(s);
        }
    for (const id of nodes.keys()) if (!keep.has(id) && !ghosts.has(id)) unmount(id);
    for (const id of keep) if (!nodes.has(id) && !fresh.some((s) => s.item.id === id)) fresh.unshift(lay.spots.get(id));
    const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
    if (fresh.length > 60) fresh.sort((a, b) => Math.hypot(a.x - mx, a.y - my) - Math.hypot(b.x - mx, b.y - my));
    for (const s of fresh.slice(0, 60)) mount(s);
    cancelAnimationFrame(later);
    if (fresh.length > 60) later = requestAnimationFrame(() => sweep(true));
    feed(false);
    where();
  }
  // The first row that ends below y
  function rowAt(y) {
    let [a, b] = [0, lay.rows.length];
    while (a < b) {
      const m = (a + b) >> 1;
      lay.rows[m].end > y ? (b = m) : (a = m + 1);
    }
    return a;
  }

  // ---------- Words: the names of the groups, and which one this is when its name is out of sight
  let words = "";
  let back = 0;
  const marks = [];
  function paintLabels() {
    for (const m of marks) m.remove();
    marks.length = 0;
    for (const l of lay.labels) {
      const m = el(html`<p class="wall-label" aria-hidden="true" style="left:${l.x}px;top:${l.y}px">${l.name} <span>${l.n.toLocaleString("en-US")}</span></p>`);
      l.wide = widthOf(`${l.name} ${l.n}`) + 16;
      marks.push(m);
    }
    world.prepend(...marks);
  }
  function scale(k) {
    back = k;
    node.style.setProperty("--back", (1 / k).toFixed(4));
    const next = lay && (lay.under - 8) * k >= lines() ? "all" : "none";
    if (next !== words) {
      node.dataset.words = words = next;
      for (const n of nodes.values()) tip(n);
    }
    // A name that would run into the next one, or into the row above, waits until there is room.
    const gap = ((lay?.under || 0) + BAND - 12) * k;
    node.classList.toggle("far", gap < 20);
    lay?.labels.forEach((l, i) => (marks[i].hidden = l.wide > l.room * k || gap < 13));
  }
  function where() {
    const c = cam.get();
    const y = -c.y / c.k;
    const first = lay.rows[rowAt(y + lay.under + 20 / c.k)]?.cells.find((s) => (s.x + s.w / 2) * c.k + c.x > 40);
    const l = first && lay.labels[first.g];
    const out = l && lay.labels.length > 1 && (l.y * c.k + c.y < 14 || l.x * c.k + c.x < -8);
    here.hidden = !out;
    if (out) here.textContent = l.name;
  }

  // ---------- Camera
  let quiet = 0;
  let named = 0; // the zoom the names were fitted for
  const hands = new Set(); // fingers on the wall, or the mouse
  let several = false;
  let trail = []; // where the hand was, by the clock of its events: Safari can deliver several at once
  let flung = false; // a hand has moved the wall, and it has not come to rest yet
  function paint(c) {
    world.style.transform = `translate(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px) scale(${c.k.toFixed(5)})`;
    if (Math.abs(c.k / back - 1) > 0.02 || !back) scale(c.k);
    if (!cam) return;
    moved = performance.now();
    sweep(false);
    clearTimeout(quiet);
    quiet = setTimeout(rested, 180);
  }
  // Rows end where they end, so a flick can be on its way past the edge or to a place without pictures. Where it will end is
  // known from its speed. Then it goes straight to the edge or the nearest picture, no slower and no faster than the hand did.
  const empty = (c) => lay.order.length && !lay.order.some((s) => inView(s, -24, c));
  const within = (c) => settle(c, bounds(), { ...size(), inset: inset() });
  const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function released(now) {
    const v = speed(trail, now); // as the camera reckons it
    const fast = Math.hypot(v.x, v.y);
    if (fast < 0.08 || calm.matches) return; // the camera comes to rest by itself
    const c = cam.get();
    const end = { k: c.k, x: c.x + v.x * GLIDE, y: c.y + v.y * GLIDE };
    let to = within(end);
    if (empty(to)) to = within(beside(middle(to), to));
    else if (apart(to, end) < 1) return;
    cam.moveTo(to, { time: clamp((4 * apart(to, c)) / fast, 260, 1100) });
  }
  function landed() {
    if (!flung || over || !cam || !lay || apart(cam.get(), within(cam.get())) > 0.5) return; // the camera is about to go back to the edge
    flung = false;
    if (empty()) bring(middle());
  }
  function rested() {
    if (over || !cam || !lay) return;
    if (cam.get().k !== back) scale(cam.get().k);
    // Closer up there is room for more of a long name.
    if (words === "all" && named !== back) for (const n of nodes.values()) (entitle(n), tip(n));
    named = back;
    if (empty()) return bring(middle());
    sweep(true);
    feed(true);
    // The Tab key reaches the wall where the reader is looking.
    if (!stage.contains(document.activeElement) && !away) {
      const now = lay.spots.get(current);
      if (!now || !inView(now)) reach(middle()?.item.id);
    }
  }
  function reach(id) {
    if (!id || id === current) return;
    const was = nodes.get(current);
    if (was) was.a.tabIndex = -1;
    current = id;
    mount(lay.spots.get(id)).a.tabIndex = 0;
  }
  // The piece nearest to the middle of the view
  function middle(c = cam.get()) {
    const { w, h } = size();
    const [x, y] = [(w / 2 - c.x) / c.k, ((h - 56) / 2 - c.y) / c.k];
    let best = null;
    let least = Infinity;
    for (const s of lay.order) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < least) [least, best] = [d, s];
    }
    return best;
  }
  const whole = (of = lay) => {
    const { w, h } = size();
    return Math.min((w - 48) / of.w, (h - inset().bottom - 48) / of.h);
  };
  const fit = (options) => cam.show([0, 0, lay.w, lay.h], { pad: 24, most: 1.25, ...options });
  function opening(options = { animate: false }) {
    roamed = false;
    const k = natural();
    if (whole() >= k * 0.8) return fit(options);
    const wide = lay.w * k;
    const left = size().w < 620 ? 16 : 24;
    cam.moveTo({ k, x: wide < size().w - 2 * left ? (size().w - wide) / 2 : left, y: 12 }, options);
  }
  // Move only as far as needed to see a whole piece with its words.
  function beside(s, c = cam.get()) {
    const { w, h } = size();
    const m = 20;
    const [l, r] = [(s.x - s.w / 2) * c.k + c.x, (s.x + s.w / 2) * c.k + c.x];
    const [t, b] = [(s.y - s.h / 2) * c.k + c.y, (s.y + s.h / 2) * c.k + c.y + 64];
    let [dx, dy] = [0, 0];
    if (r > w - m) dx = w - m - r;
    if (l + dx < m) dx = m - l;
    if (b > h - inset().bottom) dy = h - inset().bottom - b;
    if (t + dy < m) dy = m - t;
    return { ...c, x: c.x + dx, y: c.y + dy };
  }
  function bring(s, options) {
    const c = cam.get();
    const to = beside(s, c);
    if (to.x !== c.x || to.y !== c.y) cam.moveTo(to, options);
  }

  // ---------- A new order: everything glides from where it was on the screen
  function relay({ animate = true, start = !roamed } = {}) {
    const old = lay;
    const c0 = cam.get();
    const { w, h } = size();
    const was = new Map(old ? old.order.map((s) => [s.item.id, { x: s.x * c0.k + c0.x, y: s.y * c0.k + c0.y, w: s.w * c0.k }]) : []);
    const seen = new Set([...nodes].filter(([, n]) => inView(n.spot, 60)).map(([id]) => id));
    const anchor = old?.order.length ? lay.spots.get(stage.contains(document.activeElement) && inView(lay.spots.get(current)) ? current : middle().item.id) : null;
    lay = compose();
    node.classList.toggle("empty", !lay.order.length);
    $(".wall-none", node).hidden = !!lay.order.length;
    if (!lay.spots.has(current)) {
      nodes.get(current)?.a.setAttribute("tabindex", "-1");
      current = null;
    }
    paintLabels();
    swept = null;
    const leaving = [];
    for (const [id, n] of nodes)
      if (!lay.spots.has(id)) (seen.has(id) && leaving.push(n), nodes.delete(id), waiting.delete(id), seen.has(id) || n.a.remove());
      else mount(lay.spots.get(id));
    back = 0;
    if (lay.order.length) {
      const stay = !start && anchor && lay.spots.get(anchor.item.id);
      if (stay) cam.moveTo({ k: c0.k, x: was.get(anchor.item.id).x - stay.x * c0.k, y: was.get(anchor.item.id).y - stay.y * c0.k }, { animate: false });
      else opening();
      for (const id of seen) if (lay.spots.has(id)) ghosts.add(id);
      sweep(true);
    }
    reach(current || lay.order[0]?.item.id);
    list();
    const c = cam.get();
    const calmly = !animate || calm.matches || !old;
    for (const n of leaving) {
      if (calmly) n.a.remove();
      else {
        // Its place on the screen stays while the wall under it changes.
        const p = was.get(n.spot.item.id);
        n.a.style.left = (p.x - c.x) / c.k - n.spot.w / 2 + "px";
        n.a.style.top = (p.y - c.y) / c.k - n.spot.h / 2 + "px";
        n.a.style.pointerEvents = "none";
        n.a.animate([{ opacity: 1, scale: c0.k / c.k }, { opacity: 0, scale: (c0.k / c.k) * 0.9 }], { duration: 160, easing: "ease-out", fill: "forwards" }).finished.finally(() => n.a.remove());
      }
    }
    if (calmly) return done();
    const reachOut = Math.hypot(w, h) * 0.6;
    const flights = [];
    for (const [id, n] of nodes) {
      const s = n.spot;
      const from = was.get(id);
      const now = { x: s.x * c.k + c.x, y: s.y * c.k + c.y };
      if (!seen.has(id) && !inView(s, 40)) continue;
      if (!from) {
        flights.push(n.a.animate([{ opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1 }], { duration: 240, delay: 120, easing: EASE, fill: "backwards" }));
        continue;
      }
      let [dx, dy] = [from.x - now.x, from.y - now.y];
      const far = Math.hypot(dx, dy);
      const long = far > reachOut;
      if (long) [dx, dy] = [(dx / far) * reachOut, (dy / far) * reachOut];
      const start0 = { translate: `${dx / c.k}px ${dy / c.k}px`, scale: from.w / (s.w * c.k), opacity: seen.has(id) ? 1 : 0 };
      const end = { translate: "0px 0px", scale: 1, opacity: 1 };
      if (seen.has(id) && !inView(s, 40)) {
        // It goes out of sight: towards its new place, but no further than the edge needs.
        const step = far > reachOut ? reachOut / far : 1;
        const [ox, oy] = [from.x - now.x, from.y - now.y];
        flights.push(n.a.animate([{ translate: `${ox / c.k}px ${oy / c.k}px`, scale: start0.scale, opacity: 1 }, { translate: `${(ox * (1 - step)) / c.k}px ${(oy * (1 - step)) / c.k}px`, scale: 1, opacity: 0 }], { duration: 420, easing: EASE }));
      } else flights.push(n.a.animate([start0, end], { duration: 480, easing: EASE }));
    }
    Promise.allSettled(flights.map((f) => f.finished)).then(done);
  }
  function done() {
    ghosts.clear();
    if (!over) rested();
  }

  // The same pieces as plain words, for a screen reader
  let listing = 0;
  function list() {
    clearTimeout(listing);
    listing = setTimeout(() => {
      const box = $(".wall-list", node);
      box.innerHTML = String(html`${lay.labels.map((l, g) => html`<h2>${l.name}</h2><ul>${lay.order.filter((s) => s.g === g).map(({ item }) => html`<li><a href="${imageUrl(item.image)}" tabindex="-1" data-id="${item.id}">${spoken(item)}</a></li>`)}</ul>`)}`);
    }, 120);
  }

  // ---------- Opening, and the way back
  const target = () => $("dialog[open] [data-picture], dialog[open] .vw-turn");
  const frames = (n) => new Promise((ok) => (n ? requestAnimationFrame(() => ok(frames(n - 1))) : ok()));
  const boxOf = (s) => {
    const { x, y, k } = cam.get();
    const r = stage.getBoundingClientRect();
    return { x: r.left + s.x * k + x, y: r.top + s.y * k + y, w: s.w * k, h: s.h * k, tilt: s.tilt };
  };
  function fly(src, better, from, to, parent, time) {
    const card = el(html`<div class="wall-fly" aria-hidden="true"><img src="${src}" alt=""></div>`);
    if (better) picture(better).then((img) => card.append(img), () => {});
    card.style.cssText = `left:${to.x - to.w / 2}px;top:${to.y - to.h / 2}px;width:${to.w}px;height:${to.h}px`;
    parent.append(card);
    const pose = (b) => `translate(${b.x - to.x}px, ${b.y - to.y}px) rotate(${b.tilt || 0}deg) scale(${b.w / to.w}, ${b.h / to.h})`;
    const move = card.animate([{ transform: pose(from) }, { transform: pose(to) }], { duration: time, easing: EASE, fill: "both" });
    return { card, finished: move.finished.catch(() => {}) };
  }
  const setAway = (id) => {
    nodes.get(away)?.a.classList.remove("away");
    away = id;
    nodes.get(id)?.a.classList.add("away");
  };
  async function open(item, opener) {
    const spot = lay.spots.get(item.id);
    const n = nodes.get(item.id);
    const from = n && spot && inView(spot) && !calm.matches ? boxOf(spot) : null;
    const src = n?.paper.querySelector("img")?.src;
    const all = lay.order.flatMap((s) => s.item.images);
    if (spot) reach(item.id);
    if (onOpen) onOpen(item, { list: all, opener });
    else openImage(item.image, all, { opener });
    let frame = null;
    for (let i = 0; i < 20 && !frame?.getBoundingClientRect().width; i++) (await frames(1), (frame = target()));
    if (!frame || over) return;
    const dialog = frame.closest("dialog");
    follow(dialog);
    if (!from || !src) return;
    const r = frame.getBoundingClientRect();
    dialog.classList.add("wall-growing");
    const { card, finished } = fly(src, item.thumbnail, from, { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }, dialog, 320);
    await finished;
    dialog.classList.remove("wall-growing");
    if (dialog.isConnected && dialog.open) setAway(item.id);
    card.remove();
  }
  let unfollow = null;
  // Wherever the reader has paged to, that picture returns to its own place if the place is on the screen.
  function follow(dialog) {
    unfollow?.();
    let last = null;
    const look = () => {
      const frame = target();
      const r = frame?.getBoundingClientRect();
      if (r?.width) last = { src: $("img", frame)?.src, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    };
    const gone = new MutationObserver(() => {
      if (dialog.isConnected) return;
      unfollow();
      land(last);
    });
    // The address changes before the viewer closes: the last moment at which the picture can be measured.
    addEventListener("popstate", look, true);
    gone.observe(dialog.parentNode, { childList: true });
    unfollow = () => {
      unfollow = null;
      removeEventListener("popstate", look, true);
      gone.disconnect();
    };
  }
  async function land(last) {
    const file = last?.src && new URL(last.src).pathname;
    const spot = file && lay.order.find((s) => s.item.images.some((id) => file.endsWith("/" + thumbOf(findImage(id).file))));
    if (!spot || calm.matches || !node.isConnected || !inView(spot)) return setAway(null);
    mount(spot);
    setAway(spot.item.id);
    const { card, finished } = fly(last.src, null, last, boxOf(spot), document.body, 300);
    await finished;
    setAway(null);
    card.remove();
  }

  // ---------- Hands
  const bounds = () => (lay ? [-40, -40, lay.w + 40, lay.h + 40] : [0, 0, 1, 1]);
  cam = createCamera(stage, {
    bounds,
    limits: () => (lay ? [Math.min(natural() * 0.8, whole()), CLOSEST] : [0.01, CLOSEST]),
    inset,
    wheel: "pan",
    onMove: paint,
    onGrab: () => (roamed = flung = true),
    onRest: landed,
  });
  stage.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    if (e.isPrimary) hands.clear();
    hands.add(e.pointerId);
    several = hands.size > 1;
    trail = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }];
    held = e.target.closest(".wall-piece")?.dataset.id || null;
  });
  stage.addEventListener("pointermove", (e) => {
    if (!hands.has(e.pointerId)) return;
    trail.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    if (trail.length > 24) trail.shift();
  });
  const letGo = (e) => {
    held = null;
    if (!hands.delete(e.pointerId) || hands.size) return;
    if (flung && !several && e.type === "pointerup") released(e.timeStamp); // the last finger of a pinch is not a flick
  };
  addEventListener("pointerup", letGo);
  addEventListener("pointercancel", letGo);
  stage.addEventListener("dragstart", (e) => e.preventDefault());
  node.addEventListener("click", (e) => {
    const zoom = e.target.closest("[data-zoom]")?.dataset.zoom;
    if (zoom) {
      roamed = zoom !== "fit";
      return zoom === "fit" ? fit() : cam.zoomBy(zoom === "in" ? 1.4 : 1 / 1.4);
    }
    const a = e.target.closest("a[data-id]");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    e.preventDefault();
    const item = byId.get(a.dataset.id);
    const spot = lay.spots.get(item.id);
    // Too small for a finger to have meant this one: come closer first.
    if (e.detail && touch.matches && spot && stage.contains(a) && Math.max(spot.w, spot.h) * cam.get().k < 44) {
      const r = stage.getBoundingClientRect();
      roamed = true;
      return cam.zoomBy(natural() / cam.get().k, e.clientX - r.left, e.clientY - r.top);
    }
    open(item, a);
  });
  // Focus also comes back by itself, when a picture closes or the window returns, and Safari shows a ring then too.
  // The wall moves only for a key that was pressed to get here.
  let keyed = false;
  const byKey = (e) => {
    if (!["Tab", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
    keyed = true;
    setTimeout(() => (keyed = false));
  };
  addEventListener("keydown", byKey, true);
  stage.addEventListener("focusin", (e) => {
    const id = e.target.closest?.(".wall-piece")?.dataset.id;
    if (!id) return;
    reach(id);
    if (keyed && !away) bring(lay.spots.get(id));
  });
  let aim = null; // the column the up and down keys keep to
  function step(key) {
    const now = lay.spots.get(current);
    if (!now) return null;
    if (key === "ArrowLeft") return lay.order[now.at - 1];
    if (key === "ArrowRight") return lay.order[now.at + 1];
    if (key === "Home") return lay.order[0];
    if (key === "End") return lay.order.at(-1);
    aim ??= now.x;
    const row = lay.rows[now.row.i + (key === "ArrowUp" ? -1 : 1)];
    return row?.cells.reduce((a, b) => (Math.abs(b.x - aim) < Math.abs(a.x - aim) ? b : a));
  }
  const keys = (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, dialog, .pop") || !node.isConnected || !node.offsetWidth || document.querySelector("dialog[open]")) return;
    if (e.key === "+" || e.key === "=") return (roamed = true), cam.zoomBy(1.4);
    if (e.key === "-") return (roamed = true), cam.zoomBy(1 / 1.4);
    if (e.key === "0") return fit();
    const inside = stage.contains(document.activeElement);
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
    if (!inside && !(document.activeElement === document.body || document.activeElement?.matches("h1, main"))) return;
    e.preventDefault();
    const to = inside ? step(e.key) : lay.spots.get(current);
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") aim = null;
    if (!to) return;
    roamed = true;
    reach(to.item.id);
    nodes.get(to.item.id).a.focus({ preventScroll: true, focusVisible: true });
  };
  document.addEventListener("keydown", keys);

  // ---------- Arranging
  const ways = Object.keys(WAYS).filter((k) => k === "time" || new Set(items.map(WAYS[k].of(items))).size > 1);
  if (!ways.includes(way)) way = ways[0];
  const chooser = select({ label: "Arrange by", options: ways.map((value) => ({ value, label: WAYS[value].label })), value: way, searchable: false, onChange: (v) => rearrange(v) });
  chooser.classList.add("on-map");
  if (ways.length > 1) $(".wall-tools", node).append(chooser);
  function rearrange(next, { quiet: silent } = {}) {
    if (!ways.includes(next) || next === way) return;
    way = chooser.value = next;
    relay();
    say(`Arranged by ${WAYS[next].label.toLowerCase()}`);
    if (!silent) onArrange?.(next);
  }

  // ---------- Paper: a plain grid of the pictures shown, with their titles, on as many sheets as it takes
  const PAPER = { w: 968, h: 576, cols: 6, rows: 3 }; // the room js/print.js gives a drawing under a title
  const ready = new Map(); // file -> its loaded preview
  async function readyForPaper() {
    const left = lay.order.map((s) => s.item).filter((i) => !ready.has(i.file));
    const work = async () => {
      for (let i; (i = left.pop()); ) await picture(i.thumbnail).then((img) => ready.set(i.file, img), () => {});
    };
    await Promise.all(Array.from({ length: 6 }, work));
  }
  let cells = []; // the sheets of this printing
  const onPaper = (item) => {
    const [w, h] = item.size;
    const k = Math.min(150 / w, 138 / h);
    const cell = el(html`<li><span class="wall-print-paper" style="width:${(w * k).toFixed(1)}px;height:${(h * k).toFixed(1)}px"></span><b>${brief(item.title)}</b> <span>${[under(item), way !== "time" && WAYS[way].of(items)(item)].filter(Boolean).join(", ")}</span></li>`);
    cells.push([cell, item]);
    return cell;
  };
  const onPrint = (e) => {
    if (!node.isConnected || !lay?.order.length) return;
    cells = [];
    const all = lay.order.map((s) => s.item);
    for (let i = 0; i < all.length; i += PAPER.cols * PAPER.rows) {
      const figure = el(html`<ul class="wall-print"></ul>`);
      figure.append(...all.slice(i, i + PAPER.cols * PAPER.rows).map(onPaper));
      e.detail.sheets.push({ title: "Gallery", sub: `${all.length.toLocaleString("en-US")} ${all.length === 1 ? "picture" : "pictures"}, by ${WAYS[way].label.toLowerCase()}`, figure, box: [0, 0, PAPER.w, PAPER.h] });
    }
  };
  // A picture loses its content on the way from one document to another, so it is put in once print.js has the sheets in the page:
  // this listener is younger than the one there and runs after it. One that has not come in time leaves its title alone.
  const hang = () => {
    for (const [cell, item] of cells) {
      const img = ready.get(item.file) || nodes.get(item.id)?.paper.querySelector("img")?.cloneNode();
      if (img) img.removeAttribute("class");
      img ? cell.firstChild.append(img) : cell.classList.add("none");
    }
  };
  // Printing cannot wait once it has begun. Whoever is about to print asks first, see printPage in js/ui.js.
  const beforePrint = (e) => node.isConnected && lay && e.detail.wait.push(readyForPaper());
  const printed = () => (ready.clear(), (cells = []));
  document.addEventListener("printout", onPrint);
  document.addEventListener("printsoon", beforePrint);
  addEventListener("beforeprint", hang);
  addEventListener("afterprint", printed);

  // ---------- Size
  let wide = 0;
  const shaped = () => {
    const { w, h } = size();
    if (!w || !h) return;
    const first = !lay;
    if (!first && w === wide) return;
    wide = w;
    if (first) return begin();
    // After a turn of the phone the same piece is in the middle.
    requestAnimationFrame(() => over || relay({ animate: false }));
  };
  function begin() {
    relay({ animate: false, start: true });
    comeBack();
  }
  let settled = false; // the first search or filter belongs to the page the reader comes back to
  function comeBack() {
    const spot = lay.spots.get(saved?.at?.id);
    if (!spot) return;
    const { w, h } = size();
    roamed = !!saved.roamed;
    if (roamed) cam.moveTo({ k: saved.at.k, x: w / 2 + saved.at.x - spot.x * saved.at.k, y: h / 2 + saved.at.y - spot.y * saved.at.k }, { animate: false });
    if (lay.spots.has(saved.focus)) reach(saved.focus);
  }
  const watch = new ResizeObserver(shaped);
  watch.observe(stage);
  shaped();

  return {
    node,
    get by() {
      return way;
    },
    get shown() {
      return lay ? lay.order.map((s) => s.item) : [];
    },
    // Bring a piece to the middle and give it the focus. id: of the piece or of any picture in it.
    go(id) {
      const item = byId.get(id) || items.find((i) => i.images.includes(id) || i.file === id);
      const spot = item && lay?.spots.get(item.id);
      if (!spot) return false;
      const { w, h } = size();
      const k = Math.max(cam.get().k, natural());
      roamed = true;
      reach(item.id);
      cam.moveTo({ k, x: w / 2 - spot.x * k, y: (h - inset().bottom) / 2 - spot.y * k });
      nodes.get(item.id)?.a.focus({ preventScroll: true });
      return true;
    },
    filter(fn) {
      passes = fn || null;
      if (!lay) return items.filter((i) => !passes || passes(i)).length;
      const before = lay.order.map((s) => s.item.id).sort().join();
      const next = items.filter((i) => !passes || passes(i)).map((i) => i.id).sort().join();
      // The start is where results are looked for. The spot is kept only when hardly anything changes.
      if (before !== next) (relay({ start: true, animate: settled }), settled || comeBack());
      settled = true;
      return lay.order.length;
    },
    arrange: (next) => rearrange(next, { quiet: true }),
    leave() {
      if (!lay?.order.length) return { by: way };
      const c = cam.get();
      const { w, h } = size();
      const s = middle();
      return { by: way, roamed, focus: current, at: { id: s.item.id, k: c.k, x: s.x * c.k + c.x - w / 2, y: s.y * c.k + c.y - h / 2 } };
    },
    end() {
      over = true;
      unfollow?.();
      cam.end();
      watch.disconnect();
      clearTimeout(quiet);
      clearTimeout(listing);
      cancelAnimationFrame(later);
      document.removeEventListener("keydown", keys);
      document.removeEventListener("printout", onPrint);
      document.removeEventListener("printsoon", beforePrint);
      removeEventListener("beforeprint", hang);
      removeEventListener("afterprint", printed);
      removeEventListener("keydown", byKey, true);
      removeEventListener("pointerup", letGo);
      removeEventListener("pointercancel", letGo);
      for (const url of tiny.values()) URL.revokeObjectURL(url);
      node.remove();
    },
  };
}
