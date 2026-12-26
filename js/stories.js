// Stories: a list with one picture each, and a page to read one.
/* #stories            all of them                ?family=1 keeps one family, as everywhere
   #stories/N          one story, numbered as in the data */
import { artFor, drawIn, quietArt } from "./art.js";
import { $, el, html, icon } from "./dom.js";
import { P, datesOf, familyOf, isStrong, loadResearch, research, sizeOf, stops, stories, thumbOf, loadTexts, texts } from "./model.js";
import { bare, cap, curl, placeName, plain, plural, was, words } from "./names.js";
import { linker } from "./people.js";
import { backLink, onParams, params, setParams } from "./router.js";
import { SITE } from "./site.js";
import { empty, printPage, sourceFold, sourceList, awaiting, lost } from "./ui.js";
import { findImage, imageUrl, isRibbon } from "./viewer.js";

export const cast = (s) => [...new Map(s.people.filter((id) => P[id]).map((id) => [P[id].person, P[id]])).values()];
// The families a story belongs to, the closest first: the one the data names, then the ones its people come from.
const known = new Map();
export function familiesOf(s) {
  if (known.has(s)) return known.get(s);
  const count = new Map();
  for (const p of cast(s)) if (familyOf(p.id)) count.set(familyOf(p.id), (count.get(familyOf(p.id)) || 0) + 1);
  const named = SITE.branches.findIndex(([, name]) => name === s.branch) + 1;
  const list = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([f]) => f);
  known.set(s, named ? [named, ...list.filter((f) => f !== named)] : list);
  return known.get(s);
}
const whenOf = (s) => curl(s.when).replace(/\bPresent\b/, "present");
const firstYear = (s) => +(String(s.when).match(/\d{4}/) || [9999])[0];
// The story the data puts first, then from the oldest to the newest
export const inOrder = () => {
  const [first, ...rest] = stories;
  return first ? [first, ...rest.sort((a, b) => firstYear(a) - firstYear(b) || a.order - b.order)] : [];
};

// ---------- Artwork
/* A story is always shown by its own drawing; photographs and records follow inside it, with their captions.
   told: the drawing stands on its own, so say what it shows. */
export const artBox = (s, { told } = {}) => html`<span class="art">${artFor(s, { ratio: "wide", family: familiesOf(s)[0], told })}</span>`;

/* A picture at its own proportions, with what it is and where it comes from. Pressing it opens the viewer. */
export function figure(image, { sizes = "(max-width: 760px) 50vw, 720px" } = {}) {
  const [w, h] = sizeOf(image.file);
  const thumb = thumbOf(image.file);
  const small = Math.min(w, isRibbon(image.file) ? 1400 : 720);
  return html`<figure class="${isRibbon(image.file) ? "wide" : /^photo/i.test(image.kind || "") ? "photo" : ""}" style="--w:${w};--h:${h}"><a href="${imageUrl(image.id)}" aria-label="Open the picture: ${curl(image.title)}"><img src="${thumb}" ${w > small * 1.2 && w <= 2400 && html`srcset="${thumb} ${small}w, ${image.file} ${w}w" sizes="${sizes}"`} width="${w}" height="${h}" alt="" loading="lazy" decoding="async"></a><figcaption><span>${curl(image.title)}</span>${image.caption && html`<span class="soft small">${curl(image.caption)}</span>`}</figcaption></figure>`;
}

// ---------- What someone did, in the words of the data
const DOUBT = /\b(presumed|inferred|probable|possible|tradition|unconfirmed|directory lead)\b/i;
const factsOf = (p, label) => (p.living ? [] : p.facts.filter(([l]) => l === label).flatMap(([, v]) => [v].flat()).filter(Boolean));
// A long bracket goes, but a doubt inside it stays: "Farmer (presumed from …; verify via census)" is "Farmer (presumed)".
const brief = (text, room = 60) =>
  String(text).replace(/\s*\(([^)]*)\)/g, (all, inside) => {
    const [, doubt] = inside.match(DOUBT) || [];
    if (doubt) return ` (${doubt.toLowerCase()})`;
    return /\bverify\b/i.test(inside) ? " (not verified)" : inside.length > room ? "" : all;
  });
