// One line of the family, one generation after another. The text scrolls; the map and the ink line beside it follow.
/* #line/69              the line from the start of the tree to that person
   #line/69?at=5         open at the fifth generation, counted from the start of the tree, whichever way the line is read
   #line/69?from=oldest  the same line, read from the oldest to today
   The map only travels while the words between two people pass, so that it rests while someone's life is read.
   Lines between places are always dashed: the records hold the places, never the way between them. */
import { $, $$, calm, clamp, el, html, icon, narrow, say } from "./dom.js";
import { P, childOf, datesOf, genOf, isMale, isStrong, levels, lineStyle, lineTo, loadResearch, parentsOf, research, stops, loadTexts } from "./model.js";
import { bare, cap, curl, placeName, placeText, plain, plural } from "./names.js";
import { Y, countyOf, createMap, gather, hue, isSpot, loadBase, nameOf, portOf } from "./geo.js";
import { brush } from "./brush.js";
import { named } from "./people.js";
import { params, parse, setParams } from "./router.js";
import { empty, menu, printPage, segmented, lost } from "./ui.js";
import { docKey, picture } from "./viewer.js";
import { kinship } from "./you.js";

const SETTLED = ["", "Root", "Confirmed", "Highly probable"];
const first = (list, test) => list.find(test) || list[0];
const parentWord = (id) => (isMale(id) ? "father" : "mother");

// ---------- Where something happened
// A point of its own, a state as a whole, or nothing. A place without a point borrows the one the same name has elsewhere.
const OUTSIDE = { England: "United Kingdom", Scotland: "United Kingdom", Wales: "United Kingdom", Germany: "Germany", Ireland: "Ireland", France: "France" };
let regions = null; // name -> country
function stateIn(text) {
  if (!regions || !text || /disputed|conflict|records differ/i.test(text)) return null;
  let rest = placeText(text).replace(/\([^)]*\)/g, " ").replace(/Plymouth Colony/g, "Massachusetts");
  // "Virginia or Kentucky" is no state. "Grant or Owen County, Kentucky" is one.
  if (/ or | and |\//.test(rest.split(",").at(-1))) return null;
  const found = [];
  for (const [name, country] of regions) {
    const without = rest.replace(new RegExp(`(?<![\\p{L}])${name}(?![\\p{L}]| (?:County|Township|Parish|City)\\b)`, "gu"), " ");
    if (without !== rest) found.push({ name, country });
    rest = without;
  }
  const near = found.filter((a) => !found.some((b) => b !== a && b.country === a.name));
  return near.length === 1 ? near[0] : null;
}
function locate(place, stop) {
  if (stop && isSpot(stop)) return { spot: stop };
  if (stop?.precision === "state") return { state: { name: stop.state, country: stop.country } };
  const name = place && placeName(place);
  const twin = name && stops.find((s) => isSpot(s) && s.place === name);
  return twin ? { spot: twin, borrowed: true } : { state: stateIn(place) || (stop && stateIn(stop.full)) };
}

// ---------- What the records say about one person
const yearOf = (text) => +(String(text || "").match(/\b(?:1\d{3}|20\d\d)\b/) || [0])[0];
const of = (p, type) => p.person.stops.filter((s) => s.types.includes(type));
const best = (list) => first(list, (s) => s.mapped && SETTLED.includes(s.label));
// On an unproven line every event is a lead, and the page says so once. On a proven one the odd event has a question mark.
const unsure = (label, p) => !SETTLED.includes(label || "") && !(label === "Lead" && !p.proven);
const asked = (text, yes) => (yes && text && !/[?)]$/.test(text) ? text + "?" : text);
function vital(p, word, type, value) {
  const stop = best(of(p, type));
  const place = placeText(value.place) || stop?.full || "";
  const date = value.date || (stop ? String(stop.year) : "");
  if (!date && !place) return null;
  return { word, type, year: value.year || stop?.year || 0, date: asked(date, stop && unsure(stop.label, p)), place, ...locate(value.place, stop) };
}
function weddings(p, id) {
  const open = of(p, "Marriage");
  const take = (s) => (s && open.splice(open.indexOf(s), 1), s);
  const named = (s, q) => q && plain(s.text).includes(plain(q.first));
  const seen = new Set();
  const list = p.person.unions
    .filter((u) => (u.label === "Marriage" || !u.label) && !seen.has(P[u.partner]?.person) && seen.add(P[u.partner]?.person))
    .map((u) => {
      const other = P[u.partner];
      if (other?.living) return { other, date: "", place: "" };
      const year = yearOf(u.date);
      const stop = take(open.find((s) => (year ? Math.abs(s.year - year) < 2 : named(s, other))));
      return { other, year: year || stop?.year || 0, date: asked(u.date || (stop ? String(stop.year) : ""), unsure(u.status, p) || (stop && unsure(stop.label, p))), place: placeText(u.place) || stop?.full || "", ...locate(u.place, stop) };
    });
  for (const s of open) {
    const other = P[p.person.unions.map((u) => u.partner).find((k) => named(s, P[k]))];
    list.push({ other, year: s.year, date: asked(String(s.year), unsure(s.label, p)), place: s.full, ...locate("", s) });
  }
  // The marriage this line comes from is the one to show when there is room for two only.
  return list
    .sort((a, b) => (b.other?.person === P[id ^ 1]?.person) - (a.other?.person === P[id ^ 1]?.person))
    .slice(0, 2)
    .map((w) => ({ word: "Married", type: "Marriage", ...w }));
}
const WEIGHT = { Community: 5, Migration: 0, Military: 1, Civic: 2, Property: 3, Residence: 4, Estate: 4, Other: 5, Census: 6, Family: 7 };
// "Crescentia Obermeier’s papers name her father Johann" is about her, so it is no place in his life.
const aboutOther = (p, text) => {
  const who = p.surname && new RegExp(`^(?:[\\p{L}-]+ )?(\\p{Lu}[\\p{L}.]+) ${p.surname}\\b`, "u").exec(text)?.[1];
  return !!who && who !== p.first && !p.alt.some((n) => n.includes(who));
};
function moments(p) {
  const list = p.person.stops
    .filter((s) => s.types.every((t) => t in WEIGHT) && !aboutOther(p, s.text) && !(s.year === p.death.year && /\b(?:died|buried|death)\b/i.test(s.text)))
    .map((s) => ({ year: s.year, date: String(s.year), text: s.text, stop: s, weight: WEIGHT[s.types[0]] - (portOf(s) ? 1 : 0) + (unsure(s.label, p) ? 4 : 0), doubtful: unsure(s.label, p) }));
  const others = p.events
    .filter((e) => e.year && e.text && !p.person.stops.some((s) => s.year === e.year) && !/^(birth|death|marriage|baptism)$/i.test(e.type) && !/\b(born|died|death|marri|bapti[sz])/i.test(e.text))
    .map((e) => ({ year: e.year, date: e.date, text: e.text, weight: 8 }));
  return [...list, ...others]
    .sort((a, b) => a.weight - b.weight || a.year - b.year)
    .slice(0, 2)
    .map((e) => ({ type: "Event", ...e, ...(e.stop ? locate("", e.stop) : {}) }));
}
function lifeOf(p, id) {
  if (p.living) return [];
  const born = vital(p, "Born", "Birth", p.birth) || vital(p, "Baptized", "Baptism", { date: "", place: "" });
  const died = vital(p, "Died", "Death", p.death) || vital(p, "Buried", "Burial", { date: "", place: p.burial });
  const between = [...weddings(p, id), ...moments(p)].sort((a, b) => (a.year || 9999) - (b.year || 9999));
  return [born, ...between, died].filter(Boolean);
}

