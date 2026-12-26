// People: everyone in the tree, the other relatives the records name, the surnames, and whom this reader saved.
/* #people            everyone, grouped the way "Sort" says        ?sort=name  ?sort=-birth  ?q=dean  and the filter
   #people/kin        relatives; #people/kin/3 counts from one and #people/relative/2 from nought, as older links do
   #people/names      surnames
   #people/glance     patterns in the whole family
   #people/saved      saved and lately seen
   #people/tree       older links to the tree
   #people/candidates older links to possible ancestors: one of them, or the open questions under Records */
import { $, $$, calm, el, html, icon, say } from "./dom.js";
import { P, datesOf, everyone, familyOf, genOf, isMale, isStrong, levelText, levels, loadResearch, loadTexts, relatives, research, texts, thumbOf, smallOf } from "./model.js";
import { cap, curl, placeName, plain, plural, words } from "./names.js";
import { quietArt } from "./art.js";
import { createGlance } from "./glance.js";
import { filterButton, filterChips, isFiltered, matcher, nothingLeft, onFilter } from "./filter.js";
import { params, setParams, swap } from "./router.js";
import { SITE } from "./site.js";
import { awaiting, empty, familyClass, personLink, searchField, select, sourceFold } from "./ui.js";
import { imageUrl } from "./viewer.js";
import { recent, saved, toggleSaved, isSaved } from "./you.js";

// ---------- Text that mentions people by their number in the tree
const RECORD =
  /(?:grave|certificate|cert\.?|index|fg|kydc|household|sheet|book|bk|roll|instrument|entry|permit|dwelling|page|p\.|no\.?|lot|survey|memorial|\d)\s*$/i;
