// Search everything from one field. People first, then places, stories and the records behind them.
import { $, $$, el, html, icon, memory, raw, say } from "./dom.js";
import { artFor } from "./art.js";
import { P, branchLabel, datesOf, everyone, familyOf, genOf, isMale, isStrong, loadResearch, relatives, research, stops, stories, thumbOf, smallOf, loadTexts, texts } from "./model.js";
import { countyOf, isIn } from "./geo.js";
import { curl, own, plain, plural, words } from "./names.js";
import { mayLive, relativeLife, relativeName, relativeText, siblingsOf } from "./people.js";
import { questionTitle, recordTabs } from "./records.js";
import { OVER, OVER_NOTE, reset } from "./reset.js";
import { go } from "./router.js";
import { SITE } from "./site.js";
import { familiesOf } from "./stories.js";
import { daysAhead } from "./today.js";
import { familyClass, lost, passOn } from "./ui.js";
import { docKey, imageIn, imageUrl, openImage } from "./viewer.js";
import { kinship, recent, saved, you } from "./you.js";

// ---------- What can be found
/* An entry: { type, id, label, sub, url, other?, thumb?, lift, fields: [[words, weight, forgiving]] }
   `forgiving` fields also match with a letter or two wrong. In a long text, `starts`, a word counts from its first letter only. */
