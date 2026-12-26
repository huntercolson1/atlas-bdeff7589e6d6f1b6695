// Everything that is particular to Audrey's family: names, wording, and how this data file becomes the shared model.
// The rest of js/ is identical in both family sites.
import { cap, dateText, otherFields, shorten, was, words } from "./names.js";

export const SITE = {
  name: "Audrey",
  title: "Family Tree",
  poss: "her",
  rootSex: "F",
  asOf: "24 December 2026",
  startDepth: 4,
  // Filled in from the data when it loads.
  branches: [],
  display: {},
  records: [
    ["documents", "Documents"],
    ["images", "Photographs and maps"],
    ["files", "Downloads"],
    ["archive", "Archive"],
    ["sources", "Sources"],
    ["notes", "Research notes"],
  ],
  relativesTitle: "Extended family",
  relativesNote:
    "Siblings, cousins, neighbors and other households named in the records. Some entries cover several people. The notes distinguish known relationships from possible ones.",
  imagesNote:
    "Places, ships and events from the family’s history. Open an image to see its credit and original source.",
};

const PERSON_FIELDS =
  "id name years place rel status story issue refs extra image edge events gen side supported kin sex relation_full maiden alt_names birth_date birth_place death_date death_place burial occupation religion military immigration living path_fully_confirmed father_id mother_id child_id spouse_id short family recordScans".split(" ");

const SOURCE_FIELDS = "repository type locator says round branch".split(" ");

const list = (x) => (Array.isArray(x) ? x : x ? [x] : []);
const keys = (text) => String(text || "").split(" ").filter(Boolean);
const yearIn = (text) => +(String(text || "").match(/\b1[5-9]\d\d|20\d\d\b/) || [0])[0];
// The data joins fragments with middle dots. Read them as sentences instead.
export const tidy = (s) =>
  String(s || "")
    .replace(/ · (?=The |A |An |Both )/g, ". ")
    .replace(/ · /g, ", ");
// The data writes "b. c. 1838", "about 1822" and "died before 1938". The site has one way to say each.
const yearsText = (s) =>
  s
    .replace(/^b\. |^Born /, "born ")
    .replace(/^(.+)–\?$/, "born $1")
    .replace(/^d\. /, "died ")
    .replace(/^Possibly /, "possibly ")
    .replace(/^fl\. /, "recorded ")
    .replace(/\babout /g, "c. ")
    .replace(/\bbefore /g, "bef. ")
    .replace(/\bafter /g, "aft. ");
// Someone living is a name in the tree. What the research holds about them stays out of every page, the search and the map.
// "Unknown [First Wife of John Clement]" is the unknown first wife of John Clement
const nameless = (name) => name.replace(/^Unknown \[(.+)\]$/, (all, who) => `Unknown ${who.replace(/\b(?:First|Second|Wife|Husband|Father|Mother)\b/g, (w) => w.toLowerCase())}`).replace(/\s*\((?:possible|probable|candidate)\b.*\)$/i, ""); // "(Candidate Father of …)" is a note, not a name
const LIVING = { years: "", birth: { year: 0, date: "", place: "" }, death: { year: 0, date: "", place: "" }, where: "", burial: "", family: "", portrait: undefined, facts: [], story: "", questions: "", alternatives: [], events: [] };

// ---------- The research as it arrives
// Every round of research writes its rows a little differently: a field is missing, a list is a number, a file is `path` or `pages`.
// This is the only place that knows. Everything after it can rely on one shape. Nothing is guessed: what is missing stays empty, and
// a row that belongs to nobody is set aside and named in `aside`, which tools/check-data.mjs reports.
const text = (x) => (x == null || typeof x === "object" ? "" : String(x));
const rowsOf = (x) => (Array.isArray(x) ? x : x && typeof x === "object" ? Object.values(x) : []).filter((r) => r != null);
const isRow = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const ids = (x) => list(x).filter((k) => k != null && k !== "");
const numbers = (x) => ids(x).map((k) => (isRow(k) ? k.id : k)).map((k) => +String(k).replace(/^\D+/, "")).filter(Boolean);
const refs = (x) => (Array.isArray(x) ? x.flatMap(keys) : keys(text(x)));
const NOT_RATED = "Not rated";