// Jobs and service in plain words, from _data/display.json: the research's text -> [the line under the name, what the facts add].
export const inWords = (text) => SITE.display.facts?.[was(text)];
export const jobsOf = (p) => factsOf(p, "Work").filter((t) => !/^(?:at home|retired|none|unknown)$/i.test(t));
export const workOf = (p, most = 3) => {
  const jobs = jobsOf(p);
  const text = jobs.slice(0, most).map((t) => inWords(t)?.[0] || brief(t, most > 1 ? 60 : 0)).join("; ");
  return text && curl(cap(text)) + (jobs.length > most && most > 1 ? "; and more" : "");
};
// Only service that a record or the research claims. "No service found" and "not verified" stay among the facts.
const NOT_SERVED = /\bno\b[^.;]*\b(?:service|record)\b|\bnot (?:been |yet )?(?:verified|proven)\b|\bunverified\b/i;
export const serviceOf = (p) => {
  const text = factsOf(p, "Military service").filter((t) => !NOT_SERVED.test(t))[0];
  if (!text) return "";
  if (inWords(text)) return curl(inWords(text)[0]);
  let short = brief(text.replace(/\s+—\s+/g, ", ").replace(/^([^(;]*(?:\([^)]*\)[^(;]*)*);.*$/s, "$1"), 40).replace(/, DAR\b.*$/, "").replace(/[.\s]+$/, "");
  while (short.length > 110 && short.includes(", ")) short = short.slice(0, short.lastIndexOf(", "));
  if (short.lastIndexOf("(") > short.lastIndexOf(")")) short = short.slice(0, short.lastIndexOf("(")).trim(); // never half a bracket
  return curl(cap(short));
};
// Work with a year of its own: "Farmer (1870)", "Farm laborer / Farm helper (1910, 1950)".
export const datedWork = (p) =>
  jobsOf(p).flatMap((t) => [...t.matchAll(/([^,;()/]+?)(?:\s*\/[^,;()]*)?\s*\(([^)]*)\)/g)].flatMap(([, job, inside]) => {
    const year = +(inside.match(/\b1[5-9]\d\d\b/) || [0])[0];
    return year && !DOUBT.test(inside) && !/\bverify\b/i.test(inside) && job.trim().length <= 28 ? [{ year, job: cap(job.trim()) }] : [];
  }));

// ---------- A line cut out of its page
/* Readings give the text and the place of every line on a scan. A line belongs to someone only when the data links the page
   to that person and the name written on it fits nobody else who is linked to the same page. */
