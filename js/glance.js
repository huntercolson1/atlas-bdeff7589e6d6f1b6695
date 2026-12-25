// At a glance: what the whole family looks like from a few steps back. Everything is counted from the data when the page opens.
/* createGlance(root, memo) draws into root and returns { node, leave, end }; memo is what leave() gave when the reader last left.
   Rules of the counting
     a person counts once, however many places they hold in the tree
     the living are in no age, date or place; where a name or a count includes them, they are a name and nothing else
     an age needs both years without c., bef. or aft.; when only the years are known, it is "80 or 81"
   Every row is one button that opens the people behind it. With a mouse, each part of a row answers by itself.
   Every drawing with dots is one stop for the keyboard; the arrows go from dot to dot. */
import { $, $$, clamp, el, html, icon, narrow, raw } from "./dom.js";
import { P, datesOf, doubt, everyone, familyOf, genOf, isStrong, levels, lineStyle, loadResearch, research, stops } from "./model.js";
import { brush, level } from "./brush.js";
import { possibly } from "./geo.js";
import { curl, plural, was } from "./names.js";
import { SITE } from "./site.js";
import { closePopover, dialog, familyClass, personRow, popover } from "./ui.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const LENGTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const people = (n) => plural(n, "person", "people");
const once = (list) => [...new Set(list)];
const by = (list, key) => {
  const out = new Map();
  for (const x of list) {
    const k = key(x);
    if (k == null) continue;
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(x);
  }
  return out;
};
const pct = (n) => +n.toFixed(2) + "%";
const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, ""); // as the filter writes it