const split = (text) => plain(text).replace(/(?<=[a-z])['’‘](?=[a-z])/g, "").split(/[^a-z0-9]+/).filter(Boolean); // "Patrick's" is one word
const field = (text, weight, forgiving, starts) => [[...new Set(split([text].flat(3).filter(Boolean).join(" ")))], weight, forgiving, starts];
const tidy = (s) => String(s || "").replaceAll(" · ", ", ").replace(/\s*—\s*/g, ", ");
const brief = (s, n = 110) => (s.length > n ? s.slice(0, s.lastIndexOf(" ", n)) + "…" : s);
const span = (years) => {
  const known = years.filter(Boolean);
  const [a, b] = [Math.min(...known), Math.max(...known)];
  return !known.length ? "" : a === b ? String(a) : `${a}–${b}`;
};

export const personEntry = (p) => {
  // A married name isn't in the records under that heading, but people look for it.
  const married = p.unions.map((u) => P[u.partner]).filter((x) => x && !isMale(p.id) && x.surname).map((x) => `${p.first} ${x.surname}`);
  const place = (p.birth.place || p.where || p.death.place || "").split(", ").slice(0, 2).join(", ");
  return {
    type: "people",
    id: p.id,
    label: p.name,
    sub: p.living ? "" : place,
    years: datesOf(p),
    person: p,
    url: `#person/${p.id}`,
    other: `#family/${p.id}`,
    lift: 1.5 - Math.min(genOf(p.id), 12) * 0.1 + (p.proven ? 0.3 : 0),
    aliases: words([p.maiden, ...p.alt, ...married]),
    unproven: !p.proven,
    fields: [
      field([p.name, p.short], 10, true),
      field([p.maiden, p.alt, married], 8, true),
      field([p.branch, p.ids.map((id) => SITE.branches[familyOf(id) - 1]?.[1])], 4),
      field([p.years, p.birth.year, p.death.year], 5),
      field([p.birth.place, p.death.place, p.burial, p.where], 2),
      field([p.facts.map(([, v]) => v)], 1),
    ],
  };
};
const eventEntry = (s) => ({
  type: "events",
  id: s.n,
  label: `${s.types[0] === "Other" ? s.label || "Event" : s.types[0]}, ${P[s.person].name}`,
  sub: brief([s.year, s.place].filter(Boolean).join(", ") + (s.text ? `. ${s.text}` : "")),
  url: `#places?person=${P[s.person].person.id}`,
  fields: [field([s.types, P[s.person].name], 4), field([s.year, s.place], 4), field([s.label, s.text], 1)],
});
let index = [];
let indexed = "";
function build() {
  const want = ["family", texts.ready && "texts", research.ready && "research"].filter(Boolean).join(" ");
  if (indexed === want) return;
  if (!indexed) {
    index = [
      ...everyone.map(personEntry),
      ...relatives.map((r) => ({
        type: "relatives",
        id: r.url,
        label: relativeName(r),
        sub: brief([curl(relativeLife(r)), relativeText(r)].filter(Boolean).join(", ")),
        url: r.url,
        fields: [field(r.name, 8, true), field([relativeText(r), relativeLife(r)], 2), field(mayLive(r) ? "" : r.notes, 1)],
      })),
      ...placeEntries(),
      ...stories.map((s) => ({
        type: "stories",
        id: s.url,
        label: s.title,
        sub: s.when,
        url: s.url,
        story: s,
        lift: 0.5,
        fields: [field(s.title, 8, true), field([s.when, s.people.map((id) => P[id]?.name)], 3)],
      })),
      ...happened().map(eventEntry),
    ];
  }
  index.push(...pageEntries().filter((p) => !index.some((e) => e.type === "pages" && e.url === p.url)));
  // Lives and stories are searched as soon as their texts are here.
  if (texts.ready && !indexed.includes("texts"))
    for (const e of index) {
      if (e.type === "stories") e.fields.push(field(e.story.text, 1));
      if (e.type === "events") Object.assign(e, eventEntry(stops[e.id]));
      if (e.type === "people" && !e.person.living) e.fields.push(field([e.person.story, e.person.notes, e.person.events.map((x) => x.text)], 1, false, true));
    }
  if (research.ready && !indexed.includes("research")) index.push(...researchEntries());
  indexed = want;
}
// The living have no places here, whatever a record says.
const happened = () => stops.filter((s) => !P[s.person].person.living);
function placeEntries() {
  const all = happened();
  const at = new Map();
  for (const s of all) at.set(s.place, [...(at.get(s.place) || []), s]);
  // Counties and states can be opened too, even when no record stops at just that.
  for (const s of all) if (s.shown) for (const name of [countyOf(s) && `${countyOf(s)}, ${s.state}`, s.state]) if (name && !at.has(name)) at.set(name, []);
  return [...at].filter(([name]) => name).map(([name, exact]) => {
    // What its own page shows: a county counts the towns in it.
    const inside = all.filter((s) => isIn(s, name));
    return [name, exact, inside.length ? inside : exact];
  }).map(([name, exact, here]) => ({
    type: "places",
    id: name,
    label: name,
    sub: [plural(here.length, "event"), span(here.map((s) => s.year))].filter(Boolean).join(", "),
    url: here.some((s) => s.shown) ? `#places/in/${encodeURIComponent(name)}` : "#places/unmapped",
    count: exact.filter((s) => !s.lead).length,
    lift: Math.min(1.5, here.length / 20),
    fields: [field(name, 9, true), field([here[0].state, here[0].country], 3)],
  }));
}
const pageEntries = () =>
  [
    ["Family tree", "#family", "chart pedigree ancestors"],
    ["Everyone in the tree", "#people", "people list ancestors names"],
    ["Map and timeline", "#places", "places map atlas"],
    ["Stories", "#stories", "read"],
    ...recordTabs().map((t) => [t.label, t.url, "records photos pictures census book chart gedcom pdf"]),
  ].map(([label, url, more]) => ({ type: "pages", id: url, label, sub: "", url, fields: [field(label, 7), field(url.startsWith("#records") ? "" : more, 3)] }));

function researchEntries() {
  const r = research;
  const names = (ids) => [...ids].map((id) => P[id]?.name);
  return [
    ...r.documents.map((d) => ({
      type: "documents",
      id: docKey(d),
      label: d.title,
      sub: `${d.kind}, ${d.year}`,
      url: `#records/document/${docKey(d)}`,
      thumb: r.image[d.images[0]]?.file,
      fields: [field(d.title, 7, true), field([d.kind, d.year, names(d.people)], 3), field(d.text, 1)],
    })),
    ...r.images.map((i) => ({
      type: "images",
      id: i.id,
      label: tidy(i.title),
      sub: brief(tidy(i.caption), 90),
      url: imageUrl(i.id),
      thumb: i.file,
      fields: [field(i.title, 6, true), field([names(i.people), i.group, i.kind], 2), field([i.caption, (r.readings?.[i.file]?.lines || []).map((l) => [l.text, l.english])], 1)],
    })),
    // Items with a scan are already found as images.
    ...r.archive.filter((a) => !a.pages.some((p) => p.image)).map((a) => ({
      type: "documents",
      id: "archive" + a.id,
      label: tidy(a.title),
      sub: tidy(branchLabel(a.branch)),
      url: a.sources[0] ? `#records/archive/${a.sources[0]}` : "#records/archive",
      fields: [field(a.title, 5, true), field([a.branch, a.filename], 1)],
    })),
    ...r.sources.map((s) => ({
      type: "sources",
      id: s.id,
      label: s.title,
      sub: brief(s.where || s.kind),
      url: `#records/source/${s.id}`,
      fields: [field(s.title, 6, true), field([s.where, s.kind, s.year, s.id], 2), field([s.summary, names(s.people)], 1)],
    })),
    ...r.questions.map((q) => ({
      type: "questions",
      id: q.url,
      label: questionTitle(q),
      sub: q.status,
      url: q.url,
      fields: [field(q.title, 6, true), field(names(q.people), 2), field([q.text, q.result], 1)],
    })),
    ...[...r.notebooks, ...r.essays].map((b) => ({
      type: "notes",
      id: b.id,
      label: tidy(b.title),
      sub: brief(tidy(b.note || b.essay)),
      url: `#records/notes/${b.id}`,
      fields: [field(b.title, 6, true), field([b.note, b.essay], 1)],
    })),
    ...r.files.map((f) => ({
      type: "pages",
      id: f.title,
      label: f.title,
      sub: "Download",
      url: "#records/files",
      fields: [field(f.title, 5), field([f.description, f.links.flat()], 1)],
    })),
  ];
}

// ---------- "Grandmother", "great-aunt": counted from whoever the reader is, else from the starting person
const KIN = { mother: [1, "F"], father: [1, "M"], parent: [1, ""], grandmother: [2, "F"], grandfather: [2, "M"], grandparent: [2, ""] };
const SIDE = { sister: [0, /sister/], brother: [0, /brother/], sibling: [0, /./], aunt: [1, /sister/], uncle: [1, /brother/] };
const SAME = { mom: "mother", mum: "mother", mama: "mother", dad: "father", papa: "father", grandma: "grandmother", granny: "grandmother", grandpa: "grandfather", grandad: "grandfather", granddad: "grandfather", grandaunt: "great-aunt", granduncle: "great-uncle" };
function kinFor(query) {
  let q = plain(query).trim().replace(/^(?:my|your) /, "").replace(/[\s-]+/g, "-").replace(/s$/, "");
  const word = q.match(/[a-z]+$/)?.[0] || "";
  if (word.length < 3) return null;
  // Halfway through typing "grandmo", the word is already clear.
  const all = [...Object.keys(KIN), ...Object.keys(SIDE), ...Object.keys(SAME)];
  const full = all.includes(word) ? word : word.length > 4 && all.filter((w) => w.startsWith(word) && !SAME[w]).length === 1 ? all.find((w) => w.startsWith(word) && !SAME[w]) : "";
  if (!full) return null;
  q = q.slice(0, -word.length) + (SAME[full] || full);
  const m = q.match(/^(?:(\d+)(?:x|×|st|nd|rd|th)?-)?((?:great-)*)([a-z]+)$/);
  if (!m) return null;
  const greats = m[1] ? +m[1] : m[2].length / 6;
  const [up, which] = KIN[m[3]] || SIDE[m[3]];
  const gen = up + greats;
  if (greats && up === (KIN[m[3]] ? 1 : 0)) return null; // nobody has a great-mother
  const from = you ? you.id : 1;
  const above = you ? you.steps : 0;
  const steps = gen - above; // from the person in the tree
  const ids = steps < 0 ? [] : Array.from({ length: 2 ** Math.min(steps, 14) }, (_, i) => from * 2 ** Math.min(steps, 14) + i).filter((id) => P[id]);
  const items = KIN[m[3]]
    ? ids.filter((id) => id > 1 && (!which || isMale(id) === (which === "M"))).map((id) => entryOf("people", P[id].person.id))
    : ids.flatMap((id) => siblingsOf(P[id].person)).filter((x) => which.test(x.word)).map((x) => entryOf("relatives", x.r.url));
  const found = [...new Set(items.filter(Boolean))];
  if (!found.length) return null;
  const label = greats > 2 ? `${greats}× great-${m[3]}` : "great-".repeat(greats) + m[3];
  return { type: "kin", name: `${you ? "Your" : curl(own(SITE.name))} ${label}${found.length > 1 ? "s" : ""}`, items: found, top: Infinity };
}

// ---------- For someone who is lost: "reset", "start over", "help", "stuck"
const LOST = /^(?:rese(?:t.*)?|start (?:o|a|f).*|clear.*|help( me)?|.*\bstuck)$/;
const over = { type: "action", id: "over", label: OVER, sub: OVER_NOTE, act: reset };

// ---------- For someone who wonders how we know: each word leads to the part of the page that answers it
const HOW = [
  ["proof", "What counts as a link", /^(?:proo(?:fs?)?|prove.*|stan(?:d.*)?|evidence)$/],
  ["ratings", "How sure we are", /^(?:conf(?:i.*)?|(?:highly )?prob(?:a.*)?|spec(?:ul.*)?|ratings?|(?:how )?(?:sure|certain))$/],
  ["records", "Where we looked", /^sour(?:ces?)?$/],
  ["who", "Who did the work", /^(?:ai|a i|claude|who (?:did|made|wrote).*)$/],
  ["help", "How you can help", /^(?:help(?: me)?|wron(?:g.*)?|mist(?:a.*)?|corr(?:ec.*)?|erro(?:r.*)?)$/],
  ["", "What counted as proof, and what could still be wrong", /^(?:how(?: .*)?|about)$/],
];
function howFor(typed) {
  const [part, sub] = HOW.find(([, , words]) => words.test(typed)) || [];
  return sub && { type: "how", id: "how", label: "How we did this", sub, url: part ? "#how/" + part : "#how" };
}

// ---------- Finding
const GROUPS = {
  action: ["If you’re stuck", 1, 1],
  how: ["About this tree", 1, 1],
  kin: ["", 8, 1],
  people: ["People", 7, 1],
  relatives: ["Relatives", 4, 0.8],
  places: ["Places", 4, 0.95],
  stories: ["Stories", 4, 0.9],
  pages: ["Go to", 4, 0.8],
  documents: ["Documents", 4, 0.75],
  images: ["Pictures", 4, 0.7],
  events: ["Events", 4, 0.6],
  sources: ["Sources", 4, 0.6],
  questions: ["Open questions", 3, 0.6],
  notes: ["Research notes", 3, 0.55],
};
// Letters added, dropped, changed or swapped, up to a limit.
function off(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let two = [];
  let one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
    }
    if (Math.min(...row) > most) return most + 1;
    [two, one] = [one, row];
  }
  return one[b.length];
}
const near = (token, word) => {
  const most = token.length < 4 ? 0 : token.length < 7 ? 1 : 2;
  if (!most || /\d/.test(token) || token[0] !== word[0]) return 0;
  const d = Math.min(off(token, word, most), off(token, word.slice(0, token.length), most) + 0.5);
  return d <= most ? 0.55 - d * 0.12 : 0;
};
const fit = (token, word) =>
  token === word
    ? 1
    : word.startsWith(token)
      ? 0.55 + (0.3 * token.length) / word.length
      : token.length > 2 && !/^\d+$/.test(token) && word.includes(token)
        ? 0.3
        : 0;
