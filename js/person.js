// One page per person: a life in order, the family around it, and how sure we are of the place it has in this tree.
/* #person/12             the page
   #person/12/evidence    the same page, open at "How sure we are" */
import { quietArt } from "./art.js";
import { $, el, html, icon, narrow } from "./dom.js";
import { P, childOf, datesOf, doubt, evidence, isMale, isStrong, levelText, lineTo, loadResearch, parentsOf, research, loadTexts, texts } from "./model.js";
import { bare, cap, curl, own, placeText, plain, plural, words } from "./names.js";
import { sameWork, tradesOf } from "./filter.js";
import { doubtRank, linker, named, relativeName, relativeYears, relativesOf } from "./people.js";
import { lifeChart, moment } from "./lifelines.js";
import { SITE } from "./site.js";
import { artBox, datedWork, essay, inWords, isCrop, linesNaming, serviceOf, strip, workOf } from "./stories.js";
import { backLink, params, setParams } from "./router.js";
import { empty, menu, printButton, printPage, sourceFold, sourceList, awaiting, lost } from "./ui.js";
import { docKey, findImage, isRibbon, picture } from "./viewer.js";
import { isSaved, kinship, looked, toggleSaved } from "./you.js";

const STRONG = ["Root", "Confirmed", "Highly probable"];
const SETTLED = ["", "Root", "Confirmed"];
const part = (title, body, extra = "") => html`<section class="section ${extra}"><h2>${title}</h2>${body}</section>`;
const prose = (text, me, tell = (t) => named(t, me)) => String(text).split(/\n+/).filter(Boolean).map((t) => html`<p>${tell(t)}</p>`);
// The people the story of a life can name: two generations up and down, and everyone they married
const around = (p) => {
  const ids = p.person.ids.flatMap((id) => [id, 2 * id, 2 * id + 1, 4 * id, 4 * id + 1, 4 * id + 2, 4 * id + 3, id ^ 1, id >> 1, (id >> 1) ^ 1, id >> 2]);
  return [...new Set([...ids, ...p.person.unions.map((u) => u.partner)])].filter((id) => id > 0 && P[id]).map((id) => P[id]);
};