// ---------- Dates that are certain enough to count with
// "23 Feb 1927", "Feb 1870" or "1870"; anything vaguer is null. A note that casts doubt on the day leaves only the year.
const DOUBTED = /baptism|disput|unverified|lead|report|impl|\bsay|\bper\b|census/i;
export function exact(text, year) {
  const [head, ...rest] = String(text || "").split(/ (?=\(|\/ )/);
  const m = head.match(/^(?:(?:(\d{1,2}) )?([A-Z][a-z]{2}) )?(\d{4})$/);
  if (!m || (year && +m[3] !== year) || (m[2] && !MONTHS.includes(m[2]))) return null; // “Abt 1817” is no month
  const month = MONTHS.indexOf(m[2]) + 1;
  return { y: +m[3], m: rest.length && DOUBTED.test(rest.join(" ")) ? 0 : month, d: rest.length && /\/|\bor\b/.test(rest.join(" ")) ? 0 : DOUBTED.test(rest.join(" ")) ? 0 : +(m[1] || 0) };
}
// The years beside a name have the last word: "c. 1917" there keeps an exact looking date out.
const shown = (p) => {
  const text = String(p.years || "");
  if (/^died /.test(text)) return ["", text.slice(5)];
  if (/^born /.test(text)) return [text.slice(5), ""];
  const [a, b] = text.split("–");
  return [a, b || ""];
};
const dateOf = (p, which) => (p.living || shown(p)[which === "birth" ? 0 : 1] !== String(p[which].year) ? null : exact(p[which].date, p[which].year));
// Whole years from a to b: the least and the most they can be.
const between = (a, b) => {
  const years = (x, y) => y[0] - x[0] - (y[1] < x[1] || (y[1] === x[1] && y[2] < x[2]) ? 1 : 0);
  return [years([a.y, a.m || 12, a.d || 31], [b.y, b.m || 1, b.d || 1]), years([a.y, a.m || 1, a.d || 1], [b.y, b.m || 12, b.d || 31])];
};
const ageText = ([a, b]) => (a === b ? String(a) : `${a} or ${b}`);
const middle = ([a, b]) => (a + b) / 2;
const half = (year, step = 50) => Math.floor(year / step) * step;
const spanText = (from, step = 50) => `${from} to ${from + step - 1}`;

// ---------- The counting
const TITLES = /^(?:Col|Colonel|Maj|Major|Capt|Captain|Lt|Lieutenant|Gen|General|Sgt|Sergeant|Hon|Honorable|Rev|Reverend|Deacon|Elder|Dr|Doctor|Judge|Sir|Mrs|Mr|Miss)\.?$/;
const given = (p) => {
  const parts = p.name.replace(/\?$/, "").split(" ");
  while (parts.length > 2 && TITLES.test(parts[0])) parts.shift();
  return parts.length < 1 || /^(unknown|unnamed|\W)/i.test(parts[0]) || (parts.length === 1 && !p.name) ? "" : parts[0];
};
const bornAs = (p) => (p.maiden || "").replace(/\s*\(.*$/, "").trim();
const dead = () => everyone.filter((p) => !p.living);

function generations() {
  const places = Object.keys(P).map(Number).filter((id) => id > 1);
  const rows = [...by(places, genOf)].sort((a, b) => a[0] - b[0]).map(([gen, ids]) => {
    const each = [...by(ids, (id) => P[id].person).values()].map((list) => P[list[0]]);
    return { gen, places: ids.length, could: 2 ** gen, people: each, by: by(each, (p) => p.status) };
  });
  const all = everyone.filter((p) => p.id > 1);
  return { rows, all, twice: all.filter((p) => p.person.ids.length > 1) };
}
function lives() {
  const list = dead()
    .map((p) => ({ p, born: dateOf(p, "birth"), died: dateOf(p, "death") }))
    .filter((x) => x.born && x.died)
    .map((x) => ({ ...x, age: between(x.born, x.died) }));
  // The age at least half of them reached
  const reached = [...by(list, (x) => half(x.born.y))]
    .filter(([, l]) => l.length >= 5)
    .map(([from, l]) => ({ from, n: l.length, age: l.map((x) => x.age[0]).sort((a, b) => b - a)[Math.ceil(l.length / 2) - 1] }))
    .sort((a, b) => a.from - b.from);
  const order = [...list].sort((a, b) => middle(b.age) - middle(a.age) || a.p.id - b.p.id);
  const last = order[9] && middle(order[9].age);
  return { list, reached, longest: order.filter((x, i) => i < 10 || middle(x.age) === last) };
}
function firstNames() {
  const rows = [...by(everyone, (p) => given(p) || null)]
    .map(([name, list]) => ({ name, people: list, by: by(list, (p) => genOf(p.id)) }))
    .filter((r) => r.people.length > 2 && r.by.size > 1)
    .sort((a, b) => b.people.length - a.people.length || b.by.size - a.by.size || a.name.localeCompare(b.name));
  const gens = rows.flatMap((r) => [...r.by.keys()]);
  return { rows, first: Math.min(...gens), last: Math.max(...gens) };
}
function whereabouts() {
  const known = stops.filter((s) => s.state && s.year && !P[s.person].person.living && !possibly(s, s.state)); // “England or Colonial America” is in neither
  const years = known.map((s) => s.year);
  const step = Math.max(...years) - Math.min(...years) > 550 ? 100 : 50;
  const rows = [...by(known, (s) => s.state)]
    .map(([place, list]) => ({ place, list, people: once(list.map((s) => P[s.person].person)), by: by(list, (s) => half(s.year, step)), mean: list.reduce((sum, s) => sum + s.year, 0) / list.length }))
    .sort((a, b) => b.people.length - a.people.length || a.mean - b.mean);
  rows.forEach((r, i) => (r.extra = i > 7));
  rows.sort((a, b) => a.mean - b.mean);
  const columns = [];
  if (years.length) for (let y = half(Math.min(...years), step); y <= Math.max(...years); y += step) columns.push(y);
  return { rows, columns, step, people: once(known.map((s) => P[s.person].person)) };
}
function parentAges() {
  const seen = new Set();
  const list = [];
  let all = 0;
  for (const id of Object.keys(P).map(Number).filter((n) => n > 1)) {
    const [parent, child] = [P[id], P[id >> 1]];
    const key = parent.person.id + "-" + child.person.id;
    if (seen.has(key)) continue;
    seen.add(key);
    all++;
    const [a, b] = [dateOf(parent, "birth"), dateOf(child, "birth")];
    if (a && b) list.push({ p: parent, child, mother: id % 2 === 1, age: between(a, b) });
  }
  return { list: list.sort((a, b) => middle(a.age) - middle(b.age) || a.p.id - b.p.id), all };
}
const couples = () => {
  const seen = new Set();
  return everyone.flatMap((p) => p.unions.map((u) => ({ ...u, pair: [u.a, u.b].map((id) => P[id]).filter(Boolean) }))).filter((u) => {
    const key = u.pair.map((p) => p.person.id).sort().join("-") + u.date;
    return u.label === "Marriage" && !u.pair.some((p) => p.living) && !seen.has(key) && seen.add(key);
  });
};
const unsure = (status) => status && !["Confirmed", "Highly probable"].includes(status);
function calendar() {
  const list = [];
  const add = (kind, date, who, more) => date?.d && date.m && list.push({ kind, ...date, who, ...more });
  for (const p of dead()) {
    add("Born", dateOf(p, "birth"), [p]);
    add("Died", dateOf(p, "death"), [p]);
  }
  for (const u of couples()) add(unsure(u.status) ? "Married?" : "Married", exact(u.date), u.pair);
  return list.sort((a, b) => a.m - b.m || a.d - b.d || a.y - b.y);
}
function joined() {
  const mothers = Object.keys(P).map(Number).filter((id) => id > 1 && id % 2 === 1).filter((id, i, all) => all.findIndex((k) => P[k].person === P[id].person && P[k >> 1].person === P[id >> 1].person) === i);
  const list = [];
  for (const id of mothers) {
    const mother = P[id];
    const father = P[id - 1];
    // Without a maiden name, a surname that is also the husband’s says nothing about her birth.
    const name = bornAs(mother) || (father && father.surname === mother.surname ? "" : mother.surname);
    if (!name || /^(unknown|\W)/i.test(name)) continue;
    const child = P[id >> 1];
    const union = !mother.living && !father?.living && mother.unions.find((u) => u.partner && P[u.partner]?.person === father?.person && /\d{4}/.test(u.date));
    const born = !child.living && !mother.living && child.birth.year;
    const year = union ? +union.date.match(/\d{4}/)[0] : born || 0;
    const when = union ? `married ${union.date.replace(/\s*\(.*$/, "")}${unsure(union.status) ? "?" : ""}` : born ? `child born ${shown(child)[0].replace(/^possibly born /, "") || "c. " + born}` : "";
    list.push({ name, mother, year, when });
  }
  const rows = [...by(list, (x) => (x.year ? half(x.year) : 0))].sort((a, b) => b[0] - a[0]).map(([from, l]) => ({ from, names: [...by(l, (x) => x.name)].map(([name, brides]) => ({ name, brides })).sort((a, b) => a.name.localeCompare(b.name)) }));
  return { rows, list, mothers: mothers.length };
}
// What they did, in plain groups. An entry of the data goes to every group it has a word of; without one it stays under its own words, and many of those share a row.
const WORK = [
  ["Farming and land", /\b(?:farm(?!er['’]s)|planter|landowner|winegrower(?!['’]s)|smallholder|yeoman|cottager|overseer|patentee)/i],
  ["Homemaking", /\b(?:homemaker|housewife|keeping house)/i],
  ["Trades", /\b(?:miller|mill owner|distiller|joiner|house-?builder|carpenter|cabinetmaker|plasterer|silversmith|blacksmith|stonemason|tailor|weaver|shoemaker|boilermaker|barber|beautician|operating engineer)/i],
  ["Railroad", /\brailroad/i],
  ["Factories", /\b(?:factory|industrial|packing house)/i],
  ["On the water", /\b(?:mariner|sailor|fisherman|midshipman)/i],
  ["Shops and business", /\b(?:merchant|trader|store|druggist|businessman|insurance|real estate|auctioneer|bank (?:board|clerk|cashier|teller|president))\b/i],
  ["Teaching", /\b(?:\w*teacher|coach|professor|tutor|scholar)\b/i],
  ["Church", /\b(?:preacher|(?:arch)?deacon|vestryman|pastor|clergyman|lay host|minister|rector|bishop(?!['’]s)|doctor of divinity)/i],
  ["Law and public office", /\b(?:attorney|lawyer|counsellor|constable|justice|judge|sheriff|juror|alderman|burgess|governor|council|clerk of|secretary of state|house of delegates|representative|selectman|deputy|town officer|board of education|surveyor|trustee)/i],
  ["Gentry", /\b(?:gentleman|esquire)/i],
  ["Settlers", /\b(?:settler|colonist|frontier pioneer)/i],
  ["Indentured servants", /\bindentured/i],
];
const ARMY = /\b(?:soldier|militia|army|navy)\b/i;
// The military notes also say who did not serve, or only may have.
const NOT_SERVED = /\bno\b[^.;]*\bservice found|\bregistered for\b|\bwidow\b|\bfurnished\b/i;
const NOT_PROVEN = /^(?:possibl[ey]|perhaps|candidate)\b|\b(?:tradition|unverified|not verified|unconfirmed|not (?:yet )?proven)\b/i;
const SERVICE = ["Military service", "Military service, not proven", "Military records without service"];
const OTHER = "Everything else";
function worked() {
  const fact = (p, name) => [p.person.facts.find(([label]) => label === name)?.[1] || []].flat().map((x) => String(x).trim()).filter(Boolean);
  const rows = new Map(); // name -> { name, own, people: Map(person -> their words) }
  const put = (name, p, text, own = false) => {
    const key = own ? name.toLowerCase() : name;
    if (!rows.has(key)) rows.set(key, { name, own, people: new Map() });
    const said = rows.get(key).people;
    said.set(p, [...new Set([...(said.get(p) || []), text])]);
  };
  const known = [];
  for (const p of dead()) {
    const jobs = fact(p, "Work");
    const army = fact(p, "Military service");
    if (jobs.length) known.push(p);
    const served = (army.length ? army : jobs).map(was).join(" "); // as the research puts it, before any rewording
    const service = SERVICE[NOT_SERVED.test(served) ? 2 : NOT_PROVEN.test(served) ? 1 : 0];
    for (const text of army) put(service, p, text);
    for (const text of jobs) {
      const words = text.replace(/\([^)]*\)/g, " "); // names and places in brackets are no jobs
      const groups = WORK.filter(([, has]) => has.test(words)).map(([name]) => name);
      if (ARMY.test(words)) groups.push(service);
      for (const name of groups) put(name, p, text);
      if (!groups.length) put(text, p, text, true);
    }
  }
  const alone = [...rows].filter(([, row]) => row.own);
  if (alone.length > 3)
    for (const [key, row] of alone) {
      rows.delete(key);
      for (const [p, said] of row.people) for (const text of said) put(OTHER, p, text);
    }
  const place = (row) => (row.own || row.name === OTHER ? 2 : SERVICE.includes(row.name) ? 1 : 0);
  const order = (a, b) => place(a) - place(b) || (place(a) === 1 ? SERVICE.indexOf(a.name) - SERVICE.indexOf(b.name) : b.people.size - a.people.size) || a.name.localeCompare(b.name);
  return { known, all: dead(), rows: [...rows.values()].sort(order) };
}
const AMOUNTS = [[1, "1 source"], [2, "2 sources"], [3, "3 or 4"], [5, "5 or more"]];
function recorded() {
  const count = new Map(everyone.map((p) => [p.person, research.sources.filter((s) => s.people.has(p.person.id)).length]));
  const amount = (p) => AMOUNTS.filter(([least]) => count.get(p.person) >= least).at(-1)?.[1] || "None yet";
  return {
    count,
    rows: SITE.branches.map(([, name], i) => {
      const list = everyone.filter((p) => p.person.ids.some((id) => familyOf(id) === i + 1));
      const ids = new Set(list.map((p) => p.person.id));
      return { name, n: i + 1, people: list, records: research.sources.filter((s) => [...s.people].some((id) => ids.has(id))).length, by: by(list, amount) };
    }),
  };
}

// ---------- Drawing
const ink = (w0, w1, seed, width = 300) => html`<svg viewBox="0 0 ${width} 14" preserveAspectRatio="none" aria-hidden="true"><path d="${brush(level(0, width, 7), w0, w1, seed)}"/></svg>`;
const SHADE = { Confirmed: "s1", "Highly probable": "s2", Probable: "s3", Conditional: "s3 lined", Speculative: "s4", Unresolved: "s5" };
const shade = (l) => SHADE[l] || "s5";
const table = (caption, heads, rows) =>
  html`<div class="vh"><table><caption>${caption}</caption><thead><tr>${heads.map((h) => html`<th scope="col">${h}</th>`)}</tr></thead><tbody>${rows.map(([first, ...rest]) => html`<tr><th scope="row">${first}</th>${rest.map((x) => html`<td>${x}</td>`)}</tr>`)}</tbody></table></div>`;
const section = (id, title, text, figure) => html`<section class="part" data-part="${id}"><header><h2 class="heading">${title}</h2>${text}</header><div class="figure">${figure}</div></section>`;

export function createGlance(root, memo) {
  const node = el(html`<div class="glance"></div>`);
  const tip = el(html`<div class="tip" aria-hidden="true" hidden></div>`);
  const lists = new Map(); // key -> what to show: { title, groups: [[label, [[person, note]]]], more: [label, address] }
  const plots = new Map(); // name -> its dots
  const wide = new Set(memo?.wide || []);
  let went = null; // the list the reader followed someone out of
  let ended = false;

  const list = (key, make) => (lists.set(key, make), key);
  // A number in a sentence that opens the people it counts
  const who = (key, text, title, all) => html`<button type="button" class="link" aria-haspopup="dialog" data-key="${list(key, () => ({ title, groups: [["", all().map((p) => (Array.isArray(p) ? p : [p]))]] }))}">${text}</button>`;
  // parts answer a mouse by themselves; keyboard, finger and screen reader get the whole row
  const row = ({ key, label, unit = "", say, cls = "", body, end, extra }) =>
    html`<li class="${extra ? "extra" : ""}"><button type="button" class="row ${cls}" aria-haspopup="dialog" data-key="${key}" data-say="${say}"><span class="label">${label}${label !== say && html`<span class="vh">${unit}, ${say}</span>`}</span><span class="body" aria-hidden="true">${body}</span>${[end].flat().map((x) => html`<span class="tail" aria-hidden="true">${x}</span>`)}</button></li>`;
  const more = (id, n, words) => n > 0 && html`<button type="button" class="btn rest" data-wide="${id}" aria-expanded="${String(wide.has(id))}">${wide.has(id) ? "Show fewer" : words}</button>`;
  const stack = (key, total, most, parts) =>
    html`<span class="stack" style="width:${pct((total / most) * 100)}">${parts.map(([label, n, cls], i) => n > 0 && html`<i class="${cls}" style="flex-grow:${n}" data-key="${key}/${label}" data-say="${label}: ${n}">${!/s4|s5/.test(cls) && ink(13.4, 13, i + total, Math.max(8, Math.round((n / most) * 700)))}</i>`)}</span>`;

  /* dots: { x, y in percent, dx, dy in px, shape, cls, say, title, people: [[person, note]] } in the order of the arrows */
  const plot = (name, label, height, dots) => {
    plots.set(name, dots);
    const draw = { dot: html`<circle r="4.6"/>`, wed: html`<path d="M0-5.6 5.6 0 0 5.6-5.6 0Z"/>`, end: html`<path d="M0-5.5V5.5"/>` };
    return html`<svg class="dots" role="listbox" tabindex="0" aria-label="${label}" data-plot="${name}" ${height ? html`style="height:${height}px"` : ""}>${dots.map((d, i) => html`<svg x="${pct(d.x)}" y="${pct(d.y)}" class="d ${d.shape || "dot"} ${d.cls || ""}" id="glance-${name}-${i}" role="option" aria-selected="false" aria-label="${d.say}"><g transform="translate(${d.dx || 0} ${d.dy || 0})">${draw[d.shape || "dot"]}</g></svg>`)}</svg>`;
  };
  const tint = (p) => `${familyClass(p.id)} ${isStrong(p) ? "" : "thin"}`;
  const THIN = html`<li class="outline"><svg class="d thin" width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true"><circle r="4.6"/></svg>Thin line: probable or less</li>`;
  const families = (found, thin) => html`<ul class="legend">${SITE.branches.map(([, name], i) => found.has(i + 1) && html`<li><a href="#people?family=${i + 1}"><span class="swatch f${(i % 4) + 1}"></span>${name}</a></li>`)}${thin && THIN}</ul>`;

  // ---------- 1. Ancestors
  function drawGenerations() {
    const { rows, all, twice } = generations();
    if (rows.length < 2) return "";
    const most = Math.max(...rows.map((r) => r.people.length));
    const order = levels();
    const back = (gen) => `${plural(gen, "generation")} back`;
    return section(
      "generations",
      "Generation by generation",
      html`<p class="soft"><a class="link" href="#people?sort=gen">${plural(all.length, "ancestor")}</a> in ${plural(rows.length, "generation")}.${twice.length > 0 && html` ${who("twice", people(twice.length), "In two places of the tree", () => twice)} ${twice.length === 1 ? "holds" : "hold"} two places, where two lines meet.`}</p>`,
      html`<div class="rows gens"><div class="row head" aria-hidden="true"><span class="label">Back</span><span class="body"></span><span class="n">People</span><span class="of">Places filled</span></div><ol>${rows.map((r) => {
        const key = "gen/" + r.gen;
        const parts = order.map((l) => [l, r.by.get(l)?.length || 0, shade(l)]);
        const groups = order.filter((l) => r.by.has(l)).map((l) => [l, r.by.get(l).map((p) => [p])]);
        list(key, () => ({ title: back(r.gen), groups }));
        for (const g of groups) list(`${key}/${g[0]}`, () => ({ title: `${back(r.gen)}, ${g[0].toLowerCase()}`, groups: [["", g[1]]] }));
        return row({ key, label: r.gen, unit: ` ${back(r.gen).replace(/^\d+ /, "")}`, say: `${people(r.people.length)}, ${r.places} of ${r.could.toLocaleString("en-US")} places filled`, body: stack(key, r.people.length, most, parts), end: html`<span class="n">${r.people.length}</span><span class="of">${r.places} of ${r.could.toLocaleString("en-US")}</span>` });
      })}</ol></div><ul class="legend">${order.map((l) => html`<li><a href="#people?sure=${slug(l)}"><i class="sample ${shade(l)}"></i>${l}</a></li>`)}</ul>
      ${table("Known ancestors in each generation", ["Generations back", "People", "Places filled", "Places there could be", ...order], rows.map((r) => [r.gen, r.people.length, r.places, r.could, ...order.map((l) => r.by.get(l)?.length || 0)]))}`,
    );
  }

  // ---------- 2. Ages
  function drawLives() {
    const { list: all, reached, longest } = lives();
    if (all.length < 8) return "";
    const from = half(Math.min(...all.map((x) => x.born.y)));
    const to = half(Math.max(...all.map((x) => x.born.y))) + 50;
    const floor = Math.floor(Math.min(...all.map((x) => x.age[0])) / 25) * 25;
    const top = Math.max(100, Math.ceil(Math.max(...all.map((x) => x.age[1])) / 25) * 25);
    const X = (year) => ((year - from) / (to - from)) * 100;
    const Y = (age) => 100 - ((age - floor) / (top - floor)) * 100;
    const ticks = Array.from({ length: (to - from) / 50 + 1 }, (_, i) => from + i * 50);
    const ages = Array.from({ length: (top - floor) / 25 + 1 }, (_, i) => floor + i * 25);
    const dots = [...all]
      .sort((a, b) => a.born.y - b.born.y || a.p.id - b.p.id)
      .map((x) => ({ x: X(x.born.y + 0.5), y: Y(middle(x.age)), cls: tint(x.p), say: `${curl(x.p.short)}, ${datesOf(x.p)}, aged ${ageText(x.age)}`, title: `Aged ${ageText(x.age)}`, people: [[x.p]] }));
    const low = half(Math.min(...longest.map((x) => x.born.y)), 25);
    const high = Math.ceil(Math.max(...longest.map((x) => x.died.y)) / 25) * 25;
    const at = (year) => ((year - low) / (high - low)) * 100;
    const step = high - low > 200 ? 100 : 50;
    const years = Array.from({ length: 20 }, (_, i) => Math.ceil(low / step) * step + i * step).filter((y) => y <= high);
    return section(
      "lives",
      "How long they lived",
      html`<p class="soft">${who("aged", `${all.length} of ${people(dead().length)}`, "Both years known", () => all.map((x) => [x.p, `${datesOf(x.p)}, aged ${ageText(x.age)}`]))} have a year of birth and of death that is not marked approximate.</p>${reached.length > 0 && html`<p class="soft">The short lines show the age that half of them reached, for each half century of births with five people or more.</p>`}`,
      html`<div class="plot ages"><div class="area"><span class="axis" aria-hidden="true">Age</span>${ages.map((a) => html`<span class="y" style="top:${pct(Y(a))}" aria-hidden="true">${a}</span>`)}<svg class="ruled grid" aria-hidden="true">${ages.map((a) => html`<line x1="0" x2="100%" y1="${pct(Y(a))}" y2="${pct(Y(a))}"/>`)}</svg>${plot("lives", "Age at death by year of birth. Arrow keys go from person to person.", 0, dots)}${reached.map((r) => html`<span class="reached" style="left:${pct(X(r.from))};width:${pct(X(r.from + 50) - X(r.from))};top:${pct(Y(r.age))}" aria-hidden="true">${ink(4, 3.4, r.from % 13)}<b>${r.age}</b></span>`)}</div><div class="x" aria-hidden="true">${ticks.map((t) => html`<span style="left:${pct(X(t))}">${t}</span>`)}</div></div>
      ${families(new Set(all.map((x) => familyOf(x.p.id))), !all.every((x) => isStrong(x.p)))}
      ${reached.length > 0 && table("Age that half of the people reached", ["Born", "People", "Age"], reached.map((r) => [spanText(r.from), r.n, r.age]))}
      <h3 class="subheading">The longest lives</h3>
      <div class="rows longest"><ol>${longest.map((x) => html`<li><a class="row" href="#person/${x.p.id}"><span class="label"><span class="name">${curl(x.p.short)}</span> <span class="soft small">${datesOf(x.p)}</span></span><span class="body"><span class="span ${familyClass(x.p.id)} ${lineStyle(x.p)}" style="left:${pct(at(x.born.y))};width:${pct(at(x.died.y) - at(x.born.y))}">${ink(5.4, 4.2, x.p.id % 17)}</span></span><span class="n"><span class="vh">aged </span>${ageText(x.age)}</span></a></li>`)}</ol><div class="row head" aria-hidden="true"><span class="label"></span><span class="body">${years.map((y) => html`<span class="at" style="left:${pct(at(y))}">${y}</span>`)}</span><span class="n"></span></div></div>
      ${table("Everyone whose years of birth and death are not marked approximate", ["Name", "Years", "Age"], [...all].sort((a, b) => middle(b.age) - middle(a.age)).map((x) => [curl(x.p.name), datesOf(x.p), ageText(x.age)]))}`,
    );
  }

  // ---------- 3. First names
  function drawNames() {
    const { rows, first, last } = firstNames();
    if (!rows.length) return "";
    const columns = Array.from({ length: last - first + 1 }, (_, i) => first + i);
    const X = (gen) => ((gen - first + 0.5) / columns.length) * 100;
    const back = (gen) => (gen ? `${plural(gen, "generation")} back` : "Starting person");
    return section(
      "names",
      "Names that return",
      html`<p class="soft">First names of three people or more, as the records write them, from the closest generation to the earliest.</p>`,
      html`<div class="rows beads ${wide.has("names") ? "all" : ""}" style="--cols:${columns.length}"><div class="row head" aria-hidden="true"><span class="label">Back</span><span class="body">${columns.map((g) => html`<span class="at ${columns.length > 9 && (g - last) % 2 ? "between" : ""}" style="left:${pct(X(g))}">${g}</span>`)}</span><span class="n">People</span></div><ol>${rows.map((r, i) => {
        const key = "name/" + r.name;
        const gens = [...r.by.keys()].sort((a, b) => a - b);
        list(key, () => ({ title: r.name, groups: gens.map((g) => [back(g), r.by.get(g).map((p) => [p])]) }));
        for (const g of gens) list(`${key}/${g}`, () => ({ title: `${r.name}, ${back(g).toLowerCase()}`, groups: [["", r.by.get(g).map((p) => [p])]] }));
        const [a, b] = [X(gens[0]), X(gens.at(-1))];
        return row({
          key,
          label: r.name,
          say: `${people(r.people.length)} in ${plural(gens.length, "generation")}`,
          extra: i > 9,
          body: html`<span class="string" style="left:${pct(a)};width:${pct(b - a)}">${ink(2.4, 2, i)}</span>${gens.map((g) => {
            const n = r.by.get(g).length;
            return html`<i class="bead ${n > 1 ? "many" : ""}" style="left:${pct(X(g))};--n:${Math.sqrt(n).toFixed(2)}" data-key="${key}/${g}" data-say="${r.name}, ${back(g).toLowerCase()}: ${n}">${n > 1 && n}</i>`;
          })}`,
          end: html`<span class="n">${r.people.length}</span>`,
        });
      })}</ol></div>${more("names", rows.length - 10, `All ${rows.length} names`)}
      ${table("People with the same first name in each generation back", ["Name", "People", ...columns], rows.map((r) => [r.name, r.people.length, ...columns.map((g) => r.by.get(g)?.length || 0)]))}`,
    );
  }

  // ---------- 4. Places
  function drawPlaces() {
    const { rows, columns, step, people: found } = whereabouts();
    if (rows.length < 2 || columns.length < 2) return "";
    const X = (i) => ((i + 0.5) / columns.length) * 100;
    const count = (list) => once(list.map((s) => P[s.person].person)).length;
    const most = Math.max(...rows.flatMap((r) => [...r.by.values()].map(count)));
    // Each person once, with the years that put them there
    const there = (list) =>
      [...by(list, (s) => P[s.person].person)].map(([p, l]) => [P[p.id], once(l.sort((a, b) => a.year - b.year).map((s) => s.year + (s.lead ? "?" : ""))).join(", ")]).sort((a, b) => parseInt(a[1]) - parseInt(b[1]));
    return section(
      "places",
      "Where the family was",
      html`<p class="soft">${who("placed", `${found.length} of ${people(dead().length)}`, "With an event in a known place", () => found.map((p) => P[p.id]))} with an event in a known place. Each counts once for a place and ${step === 50 ? "half century" : "century"}. Some years are approximate.</p>`,
      html`<div class="rows washes ${wide.has("places") ? "all" : ""}" style="--cols:${columns.length}"><div class="row head" aria-hidden="true"><span class="label"></span><span class="body">${columns.map((c, i) => html`<span class="at ${columns.length > 6 && c % 100 ? "between" : ""}" style="left:${pct(X(i))}">${c}</span>`)}</span></div><ol>${rows.map((r) => {
        const key = "place/" + r.place;
        const address = "#places/in/" + encodeURIComponent(r.place);
        list(key, () => ({ title: r.place, groups: columns.filter((c) => r.by.has(c)).map((c) => [spanText(c, step), there(r.by.get(c))]), more: ["See on the map", address] }));
        return row({
          key,
          label: r.place,
          say: `${people(r.people.length)}, ${Math.min(...r.list.map((s) => s.year))} to ${Math.max(...r.list.map((s) => s.year))}`,
          extra: r.extra,
          body: columns.map((c, i) => {
            const l = r.by.get(c);
            if (!l) return "";
            list(`${key}/${c}`, () => ({ title: `${r.place}, ${spanText(c, step)}`, groups: [["", there(l)]], more: ["See on the map", `${address}?years=${c}-${c + step - 1}`] }));
            return html`<i class="wash" style="left:${pct((i / columns.length) * 100)};--n:${pct(12 + 88 * Math.sqrt(count(l) / most))}" data-key="${key}/${c}" data-say="${r.place}, ${spanText(c, step)}: ${people(count(l))}">${count(l)}</i>`;
          }),
        });
      })}</ol></div>${more("places", rows.filter((r) => r.extra).length, `All ${rows.length} places`)}
      ${table(`People with an event in each place, by ${step} years`, ["Place", "People", ...columns.map((c) => spanText(c, step))], rows.map((r) => [r.place, r.people.length, ...columns.map((c) => (r.by.has(c) ? count(r.by.get(c)) : 0))]))}`,
    );
  }

  // ---------- 5. Parents
  function drawParents() {
    const { list: all, all: births } = parentAges();
    if (all.length < 8) return "";
    const low = Math.floor(Math.min(...all.map((x) => x.age[0])) / 5) * 5;
    const high = Math.ceil((Math.max(...all.map((x) => x.age[1])) + 1) / 5) * 5;
    const X = (age) => ((age - low) / (high - low)) * 100;
    const note = (x) => `${ageText(x.age)} when ${curl(x.child.first)} was born${doubt(x.p) ? `, ${doubt(x.p).toLowerCase()}` : ""}`;
    const bands = [["Mothers", all.filter((x) => x.mother)], ["Fathers", all.filter((x) => !x.mother)]].filter(([, l]) => l.length);
    // Dots that would touch on the narrowest screen stand on each other.
    const apart = (high - low) / 32;
    let height = 0;
    const lines = bands.map(([label, l]) => {
      const ends = [];
      const placed = l.map((x) => {
        const at = middle(x.age);
        let up = ends.findIndex((e) => at - e >= apart);
        if (up < 0) up = ends.length;
        ends[up] = at;
        return { x, at, up };
      });
      height += ends.length * 11 + 24;
      return { label, placed, base: height - 8 };
    });
    const dots = lines.flatMap(({ placed, base }) =>
      placed.map(({ x, at, up }) => ({ x: X(at), y: (base / height) * 100, dy: -7 - up * 11, cls: tint(x.p), say: `${curl(x.p.short)}, ${note(x)}`, title: `Aged ${ageText(x.age)}`, people: [[x.p, note(x)]] })),
    );
    const ticks = Array.from({ length: (high - low) / 5 + 1 }, (_, i) => low + i * 5).filter((t) => t % 10 === 0);
    const end = (l, last) => {
      const x = last ? [...l].sort((a, b) => middle(b.age) - middle(a.age) || a.p.id - b.p.id)[0] : l[0];
      return html`<div><h3 class="soft small">${last ? "Oldest" : "Youngest"} ${l[0].mother ? "mother" : "father"}</h3>${personRow(x.p, { note: note(x) })}</div>`;
    };
    return section(
      "parents",
      "Mothers and fathers",
      html`<p class="soft">Their age when the child in this tree was born, for ${who("births", `${all.length} of ${plural(births, "birth")}`, "Both years of birth known", () => all.map((x) => [x.p, note(x)]))} where neither year of birth is marked approximate. Other children are not counted.</p>`,
      html`<div class="plot strips"><div class="area">${lines.map((l) => html`<span class="band" style="top:${pct((l.base / height) * 100)}" aria-hidden="true">${l.label}</span>`)}<svg class="ruled base" aria-hidden="true">${lines.map((l) => html`<line x1="0" x2="100%" y1="${pct((l.base / height) * 100)}" y2="${pct((l.base / height) * 100)}"/>`)}</svg>${plot("parents", "Age of mothers and fathers when their child was born. Arrow keys go from person to person.", height, dots)}</div><div class="x" aria-hidden="true">${ticks.map((t) => html`<span style="left:${pct(X(t))}">${t}</span>`)}</div></div>
      ${families(new Set(all.map((x) => familyOf(x.p.id))), !all.every((x) => isStrong(x.p)))}
      <div class="extremes">${bands.map(([, l]) => html`${end(l)}${end(l, true)}`)}</div>
      ${table("Age of each parent when the child in this tree was born", ["Parent", "Child", "Age", "How sure"], all.map((x) => [curl(x.p.name), curl(x.child.name), ageText(x.age), x.p.status]))}`,
    );
  }

  // ---------- 6. Days
  function drawDays() {
    const all = calendar();
    if (all.length < 12) return "";
    const kinds = [["Born", "births", "dot"], ["Married", "marriages", "wed"], ["Died", "deaths", "end"]].map(([k, name, shape]) => [k, name, shape, all.filter((x) => x.kind.startsWith(k))]).filter(([, , , l]) => l.length);
    const shapes = Object.fromEntries(kinds.map(([k, , shape]) => [k, shape]));
    const dots = [...by(all, (x) => x.m * 100 + x.d).values()].flatMap((l) =>
      l.map((x, i) => {
        const names = x.who.map((p) => curl(p.short)).join(" and ");
        return { x: ((x.d - 0.5) / 31) * 100, y: ((x.m - 0.5) / 12) * 100, dx: (i - (l.length - 1) / 2) * 4, dy: (i - (l.length - 1) / 2) * 5, shape: shapes[x.kind.replace("?", "")], cls: tint(x.who[0]), say: `${x.d} ${LONG[x.m - 1]} ${x.y}, ${names}, ${x.kind.toLowerCase()}`, title: `${x.d} ${LONG[x.m - 1]}`, people: x.who.map((p) => [p, `${x.kind} ${x.y}`]) };
      }),
    );
    const now = new Date();
    return section(
      "days",
      "Days of the year",
      html`<p class="soft">${kinds.map(([k, name, , l], i) => html`${i > 0 && (i === kinds.length - 1 ? " and " : " ")}<span class="nowrap">${who("days/" + k, `${l.length} ${l.length === 1 ? name.slice(0, -1) : name}`, k, () => l.flatMap((x) => x.who.map((p) => [p, `${x.kind} ${x.d} ${MONTHS[x.m - 1]} ${x.y}`])))}${i < kinds.length - 2 && ","}</span>`)} with an exact day, as the records write it.</p>`,
      html`<div class="plot year"><div class="area">${LONG.map((m, i) => html`<span class="month" style="top:${pct(((i + 0.5) / 12) * 100)}" aria-hidden="true">${m.slice(0, 3)}</span>`)}<span class="sameday" style="left:${pct(((now.getDate() - 0.5) / 31) * 100)};top:${pct(((now.getMonth() + 0.5) / 12) * 100)}" aria-hidden="true"></span><svg class="ruled grid" aria-hidden="true">${LENGTH.map((n, i) => html`<line x1="0" x2="${pct((n / 31) * 100)}" y1="${pct(((i + 0.5) / 12) * 100)}" y2="${pct(((i + 0.5) / 12) * 100)}"/>`)}</svg>${plot("days", "Births, marriages and deaths through the year. Arrow keys go from day to day.", 0, dots)}</div><div class="x" aria-hidden="true">${[1, 5, 10, 15, 20, 25, 31].map((d) => html`<span style="left:${pct(((d - 0.5) / 31) * 100)}">${d}</span>`)}</div></div>
      <ul class="legend words" aria-hidden="true">${kinds.map(([k, , shape]) => html`<li><svg class="d ${shape}" width="14" height="14" viewBox="-7 -7 14 14">${{ dot: html`<circle r="4.6"/>`, wed: html`<path d="M0-5.6 5.6 0 0 5.6-5.6 0Z"/>`, end: html`<path d="M0-5.5V5.5"/>` }[shape]}</svg>${k}</li>`)}<li><i class="sameday"></i>Today</li>${all.some((x) => !isStrong(x.who[0])) && THIN}</ul>
      ${table("Births, marriages and deaths with an exact day", ["Day", "Year", "Event", "People"], all.map((x) => [`${x.d} ${LONG[x.m - 1]}`, x.y, x.kind, x.who.map((p) => curl(p.name)).join(" and ")]))}`,
    );
  }

  // ---------- 7. Surnames
  function drawSurnames() {
    const { rows, list: all, mothers } = joined();
    if (rows.length < 2) return "";
    const text = (from) => (from ? spanText(from) : "Not dated");
    // The families themselves are named after the grandparents.
    const tintOf = (n) => {
      const own = SITE.branches.findIndex(([, name]) => name === n.name);
      return own < 0 ? familyClass(n.brides[0].mother.id) : `f${(own % 4) + 1}`;
    };
    return section(
      "surnames",
      "Surnames that joined",
      html`<p class="soft">The birth names of ${who("mothers", `${all.length} of ${plural(mothers, "mother")}`, "Name at birth known", () => all.map((x) => [x.mother, x.name]))} are known. They stand by the year of the marriage or, without one, the year the child was born.</p>`,
      html`<div class="rows index"><ol>${rows.map((r) => {
        const key = "joined/" + r.from;
        const brides = (n) => n.brides.map((x) => [x.mother, x.when || datesOf(x.mother)]);
        list(key, () => ({ title: text(r.from), groups: r.names.map((n) => [n.name, brides(n)]) }));
        for (const n of r.names) list(`${key}/${n.name}`, () => ({ title: n.name, groups: [["", brides(n)]] }));
        return row({
          key,
          label: text(r.from),
          say: plural(r.names.length, "surname"),
          body: r.names.map((n) => html`<span class="surname" data-key="${key}/${n.name}" data-say="${n.name}: ${curl(n.brides[0].mother.short)}${n.brides.length > 1 ? ` and ${n.brides.length - 1} more` : n.brides[0].when ? ", " + n.brides[0].when : ""}"><span class="swatch ${tintOf(n)}"></span>${n.name}</span> `),
          end: html`<span class="n">${r.names.length}</span>`,
        });
      })}</ol></div>
      ${table("Surnames by the time they joined", ["Years", "Surnames"], rows.map((r) => [text(r.from), r.names.map((n) => n.name).join(", ")]))}`,
    );
  }

  // ---------- 8. Work
  function drawWork() {
    const { known, all, rows } = worked();
    if (known.length < 8) return "";
    const most = Math.max(...rows.map((r) => r.people.size));
    const plain = (text) => curl(SITE.display.facts?.[was(text)]?.[0] || text); // the words of the profile, not the shorthand of the research
    const note = ([p, said]) => [p, `${datesOf(p)}. ${[...new Set(said.map(plain))].join("; ")}`];
    return section(
      "work",
      "What they did",
      html`<p class="soft">An occupation is recorded for ${who("work", `${known.length} of ${people(all.length)}`, "Occupation recorded", () => known.map((p) => note([p, p.person.facts.find(([label]) => label === "Work")[1]])))}. Someone who did several things counts in each.</p>`,
      html`<div class="rows work"><div class="row head" aria-hidden="true"><span class="label"></span><span class="body"></span><span class="n">People</span></div><ol>${rows.map((r) => {
        const key = "work/" + slug(r.name);
        const name = r.own ? plain(r.name) : curl(r.name);
        const n = r.people.size;
        list(key, () => ({ title: name, groups: [["", [...r.people].map(note)]] }));
        list(`${key}/${name}`, lists.get(key));
        return row({ key, label: name, say: people(n), body: stack(key, n, most, [[name, n, SERVICE.indexOf(r.name) > 0 ? "s4" : "s1"]]), end: html`<span class="n">${n}</span>` });
      })}</ol></div>
      ${table("People by what they did", ["Work", "People"], rows.map((r) => [r.own ? plain(r.name) : curl(r.name), r.people.size]))}`,
    );
  }

  // ---------- 9. Records, once they have arrived
  function drawRecords() {
    const { rows, count } = recorded();
    const kinds = ["None yet", ...AMOUNTS.map(([, l]) => l)].filter((l) => rows.some((r) => r.by.has(l)));
    const cls = { "None yet": "s4", "1 source": "a1", "2 sources": "a2", "3 or 4": "a3", "5 or more": "a4" };
    const most = Math.max(...rows.map((r) => r.people.length));
    const note = (p) => [p, plural(count.get(p.person), "source")];
    return section(
      "records",
      "Sources behind each family",
      html`<p class="soft">How many of the ${html`<a class="link" href="#records/sources">${plural(research.sources.length, "source")}</a>`} are used for each person. One source can be used for several people, and for more than one family.</p>`,
      html`<div class="rows support"><div class="row head" aria-hidden="true"><span class="label"></span><span class="body"></span><span class="n">People</span><span class="n">Sources</span></div><ol>${rows.map((r) => {
        const key = "records/" + r.n;
        const groups = kinds.filter((l) => r.by.has(l)).map((l) => [l, r.by.get(l).map(note)]);
        const address = "#records/sources?family=" + r.n;
        list(key, () => ({ title: r.name, groups, more: [`See ${plural(r.records, "source")}`, address] }));
        for (const g of groups) list(`${key}/${g[0]}`, () => ({ title: `${r.name}, ${g[0].toLowerCase()}`, groups: [["", g[1]]] }));
        return row({ key, cls: "f" + (((r.n - 1) % 4) + 1), label: r.name, say: `${people(r.people.length)}, ${plural(r.records, "source")}`, body: stack(key, r.people.length, most, kinds.map((l) => [l, r.by.get(l)?.length || 0, cls[l]])), end: html`<span class="n">${r.people.length}</span><span class="n">${r.records}</span>` });
      })}</ol></div><ul class="legend words" aria-hidden="true">${kinds.map((l) => html`<li><i class="sample ${cls[l]}"></i>${l}</li>`)}</ul>
      ${table("Sources used for the people of each family", ["Family", "People", "Sources", ...kinds], rows.map((r) => [r.name, r.people.length, r.records, ...kinds.map((l) => r.by.get(l)?.length || 0)]))}`,
    );
  }

  // ---------- The people behind a mark
  function show(anchor, { title, groups, more: link }, key) {
    closePopover();
    hush();
    const total = groups.reduce((n, [, l]) => n + l.length, 0);
    const content = el(
      html`<div class="glance-list">${!narrow.matches && html`<h3 class="name" tabindex="-1">${title}</h3>`}<div class="scroll">${groups.map(([label, l]) => html`<section>${label && html`<h4 class="soft small">${label}${total > 12 && groups.length > 1 && html` <span>${l.length}</span>`}</h4>`}<ul>${l.map(([p, note]) => html`<li>${personRow(p, { note: p.living ? datesOf(p) : note })}</li>`)}</ul></section>`)}</div>${link && html`<footer><a class="btn" href="${link[1]}">${link[0]}</a></footer>`}</div>`,
    );
    let sheet;
    if (narrow.matches) {
      sheet = dialog({ title, className: "glance-sheet", onClose: () => anchor.isConnected !== false && anchor.focus?.({ preventScroll: true }) });
      $(".dialogbody", sheet).append(content);
    } else {
      const box = popover(anchor, content, { label: title });
      if (!box) return;
      box.setAttribute("role", "dialog");
      $("h3", content).focus({ preventScroll: true });
      // Tab leaves the list where it was opened, not at the end of the page.
      content.addEventListener("keydown", (e) => {
        const stopsHere = $$("a", content);
        if (e.key !== "Tab" || document.activeElement !== (e.shiftKey ? $("h3", content) : stopsHere.at(-1))) return;
        e.preventDefault();
        closePopover(true);
      });
    }
    content.addEventListener("click", (e) => {
      if (!e.target.closest("a") || e.metaKey || e.ctrlKey || e.shiftKey) return;
      went = key;
      sheet?.close();
    });
  }
  const spot = (svg, x, y) => ({
    isConnected: true,
    getBoundingClientRect: () => ({ left: x - 6, right: x + 6, top: y - 6, bottom: y + 6, width: 12, height: 12 }),
    contains: () => false,
    focus: (o) => svg.focus(o),
  });

  // ---------- A word beside whatever is pointed at
  let light = null;
  function hush() {
    tip.hidden = true;
    light?.classList.remove("on");
    light = null;
  }
  function word(text, r, mark) {
    if (light !== mark) hush();
    light = mark;
    mark.classList.add("on");
    tip.textContent = text;
    tip.hidden = false;
    tip.style.left = clamp(r.left + r.width / 2 - tip.offsetWidth / 2, 6, Math.max(6, document.documentElement.clientWidth - tip.offsetWidth - 6)) + "px";
    tip.style.top = (r.top > tip.offsetHeight + 60 ? r.top - tip.offsetHeight - 8 : r.bottom + 8) + "px";
  }
  const mouse = { used: false };
  node.addEventListener("pointerdown", (e) => (mouse.used = e.pointerType === "mouse"));

  // Dots: the nearest one answers, so that nobody has to aim.
  const placeOf = (svg, d) => {
    const r = svg.getBoundingClientRect();
    return [r.left + (d.x / 100) * r.width + (d.dx || 0), r.top + (d.y / 100) * r.height + (d.dy || 0)];
  };
  const nearest = (svg, e, reach) => {
    const near = plots.get(svg.dataset.plot).map((d, i) => {
      const [x, y] = placeOf(svg, d);
      return { d, i, x, y, far: Math.hypot(x - e.clientX, y - e.clientY) };
    });
    const first = near.reduce((a, b) => (b.far < a.far ? b : a));
    return first.far > reach ? null : { first, near };
  };
  const pointTo = (svg, i) => {
    const d = plots.get(svg.dataset.plot)[i];
    const [x, y] = placeOf(svg, d);
    $(`[aria-selected="true"]`, svg)?.setAttribute("aria-selected", "false");
    const mark = $(`#glance-${svg.dataset.plot}-${i}`, svg);
    mark.setAttribute("aria-selected", "true");
    svg.setAttribute("aria-activedescendant", mark.id);
    svg.dataset.at = i;
    word(d.say, { left: x - 6, width: 12, top: y - 6, bottom: y + 6 }, mark);
  };
  const openDots = (svg, found) => {
    const { first } = found;
    // Dots that lie on this one come along, for a finger also those right beside it.
    const same = found.near.filter((n) => Math.hypot(n.x - first.x, n.y - first.y) <= (mouse.used ? 3 : 12));
    const groups = [...by(same, (n) => n.d.title)].map(([title, l]) => [title, l.flatMap((n) => n.d.people)]);
    const key = `dot/${svg.dataset.plot}/${first.i}`;
    show(spot(svg, first.x, first.y), groups.length > 1 ? { title: people(groups.reduce((n, g) => n + g[1].length, 0)), groups } : { title: groups[0][0], groups: [["", groups[0][1]]] }, key);
  };
  const openAt = (svg, i) => {
    const [x, y] = placeOf(svg, plots.get(svg.dataset.plot)[i]);
    const found = nearest(svg, { clientX: x, clientY: y }, 1e4);
    openDots(svg, { ...found, first: found.near[i] });
  };

  node.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const svg = e.target.closest(".dots");
    if (svg) {
      const found = nearest(svg, e, 26);
      svg.classList.toggle("near", !!found);
      return found ? word(found.first.d.say, { left: found.first.x - 6, width: 12, top: found.first.y - 6, bottom: found.first.y + 6 }, $(`#glance-${svg.dataset.plot}-${found.first.i}`, svg)) : hush();
    }
    const part = e.target.closest("[data-say]");
    if (!part) return hush();
    if (part !== light) word(part.dataset.say, part.matches(".row") ? ($(".label", part) || part).getBoundingClientRect() : part.getBoundingClientRect(), part);
  });
  node.addEventListener("pointerleave", hush);
  addEventListener("scroll", hush, { passive: true });
  node.addEventListener("focusin", (e) => {
    if (!e.target.matches(":focus-visible")) return;
    if (e.target.matches(".dots")) return pointTo(e.target, +e.target.dataset.at || 0);
    if (e.target.dataset.say) word(e.target.dataset.say, $(".label", e.target).getBoundingClientRect(), e.target);
  });
  node.addEventListener("focusout", hush);
  node.addEventListener("keydown", (e) => {
    const svg = e.target.closest(".dots");
    if (e.key === "Escape") return hush();
    if (!svg) return;
    const n = plots.get(svg.dataset.plot).length;
    const at = +svg.dataset.at || 0;
    const next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: n - 1, PageDown: at + 10, PageUp: at - 10 }[e.key];
    if (next != null) {
      e.preventDefault();
      pointTo(svg, clamp(next, 0, n - 1));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      mouse.used = true;
      openAt(svg, at);
    }
  });
  node.addEventListener("click", (e) => {
    const svg = e.target.closest(".dots");
    if (svg) {
      const found = nearest(svg, e, mouse.used ? 26 : 34);
      if (found) {
        svg.dataset.at = found.first.i;
        openDots(svg, found);
      }
      return;
    }
    const button = e.target.closest("[data-wide]");
    if (button) {
      const id = button.dataset.wide;
      wide.has(id) ? wide.delete(id) : wide.add(id);
      const part = button.closest(".part");
      const top = button.getBoundingClientRect().top;
      $(".rows", part).classList.toggle("all", wide.has(id));
      button.setAttribute("aria-expanded", String(wide.has(id)));
      button.textContent = wide.has(id) ? "Show fewer" : button.dataset.words;
      // Folding the list up keeps the button under the pointer.
      if (!wide.has(id)) scrollBy({ top: button.getBoundingClientRect().top - top, behavior: "instant" });
      return;
    }
    const part = e.target.closest("[data-key]");
    if (!part) return;
    const owner = part.closest("button");
    const mark = mouse.used && e.detail > 0 ? part : owner;
    openKey(mark, owner);
  });
  function openKey(mark, owner) {
    const make = lists.get(mark.dataset.key);
    if (!make) return;
    const anchor = mark === owner && !$(".label", owner) ? owner : {
      isConnected: true,
      getBoundingClientRect: () => (mark === owner ? $(".label", owner) : mark).getBoundingClientRect(),
      contains: () => false,
      setAttribute: (k, v) => owner.setAttribute(k, v),
      focus: (o) => owner.focus(o),
    };
    show(anchor, make(), mark.dataset.key);
  }

  // ---------- The page
  node.append(tip);
  const add = (markup) => markup && node.append(el(markup));
  for (const draw of [drawGenerations, drawLives, drawNames, drawPlaces, drawWork, drawParents, drawDays, drawSurnames]) add(draw());
  for (const b of $$("[data-wide]", node)) b.dataset.words = b.dataset.wide === "names" ? `All ${$$(".beads li", node).length} names` : `All ${$$(".washes li", node).length} places`;
  const waiting = el(html`<section class="part waiting" aria-hidden="true"></section>`);
  const records = () => {
    if (ended) return;
    waiting.replaceWith(...(research.sources?.length && SITE.branches.length ? [el(drawRecords())] : []));
  };
  if (research.ready) add(research.sources.length && SITE.branches.length ? drawRecords() : "");
  else {
    node.append(waiting);
    loadResearch().then(records, () => waiting.remove());
  }
  root.append(node);

  // Back from someone’s page: the list they were in opens again.
  if (memo?.at) {
    const again = () => {
      if (ended) return;
      const [kind, name, i] = memo.at.split("/");
      if (kind === "dot") return $(`[data-plot="${name}"]`, node) && plots.get(name)[i] && openAt($(`[data-plot="${name}"]`, node), +i);
      const mark = $$("[data-key]", node).find((x) => x.dataset.key === memo.at);
      if (mark) openKey(mark, mark.closest("button"));
    };
    // After the router has put the page back where it was
    setTimeout(() => (memo.at.startsWith("records") && !research.ready ? loadResearch().then(() => setTimeout(again, 60), () => {}) : again()), 120);
  }
  return {
    node,
    leave: () => ({ wide: [...wide], at: went }),
    end() {
      ended = true;
      removeEventListener("scroll", hush);
      closePopover();
      node.remove();
    },
  };
}
