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

// ---------- Working notes
// The research keeps notes on where a copy was saved and which program read it, and shouts its verdicts. Neither is for the reader.
const WORKING = /codex|\bOCR\b|playwright|\bround\d|\bkb-[0-9a-f]{8}|\w_\w[\w-]*\.\w{3}|\/\w[\w.*-]*\.(?:txt|json|png|jpg)\b/i;
const SAVED = /codex|playwright|\bround\d|\bkb-[0-9a-f]{8}|(?:\/|\w_)[\w.*-]*\.(?:txt|json|png|jpg)\b/i;
const GRADE = "(?:HIGHLY PROBABLE|PROBABLE|SPECULATIVE|DISPROVEN|DISPROVED|CONFIRMED|UNCONFIRMED|UNRESOLVED|RESOLVED|UNPROVEN|PROVEN|CONFLICTED|CONFLICT|CANDIDATE|POSSIBLE|UPGRADED|DOWNGRADED|REJECTED|OMITTING|POSITIVE|NEGATIVE|AUDITED|BLOCKED|LITERAL|ZERO|BOTH|ONLY|SOLE|NONE|SAME|FIRST|AFTER|BEFORE|NOT|NEVER|OPEN)";
// Beside other words in capitals it is the record that is written so, and it stays.
const SHOUTED = new RegExp(`(?<![\\p{Lu}\\d]{2}[ ,/&-]{1,3})\\b${GRADE}(?:(?: / | & |, |/)${GRADE})*\\b(?![ ,/&-]{1,3}[\\p{Lu}\\d]{2})`, "gu");
// Whole headings in capitals: "CANDIDATE / SPECULATIVE FATHER OF SHADRACK KNIGHT JR."
const HEADING = /\b\p{Lu}[\p{Lu}'’-]+\.?(?:(?: \/ | & |[ /])\p{Lu}[\p{Lu}'’-]+\.?)+(?![\p{L}\d])/gu;
const ROLE = /\b(?:FATHER|MOTHER|PARENTS?|LINK|STORY|TO CONFIRMED|PRIMARY-SOURCE)\b/;
const PLAIN = new RegExp(`^(?:${GRADE}|FATHER|MOTHER|PARENTS?|LINK|STORY|PRIMARY-SOURCE|HIGHLY|OF|TO|AND|THE)$`);
const calmer = (run) => (ROLE.test(run) && new RegExp(`\\b${GRADE}\\b`).test(run) ? run.replace(/[^ /]+/g, (w) => (PLAIN.test(w) ? w.toLowerCase() : w[0] + w.slice(1).toLowerCase())) : run);
// The research's own numbers for people: "James Manley (c100, born about 1786)". Four digits are a year: "(c1850)".
const NUMBER = "[bc]\\d{1,3}(?!\\d)";
const NUMBERED = new RegExp(`\\s*\\(${NUMBER}(?:(?:, | and | & )${NUMBER})*\\)|(?<=\\()${NUMBER}(?:, |; )`, "g");
const SEVERAL = `${NUMBER}(?:/${NUMBER})*`;
const LINKED = new RegExp(`(?<![\\w/])(${SEVERAL})->(${SEVERAL})`, "g");
const NAMED = new RegExp(`(?<![\\w/])${NUMBER} (?:\\((\\p{Lu}[^()]*)\\)|(?=\\p{Lu}\\p{Ll}))`, "gu");
const TWICE = new RegExp(`(?<=\\p{Ll}) ${NUMBER}(?=\\))`, "gu");
const ALONE = new RegExp(`(?<=\\b(?:of|to|our|is|and|for|upgrade|confirm) )${SEVERAL}(?![\\w-])`, "g");
export const numbered = new Map(); // a person's number -> the name, from the family file
const nameOf = (run) => run.split("/").map((n) => numbered.get(+n.slice(1))?.replace(/ \(candidate\)|[?[\]]/gi, "") || n).join(" and ");
const withoutNumbers = (s) =>
  s
    .replace(NUMBERED, "")
    .replace(LINKED, (all, child, parents) => `${nameOf(child)} to ${nameOf(parents)}`)
    .replace(NAMED, (all, name = "") => name)
    .replace(TWICE, "")
    .replace(ALONE, nameOf);
