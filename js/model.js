// The shared model. site.js turns each family's data file into plain records; everything here is the same for both.
import { SITE, readFamily, readResearch } from "./site.js";
import { bare, cap, firstName, own, placeName, numbered, placeText, plain, plainly, reword, surname, speak, tagged, untagged, was } from "./names.js";

// ---------- Positions
// People are numbered so that n's father is 2n and mother is 2n + 1. The starting person is 1.
// When two lines share an ancestor, one person holds two positions, and each path has its own evidence.
export const P = Object.create(null); // position -> person as seen from that position
export const everyone = []; // each person once, ordered by position
export const stops = []; // dated events with a place
export const relatives = [];
export const stories = [];
export const aside = []; // rows of the research that belong to nobody, for tools/check-data.mjs

export const genOf = (id) => 31 - Math.clz32(id);
export const childOf = (id) => id >> 1;
export const parentsOf = (id) => [id * 2, id * 2 + 1].filter((k) => P[k]);
export const lineTo = (id) => {
  const line = [];
  for (let k = id; k; k >>= 1) line.push(k);
  return line; // the person first, the starting person last
};
export const isAbove = (id, base) => lineTo(id).includes(base);
export const sideOf = (id) => (id < 2 ? "" : id.toString(2)[1] === "0" ? "p" : "m");
export const isMale = (id) => (id === 1 ? SITE.rootSex === "M" : id % 2 === 0);
export const maxGen = () => everyone.reduce((most, p) => Math.max(most, ...p.ids.map(genOf)), 0);

const read = async (name) => {
  const response = await fetch(`data/${name}.json?v=${VERSION}`);
  if (!response.ok) throw new Error(`Could not load ${name} (${response.status})`);
  const raw = await response.json();
  if (name === "family") for (const [id, p] of Object.entries((raw.family || raw).people || {})) if (p?.name) numbered.set(+(p.id ?? id), p.name);
  // Texts the site says in plainer words than the research, from _data/plain.json
  for (const [key, text] of Object.entries(raw.plain || {})) plainly.set(key, text);
  return raw;
};
const load = async (name) => speak(await read(name));
const VERSION = new URL(document.querySelector('script[type="module"]')?.src || location.href).searchParams.get("v") || "";

let family;
let first; // the first data file, until the long texts have joined it
export async function loadFamily() {
  const raw = (first = await load("family"));
  // Births and deaths that only the profiles name, from _data/vitals.json (tools/vitals.mjs)
  raw.stops = [...raw.stops, ...(raw.vitals || [])];
  family = readFamily(raw);
  aside.push(...(family.aside || []));
  SITE.display = family.display;
  for (const person of family.people) {
    if (person.maiden === "Unknown") person.maiden = "";
    person.surname = surname(person);
    if (!/\p{L}/u.test(person.surname || "")) person.surname = ""; // "Margaret [?]" has none that anyone knows
    person.first = firstName(person.name);
    // "Unknown Father of Anna S. Brooks": a place in the tree that nobody has a name for
    person.unknown = /^Unknown\b/.test(person.name);
    person.unions = [];
    person.stories = [];
    person.stops = [];
    for (const id of person.ids)
      P[id] = Object.assign(Object.create(person), family.positions[id], {
        id,
        person,
        side: sideOf(id),
        gen: genOf(id),
        link: null,
      });
    everyone.push(P[person.id]);
  }
  everyone.sort((a, b) => a.id - b.id);
  // Two women with one name: she who only has her husband's is "Mrs. Bridget Winder", the other was born a Winder.
  const twins = new Map();
  for (const p of everyone) twins.set(p.short, (twins.get(p.short) || 0) + 1);
  for (const p of everyone) if (twins.get(p.short) > 1 && !p.maiden && /\((?:—|Unknown)\)/.test(p.name)) p.person.short = `Mrs. ${p.short}`;
  for (const p of everyone) if (p.unknown && P[childOf(p.id)]) p.person.first = `${own(P[childOf(p.id)].first)} ${isMale(p.id) ? "father" : "mother"}`;
  for (const p of everyone) if (/^Unknown (?:father|mother|(?:first |second )?(?:wife|husband))/i.test(p.name)) p.person.short = p.first;
  if (!numbered.size) for (const id in P) tagged.set(+id, P[id].person);
  // The four grandparents name the branches.
  SITE.branches = [4, 5, 6, 7].filter((id) => P[id]).map((id) => [id, P[id].maiden || P[id].surname]);
  for (const p of everyone) p.person.branch ||= branchOf(p.id)?.[1] || "Family";
  for (const link of family.links) {
    // A shared ancestor has the same link in both positions.
    for (const id of P[link.parent]?.person.ids || [])
      if (P[id >> 1]?.person === P[link.child]?.person) P[id].link = link;
  }
  for (const union of family.unions) {
    for (const [me, other] of [
      [union.a, union.b],
      [union.b, union.a],
    ])
      P[me]?.person.unions.push({ ...union, partner: other });
  }
  toldHere(raw, family).forEach((story, order) => {
    // Its own drawing, from _data/drawings/<story number>.json, when there is one
    const drawing = raw.drawings?.[story.n];
    stories.push({ ...story, ...retelling(story, raw.more), order, url: `#stories/${story.n}`, drawing: Array.isArray(drawing?.marks) ? drawing : null });
    for (const id of story.people) P[id]?.person.stories.push(stories.at(-1));
  });
  relatives.push(...family.relatives);
  family.stops.forEach((row, n) => stops.push(readStop(row, n)));
  for (const stop of stops) P[stop.person].person.stops.push(stop);
  return family;
}

