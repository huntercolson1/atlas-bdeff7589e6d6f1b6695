// The tree on paper, set like a printed pedigree: numbered charts at one readable size. A chart holds as many generations as fit,
// and a person whose line goes on carries the number of the chart that continues it. Small charts share a sheet.
import { $, $$, el, html } from "./dom.js";
import { P, genOf, isAbove, lineTo, parentsOf } from "./model.js";
import { curl } from "./names.js";
import { createChart } from "./tree-chart.js";
import { createFan } from "./tree-fan.js";
import { createLives } from "./tree-lives.js";
import { familyClass } from "./ui.js";

// A sideways sheet that fits letter and A4 alike, in CSS pixels. css/print.css gives the sheet, its head, title row and foot these sizes.
export const SHEET = { w: 968, h: 712 };
const ROOM = 612; // for drawings, between head and foot
const TITLE = 32; // less when the sheet has a title row
const SCALE = 0.8; // names at 9 points, dates at 8
const LEAST = 0.95; // a chart may shrink this much before it gives up a generation,
const LEAST_WHOLE = 0.9; // and this much when that spares the last few a chart of their own
const [PAD, HEADING, GAP] = [10, 24, 16]; // inside a chart that continues another one: around it, above it; and between two charts
const HALF = (SHEET.w - GAP) / 2;

const pen = document.createElement("canvas").getContext("2d");
const wide = (text) => ((pen.font = '500 14px "STIX Two Text"'), pen.measureText(text).width);
const paper = (ctx, more) => ({ ...ctx, paper: true, drawn: null, hold() {}, opened() {}, pick() {}, ...more });
const titled = (sheet, key) => (sheet.title || key ? TITLE : 0);