// ---------- One timeline from two records of the same life
// The profile's events and the map's stops describe many of the same moments. Pair them by year and shared sources.
const terms = (text) => new Set(plain(text).match(/[a-z0-9]{4,}/g) || []);
const overlap = (a, b) => [...terms(a)].filter((w) => terms(b).has(w)).length;
const adds = (text, to) => {
  const mine = [...terms(text)];
  return mine.filter((w) => !terms(to).has(w)).length >= Math.max(2, mine.length * 0.35);
};
const KINDS = { Birth: /\b(born|birth|baptiz)/i, Death: /\b(died|death|dead)\b/i, Marriage: /\bmarri/i };
/* What an entry without a kind is about, told by its words. First come the ones that name another person's birth or wedding. */
const TOLD = [
  ["Family", /^(?:[^:]*: )?(?:Birth|Death|Marriage|Baptism) of |\b(?:daughter|son|child|children|twins?)\b[^.]*\b(?:born|baptized|died|married)\b/i],
  ["Burial", /^(?:[^:]*: )?(?:Buried|Burial|Interred)\b/i],
  ["Baptism", /\bbapti[sz]/i],
  ["Marriage", /^(?:[^:]*: )?(?:Married|Marriage|Marries|Weds)\b/i],
  ["Military", /\b(?:enlist|muster|discharg|infantry|regiment|cavalry|draft|army|militia|company [A-K]\b|co\. [A-K]\b)/i],
  ["Migration", /\b(?:sail|arriv|emigrat|immigrat|manifest|passenger|crossed)/i],
  ["Citizenship", /\b(?:naturali[sz]|citizen)/i],
  ["Social Security", /\bSocial Security\b/],
  ["Estate", /\b(?:will|probate|estate|administrat\w+)\b/i],
  ["Property", /\b(?:deed|acres?|land|patent|homestead|bought|sold)\b/i],
  ["Pension", /\bpension/i],
  ["In the newspaper", /\b(?:obituary|newspaper|advertis\w+)\b/i],
];
const COUNTED = /\b(?:census|enumerat\w+|listed|household|dwelling|dw|age \d|with (?:wife|husband|parents|children)|under 5|farmer|laborer)\b/i;
function kindOf(e, p) {
  const text = e.text.join(" ");
  // A place someone "lived in" because the census found them there is the census.
  if (e.type === "Residence" && e.year % 10 === 0 && /\b(?:census|enumerated|listed)\b/i.test(text)) return "Census";
  if (e.type && e.type !== "Other") return e.type;
  if (e.type === "Other" && e.label && e.label !== "Lead") return "";
  if (e.year === p.birth.year && KINDS.Birth.test(text) && !TOLD[0][1].test(text)) return "Birth";
  if (e.year === p.death.year && KINDS.Death.test(text) && !/^(?:[^:]*: )?(?:Buried|Burial)/i.test(text)) return "Death";
  if (e.year % 10 === 0 && e.year >= 1790 && e.year <= 1950 && COUNTED.test(text) && !/\b(?:Birth|Marriage|Married|Naturaliz)/.test(text)) return "Census";
  return TOLD.find(([, test]) => test.test(text))?.[0] || "";
}
// "Sprigg Township, Adams County, Ohio: Age 11 in the household": the place in front is the place of the entry.
const AT = /^((?:[\p{L}.'’&/ -]|, |\([^)]*\)|\d)+?(?:County|Ohio|Kentucky|Virginia|Tennessee|Illinois|Indiana|Iowa|Kansas|Missouri|Colorado|California|Arkansas|Oklahoma|Nevada|Georgia|Pennsylvania|Maryland|New York|Bavaria|Germany|D\.C\.|USA)(?: \([^)]*\))?): (?=\S)/u;
const every = (text) => new Set(plain(text).match(/[a-z0-9]{2,}/g) || []);
const said = (text, by) => [...every(text)].every((w) => by.has(w));
const exact = (e) => (e.date && !/^\D{0,8}\d{4}$/.test(e.date) ? e.date : "");
/* Several records often tell of one thing: a census in two files, an enlistment and the discharge. One entry then holds what each of
   them says, with its own day and place in front where they differ. */
function together(list) {
  const out = [];
  for (const e of list) {
    const e2 = out.find((x) => e.kind && x.kind === e.kind && x.year === e.year && e.year && (e.kind !== "Marriage" || !x.partner || !e.partner || x.partner === e.partner));
    if (e2) e2.parts.push(e);
    else out.push({ ...e, parts: [e] });
  }
  return out.map(({ parts, ...e }) => {
    if (parts.length < 2) return e;
    const days = words(parts.map(exact));
    const place = parts.map((x) => x.place).filter(Boolean).sort((a, b) => b.split(", ").length - a.split(", ").length || b.length - a.length)[0] || "";
    const labels = words(parts.map((x) => x.label || "-"));
    const known = every(place);
    const text = [];
    for (const x of parts) {
      // Once the day, the place or the doubt is not the same for all, each says its own.
      const lead = [days.length > 1 && exact(x), x.place && !said(x.place, known) && x.place, labels.length > 1 && !SETTLED.includes(x.label) && x.label !== "Lead" && x.label.toLowerCase()].filter(Boolean).join(", ");
      const lines = x.text.filter((t) => !said(t, every(`${text.join(" ")} ${lead}`)));
      if (lines.length) text.push(...(lead ? [`${cap(lead)}: ${lines[0]}`, ...lines.slice(1)] : lines));
      else if (lead && !said(lead, every(text.join(" ")))) text.push(cap(lead));
    }
    return { ...e, type: e.kind, date: days.length === 1 ? days[0] : days.length ? String(e.year) : parts.find((x) => !/^\d{4}$/.test(x.date))?.date || e.date, place, text, label: labels.length > 1 ? "" : e.label, partner: parts.find((x) => x.partner)?.partner, sources: words(parts.flatMap((x) => x.sources)) };
  });
}
// Two places that can't both be right: "Virginia" and "Bourbon County, Kentucky". Kentucky and a county in it can.
const spots = (place) => plain(place).replace(/\([^)]*\)/g, "").split(/, | or /).map((x) => x.replace(/^(?:province|colony|parish|near|probably|possibly) (?:of )?/, "").trim()).filter(Boolean);
export const clash = (a, b) => {
  if (!a || !b) return false;
  const [x, y] = [spots(a), spots(b)];
  if (!x.some((s) => plain(b).includes(s)) && !y.some((s) => plain(a).includes(s))) return true;
  const county = (s) => plain(s).match(/[a-z.' ]+ county/g)?.map((c) => c.trim()) || [];
  return county(a).length > 0 && county(b).length > 0 && !county(a).some((c) => county(b).includes(c));
};
const yearOf = (date) => +(String(date).match(/\b(?:1\d{3}|20\d\d)\b/) || [0])[0];
export function life(p) {
  if (p.living) return [];
  const open = [...p.person.stops];
  let list = p.events.map((e) => {
    const near = open
      .filter((s) => e.year && s.year === e.year)
      // Nobody is born or dies twice: two entries about it in one year are one.
      .map((s) => [s, (["Birth", "Death"].some((k) => s.types.includes(k) && (e.type === k || (!e.type && KINDS[k].test(e.text)))) ? 2 : 0) + 3 * s.sources.filter((k) => e.sources.includes(k)).length + overlap(s.text, e.text)])
      .filter(([, score]) => score > 1)
      .sort((a, b) => b[1] - a[1])[0]?.[0];
    if (near) open.splice(open.indexOf(near), 1);
    // Where both files hold the same sentence, the profile has the fuller wording of the place.
    const same = !near || near.text.startsWith(e.text);
    const [first, second] = same ? [e.text] : near.text.length > e.text.length ? [near.text, e.text] : [e.text, near.text];
    return {
      year: e.year,
      date: e.date,
      type: e.type || near?.types[0] || "",
      place: placeText(e.place) || near?.place || "",
      text: [first, second && adds(second, [first, e.place, near.full].join(" ")) && second].filter(Boolean),
      label: near?.label || "",
      sources: words([...e.sources, ...(near?.sources || [])]),
    };
  });
  for (const s of open) list.push({ year: s.year, date: String(s.year), type: s.types[0], place: s.full, text: [s.text], label: s.label || "", sources: s.sources });
  list = list.map((e) => {
    const place = !e.place && e.text[0]?.match(AT)?.[1];
    const x = place ? { ...e, place: placeText(place), text: [cap(e.text[0].slice(place.length + 2)), ...e.text.slice(1)] } : { ...e };
    if (/^research lead$/i.test(x.type)) x.type = ""; // says nothing about what happened
    return { ...x, kind: kindOf(x, p) };
  });
  const told = (kind, year) => list.find((e) => e.year === year && (e.type === kind || (!e.type && KINDS[kind].test(e.text[0]))));
  for (const [kind, value] of Object.entries({ Birth: p.birth, Death: p.death })) {
    if (!value.year) continue;
    // Another year, or another place, for the same birth: one entry, and the page says that the records differ.
    const others = list.filter((e) => e.type === kind && e.year && e.year !== value.year);
    list = list.filter((e) => !others.includes(e));
    const entry = told(kind, value.year);
    const own = entry || { year: value.year, date: value.date, type: kind, kind, place: placeText(value.place), text: [], label: "", sources: [] };
    if (!entry) list.push(own);
    else {
      entry.type ||= kind;
      entry.place ||= placeText(value.place);
      if (/^\d{4}$/.test(entry.date) && value.date.includes(entry.date)) entry.date = value.date;
      // The profile knows that a date is only about right. The entry keeps that.
      if (/^(about|before|after|between)\b/.test(value.date) && !/^(about|before|after|between)\b/i.test(entry.date || "")) entry.date = value.date;
      entry.kind = kind;
      if (clash(placeText(value.place), entry.place)) {
        entry.text.unshift(`The records differ. Another one says ${entry.place}.`);
        entry.place = placeText(value.place);
      }
    }
    for (const e of others) {
      own.text.push(`The records differ. Another one says ${[e.date, e.place].filter(Boolean).join(", ")}: ${e.text.join(" ")}`);
      own.sources = words([...own.sources, ...e.sources]);
    }
  }
  for (const u of p.person.unions) {
    const year = yearOf(u.date);
    const entry = year && told("Marriage", year);
    // A marriage nobody has settled stays unsettled, whichever file mentions it.
    const label = STRONG.includes(u.status) || !u.status ? "" : u.status;
    if (entry) {
      if (u.note && adds(u.note, entry.text.join(" "))) entry.text.push(u.note);
      entry.partner = u;
      entry.kind = "Marriage";
      entry.type ||= "Marriage";
      entry.place ||= placeText(u.place);
      entry.label = label || entry.label;
      entry.sources = words([...entry.sources, ...u.sources]);
    } else if (year || u.note || u.sources.length)
      list.push({ year, date: u.date, type: "Marriage", kind: "Marriage", place: placeText(u.place), partner: u, text: [u.note].filter(Boolean), label, sources: u.sources });
  }
  const order = { Birth: 0, Death: 8, Burial: 9 };
  return together(list)
    .map((e, i) => ({ ...e, type: cap(String(e.type).replaceAll("_", " ")), i }))
    .sort((a, b) => (a.year || 9999) - (b.year || 9999) || (order[a.type] ?? 5) - (order[b.type] ?? 5) || a.i - b.i);
}
// On an unproven line every event is a lead, and the page says so once. On a proven one, only the odd event is.
const unsure = (e, p) => (SETTLED.includes(e.label) || e.label === "Highly probable" || (e.label === "Lead" && !p.proven) ? "" : e.label);
const HEADS = { Community: "In the community", Property: "Land or property", Estate: "Will or estate", Civic: "Civic record", Military: "Military service", Family: "Family record", Migration: "Moved", Other: "" };
const inside = (place) => (/^(?:near|at|aboard|on|in|probably|possibly|between|of)\b/i.test(place) ? place[0].toLowerCase() + place.slice(1) : `in ${place}`);
function headline(e, p) {
  const place = e.place && curl(e.place);
  const spot = /^[^,]*(?:\d|\b(?:Road|Street|Avenue|Highway|Farm|Cemetery|Church|Hospital|Pike|Lane|Plantation|Creek)\b)/i.test(place || "");
  // A place that is itself a sentence ("Kentucky or Virginia, records differ") stays below as written.
  const fits = place && place.length < 70 && !/;/.test(place);
  const at = (word) => ({ head: fits ? `${word} ${spot && !/^(?:near|at)\b/i.test(place) ? "at " + place : inside(place)}` : word, used: fits });
  if (e.type === "Birth") return at("Born");
  if (e.type === "Death") return at("Died");
  if (e.type === "Burial") return at("Buried");
  if (e.type === "Residence") return fits ? at("Lived") : { head: "Residence" };
  if (e.type === "Marriage") {
    const u = e.partner;
    const other = u && P[u.partner];
    if (!other) return { head: "Marriage" };
    const who = html`<a href="#person/${other.id}">${curl(other.short)}</a>`;
    return { head: u.label === "Marriage" || !u.label ? html`Married ${who}` : html`${u.label}, with ${who}` };
  }
  if (e.type === "Census" && e.year % 10 === 0) return { head: `${e.label === "Possible match" || /^Possible\b/.test(e.text[0] || "") ? "Perhaps in" : "In"} the ${e.year} census` };
  if (e.type === "Census") return { head: "Census record" };
  if (e.type === "Migration" && !place) return { head: "Migration" };
  if (e.type in HEADS && HEADS[e.type]) return { head: HEADS[e.type] };
  if (e.type && e.type !== "Other") return { head: curl(e.type) };
  // No type in the data: a short first sentence is its own heading. Otherwise what it is about, or where it happened.
  const [first, ...rest] = e.text;
  const short = first?.match(/^(.{3,110}?[^.\s]{3})\.(?=\s+[A-Z“"]|$)/);
  if (short && !/\b(?:Mr|Mrs|Dr|St|Jr|Sr|Co|No|Rev|Capt)$/.test(short[1]) && !/#\d/.test(short[1])) return { head: curl(short[1]), text: [first.slice(short[0].length).trim(), ...rest].filter(Boolean) };
  if (e.kind) return headline({ ...e, type: e.kind }, p);
  return place ? { ...at("Recorded"), head: at("Recorded").head } : { head: "Also on record" };
}
const SHORT = [[/^(?:about|abt\.?|circa|ca?\.|c\.|around|estimated|between|early|mid|late)[\s-]/i, "c. "], [/^(?:before|bef\.?|by)\s/i, "bef. "], [/^(?:after|aft\.?)\s/i, "aft. "]];
const yearLabel = (e, p) => {
  if (!e.year) return "";
  // The entry may give a bare year where the date under the name says "about".
  const own = { Birth: p.birth, Death: p.death }[e.type];
  const date = own?.year === e.year && /^\d{4}$/.test(e.date) ? own.date : e.date;
  const range = String(date).match(/^(\d{4})\s*[-–]\s*(\d{2,4})$/);
  if (range) return `${range[1]}–${range[2]}`;
  // Or only the years beside the name do: "c. 1863–1942".
  const loose = own && new RegExp(`(?:c\\.|about) ?${e.year}\\b`).test(p.years) ? "c. " : "";
  return (SHORT.find(([test]) => test.test(date))?.[1] || loose) + e.year;
};
// "Born about 1755 in Maryland or Delaware." under that very heading says nothing new.
const SMALL = new Set("a an the in on at of to by near and or was were is he she they his her their him about around before after married born died buried year".split(" "));
const saidIn = (heading) => {
  const said = new Set(plain(heading).split(/[^a-z0-9]+/));
  return (text) => plain(text).split(/[^a-z0-9]+/).every((w) => !w || SMALL.has(w) || said.has(w));
};
function entry(e, p, extra = {}) {
  const { head, used, text: lines = e.text } = headline(e, p);
  const doubtful = unsure(e, p);
  const year = yearLabel(e, p);
  const date = e.date && plain(e.date) !== plain(year) && plain(e.date) !== String(e.year) ? curl(e.date) : "";
  const when = [date, !used && e.place && curl(e.place)].filter(Boolean).join(", ");
  const known = saidIn([p.name, p.short, head, e.type, year, when].join(" "));
  const text = head ? lines.filter((t) => !known(t)) : lines;
  return html`<li class="entry"><time>${year ? year + (doubtful ? "?" : "") : "No date"}</time><div>${extra.scrap && picture(extra.scrap.id, { className: "scrap" })}${head && html`<h3 class="what">${head}${doubtful && html` <span class="tag">${doubtful}</span>`}</h3>`}${when && html`<p class="when">${cap(when)}</p>`}${text.map((t) => html`<p>${named(t, p.person)}</p>`)}${!head && doubtful && html`<p><span class="tag">${doubtful}</span></p>`}${extra.strip}${sourceFold(e.sources)}</div></li>`;
}
// The moments that the drawing names. Birth and death are kept when there is no room for all.
const MOMENTS = { Birth: "Born", Death: "Died", Marriage: "Married", Migration: "Moved", Census: "Census", Military: "Service" };
const moments = (events, p) => {
  const seen = new Set();
  // Work with a year stands at that year, in place of the bare word "Census".
  const jobs = datedWork(p);
  const working = jobs.map(({ year, job }) => ({ at: year, text: `${curl(job)} ${year}`, first: "", weight: 2.5 }));
  return events
    .filter((e) => e.year && MOMENTS[e.type] && !(e.type === "Census" && jobs.some((j) => j.year === e.year)))
    .map((e) => ({ at: moment(e.year, e.date), text: `${MOMENTS[e.type]} ${yearLabel(e, p)}${unsure(e, p) ? "?" : ""}`, first: { Birth: "birth", Death: "death" }[e.type] || "", weight: Object.keys(MOMENTS).indexOf(e.type) }))
    .concat(working)
    .filter((m) => !seen.has(m.text) && seen.add(m.text))
    .sort((a, b) => a.weight - b.weight);
};

// ---------- The line down from this person
// Where the line from one place in the tree leaves the line from another: the first person who is only on the one.
function parting(k, me) {
  const [mine, its] = [lineTo(me), lineTo(k)];
  return its.find((id, i) => P[id].person !== P[mine[i]]?.person) ?? childOf(k);
}
export function weakest(id) {
  const steps = lineTo(id).slice(0, -1);
  return steps.reduceRight((worst, k) => (worst == null || doubtRank(P[k]) > doubtRank(P[worst]) ? k : worst), null);
}
// A sentence that ends in "Sr." already has its full stop.
const stop = (name) => (/\.$/.test(name) ? "" : ".");
const parentWord = (id) => (isMale(id) ? "father" : "mother");
// Does the whole line hold and, if we aren't sure, exactly where is the doubt?
function verdict(p) {
  const steps = lineTo(p.id).slice(0, -1);
  const worst = weakest(p.id);
  const { status } = P[worst];
  const end = curl(P[1].short);
  const open = steps.filter((k) => !STRONG.includes(P[k].status));
  if (SETTLED.includes(status)) return p.proven ? html`We’re sure about every link from ${p.first} down to ${end}.` : html`We haven’t proven this whole line yet.`;
  const who = (x) => (x.id === p.id ? p.first : html`<a class="link" href="#person/${x.id}">${curl(x.short)}</a>`);
  const step = html`${who(P[worst])} as the ${parentWord(worst)} of ${who(P[childOf(worst)])}`;
  const last = stop(P[childOf(worst)].id === p.id ? p.first : P[childOf(worst)].short);
  const why = worst === p.id ? "" : html`It is ${status.toLowerCase()}: ${levelText(status).replace(/^\w/, (c) => c.toLowerCase())}`;
  if (!open.length) return html`Every link down to ${end} is confirmed or highly probable. The least certain is ${step}${last} ${why}`;
  const others = open.length - 1;
  return html`We can’t be sure ${p.first} belongs in this tree. The least certain link is ${step}${last} ${why}${others > 0 && ` ${others === 1 ? "One other link is" : `${others} other links are`} also uncertain.`}`;
}
// How sure we are, in one sentence. Where nobody has a name for a parent there is nothing to be sure of.
const nobody = (p) => `We don’t know who ${own(curl(P[childOf(p.id)].first))} ${parentWord(p.id)} was.${SITE.display.evidenceNote?.[p.id] ? " " + curl(SITE.display.evidenceNote[p.id]) : ""}`;
const sure = (p, text) => (p.unknown ? nobody(p) : html`<b>${evidence(p).label}</b> as the ${parentWord(p.id)} of ${curl(P[childOf(p.id)].first)}. ${text}`);
// What the evidence says about one step alone, without the rest of its line
const stepNote = (p) => evidence(Object.assign(Object.create(p), { id: p.id, proven: true })).text.replace(/ The link through .*$/, "");
function step(k, worst, me) {
  const p = P[k];
  const link = p.link || { sources: [] };
  const weak = k === worst && !SETTLED.includes(p.status);
  const why = [link.reasoning || (p.unknown ? nobody(p) : stepNote(p)), link.conflicts && `Against it: ${link.conflicts}`, link.caution, weak && k !== me.id && p.questions && `Still open: ${p.questions}`].filter(Boolean);
  return html`<li><details ${weak || k === me.id ? html`open` : ""}><summary>${icon("chevron-right")}<span class="name">${curl(p.short)}</span><span class="soft">${parentWord(k)} of ${curl(P[childOf(k)].first)}</span><span class="tag">${p.status}</span></summary><div>${why.map((t) => html`<p>${named(t, me.person)}</p>`)}${k !== me.id && html`<p><a class="link" href="#person/${k}">Open ${curl(p.first)}’s page</a></p>`}${sourceFold(link.sources)}</div></details></li>`;
}
const chain = (p) => html`<ol class="chain">${lineTo(p.id).slice(0, -1).map((k) => step(k, weakest(p.id), p))}</ol>`;

// ---------- The family around this person
const row = (p, { note } = {}) => html`<a class="pair" href="#person/${p.id}"><span class="name">${curl(p.short)}</span><span class="soft small">${datesOf(p)}</span>${note && html`<span class="note soft small">${note}</span>`}</a>`;
const kinRow = ({ r, doubt }) => {
  const dates = [relativeYears(r), doubt].filter(Boolean).join(", ");
  return html`<a class="pair" href="${r.url}"><span class="name">${curl(relativeName(r))}</span><span class="soft small">${curl(dates)}</span></a>`;
};
const FEW = 8;
const fold = (rows) => (rows.length <= FEW + 1 ? rows : html`${rows.slice(0, FEW)}<details class="fold"><summary>${icon("chevron-right")}${rows.length - FEW} more</summary>${rows.slice(FEW)}</details>`);
function family(p) {
  const kin = relativesOf(p.person);
  const partners = p.person.unions.filter((u, i, all) => P[u.partner] && all.findIndex((x) => P[x.partner]?.person === P[u.partner].person) === i);
  const wed = partners.filter((u) => u.label === "Marriage" || !u.label);
  const rest = partners.filter((u) => !wed.includes(u));
  // The position beside this one, so that following a couple stays on the same line of the tree
  const beside = (u) => P[P[u.partner].person.ids.find((id) => p.person.ids.includes(id ^ 1)) || u.partner];
  const said = (u) => (SETTLED.includes(u.status || "") ? "" : `Marriage ${u.status.toLowerCase()}`);
  const mother = [2 * p.id, 2 * p.id + 1];
  const known = parentsOf(p.id);
  const children = [...new Set(p.person.ids.filter((id) => id > 1).map((id) => P[childOf(id)].person))].map((c) => P[c.id]);
  const sideways = new Map();
  for (const x of kin.sideways) sideways.set(x.of, [...(sideways.get(x.of) || []), kinRow(x)]);
  return html`
    ${part("Parents", known.length ? mother.map((id) => (P[id] ? row(P[id]) : html`<p class="pair soft">${cap(parentWord(id))} not found yet</p>`)) : html`<p class="pair soft">Not found yet</p>`)}
    ${wed.length + kin.partners.length > 0 && part("Married", [...wed.map((u) => row(beside(u), { note: said(u) })), ...kin.partners.map(kinRow)])}
    ${rest.length > 0 && part("Had children with", rest.map((u) => row(beside(u), { note: u.label !== "Parents together" && u.label })))}
    ${children.length + kin.children.length > 0 && part("Children", fold([...children.map((c) => row(c)), ...kin.children.map(kinRow)]))}
    ${[...sideways].map(([of, rows]) => part(`Named as brothers and sisters of ${curl(of.first)}`, fold(rows)))}
    ${kin.siblings.length > 0 && part("Brothers and sisters", fold(kin.siblings.map(kinRow)))}
    ${kin.others.length > 0 && part("Others in the records", fold(kin.others.map(kinRow)))}`;
}

// ---------- Facts
const SHOWN = 6;
function facts(p) {
  return [
    ["Maiden name", p.maiden && !p.name.endsWith(p.maiden) ? p.maiden : ""],
    ["Also recorded as", (p.aka || p.alt).filter((n) => n !== p.maiden)],
    ["Places", !p.birth.place && !p.death.place ? p.where : ""],
    ["Buried", /^unknown$/i.test(p.burial) ? "" : p.burial],
    ...p.facts,
  ]
    .map(([label, value]) => [label, words([value].flat().map((v) => inWords(v)?.join(". ") || v))])
    .filter(([, value]) => value.length)
    .map(([label, value]) => html`<div class="detail"><dt>${label}</dt>${value.slice(0, SHOWN).map((v) => html`<dd>${named(placeText(v), p.person)}</dd>`)}${value.length > SHOWN && html`<dd><details class="fold"><summary>${icon("chevron-right")}${value.length - SHOWN} more</summary>${value.slice(SHOWN).map((v) => html`<p>${curl(v)}</p>`)}</details></dd>`}</div>`);
}

// ---------- What waits for the research file
const mentions = (p, list) => (list || []).some((id) => p.person.ids.includes(+id));
const isMap = (image) => /\b(?:map|plat|excerpt)\b/i.test(image.title);
// Printed pages are filed with the photographs. A page number gives them away.
const isPhoto = (image) => /photo/i.test(image.kind || "") && !isMap(image) && !/\bp\. ?\d/.test(image.title);
const citedBy = (p) => words([...p.sources, ...p.events.flatMap((e) => e.sources), ...p.person.stops.flatMap((s) => s.sources)]);
/* Every picture the data links to this person: named with it, in a document about them, or behind a source this page cites.
   Working crops stay out. The same page often exists twice, so a title counts once. */
function archive(p) {
  const linked = [...p.images, ...research.images.filter((i) => mentions(p, i.people)).map((i) => i.id), ...research.documents.filter((d) => mentions(p, d.people)).flatMap((d) => d.images || [])];
  const through = citedBy(p).flatMap((k) => research.byId[k]?.images || []);
  const found = new Map();
  const titles = new Set();
  for (const id of [...linked, ...through]) {
    const image = findImage(id);
    if (!image || found.has(image.file) || isCrop(image) || /\.pdf$/i.test(image.file) || titles.has(plain(image.title))) continue;
    titles.add(plain(image.title));
    found.set(image.file, { image, cited: !linked.includes(id) });
  }
  // A page from before this life, or long after it, is about a relative and goes to the end.
  const span = [p.birth.year || 0, (p.death.year || 9999) + 1];
  const outside = (image) => yearsIn(image).length > 0 && !yearsIn(image).some((y) => y >= span[0] && y <= span[1]);
  const rank = ({ image, cited }) => (isPhoto(image) ? 0 : isMap(image) ? 3 : !cited ? 1 : outside(image) ? 4 : 2);
  return [...found.values()].sort((a, b) => rank(a) - rank(b));
}
const BASIC = ["Birth", "Death", "Marriage", "Burial"];
const yearsIn = (image) => String(`${image.title} ${image.caption || ""}`).match(/\b1[5-9]\d\d\b/g) || [];
/* Where each picture stands in the life: at the one entry that cites its source, or the one of its own year. */
function placed(p, events) {
  const at = new Map();
  const items = archive(p);
  const cited = events.map((e) => new Set(e.sources));
  for (const { image } of items) {
    if (isPhoto(image) || isMap(image)) continue;
    const near = events.map((e, n) => n).filter((n) => events[n].year && (image.sources || []).some((k) => cited[n].has(k)));
    const own = yearsIn(image);
    const same = near.filter((n) => own.includes(String(events[n].year)));
    // A page without a year of its own stands only where a single record rests on it.
    const only = own.length ? [] : near.filter((n) => !BASIC.includes(events[n].type));
    const n = [same, only].find((list) => list.length === 1)?.[0];
    if (n == null || at.get(n)?.strip) continue;
    const others = (image.people || []).map((id) => P[id]).filter(Boolean);
    const [line] = linesNaming(p, image, others.length ? others : everyoneAt(image), events[n].year);
    const cut = line != null && strip(image, line);
    if (cut) at.set(n, { strip: cut, file: image.file });
    else if (!at.has(n)) at.set(n, { scrap: image, file: image.file });
  }
  const used = new Set([...at.values()].map((x) => x.file));
  return { at, rest: items.filter((x) => !used.has(x.image.file)), all: items.length };
}
// Everyone a page reaches through its sources, so that a line that fits two of them goes to neither
const everyoneAt = (image) => [...new Set((image.sources || []).flatMap((k) => [...(research.byId[k]?.people || [])]))].map((id) => P[id]).filter(Boolean);
const doubtIn = (image) => String(image.caption || "").match(/[^.·]*\bpossible match\b[^.]*\./i)?.[0].trim();
function thumb({ image, cited }, p) {
  const year = yearsIn(image)[0];
  const note = [year && !image.title.includes(year) && year, cited && `Used as a source for ${p.first}`].filter(Boolean).join(". ");
  return html`<li class="${isRibbon(image.file) ? "ribbon" : ""}">${picture(image.id, { className: "shown" })}<span class="name">${curl(image.title.replaceAll(" · ", ", "))}</span>${note && html`<span class="soft small">${note}</span>`}${doubtIn(image) && html`<span class="soft small">${curl(doubtIn(image))}</span>`}</li>`;
}
function pictures(p, rest) {
  if (!rest.length) return "";
  // Long strips of a page take a row of their own, after the others.
  const tiles = (list) => list.length > 0 && html`<ul class="shots">${[...list].sort((a, b) => isRibbon(a.image.file) - isRibbon(b.image.file)).map((x) => thumb(x, p))}</ul>`;
  const grid = (list) => {
    const photos = list.filter((x) => isPhoto(x.image));
    return html`${photos.length > 0 && html`<p class="soft">${photos.length > 1 ? "These pictures show" : "This picture shows"} the world around ${p.first}, not ${p.first} in person.</p>`}${tiles(photos)}${tiles(list.filter((x) => !photos.includes(x)))}`;
  };
  const [first, more] = [rest.slice(0, 6), rest.slice(6)];
  // A ship or a village is part of a life, not a likeness. This says so before anyone looks.
  return html`<section class="block"><h2 class="subheading">From the archive</h2>${grid(first)}${more.length > 0 && html`<details class="fold"><summary>${icon("chevron-right")}${more.length} more</summary>${grid(more)}</details>`}</section>`;
}
function papers(p) {
  const documents = research.documents.filter((d) => mentions(p, d.people)).sort((a, b) => (parseInt(a.year) || 9999) - (parseInt(b.year) || 9999));
  const essays = research.essays.filter((e) => mentions(p, (e.ancestors || []).map((a) => String(a.key).replace(/^\D/, ""))));
  return html`${documents.length > 0 && html`<section class="block"><h2 class="subheading">Documents</h2><ol>${documents.map((d) => html`<li class="entry"><time>${d.year}</time><div><h3 class="what"><a class="link" href="#records/document/${docKey(d)}">${curl(d.title)}</a></h3><p>${curl(d.text)}</p></div></li>`)}</ol></section>`}${essays.length > 0 && html`<section class="block"><h2 class="subheading">Background</h2>${essays.map(essay)}</section>`}`;
}
function questions(p) {
  const list = research.questions.filter((q) => mentions(p, q.people));
  const notes = research.notebooks.filter((b) => p.notebooks.includes(b.id));
  return html`${list.length > 0 && html`<h3>${list.some((q) => /^(?:Answered|Resolved|Disproven)/.test(q.status)) ? "Questions" : "Open questions"}</h3><ul class="plain">${list.map((q) => html`<li><a class="link" href="${q.url}">${curl(q.title.replace(/^[A-Z /]+: /, "").replace(/ \(#\d+\)/g, ""))}</a>${q.status && q.status !== "Open" && html` <span class="soft">${q.status}</span>`}</li>`)}</ul>`}${notes.length > 0 && html`<h3>Research notes</h3><ul class="plain">${notes.map((b) => html`<li><a class="link" href="#records/notes/${b.id}">${curl(b.title)}</a></li>`)}</ul>`}`;
}
function sources(p) {
  const cited = words([...p.sources, ...p.events.flatMap((e) => e.sources), ...p.person.stops.flatMap((s) => s.sources), ...(p.link?.sources || [])]).filter((k) => research.byId[k]);
  if (!cited.length) return "";
  return html`<h3>Sources</h3>${cited.length <= FEW ? sourceList(cited) : html`<details class="fold"><summary>${icon("chevron-right")}${cited.length} sources used on this page</summary>${sourceList(cited)}</details>`}`;
}

// ---------- Page
// A long bracket after a date, such as every age in every census, is left for the timeline, which has the date in full.
const vital = (word, v) => {
  const place = v.place && curl(placeText(v.place));
  const date = v.date && String(v.date).replace(/\s*\([^)]{31,}\)/g, "");
  return date || place ? html`<p>${word} ${date && curl(date)}${date && place ? ", " : ""}${place}</p>` : "";
};
// Work that others in the family did too leads to them.
const linkedWork = (p) => {
  const text = workOf(p);
  const out = [];
  let at = 0;
  const places = tradesOf(p)
    .map(({ job, said }) => ({ job, from: text.toLowerCase().indexOf(curl(said).toLowerCase()), long: curl(said).length, n: sameWork(job).size - 1 }))
    .filter((x) => x.from >= 0 && x.n > 0)
    .sort((a, b) => a.from - b.from);
  for (const { job, from, long, n } of places) {
    if (from < at) continue;
    out.push(text.slice(at, from), html`<a class="link" href="#people?work=${encodeURIComponent(job)}" data-tip="${plural(n, "other")} in the family">${text.slice(from, from + long)}</a>`);
    at = from + long;
  }
  return html`${out}${text.slice(at)}`;
};
const save = (p) => {
  const on = isSaved(p);
  return html`<button type="button" class="btn only" data-save aria-pressed="${String(on)}" aria-label="${on ? "Remove from saved" : "Save"}" data-tip="${on ? "Saved" : "Save"}">${icon("bookmark")}</button>`;
};
// The pictures stand inside the timeline, so the page waits for them a moment rather than move under the reader. The life
// itself, the notes and the records are most of the page, so for those it waits until they are here.
const open = (root, [id, at], saved) =>
  !P[id] || P[id].living || (texts.ready && research.ready)
    ? show(root, [id, at], saved)
    : awaiting(
        root,
        el(html`<article class="page personpage"><header class="head">${backLink("People", "#people")}<h1 class="title" tabindex="-1">${curl(P[id].name)}</h1></header></article>`),
        Promise.all([loadTexts().catch(console.warn), Promise.race([loadResearch().catch(console.warn), new Promise((go) => setTimeout(go, 900))])]),
      ).then((here) => here && show(root, [id, at], saved));
function show(root, [id, at], saved) {
  const p = P[id];
  if (!p) return void root.append(el(html`<div class="page personpage lost">${empty("We can’t find that person", "There may be a typo in the address, or the tree has changed since.", html`<div class="buttons"><a class="btn primary" href="#family">Open the tree</a><a class="btn" href="#people">See everyone</a></div>`, quietArt("nothing"))}</div>`));
  // What was typed or sorted in the list belongs to the list.
  if (params.has("q") || params.has("sort")) setParams({ q: "", sort: "" });
  const hidden = p.living;
  const events = life(p);
  const e = evidence(p);
  const others = p.person.ids.filter((k) => k !== p.id);
  const details = hidden ? [] : facts(p);
  const line = lineTo(p.id);
  const dates = !hidden && [vital("Born", p.birth), vital("Died", p.death)].filter(Boolean);
  const stories = hidden ? [] : p.person.stories;
  let found = !hidden && research.ready ? placed(p, events) : null;
  const rows = () => html`${events.map((x, n) => entry(x, p, found?.at.get(n)))}`;
  const main = el(html`<article class="page personpage">
    <header class="head">
      ${backLink("People", "#people")}
      <h1 class="title" tabindex="-1">${curl(p.name)}</h1>
      <div class="soft vitals">${hidden ? html`<p>Living</p>` : dates.length ? dates : html`<p>${cap(p.years) || "Dates not known"}</p>`}${!hidden && workOf(p) && html`<p>${linkedWork(p)}</p>`}${!hidden && serviceOf(p) && html`<p>${serviceOf(p)}</p>`}${p.id > 1 && html`<p>${kinship(p)}</p>`}${p.id > 1 && !hidden && doubt(p) && html`<p>${p.unknown ? `We don’t know who ${own(curl(P[childOf(p.id)].first))} ${parentWord(p.id)} was` : `${doubt(p)} as the ${parentWord(p.id)} of ${curl(P[childOf(p.id)].first)}`}</p>`}</div>
    </header>
    <div class="acts buttons noprint">
      <a class="btn primary" href="#family/${p.id}">In the tree</a>
      ${!hidden && p.person.stops.some((s) => s.shown) && html`<a class="btn" href="#places?person=${p.person.id}">Places</a>`}
      <span class="saver">${save(p)}</span>
      <button type="button" class="btn only" data-share aria-label="Share" data-tip="Share">${icon("share")}</button>
      ${printButton("Print this page", "only")}
      <button type="button" class="btn only" data-more aria-label="More" aria-haspopup="menu" data-tip="More">${icon("ellipsis")}</button>
    </div>
    <div class="lead-in">
      <div class="drawing"></div>
      ${line.length > 1 && html`<nav class="lineage" aria-label="The line down from here"><h2>The line down from here</h2><ol>${line.map((k) => html`<li>${k === p.id ? html`<span class="name" aria-current="page">${curl(p.short)}</span>` : html`<a class="name" href="#person/${k}">${curl(P[k].short)}</a>`}</li> `)}</ol><p class="noprint"><a class="btn" href="#line/${p.id}">Follow the line</a></p></nav>`}
    </div>
    <div class="beside">
      <div class="kin">${family(p)}</div>
      <div class="extra">
        ${!hidden && p.id > 1 && part("How sure we are", html`<p class="sure">${sure(p, e.text)}</p><p><button type="button" class="link" data-why>See the evidence</button></p>`, "short noprint")}
        ${stories.length > 0 && part(stories.length > 1 ? "Stories" : "Story", html`<a class="tile" href="${stories[0].url}">${artBox(stories[0])}<span class="name">${curl(stories[0].title)}</span></a>${stories.slice(1).map((s) => html`<a class="pair" href="${s.url}"><span class="name">${curl(s.title)}</span></a>`)}`, "told")}
        ${details.length > 0 && part("Facts", html`<dl class="details">${details}</dl>`)}
        ${!hidden && p.family && part("More about the family", html`<p>${named(p.family, p.person)}</p>`)}
        ${!hidden && p.portrait && part("Portrait", html`<p>${curl(p.portrait[0])}</p>${sourceFold([p.portrait[1]].flat())}`)}
      </div>
    </div>
    ${!hidden && html`<div class="body" data-gallery>
      ${lost("The longer texts on this page")}
      ${p.story && html`<section class="block"><h2 class="vh">Life</h2><div class="reading">${prose(p.story, p.person, linker(around(p), p.person))}</div></section>`}
      ${events.length > 0 && html`<section class="block"><h2 class="subheading">What the records say</h2><ol class="events">${rows()}</ol></section>`}
      <div class="pictures"></div>
      <div class="papers"></div>
      ${p.notes && html`<section class="block"><h2 class="subheading">Notes</h2><div class="text">${prose(p.notes, p.person)}</div></section>`}
      ${p.earlier && html`<section class="block"><details class="fold"><summary>${icon("chevron-right")}Earlier notes</summary><div class="text"><p class="soft">Written before the last rounds of research. Where the two differ, go by the page above.</p>${prose(p.earlier, p.person)}</div></details></section>`}
      ${html`<section class="block evidence" id="evidence"><h2 class="subheading" tabindex="-1">${p.id > 1 ? "How sure we are" : "Sources"}</h2><div class="text">
        ${p.id > 1 && html`<p>${sure(p, stepNote(p))}</p>${!p.unknown && (!SETTLED.includes(P[weakest(p.id)].status) || !p.proven) && html`<p>${verdict(p)}</p>`}`}
        ${others.length > 0 && html`<p>${curl(p.first)} is in the tree ${["", "twice", "three times", "four times"][others.length] || `${others.length + 1} times`}. ${others.length > 1 ? "The other lines" : "The other line"}</p><ul class="plain">${others.map((k) => html`<li><a class="link" href="#person/${k}">Through ${curl(P[parting(k, p.id)].short)}</a></li>`)}</ul>`}
        ${p.id > 1 && html`<h3>Step by step</h3>${chain(p)}`}
        ${p.conflicts && html`<h3>Where the records disagree</h3>${prose(p.conflicts, p.person)}`}
        ${p.questions && html`<h3>What we’re still looking for</h3>${prose(p.questions, p.person)}`}
        ${p.alternatives.length > 0 && html`<h3>Other possible parents</h3>${p.alternatives.map((a) => html`<p>${curl(`${a.name}. ${a.text}`)}</p>${sourceFold(a.sources)}`)}`}
        <div class="asked"></div><div class="cited"></div><p class="noprint about"><a class="link" href="#records/sources?who=${p.person.id}">Records about ${p.first}</a></p>
      </div></section>`}
    </div>`}
  </article>`);

  const side = $(".beside", main);
  const extra = $(".extra", main);
  // On a phone the life itself comes before the smaller facts.
  const seat = () => (narrow.matches ? main.append(extra) : side.append(extra));
  seat();
  narrow.addEventListener("change", seat);
  const evidenceHead = $("#evidence h2", main);
  const toEvidence = (smooth) => {
    evidenceHead?.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "instant" });
    evidenceHead?.focus({ preventScroll: true });
  };
  const again = () => main.isConnected && ($(".saver", main).innerHTML = save(p));
  main.onclick = async (event) => {
    const hit = (q) => event.target.closest(q);
    if (hit("[data-save]")) {
      toggleSaved(p);
      $("[data-save]", main).focus({ preventScroll: true });
    }
    if (hit("[data-share]")) (await import("./share.js")).share({ person: p });
    if (hit("[data-why]")) toEvidence(!matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (hit("[data-more]"))
      menu(hit("[data-more]"), [parentsOf(p.id).length > 0 && { label: "Start the tree here", icon: "git-branch", href: `#branch/${p.id}` }, { label: "Print this page", icon: "printer", act: printPage }].filter(Boolean), { label: "More", align: "end" });
    if (hit("[data-print]")) printPage();
  };
  addEventListener("saved", again);
  root.append(main);
  const chart = !hidden && lifeChart(p, moments(events, p));
  if (chart) {
    $(".drawing", main).append(chart);
    chart.draw();
  } else $(".drawing", main).remove();
  // The way down is read from the far end, where the reader is.
  leaving = () => {
    narrow.removeEventListener("change", seat);
    removeEventListener("saved", again);
  };
  if (!at) looked(p);
  if (hidden) return;
  const fill = () => {
    if (!main.isConnected) return;
    if (!found) {
      found = placed(p, events);
      if (found.at.size) $(".events", main).innerHTML = String(rows());
    }
    $(".pictures", main).innerHTML = pictures(p, found.rest);
    $(".papers", main).innerHTML = papers(p);
    $(".asked", main).innerHTML = questions(p);
    $(".cited", main).innerHTML = sources(p);
  };
  const after = () => at === "evidence" && !saved && setTimeout(() => toEvidence(false));
  if (research.ready) {
    fill();
    return void after();
  }
  const done = loadResearch().then(fill).catch(console.warn);
  // Coming back to a scrolled page, or going to its end: wait, so that there is something to scroll to.
  if (saved || at) return done.then(after);
}
let leaving;

export default {
  section: "people",
  layout: "page",
  title: ([id]) => (P[id] ? curl(bare(P[id].name)) : "Not found"),
  open,
  update: () => false,
  leave: () => {
    leaving?.();
    leaving = null;
    return {};
  },
};