// The stories of the research, then those written for the site in _data/added.json. These carry their own number, from 1001 on,
// so a story that the research adds later never takes their address.
const toldHere = (raw, { stories }) => [...stories, ...(raw.added || []).map((s) => ({ when: "", branch: "", caution: "", people: [], sources: [], images: [], background: [], ...s, text: [], added: true }))];
// A story in its new words, from _data/more.json, or one that was written in parts: search, print and the page read this text;
// `was` keeps the words a retelling was written from.
function retelling(story, more) {
  const { parts = [], of = "" } = story.added ? story : more?.[story.n] || {};
  const text = parts.length ? parts.flatMap((part) => [part.title, part.text]).filter(Boolean) : story.text;
  // The sources of the parts come first, in the order the story uses them.
  const sources = [...new Set([...parts.flatMap((part) => part.sources || []), ...(story.sources || [])])];
  return { text, was: story.text, parts, of, sources };
}

// ---------- The long texts: lives, notes, stories, and why a link is believed
// They come in data/texts.json, so that the tree does not wait for them. That file has the shape of data/family.json and holds only
// what is missing there. Until it is here these fields are empty: a page that shows them waits for loadTexts(), or for loadResearch().
export const texts = { ready: false, failed: false };
let reading;
export function loadTexts() {
  return (reading ??= load("texts")
    .then((more) => {
      const raw = join(reword(first), more);
      const whole = readFamily(raw);
      const full = new Map(whole.people.map((p) => [p.id, p]));
      for (const person of family.people) for (const key of ["story", "notes", "earlier", "conflicts", "questions", "events", "sources", "facts"]) person[key] = full.get(person.id)[key];
      whole.links.forEach((link, i) => Object.assign(family.links[i], link));
      // The events came with the first file, before their plain wording was here.
      whole.stops.forEach((row, n) => {
        const { text, search } = readStop(row, n);
        Object.assign(stops[n], { text, search });
      });
      whole.relatives.forEach(({ notes, relation }, i) => Object.assign(relatives[i], { notes, said: relation }));
      const told = toldHere(raw, whole);
      for (const story of stories) Object.assign(story, retelling(told.find((s) => s.n === story.n), raw.more));
      if (research.ready) citePeople();
      first = null;
      Object.assign(texts, { ready: true, failed: false });
      return texts;
    })
    .catch((error) => {
      reading = null;
      texts.failed = true;
      throw error;
    }));
}
// What both files hold must be the same. If not, the site was published anew while this page was open, and a text could land on
// someone else.
function join(into, more) {
  for (const [key, value] of Object.entries(more)) {
    const here = into[key];
    if (here && typeof here === "object") join(here, value);
    else if ((here != null && here !== "" && here !== value) || (Array.isArray(into) && here == null && value != null)) throw Object.assign(new Error("The texts belong to another version of the site"), { newer: true });
    else into[key] = value;
  }
  return into;
}