const cellsOf = (text) => String(text).split("|").map((c) => c.trim());
const HEAD = /\bname\b/i;
const headOf = (lines, i) => {
  const cells = cellsOf(lines[i].text);
  if (cells.length < 4) return null;
  for (let k = i - 1; k >= 0; k--) {
    const names = cellsOf(lines[k].text);
    if (names.length === cells.length && names.some((c) => HEAD.test(c)) && !names.some((c) => /^\d+$/.test(c))) return names;
  }
  return null;
};
const tokens = (text) => plain(text).replace(/\[[^\]]*\]/g, " ").match(/[a-z]+/g) || [];
// Surnames someone could be written under: their own, the one at birth, and those of the people they married.
const surnamesOf = (p) => new Set([p.surname, p.maiden, ...p.person.unions.map((u) => P[u.partner]?.surname)].filter(Boolean).flatMap((n) => tokens(n).slice(-1)));
const TITLES = /^(?:mr|mrs|miss|dr|col|maj|major|capt|captain|deacon|hon|rev|sr|jr|ii|iii|i|unknown)$/;
export function fits(p, written, above = "") {
  const mine = surnamesOf(p);
  const given = tokens(bare(p.name)).filter((t) => !mine.has(t) && !TITLES.test(t));
  const words = tokens(written).filter((t) => !TITLES.test(t));
  const has = words.some((w) => mine.has(w)) || (/^\W*[—–″"-]/.test(written.trim()) && mine.has(above));
  const rest = words.filter((w) => !mine.has(w));
  if (!has || !given.length || !rest.length) return false;
  const hit = (w) => given.some((g) => g === w || (w.length === 1 && g[0] === w));
  // One full given name, and nothing that speaks against it. An initial we don’t know is no objection when no middle name is known.
  return rest.some((w) => w.length > 2 && given.includes(w)) && rest.every((w) => hit(w) || (w.length === 1 && given.length < 2));
}
export const isCrop = (image) => /(?:^|[/·\s])(?:hdr|names|edges|view)[_ ]/i.test(`${image.file} ${image.title}`);
export const NOT_SHOWN = /\[not transcribed\]/i;
const surnameAt = (lines, i, col) => {
  for (let k = i - 1; k >= 0; k--) {
    const written = cellsOf(lines[k].text)[col] || "";
    if (written && !/^\W*[—–″"-]/.test(written)) return tokens(written)[0] || "";
  }
  return "";
};
// The lines of one page that name this person and none of the others the page is linked to
const AGE = /^(?:\d+ )?age\b/i;
export function linesNaming(p, image, others = [], year = 0) {
  const { lines = [] } = research.readings?.[image.file] || {};
  if (p.living || isCrop(image) || !sizeOf(image.file)[0] || /possible match/i.test(image.caption || "")) return [];
  return lines.flatMap((line, i) => {
    if (NOT_SHOWN.test(line.text) || !(line.box?.length === 4)) return [];
    const head = headOf(lines, i);
    const col = head ? head.findIndex((c) => HEAD.test(c)) : -1;
    // Outside a table, only a short line that is a name and little else
    const written = head ? cellsOf(line.text)[col] : line.text.replace(/^\s*name\s*[:.]\s*/i, "");
    if (!written || (!head && (line.text.length > 60 || /\d{3}/.test(written)))) return [];
    const first = head && /family name|surname/i.test(head[col]) ? `${written} ${cellsOf(line.text)[col + 1] || ""}` : written;
    const above = head ? surnameAt(lines, i, col) : "";
    // The age on the line has to agree with the year this person was born.
    const age = head && pick(head, cellsOf(line.text), AGE).match(/^\d+(?![\d[])/)?.[0];
    if (age && year && p.birth.year && Math.abs(year - age - p.birth.year) > 4) return [];
    return fits(p, first, above) && !others.some((q) => q.person !== p.person && fits(q, first, above)) ? [i] : [];
  });
}
// On the census form of 1950 the name and the work stand far apart, so the strip shows those two pieces of the line.
const FORMS = [{ is: /\b7 Name\b/, name: [0.147, 0.293], long: [0.147, 0.5], work: [0.7, 0.9] }];
const says = (cell) => cell && !/^(?:blank|none|[-—–″"\s]+|\[unclear\])$/i.test(cell);
const pick = (head, cells, test) => {
  const n = head.findIndex((c) => test.test(c));
  return n < 0 || !says(cells[n]) ? "" : cells[n];
};
function wordsOf(lines, i) {
  const cells = cellsOf(lines[i].text);
  const head = headOf(lines, i);
  if (!head) return { said: cells.filter(says).join(", "), work: "" };
  const work = [pick(head, cells, /occupation|profession|calling/i), pick(head, cells, /industry/i)].filter(Boolean).join(", ");
  const name = head.findIndex((c) => HEAD.test(c));
  const full = /family name|surname/i.test(head[name]) ? `${cells[name]} ${cells[name + 1] || ""}` : cells[name];
  return { said: [full, pick(head, cells, /relation/i), pick(head, cells, AGE), work].filter(Boolean).join(", "), work, head };
}
/* The strip is a window on a small picture of the one line, which tools/thumbs.mjs cuts from the scan. cutOf is the piece it cuts,
   as shares of the page; both have to agree. */
function cutOf(lines, i) {
  const [x, y, wide, tall] = lines[i].box;
  const close = [lines[i - 1], lines[i + 1]].some((l) => l && NOT_SHOWN.test(l.text));
  const lean = close ? 0 : Math.abs(lines[i].tilt || 0) / 2; // a slanted line reaches higher at one end and lower at the other
  const left = Math.max(0, x);
  const top = Math.max(0, y + tall * (close ? 0.06 : -0.08) - lean);
  return { close, lean, left, top, wide: Math.min(1, x + wide) - left, tall: Math.min(1, y + tall * (close ? 0.96 : 1.22) + lean) - top };
}
// Where the small picture is missing, the window looks at the whole scan instead.
document.addEventListener(
  "error",
  (e) => {
    const { scan, window: place } = e.target.dataset || {};
    if (!scan) return;
    delete e.target.dataset.scan;
    e.target.closest(".cut").style.cssText = place;
    e.target.src = scan;
  },
  true,
);
export function strip(image, i, { caption = "" } = {}) {
  const { lines = [], language = "en" } = research.readings?.[image.file] || {};
  const line = lines[i];
  if (!line || line.box?.length !== 4 || NOT_SHOWN.test(line.text)) return "";
  const [w, h] = sizeOf(image.file);
  const { said, work, head } = wordsOf(lines, i);
  const form = head && FORMS.find((f) => head.some((c) => f.is.test(c)));
  const [x, y, width, height] = line.box;
  // The box reaches a little into the lines above and below. A whole line on a tilted page needs more, unless someone living may stand beside it.
  const cut = cutOf(lines, i);
  const roomy = !form && !cut.close;
  // A piece of several lines is a passage: it's shown as wide as the text, not as high as one line.
  const passage = !form && (width * w) / (height * h) < 9;
  const top = y + height * (roomy ? -0.08 : 0.06) - cut.lean;
  const tall = height * (roomy ? 1.3 : 0.9) + 2 * cut.lean;
  const pieces = (form ? (work ? [form.name, form.work] : [form.long]) : [[0, 1]]).map(([from, to]) => {
    const [left, wide] = [x + from * width, (to - from) * width];
    // The window, seen from a picture that shows this part of the page
    const seen = (part) =>
      `--a:${((wide * w) / (tall * h)).toFixed(3)};--iw:${((part.wide / wide) * 100).toFixed(2)}%;--il:${(((part.left - left) / wide) * 100).toFixed(2)}%;--it:${(((part.top - top) / tall) * 100).toFixed(2)}%`;
    return html`<span class="cut ${roomy ? "roomy" : ""}" style="${seen(cut)}${passage && `;--full:${Math.round(wide * w)}px${wide * w > 2000 ? ";--least:640px" : ""}`}"><img src="thumbs/lines/${image.file.replace(/\.\w+$/, "")}-${i}.webp" data-scan="${image.file}" data-window="${seen({ left: 0, top: 0, wide: 1 })}" width="${Math.round(cut.wide * w)}" height="${Math.round(cut.tall * h)}" alt="" loading="lazy" decoding="async"></span>`;
  });
  return html`<figure class="handline ${passage && "passage"}"><div class="hand" tabindex="0" role="group" aria-label="The line on the page"><a href="${imageUrl(image.id)}" aria-label="Open the page: ${curl(image.title)}">${pieces}</a></div><figcaption><span lang="${language}">${curl(said)}</span>${line.english && html`<span>${curl(line.english)}</span>`}${caption && html`<span>${curl(caption)}</span>`}<span class="soft small">Read by computer. Check it against the image.</span></figcaption></figure>`;
}

// ---------- The list
const chosen = () => (params.get("family") || "").split(",").map(Number).filter((n) => SITE.branches[n - 1]);
function list(root) {
  const found = new Set(stories.flatMap(familiesOf));
  const families = SITE.branches.map(([, name], i) => [i + 1, name]).filter(([n]) => found.has(n));
  const main = el(html`<div class="page storiespage"><h1 class="title" tabindex="-1">Stories</h1>${families.length > 1 && html`<div class="tabs" role="group" aria-label="Family"></div>`}<p class="vh" role="status"></p><ol class="shelf"></ol></div>`);
  const draw = () => {
    const now = chosen();
    const shown = inOrder().filter((s) => !now.length || familiesOf(s).some((f) => now.includes(f)));
    const tabs = $(".tabs", main);
    if (tabs) tabs.innerHTML = String(html`${[[0, "All"], ...families].map(([n, name]) => html`<button type="button" data-family="${n}" aria-pressed="${String(n ? now.includes(n) : !now.length)}">${name}</button>`)}`);
    $(".shelf", main).innerHTML = String(html`${shown.map((s) => html`<li><a class="tile" href="${s.url}">${artBox(s)}<span class="words"><span class="name">${curl(s.title)}</span><span class="dates">${whenOf(s)}</span></span></a></li>`)}`);
    $("[role=status]", main).textContent = plural(shown.length, "story", "stories");
    if (!shown.length) $(".shelf", main).append(el(html`<li class="none">${empty("No stories about this family yet", "", html`<button type="button" class="btn" data-family="0">See all stories</button>`)}</li>`));
  };
  main.onclick = (e) => {
    const b = e.target.closest("[data-family]");
    if (!b) return;
    setParams({ family: +b.dataset.family || "" });
    $(`.tabs [data-family="${b.dataset.family}"]`, main)?.focus({ preventScroll: true });
  };
  draw();
  root.append(main);
  const stop = onParams((keys) => (main.isConnected ? keys.includes("family") && draw() : stop()));
}

// ---------- Background essays, kept with the stories they explain
const clean = (text) =>
  String(text || "")
    .replace(/\s*\([bc]\d+\)/g, "")
    .replace(/\s*—\s*/g, ", ");
export const essayTitle = (e) => clean(e.title);
export const essay = (e) =>
  html`<details class="fold essay"><summary>${icon("chevron-right")}<span>${curl(essayTitle(e))}</span></summary><div class="reading">${clean(e.essay)
    .split(/\n+/)
    .filter(Boolean)
    .map((t) => html`<p>${curl(t)}</p>`)}</div>${e.campaigns?.length > 0 && html`<ol class="dated">${e.campaigns.map((c) => html`<li class="entry"><time>${c.date}</time><p>${curl(clean(c.event))}</p></li>`)}</ol>`}${sourceFold(e.sources || [])}</details>`;

// ---------- One story
// The dated events of these people that rest on the story’s own sources
const eventsIn = (s) => {
  const who = new Set(cast(s).map((p) => p.person));
  return stops.filter((x) => who.has(P[x.person].person) && !P[x.person].living && x.sources.some((k) => s.sources.includes(k)));
};
const FEW = 12;
/* A retelling from _data/more.json, in its own order. Each part may carry one picture, or one line cut out of a page. */
function retold(s, tell) {
  // The title of another story, in quotes, leads to it.
  const titled = new Map(stories.filter((other) => other !== s).map((other) => [curl(other.title), other]));
  // A long title may be cut before its colon: “Father and son in the Union Army” for “…: Henry and Joseph Brooks”.
  for (const [title, other] of [...titled]) if (title.includes(": ") && !titled.has(title.split(": ")[0])) titled.set(title.split(": ")[0], other);
  const named = (quote) => titled.get(quote.slice(1, -1).replace(/[.,]$/, ""));
  const say = (text) => {
    const bits = curl(text).split(/(“[^”]+”)/);
    return bits.some((bit, i) => i % 2 && named(bit)) ? bits.map((bit, i) => (i % 2 && named(bit) ? html`“<a class="link" href="${named(bit).url}">${bit.slice(1, -1)}</a>”` : tell(bit))) : tell(text);
  };
  const shown = new Set();
  const paged = [...research.images, ...(research.gallery || [])];
  const parts = s.parts.map((part) => {
    const image = part.image && paged.find((i) => i.file === part.image);
    const mark = image && `${image.file} ${part.line ?? ""}`;
    const fresh = image && !shown.has(mark);
    if (fresh) shown.add(mark);
    const show = !fresh ? "" : (part.line != null && strip(image, part.line, { caption: part.caption })) || figure(part.caption ? { ...image, title: part.caption, caption: "" } : image);
    return html`<section class="told">${part.title && html`<h2 class="heading">${curl(part.title)}</h2>`}<div class="reading">${String(part.text || "").split(/\n+/).filter(Boolean).map((t) => html`<p>${say(t)}</p>`)}</div>${show}${part.links?.length > 0 && html`<ul class="plain seen">${part.links.map((l) => html`<li><a class="link" href="${l.url}" target="_blank" rel="noopener">${curl(l.title)}</a></li>`)}</ul>`}${part.sources?.length > 0 && sourceFold(part.sources)}</section>`;
  });
  return { parts, used: new Set([...shown].map((m) => m.slice(0, m.lastIndexOf(" ")))) };
}
function read(root, s) {
  const order = inOrder();
  const at = order.indexOf(s);
  const [before, next] = [order[at - 1], order[at + 1]];
  const people = cast({ people: [...s.people, ...s.parts.flatMap((part) => part.people || [])] });
  const row = (p) => html`<a class="pair" href="#person/${p.id}"><span class="name">${curl(p.short)}</span><span class="soft small">${datesOf(p)}</span>${workOf(p, 1) && html`<span class="note soft small">${workOf(p, 1)}</span>`}</a>`;
  const where = new Map();
  for (const e of eventsIn(s)) {
    const name = placeName(e.place);
    if (!where.has(name)) where.set(name, new Set());
    where.get(name).add(P[e.person].person);
  }
  // In the order the story gets to them, then the rest
  const told = plain([...s.text, ...s.parts.flatMap((x) => [x.title, ...[x.text].flat()])].filter((t) => typeof t === "string").join(" "));
  const turn = (name) => ((i) => (i < 0 ? Infinity : i))(told.indexOf(plain(name.split(/,| County/)[0])));
  const places = [...where.keys()].sort((a, b) => (turn(a) === turn(b) ? 0 : turn(a) - turn(b))).map((name) => html`<li>${name}</li>`);
  const mapped = people.filter((p) => p.person.stops.some((x) => x.shown) && !p.living);
  const tell = linker(people);
  const { parts, used } = retold(s, tell);
  const images = s.images.map((id) => findImage(id)).filter((i) => i && !used.has(i.file));
  const notes = (research.essays || []).filter((e) => (s.background || []).includes(e.title));
  const paragraphs = s.text.filter(Boolean).flatMap((t) => t.split(/\n+/));
  const main = el(html`<article class="page storypage">
    <header class="head">${backLink("Stories", "#stories")}<h1 class="title" tabindex="-1">${curl(s.title)}</h1><p class="when soft">${whenOf(s)}</p></header>
    <div class="acts buttons noprint"><button type="button" class="btn" data-share>${icon("share")}Share</button><button type="button" class="btn" data-print>${icon("printer")}Print</button></div>
    <div class="body" data-gallery>
      ${artBox(s, { told: true })}
      ${lost("This story")}
      ${parts.length ? parts : html`<div class="reading">${paragraphs.map((t) => html`<p>${tell(t)}</p>`)}</div>`}
      ${s.caution && html`<p class="caution">${s.caution}</p>`}
      ${images.length > 0 && html`<section class="pictures"><h2 class="subheading">${images.every((i) => /photo/i.test(i.kind || "")) ? "Pictures" : "Pictures and records"}</h2>${images.map((i) => figure(i))}</section>`}
      ${notes.length > 0 && html`<section><h2 class="subheading">Background</h2>${notes.map(essay)}</section>`}
    </div>
    <aside>
      ${people.length > 0 && html`<section class="section"><h2>People in this story</h2>${people.slice(0, FEW).map(row)}${people.length > FEW && html`<details class="fold"><summary>${icon("chevron-right")}${people.length - FEW} more</summary>${people.slice(FEW).map(row)}</details>`}${people.some((p) => !isStrong(p)) && html`<p class="soft small">The word beside the dates says how sure we are of the link from that person to their child.</p>`}</section>`}
      ${where.size > 0 && html`<section class="section"><h2>Places in the records</h2><ul class="plain">${places.slice(0, FEW)}</ul>${places.length > FEW && html`<details class="fold noprint"><summary>${icon("chevron-right")}${places.length - FEW} more</summary><ul class="plain">${places.slice(FEW)}</ul></details>`}</section>`}
      ${mapped.length > 0 && html`<section class="section noprint"><h2>On the map</h2>${mapped.slice(0, 4).map((p) => html`<a class="pair" href="#places?person=${p.person.id}"><span>Where ${curl(p.short)} lived</span></a>`)}</section>`}
      ${s.sources.length > 0 && html`<section class="section"><h2>Sources</h2>${research.ready && s.sources.length <= FEW ? sourceList(s.sources) : sourceFold(s.sources)}</section>`}
    </aside>
    ${(before || next) && html`<nav class="turns noprint" aria-label="More stories">${before ? html`<a href="${before.url}"><span class="soft small">Previous story</span><span class="name">${curl(before.title)}</span></a>` : html`<span></span>`}${next && html`<a class="next" href="${next.url}"><span class="soft small">Next story</span><span class="name">${curl(next.title)}</span></a>`}</nav>`}
  </article>`);
  $("[data-share]", main).onclick = async () => (await import("./share.js")).share({ title: s.title });
  $("[data-print]", main).onclick = printPage;
  root.append(main);
  drawIn($(".body > .art .scene", main), s);
}

export default {
  section: "stories",
  layout: "page",
  title: ([n]) => (n ? curl(stories.find((s) => s.n === +n)?.title || "Not found") : "Stories"),
  open(root, [n]) {
    if (!n) return list(root);
    const s = stories.find((x) => x.n === +n);
    if (s)
      return texts.ready && research.ready
        ? read(root, s)
        : awaiting(
            root,
            el(html`<article class="page storypage"><header class="head">${backLink("Stories", "#stories")}<h1 class="title" tabindex="-1">${curl(s.title)}</h1><p class="when soft">${whenOf(s)}</p></header></article>`),
            Promise.all([loadTexts().catch(console.warn), loadResearch().catch(console.warn)]),
          ).then((here) => here && read(root, s));
    root.append(el(html`<div class="page storypage lost">${empty("We can’t find that story", "There may be a typo in the address.", html`<div class="buttons"><a class="btn" href="#stories">See all stories</a></div>`, quietArt("nothing"))}</div>`));
  },
  update: () => false,
  leave: () => ({}),
};
