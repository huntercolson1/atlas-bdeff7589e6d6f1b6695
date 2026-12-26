// Small text helpers: names, dates and places. Nothing here knows about the page.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const words = (list) => [...new Set(list.map((w) => String(w || "").trim()).filter(Boolean))];
export const sentence = (s) => {
  const text = String(s || "").replaceAll("_", " ").trim().toLowerCase();
  return text && text[0].toUpperCase() + text.slice(1);
};
// "c. 1821" stays small, also at the start of a line.
export const cap = (s) => (s && !/^c\. ?\d/.test(s) ? s[0].toUpperCase() + s.slice(1) : s || "");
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
  if (word && /^(\d|(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? )/.test(text)) text = `${word} ${text}`;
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

/* A shorter form for the tree. The name someone was born with says the most about who she is, so it goes last: first the names in the
   middle go, then the nickname. "Naomi Alene Miller Marksberry", born Miller, is Naomi Miller Marksberry. */
const LONG = 26;
export function shorten(name, maiden = "") {
  const nick = name.match(/ ["“]([A-Z][^"”]*)["”]/)?.[1] || "";
  const text = name
    .replace(/ ["“‘][^"”’]+["”’]/g, "")
    .replace(/ \((the [A-Z][a-z]+)\)$/, ", $1") // "Clement Theobald (the Immigrant)" is not the other Clement Theobald
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/^(\S+ .*?\S),? (?:of|(?:Arch)?(?:bishop|deacon) of) [A-Z].*$/i, "$1") // "John Aylmer, Bishop of London", "Thomas Hone of Farnham"
    .trim();
  // "William Ace “Ace” Scott" says it already.
  const called = nick && !plain(text).replaceAll(" ", "").includes(plain(nick).replaceAll(" ", "")) ? ` “${nick}”` : "";
  const whole = called ? name.replace(/\s*\([^)]*\)/g, "").replace(/["“]([^"”]+)["”]/, "“$1”").trim() : text;
  const title = text.match(TITLE)?.[0] || "";
  const parts = text.slice(title.length).split(" ");
  const last = parts.splice(/^(?:Sr|Jr|I+|IV)\.?,?$/.test(parts.at(-1)) ? -2 : -1);
  const [first, ...middle] = parts;
  if (!first || /, the \p{Lu}/u.test(text)) return text;
  const born = middle.filter((w) => plain(w.replace(/[[\]?]/g, "")) === plain(maiden.split(" ")[0]));
  const write = (front, nick, between, end = last) => `${front}${first}${nick} ${[...between, ...end].join(" ")}`;
  const plainEnd = last.map((w) => (last.length > 1 ? w.replace(/,$/, "") : w));
  return [whole, write(title, called, born, plainEnd), write(title, "", middle), write("", called, born, plainEnd)].find((n) => n.length <= LONG) || write("", "", born, plainEnd);
}
export const bare = (name) => name.replace(/\?$/, "");
// "Moses" -> "M."
export const initials = (text) => (bare(text) ? bare(text)[0] + "." : "");
const TITLE = /^(?:(?:Rt\.? Rev|Hon|Colonel|Col|Captain|Capt|Reverend|Rev|Doctor|Dr|Governor|Gov|Judge|Lieutenant|Lt|Major|Maj|General|Gen|Sergeant|Sgt|Corporal|Cpl|Private|Pvt|Ensign|Deacon|Elder|Sir|Lady)\.? )+(?=\S+ \S)/;
export const firstName = (name) => (name.startsWith("Unknown") ? bare(name) : bare(name).replace(TITLE, "").split(" ")[0]);
export function surname(person) {
  const text = bare(person.short || person.name)
    .replace(/[[\]]/g, "")
    .replace(/,? (?:(?:Sr|Jr|I+|IV)\.?|the \p{Lu}\p{Ll}+)$/u, "")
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
// In Audrey's research a person's number also stands alone in brackets: "sister of Virdie L. Lunsford (23)". A bare number is mostly
// an age or a year, so it only goes where the name in front of it is that person's, or where two numbers are a couple.
const fits = (n, before) => {
  const name = numbered.get(+n)?.replace(/ \([^)]*\)|[?[\]“”"]/g, "");
  const parts = name?.split(" ") || [];
  return parts.length > 1 && before.includes(parts[0]) && before.includes(parts.filter((w) => !/^(?:Sr|Jr)\.?$/.test(w)).at(-1));
};
const COUPLE = /(\s*)\((\d{1,4}) ?[&/] ?(\d{1,4})\)/g;
const couple = (a, b) => +b === +a + 1 && a % 2 === 0 && numbered.has(+a) && numbered.has(+b);
const withoutBare = (s) =>
  s
    .replace(COUPLE, (all, gap, a, b, at) => (!couple(a, b) ? all : fits(a, s.slice(Math.max(0, at - 60), at)) || /\b(?:Archibald|Sarah)\b[^.]*$/.test(s.slice(Math.max(0, at - 40), at)) ? "" : ` (${nameOf("c" + a)} and ${nameOf("c" + b)})`))
    .replace(/(?<![\w/#-])(\d{1,4}) ?-> ?(\d{1,4})(?:(?: ?[/&] ?| and )(\d{1,4}))?(?![\w/])/g, (all, ...ids) => {
      const [child, a, b] = ids.slice(0, 3).map((n) => n && numbered.has(+n) && nameOf("c" + n));
      return child && a && [2 * ids[0], 2 * ids[0] + 1].includes(+ids[1]) ? `${child} to ${a}${b ? ` and ${b}` : ""}` : all;
    })
    .replace(/ \((\d{1,4})\)/g, (all, n, at) => (fits(n, s.slice(Math.max(0, at - 45), at)) ? "" : all))
    .replace(/(?<![\w/])(\d{1,4})->(\d{1,4})\/(\d{1,4}) link\b/g, (all, n, a, b) => (couple(a, b) && numbered.has(+n) ? `link from ${nameOf("c" + n)} to ${nameOf("c" + a)} and ${nameOf("c" + b)}` : all))
    .replace(/(?<=[a-z] )(\d{1,4}) (?=(\p{Lu}\p{Ll}+) (?:\p{Lu}\.? )*(\p{Lu}\p{Ll}+))/gu, (all, n, first, last) => (fits(n, `${first} ${last}`) ? "" : all))
    .replace(/(?<=\b(?:lead|only|candidate|parents?) for )(\d{2,4})(?=[.;,)])/g, (n) => (numbered.has(+n) ? nameOf("c" + n) : n));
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
// ---------- Research shorthand in plain words
/* The research writes for itself: verdicts that changed from one round to the next, the name of a proof standard, the computer a
   copy was saved on. A reader wants what was found. These rules only change the wording. A name, a date, a place or a doubt is
   never one of the words they take out. A text that a rule can't mend is written anew in _data/plain.json. */
const LEVEL = "(?:highly[ _]probable|probable|speculative|possible|confirmed|unresolved|conditional|proven)";
const OPENING = [
  // "MAJOR BREAKTHROUGH FOR AHN 47 NANCY L. MILLER (visually verified at full HD, EOI=True): …". What the record says comes after it.
  [/^(?=(?:\S+ )?[\p{Lu}\d]{4})(?![^(]*(?:ELIMINATION|NEGATIVE|DISPROVE))[^():]*\([^()]*\bEOI=True\): /u, ""],
  [/^(?:Directly|Visually) verified(?: at full (?:HD|resolution))? \([^()]*\bEOI=True\): /, ""],
  [/^Direct EOI of (?:the )?(?=original)/, "The "],
  [/^Direct EOI of /, ""],
  [/^Direct EOI (?=\p{Ll}+s )/u, "The original page "],
  [/^\(Standardized from [^()]*\) ?/i, ""], // a note between two versions of the data
  [/^Resolved \(CHECK_THIS #\d+\)(?:: |\. )/i, ""],
  [/^\(?(?:GPS )?(?:RIGOR )?(?:CORRECTION|CAVEAT)\)?: /, ""],
  // "Upgraded from probable to confirmed: …". What it was based on stays.
  [new RegExp(`^(?:NEW )?(?:up|down)graded(?: link)?(?: from ${LEVEL})? to ${LEVEL}(?: status)?(?: \\([\\p{Lu}\\d &/;,#'’–-]+\\))?(?:(?: for (?:son|daughter)| alongside) [^.:]*)?(?:: |\\. | — |\\.?$)`, "iu"), ""],
  [new RegExp(`^(?:NEW )?(?:up|down)graded(?: link)?(?: from ${LEVEL})? to ${LEVEL}(?: status)? (?:via|by|through|based on) `, "i"), "Based on "],
  [new RegExp(`^(?:NEW )?(?:up|down)graded(?: link)?(?: from ${LEVEL})? to ${LEVEL} (?=\\()`, "i"), ""],
  [/^(?:NEW |New )(?:CONFIRMED |confirmed )?(?:LINK|link)(?: \([^()]*\))?(?: ADDED)?: /, ""],
  [/^(?:HISTORIC )?(?:(GERMANNA IMMIGRANT) & )?(?:TRIPLE |DOUBLE )?PEDIGREE COLLAPSE(?: ANCESTOR)?(?: \([^()]*\))?(?: via [^.:]*)?[.:]? /, (all, first) => (first ? "Germanna immigrant. " : "")],
  [/^(?:[\p{Lu}\d&/+-]+[ :!]+){2,}(?<=: )/u, (all) => (/\b(?:PROOF|CONFIRMED|BREAKTHROUGH|RESOLVED|FINDING|ARCHIVED|CATCH|NOTE|DISTINCTION|CAVEAT)\b/.test(all) && !/\b(?:NO|NOT|UNRESOLVED|DISPROVEN)\b/.test(all) ? "" : all)],
];
const FILES = "(?:xlsx?|csv|txt|json|jpe?g|png|pdf|sqlite|db|html?|djvu|webp)";
const FILE = new RegExp(`^(?:(?:file|see|NARA|images?) )*[\\w./*-]+\\.${FILES}[,;:]?$`, "i");
// "class-of-1984.html" is "class-of-1984". An address of a page keeps all of it.
const LOOSE_FILE = new RegExp(`(?<![\\w./:~%-])(?:[\\w-]+\\/)*([\\w&*-]+(?:\\.\\w+)*?)\\.${FILES}\\b(?![\\w/#])`, "gi");
const EVERYDAY = [
  [/ ?\bNewspaper text read through OCR\./g, ""],
  [/ ?\([^()]*\bEOI=True\)/g, ""],
  [/\bEOI (?=audit|check|scan)/g, ""],
  [/\bAHN \d+(?:\/\d+)* (?=\p{Lu})/gu, ""],
  // "Louisa [Unknown] Lunsford" is Louisa Lunsford, and "Mary [?Taylor] Frost" may have been a Taylor
  [/(?<=[\p{L}.”"]) \[Unknown\](?= [\p{Lu}(])/gu, ""],
  [/\[\?(\p{Lu}\p{L}+)\]/gu, "[$1?]"],
  // The proof standard
  [/\bCRITICAL GPS (?:AUDIT FINDING|NOTE|DISTINCTION|FINDING|CAVEAT)s?(?: \([^()]*\))?: /g, ""],
  [/\bGPS (?:AUDIT|CAVEAT|NOTE|AUDIT FINDING|AUDIT NOTE)(?: \([^()]*\))?: /g, ""],
  [/\b(?:Held|Retained|Kept|Remains|Maintained) (?:at|as) (?:highly[ _])?probable(?: under (?:strict )?GPS(?: (?:discipline|standards?|rules?))?)? pending (?:visual inspection of |retrieval of |recovery of )?/gi, "Still to check: "],
  [/\(?\bfully satisf(?:ies|ying) (?:the )?(?:strict )?GPS(?: standards?| requirements?)?\b[).]*/gi, ""],
  [/,? (?:under|per|by|following|according to|in line with) (?:the )?(?:strict )?GPS(?: (?:Rule \d+|discipline|standards?|rules?|requirements?|audit|protocols?|methodology|evidence rules?))?(?: (?:compliance|discipline))?(?=[\s,.;:)])/gi, ""],
  [/\bGPS[- ](?:compliant|certified|standard|strict)\b/gi, "well-sourced"],
  [/\b(?:strict |full )?GPS (?:proof|audit)\b/gi, "check"],
  [/,? (?:strictly )?(?:as |at )?possible\/open under GPS\b/g, " as possible"],
  [/\bunder GPS (?=chronological)/g, "as a "],
  [/\b(?:strict )?GPS (?:standards?|discipline|rules?|requirements?)\b/gi, "the usual standard of proof"],
  // Where a copy was saved
  [/\s*\((?:[^()]*[,;] )?(?:archived|verified|saved|stored|downloaded|scanned|preserved)[^()]* on (?:our )?Dev[B]ox!?\)/gi, (all) => { const kept = all.replace(/[,;]? ?(?:and )?(?:archived|verified|saved|stored|downloaded|scanned|preserved)[^(),;]* on (?:our )?Dev[B]ox!?/gi, "").replace(/\(\s*\)|\(\s*[,;] /g, (x) => (x.includes(")") ? "" : "(")); return /\w/.test(kept) ? kept : ""; }],
  [/,? (?:now )?(?:archived|saved|stored|downloaded|preserved)(?: locally)? (?:on|to) (?:our |the )?Dev[B]ox\b!?/gi, ""],
  [/ (?:on|to|from) (?:our |the )?Dev[B]ox\b!?/gi, ""],
  [/\bDev[B]ox\b ?/g, ""],
  // Names of files behind a record
  [/ ?\(OCR in [^()]*\)/g, ""],
  [new RegExp(`\\s*\\(([^()]*\\.${FILES}\\b[^()]*)\\)`, "gi"), (all, inside) => {
    const kept = inside.split(/(?<=[,;:]) /).filter((part) => !FILE.test(part));
    return kept.length === inside.split(/(?<=[,;:]) /).length ? all : kept.length ? ` (${kept.join(" ").replace(/[,;:]$/, "")})` : "";
  }],
  [new RegExp(`(?<=\\bimages?) [\\w./*-]+\\.${FILES}\\b(?: & [\\w./*-]+\\.${FILES}\\b)*`, "gi"), ""],
  // Numbers that only a website uses
  [/\bFG (?=#?\d)/g, "Find a Grave "],
  [/\bFaG\b|\bFG\b(?= (?:memorial|cites|page|gives|bio))/g, "Find a Grave"],
  [/\bawaits (?=(?:his|her|the|a|an|their|\p{Lu}|\d))/gu, "still needs "],
  [/\s*\((?:see )?CHECK_THIS(?:\.md)?(?: #\d+)?\)/g, ""],
  [/(?:[Dd]efinitively )?[Rr]esolves CHECK_THIS #\d+(?: \(H\d+\))?: /g, ""], [/\bCHECK_THIS #\d+(?:(?: ?[–&-] ?|, )#?\d+)*(?: RESOLVED)?: /g, ""],
  [/\bResolves CHECK_THIS #\d+,? (proving|confirming) /g, (all, what) => (what === "proving" ? "Proves " : "Confirms ")], [/\bResolves CHECK_THIS #\d+ and corrects a serious /g, "Corrects a "], [/\bmisattribution\b/g, "mix-up"],
  [/\bKYDC\b/g, "Kentucky death certificate"],
  [/\bHH #?(?=\d)/g, "household "],
  // The Social Security files
  [/\bpre-NUMIDENT paper SS-5s?\b/g, "older paper Social Security application"],
  [/\b(?:NARA )?(?:AAD )?Numerical Identification Files \(NUMIDENT\)/g, "Social Security application index"],
  [/\b(?:NARA )?(?:AAD )?NUMIDENT (?:Applications? )?\(SS-5(?: Applications?)?\)(?: Files?)?/g, "Social Security application"],
  [/\b(?:NARA )?(?:AAD )?NUMIDENT SS-5s\b/g, "Social Security applications"],
  [/\b(?:NARA )?(?:AAD )?NUMIDENT (?:SS-5 )?(application|claim)(s?)(?: file)?\b/gi, (all, what, s) => `Social Security ${what.toLowerCase()}${s}`],
  [/\b(?:NARA )?(?:AAD )?NUMIDENT SS-5\b/g, "Social Security application"],
  [/\b(?:NARA )?(?:AAD )?NUMIDENT Death,? (?=(?:or|and|Claim))/gi, "Social Security death "],
  [/\b(?:NARA )?(?:AAD )?NUMIDENT death(?: (?:file|record|index)(s?))?\b/gi, "Social Security death record$1"],
  [/\b(?:NARA )?(?:AAD )?\bNUMIDENT\b(?: (?:file|index|record)s?)?/g, "Social Security application index"],
  [/\b(?:SSA )?SS-5s\b/g, "Social Security applications"],
  [/\b(?:SSA )?SS-5(?: (?:application|form|card))?\b/g, "Social Security application"],
  [/,? ?\(?(?:SSN|Social Security (?:number|no\.?)) \[(?:number )?(?:withheld|redacted)\]\)?/gi, (all) => (/^\W*\(/.test(all) || !/\)$/.test(all) ? "" : ")")],
  [/\s*\(\[(?:number )?(?:withheld|redacted)\]\)/gi, ""],
  // Marks of the research's own bookkeeping
  [/\bhighly_probable\b/g, "highly probable"],
  [/\bCONFLICT H\d{3}(?: DEFINITIVELY)? RESOLVED: /g, ""],
  [/\s*\((?:conflict |hypothesis |question )?H\d{3}\)/gi, ""],
  [/\bAhnentafel (?=\d)/g, "numbers "],
  [/\b((?:fe)?male) (\d+)[-–](\d+) slot\b/gi, "$1 aged $2 to $3"],
  [/\b(?:LITERALLY )?NEXT DOOR\b/g, "next door"],
  [/\bSame as (father|mother) link #\d+ -> #\d+/g, "Same as for the $1"],
  // A link rated again
  [new RegExp(`\\bFollow-up report: upgraded(?: from ${LEVEL})? to ${LEVEL}: `, "gi"), "Found later: "],
  [/\bFollow-up report: /g, "Found later: "],
  [new RegExp(`\\bto (?:upgrade|elevate|raise) (?:the )?(?:link )?(#\\d+)(?: ->|'s link to) (#[\\d/#]+)(?: from ${LEVEL})? to ${LEVEL}`, "gi"), "to be sure of the link from $1 to $2"],
  [new RegExp(`\\bto (?:upgrade|elevate|raise) (?=(?:the |this |his |her |our )?(?:link|parent))(.{3,90}?)(?: from ${LEVEL})? to ${LEVEL}`, "gi"), "to be sure of $1"],
  [new RegExp(`\\bto (?:upgrade|elevate|raise) to ${LEVEL}`, "gi"), "to be sure"],
  [/\bwill (?:upgrade|elevate|raise) (?:this |it |the link )?to confirmed/gi, "would make us sure"],
  [/\bFirst-cousin marriage creating pedigree collapse (?:through shared grandparents|at) /g, "They were first cousins, with the same grandparents, "],
  [/ — COLSON-[A-Z-]+ INTERSECTION/g, ""],
  [/\bindependent documentary\/FAN-club lines\b/gi, "independent lines of records and neighbors"],
  [/\bFAN[- ](?:club|cluster|network)(?! (?:conf|corr))(?: neighbors)?\b/gi, "neighbors"],
  [/\bFAN[- ]club (?:confirmation|corroboration)\b/gi, "support from the neighbors"],
  [/^Possible (?=Union |Confederate |Civil War |Revolutionary )/, "Perhaps a "],
  // "Upgraded #40 -> #80 from speculative to possible pending X": the page shows the rating, so only what is still to check stays.
  [new RegExp(`(^|[.;] )(?:Link |link )?[Uu]pgraded (?:the )?(?:paternal |father |maternal )?(?:link |parentage )?(?:#[\\d/#]+ ?-> ?#[\\d/#]+ )?from ${LEVEL} to ${LEVEL} pending (?:inspection of )?`, "gi"), "$1Still to check: "],
  [new RegExp(`(^|[.;] )[Uu]pgraded (?:link )?#[\\d/#]+ ?-> ?#[\\d/#]+ from ${LEVEL} to ${LEVEL}(?=\\.|$|;)`, "g"), "$1"],
  [new RegExp(`\\b(?:[Ll]ink|[Pp]arentage)( to [^.;]{3,60}?| from [^.;]{3,60}?|) (?:is |was |now )?(?:upgraded|raised)(?: from ${LEVEL})? to (${LEVEL}) (?=because|based|by|via)`, "g"), "Link$1 is $2 "],
  [new RegExp(`(^|[.;] )[Uu]pgraded (?:paternal |maternal )?(link|parentage) (to|from) ([^.;]{3,70}?)(?: from ${LEVEL})? to (${LEVEL}) `, "gi"), "$1The link $3 $4 is $5 "],
  [/\b(?:to|will|would) (?:upgrade|elevate) (?:both )?((?:#?\d[\d#/&, >-]*(?: and )?)+?) (?:links? )?(?:from \w+(?:[ _]\w+)? )?to confirmed(?: \([^()]*\))?/gi, "to be sure of the link from $1"],
  [/\s*\((?:creating |creates )?(?:a )?(?:double |triple )*pedigree collapse(?: through| via)? shared grandparents ([^()]*)\)/gi, ", with the same grandparents, $1,"],
  [/\s*\((?:Pedigree Collapse branch|creating pedigree collapse)[^()]*\)/gi, ""],
  [/,? (?:creating|creates|which creates|creating a documented)(?: an?)?(?: double| triple|\/triple)*(?: Germanna)? pedigree collapse(?=[.;]|$)/gi, ""],
  [/\bpedigree collapse\b/gi, (w) => (w[0] === "P" ? "Shared ancestors" : "shared ancestors")],
  [/\breported in available records (?=(?:son|daughter|mother|father|wife|husband|child|parent)\b)/gi, "Reported as "],
  [/\b(?:major |key |landmark |historic )*breakthrough(s?)\b/gi, "find$1"],
  [/^(?:Landmark|Cornerstone|Single highest-impact) (\p{L})/u, (all, c) => c.toUpperCase()],
  [/\b(?:[Dd]irectly |[Ff]irmly )?([Ee])stablishes\b/g, (all, e) => (e === "E" || /^D/.test(all) ? "Shows" : "shows")],
  [/\bas a verified fact\b/g, ""],
  [/\b(to|will) (?:upgrade|elevate) (.{5,400}?)(?: from (?:highly )?\w+)? to confirmed(?: \([^()]*\))?/gi, (all, word, what) => `${word === "to" ? "to be" : "will make us"} sure of the link from ${what}`],
  // What a program met on the way
  [/\b(?:HIT|MAJOR HIT|RESULT): /g, ""],
  [/\s*\(no (?:bypass|access controls?)[^()]*\)|[;,] ?(?:no (?:bypass attempted|access controls bypassed)|respected block without bypassing|not bypassed)/gi, ""],
  [/\s*(?:Saved|Archived)(?: screenshot & text)? to ev\/\.?/g, ""],
  [/\bNARA 1950(?: U\.S\.)? Census (?:API|Open Data S3)(?: ?& (?:S3 Original Image|IIIF(?: Images)?)| ?\/ ?S3)?(?: search)?/g, "1950 census at the National Archives"],
  [/\b1950 US Census API search\b/g, "1950 census search"],
  [/ ?(?:JSON |REST )?\bAPI(?: searchPerson)?\b/g, ""],
  [/\b(?:AI-)?OCR (?=(?:variants?|index|indices|text|archive|match(?:es)?|truncates|scans?)\b)/g, ""],
  [/\bInternet Archive OCR\b/g, "Internet Archive"],
  [/ OCR(?=$|[.;,)]| \(| —)/g, ""],
  [/\b(?:HTR|OCR) mis/g, "mis"],
  [/ ?\(browser\)/g, ""], [/ \(TIFF archived\)/g, ""], [/ \((?:living ?[;,.—/]? ?)?privacy protected\)/gi, ""],
  [/ ?\((?:human-retrieved|local (?:copies|PDFs) audited(?: offline)?|inspected offline from [^()]*)\)/g, ""], [/(\bimages? \d+) \(local\)/g, "$1"],
  [/\bread exhaustively\b/g, "read in full"], [/\b(?:Stewart )Audit\b/g, "Stewart check"],
  [/\bdt=(\d)/g, "file $1"], [/\brid=(\d)/g, "record $1"],
  [/\bthe (?:exact )?household slot for\b/gi, "which fits"],
  [/\bslot (?=\d+\b)/g, ""],
  [/,?\[(?:number |SSN )?(?:withheld|redacted)\](?=,)/gi, ""],
  // Heavy words
  [/\b(?:Direct|Original|Contemporaneous)?,? ?[Pp]rimary(?:[- ]informa(?:tion|nt))? (probate |census |deed |marriage |documentary |biographical )?proof\b/g, (all, what, at) => `${at ? "direct" : "Direct"} ${what && !/^(?:documentary|biographical) /.test(what) ? what : ""}proof`],
  [/\bDirectly (proves|supports)\b/g, (all, w) => cap(w)], [/\bdirectly (?=(?:proves|supports|confirms|proving)\b)/g, ""],
  [/\bIndependently (anchors|confirms)\b/g, (all, w) => cap(w)],
  [/\bAnchors\b/g, "Places"], [/\banchors(?= [\p{Lu}(])/gu, "places"], [/\banchoring\b/g, "placing"], [/\banchored to\b/g, "placed in"], [/\b(cemetery and census) anchors\b/g, "$1 records"],
  [/\b(?:powerful |strong )?(?:independent |collateral )*corroboration\b/gi, (w) => (/^\p{Lu}/u.test(w) ? "Backing" : "backing")],
  [/\b(?:Senior\/Junior |generational |parental )?conflations?\b/gi, (w) => (/^\p{Lu}/u.test(w) ? "Mix-up" : "mix-up") + (/s$/i.test(w) ? "s" : "")],
  [/\b(?:Authoritative|Crucial) (\p{L})/gu, (all, c) => c.toUpperCase()], [/\bauthoritative /g, ""],
  [/\bpaleograph(?:ic review|y)\b/gi, "a look at the handwriting"], [/\b([Ee])xhaustive /g, (all, e) => (e === "E" ? "Full " : "full ")],
  [/\b(?:dual )?onomastic\b/g, "name"], [/\badjudicate\b/g, "decide between"], [/\bdissupports\b/g, "is against"],
  [/\bverbatim will inspection flagged as next step\b/g, "reading the will itself is the next step"], [/\binspected verbatim\b/g, "read word for word"],
  [/\b(?:original )?multipage TIFF(?: scan)?s?\b/gi, "scans of all pages"], [/\bpublic-domain (?=NARA|original|JP)/gi, ""],
  [/\b(?:strictly |structurally )?(separate from|added to|excluded from|out of) (?:the )?(?:established|proven|confirmed) pedigree\b/g, "$1 the tree"],
  [/\b(?:held|kept|retained|preserved)(?: strictly)? as (?=possible|speculative|open)/g, "kept as "], [/\b(?:Held|Retained|Preserved)(?: strictly)? as (?=possible|speculative|open)/g, "Kept as "],
  [/\bretained strictly as\b/g, "kept as"], [/ \(disambiguation\)/gi, " (who is who)"],
  [/\b(?:independently |directly |strongly |fully )?corroborated by\b/gi, (w) => (/^\p{Lu}/u.test(w) ? "Backed up by" : "backed up by")],
  [/\bcorroborat(?:es|ing)\b/gi, (w) => (/ing$/i.test(w) ? "backing up" : "backs up")],
  [/\bcorroborate\b/g, "back up"],
  [/\bcorroborated\b/g, "backed up"],
  [/\b(?:definitively|decisively|conclusively|robustly) /gi, ""],
  [/\b[Dd]irectly (?=(?:proven|proved|documented|named|enumerated|listed|confirmed|identified|stated|recorded|attested)\b)/g, ""],
  [/\bexplicitly (?=(?:names?|states?|naming|stating|lists?|identif\w+|calls?|records?)\b)/gi, ""],
  [/\benumerated\b/g, "listed"], [/\bEnumerated\b/g, "Listed"],
  [/\bdefinitive (?=proof|evidence|record|primary)/gi, ""],
  [/!+(?=[\s)\]’'";,.]|$)/g, (all, at, text) => (/[)\]’'";,.]/.test(text[at + all.length] || "") ? "" : ".")],
];
export const plainly = new Map(); // hash of a research text -> the same in plain words, from _data/plain.json
// Short, and the same in every browser. It has to tell a few thousand texts apart, not keep a secret.
export function hash(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const AS_IS = /transcription|^(?:citation_ee|url|branch|group|kind|category|status|rights|locator|id|key|source_id|result_status)$/;
const NEEDS = /^Proposed connection requiring independent verification\./;
function everyday(text, key) {
  let s = text;
  // A citation keeps its words. Only where a copy was saved, private numbers and the endings of picture files go.
  if (/^citation_ee$|^locator$/.test(key))
    return s
      .replace(LOOSE_FILE, "$1").replace(/\bGPS (?=Negative)/g, "")
      .replace(/,? ?SSN \[[\w ]+\]|,?\[number withheld\]/g, "")
      .replace(/\bNARA NUMIDENT\b/g, "Social Security application index")
      .replace(/\bdt=(?=\d)/g, "file ").replace(/\brid=(?=\d)/g, "record ")
      .replace(/,? ?\(?(?:archived |saved |verified )?(?:on|to|at)? ?(?:our |the )?Dev[B]ox\b!?\)?/gi, "");
  if (AS_IS.test(key)) return s;
  for (let was; was !== s; ) {
    was = s;
    for (const [test, to] of OPENING) s = s.replace(test, to);
  }
  for (const [from, to] of EVERYDAY) s = s.replace(from, to);
  s = s.replace(LOOSE_FILE, "$1").replace(/(?<=\w)\.html?#p(?=\d)/g, ", p. ");
  // A link that still needs checking can't be "confirmed by" anything.
  if (NEEDS.test(s))
    s = s
      .replace(NEEDS, "This link still needs checking.")
      .replace(/(^|[.;] )(?:Directly |Explicitly )?(?:confirmed|proven|proved|established) (?:by|via|through|from|across|per) /gi, "$1Based on ")
      .replace(/(^|[.;] )Confirmed (?:as )?(?:the )?(?=\p{Ll})/gu, "$1");
  // A sentence that lost its first word starts with a capital again.
  const whole = /^\p{Lu}/u.test(text) ? cap : String;
  return s === text ? text : whole(s.replace(/ +([,.;:)])(?=\s|$|\))/g, "$1").replace(/\( +/g, "(").replace(/ {2,}/g, " ").replace(/([.;,]) ?\.(?=\s|$)/g, "$1").trim());
}
function spoken(text, key) {
  let s = /transcription/.test(key) || !/[bc]\d/.test(text) ? text : withoutNumbers(text);
  if (numbered.size && !/transcription/.test(key) && /\d/.test(s)) s = withoutBare(s);
  if (!/transcription/.test(key)) s = everyday(s, key);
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
  // What a dropped file name or number leaves behind
  if (/\.jpg$/.test(text)) s = s.replace(/,? (?:NARA )?[Ii]mages?$/, "");
  s = s.replace(/; scan\)/g, ")").replace(/\bSocial Security (?=Social Security\b)/g, "").replace(/\bfor \d{2,4} \(((?:father|mother) of [^()]*)\)/g, "for the $1");
  // The land office's index writes its patent numbers "717.0". Addresses keep them that way.
  s = s.replace(/(#|\b(?:no\.|Patent|KLW|OK) )(\d{3,6})\.0\b/g, "$1$2");
  // The verdict in front of a text is for the pages to read ("DISPROVEN: James Whaley…"). A transcription keeps every letter.
  const start = /^[\p{Lu} /()-]+:/u.exec(s)?.[0].length || 0;
  if (!/title|transcription/.test(key) && /\p{Ll}{3}/u.test(s)) s = s.replace(HEADING, (run, at) => (at ? calmer(run) : cap(calmer(run))));
  return !/transcription/.test(key) && /\p{Lu}{4}|\bNOT\b/u.test(s) && /\p{Ll}{3}/u.test(s)
    ? s.replace(SHOUTED, (word, at) => (at < start ? word : /(?:^|[.!?:]\s+|["“'‘([]|\n)$/.test(s.slice(0, at)) && !/[(\[]$/.test(s.slice(0, at)) ? word[0] + word.slice(1).toLowerCase() : word.toLowerCase()))
    : s;
}
// All texts of a loaded file, except what a computer read from a picture, which is shown letter by letter, and the points of the drawings.
export const before = new Map(); // a text as it is shown -> as the research has it, for the plain texts that arrive later
export const was = (text) => before.get(text) ?? text; // as the research has it, which is how _data/display.json and _data/more.json know it
export function speak(node) {
  for (const key in node) {
    const value = node[key];
    if (typeof value === "string") {
      if (value.length > 12 && (value.includes(" ") || /^(?:locator|logs)$/.test(key)) && !/^(?:file|path|url)$/.test(key)) {
        node[key] = plainly.get(hash(value)) ?? spoken(value, key);
        if (node[key] !== value) before.set(node[key], value);
      }
    } else if (value && typeof value === "object" && key !== "readings" && key !== "drawings") speak(value);
  }
  return node;
}
/* Hunter's research numbers people "#57". On a profile those numbers become links. In the records they become names: "#57 Hannah Jane
   Shively" and "Hannah Jane Shively (#57)" need no number, "(parents of #57)" says who she is. */
export const tagged = new Map(); // number -> { name, short, first, surname }
const TAGS = /#(\d+)((?:(?: ?[/&,=] ?| ?, (?:& )?| and )#\d+)*)/g;
const NOT_PEOPLE = /(?:grave|certificate|cert\.?|index|fg|kydc|household|sheet|book|bk|roll|instrument|entry|permit|dwelling|page|p\.|no\.?|lot|survey|memorials?|application|file|patent|record|case|warrant|mg|death|abs|\d|:)\s*\(?$/i;
export function untagged(text) {
  if (!text.includes("#")) return text;
  const holds = (n, part) => tagged.get(+n)?.name.includes(part);
  const s = text
    .replace(/ ?(?:->|→) ?(?=#\d)/g, " to ")
    // "#46 with Permelia" on a census page is a house, not a person.
    .replace(/\b(in|and) #(\d+)(?= (?:with|lists|is headed)\b)/g, "$1 household $2")
    // "James T. McCune (#46, b. ~1829 KY)": the name is there already.
    .replace(/(\p{Lu}[\p{L}’'-]+(?: (?:Sr|Jr|I{1,3})\.?)?) \((#\d+(?:\/#\d+)*), /gu, (all, last, list) => (list.match(/\d+/g).some((n) => holds(n, last.split(" ")[0])) ? `${last} (` : all))
    // "#116/#117 John Bartlett Hancock & Mahala Willhoite"
    .replace(/(?:#\d+(?: ?[/&] ?)?){2,} (?=(\p{Lu}[\p{L}.]+(?: \p{Lu}[\p{L}.]+)*) & \p{Lu})/gu, (all, first) => (all.match(/\d+/g).some((n) => holds(n, first.split(" ")[0])) ? "" : all))
    // "Parents (#58/#59 Hancock)": their names say Hancock already.
    .replace(/((?:#\d+ ?[/&] ?)+#\d+) (\p{Lu}\p{L}+)(?=[),;.]|$| (?:household|cluster|family))/gu, (all, list, last) => (list.match(/\d+/g).some((n) => tagged.get(+n)?.name.includes(last)) ? list : all))
    // Somebody who isn't in the tree has no number there either.
    .replace(/#(\d{2,5}) (?=\p{Lu}[\p{L}.]+ (?:[\p{Lu}(]))/gu, (all, n, at, whole) => (tagged.has(+n) || NOT_PEOPLE.test(whole.slice(Math.max(0, at - 24), at)) ? all : ""));
  return s
    .replace(/ ?\((#\d+(?:(?: ?[/&,] ?|, )#\d+)*)\)/g, (all, list, at) => {
      const people = [...new Set(list.match(/\d+/g).map((n) => tagged.get(+n)))];
      const front = s.slice(Math.max(0, at - 60), at);
      if (people.some((p) => !p) || NOT_PEOPLE.test(front)) return all;
      return people.every((p) => front.includes(p.first) || (p.surname && front.includes(p.surname))) ? "" : ` (${series(people)})`;
    })
    .replace(TAGS, (all, one, more, at) => {
      const people = [...new Set(all.match(/\d+/g).map((n) => tagged.get(+n)))];
      if (people.some((p) => !p) || NOT_PEOPLE.test(s.slice(Math.max(0, at - 24), at))) return all;
      const next = s.slice(at + all.length);
      // The name follows: "#15 Naomi Alene Miller", "#1041 Col. Christopher Robinson", "#5 Wilma"
      const named = next.match(/^ (?:(?:Rev|Col|Capt|Maj|Pvt|Gov|Rt|Cpl|Dr|Bishop|1st wife|Sir)\.? )*(\p{Lu}[\p{L}'’]+)/u)?.[1];
      if (people.length === 1 && named && (plain(people[0].name).includes(plain(named).slice(0, 4)) || (people[0].aka || []).some((n) => plain(n).includes(plain(named))))) return "";
      return series(people);
    })
    .replace(/(^|[\s(]) +/g, "$1")
    .replace(/ +([,.;])/g, "$1")
    .replace(/\b([JS]r)\.\.(?!\.)/g, "$1.");
}
const series = (people) => {
  const all = people.map((p) => p.short);
  const some = all.length > 5 ? [...all.slice(0, 4), `${all.length - 4} others`] : all;
  return some.length > 1 ? `${some.slice(0, -1).join(", ")} and ${some.at(-1)}` : some[0];
};
// The plain texts come with the long texts. What was on the page before gets its own then.
export function reword(node) {
  if (plainly.size)
    for (const key in node) {
      const value = node[key];
      if (typeof value === "string") node[key] = (value.length > 12 && plainly.get(hash(before.get(value) ?? value))) || value;
      else if (value && typeof value === "object") reword(value);
    }
  return node;
}
