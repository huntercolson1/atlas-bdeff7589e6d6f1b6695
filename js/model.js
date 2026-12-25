// The shared model. site.js turns each family's data file into plain records; everything here is the same for both.
import { SITE, readFamily, readResearch } from "./site.js";
import { bare, cap, firstName, own, placeName, numbered, placeText, plain, surname, speak } from "./names.js";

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

const load = async (name) => {
  const response = await fetch(`data/${name}.json?v=${VERSION}`);
  if (!response.ok) throw new Error(`Could not load ${name} (${response.status})`);
  const raw = await response.json();
  if (name === "family") for (const [id, p] of Object.entries((raw.family || raw).people || {})) if (p?.name) numbered.set(+(p.id ?? id), p.name);
  return speak(raw);
};
const VERSION = new URL(document.querySelector('script[type="module"]')?.src || location.href).searchParams.get("v") || "";

let family;
let first; // the first data file, until the long texts have joined it
export async function loadFamily() {
  const raw = (first = await load("family"));
  family = readFamily(raw);
  aside.push(...(family.aside || []));
  SITE.display = family.display;
  for (const person of family.people) {
    person.surname = surname(person);
    person.first = firstName(person.name);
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
  return { text, was: story.text, parts, of };
}

// ---------- The long texts: lives, notes, stories, and why a link is believed
// They come in data/texts.json, so that the tree does not wait for them. That file has the shape of data/family.json and holds only
// what is missing there. Until it is here these fields are empty: a page that shows them waits for loadTexts(), or for loadResearch().
export const texts = { ready: false, failed: false };
let reading;
export function loadTexts() {
  return (reading ??= load("texts")
    .then((more) => {
      const raw = join(first, more);
      const whole = readFamily(raw);
      const full = new Map(whole.people.map((p) => [p.id, p]));
      for (const person of family.people) for (const key of ["story", "notes", "conflicts", "questions", "events", "sources"]) person[key] = full.get(person.id)[key];
      whole.links.forEach((link, i) => Object.assign(family.links[i], link));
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
let pending;
export function loadResearch() {
  // Who cites a source is partly said by the long texts. Without them the records still open.
  return (pending ??= Promise.all([load("research"), loadTexts().catch(() => null)])
    .then(([raw]) => {
      Object.assign(research, readResearch(raw, family));
      for (const book of research.notebooks || []) book.title = branchLabel(book.title);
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
  if (weak) text += ` This line also runs through ${bare(P[weak].short)}, whose own link is ${P[weak].status.toLowerCase()}.`;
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
function readStop([year, place, lon, lat, person, text, sources, , label, types], n) {
  const name = placeName(place);
  const last = name.split(", ").at(-1).replace(/ \(.*\)$/, "");
  const mapped = lon != null;
  const state = !mapped ? "" : last === "Plymouth Colony" ? "Massachusetts" : last === "Lower Bavaria" ? "Bavaria" : last === "West Germany" ? "Germany" : STATE_ALIASES[last] || last;
  const country = countryOf(state);
  const precision = !mapped
    ? "none"
    : /state only/.test(place)
      ? "state"
      : /^(?:[\w.'’ /]+(?:\([^)]*\) )?(?:County|Parish)|[^,]*(?:area|counties|villages|Campaign|District))\b[^,]*,/.test(name) &&
          name.split(", ").length < 3
        ? "area"
        : "place";
  const p = P[person];
  return {
    n,
    year,
    place: name,
    full: placeText(place),
    lon,
    lat,
    mapped,
    precision,
    country,
    state,
    person,
    text,
    sources: sources.split(" ").filter(Boolean),
    label,
    types: types.split("|"),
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