const LOUD = /\bIMPORTANT CONFLICT: /g;
// The research is done in numbered rounds. A reader wants to know what was found, not in which round.
const FOUND = "(?=(?:further |directly |decisively |also |now )*[a-z]+(?:ed|found|gave|ran|read|saw)\\b|found\\b)";
const ROUNDS = [
  [/\bCORRECTION TO ROUND \d+:/g, "Correction:"],
  [/\bread in Round \d+/g, "read earlier"],
  [/ \(Rounds? \d+(?:[-–]\d+)?\)/g, ""],
  [/(?:,|;)? (?:directly )?(?:in|from|during) Rounds? \d+(?=[),;.])/g, (all) => (all.includes("directly") ? " directly" : "")],
  [/, Rounds? \d+(?=[),;.])/g, ""],
  [/ in Round \d+ (?=from |to |as |by |because )/g, " "],
  [new RegExp(`(^|[.!?:] |\\n)Round \\d+ (?:research )?${FOUND}`, "g"), "$1We "],
  [new RegExp(`\\bRound \\d+ (?:research )?${FOUND}`, "g"), "we "],
  [/(^|[.!?:] )Round \d+['’]s /g, "$1Our earlier "],
  [/\bRound \d+['’]s /g, "our earlier "],
  [/\bthe Round \d+ /g, "the earlier "],
  [/(^|[.!?] )Round \d+ (\p{L})/gu, (all, before, letter) => before + letter.toUpperCase()],
  [/\bRound \d+ (?=\p{L})/gu, ""],
];
function spoken(text, key) {
  let s = /transcription/.test(key) || !/[bc]\d/.test(text) ? text : withoutNumbers(text);
  if (key !== "transcription") s = s.replace(LOUD, "");
  if (!/transcription/.test(key) && /\bRounds? \d/i.test(s)) for (const [from, to] of ROUNDS) s = s.replace(from, to);
  if (WORKING.test(s))
    s = s
      .replace(/(?:\bDev\w* )?\bresearch\/round\d[\w./-]*(?:[;,] )?/g, "")
      .replace(/\s*\(([^()]*)\)/g, (all, inside) => {
        if (!SAVED.test(inside) || /https?:/.test(inside)) return all;
        const kept = inside.split(/[,;] /).filter((part) => !SAVED.test(part));
        return kept.length ? ` (${kept.join(", ")})` : "";
      })
      .replace(/\bAs cited by Codex\b/g, "As cited earlier")
      .replace(/\bPrior round & Codex (?:original|verified)\b/gi, "Earlier copies of")
      .replace(/\bPrior Codex\b/g, "Earlier")
      .replace(/(^|[.!?] )Codex evidence/g, "$1Earlier evidence").replace(/(^|[.!?] )Codex previously/g, "$1Previously").replace(/\bCodex /g, "")
      .replace(/\bread through OCR\b/g, "read by a computer")
      .replace(/\bNARA OCR\b/g, "read by computer, NARA")
      .replace(/\b[a-z\d]+(?:_(?!djvu)[a-z\d]+)+(?:-\d+)?\.(?:png|jpg|txt)\b/g, (name) => name.replace(/\.\w+$/, "").replace(/_/g, " "))
      .replace(/ +([,.;:])(?=\s|$)/g, "$1")
      .replace(/ {2,}/g, " ")
      .trim();
  // The verdict in front of a text is for the pages to read ("DISPROVEN: James Whaley…"). A transcription keeps every letter.
  const start = /^[\p{Lu} /()-]+:/u.exec(s)?.[0].length || 0;
  if (!/title|transcription/.test(key) && /\p{Ll}{3}/u.test(s)) s = s.replace(HEADING, (run, at) => (at ? calmer(run) : cap(calmer(run))));
  return !/transcription/.test(key) && /\p{Lu}{4}|\bNOT\b/u.test(s) && /\p{Ll}{3}/u.test(s)
    ? s.replace(SHOUTED, (word, at) => (at < start ? word : /(?:^|[.!?:]\s+|["“'‘([]|\n)$/.test(s.slice(0, at)) && !/[(\[]$/.test(s.slice(0, at)) ? word[0] + word.slice(1).toLowerCase() : word.toLowerCase()))
    : s;
}
// All texts of a loaded file, except what a computer read from a picture, which is shown letter by letter.
export function speak(node) {
  for (const key in node) {
    const value = node[key];
    if (typeof value === "string") {
      if (value.length > 12 && (value.includes(" ") || /^(?:locator|logs)$/.test(key)) && !/^(?:file|path|url)$/.test(key)) node[key] = spoken(value, key);
    } else if (value && typeof value === "object" && key !== "readings") speak(value);
  }
  return node;
}