/* whole: every generation; otherwise what is open on the screen */
export function paperTree(ctx, { open, whole, title, sub, key }) {
  const root = ctx.base();
  const goesOn = (id) => parentsOf(id).length > 0 && (whole || open.has(id));
  const chosen = ctx.selected();
  // One chart from a person: the most generations that still print at full size.
  const draw = (base, first) => {
    const height = (first ? ROOM - TITLE : ROOM - HEADING - 2 * PAD) / SCALE;
    const width = (first ? SHEET.w : SHEET.w - 2 * PAD) / SCALE;
    let best = null;
    for (let levels = 12; levels >= 0; levels--) {
      const within = [];
      const walk = (id, d) => {
        within.push(id);
        if (d < levels && goesOn(id)) for (const k of parentsOf(id)) walk(k, d + 1);
      };
      walk(base, 0);
      const deepest = Math.max(...within.map((id) => genOf(id) - genOf(base)));
      if (deepest < levels) continue; // the same chart as with one generation less
      const ends = within.filter((id) => !parentsOf(id).some((k) => within.includes(k))).length;
      const last = (chosen ? lineTo(chosen) : []).find((id) => within.includes(id)) || 0;
      const chart = createChart(
        paper(ctx, { base: () => base, selected: () => (last === base && base !== chosen ? 0 : last), other: () => (within.includes(ctx.other()) ? ctx.other() : 0), depth: () => Math.max(1, levels), size: () => ({ w: width, h: first ? height : Math.max(4, ends) * 51 + 24 }) }),
      );
      chart.restore(within.filter((id) => goesOn(id) && within.includes(parentsOf(id)[0])));
      chart.update({ animate: false });
      const b = chart.box();
      const right = base === 1 ? b.right : Math.max(...within.map((id) => { const n = chart.place(id); return n.x + n.w + (parentsOf(id).length && !within.includes(parentsOf(id)[0]) ? 64 : 4); }));
      // A long name breaks onto a second line and then stands higher than the chart allows for.
      const high = (id) => { const n = chart.place(id); return n.y - 6 - 18 * Math.ceil((wide(curl(P[id].short)) * 15) / 14 / n.w); };
      const box = [-2, Math.min(b.top, ...within.map(high)), right, b.bottom];
      const k = Math.min(SCALE, (width * SCALE) / (box[2] - box[0]), (height * SCALE) / (box[3] - box[1]));
      best = { base, chart, box, within, k };
      const complete = !within.some((id) => goesOn(id) && !within.includes(parentsOf(id)[0]));
      if (k >= SCALE * (complete ? LEAST_WHOLE : LEAST) || levels < 2) break;
    }
    return best;
  };

  const charts = [];
  // A line is followed to its end before the next one begins, so families stay together and the numbers run on.
  const follow = (base, from) => {
    const chart = Object.assign(draw(base, !from), { from });
    charts.push(chart);
    for (const id of chart.within) if (goesOn(id) && !chart.within.includes(parentsOf(id)[0])) follow(id, chart);
  };
  follow(root, null);

  // Each chart goes to the first sheet with room, in one of two columns or across both. It comes after the chart it continues,
  // unless a free place further forward saves a sheet.
  const tint = root === 1 && ctx.color() === "family";
  const pack = (after) => {
    const sheets = [];
    charts.forEach((chart) => {
      const { box, k, from, base } = chart;
      const pad = from ? PAD : 0;
      const h = (box[3] - box[1]) * k + (from ? HEADING + 2 * pad : 0);
      const half = from && (box[2] - box[0]) * k + 2 * pad <= HALF;
      // A long name in a narrow chart gives way to its shorter form.
      chart.name = curl(P[base].name);
      if (half && wide(chart.name) > HALF - 2 * pad - 130) chart.name = curl(P[base].short);
      let spot = null;
      for (const sheet of sheets.slice(after ? Math.max(0, sheets.indexOf(from?.sheet)) : 0)) {
        const [a, b] = sheet.used;
        const y = half ? Math.min(a, b) : Math.max(a, b);
        if (y + h <= ROOM - titled(sheet, key)) {
          spot = { sheet, y, column: half ? (a <= b ? 0 : 1) : -1 };
          break;
        }
      }
      if (!spot) {
        const sheet = { title: from ? "" : title, sub: from ? "" : sub, figures: [], used: [0, 0] };
        sheets.push(sheet);
        spot = { sheet, y: 0, column: half ? 0 : -1 };
      }
      const { sheet, y, column } = spot;
      chart.sheet = sheet;
      sheet.used = sheet.used.map((u, i) => (column < 0 || column === i ? y + h + GAP : u));
      sheet.figures.push({ figure: chart.chart.node, box, k, x: column > 0 ? HALF + GAP : 0, y, w: half ? HALF : SHEET.w, h, pad, tint: from && tint ? familyClass(base) : "", chart });
    });
    return sheets;
  };
  const loose = pack(false);
  const strict = pack(true);
  const sheets = loose.length < strict.length ? loose : strict;

  // Numbered in the order they are read, so that a number is found by leafing forward.
  let number = 0;
  for (const { figures } of sheets) for (const f of figures) f.chart.number = ++number;
  for (const { figures } of sheets)
    for (const f of figures) if (f.chart.from) f.heading = { number: f.chart.number, name: f.chart.name, note: `from chart ${f.chart.from.number}` };
  if (charts.length > 1) sheets[0].number = 1;
  const numberOf = new Map(charts.filter((c) => c.from).map((c) => [c.base, c.number]));
  let hidden = false;
  for (const { chart, base } of charts)
    for (const more of $$(".more", chart.node)) {
      const id = +more.dataset.open;
      if (id !== base && numberOf.has(id)) {
        more.textContent = `Chart ${numberOf.get(id)}`;
        more.classList.add("goes-on");
      } else if (more.classList.contains("less")) more.remove();
      else hidden = true;
    }
  const styles = new Set(charts.flatMap((c) => $$(".strokes .s", c.chart.node).filter((s) => s.getAttribute("d")).map((s) => s.getAttribute("class"))));
  const note = [
    charts.length > 1 && "“Chart 2” beside a name is the chart where that line goes on.",
    hidden && "“+8” counts earlier ancestors who are not printed here.",
    (styles.has("s probable") || styles.has("s lead")) && `Thick lines are confirmed or highly probable${styles.has("s probable") ? ", thin grey lines probable" : ""}${styles.has("s lead") ? ", dashed lines speculative or unresolved" : ""}.`,
  ].filter(Boolean).join(" ");
  for (const s of sheets) s.note = note;
  return sheets;
}