function score(entry, tokens, loose) {
  let total = entry.lift || 0;
  for (const token of tokens) {
    let best = 0;
    for (const [list, weight, forgiving, starts] of entry.fields) {
      if (weight <= best) continue;
      for (const word of list) {
        if (starts && !word.startsWith(token)) continue;
        const f = (weight === 1 && token.length < 3 ? 0 : fit(token, word)) || (loose && forgiving ? near(token, word) : 0);
        if (f * weight > best) best = f * weight;
      }
    }
    if (!best) return 0;
    total += best;
  }
  return total;
}
const SMALL = new Set(["of", "the", "in", "and", "a", "to", "from", "at"]);
export function find(query) {
  const found = look(query);
  const typed = plain(query).replace(/[^a-z0-9]+/g, " ").trim();
  const how = howFor(typed);
  if (how) found.groups.unshift({ type: "how", items: [how] });
  if (LOST.test(typed)) found.groups.unshift({ type: "action", items: [over] });
  return found;
}
function look(query) {
  build();
  const all = split(query);
  const main = all.filter((t) => !SMALL.has(t));
  const tokens = main.length ? main : all;
  if (!tokens.length) return { groups: [], tokens, loose: false };
  const start = plain(query).trim();
  const yearly = tokens.every((t) => /^1\d{3}$|^20\d\d$/.test(t)); // for a year, what happened matters most
  const run = (loose) => {
    const groups = new Map();
    for (const entry of index) {
      let s = score(entry, tokens, loose);
      if (!s) continue;
      const label = plain(entry.label);
      if (yearly && entry.type === "events") s *= 2;
      if (label === start) s += 10;
      else if (!yearly && label.startsWith(start)) s += 4;
      if (!groups.has(entry.type)) groups.set(entry.type, []);
      groups.get(entry.type).push([s / tokens.length, entry]);
    }
    return [...groups]
      .map(([type, list]) => ({ type, items: list.sort((a, b) => b[0] - a[0] || String(a[1].label).localeCompare(b[1].label)).map(([, e]) => e), top: Math.max(...list.map(([s]) => s)) * GROUPS[type][2] }))
      .sort((a, b) => b.top - a.top);
  };
  let groups = run(false);
  let loose = false;
  if (!groups.some((g) => ["people", "relatives", "places"].includes(g.type))) {
    const wider = run(true);
    if (wider.length && (!groups.length || wider.some((g) => g.type === "people"))) [groups, loose] = [wider, true];
  }
  const kin = kinFor(query);
  if (kin) {
    const rest = loose ? [] : groups.map((g) => ({ ...g, items: g.items.filter((e) => !kin.items.includes(e)) })).filter((g) => g.items.length);
    return { groups: [kin, ...rest], tokens, loose: false };
  }
  return { groups, tokens, loose };
}