// One sentence of the story that the data holds, as it is written there: the first that is not only about birth, death or marriage.
const ENDS = /(?:\b(?:Mr|Mrs|Dr|St|Jr|Sr|Co|No|Rev|Capt|Col|Maj|Gen|Lt|Vol|Twp|Ky|Va|c|b|d)|\b\p{Lu})\.$/u;
function sentences(text) {
  const out = [];
  for (const part of String(text || "").replace(/([.!?][”"’']?)\s+(?=[\p{Lu}“"'])/gu, "$1\n").split(/\n+/)) {
    if (out.length && ENDS.test(out.at(-1))) out.push(out.pop() + " " + part);
    else if (part.trim()) out.push(part.trim());
  }
  return out;
}
function telling(p, told) {
  if (p.living) return "";
  const words = (t) => new Set(plain(t).match(/[a-z0-9]{4,}/g) || []);
  const known = words(told);
  const fresh = (t) => [...words(t)].filter((w) => !known.has(w)).length / (words(t).size || 1);
  const list = sentences(p.story).filter((t) => t.length < 330);
  const good = (t) => t.length > 50 && fresh(t) > 0.5 && !/^(Together|They|Their|These|This|That|It|Both|Another)\b/.test(t);
  return list.find((t) => good(t) && !/^Born\b/.test(t) && t.includes(p.first)) || list.find((t) => good(t) && !/^Born\b/.test(t)) || list.find(good) || "";
}

// ---------- From one generation to the next
const RAD = Math.PI / 180;
const milesFrom = (a, b) => {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 7918 * Math.asin(Math.sqrt(h));
};
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
// { year, at, exact }: `at` counts in years and months. Nothing for "before 1868", which says too little to calculate with.
function birthOf(p, life) {
  const born = life.find((e) => e.word === "Born");
  if (!born?.year || /^(?:before|after|bef|aft|by)\b/i.test(born.date)) return null;
  const m = born.date.match(/^(?:\d{1,2} )?([A-Z][a-z]{2}) \d{4}$/);
  const month = m ? MONTHS.indexOf(m[1]) : -1;
  return { year: born.year, at: born.year + Math.max(0, month) / 12, exact: month >= 0 && !/^c\./.test(p.years) };
}
const about = (yes, text) => (yes ? "about " : "") + text;
export function gapBetween(older, younger) {
  const [a, b] = [older.born, younger.born];
  const years = a && b ? (a.exact && b.exact ? Math.floor(b.at - a.at + 1e-6) : b.year - a.year) : 0;
  const [from, to] = [older.anchor, younger.anchor];
  const birth = older.bornAt && younger.bornAt;
  let where = "";
  if (birth) {
    const miles = milesFrom(from.spot, to.spot);
    const rough = [from, to].some((e) => e.borrowed || e.spot.precision !== "place" || e.spot.lead);
    const n = miles >= 100 ? Math.round(miles / 10) * 10 : rough ? Math.round(miles / 5) * 5 : Math.round(miles);
    const county = countyOf(from.spot);
    if (n) where = `${about(rough || miles >= 100, plural(n, "mile"))} away`;
    else where = from.spot.place === to.spot.place && !county ? `in the same place` : county && county === countyOf(to.spot) ? "in the same county" : "close by";
  }
  return { years: years > 11 && years < 90 ? years : 0, rough: !(a?.exact && b?.exact), where };
}
const yearLabel = (s) => (s?.born ? `${/^(?:c\.|about)/.test(s.p.years) || /^about/.test(s.life[0].date) ? "c. " : ""}${s.born.year}` : "");
// "Her father, born about 42 years earlier and about 610 miles away"
function passage(from, to) {
  const up = to.id > from.id;
  const [older, younger] = up ? [to, from] : [from, to];
  const who = `${isMale(from.id) ? "His" : "Her"} ${up ? parentWord(to.id) : isMale(to.id) ? "son" : "daughter"}`;
  if (older.p.living || younger.p.living) return { who, rest: "" };
  const { years, rough, where } = gapBetween(older, younger);
  const time = years && `${about(rough, plural(years, "year"))} ${up ? "earlier" : "later"}`;
  return { who, rest: time || where ? `born ${[time, where].filter(Boolean).join(time && where && /away$/.test(where) ? " and " : ", ")}` : "" };
}

// The way back in the tree as far as anyone has come
export function earliest(id) {
  const up = parentsOf(id).map(earliest);
  return up.length ? up.reduce((a, b) => (genOf(b) > genOf(a) ? b : a)) : id;
}

// ---------- The line, person by person
// Papers for a voyage come before the voyage of the same year.
const inOrder = (a, b) => a.year - b.year || !!(a.stop && portOf(a.stop)) - !!(b.stop && portOf(b.stop));
function read(id) {
  const steps = lineTo(id).reverse().map((k) => {
    const p = P[k];
    const life = lifeOf(p, k);
    const spots = life.filter((e) => e.spot);
    const born = life[0]?.word === "Born" && life[0].spot ? life[0] : null;
    return { id: k, p, life, n: genOf(k) + 1, born: birthOf(p, life), bornAt: !!born, anchor: born || spots[0], spots, states: life.map((e) => e.state).filter(Boolean) };
  });
  // From parent to child: the places recorded for the parent up to the birth of the child, in order. A regiment's battlefield is no address.
  let child = null;
  for (const s of steps) {
    s.legs = [];
    if (child && s.anchor) {
      const next = child.id === childOf(s.id) && child.born?.year;
      const list = [s.anchor, ...s.spots.filter((e) => e !== s.anchor && !e.stop?.types.includes("Military") && next && e.year && e.year < next && e.year >= (s.anchor.year || 0)).sort(inOrder), child.anchor];
      let last = null;
      for (const e of list) {
        const here = { x: e.spot.lon, y: Y(e.spot.lat) };
        const port = e.stop && portOf(e.stop);
        if (port) {
          const quay = { x: port.x, y: port.y };
          if (last) s.legs.push({ from: last, to: quay });
          s.legs.push({ from: quay, to: here, sail: e.year });
        } else if (last && (last.x !== here.x || last.y !== here.y)) s.legs.push({ from: last, to: here });
        last = here;
      }
    }
    // A voyage after the child was born still belongs to this life.
    for (const e of s.spots) {
      const port = e.stop && portOf(e.stop);
      if (port && !s.legs.some((l) => l.sail === e.year)) s.legs.push({ from: { x: port.x, y: port.y }, to: { x: e.spot.lon, y: Y(e.spot.lat) }, sail: e.year, own: true });
    }
    s.ports = s.spots.map((e) => e.stop && portOf(e.stop) && { ...portOf(e.stop), year: e.year }).filter(Boolean);
    if (s.anchor) child = s;
  }
  return steps;
}

// Where the doubt begins, in the direction the line is read
const rank = (p) => (p.id === 1 ? -1 : levels().indexOf(p.status));
function doubts(steps, back) {
  let worst = null;
  const upTo = steps.map((s) => (worst = !worst || rank(s.p) > rank(worst) ? s.p : worst));
  return steps.map((s, i) => {
    const before = back ? upTo[i - 1] : upTo[i + 1];
    const now = upTo[i];
    if (before && rank(before) === rank(now)) return "";
    if (back) return isStrong(now) ? "" : `From here the line is ${now.status.toLowerCase()}.`;
    if (!before) return isStrong(now) ? "" : `This end of the line is ${now.status.toLowerCase()}.`;
    if (isStrong(before)) return "";
    return isStrong(now) ? "From here every link is confirmed or highly probable." : `From here the line is ${now.status.toLowerCase()}.`;
  });
}

// ---------- Words
const row = (e, p) => {
  if (e.type === "Event") return html`<div class="event"><dt>${asked(e.date, e.doubtful)}</dt><dd>${named(e.text, p.person)}</dd></div>`;
  const main = e.type !== "Marriage" ? curl(e.date) : e.other ? html`${e.date ? `${curl(e.date)}, to ` : "To "}<a class="link" href="#person/${e.other.id}">${curl(bare(e.other.short))}</a>` : curl(e.date);
  return html`<div class="event"><dt>${e.word}</dt><dd>${main && html`<span>${main}</span>`}${e.place && html`<span class="soft">${curl(e.place)}</span>`}</dd></div>`;
};
const mine = (p, list) => (list || []).some((id) => p.person.ids.includes(+id));
const CAREFUL = /\b(?:possibl[ey]|may be|unproven|uncertain|disproof|not the)\b/i;
// The page of a record that is most about this person: one that names them, with the fewest others on it.
function paper(p) {
  if (p.living || !research.ready) return "";
  const names = (text) => plain(text || "").includes(plain(p.first));
  const about = (x) => (names(x.title) ? 0 : names(x.caption || x.text) ? 1 : 2);
  const order = (a, b) => about(a) - about(b) || a.people.length - b.people.length;
  const documents = research.documents.filter((d) => mine(p, d.people)).sort((a, b) => !!b.images.length - !!a.images.length || order(a, b));
  const images = [...new Set([...p.images.map((id) => research.image[id]), ...research.images.filter((i) => mine(p, i.people))])].filter(Boolean).sort(order);
  const d = documents[0];
  const image = d?.images.length ? research.image[d.images[0]] : images[0];
  if (d && (d.images.length || !image)) return card(image, html`<a class="link" href="#records/document/${docKey(d)}">${curl(d.title)}</a><span class="soft small">${d.year}</span>`);
  if (!image) return "";
  const lines = sentences(image.caption);
  const note = [lines.find((t) => CAREFUL.test(t)), !names(image.title) && lines.find(names)].filter(Boolean);
  return card(image, html`<span>${curl(image.title.replaceAll(" · ", ", "))}</span><span class="soft small">${curl([...new Set(note)].join(" ") || image.kind)}</span>`);
}
const card = (image, words) => html`<div class="paper ${image ? "" : "plain"}" data-gallery>${image && picture(image.id, { sizes: "88px" })}<p>${words}</p></div>`;
function person(s, { note, twin, count }) {
  const { p, life } = s;
  const told = p.living ? null : p.person.stories[0];
  const kin = p.id > 1 && kinship(p);
  const placed = life.some((e) => e.place);
  const line = telling(p, life.map((e) => [e.text, e.place, e.date].join(" ")).join(" "));
  return html`<article class="someone" data-n="${s.n}" aria-labelledby="gen-${s.n}">
    <h2 class="heading" id="gen-${s.n}" tabindex="-1"><a href="#person/${s.id}">${curl(p.name)}</a></h2>
    <p class="soft"><span class="vh">Generation ${s.n} of ${count}. </span>${p.living ? "Living" : datesOf(p)}</p>
    ${/^Your/.test(kin) && html`<p class="soft">${kin}</p>`}
    ${note && html`<p class="turn">${note} <a class="link" href="#person/${s.id}/evidence">See the evidence</a></p>`}
    ${twin && html`<p class="soft">${curl(p.first)} holds two places in this tree. <a class="link" href="#line/${twin}?at=${s.n}">Follow the other line</a></p>`}
    ${life.length > 0 && html`<dl class="record">${life.map((e) => row(e, p))}</dl>`}
    ${!p.living && !placed && html`<p class="soft nowhere">Place not recorded</p>`}
    ${!p.living && placed && !s.spots.length && !s.states.length && html`<p class="soft nowhere">We don’t know exactly where, so the map hasn’t moved</p>`}
    ${line && html`<p class="telling">${named(line, p.person)}</p>`}
    ${paper(p)}
    ${told && html`<p class="told"><span class="soft">Story</span> <a class="link" href="${told.url}">${curl(told.title)}</a></p>`}
  </article>`;
}
function summary(steps) {
  const known = steps.filter((s) => s.born);
  const [near, far] = [known[0], known.at(-1)];
  const since = far && `${plural(steps.length, "generation")}, ${steps[0].p.living ? `from ${far.born.exact ? "" : "about "}${far.born.year} to today` : `${far.born.year} to ${near.born.year}`}`;
  return since || plural(steps.length, "generation");
}
function closing(steps) {
  const [a, b] = [steps.filter((s) => s.born).at(-1), steps.find((s) => s.born)];
  if (!a || a === b) return "";
  const years = b.born.year - a.born.year;
  const far = a.bornAt && b.bornAt ? Math.round(milesFrom(a.anchor.spot, b.anchor.spot) / 10) * 10 : 0;
  return `${cap(about(true, plural(years, "year")))}${far ? ` and about ${plural(far, "mile")}` : ""} lie between the births of ${curl(bare(a.p.short))} and ${curl(bare(b.p.short))}.`;
}

// ---------- The camera
// From one view to another the way a traveller would look: back a little, across, and closer again (van Wijk and Nuij, 2003).
export function flight(a, b) {
  const [w0, w1] = [1 / a.k, 1 / b.k];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const SIZE = 700; // pixels, a usual width
  const [u0, u1] = [w0 * SIZE, w1 * SIZE];
  const d2 = dx * dx + dy * dy;
  const rho = 1.25;
  if (d2 < 1e-9) {
    const S = Math.log(u1 / u0);
    return (t) => ({ x: a.x + dx * t, y: a.y + dy * t, k: SIZE / (u0 * Math.exp(S * t)) });
  }
  const d1 = Math.sqrt(d2);
  const r = (w, sign) => {
    const q = (u1 * u1 - u0 * u0 + sign * rho ** 4 * d2) / (2 * w * rho ** 2 * d1);
    return Math.log(Math.sqrt(q * q + 1) - q);
  };
  const [r0, r1] = [r(u0, 1), r(u1, -1)];
  const S = (r1 - r0) / rho;
  return (t) => {
    if (t <= 0) return a;
    if (t >= 1) return b;
    const s = t * S;
    const u = (u0 / (rho ** 2 * d1)) * (Math.cosh(r0) * Math.tanh(rho * s + r0) - Math.sinh(r0));
    return { x: a.x + u * dx, y: a.y + u * dy, k: (SIZE * Math.cosh(rho * s + r0)) / (u0 * Math.cosh(r0)) };
  };
}
const ease = (t) => t * t * (3 - 2 * t);

// The outline of a state or country, to shade it. Regions outside the United States come from the map's own detail files.
const outlines = new Map();
async function outline({ name, country }, base) {
  const key = `${name}|${country}`;
  if (outlines.has(key)) return;
  outlines.set(key, null);
  const whole = (country === "United States" && base.states.find((s) => s.name === name)) || base.countries.find((c) => c.name === name);
  if (whole) return void outlines.set(key, whole);
  const code = base.countries.find((c) => c.name === country)?.code;
  const file = code && base.detail.find((d) => d.file === `regions/${code}`);
  if (!file) return;
  const v = new URL(import.meta.url).searchParams.get("v") || "";
  const raw = await fetch(`assets/geo/${file.file}.json?v=${v}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const shape = raw?.regions.find((r) => r[0] === name);
  if (!shape) return;
  const [sx, sy, tx, ty] = raw.t;
  const path = new Path2D();
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const ring of shape[1].flat()) {
    let started = false;
    for (const i of ring) {
      const flat = raw.arcs[i < 0 ? ~i : i];
      const points = [];
      for (let n = 0, x = 0, y = 0; n < flat.length; n += 2) points.push([(x += flat[n]) * sx + tx, Y((y += flat[n + 1]) * sy + ty)]);
      for (const [x, y] of i < 0 ? points.reverse() : points) {
        started ? path.lineTo(x, y) : path.moveTo(x, y);
        started = true;
        box[0] = Math.min(box[0], x);
        box[1] = Math.min(box[1], y);
        box[2] = Math.max(box[2], x);
        box[3] = Math.max(box[3], y);
      }
    }
    path.closePath();
  }
  outlines.set(key, { path, box });
}

// ---------- The page
let page = null;
function build(root, id, saved) {
  const back = params.get("from") !== "oldest";
  const line = read(id);
  const steps = back ? line : [...line].reverse();
  const count = steps.length;
  const notes = doubts(line, back);
  if (!back) notes.reverse();
  // Someone with two places in the tree: only at the nearest one, because everyone further back shares the fork.
  const forked = line.find((s) => s.p.person.ids.length > 1);
  const otherWay = forked && (() => {
    const other = forked.p.person.ids.find((k) => k !== forked.id);
    const up = genOf(id) - genOf(forked.id);
    const end = other * 2 ** up + (id - forked.id * 2 ** up);
    return P[end] ? end : other;
  })();
  const end = P[id];
  const parents = parentsOf(id);
  const far = earliest(id);
  const weak = line.find((s) => !isStrong(s.p));
  const link = (k, text) => html`<li><a class="pair" href="#line/${k}?at=${Math.min(genOf(k) + 1, count + 1)}"><span class="name">${curl(P[k].short)}</span><span>${text}</span></a></li>`;
  const node = el(html`<div class="journeypage">
    <header class="opening">
      <h1 class="title" tabindex="-1">The line to ${curl(bare(end.short))}</h1>
      <p class="soft">${summary(line)}</p>
      ${lost("What the records say about them")}
      ${weak && html`<p class="soft">${cap(weak.p.status.toLowerCase())} from ${curl(bare(weak.p.short))} on</p>`}
      <div class="ways noprint"></div>
    </header>
    <div class="beside noprint">
      <div class="picture" aria-hidden="true" inert><canvas class="trail"></canvas></div>
      <div class="rail" aria-hidden="true"><svg></svg></div>
      <button type="button" class="btn on-map jump" aria-haspopup="menu" aria-expanded="false"><span class="year"></span><span class="where"></span>${icon("chevron-down")}</button>
      <p class="mapkey" aria-hidden="true"><span class="way" hidden><svg width="26" height="8"><path d="M1 4H25"/></svg>Route not recorded</span><span class="sea" hidden><svg width="26" height="8"><path d="M1 4H25"/></svg><span></span></span></p>
    </div>
    <ol class="tale">${steps.map((s, i) => {
      const next = steps[i + 1];
      const way = next && passage(s, next);
      return html`<li>${person(s, { note: notes[i], twin: s === forked && otherWay, count })}${way ? html`<p class="passage"><b>${way.who}</b>${way.rest && html`<span>${way.rest}</span>`}</p>` : html`<div class="passage" aria-hidden="true"></div>`}</li>`;
    })}</ol>
    <footer class="ending">
      <h2 class="subheading">The whole line</h2>
      ${closing(line) && html`<p>${closing(line)}</p>`}
      ${parents.length
        ? html`<div class="noprint"><h3>The line goes on</h3><ul>${parents.map((k) => link(k, cap(parentWord(k))))}${!parents.includes(far) && link(far, `Earliest known, ${plural(genOf(far) - genOf(id), "generation")} further`)}</ul></div>`
        : html`<p class="soft">The parents of ${curl(bare(end.short))} have not been found yet.</p>`}
    </footer>
  </div>`);
  const ways = $(".ways", node);
  ways.append(
    ...(count > 1 ? [segmented({ label: "Start with", options: [{ value: "today", label: "From today" }, { value: "oldest", label: "From the oldest" }], value: back ? "today" : "oldest", onChange: turn })] : []),
    el(html`<button type="button" class="btn plain only" data-share aria-label="Share" data-tip="Share">${icon("share")}</button>`),
    el(html`<button type="button" class="btn plain only" data-print aria-label="Print" data-tip="Print">${icon("printer")}</button>`),
  );
  root.append(node);

  const scene = $(".beside", node);
  const sight = $(".picture", node);
  const trail = $(".trail", node);
  const ctx = trail.getContext("2d");
  const rail = $(".rail", node);
  const jump = $(".jump", node);
  const people = $$(".someone", node);
  const ending = $(".ending", node);
  const styles = getComputedStyle(document.documentElement);
  const ink = styles.getPropertyValue("--ink").trim();
  const soft = styles.getPropertyValue("--line-strong").trim();
  const shade = styles.getPropertyValue("--shade").trim() || "rgba(20,20,19,0.14)";
  let ended = false;

  // ---------- The map. Stop 0 is the whole line, then one stop for each person, then the whole line again.
  const map = createMap(sight, { label: "Map" });
  for (const a of ["tabindex", "role", "aria-label"]) map.node.removeAttribute(a);
  map.node.insertBefore(trail, map.node.querySelector(".mapworld"));
  const ours = new Set(line.flatMap((s) => s.spots.map((e) => `${e.spot.state}|${e.spot.country}`)));
  const family = (s) => [[hue(s.id), 1]];
  const located = steps.filter((s) => s.anchor);
  let views = [];
  let paths = [];
  let W = 0;
  let H = 0;
  const middle = () => (narrow.matches ? { x: W / 2, y: H / 2 + 14, w: W - 72, h: H - 96 } : { x: W / 2, y: H / 2 + 8, w: W - 160, h: H - 176 });
  function viewOf(boxes, most) {
    const box = boxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
    const { w, h } = middle();
    return { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, k: clamp(Math.min(w / (box[2] - box[0] || 1e-6), h / (box[3] - box[1] || 1e-6)), 1.2, most) };
  }
  const dot = (q) => [q.x, q.y, q.x, q.y];
  const place = (e) => dot({ x: e.spot.lon, y: Y(e.spot.lat) });
  function aim() {
    const near = clamp(W / 9, 40, 96);
    const shapes = (s) => s.states.map((r) => outlines.get(`${r.name}|${r.country}`)?.box).filter(Boolean);
    const own = (s) => [...s.spots.map(place), ...s.ports.map(dot), ...shapes(s)];
    // At the opening the map shows one dot for each person, so it frames those. At the end the voyages are drawn too.
    const all = located.map((s) => place(s.anchor));
    const whole = viewOf(all.length ? all : stops.filter(isSpot).map((s) => dot({ x: s.lon, y: Y(s.lat) })), near);
    views = [whole];
    // Someone without a place keeps the map where it was.
    for (const s of steps) views.push(own(s).length ? viewOf(own(s), near) : views.at(-1));
    const quays = steps.flatMap((s) => s.ports.map(dot));
    views.push(quays.length ? viewOf([...all, ...quays], near) : whole);
    paths = views.slice(1).map((v, i) => (v === views[i] ? () => v : flight(views[i], v)));
  }
  const cameraAt = (at) => {
    const i = clamp(Math.floor(at), 0, count);
    return paths[i](ease(at - i));
  };
  const screen = (v) => ({ k: v.k, x: middle().x - v.x * v.k, y: middle().y - v.y * v.k });

  const label = (g, s) => {
    const words = nameOf(g.stops);
    return s.states.some((r) => r.name === words) ? "" : words;
  };
  function marksAt(i) {
    const s = steps[i - 1];
    // Until the first recorded place the map shows the whole line, as at the opening.
    const whole = i < 1 || i > count || !steps.slice(0, i).some((o) => o.anchor);
    return (level) => {
      const now = s?.spots.length
        ? gather([...new Set(s.spots.map((e) => e.spot))], level).map((g) => ({ ...g, key: "at:" + g.key, r: 7, n: 1, families: family(s), open: !s.p.proven || g.stops.every((t) => t.lead), area: g.stops.every((t) => t.precision === "area"), label: label(g, s), title: "" }))
        : [];
      const quays = (s?.ports || []).map((q) => ({ key: "port:" + q.name, x: q.x, y: q.y, r: 4, n: 1, families: [], open: true, label: q.name, title: "" }));
      const past = new Map();
      for (const o of whole ? located : located.filter((o) => steps.indexOf(o) < i - 1)) {
        const { lon, lat } = o.anchor.spot;
        past.set(`${lon},${lat}`, { key: `was:${lon},${lat}`, x: lon, y: Y(lat), r: 4, n: 1, families: family(o), old: !whole, title: "" });
      }
      const k = map.camera.get().k;
      const clear = [...past.values()].filter((m) => ![...now, ...quays].some((n) => Math.hypot(n.x - m.x, n.y - m.y) * k < 11));
      return [...clear, ...quays, ...now];
    };
  }

  // ---------- Dashed lines and shaded states, drawn for every frame
  // A piece of a bent line, from t0 to t1 of its length
  function piece(leg, t0, t1, c) {
    const [x1, y1, x2, y2] = [leg.from.x * c.k + c.x, leg.from.y * c.k + c.y, leg.to.x * c.k + c.x, leg.to.y * c.k + c.y];
    const length = Math.hypot(x2 - x1, y2 - y1);
    if (length < 12) return false;
    const bend = leg.sail ? 0.18 : 0.1;
    const [cx, cy] = [(x1 + x2) / 2 + (y2 - y1) * bend, (y1 + y2) / 2 - (x2 - x1) * bend];
    const on = (a, b) => [(1 - a) * (1 - b) * x1 + ((1 - a) * b + a * (1 - b)) * cx + a * b * x2, (1 - a) * (1 - b) * y1 + ((1 - a) * b + a * (1 - b)) * cy + a * b * y2];
    ctx.moveTo(...on(t0, t0));
    ctx.quadraticCurveTo(...on(t0, t1), ...on(t1, t1));
    return true;
  }
  // The legs that lead to stop i, in the order they are travelled. The first one that has a place starts nothing.
  const coming = steps.map((s, i) => {
    const older = back ? s : steps.slice(0, i).reverse().find((o) => o.anchor);
    const list = back ? [...s.legs].filter((l) => !l.own).reverse() : s.anchor && older ? older.legs.filter((l) => !l.own) : [];
    const size = list.map((l) => Math.hypot(l.to.x - l.from.x, l.to.y - l.from.y));
    return { list, size, total: size.reduce((a, b) => a + b, 0), own: s.legs.filter((l) => l.own) };
  });
  const key = { way: null, sea: null };
  function draw(at, c) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const [w, h] = [Math.round(W * dpr), Math.round(H * dpr)];
    if (trail.width !== w || trail.height !== h) Object.assign(trail, { width: w, height: h });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    steps.forEach((s, i) => {
      const strength = clamp(1.5 - 2 * Math.abs(at - i - 1), 0, 1);
      if (!strength) return;
      for (const name of new Set(s.states.map((r) => `${r.name}|${r.country}`))) {
        const shape = outlines.get(name);
        if (!shape) continue;
        ctx.setTransform(c.k * dpr, 0, 0, c.k * dpr, c.x * dpr, c.y * dpr);
        ctx.globalAlpha = strength;
        ctx.fillStyle = shade;
        ctx.fill(shape.path, "evenodd");
      }
    });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.lineCap = "round";
    let way = false;
    let sea = 0;
    coming.forEach(({ list, size, total, own }, i) => {
      const grown = ease(clamp(at - i, 0, 1));
      if (!grown) return;
      const near = at - i < 1.6 || at > count + 0.4;
      const stroke = (leg, t0, t1) => {
        ctx.beginPath();
        if (!piece(leg, t0, t1, c)) return;
        ctx.strokeStyle = near ? ink : soft;
        ctx.lineWidth = 1.4;
        ctx.setLineDash(leg.sail ? [7, 5] : [1.5, 5]);
        ctx.stroke();
        if (leg.sail) sea = near ? leg.sail : sea;
        else way = true;
      };
      let left = grown * total;
      list.forEach((leg, n) => {
        const t = clamp(left / (size[n] || 1), 0, 1);
        left -= size[n];
        if (t > 0) back ? stroke(leg, 1, 1 - t) : stroke(leg, 0, t);
      });
      for (const leg of own) stroke(leg, 0, grown);
    });
    if (key.way !== way) $(".way", node).hidden = !(key.way = way);
    if (key.sea !== sea) {
      key.sea = sea;
      $(".sea", node).hidden = !sea;
      $(".sea span", node).textContent = `Sailed ${sea}, course not recorded`;
    }
  }

  // ---------- The ink line: one joint for each generation, thick today and thin far back
  let joints = [];
  const across = () => narrow.matches;
  const thick = (n) => 5.4 - (3.4 * (n - 1)) / Math.max(11, count - 1);
  function lay() {
    const long = across() ? rail.clientWidth : rail.clientHeight;
    const edge = across() ? 20 : 36;
    const gap = count > 1 ? Math.min(across() ? 44 : 76, (long - 2 * edge) / (count - 1)) : 0;
    joints = steps.map((s, i) => edge + i * gap);
    for (const x of $$("span", rail)) x.remove();
    if (across()) return;
    steps.forEach((s, i) => {
      const mark = el(html`<span class="joint" data-tip="${curl(bare(s.p.short))}">${s.p.living ? "Living" : yearLabel(s)}</span>`);
      mark.style.top = joints[i] + "px";
      mark.onclick = () => visit(i);
      rail.append(mark);
    });
  }
  const at2 = (n) => (across() ? [n, 12] : [12, n]);
  const run = (a, b) => {
    const list = [];
    for (let n = a; n < b; n += 8) list.push(at2(n));
    return [...list, at2(b)];
  };
  let inked = -1;
  function paintRail(at) {
    const on = clamp(at - 1, 0, count - 1);
    if (Math.abs(on - inked) < 0.002) return;
    inked = on;
    const parts = [];
    for (let i = 0; i < count - 1; i++) {
      const [a, b] = [joints[i], joints[i + 1]];
      const older = back ? steps[i + 1] : steps[i];
      const style = lineStyle(older.p);
      const t = clamp(on - i, 0, 1);
      const tip = a + (b - a) * t;
      if (t < 1) parts.push(html`<path class="ahead" d="M${at2(tip).join(" ")}L${at2(b).join(" ")}"/>`);
      if (!t || tip - a < 1) continue;
      if (style === "dashed") parts.push(html`<path class="lead" d="M${at2(a).join(" ")}L${at2(tip).join(" ")}"/>`);
      else {
        const slim = style === "thin" ? 0.45 : 1;
        const [w0, w1] = [thick(steps[i].n) * slim, thick(steps[i + 1].n) * slim];
        parts.push(html`<path class="${style}" d="${brush(run(a, tip), w0, w0 + (w1 - w0) * t, i + 3, 0.14)}"/>`);
      }
    }
    const here = Math.round(on);
    steps.forEach((s, i) => parts.push(html`<circle class="${i === here ? "here" : i < on + 0.02 ? "met" : ""}" cx="${at2(joints[i])[0]}" cy="${at2(joints[i])[1]}" r="${i === here ? 5 : 3.5}"/>`));
    $("svg", rail).innerHTML = String(html`${parts}`);
  }

  // ---------- Where the reader is
  let tops = []; // where every stop begins, and until where it is read, down the page
  let zone = 0; // the height of the window that is left for the words
  let longest = 0; // how far the page can be scrolled
  let held = null; // the person asked for, as long as the page stays where that put it
  let edgeTop = 0;
  // The height in the window that counts as "here". Near both ends it moves to the edge of the window,
  // so the first and the last have their turn too, and nobody needs empty space around them for it.
  function reading(y) {
    const rise = Math.min(zone * 0.27, longest / 2);
    const fall = Math.min(zone * 0.63, longest / 2);
    if (y < rise) return edgeTop + zone * (0.05 + (0.27 * y) / rise);
    if (y > longest - fall) return edgeTop + zone * (0.32 + (0.63 * (y - longest + fall)) / fall);
    return edgeTop + zone * 0.32;
  }
  function measure() {
    [W, H] = [sight.clientWidth, sight.clientHeight];
    edgeTop = narrow.matches ? scene.getBoundingClientRect().height + parseFloat(getComputedStyle(scene).top) : parseFloat(getComputedStyle(scene).top);
    const bar = narrow.matches ? $(".nav")?.offsetHeight || 0 : 0;
    zone = innerHeight - edgeTop - bar;
    longest = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    // The map sets off while the last lines about someone are read, and arrives with the next one.
    const box = (n) => {
      const r = n.getBoundingClientRect();
      return [r.top + scrollY, r.top + scrollY + r.height * 0.7];
    };
    const list = people.map(box);
    tops = [[0, list[0][0] * 0.6], ...list, box(ending)];
    if (W && H) aim();
    lay();
    inked = -1;
  }
  function wanted() {
    if (held && Math.abs(scrollY - held.y) < 3) return held.i;
    const y = scrollY + reading(clamp(scrollY, 0, longest));
    let i = tops.length - 1;
    while (i > 0 && y < tops[i][0]) i--;
    if (i === tops.length - 1) return i;
    const [from, to] = [tops[i][1], tops[i + 1][0]];
    return i + clamp((y - from) / Math.max(1, to - from), 0, 1);
  }

  let at = -1; // where the picture is: 2.4 is almost halfway from the second person to the third
  let chosen = -1;
  let frame = 0;
  let before = 0;
  let leap = null; // a jump: straight from the view on screen to the one asked for
  function show(now) {
    const next = Math.round(now);
    if (next !== chosen) {
      chosen = next;
      map.update({ marks: marksAt(next), ours }, { keep: true });
      const s = steps[next - 1];
      $(".where", jump).textContent = s ? `Generation ${s.n} of ${count}` : plural(count, "generation");
      people.forEach((n, i) => n.classList.toggle("current", i === next - 1));
      $$(".joint", rail).forEach((n, i) => n.classList.toggle("current", i === next - 1));
    }
    const i = Math.floor(now);
    const [a, b] = [steps[i - 1]?.born, steps[i]?.born];
    const t = now - i;
    const text = t > 0.02 && t < 0.98 && a && b ? String(Math.round(a.year + (b.year - a.year) * ease(t))) : yearLabel(steps[next - 1]);
    if ($(".year", jump).textContent !== text) $(".year", jump).textContent = text;
  }
  function paint(view) {
    const c = screen(view);
    map.camera.moveTo(c, { animate: false });
    draw(at, map.camera.get());
    paintRail(at);
    show(at);
  }
  function tick(now) {
    frame = 0;
    if (ended || !W || !paths.length) return;
    const goal = wanted();
    const dt = before ? Math.min(now - before, 50) : 16;
    before = now;
    if (calm.matches) {
      // Still maps: one picture for each person, changed halfway.
      at = Math.round(goal);
      leap = null;
      return paint(views[at]);
    }
    if (at < 0) at = goal;
    if (!leap && Math.abs(goal - at) > 1.3) leap = { from: seen, at, start: now };
    if (leap) {
      const t = clamp((now - leap.start) / 760, 0, 1);
      const e = 1 - (1 - t) ** 3;
      at = leap.at + (goal - leap.at) * e;
      if (leap.goal !== goal) Object.assign(leap, { goal, way: flight(leap.from, cameraAt(goal)) });
      seen = leap.way(e);
      if (t === 1) leap = null;
    } else {
      at += (goal - at) * (1 - Math.exp(-dt / 70));
      if (Math.abs(goal - at) < 0.0008) at = goal;
      seen = cameraAt(at);
    }
    paint(seen);
    if (leap || at !== goal) kick();
    else before = 0;
  }
  let seen = null;
  const kick = () => (frame ||= requestAnimationFrame(tick));

  let resting = 0;
  function scrolled() {
    kick();
    clearTimeout(resting);
    // Safari allows only so many address changes in a row, so the address waits until the reader rests.
    resting = setTimeout(note, 260);
  }
  function note() {
    if (ended || !node.isConnected) return;
    const s = steps[Math.round(wanted()) - 1];
    const now = s ? String(s.n) : "";
    if ((params.get("at") || "") !== now) setParams({ at: now });
  }
  // i: 0 for the first person on the page
  function visit(i, { focus = true, smooth = true } = {}) {
    const to = clamp(i, 0, count - 1);
    const y = clamp(Math.round(tops[to + 1][0] - edgeTop - (narrow.matches ? 16 : zone * 0.2)), 0, longest);
    const near = Math.abs(to + 1 - wanted()) < 1.6;
    held = { i: to + 1, y };
    scrollTo({ top: y, behavior: smooth && near && !calm.matches ? "smooth" : "instant" });
    scrolled(); // a page that fits the window has nothing to scroll
    if (focus) {
      $("h2", people[to]).focus({ preventScroll: true });
      say(`Generation ${steps[to].n} of ${count}, ${steps[to].p.name}`);
    }
  }
  const byNumber = (n) => steps.findIndex((s) => s.n === n);

  function turn(value) {
    const s = steps[clamp(Math.round(wanted()) - 1, 0, count - 1)];
    const top = Math.round(wanted()) < 1;
    setParams({ from: value === "oldest" ? "oldest" : "", at: top ? "" : s.n });
    page.close({ keep: true });
    node.remove();
    page = build(root, id);
    page.start();
    $(`[data-v="${value}"]`, root)?.focus({ preventScroll: true });
  }
  jump.onclick = () => {
    const now = Math.round(wanted()) - 1;
    menu(jump, steps.map((s, i) => ({ label: curl(bare(s.p.short)), note: s.p.living ? "Living" : yearLabel(s), checked: i === now, act: () => visit(i) })), { label: "Generations" });
  };
  node.addEventListener("click", async (e) => {
    if (e.target.closest("[data-print]")) printPage();
    if (e.target.closest("[data-share]")) (await import("./share.js")).share({ title: `The line to ${curl(bare(end.short))}` });
  });
  const keys = (e) => {
    if (e.target.closest?.("input, textarea, dialog, .pop, .seg, .tabs") || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || document.querySelector("dialog[open]")) return;
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const now = wanted();
    visit((step > 0 ? Math.floor(now + 0.02) + 1 : Math.ceil(now - 0.5) - 1) - 1); // a short card ends just above the line that is read
  };
  document.addEventListener("keydown", keys);
  addEventListener("scroll", scrolled, { passive: true });

  let width = 0;
  const watch = new ResizeObserver(() => {
    if (ended) return;
    // When the text wraps anew, stay with the person who was on screen.
    const i = tops.length ? Math.floor(wanted()) : 0;
    const into = tops.length ? scrollY - tops[i][0] : 0;
    const turned = width && width !== node.clientWidth;
    const asked = held && Math.abs(scrollY - held.y) < 3 && held.i;
    width = node.clientWidth;
    measure();
    if (asked) visit(asked - 1, { focus: false, smooth: false });
    else if (turned && i) scrollTo({ top: tops[i][0] + Math.min(into, 0), behavior: "instant" });
    kick();
  });
  for (const n of [node, sight]) watch.observe(n);
  loadBase()
    .then(async (base) => {
      if (ended) return;
      await Promise.all(line.flatMap((s) => s.states).map((r) => outline(r, base)));
      if (ended) return;
      measure();
      kick();
    })
    .catch(() => (scene.dataset.failed = ""));

  return {
    id,
    back,
    // After the router has put the page at its top
    start() {
      measure();
      const n = +params.get("at");
      const i = byNumber(n);
      if (!saved && i >= 0) visit(i, { focus: false, smooth: false });
      at = -1;
      tick(performance.now());
    },
    go: () => requestAnimationFrame(() => byNumber(+params.get("at")) >= 0 && visit(byNumber(+params.get("at")), { focus: false, smooth: false })),
    close() {
      ended = true;
      cancelAnimationFrame(frame);
      clearTimeout(resting);
      watch.disconnect();
      map.end();
      document.removeEventListener("keydown", keys);
      removeEventListener("scroll", scrolled);
      page = null;
    },
  };
}

async function open(root, [id], saved) {
  const p = P[id];
  if (!p) return void root.append(el(html`<div class="page">${empty("We can’t find that person", "There may be a typo in the address, or the tree has changed since.", html`<div class="buttons"><a class="btn primary" href="#family">Open the tree</a><a class="btn" href="#people">See everyone</a></div>`)}</div>`));
  // Everything is measured once, so the page waits for the records and the outlines instead of growing under the reader.
  const [, base] = await Promise.all([loadResearch().catch(console.warn), loadBase().catch(() => null), loadTexts().catch(console.warn)]);
  if (parse()[0] !== "line" || parse()[1] !== id) return;
  if (base && !regions)
    regions = new Map([...base.states.map((s) => [s.name, "United States"]), ...stops.filter((s) => s.mapped && s.state && s.country !== "United States").map((s) => [s.state, s.country]), ...Object.entries(OUTSIDE)].sort((a, b) => b[0].length - a[0].length));
  page = build(root, +id, saved);
  requestAnimationFrame(() => page?.start());
}

export default {
  section: "family",
  passing: true, // “Tree” in the menu opens the tree, not the line that was read last
  layout: "page",
  title: ([id]) => (P[id] ? `The line to ${curl(bare(P[id].short))}` : "Not found"),
  open,
  // The same line at another person: move there. Anything else is drawn afresh.
  update([id]) {
    if (!page || page.id !== +id || page.back !== (params.get("from") !== "oldest")) return false;
    page.go();
    return true;
  },
  leave: () => ({ read: true }),
  close() {
    page?.close();
    // Which person was on screen means nothing to the tree.
    if (["family", "branch"].includes(parse()[0]) && (params.has("at") || params.has("from"))) setParams({ at: "", from: "" });
  },
};