function wholePerson(p, id) {
  return {
    ...p,
    id: +p.id || +id,
    name: nameless(text(p.name)) || "Name not known",
    status: text(p.status) || (+id === 1 ? "Root" : NOT_RATED),
    years: text(p.years),
    place: text(p.place),
    refs: refs(p.refs),
    edge: refs(p.edge),
    alt_names: list(p.alt_names),
    recordScans: list(p.recordScans),
    kin: rowsOf(p.kin).filter((k) => Array.isArray(k) && +k[0]),
    events: rowsOf(p.events)
      .map((e) => (Array.isArray(e) ? e : isRow(e) ? [e.date ?? e.year, e.what ?? e.text, e.sources ?? e.refs] : ["", e, ""]))
      .map(([when, what, from]) => [dateText(text(when)), text(what), refs(from).join(" ")])
      .filter(([when, what]) => when || what),
  };
}
function wholeFamily(raw) {
  const given = raw.family || {};
  const aside = [];
  const people = Object.fromEntries(
    Object.entries(given.people || {})
      .filter(([id, p]) => isRow(p) && (+p.id || +id))
      .map(([id, p]) => [+p.id || +id, wholePerson(p, id)]),
  );
  const stops = rowsOf(raw.stops)
    .map((row) => (Array.isArray(row) ? row : []))
    .map(([year, place, lon, lat, person, what, from, area, label, type]) => {
      // Half a point is no point.
      const point = [lon, lat].every((n) => n != null && n !== "" && Number.isFinite(+n));
      return [+year || yearIn(year), text(raw.display?.places?.[place] || place), point ? +lon : null, point ? +lat : null, +person, text(what), refs(from).join(" "), text(area), text(label), text(type) || "Other"];
    })
    .filter((row) => people[row[4]] || !aside.push(`An event belongs to nobody in the tree: ${row[0] || "no year"}, ${row[1] || "no place"}, ${row[5]}`));
  const tales = rowsOf(raw.tales)
    .map((t) => (Array.isArray(t) ? t : [t.when, t.title, t.text ?? t.para1, t.para2, t.sources, t.people, t.image]))
    .map(([when, title, one, two, from, who, image]) => [text(when), text(title) || "Untitled story", text(one), text(two), refs(from), numbers(who), text(image)]);
  for (const t of tales) for (const id of t[5]) if (!people[id]) aside.push(`The story “${t[1]}” names an unknown person: ${id}`);
  const display = { ...raw.display };
  for (const key of ["familyNote", "portraits", "stories", "scans", "documentKinds"]) display[key] ||= {};
  for (const key of ["questions", "files"]) display[key] ||= [];
  return {
    ...raw,
    display,
    stops,
    tales: tales.map((t) => Object.assign(t, { 5: t[5].filter((id) => people[id]) })),
    aside,
    family: {
      ...given,
      people,
      alternatives: rowsOf(given.alternatives).map((a) => ({ ...a, proposed: text(a.proposed) || "Name not known", issue: text(a.issue), refs: refs(a.refs) })),
      collateral: rowsOf(given.collateral).map((c) => ({ ...c, name: text(c.name) || "Name not known", relation: text(c.relation), why_it_matters: text(c.why_it_matters), sources: refs(c.sources), ids: numbers(c.ids) })),
    },
  };
}
// Some records are titled with the name of their file: "… · 1850 tn dekalb p284 milly stricklin". It reads better as "1850, Tennessee,
// DeKalb, page 284, Milly Stricklin". Nothing is added: capitals come from the names and places the research spells out elsewhere.
const STATES = { ar: "Arkansas", ca: "California", ia: "Iowa", il: "Illinois", ks: "Kansas", ky: "Kentucky", mo: "Missouri", nc: "North Carolina", ny: "New York", oh: "Ohio", ok: "Oklahoma", pa: "Pennsylvania", tn: "Tennessee", va: "Virginia" };
const NUMBERED = { p: "page", pg: "page", n: "image", img: "image", ed: "district" };
// Sheets of many small frames, rows of page headings and quick tries: made while searching, told by how their files are named.
const WORKING = /^(hdr\d*|names|edges|contact|sheet|view_screen|s1[5-9]\d\d|m[5-9]\d\d)_|[_-](probe\d*|contact)\b/i;
const MADE = [[/^hdr\d*_/i, "page headings"], [/^names_/i, "columns of names"], [/^edges_/i, "page edges"], [/^(crop|zoom|tight)_/i, "detail"], [/^(sheet|contact|s1[5-9]\d\d|m[5-9]\d\d)_/i, "contact sheet"], [/^view_screen_/i, "screen view"]];
const SHORT = { cont: "continued", idx: "index", bap: "baptisms" };
function speller(texts) {
  const forms = new Map();
  for (const word of texts.join(" ").match(/\p{Lu}[\p{L}’']+/gu) || []) if (/\p{Ll}/u.test(word)) {
    const at = forms.get(word.toLowerCase()) || forms.set(word.toLowerCase(), new Map()).get(word.toLowerCase());
    at.set(word, (at.get(word) || 0) + 1);
  }
  const known = (word) => [...(forms.get(word.toLowerCase()) || [])].sort((a, b) => b[1] - a[1])[0]?.[0];
  const short = (word) => (/^(sr|jr|wm)$/i.test(word) ? cap(word.toLowerCase()) : word.toUpperCase());
  const one = (word) => (/^[a-z]{1,2}\d+$/i.test(word) ? word.toUpperCase() : /\d/.test(word) ? word : word.length < 3 ? short(word) : known(word) || cap(word));
  // "hlunsford" is H Lunsford and "acescott" Ace Scott: a surname of the tree after initials or a first name that the research uses
  return (word, surnames) => {
    const last = !known(word) && surnames.find((n) => word.length > n.length && word.toLowerCase().endsWith(n) && (word.length - n.length < 3 || known(word.slice(0, -n.length))));
    return last ? `${one(word.slice(0, -last.length))} ${one(last)}` : one(word);
  };
}
function fileTitle(filename, spell, surnames) {
  const made = MADE.find(([form]) => form.test(filename))?.[1];
  const words = filename.replace(/\.\w+$/, "").replace(/^(crop|zoom|tight|hdr\d*|names|edges|contact|sheet|view_screen)_/i, "").replace(/^s(?=1[5-9]\d\d_)/i, "").split(/[_\s]+|-(?=[a-z])|(?<=[a-z])-/i).filter(Boolean);
  let year = "";
  const parts = [];
  const run = []; // words that belong together: a name, a township
  const close = () => run.length && parts.push(run.splice(0).join(" "));
  for (const [i, word] of words.entries()) {
    const dated = !year && word.match(/^([a-z]{2})?(1[5-9]\d\d)$/i);
    const numbered = word.match(/^(pg|p|n|img|ed)(\d[\d-]*)$/i);
    if (dated && (!dated[1] || STATES[dated[1].toLowerCase()])) {
      year = dated[2];
      if (dated[1]) parts.push(STATES[dated[1].toLowerCase()]);
    } else if (numbered) close(), parts.push(`${NUMBERED[numbered[1].toLowerCase()]}${/-/.test(numbered[2]) ? "s" : ""} ${numbered[2].replace("-", "–")}`);
    else if (year && i < 3 && STATES[word.toLowerCase()]) close(), parts.push(STATES[word.toLowerCase()]);
    else run.push(word.replace(/^(cont|idx|bap)(\d*)$/i, (_, w, n) => [SHORT[w.toLowerCase()], n].filter(Boolean).join(" ")).replace(/^[^ ]+$/, (w) => (Object.values(SHORT).includes(w) ? w : spell(w, surnames))));
  }
  close();
  return cap([year, ...parts, made].filter(Boolean).join(", "));
}
function wholeResearch(raw, names, living) {
  const given = raw.family || {};
  const context = given.context_essays || {};
  const notes = (x) => rowsOf(x).map((n) => (isRow(n) ? { ...n, note: text(n.note) } : { branch: "", note: text(n) }));
  const essays = (x) => rowsOf(x).map((e) => ({ ...e, id: text(e.id) || slugOf(e.title), title: text(e.title) || "Untitled", essay: text(e.essay), sources: refs(e.sources) }));
  const row = (x) => (Array.isArray(x) ? x : isRow(x) ? [x.title, x.where, x.url] : [x]).map(text);
  // The first rounds list the files of a record in `pages`, the sixth names one in `path`.
  const spell = speller([...Object.values(names), ...Object.values(given.sources || {}).flat().map(text).filter((t) => !/^https?:/.test(t))]);
  const surnames = [...new Set(Object.values(names).map((n) => n.split(" ").at(-1).toLowerCase()))].filter((n) => /^\p{L}{4,}$/u.test(n)).sort((a, b) => b.length - a.length);
  // Only for a record that the research gave no title of its own
  const untitled = (a, filename) => filename && [text(a.title)].some((t) => !t || t === filename || t.endsWith(` · ${filename.replace(/\.\w+$/, "").replaceAll("_", " ")}`));
  // A picture that is kept back is called like the others kept back for the same reason, "Bavarian parish registers · …"
  const kept = new Map(rowsOf(raw.archive).filter((a) => !a.path && !a.pages?.length && a.rights && !untitled(a, text(a.filename)) && / · /.test(a.title)).map((a) => [a.rights, a.title.split(" · ")[0]]));
  const nameOf = (a, filename, pages) => {
    if (!untitled(a, filename)) return "";
    const title = fileTitle(filename, spell, surnames);
    return title && !pages.length && kept.has(a.rights) ? `${kept.get(a.rights)} · ${title}` : title;
  };
  const rowsIn = rowsOf(raw.archive).map((a, i) => {
    const pages = ids(a.pages?.length ? a.pages : a.path).map(text);
    const filename = text(a.filename) || (pages[0] || "").split("/").pop();
    return { ...a, id: a.id ?? `row${i + 1}`, title: text(a.name) || nameOf(a, filename, pages) || text(a.title) || "Untitled", working: a.working === true || (pages.length > 0 && untitled(a, filename) && WORKING.test(filename)), branch: text(a.branch) || "Other", filename, rights: text(a.rights), reason: text(a.reason), note: text(a.note), keys: refs(a.keys), people: numbers(a.people), pages };
  });
  // Working images are all there, in a group of their own at the end.
  const archive = [...rowsIn.filter((a) => !a.working), ...rowsIn.filter((a) => a.working).map((a) => ({ ...a, collection: a.branch, branch: "Working images" }))];
  // The first notebooks hold every entry in full. Those of the sixth round name people by number, stories and relatives by title, and
  // only count links and couples. Entries stay entries; what is only counted or named becomes a plain fact.
  // Someone living is a name here too: what happened to them, and whom they married, stays out.
  const aliveIds = new Set(living.map((p) => p.id));
  const aliveNames = new Set(living.flatMap((p) => [p.name, ...list(p.alt)]).map(text).filter(Boolean));
  const isAlive = (x) => aliveIds.has(+x.id) || aliveNames.has(text(x.name));
  const notebooks = rowsOf(raw.branches).map((b, i) => {
    const entries = (key, read) => (Array.isArray(b[key]) ? b[key] : []).filter((x) => x != null).map((x) => (isRow(x) ? x : read(x)));
    const counted = (key, label) => (Array.isArray(b[key]) || !text(b[key]) ? null : [label, text(b[key])]);
    // A link that doesn't name both people can't be drawn as one. What it says is kept as a fact.
    const joins = (l) => text(l.parent) && text(l.child);
    const unnamed = entries("links", (what) => ({ reasoning: text(what) })).filter((l) => !joins(l) && text(l.reasoning)).map((l) => ["Parent and child", text(l.reasoning)]);
    return {
      ...b,
      id: text(b.id) || `notebook-${i + 1}`,
      title: text(b.title) || "Untitled notebook",
      note: text(b.note),
      round: +b.round || 0,
      sources: refs(b.sources),
      people: entries("people", (id) => ({ id: numbers(id)[0] || null, name: names[numbers(id)[0]] || text(id) })).map((x) => (isAlive(x) ? { ...x, events: [], facts: [] } : x)),
      stories: entries("stories", (title) => ({ title: text(title) })),
      collateral: entries("collateral", (name) => ({ name: text(name) })),
      candidates: entries("candidates", (name) => ({ name: text(name) })),
      links: entries("links", (what) => ({ reasoning: text(what) })).filter(joins),
      spouses: entries("spouses", (what) => ({ note: text(what) })).filter((x) => !aliveNames.has(text(x.a)) && !aliveNames.has(text(x.b))),
      logs: entries("logs", (what) => ({ result: text(what) })),
      counted: [counted("people", "People"), counted("links", "Parents and children"), counted("spouses", "Couples"), counted("logs", "Search log"), ...unnamed].filter(Boolean),
    };
  });
  return {
    ...raw,
    archive,
    branches: notebooks,
    images: raw.images || {},
    plates: Object.fromEntries(Object.entries(raw.plates || {}).filter(([, p]) => p?.filename).map(([id, p]) => [id, { ...p, title: text(p.title) || p.filename, attribution: text(p.attribution) }])),
    documents: rowsOf(raw.documents)
      .filter(Array.isArray)
      .map(([source, year, kind, title, what, images, who, more]) => [text(source), text(year), text(kind), text(title) || "Untitled", text(what), ids(images), numbers(who), refs(more)]),
    family: {
      sources: Object.fromEntries(Object.entries(given.sources || {}).map(([id, s]) => [id, row(s)]).map(([id, [title = "", where = "", url = ""]]) => [id, [title || id, where, url]])),
      detail: given.detail || {},
      conflicts: notes(given.conflicts),
      dead_ends: notes(given.dead_ends),
      next_steps: notes(given.next_steps),
      context_essays: {
        military_histories: essays(context.military_histories),
        immigration_and_regional_essays: essays(context.immigration_and_regional_essays),
        historical_timeline: rowsOf(context.historical_timeline).map((e) => ({ ...e, event: text(e.event) || "Not described", sources: refs(e.sources), people: numbers(e.people) })),
        surname_origins: rowsOf(context.surname_origins).filter((x) => text(x.surname)),
      },
    },
  };
}
const slugOf = (s) => text(s).toLowerCase().replace(/[^a-z0-9]+/g, "-") || "note";

export function readFamily(raw) {
  raw = wholeFamily(raw);
  const data = raw.family;
  // The page is sent only a name and a place in the tree for someone living, so the lists of a full profile are missing.
  const rows = Object.values(data.people).map((p) => ({ refs: [], events: [], ...p }));
  const people = rows.map((p) => {
    const years = p.years || "";
    // Where a profile has no separate date, its years say it, with the same doubt: "about 1815–1892".
    const bornOnly = /^(b\.|born|possibly|likely) ?/i.test(years);
    const [from, to = ""] = /^(d\.|died|fl\.)/i.test(years) ? [""] : bornOnly ? [years.replace(/^(b\.|(possibly |likely )?born) /i, "")] : years.split("–");
    const event = (date, said, place) => ({ year: yearIn(date) || yearIn(said), date: dateText(yearIn(said) && !yearIn(date) ? said : date || ""), place }); // "unknown" beside "after 1786" is after 1786
    return {
      id: p.id,
      ids: [p.id],
      key: String(p.id),
      name: p.name,
      short: p.short || shorten(p.name, p.maiden || ""),
      sex: p.sex,
      branch: "",
      living: p.living,
      years: yearsText(years),
      birth: event(p.birth_date, from, (p.birth_place || "").replace(/ \([^()]*\bper \p{Lu}\p{L}+ \d{4}\)$/u, "")), // who says so belongs to the sources
      death: event(p.death_date, to, p.death_place),
      where: (p.place || "").replace(/ · likely$/, " (likely)").replace(/ · /g, " and "),
      burial: p.burial,
      maiden: p.maiden,
      alt: words([...list(p.alt_names), p.extra]).filter((n) => n !== p.name && n !== p.maiden),
      // What to print as other names. `alt` also holds loose search words.
      aka: words(list(p.alt_names)).filter((n) => n !== p.name && n !== p.maiden),
      alternatives: data.alternatives
        .filter((a) => a.child === p.id)
        .map((a) => ({ name: a.proposed, text: a.issue, sources: a.refs })),
      family: raw.display.familyNote[p.id] || p.family || "",
      portrait: raw.display.portraits[p.id],
      facts: [
        ["Work", list(p.occupation)],
        ["Military service", p.military],
        ["Migration", p.immigration],
        ["Religion", p.religion],
        ...otherFields(p, PERSON_FIELDS),
      ],
      story: p.story,
      notes: "",
      conflicts: "",
      questions: p.issue,
      events: p.events.map(([year, text, refs]) => ({
        year: yearIn(year),
        date: String(year),
        type: "",
        place: "",
        text,
        sources: keys(refs),
      })),
      sources: words([...p.edge, ...p.refs, ...p.events.flatMap((e) => keys(e[2]))]),
      images: words([p.image, ...list(p.recordScans)]),
      notebooks: [],
      ...(p.living && { ...LIVING, alt: words(list(p.alt_names)).filter((n) => n !== p.name && n !== p.maiden) }),
    };
  });
  const positions = Object.fromEntries(
    rows.map((p) => [p.id, { status: p.status, proven: p.id === 1 || p.supported, solid: p.path_fully_confirmed }]),
  );
  const links = rows
    .filter((p) => p.id > 1)
    .map((p) => ({ parent: p.id, child: p.id >> 1, reasoning: "", conflicts: "", caution: "", sources: p.edge }));
  const unions = rows.flatMap((p) =>
    p.kin
      .filter(([other]) => p.id < other)
      .map(([other, label]) => ({
        a: p.id,
        b: other,
        label: { Spouse: "Marriage", "Marriage index": "Named together in the marriage index" }[label] || "Parents together",
        date: "",
        place: "",
        note: "",
        status: "",
        sources: [],
      })),
  );
  const relatives = data.collateral.map((c, i) => ({
    n: i,
    url: `#people/kin/${i + 1}`,
    name: c.name,
    // Some entries repeat the name in brackets where the research had a number: "Pearl (Pearl)".
    relation: cap(c.relation).replace(/(\p{Lu}[\p{L}.]+(?: \p{Lu}[\p{L}.]+)+)(\??) \(\1\)/gu, "$1$2"),
    life: "",
    notes: c.why_it_matters,
    branch: c.branch,
    sources: c.sources,
    people: c.ids,
  }));
  const stories = raw.tales.map(([when, title, one, two, sources, ids, image], i) => {
    const shown = raw.display.stories[was(title)] || {};
    return {
      n: i + 1,
      title: raw.display.titles?.[was(title)] || title,
      when: tidy(raw.display.whens?.[was(when)] || when),
      branch: "",
      text: [one, two],
      people: ids,
      sources,
      caution: /lead|open question/i.test(when)
        ? "This story follows a possible connection that hasn’t been proven."
        : "",
      images: words(shown.images || [image]),
      background: words([shown.background]),
    };
  });
  // The research files a brother’s death or a child’s birth on the map under the person it helps to prove. It is an event in the
  // family, not that person’s own. Rows about someone living are left out, and so are births that name them.
  const lives = people.filter((p) => p.living).flatMap((p) => [p.name, p.short]);
  const stops = raw.stops
    .filter((row) => !data.people[row[4]].living)
    .map((row) => {
      const { birth, death } = people.find((p) => p.id === row[4]);
      const own = { Birth: birth.year, Death: death.year }[row[9]];
      return own && Math.abs(own - row[0]) > 10 ? Object.assign([...row], { 9: "Family" }) : row;
    })
    .filter((row) => row[9] !== "Family" || !lives.some((name) => row[5].includes(name)));
  return { people, positions, links, unions, relatives, stories, stops, display: raw.display, aside: raw.aside };
}

export function readResearch(raw, family) {
  raw = wholeResearch(raw, Object.fromEntries(family.people.map((p) => [p.id, p.name])), family.people.filter((p) => p.living));
  const { sources: cited, detail, conflicts, dead_ends, next_steps, context_essays: context } = raw.family;
  const sources = Object.entries(cited).map(([id, [title, where, url]]) => {
    const d = detail[id] || {};
    // Later rounds put what they found where the archive's name belongs, and name the archive under "repository"
    const found = d.repository && d.says && where.length > 90 && where.slice(0, 60) === d.says.slice(0, 60) ? where : "";
    const says = (found.length > (d.says || "").length ? found : d.says || "").replace(/^([^]{900,}[^\s.!?)\]”"’'])$/, (all) => all.replace(/\s+\S*$/, "…")); // some reports stop in the middle of a sentence
    return {
      id,
      title: tidy(title),
      where: tidy(found ? d.repository : where),
      url,
      branch: "",
      year: "",
      kind: "",
      summary: says && (found || says !== where) ? says : "",
      facts: [
        ["Repository", d.repository],
        ["Where to look", d.locator && d.locator !== where ? d.locator : ""],
        ["Source type", d.type ? d.type[0].toUpperCase() + d.type.slice(1) : ""],
        ...otherFields(d, SOURCE_FIELDS),
      ],
      transcription: "",
      significance: "",
      citation: "",
      rights: "",
    };
  });
  const image = (id, file, title, caption, url, extra) => ({
    id,
    file,
    title,
    caption,
    url: url || "",
    group: "",
    kind: "Record",
    people: family.people.filter((p) => p.images.includes(id)).map((p) => p.id),
    sources: [],
    ...extra,
  });
  const gallery = Object.entries(raw.plates).map(([id, p]) =>
    image(id, `scans/context/${p.filename}`, p.title.replaceAll(" — ", ", "), p.attribution, p.source_url, {
      kind: "Photograph or map",
      ...(p.people && { people: p.people, sources: p.sources || [] }), // the site’s own, in _data/ours.json
    }),
  );
  const crops = Object.entries(family.display.scans).filter(([, key]) => cited[key]).map(([id, key]) =>
    image(id, `scans/${id}${id === "linton1922" ? ".png" : ".jpg"}`, tidy(cited[key][0]), tidy(cited[key][1]), cited[key][2], {
      sources: [key],
    }),
  );
  // The archive lists the photographs and maps too. Each picture is one picture, so the page points at the one above.
  const shown = new Map(gallery.map((x) => [x.file, x]));
  const pageId = (a, file, i) => (/\.(?:jpe?g|webp|png)$/i.test(file) ? shown.get(file)?.id || `archive${a.id}_${i}` : "");
  for (const a of raw.archive)
    for (const file of a.pages)
      if (shown.has(file)) {
        const x = shown.get(file);
        x.sources = words([...x.sources, ...a.keys]);
        x.people = [...new Set([...x.people, ...a.people])];
      }
  const pages = raw.archive.flatMap((a) =>
    a.pages
      .map((file, i) => [pageId(a, file, i), file, i])
      .filter(([id, file]) => id && !shown.has(file))
      .map(([id, file, i]) =>
        image(
          id,
          file,
          a.pages.length > 1 ? `${a.title}, page ${i + 1}` : a.title,
          [a.note, a.note ? "" : (a.collection || a.branch).replaceAll(" · ", ", "), a.rights].filter(Boolean).join(a.note ? " " : ". "),
          cited[a.keys[0]]?.[2],
          { sources: a.keys, people: [...new Set([...family.people.filter((p) => p.images.includes(id)).map((p) => p.id), ...a.people.filter((n) => family.people.some((p) => p.id === n))])], group: a.branch, working: a.working },
        ),
      ),
  );
  const documents = raw.documents.map(([source, year, kind, title, text, images, people, more], i) => ({
    n: i,
    year,
    kind: family.display.documentKinds[kind] || kind,
    title,
    text: tidy(text),
    images,
    people,
    sources: [source, ...more],
  }));
  for (const doc of documents)
    for (const id of doc.images) {
      const found = [...crops, ...pages].find((x) => x.id === id);
      if (found) found.people = [...new Set([...found.people, ...doc.people])];
    }
  for (const book of raw.branches)
    for (const p of book.people) family.people.find((x) => x.id === p.id)?.notebooks.push(book.id);
  const question = ({ title, text, people, status = "Open", result = "", next = "", sources = [] }, i) => ({
    n: i,
    url: `#records/question/${i}`,
    title,
    status,
    branch: "",
    text,
    result,
    next,
    people,
    sources,
  });
  return {
    sources,
    images: [...crops, ...pages, ...gallery],
    gallery,
    sizes: raw.images,
    bytes: raw.downloads || {},
    documents,
    archive: raw.archive.map((a) => ({
      id: a.id,
      title: tidy(a.title),
      branch: a.branch,
      collection: a.collection || a.branch,
      working: a.working,
      filename: a.filename,
      rights: a.rights,
      reason: a.reason,
      sources: a.keys,
      pages: a.pages.map((path, i) => ({
        file: path,
        image: pageId(a, path, i),
      })),
    })),
    notebooks: raw.branches,
    questions: family.display.questions.map(question),
    log: [],
    lists: [
      ["Conflicting evidence", conflicts],
      ["Unsuccessful searches", dead_ends],
      ["Records to look for", next_steps],
    ],
    essays: [...context.military_histories, ...context.immigration_and_regional_essays],
    timeline: context.historical_timeline.map((e) => ({
      ...e,
      people: e.people,
    })),
    surnames: context.surname_origins,
    files: family.display.files,
  };
}