// ---------- Highlighting, letter by letter so accents and case don't matter
function lit(text, tokens) {
  const chars = [...String(text)];
  const flat = chars.map((c) => plain(c));
  const start = [];
  let line = "";
  flat.forEach((c, i) => {
    for (let k = 0; k < c.length; k++) start.push(i);
    line += c;
  });
  const on = new Set();
  for (const t of tokens)
    for (let at = line.indexOf(t); at >= 0; at = line.indexOf(t, at + 1)) {
      if (t.length < 3 && at && /[a-z0-9]/.test(line[at - 1])) continue;
      for (let k = at; k < at + t.length; k++) on.add(start[k]);
    }
  let out = "";
  let open = false;
  chars.forEach((c, i) => {
    if (on.has(i) !== open) out += (open = !open) ? "<mark>" : "</mark>";
    out += html`${c}`;
  });
  return raw(out + (open ? "</mark>" : ""));
}

// ---------- Before typing: where the reader has been, and a few good places to begin
const remember = (e) => memory.set("searched", [[e.type, e.id], ...memory.get("searched", []).filter((r) => r[0] !== e.type || String(r[1]) !== String(e.id))].slice(0, 5));
const entryOf = (type, id) => index.find((e) => e.type === type && String(e.id) === String(id));
export function beginnings() {
  const strong = everyone.filter((p) => p.id > 1 && p.proven && isStrong(p) && !p.living);
  const most = (list, of) => list.reduce((best, x) => (!best || of(x) > of(best) ? x : best), null);
  const far = most(strong.filter((p) => p.birth.year), (p) => -p.birth.year);
  const told = most(strong.filter((p) => p !== far), (p) => p.stories.length * 6 + p.stops.length + p.images.length * 2);
  const place = most(index.filter((e) => e.type === "places"), (e) => e.count);
  return [
    far && [entryOf("people", far.id), "The earliest ancestor we’re fairly sure about"],
    told && [entryOf("people", told.id), "The person we know the most about"],
    place && [place, "Where the most happened"],
    stories[0] && [entryOf("stories", stories[0].url), "A story to begin with"],
  ].filter((x) => x?.[0]);
}