// ---------- Research: sources, scans and notes
export const research = { ready: false };
// "Public domain (PD-old-100)": the code is Wikimedia’s own, and the words before it say the same.
const LICENCE = / \(PD-[\w-]+\)| \/ PD-[\w-]+(?=\))/g;
let pending;
// "#57" becomes a name in the records. Whom a search was about is noted first, because the log finds its people by their numbers.
function nameNumbers({ sources, questions, log }) {
  const keep = /transcription|citation|^(?:id|url|sources|against|people|n)$/;
  for (const l of log) {
    const people = [...`${was(l.title)} ${was(l.text)}`.matchAll(/#(\d+)/g)].map((m) => +m[1]).filter((n) => P[n]);
    if (people.length) l.people = [...new Set(people.map((n) => P[n].person.id))].sort((a, b) => a - b);
  }
  const walk = (node) => {
    for (const key in node)
      if (typeof node[key] === "string") node[key] = keep.test(key) ? node[key] : untagged(node[key]);
      else if (node[key] && typeof node[key] === "object" && !keep.test(key)) walk(node[key]);
  };
  [sources, questions, log].forEach(walk);
}
export function loadResearch() {
  // Who cites a source is partly said by the long texts. Without them the records still open.
  return (pending ??= Promise.all([read("research"), loadTexts().catch(() => null)])
    .then(([raw]) => {
      speak(raw); // after the long texts, which bring the plain wording
      Object.assign(research, readResearch(raw, family));
      if (tagged.size) nameNumbers(research);
      for (const book of research.notebooks || []) book.title = branchLabel(book.title);
      // Titles that are only the name of a file, and the words for the downloads, are given in _data/display.json.
      for (const x of [...research.archive, ...research.images]) {
        x.title = SITE.display.titles?.[was(x.title)] || x.title;
        for (const key of ["rights", "caption"]) if (x[key]) x[key] = String(x[key]).replace(LICENCE, "");
      }
      for (const x of research.files) Object.assign(x, SITE.display.downloads?.[x.file]);
      research.readings = raw.readings || {}; // the text of documents, read by a computer, by image file
      research.byId = Object.fromEntries(research.sources.map((s) => [s.id, s]));
      research.image = Object.fromEntries(research.images.map((i) => [i.id, i]));
      for (const s of research.sources) Object.assign(s, { people: new Set(), images: [], stories: [] });
      citePeople();
      for (const stop of stops) cite(stop.sources, "people", P[stop.person].person.id);
      for (const image of [...research.images, ...research.gallery]) cite(image.sources, "images", image.id);
      for (const story of stories) cite(story.sources, "stories", story);
      research.ready = true;
      return research;
    })
    .catch((error) => {
      pending = null;
      throw error;
    }));
}
function cite(ids, key, value) {
  for (const id of ids) {
    const s = research.byId[id];
    if (s) s[key] instanceof Set ? s[key].add(value) : s[key].includes(value) || s[key].push(value);
  }
}
function citePeople() {
  for (const { person } of everyone) {
    cite(person.sources, "people", person.id);
    for (const e of person.events) cite(e.sources, "people", person.id);
    for (const id of person.ids) if (P[id].link) cite(P[id].link.sources, "people", person.id);
  }
}
export const sizeOf = (file) => research.sizes?.[file] || [4, 3];
export const thumbOf = (file) => "thumbs/" + file.replace(/\.\w+$/, ".webp");
export const smallOf = (file) => "thumbs/small/" + file.replace(/\.\w+$/, ".webp");

// ---------- Kinship
export const GENERATIONS = (gen) =>
  gen === 0
    ? SITE.name
    : gen === 1
      ? "Parents"
      : gen === 2
        ? "Grandparents"
        : gen === 3
          ? "Great-grandparents"
          : gen === 4
            ? "Great-great-grandparents"
            : `${gen - 2}× great-grandparents`;
export function relation(id) {
  const gen = genOf(id);
  const male = isMale(id);
  if (!gen) return "Starting person";
  if (gen === 1) return male ? "Father" : "Mother";
  const base = male ? "grandfather" : "grandmother";
  return cap(gen === 2 ? base : gen === 3 ? `great-${base}` : gen === 4 ? `great-great-${base}` : `${gen - 2}× great-${base}`);
}
export const sideName = (side) => (side === "p" ? "father’s side" : side === "m" ? "mother’s side" : "both sides");
export function fullRelation(p) {
  if (p.id === 1) return "Starting person";
  const word = p.proven ? relation(p.id) : "Possible " + relation(p.id).toLowerCase();
  return p.gen === 1
    ? `${own(SITE.name)} ${word.toLowerCase()}`
    : `${word} on ${SITE.poss} ${sideName(p.side)}`;
}
// "father of Annabell, mother of John, father of Hunter"
export const descent = (id) =>
  lineTo(id)
    .slice(1)
    .map((k, i, line) => ({ word: isMale(i ? line[i - 1] : id) ? "father" : "mother", id: k }));
export const branchOf = (id) => SITE.branches.find(([root]) => id > 3 && isAbove(id, root));
// Scans whose file ends before the page does, listed in _data/display.json. tools/check-data.mjs compares the list with the files.
export const cutNote = (file) => (SITE.display.cutScans?.some((path) => file?.endsWith(path)) ? "This scan is incomplete. The rest of the page is missing from the file we have." : "");
export const branchLabel = (name) => SITE.display.branchNames?.[name] || name;

// Which of the grandparents’ families someone belongs to: 1, 2, 3, 4, or 0 for the starting person and the parents.
export const familyOf = (id) => SITE.branches.findIndex(([root]) => id > 3 && isAbove(id, root)) + 1;

// ---------- Evidence
// Two separate questions: how sure is the link to this person’s child, and does the whole path to the starting person hold?
// A line shows the first. The panel and the page answer both in words.
const LEVELS = ["Confirmed", "Highly probable", "Probable", "Conditional", "Speculative", "Unresolved"];
export const levels = () => {
  const found = new Set(everyone.map((p) => p.status).filter((s) => s !== "Root"));
  return [...LEVELS.filter((l) => found.has(l)), ...[...found].filter((l) => !LEVELS.includes(l))];
};
const LINES = { Root: "solid", Confirmed: "solid", "Highly probable": "solid", Probable: "thin", Conditional: "thin" };
export const lineStyle = (p) => LINES[p.status] || "dashed";
const SAYS = {
  Confirmed: "We’re sure about this one.",
  "Highly probable": "Very likely right, with a little room for doubt.",
  Probable: "This is likely, but we don’t have everything we’d need to be sure.",
  Conditional: "The records mention this, but it hasn’t been confirmed yet.",
  Speculative: "This is possible, but nothing we’ve found proves it.",
  Unresolved: "We’re missing records here, or the ones we have point somewhere else.",
};
export const levelText = (level) => SAYS[level] || "Still being researched.";
const STRONG = ["Root", "Confirmed", "Highly probable"];
export const isStrong = (p) => STRONG.includes(p.status);
// The first uncertain step between this person and the starting person, if it isn’t their own.
export const weakLink = (id) =>
  lineTo(id)
    .slice(1)
    .find((k) => !isStrong(P[k]));
export function evidence(p) {
  if (p.id === 1) return { label: "", line: "solid", proven: true, text: "" };
  const label = SITE.display.statusNote?.[p.id] || p.status;
  let text = SITE.display.evidenceNote?.[p.id] || levelText(p.status);
  const weak = weakLink(p.id);
  if (weak) text += ` The link through ${bare(P[weak].short)} is ${{ Probable: "only probable", Conditional: "not confirmed yet", Speculative: "only possible" }[P[weak].status] || "still open"}.`;
  return { label, line: lineStyle(p), proven: p.proven, weak, text };
}
// The word that always travels with the dates. Silent when the records settle it.
export const doubt = (p) => (p.id === 1 || p.status === "Confirmed" || p.status === "Root" ? "" : p.status);
export const datesOf = (p) => {
  if (p.living) return "living";
  return [p.years, doubt(p).toLowerCase()].filter(Boolean).join(", ") || "dates not known";
};

// ---------- Dated events with a place
export const EVENT_TYPES = [
  ["Birth", "Births"],
  ["Baptism", "Baptisms"],
  ["Marriage", "Marriages"],
  ["Death", "Deaths"],
  ["Burial", "Burials"],
  ["Census", "Census records"],
  ["Residence", "Residences"],
  ["Migration", "Migration"],
  ["Military", "Military service"],
  ["Property", "Land and property"],
  ["Estate", "Wills and probate"],
  ["Civic", "Civic and court"],
  ["Family", "Family records"],
  ["Community", "Community life"],
  ["Other", "Other events"],
];
// Places end with a US state, a known region of another country, or that country's own name.
const US_STATES =
  "Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,District of Columbia,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming".split(",");
const GERMAN =
  "Baden-Württemberg,Bavaria,Berlin,Brandenburg,Bremen,Hamburg,Hesse,Lower Saxony,Mecklenburg-Western Pomerania,North Rhine-Westphalia,Rhineland-Palatinate,Saarland,Saxony,Saxony-Anhalt,Schleswig-Holstein,Thuringia".split(",");
const COUNTRIES = { Lorraine: "France", Alsace: "France", England: "United Kingdom", Scotland: "United Kingdom", Wales: "United Kingdom", "Northern Ireland": "United Kingdom", Ontario: "Canada", Quebec: "Canada" };
const countryOf = (state) => (US_STATES.includes(state) ? "United States" : GERMAN.includes(state) ? "Germany" : COUNTRIES[state] || state);
const STATE_ALIASES = { DC: "District of Columbia", OH: "Ohio", KY: "Kentucky" };
// What is shaded when the records name a region and not a place in it: today's outlines that together make up the old region.
const uk = (...names) => names.map((n) => [n, "United Kingdom"]);
const SHIRES = {
  Yorkshire: uk("North Yorkshire", "East Riding of Yorkshire", "York", "Leeds", "Bradford", "Kirklees", "Calderdale", "Wakefield", "Sheffield", "Rotherham", "Doncaster", "Barnsley", "Kingston upon Hull", "Middlesbrough", "Redcar and Cleveland"),
  Lancashire: uk("Lancashire", "Blackpool", "Blackburn with Darwen", "Bolton", "Bury", "Manchester", "Oldham", "Rochdale", "Salford", "Wigan", "Liverpool", "Knowsley", "Sefton"),
  Lincolnshire: uk("Lincolnshire", "North Lincolnshire", "North East Lincolnshire"),
  Essex: uk("Essex", "Southend-on-Sea", "Thurrock"),
  Hertfordshire: uk("Hertfordshire"),
  Norfolk: uk("Norfolk"),
  Kent: uk("Kent", "Medway"),
  Durham: uk("Durham"),
};
const WIDE = {
  Ireland: [["Ireland", "Ireland"], ...uk("Northern Ireland")],
  Ulster: [...uk("Northern Ireland"), ["Donegal", "Ireland"], ["Cavan", "Ireland"], ["Monaghan", "Ireland"]],
  "County Down": uk("Down"),
  "Low Countries": [["Netherlands", "Netherlands"], ["Belgium", "Belgium"]],
  Hanover: [["Lower Saxony", "Germany"]],
  "New England": ["Massachusetts", "Connecticut", "Rhode Island", "New Hampshire", "Maine", "Vermont"].map((n) => [n, "United States"]),
};
const NATIONS = ["Germany", "France", "Switzerland", "Netherlands", "Belgium", "Austria", "Canada"];
// "Yorkshire, England" is one area, "Virginia or Kentucky" two. "Grant or Owen County, Kentucky" is somewhere in Kentucky.
// Empty when any of the names is no region we have an outline for.
export function areasOf(place) {
  const bits = place.replace(/\s*\([^)]*\)/g, "").split(/ or |\s*\/\s*/);
  const found = [];
  for (const [i, bit] of bits.entries()) {
    const parts = bit.split(", ").map((x) => x.trim());
    const last = STATE_ALIASES[parts.at(-1)] || parts.at(-1);
    const shire = parts.find((x) => SHIRES[x]);
    const wide = parts.find((x) => WIDE[x]);
    const area =
      shire && (parts.length === 1 ? bits.at(-1).endsWith(", England") : last === "England")
        ? { name: shire, state: "England", country: "United Kingdom", kind: "region", shapes: SHIRES[shire] }
        : wide
          ? { name: wide, state: wide === "Hanover" ? "Lower Saxony" : wide === "County Down" ? "Northern Ireland" : wide, country: WIDE[wide].some(([, c]) => c !== WIDE[wide][0][1]) && wide !== "Ireland" ? "" : wide === "Ireland" ? "Ireland" : WIDE[wide][0][1], kind: wide === "Ireland" ? "country" : "region", shapes: WIDE[wide] }
          : US_STATES.includes(last) || GERMAN.includes(last) || COUNTRIES[last] || NATIONS.includes(last)
            ? { name: last, state: last, country: countryOf(last), kind: NATIONS.includes(last) || ["England", "Scotland", "Wales"].includes(last) ? "country" : US_STATES.includes(last) ? "state" : "region", shapes: [[last, countryOf(last)]] }
            : null;
    if (!area) {
      if (/^(?:Colonial )?America$/.test(bit) && bits.length > 1) continue;
      if (i < bits.length - 1 && parts.length === 1) continue; // "Grant" of "Grant or Owen County, Kentucky"
      return [];
    }
    if (!found.some((f) => f.name === area.name)) found.push(area);
  }
  // Two shires of one country, or a shire and its country, stay as they are; both are shaded.
  return found;
}
function readStop([year, place, lon, lat, person, text, sources, , label, types], n) {
  const name = placeName(place);
  const last = name.split(", ").at(-1).replace(/ \(.*\)$/, "");
  const mapped = lon != null;
  const areas = !mapped || /state only/.test(place) ? areasOf(name) : [];
  const [area] = areas;
  const one = areas.length === 1 || (areas.length > 1 && areas.every((a) => a.state === area.state));
  const state = areas.length
    ? one
      ? area.state
      : ""
    : !mapped
      ? ""
      : last === "Plymouth Colony"
        ? "Massachusetts"
        : last === "Lower Bavaria"
          ? "Bavaria"
          : last === "West Germany"
            ? "Germany"
            : STATE_ALIASES[last] || last;
  const country = areas.length ? (areas.every((a) => a.country === area.country) ? area.country : "") : countryOf(state);
  const precision =
    areas.length || /state only/.test(place)
      ? "state"
      : !mapped
        ? "none"
        : /^(?:[\w.'’ /]+(?:\([^)]*\) )?(?:County|Parish)|[^,]*(?:area|counties|villages|Campaign|District|Neck))\b[^,]*,/.test(name) &&
            name.split(", ").length < 3
          ? "area"
          : "place";
  const p = P[person];
  return {
    n,
    year,
    place: name,
    full: placeText(place).replace(/ \(state only\)/g, ""),
    lon,
    lat,
    mapped, // has a point
    shown: mapped || areas.length > 0, // has a point or an area
    areas,
    only: !areas.length ? "" : / or |\//.test(name) ? "More than one place is possible" : `Only the ${area.kind} is known`,
    precision,
    country,
    state,
    person,
    text: text.replace(/ \(state only\)/g, ""),
    sources: sources.split(" ").filter(Boolean),
    label,
    types: types.split("|").map((t) => (t === "Land" ? "Property" : t)), // the research uses both words
    lead: !p.proven || ["Lead", "Probable", "Speculative"].includes(label),
    search: plain([name, year, p.name, ...p.alt, text].join(" ")),
  };
}
export const PRECISION = {
  place: "",
  area: "Placed at the center of the county or area",
  state: "Only the state is known",
  none: "We don’t know exactly where, so it isn’t on the map",
};
