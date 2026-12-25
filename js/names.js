// Small text helpers: names, dates and places. Nothing here knows about the page.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const words = (list) => [...new Set(list.map((w) => String(w || "").trim()).filter(Boolean))];
export const sentence = (s) => {
  const text = String(s || "").replaceAll("_", " ").trim().toLowerCase();
  return text && text[0].toUpperCase() + text.slice(1);
};
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
export const own = (s) => s + (/s$/.test(s) ? "’" : "’s");
export const plural = (n, one, many = one + "s") => `${String(n).replace(/\B(?=(\d{3})+$)/g, ",")} ${n === 1 ? one : many}`;
// The data is typed with straight quotes. Print them as a book would; the words themselves stay as they are.
export const curl = (s) =>
  String(s ?? "")
    .replace(/(\d)'(\d{1,2})"/g, "$1′$2″")
    .replace(/(^|[\s([{–—/“])"/g, "$1“")
    .replace(/"/g, "”")
    .replace(/(^|[\s([{–—/“])'(?!\d\ds?\b)/g, "$1‘")
    .replace(/'/g, "’");
export const plain = (s) =>
  String(s ?? "")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

// "1927-02-23" becomes "23 Feb 1927". Anything the records leave vague stays exactly as vague.
const QUALIFIERS = { about: "about", estimated: "about", before: "before", after: "after", between: "between" };
export function dateText(value, qualifier = "") {
  let text = String(value || "").trim();
  if (!text) return "";
  text = text
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (all, y, m, d) =>
      MONTHS[m - 1] && +d ? `${+d} ${MONTHS[m - 1]} ${y}` : all,
    )
    .replace(/\b(1[5-9]\d\d|20\d\d)-(0[1-9]|1[0-2])\b(?!-|\d|\s*[–-]\s*\d)/g, (all, y, m) =>
      // "1807-10" is a range of years, not October, when the second number reads as a later year.
      +m > +y.slice(2) ? all : `${MONTHS[m - 1]} ${y}`,
    )
    .replace(/\b(abt|ca)\b\.?/gi, "about")
    .replace(/\bbet\b\.?/gi, "between")
    .replace(/\bbef\b\.?(?= )/gi, "before")
    .replace(/\baft\b\.?(?= )/gi, "after");
  let word = QUALIFIERS[qualifier];
  // "Between" needs two years. With one, the date is only about right.
  if (word === "between") word = /\d{4}\D+\d{4}/.test(text) ? "" : "about";
  if (word && /^(\d|(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) )/.test(text)) text = `${word} ${text}`;
  return text;
}
const YEAR_PREFIX = { about: "c. ", estimated: "c. ", between: "c. ", before: "bef. ", after: "aft. " };
const yearText = (year, qualifier) => (year ? (YEAR_PREFIX[qualifier] || "") + year : "?");
export const lifeText = (born, bornQ, died, diedQ) =>
  !born && !died
    ? ""
    : !died
      ? `born ${yearText(born, bornQ)}`
      : !born
        ? `died ${yearText(died, diedQ)}`
        : `${yearText(born, bornQ)}–${yearText(died, diedQ)}`;

// A shorter form for the tree: no nicknames or notes, and only first and last when still long.
export function shorten(name) {
  const text = name
    .replace(/ ["“‘][^"”’]+["”’]/g, "")
    .replace(/\s*\([^)]*\)/g, "")
    .trim();
  if (text.length <= 26) return text;
  const parts = text.split(" ");
  const tail = /^(Sr|Jr|I+|IV)\.?,?$/.test(parts.at(-1)) ? parts.slice(-2) : parts.slice(-1);
  return [parts[0], ...tail].join(" ").replace(/,(?= (Sr|Jr))/, "");
}
export const bare = (name) => name.replace(/\?$/, "");
// "Moses" -> "M."
export const initials = (text) => (bare(text) ? bare(text)[0] + "." : "");
const TITLE = /^(?:Col|Capt|Rev|Dr|Gov|Judge|Lt|Maj|Gen|Sgt|Cpl|Pvt|Deacon|Elder|Sir|Lady)\.? (?=\S+ \S)/;
export const firstName = (name) => (name.startsWith("Unknown") ? bare(name) : bare(name).replace(TITLE, "").split(" ")[0]);
export function surname(person) {
  const text = bare(person.short || person.name)
    .replace(/[[\]]/g, "")
    .replace(/,? (Sr|Jr|I+|IV)\.?$/, "")
    .trim();
  const parts = text.split(" ");
  return parts.length > 1 ? parts.at(-1) : "";
}

const STATES = { KY: "Kentucky", OH: "Ohio", MO: "Missouri", CA: "California", OK: "Oklahoma", IA: "Iowa", KS: "Kansas" };
export const placeText = (place) =>
  String(place || "")
    .replace(/, (?:USA|United States)(?=$|\)| )/g, "")
    .replace(/, (KY|OH|MO|CA|OK|IA|KS)$/, (_, s) => ", " + STATES[s])
    .replaceAll("'", "’")
    .trim();
// The name used to group events: without the building or the census district, which stay in the event itself.
export const placeName = (place) =>
  placeText(place)
    .replace(/ \((?:state only|ED |p\. |No\. |Will Book )?[^)]*\)$/, (note) => (/state only|ED |p\. |No\. |Will Book /.test(note) ? "" : note))
    .replace(/ \((?:ED |p\. |No\. |Will Book )[^)]*\)/g, "")
    .replace(/^(?:University of Cincinnati Medical Center|Atkins Block), /, "");

// Fields the interface doesn't know yet still reach the reader, under their own name. Keys starting with "_" stay private.
const wordsIn = (v) => (Array.isArray(v) ? v.every((x) => typeof x === "string") && v.length : typeof v === "string" && v.trim());
export const otherFields = (record, known) =>
  Object.entries(record)
    .filter(([key, value]) => !known.includes(key) && !key.startsWith("_") && wordsIn(value))
    .map(([key, value]) => [sentence(key), value]);