export function paperFan(ctx, { title, sub }) {
  const fan = createFan(paper(ctx, { size: () => ({ w: SHEET.w, h: ROOM - TITLE }) }));
  fan.update({ animate: false });
  const b = fan.box();
  const box = [b.left - 4, b.top - 4, b.right + 4, b.bottom + 2];
  const k = Math.min(1, SHEET.w / (box[2] - box[0]), (ROOM - TITLE) / (box[3] - box[1]));
  const w = (box[2] - box[0]) * k;
  const note = $(".beyond", fan.node) ? "A number outside the fan counts earlier ancestors who are not printed here." : "";
  return [{ title, sub, note, figures: [{ figure: fan.node, box, k, x: (SHEET.w - w) / 2, y: 0, w, h: (box[3] - box[1]) * k, pad: 0 }] }];
}

// The timeline. Heights in pixels, the same as in css/print.css; --press sets the rows closer when that saves a sheet.
const [ROW, HEAD, RULER, LIVING, BETWEEN] = [17, 24, 22, 20, 8];
export function paperLives(ctx, { wide: opened, led, title, sub }) {
  const lives = createLives(paper(ctx, { size: () => ({ w: SHEET.w, h: 0 }) }));
  for (const f of opened) lives.wide.add(f);
  lives.lead(led);
  lives.update();
  const groups = $$(".group:not([hidden])", lives.node).map((group) => {
    const rows = $$(".life", group);
    let line = Infinity;
    const lines = group.classList.contains("now-living") && rows.reduce((n, r) => ((line += $(".label", r).textContent.length * 6.2 + 24) > SHEET.w - 24 ? ((line = 0), n + 1) : n), 0);
    return { group, rows, living: lines * LIVING, name: (!lines && $("h2", group)?.textContent) || "" };
  });
  // Fill pages up to a height. A family stays whole unless it is taller than a page.
  const share = (room, press) => {
    const [row, head] = [ROW * press, HEAD * press];
    const pages = [{ parts: [], left: room, h: RULER }];
    for (const g of groups) {
      for (let at = 0; at < g.rows.length; ) {
        let page = pages.at(-1);
        const rows = g.rows.length - at;
        const need = g.living || head + rows * row;
        if (need > page.left && page.parts.length && !(need > room && page.left > head + 6 * row)) pages.push((page = { parts: [], left: room, h: RULER }));
        let n = g.living ? rows : Math.max(1, Math.min(rows, Math.floor((page.left - head) / row)));
        if (rows - n > 0 && rows - n < 4) n = Math.max(1, rows - 4); // never a row or two alone on the next page
        page.parts.push({ g, at, n });
        const used = (g.living || head + n * row) + BETWEEN;
        page.left -= used;
        page.h += used;
        at += n;
      }
    }
    return pages;
  };
  const room = ROOM - TITLE - RULER;
  const press = [1, 0.95, 0.9, 0.87].find((p) => share(room, p).length === 1) || 1;
  let pages = share(room, press);
  // The same number of pages, filled as evenly as they can be
  for (let r = room - 10; pages.length > 1 && r > room / 3; r -= 10) {
    const even = share(r, press);
    if (even.length > pages.length) break;
    pages = even;
  }
  const note = $("i.from, i.till", lives.node) ? "A line that fades has no recorded beginning or end." : "";
  return pages.map(({ parts, h }) => {
    const node = lives.node.cloneNode(false);
    const holder = el(html`<div class="groups"></div>`);
    holder.style.cssText = $(".groups", lives.node).style.cssText;
    let first = "";
    for (const { g, at, n } of parts) {
      // The living stand above the years, as on the screen.
      if (g.living) {
        first = g.group.cloneNode(true);
        continue;
      }
      const part = g.group.cloneNode(false);
      if (g.name) part.append(el(html`<header><h2 class="name">${g.name}${at > 0 && html`<small>, continued</small>`}</h2></header>`));
      const list = el(html`<ul></ul>`);
      list.append(...g.rows.slice(at, at + n));
      part.append(list);
      holder.append(part);
    }
    node.append(first, $(".ruler", lives.node).cloneNode(true), holder);
    node.style.setProperty("--press", press);
    return { title, sub, note, figures: [{ figure: node, box: [0, 0], k: 1, x: 0, y: 0, w: SHEET.w, h: h - BETWEEN, pad: 0 }] }; // nothing follows the last family
  });
}