// ---------- The field and what it finds
const SCOPES = [
  ["all", "Everything", null],
  ["people", "People", ["kin", "people", "relatives"]],
  ["places", "Places", ["places", "events"]],
  ["stories", "Stories", ["stories"]],
  ["records", "Records", ["documents", "images", "sources", "questions", "notes", "pages", "how"]],
];
const PICS = { action: "rotate-cw", how: "info", people: "tree", relatives: "user-round", places: "map-pin", events: "calendar", stories: "book-open", pages: "corner-down-left", documents: "file-text", images: "image", sources: "archive", questions: "search", notes: "file-text" };

function palette({ title, placeholder, only, not, from = [], typed = "", onChoose, onClose }) {
  const already = $("dialog.palette");
  if (already) return already.close();
  build();
  const box = el(html`<dialog class="palette" aria-label="${title}">
    <div class="askfield">${icon("search")}<input type="text" role="combobox" aria-expanded="true" aria-controls="found" aria-autocomplete="list" aria-label="${title}" placeholder="${placeholder}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go"><button type="button" class="btn plain only" data-x aria-label="Close">${icon("x")}</button></div>
    <div class="scopes" role="group" aria-label="Look in" ${only ? html`hidden` : ""}>${SCOPES.map(([k, label]) => html`<button type="button" class="btn plain" data-scope="${k}" aria-pressed="${String(k === "all")}">${label}</button>`)}</div>
    <div class="found" id="found" role="listbox" aria-label="Results" tabindex="-1"></div>
  </dialog>`);
  $("#layer").append(box);
  const input = $("input", box);
  const list = $(".found", box);
  let scope = only || null;
  let shown = [];
  let at = -1;
  let whole = new Set(); // groups opened in full

  const row = (e, tokens, reason) => {
    const n = shown.push(e) - 1;
    const person = e.type === "people";
    const alias = tokens.length > 0 && e.person && [...e.person.alt, e.person.maiden].find((a) => a && tokens.some((t) => plain(a).includes(t) && !plain(e.label).includes(t)));
    const beside = person ? e.years : "";
    const under = [reason, alias && `also ${curl(alias)}`, person && reason ? "" : e.sub].filter(Boolean).join(", ");
    const to = person && !reason ? (you && kinship(e.person).startsWith("Your ") ? kinship(e.person).slice(5) : SITE.branches[familyOf(e.person.id) - 1]?.[1] || "") : "";
    return html`<div class="hit ${person ? familyClass(e.id) : ""}" role="option" id="hit-${n}" data-n="${n}" aria-selected="false"><span class="pic">${e.story ? artFor(e.story, { ratio: "square", family: familiesOf(e.story)[0] }) : e.thumb ? html`<img src="${smallOf(e.thumb)}" alt="" loading="lazy">` : icon(PICS[e.type] || "file-text")}</span><span class="words"><span class="${["people", "relatives", "stories"].includes(e.type) ? "name" : ""}">${lit(curl(e.label), tokens)}</span>${beside && html`<small>${lit(beside, tokens)}</small>`}${under && html`<small class="under">${lit(curl(under), tokens)}</small>`}</span>${to && html`<span class="to">${to}</span>`}</div>`;
  };
  const group = (id, name, body) => html`<div role="group" aria-labelledby="g-${id}"><div class="label" id="g-${id}" role="presentation">${name}</div>${body}</div>`;
  function draw() {
    const q = input.value.trim();
    shown = [];
    if (!q) {
      const people = (ps) => ps.map((p) => entryOf("people", p.id)).filter((e) => e && (!not || e.id !== P[not].person.id));
      const been = only ? people(recent()) : [...new Set([...memory.get("searched", []).map((r) => entryOf(...r)).filter(Boolean), ...people(recent())])].slice(0, 5);
      const kept = people(saved()).filter((e) => !been.includes(e)).slice(0, 5);
      const ahead = only ? [] : daysAhead(new Date(), 21);
      const today = ahead.filter((d) => !d.away);
      const days = (today.length ? today : ahead.filter((d) => d.word === "born")).slice(0, 2);
      const start = beginnings().filter(([e]) => !been.includes(e) && !kept.includes(e));
      const parts = [
        been.length && group("recent", "Recent", been.map((e) => row(e, []))),
        kept.length && group("saved", "Saved", kept.map((e) => row(e, []))),
        ...from.map(([label, ps]) => group("from", label, people(ps).map((e) => row(e, [])))),
        !only && start.length > 0 && group("begin", "Good places to begin", start.map(([e, reason]) => row(e, [], reason))),
        !only && days.length > 0 && group("today", days[0].away ? "Birthdays coming up" : "On this day", days.map((d) => row(entryOf("people", d.person.id), [], d.away ? `Born ${d.day} ${d.year}` : `${d.word === "born" ? "Born" : "Died"} on this day in ${d.year}`))),
        !only && been.length + kept.length < 6 && group("families", "Families", SITE.branches.map(([id]) => entryOf("people", id)).filter((e) => e && !been.includes(e) && !kept.includes(e)).map((e) => row(e, []))),
      ].filter(Boolean);
      list.innerHTML = String(html`${parts}`);
      return mark(only && shown.length ? 0 : -1);
    }
    const { groups, tokens, loose } = find(q);
    const other = (e) => !not || e.id !== P[not].person.id;
    const wanted = groups.filter((g) => !scope || scope.includes(g.type)).map((g) => ({ ...g, items: g.items.filter(other) })).filter((g) => g.items.length);
    const total = wanted.reduce((n, g) => n + g.items.length, 0);
    list.innerHTML = total
      ? String(
          html`${loose && html`<p class="label" role="presentation">Nothing is spelled exactly like that. These are close.</p>`}${wanted.map(({ type, items, name = GROUPS[type][0] }) => {
            const some = GROUPS[type][1];
            const most = scope ? 40 : some;
            const part = whole.has(type) ? items : items.slice(0, most);
            const rest = items.length - part.length;
            return group(type, name, html`${part.map((e) => row(e, tokens))}${rest > 0 && html`<div class="hit further" role="option" data-n="${shown.push({ more: type }) - 1}" id="hit-${shown.length - 1}" aria-selected="false">Show ${rest.toLocaleString("en-US")} more</div>`}`);
          })}`,
        )
      : String(html`<div class="nothing"><p class="name">Nothing found for “${q}”</p><p class="soft">Try part of a name, another spelling, a county or a year.</p></div>`);
    if (!only && texts.failed) list.prepend(el(lost("Lives and stories", "label")));
    list.scrollTop = 0;
    mark(total ? 0 : -1);
    say(total ? plural(total, "result") : "No results");
  }
  function mark(n, scroll = true) {
    at = n;
    // A list with nothing to choose isn't a list.
    for (const [name, value] of [["role", "listbox"], ["aria-label", "Results"]]) {
      if (shown.length) list.setAttribute(name, value);
      else list.removeAttribute(name);
    }
    input.setAttribute("aria-expanded", String(shown.length > 0));
    for (const o of $$('[aria-selected="true"]', list)) o.setAttribute("aria-selected", "false");
    const o = n >= 0 && $(`#hit-${n}`, list);
    if (!o) return input.removeAttribute("aria-activedescendant");
    o.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", o.id);
    if (scroll) o.scrollIntoView({ block: "nearest" });
  }
  function choose(n) {
    const e = shown[n];
    if (!e) return;
    if (e.more) {
      whole.add(e.more);
      const top = list.scrollTop;
      draw();
      list.scrollTop = top;
      return mark(n, false);
    }
    onChoose(e);
    box.close();
  }
  input.oninput = () => {
    whole = new Set();
    draw();
  };
  box.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const n = shown.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (n) mark(e.key === "ArrowDown" ? (at + 1) % n : at <= 0 ? n - 1 : at - 1);
    } else if (e.key === "Enter" && e.target === input) {
      e.preventDefault();
      choose(at);
    }
  });
  list.addEventListener("click", (e) => {
    const o = e.target.closest("[role=option]");
    if (o) choose(+o.dataset.n);
  });
  list.addEventListener("pointermove", (e) => {
    const o = e.pointerType === "mouse" && e.target.closest("[role=option]");
    if (o && +o.dataset.n !== at) mark(+o.dataset.n, false);
  });
  box.addEventListener("click", (e) => {
    if (e.target === box || e.target.closest("[data-x]")) {
      box.close();
      return e.target === box && passOn(e);
    }
    const b = e.target.closest("[data-scope]");
    if (!b) return;
    scope = SCOPES.find(([k]) => k === b.dataset.scope)[2];
    for (const x of $$("[data-scope]", box)) x.setAttribute("aria-pressed", String(x === b));
    draw();
    input.focus();
  });
  box.addEventListener("close", () => {
    box.remove();
    onClose?.();
  });
  // iPhones lay the keyboard over the page without telling it. Keep to the part that can be seen.
  const seen = window.visualViewport;
  const fit = () => {
    box.style.setProperty("--seen", `${Math.round(seen.height)}px`);
    box.style.setProperty("--above", `${Math.max(0, Math.round(seen.offsetTop))}px`);
  };
  if (seen) {
    fit();
    for (const change of ["resize", "scroll"]) seen.addEventListener(change, fit);
    box.addEventListener("close", () => ["resize", "scroll"].forEach((change) => seen.removeEventListener(change, fit)), { once: true });
  }
  box.showModal();
  input.value = typed;
  input.focus();
  draw();
  if (!(texts.ready && research.ready) && !only)
    Promise.allSettled([loadTexts(), loadResearch()])
      .then(() => {
        build();
        if (box.isConnected && input.value.trim()) {
          const keep = at;
          draw();
          mark(Math.min(keep, shown.length - 1), false);
        }
      })
      .catch(() => {});
}
export const openSearch = (typed) =>
  palette({
    typed,
    title: "Search the family",
    placeholder: "Name, place, year or record",
    onChoose(e) {
      if (e.act) return e.act();
      if (e.type !== "how") remember(e);
      if (imageIn(e.url)) setTimeout(() => openImage(imageIn(e.url)));
      else setTimeout(() => go(e.url));
    },
  });
// Choose one person. Gives their id, or 0 when the reader closes it.
export const pickPerson = (title, { not } = {}) =>
  new Promise((done) => {
    let id = 0;
    const grandparents = SITE.branches.map(([k]) => P[k]).filter((p) => p.id !== not);
    palette({ title, placeholder: title, only: ["people"], not, from: [["Families", grandparents]], onChoose: (e) => (id = e.id), onClose: () => done(id) });
  });