// The name written out behind the number. It ends with its sentence: "#32 William Perry Colson. Needs …".
const WORD = "(?:\\p{Lu}\\.|\\p{Lu}[\\p{L}'’-]+(?!\\p{L}))";
const NAME_AFTER = new RegExp(`^ ((?:(?:Rev|Col|Capt|Maj|Dr|Gov|Hon|Cpl|Pvt|Lt|Rt)\\. )*(?:${WORD})(?: (?!(?:Sr|Jr)\\.)(?:${WORD}|["“][^"”]+["”]))*(?: (?:Sr|Jr)\\b\\.?)?)`, "u");
// "(#87/#89)" is one person in two places. Behind the name it says nothing; elsewhere the name says it once.
const PLACES = /\s*\((#\d+(?:(?:,| and|, and|\s*[/&=])?\s*#\d+)*)\)/g;
const once = (source) =>
  source.replace(PLACES, (all, list, at) => {
    const ids = list.match(/\d+/g);
    if (!ids.every((id) => P[id]) || new Set(ids.map((id) => P[id].person)).size > 1) return all;
    const p = P[ids[0]];
    const front = source.slice(Math.max(0, at - 60), at);
    return front.includes(p.first) || (p.surname && front.includes(p.surname)) ? "" : ` (#${ids[0]})`;
  })
    // "Parents (#92–#93) remain open", "his mother #75": places in the tree where nobody is yet.
    .replace(/(\b(?:parents?|mother|father|wife|husband)(?: of [^;()]{3,40})?) \(?#(\d{1,5})(?:[/–&, -]+#(\d{1,5}))*(?:\)|(?!\))\b)/gi, (all, who, a, b) => (P[a] || P[b] ? all : who))
    // "the real #274 John Chipman": not one of ours, so his name is enough.
    .replace(/#(\d{2,5}) (?=\p{Lu}[\p{L}.]+ \p{Lu})/gu, (all, n, at, whole) => (P[n] || RECORD.test(whole.slice(0, at)) ? all : ""))
    .replace(/\b([JS]r)\.\.(?!\.)/g, "$1.");
// "#4 Johnny Colson (son of #8 & #9)" reads "Johnny Colson (son of William Perry Colson and Annabell Dean)".
// Every name becomes a link, except the person the page is about. `met` collects the people linked.
export const named = (text, me, met) => html`${pieces(text, me, met)}`;
function pieces(text, me, met = new Set(), link = (person, words) => html`<a class="link" href="#person/${person.id}">${words}</a>`) {
  const out = [];
  let at = 0;
  const source = once(curl(text)).replace(/(#\d+) (?:->|→) (?=#\d)/g, "$1 to ");
  for (const m of source.matchAll(/#(\d+)((?:\s*[/&]\s*#\d+)*)/g)) {
    const all = [m[1], ...[...m[2].matchAll(/#(\d+)/g)].map((x) => x[1])];
    if (RECORD.test(source.slice(0, m.index)) || !all.every((id) => P[id])) continue;
    const people = [...new Set(all.map((id) => P[id].person))];
    const write = (person, text) => {
      met.add(person);
      return person === me ? text : link(person, text);
    };
    out.push(source.slice(at, m.index));
    at = m.index + m[0].length;
    const name = people.length === 1 && source.slice(at).match(NAME_AFTER)?.[1];
    if (name) {
      out.push(write(people[0], name));
      at += name.length + 1;
    } else people.forEach((person, i) => out.push(i ? (i === people.length - 1 ? " and " : ", ") : "", write(person, curl(person.short))));
  }
  return [...out, source.slice(at)];
}
/* Names written out in full, as in a story: the first time someone is named, the name leads to them.
   near: the people the text can be about. A name that also fits someone else among them, or a relative of theirs, stays plain. */
export function linker(near, me) {
  const met = new Set();
  const crowd = new Set(near.map((p) => p.person));
  const fits = new Map();
  const add = (name, who) => {
    const text = curl(name).replace(/\s+/g, " ").trim();
    if (/ /.test(text) && !/[[\]?(]|^(?:Unknown|Mrs?\.?) /.test(text)) fits.set(text, (fits.get(text) || new Set()).add(who));
  };
  for (const p of crowd) for (const n of spellings(p)) add(n, p);
  for (const r of relatives) if (relativePeople(r).some((p) => crowd.has(p.person))) for (const n of spellings({ name: relativeName(r), alt: [] })) add(n, r);
  const known = [...fits].filter(([, who]) => who.size === 1 && crowd.has([...who][0])).map(([name, who]) => [name, [...who][0]]).sort((a, b) => b[0].length - a[0].length);
  // Longer spellings that fit two people still have to be seen, or a shorter one inside them would be linked.
  const all = [...fits.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!known.length) return (text) => named(text, me, met);
  const who = new Map(known);
  const test = new RegExp(`(?<![\\p{L}\\p{N}])(?:${all.join("|")})(?![\\p{L}\\p{N}]|,? (?:Sr|Jr|II|III|IV)\\b)`, "gu");
  return (text) => {
    const out = pieces(text, me, met).map((part) => {
      if (typeof part !== "string") return part;
      const bits = [];
      let at = 0;
      for (const m of part.matchAll(test)) {
        const person = who.get(m[0]);
        if (!person || person === me || met.has(person)) continue;
        met.add(person);
        bits.push(part.slice(at, m.index), html`<a class="link" href="#person/${person.id}">${m[0]}</a>`);
        at = m.index + m[0].length;
      }
      return html`${bits}${part.slice(at)}`;
    });
    return html`${out}`;
  };
}
const NICK = /\s*["“‘(]([^"”’)]+)["”’)]\s*/;
const RANK = /^(?:(?:Col|Colonel|Capt|Captain|Rev|Dr|Gov|Governor|Judge|Lt|Lieutenant|Maj|Major|Gen|Sgt|Cpl|Pvt|Deacon|Elder|Hon|Sir)\.? )+/;
const TAIL = /,? (?:Sr|Jr|II|III|IV)\.?$/;
// "Robert E. “Sam” Linton Sr." is also Robert E. Linton Sr., Robert Linton and Sam Linton.
function spellings(p) {
  const out = new Set();
  // "Nancy Jump (unproven tradition)": a name with a remark behind it is one we are not sure of.
  const others = [...(p.alt || []), ...(p.aka || [])].filter((n) => !/\([^)]*\b[a-z]{4,}/.test(n));
  for (const name of [p.name, p.short, ...others].filter(Boolean)) {
    const nick = name.match(NICK)?.[1];
    const clean = name.replace(NICK, " ").trim();
    const core = clean.replace(RANK, "").replace(TAIL, "");
    const parts = core.split(" ");
    const last = parts.at(-1);
    for (const n of [name, clean, clean.replace(RANK, ""), core, parts.length > 2 && `${parts[0]} ${last}`, nick && !/\s/.test(nick) && `${nick} ${last}`]) if (n) out.add(n);
  }
  if (p.maiden && p.first) out.add(`${p.first} ${p.maiden}`);
  // A wife is often written with her husband's name, which can make her a namesake of her own daughter.
  if (p.first && p.unions && !isMale(p.id)) for (const u of p.unions) if (P[u.partner]?.surname) out.add(`${p.first} ${P[u.partner].surname}`);
  return out;
}
export const listOf = (items) => items.map((x, i) => html`${i ? (i === items.length - 1 ? " and " : ", ") : ""}${x}`);

// ---------- Relatives: people the records name who are not in the tree themselves
const DATED = /\s*\(([^()]*\d{3}[^()]*)\)$/;
export const relativeName = (r) => r.name.replace(DATED, "");
const lifeOf = (r) => (r.life || r.name.match(DATED)?.[1] || "").replace(/\s+[-–]\s+/g, "–");
// The relation, with everyone it mentions as "#12". Some lists give numbers in the text, others only beside it.
const tied = new Map();
function ties(r) {
  if (tied.has(r)) return tied.get(r);
  let text = r.relation;
  const found = new Set(r.people.filter((id) => P[id]).map((id) => P[id].person.id));
  if (!/#\d/.test(text)) {
    const pool = found.size ? [...found].map((id) => P[id]) : everyone;
    const known = pool.flatMap((p) => words([p.name, p.short, ...p.alt, `${p.first} ${p.surname}`]).filter((n) => n.includes(" ")).map((n) => [n, p.person.id]));
    known.sort((a, b) => b[0].length - a[0].length);
    for (const [name, id] of known) {
      if (found.size && !found.has(id)) continue;
      if (!text.includes(name)) continue;
      text = text.replace(name, "#" + id);
      found.add(id);
    }
  }
  const ids = (part) => [...part.matchAll(/#(\d+)/g)].map((m) => +m[1]).filter((id) => P[id]);
  const list = [];
  const ROLE = /^\W*(?:[\w-]+ ){0,4}?((?:half-)?(?:brother|sister|sibling|son|daughter|dau|children|child|wife|husband|widow|spouse)s?)\.?(?: (?:\([^)]*\) )?and (?:\w+ )?[\w-]+)? of (.*#.*)$/i;
  const read = (clause) => {
    const m = clause.match(ROLE);
    if (!m) return;
    const word = m[1].toLowerCase();
    const kind = /brother|sister|sibling/.test(word) ? "sibling" : /wife|husband|widow|spouse/.test(word) ? "partner" : "child";
    for (const id of ids(m[2])) list.push({ kind, of: P[id].person, word: / and /.test(m[0]) ? "" : word });
  };
  // "Sister of #4 (daughter of #8 and #9)" says two things about her. In "Husband of Clara (sister of #4)" and in
  // "son of William, brother of #4" the second one is about Clara and William, who are not in the tree: leave those out.
  for (const clause of text.split(/;\s*(?![^()]*\))/)) {
    const [main, aside] = clause.split(/\s*\((?=(?:infant |only )?(?:sons?|daughters?|dau\.|brother|sister) of )/);
    for (const x of main.replace(/ *\([^)]*\)/g, "").split(/, (?=[a-z -]+ of )| \/ (?=[a-z -]+ of )|\. | · /)) read(x);
    if (aside && main.includes("#")) read(aside.split(/[,)]/)[0]);
  }
  // A relation the site is less sure of than the research says so in _data/display.json, by name.
  const doubt = SITE.display.doubts?.[relativeName(r)] || r.relation.match(/^\W*(?:possible connection|possible|probable|candidate|reported|unverified)\b/i)?.[0].toLowerCase() || "";
  const result = { people: [...found].map((id) => P[id]), list, doubt: /probable/.test(doubt) ? "probable" : doubt ? "possible" : "" };
  tied.set(r, result);
  return result;
}
export const relativePeople = (r) => ties(r).people;
/* Whoever may still be alive is named and nothing more: "living" where the records say so, "undated" for someone without
   dates beside living people. The second is only a precaution, so the page never says it: dates and notes stay out silently. */
const privacy = new Map();
export function mayLive(r) {
  if (!privacy.has(r)) {
    const life = lifeOf(r);
    const near = ties(r).list.flatMap((t) =>
      t.kind === "child" ? t.of.ids.filter((id) => id > 1).map((id) => P[id >> 1].living) : [t.of.living],
    );
    // The data says it for each of them, where it does. Otherwise the dates have to.
    privacy.set(r, r.living === true ? "living" : r.living === false || /\d{4}/.test(life) ? "" : /\bliving\b/i.test(life + r.relation) ? "living" : !life && near.some(Boolean) ? "undated" : "");
  }
  return privacy.get(r);
}
export const relativeLife = (r) => (mayLive(r) === "living" ? "living" : lifeOf(r));
export const relativeYears = (r) =>
  relativeLife(r).replace(/(?:\b\d{1,2} )?\b(?:Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? (?=\d{4})/g, "").replace(/\b(?:ca\.|abt\.?|about) (?=\d)/g, "c. ");
/* Who stands where around one person: { siblings, children, partners, sideways, others }
   Brothers and sisters of a child in the tree are children too, unless something is in doubt: a half-brother, a relation that isn't
   settled, or a parent who may be the wrong one. Those are "sideways", and the page says whose brothers and sisters they are. */
export function relativesOf(person) {
  const out = { siblings: [], children: [], partners: [], sideways: [], others: [] };
  const mine = person.ids.filter((id) => id > 1).map((id) => P[id >> 1].person);
  for (const r of relatives) {
    const { people, list, doubt } = ties(r);
    const here = list.filter((t) => t.of === person);
    const half = here.find((t) => /^half-/.test(t.word));
    const row = { r, doubt: [half?.word, doubt].filter(Boolean).join(", ") };
    if (here.length) {
      const { kind } = here[0];
      out[{ sibling: "siblings", child: "children", partner: "partners" }[kind]].push(row);
    } else if (list.some((t) => t.kind === "sibling" && mine.includes(t.of)) && !list.some((t) => t.kind === "child")) {
      const tie = list.find((t) => mine.includes(t.of));
      const sure = !doubt && !/^half-/.test(tie.word) && isStrong(P[person.ids.find((id) => id > 1 && P[id >> 1].person === tie.of)]);
      if (sure) out.children.push(row);
      else out.sideways.push({ ...row, doubt: [/^half-/.test(tie.word) && tie.word, doubt].filter(Boolean).join(", "), of: tie.of });
    }
    else if (people.some((p) => p.person === person)) out.others.push(row);
  }
  return out;
}
// Brothers and sisters the records name for someone, or name as children of the same parents
export const siblingsOf = (person) => {
  const parents = person.ids.flatMap((id) => [P[2 * id], P[2 * id + 1]]).filter(Boolean).map((p) => p.person);
  return relatives.flatMap((r) => {
    const { list } = ties(r);
    const tie = list.find((t) => t.of === person && t.kind === "sibling") || (!list.some((t) => t.of === person) && list.find((t) => t.kind === "child" && parents.includes(t.of)));
    return tie ? [{ r, word: tie.word.replace(/^(?:daughter|dau)$/, "sister").replace(/^son$/, "brother") }] : [];
  });
};
// Written out plainly: no abbreviations, no shouting, and nobody described by what they are to the starting person.
const relationText = (r) =>
  cap(
    (r.said || r.relation)
      .replace(/ \((?:\d+x |2x )?(?:maternal |paternal )?(?:great-)+(?:uncle|aunt)\)/gi, "")
      .replace(/; family-reported (?:maternal|paternal) (?:uncle|aunt) of [^;]*/i, "")
      .replace(/([\p{L}.]+) \((\d{1,4})\)/gu, (m, word, id) => (P[id]?.name.includes(word) ? word : m))
      .replace(/\bdau\./g, "daughter")
      .replace(/ (?:—|·) /g, ". ")
      .replace(/\b[A-Z]{4,}\b/g, (w) => w[0] + w.slice(1).toLowerCase()),
  );
// The same as plain words: "Sister of Johnny Colson (daughter of William Perry Colson and Annabell Catherine Dean)"
export const relativeText = (r) => pieces(relationText(r), null, new Set(), (person, words) => words).join("");

// ---------- What the pages share
const has = (text, q) =>
  plain(q)
    .split(/\s+/)
    .every((w) => text.includes(w));
const haystack = new Map();
const searchable = (p) => {
  if (!haystack.has(p.person))
    haystack.set(p.person, plain([p.name, p.short, p.maiden, ...p.alt, ...(p.aka || []), p.living ? "living" : [p.years, p.birth.place, p.death.place, p.where].join(" ")].filter(Boolean).join(" ")));
  return haystack.get(p.person);
};
const query = () => (params.get("q") || "").trim();
const tabs = () =>
  [
    ["", "People"],
    ["kin", relatives.length ? "Relatives" : ""],
    ["names", "Surnames"],
    ["glance", "At a glance"],
    ["saved", "Saved"],
  ].filter(([, label]) => label);
const KEPT = ["family", "sure", "born", "place", "how", "story", "picture", "work"];
// The filter comes along to the next tab; the words typed in this one stay behind.
const keep = () => "?" + KEPT.filter((k) => params.has(k)).map((k) => `${k}=${encodeURIComponent(params.get(k)).replaceAll("%2C", ",")}`).join("&");

/* One page: the title, the tabs, the tools of this tab, the filter in words, then the list.
   of: how the count is written, or nothing for a tab without a filter */
function frame(root, { now, find, sorter, of, draw }) {
  const node = el(html`<div class="page peoplepage">
    <h1 class="title" tabindex="-1">People</h1>
    <div class="bar noprint"><nav class="tabs" aria-label="People">${tabs().map(([key, label]) => html`<a href="#people${key && "/" + key}${keep()}" ${key === now ? html`aria-current="page"` : ""}>${label}</a>`)}</nav><div class="acts"></div></div>
    <p class="tally soft small" role="status" hidden></p>
    <div class="out"></div>
  </div>`);
  const acts = $(".acts", node);
  const out = $(".out", node);
  if (find) acts.append(searchField({ label: find, value: query(), onInput: (q) => setParams({ q }) }));
  if (of) {
    acts.append(filterButton());
    $(".tally", node).before(filterChips({ count: of }));
  }
  if (sorter) acts.append(sorter);
  acts.hidden = !acts.children.length;
  let drawn;
  const asked = () => ["q", "sort", ...KEPT].map((k) => params.get(k) || "").join("\n");
  const paint = () => {
    drawn = asked();
    draw(out);
    const tally = $(".tally", node);
    tally.hidden = !query() || isFiltered();
    tally.textContent = of?.() || "";
  };
  root.append(node);
  paint();
  // The router announces every address once, also the one just drawn.
  const stop = onFilter(() => (!node.isConnected ? stop() : asked() !== drawn && paint()));
  // Tabs keep their names on one line; bring the one that is open into sight.
  const open = $("[aria-current]", node);
  open.parentElement.scrollLeft = open.offsetLeft - 60;
  return { node, out, paint };
}
const missing = (what) => (query() ? nothingLeft(`No ${what} match “${query()}”`) : nothingLeft(`No ${what} match`));

// ---------- Everyone
const byName = (a, b) => (a.surname || a.name).localeCompare(b.surname || b.name) || a.first.localeCompare(b.first) || a.id - b.id;
const byId = (a, b) => a.id - b.id;
const rank = (p) => (p.id === 1 ? -1 : levels().indexOf(p.status));
export const doubtRank = (p) => Math.max(0, rank(p));
const letter = (p) => plain(p.surname || p.name).replace(/[^a-z]/g, "")[0]?.toUpperCase() || "?";
const span = (year) => (year ? `${Math.floor(year / 50) * 50} to ${Math.floor(year / 50) * 50 + 49}` : "");
const undated = (p, word) => (p.living ? "Living" : `${word} not known`);
const back = (gen) => (gen ? `${plural(gen, "generation")} back` : "Starting person");
/* value    what is compared; people without one come last, whichever way the list runs
   group    the heading above each part */
const SORTS = {
  family: { label: "Family", value: (p) => familyOf(p.id), then: byId, group: (p) => (familyOf(p.id) ? SITE.branches[familyOf(p.id) - 1][1] : "Closest generations"), tint: (p) => familyClass(p.id) },
  name: { label: "Name", value: (p) => plain(p.surname || p.name), then: byName, group: letter, jump: true },
  birth: { label: "Birth", value: (p) => (p.living ? null : p.birth.year || null), then: byName, group: (p) => (!p.living && span(p.birth.year)) || undated(p, "Birth") },
  death: { label: "Death", value: (p) => p.death.year || null, then: byName, group: (p) => span(p.death.year) || undated(p, "Death") },
  gen: { label: "Generation", value: (p) => genOf(p.id), then: byId, group: (p) => back(genOf(p.id)) },
  sure: { label: "How sure we are", value: rank, then: byId, group: (p) => (p.id === 1 ? "Starting person" : p.status), note: (p) => (p.id === 1 ? "" : levelText(p.status)) },
};
const sorting = () => {
  const text = params.get("sort") || "";
  const key = text.replace(/^-/, "");
  return SORTS[key] ? { key, down: text !== key } : { key: "family", down: false };
};
const found = () => {
  const pass = matcher();
  const q = query();
  return everyone.filter((p) => pass(p) && (!q || has(searchable(p), q)));
};
function ordered(list) {
  const { key, down } = sorting();
  const { value, then } = SORTS[key];
  const turn = down ? -1 : 1;
  return list.sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x == null || y == null) return (x == null) - (y == null) || (a.living || 0) - (b.living || 0) || then(a, b);
    return turn * (typeof x === "string" ? x.localeCompare(y) : x - y) || then(a, b);
  });
}
// County and state are enough in a list. The person’s page has the full place.
const town = (place) => placeName(curl(place)).split(", ").slice(-3).join(", ").replace(/^USA$/, "United States");
const dateIn = (v) => v.date.replace(/ \([^)]*\)/g, "").split(/ \/ /)[0] || (v.year ? String(v.year) : "");
// Where someone was born or, when nobody knows, another place that belongs to them, and which it is.
export function whereOf(p) {
  if (p.living) return "";
  if (p.birth.place) return { text: town(p.birth.place) };
  if (p.death.place) return { word: "Died in", text: town(p.death.place) };
  if (p.where) return { text: town(p.where) };
  const stop = p.person.stops[0];
  return stop ? { word: "Recorded in", text: town(stop.place) } : "";
}
const placeLine = (p) => {
  const w = whereOf(p);
  return w && html`${w.word && w.word + " "}${w.text}`;
};
const twins = () => {
  const seen = new Map();
  for (const p of everyone) seen.set(p.short, (seen.get(p.short) || 0) + 1);
  return seen;
};
let same;
// Two people with one name and nothing else to tell them apart: say whose parent each one is.
const apart = (p) => {
  same ??= twins();
  return same.get(p.short) > 1 && !(p.years && whereOf(p)) && p.id > 1 && html`<span class="soft small">Parent of ${curl(P[p.id >> 1].short)}</span>`;
};
const shot = (p) => {
  const image = p.images.map((id) => research.image?.[id]).find(Boolean);
  return image && html`<a class="shot" data-gallery href="${imageUrl(image.id)}" aria-label="Picture: ${curl(image.title)}"><img src="${smallOf(image.file)}" width="44" height="32" alt="" loading="lazy" decoding="async"></a>`;
};
const row = (p) =>
  html`<tr role="row"><th scope="row" role="rowheader" class="c-name"><a class="name" href="#person/${p.id}">${curl(p.name)}</a>${apart(p)}</th><td role="cell" class="c-dates">${cap(datesOf(p))}</td><td role="cell" class="c-born">${p.living ? "Living" : dateIn(p.birth)}</td><td role="cell" class="c-died">${p.living ? "" : dateIn(p.death)}</td><td role="cell" class="c-where">${placeLine(p)}</td><td role="cell" class="c-sure">${p.id > 1 && !p.living && p.status}</td><td role="cell" class="c-shot">${shot(p)}</td></tr>`;
function table(list) {
  const { key, down } = sorting();
  const { group, tint, note, jump } = SORTS[key];
  const heads = [["name", "Name"], ["birth", "Born"], ["death", "Died"], ["", "Where"], ["sure", "How sure"]];
  const parts = [];
  for (const p of list) {
    const label = group(p);
    if (parts.at(-1)?.label !== label) parts.push({ label, people: [] });
    parts.at(-1).people.push(p);
  }
  const all = new Map();
  for (const p of everyone) all.set(group(p), (all.get(group(p)) || 0) + 1);
  const head = ([k, label], i) =>
    k
      ? html`<th scope="col" role="columnheader" class="c-${["name", "born", "died", "", "sure"][i]}" aria-sort="${k === key ? (down ? "descending" : "ascending") : "none"}"><button type="button" data-sort="${k}">${label}${icon("chevron-down")}</button></th>`
      : html`<th scope="col" role="columnheader" class="c-where">${label}</th>`;
  const count = (part) => (part.people.length === all.get(part.label) ? plural(part.people.length, "person", "people") : `${part.people.length} of ${all.get(part.label)}`);
  return html`<div>${jump && parts.length > 4 && html`<nav class="letters" aria-label="Letters">${parts.map((x, i) => html`<button type="button" data-to="${i}">${x.label}</button>`)}</nav>`}<table role="table" aria-label="People"><thead role="rowgroup"><tr role="row">${heads.map(head)}<th scope="col" role="columnheader" class="c-shot"><span class="vh">Picture</span></th></tr></thead>${parts.map(
    (x, i) =>
      html`<tbody role="rowgroup"><tr class="part" role="row" data-part="${i}"><th colspan="6" scope="rowgroup" role="rowheader"><h2 class="subheading">${tint?.(x.people[0]) && html`<span class="swatch ${tint(x.people[0])}"></span>`}${x.label}</h2><span class="soft small">${note?.(x.people[0]) && note(x.people[0]) + " "}${count(x)}</span></th></tr>${x.people.map(row)}</tbody>`,
  )}</table></div>`;
}
function people(root) {
  const sorter = select({
    label: "Sort by",
    value: sorting().key,
    options: Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label })),
    onChange: (sort) => setParams({ sort: sort === "family" ? "" : sort }),
  });
  sorter.classList.add("plain", "sorter");
  const { out, paint } = frame(root, {
    now: "",
    find: "Find a person",
    sorter,
    of: () => `${found().length} of ${plural(everyone.length, "person", "people")}`,
    draw(out) {
      const list = ordered(found());
      sorter.value = sorting().key;
      out.replaceChildren(list.length ? el(table(list)) : missing("people"));
    },
  });
  out.onclick = (e) => {
    const to = e.target.closest("[data-to]");
    if (to) {
      const goal = $(`[data-part="${to.dataset.to}"]`, out);
      goal.scrollIntoView({ block: "start", behavior: calm.matches ? "instant" : "smooth" });
      const first = $("a", goal.nextElementSibling);
      first?.focus({ preventScroll: true });
    }
    const key = e.target.closest("[data-sort]")?.dataset.sort;
    if (!key) return;
    const { key: was, down } = sorting();
    setParams({ sort: was === key && !down ? "-" + key : key });
    $(`[data-sort="${key}"]`, out)?.focus({ preventScroll: true });
    say(`Sorted by ${SORTS[key].label.toLowerCase()}${was === key && !down ? ", last first" : ""}`);
  };
  return pictures(out, paint);
}
// Who has a picture is known once the research has arrived. Fill the empty cells without touching the rest.
function pictures(out, paint) {
  if (research.ready) return;
  const wait = loadResearch()
    .then(() => {
      if (!out.isConnected) return;
      if (params.has("picture")) return paint();
      for (const tr of $$("tbody tr:not(.part)", out)) {
        const p = P[$(".c-name a", tr).hash.split("/")[1].split("?")[0]];
        const markup = shot(p);
        if (markup) $(".c-shot", tr).innerHTML = markup;
      }
    })
    .catch(console.warn);
  if (params.has("picture")) return wait;
}

// ---------- Relatives
const kinFamily = (r) => {
  const p = ties(r).people[0];
  return p ? familyOf(p.id) : -1;
};
const kinText = new Map();
const kinSearch = (r) => {
  if (!kinText.has(r)) kinText.set(r, plain([relativeName(r), r.relation, relativeLife(r), mayLive(r) ? "" : r.notes, ...ties(r).people.map((p) => p.name)].join(" ")));
  return kinText.get(r);
};
const kinFound = () => {
  const pass = matcher();
  const on = isFiltered();
  const q = query();
  return relatives.filter((r) => (!on || ties(r).people.some(pass)) && (!q || has(kinSearch(r), q)));
};
const kinRow = (r) => {
  const met = new Set();
  const relation = named(relationText(r), null, met);
  // In a list that only numbers its people beside the text, link the ones the text did not.
  const rest = [...new Set(ties(r).people.map((p) => p.person))].filter((p) => !met.has(p));
  const line = relativeLife(r) || (mayLive(r) && ties(r).doubt);
  return html`<li class="kin" id="kin-${r.n}" tabindex="-1"><div><h3 class="name">${curl(relativeName(r))}</h3>${line && html`<p class="soft small">${cap(curl(line))}</p>`}</div><div><p>${relation}</p>${!mayLive(r) && r.notes && html`<p class="soft">${named(r.notes)}</p>`}${rest.length > 0 && html`<p class="soft">See ${listOf(rest.map((p) => personLink(p.id, p.short)))}</p>`}${sourceFold(r.sources)}</div></li>`;
};
function kin(root, focus) {
  if (focus) for (const k of ["q", ...KEPT]) params.delete(k);
  const { out } = frame(root, {
    now: "kin",
    find: "Find a relative",
    of: () => `${kinFound().length} of ${plural(relatives.length, "entry", "entries")}`,
    draw(out) {
      const list = kinFound();
      const order = [...SITE.branches.map((_, i) => i + 1), 0, -1];
      const groups = order.map((f) => [f, list.filter((r) => kinFamily(r) === f)]).filter(([, l]) => l.length);
      out.replaceChildren(
        list.length
          ? el(html`<div><p class="lead soft">${SITE.relativesNote}</p>${groups.map(([f, l]) => html`<section><header class="part"><h2 class="subheading">${f > 0 && html`<span class="swatch f${((f - 1) % 4) + 1}"></span>`}${f > 0 ? SITE.branches[f - 1][1] : f === 0 ? "Closest generations" : "Not placed yet"}</h2><span class="soft small">${plural(l.length, "entry", "entries")}</span></header><ul>${l.map(kinRow)}</ul></section>`)}</div>`)
          : missing("relatives"),
      );
    },
  });
  if (!focus) return;
  const node = $(`#kin-${focus.n}`, out);
  // After the router has placed the page at the top.
  setTimeout(() => {
    node.classList.add("sought");
    node.scrollIntoView({ block: "center", behavior: "instant" });
    node.focus({ preventScroll: true });
  });
}

// ---------- Surnames
function surnames(root) {
  const groups = new Map();
  for (const p of everyone) {
    if (!p.surname) continue;
    if (!groups.has(p.surname)) groups.set(p.surname, { name: p.surname, people: [], notes: [] });
    groups.get(p.surname).people.push(p);
  }
  const years = (people) => {
    const all = people.filter((p) => !p.living).flatMap((p) => [p.birth.year, p.death.year]).filter(Boolean);
    const [from, to] = [Math.min(...all), Math.max(...all)];
    return !all.length ? "" : from === to ? String(from) : `${from}–${to}`;
  };
  const text = (g) => plain([g.name, ...g.people.flatMap((p) => [p.name, p.maiden]), ...g.notes.flatMap((n) => [n.surname, ...(n.variants || []), n.origin])].join(" "));
  const shown = () => {
    const pass = matcher();
    const on = isFiltered();
    const q = query();
    return [...groups.values()]
      .map((g) => ({ ...g, people: g.people.filter(pass) }))
      .filter((g) => (g.people.length || (!on && g.notes.length)) && (!q || has(text(g), q)))
      .sort((a, b) => a.name.localeCompare(b.name));
  };
  const note = (g) => (n) => {
    const others = words(n.variants || []).filter((v) => v !== g.name);
    return html`<div class="origin"><p>${curl(n.origin)}</p><p class="soft">${curl(n.meaning)}</p>${others.length > 0 && html`<p class="soft">Also written ${others.join(", ")}</p>`}</div>`;
  };
  const { out, paint } = frame(root, {
    now: "names",
    find: "Find a surname",
    of: () => `${shown().length} of ${plural(groups.size, "surname")}`,
    draw(out) {
      const list = shown();
      out.replaceChildren(
        list.length
          ? el(html`<div>${research.surnames?.length > 0 && html`<p class="lead soft">These are possible meanings and spellings. Two people with the same name aren’t always related, and a name alone doesn’t tell you where someone came from.</p>`}<ul class="names">${list.map((g) => html`<li class="kin"><div><h2 class="subheading">${g.name}</h2><p class="soft small">${g.people.length ? `${plural(g.people.length, "person", "people")}${years(g.people) && `, ${years(g.people)}`}` : ""}</p></div><div>${g.notes.map(note(g))}<div class="bearers">${g.people.map((p) => html`<a class="pair" href="#person/${p.id}"><span class="name">${curl(p.short)}</span><span>${datesOf(p)}</span></a>`)}</div></div></li>`)}</ul></div>`)
          : missing("surnames"),
      );
    },
  });
  const origins = () => {
    for (const n of research.surnames || []) {
      const spellings = [n.surname, ...(n.variants || [])].map(plain);
      const mine = [...groups.values()].filter((g) => spellings.includes(plain(g.name)));
      // A note about a name no one in the tree carries still gets its own entry.
      if (!mine.length) groups.set(n.surname, { name: n.surname, people: [], notes: [n] });
      for (const g of mine) g.notes.push(n);
    }
    paint();
  };
  if (research.ready) return origins();
  // The meanings change the height of the list, so they come before the page is shown.
  return loadResearch()
    .then(() => out.isConnected && origins())
    .catch(console.warn);
}

// ---------- Saved and lately seen
function keepsakes(root) {
  const item = (p) =>
    html`<li><a class="who" href="#person/${p.id}"><span class="name">${curl(p.name)}</span><span class="soft small">${cap(datesOf(p))}</span>${whereOf(p) && html`<span class="soft small">${placeLine(p)}</span>`}</a><button type="button" class="btn plain only" data-keep="${p.id}" aria-pressed="${String(isSaved(p))}" aria-label="${isSaved(p) ? "Remove" : "Save"} ${curl(p.short)}" data-tip="${isSaved(p) ? "Remove from saved" : "Save"}">${icon("bookmark")}</button></li>`;
  const { out, paint } = frame(root, {
    now: "saved",
    draw(out) {
      const mine = saved();
      const seen = recent().filter((p) => !mine.includes(p));
      out.replaceChildren(
        el(html`<div class="keepsakes">
          ${mine.length ? html`<section><header class="part"><h2 class="subheading">Saved</h2><span class="soft small">On this device only</span></header><ul>${mine.map(item)}</ul></section>` : empty("No one saved yet", html`People you save with ${icon("bookmark", "inline")} are kept here, on this device only.`, html`<div class="buttons"><a class="btn" href="#people">See everyone</a></div>`, quietArt("saved"))}
          ${seen.length > 0 && html`<section><header class="part"><h2 class="subheading">Recently viewed</h2></header><ul>${seen.map(item)}</ul></section>`}
        </div>`),
      );
    },
  });
  out.onclick = (e) => {
    const b = e.target.closest("[data-keep]");
    if (!b) return;
    const all = $$("[data-keep]", out);
    const at = all.indexOf(b);
    toggleSaved(P[b.dataset.keep]);
    paint();
    ($$("[data-keep]", out)[at] || $$("[data-keep]", out).at(-1) || $("h1", root)).focus({ preventScroll: true });
  };
}

// ---------- At a glance
let glance = null;
function overview(root, memo) {
  const { out } = frame(root, { now: "glance", draw() {} });
  glance = createGlance(out, memo);
}

// ---------- Addresses
// Older links to possible ancestors were numbered in this order.
const OLD_LEADS = [16, 17, 32, 33, 34, 35, 18, 19, 36, 37, 38, 39];
export default {
  section: "people",
  layout: "page",
  title: ([sub]) => (["kin", "relative"].includes(sub) ? "Relatives" : sub === "names" ? "Surnames" : sub === "saved" ? "Saved people" : sub === "glance" ? "At a glance" : "People"),
  open(root, [sub, n], memo) {
    if (sub === "tree") return swap("#family");
    if (sub === "candidates") return swap(P[OLD_LEADS[n - 1]] ? `#person/${OLD_LEADS[n - 1]}` : "#records/questions");
    if (sub === "names") return surnames(root);
    if (sub === "saved") return keepsakes(root);
    if (sub === "glance") return overview(root, memo);
    if ((sub === "kin" || sub === "relative") && relatives.length) {
      const draw = () => kin(root, memo ? null : relatives[sub === "kin" ? n - 1 : n]);
      // The plain wording comes with the long texts.
      return texts.ready ? draw() : awaiting(root, el(html`<div class="page"><h1 class="title" tabindex="-1">People</h1></div>`), loadTexts().catch(console.warn)).then((here) => here && draw());
    }
    return people(root);
  },
  update: () => false,
  leave: () => glance?.leave() || {},
  close: () => (glance = glance?.end() || null),
};
