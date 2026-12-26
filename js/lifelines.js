// One life drawn among the lives it touched: parents above and below, the marriages and the children in the tree between them,
// all on one ruler of years. Everything it shows is also written out on the page, so it is a picture, not a control.
import { $, $$, clamp, el, html, touch } from "./dom.js";
import { P, doubt, familyOf, isMale, lineStyle } from "./model.js";
import { bend, brush, level } from "./brush.js";
import { curl } from "./names.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// "20 Jun 1860" sits halfway through its year.
export const moment = (year, date = "") => {
  const m = String(date).match(/\b([A-Z][a-z]{2})[a-z]* (?:\d{1,2}, )?(\d{4})/);
  const month = m && +m[2] === year ? MONTHS.indexOf(m[1]) : -1;
  return month < 0 ? year : year + (month + 0.5) / 12;
};
// Records that only a living person leaves. A will or a burial says nothing about how long someone lived.
const ALIVE = ["Baptism", "Census", "Residence", "Marriage", "Migration", "Military"];
export function span(p) {
  if (p.living) return null;
  const { birth, death } = p;
  const says = (v, words) => new RegExp(`^(?:${words})\\b`, "i").test(v.date);
  const born = birth.year && !says(birth, "after|before") ? moment(birth.year, birth.date) : 0;
  const died = death.year && !says(death, "after|before") ? moment(death.year, death.date) : 0;
  const seen = [
    // Born before 1800 is at least here by 1800.
    says(birth, "before|bef") && birth.year,
    ...p.person.stops.filter((s) => s.types.some((t) => ALIVE.includes(t))).map((s) => s.year),
    // "c. 1797–after 1850" and "fl. 1822–1860" hold years that the dates themselves may not.
    ...(String(p.years).replace(/(before|bef\.?) (c\. )?(\d{1,2} )?([A-Z][a-z]+\.? )?(\d{1,2}, )?\d{4}/gi, "").match(/\b\d{4}\b/g) || []).map(Number),
  ].filter((y) => y && y >= Math.floor(born) && (!died || y <= died + 1));
  const known = [born, died, ...seen].filter(Boolean);
  if (!known.length) return null;
  return { from: born || Math.min(...known), to: died || Math.max(...known), openFrom: !born, openTo: !died };
}

const STROKE = { solid: "", thin: "thin", dashed: "dashed" };
/* events: { at, text, first } in order; first means the label is kept when there is no room for all */
export function lifeChart(p, events) {
  const me = span(p);
  if (!me) return null;
  const rows = [];
  const add = (q, kind, side, extra) => {
    const s = q && !q.living && span(q);
    if (s && !rows.some((r) => r.q.person === q.person)) rows.push({ q, s, kind, side, ...extra });
  };
  const partners = [...new Set(p.person.unions.map((u) => P[u.partner]).filter(Boolean))];
  add(P[2 * p.id], "parent", "up");
  rows.push({ q: p, s: me, kind: "self", side: "up" });
  for (const id of p.person.ids.filter((k) => k > 1)) {
    add(P[id >> 1], "child", "up", { by: id });
    add(P[id ^ 1], "partner", "down", { child: P[id >> 1] });
  }
  for (const q of partners) add(q, "partner", "down");
  add(P[2 * p.id + 1], "parent", "down");
  if (rows.length < 2 && me.to - me.from < 1) return null;

  // Rows whose names hang below their line need the room underneath, the others above.
  let y = 40;
  rows.forEach((r, i) => {
    const before = rows[i - 1];
    if (before) y += r.kind === "self" ? 62 : r.side === "up" ? (before.side === "down" ? 64 : 54) : before.side === "down" ? 34 : 44;
    r.y = y;
  });
  const height = y + (rows.at(-1).side === "down" ? 66 : 48);
  const low = Math.min(...rows.map((r) => r.s.from));
  const high = Math.max(...rows.map((r) => r.s.to));
  const box = el(html`<div class="lifechart ${["f1", "f2", "f3", "f4"][(familyOf(p.id) - 1) % 4] || ""}" style="height:${height}px" aria-hidden="true"><svg height="${height}"></svg></div>`);

  const draw = () => {
    const width = box.clientWidth;
    if (!width) return;
    const small = width < 560;
    const edge = small ? 16 : 26;
    const from = low - 6;
    const per = (width - 2 * edge) / Math.max(high + 4 - from, 40);
    const X = (year) => edge + (year - from) * per;
    const self = rows.find((r) => r.kind === "self");
    const ink = [];
    const line = (r, w) => {
      const [a, b] = [X(r.s.from), Math.max(X(r.s.to), X(r.s.from) + 3)];
      const style = r.kind === "self" ? "solid" : r.kind === "child" ? lineStyle(P[r.by]) : r.kind === "parent" ? lineStyle(r.q) : "solid";
      r.style = STROKE[style];
      ink.push(style === "dashed" ? html`<path class="dashed" d="M${a.toFixed(1)} ${r.y}H${b.toFixed(1)}"/>` : html`<path class="${r.style}" d="${brush(level(a, b, r.y), w, w * 0.9, r.q.id % 17)}"/>`);
      // An end nobody knows: short strokes that stop.
      if (r.s.openFrom) ink.push(html`<path class="open" d="M${(a - 3).toFixed(1)} ${r.y}h-${Math.min(18, a - 6).toFixed(1)}"/>`);
      if (r.s.openTo) ink.push(html`<path class="open" d="M${(b + 3).toFixed(1)} ${r.y}h${Math.max(0, Math.min(18, width - b - 6)).toFixed(1)}"/>`);
    };
    const join = (r, to, style) => {
      const x1 = X(to.s.from);
      const x0 = clamp(x1 - 26, X(r.s.from), Math.max(X(r.s.from), X(r.s.to)));
      const points = x0 < x1 - 4 ? bend([x0, r.y], [x1, to.y]) : [[x1, r.y], [x1, to.y]];
      ink.push(style === "dashed" ? html`<path class="dashed" d="M${points.map((q) => q.map((n) => n.toFixed(1)).join(" ")).join("L")}"/>` : html`<path class="${STROKE[style]}" d="${brush(points, 1.7, 1.7, r.q.id % 13)}"/>`);
    };
    for (const r of rows) line(r, r.kind === "self" ? 4.4 : 1.9);
    for (const r of rows) {
      if (r.kind === "parent") join(r, self, lineStyle(r.q));
      if (r.kind === "child") join(self, r, lineStyle(P[r.by]));
      if (r.child) {
        const child = rows.find((x) => x.kind === "child" && x.q.person === r.child.person);
        if (child) join(r, child, lineStyle(r.q));
      }
    }
    const step = [10, 20, 25, 50, 100, 200].find((s) => s * per >= (small ? 60 : 76)) || 500;
    const ticks = [];
    for (let t = Math.ceil(from / (step / 5)) * (step / 5); X(t) <= width - 8; t += step / 5) ticks.push(t);
    const big = ticks.filter((t) => t % step === 0 && X(t) > 18 && X(t) < width - 18);
    $("svg", box).setAttribute("width", width);
    $("svg", box).innerHTML = String(
      html`<g class="ink">${ink}</g><g class="ruler">${ticks.map((t) => html`<path d="M${X(t).toFixed(1)} ${height - (big.includes(t) ? 30 : 27)}v${big.includes(t) ? 9 : 5}"/>`)}</g>`,
    );
    for (const x of $$(".word, .at", box)) x.remove();
    for (const t of big) box.append(el(html`<span class="at year" style="left:${X(t).toFixed(1)}px;top:${height - 20}px">${t}</span>`));
    // Names: at the start of their own line, pushed back in when they would run off the edge.
    for (const r of rows) {
      if (r === self) continue;
      const text = html`<span class="name">${curl(r.q.short)}</span>${!small && html` <span class="years">${[r.q.years, doubt(r.q).toLowerCase()].filter(Boolean).join(", ")}</span>`}`;
      // A finger needs more room than these lines have. The same people are rows below the drawing.
      const word = el(touch.matches ? html`<span class="word">${text}</span>` : html`<a class="word" href="#person/${r.q.id}" tabindex="-1">${text}</a>`);
      box.append(word);
      word.style.top = (r.side === "up" ? r.y - 27 : r.y + 4) + "px";
      word.style.left = clamp(X(r.s.from) + 2, 8, Math.max(8, width - 8 - word.offsetWidth)) + "px";
    }
    // Moments of this life: as many as there is room for, birth and death before the rest.
    const taken = [];
    const put = (e) => {
      const x = clamp(X(e.at), X(me.from), X(me.to));
      const word = el(html`<span class="at moment" style="top:${self.y - 31}px">${e.text}</span>`);
      box.append(word);
      const w = word.offsetWidth;
      // Over its dot, or leaning to either side when a neighbour is in the way
      const left = (e.first === "birth" ? [x - 6] : [x - w / 2, x - 6, x - w + 6])
        .map((l) => clamp(l, 8, width - w - 8))
        .find((l) => !taken.some(([a, b]) => l < b + 12 && l + w > a - 12));
      if (left == null) return word.remove();
      taken.push([left, left + w]);
      word.style.left = left + "px";
      box.append(el(html`<i class="at dot" style="left:${x.toFixed(1)}px;top:${self.y}px"></i>`));
    };
    if (small && events.length) {
      const word = el(html`<span class="at moment" style="top:${self.y - 31}px">${p.years}</span>`);
      box.append(word);
      word.style.left = clamp(X(me.from) + 2, 8, Math.max(8, width - 8 - word.offsetWidth)) + "px";
    } else for (const e of [...events].sort((a, b) => !!b.first - !!a.first)) put(e);
  };
  let was = 0;
  const watch = new ResizeObserver(() => {
    if (!box.isConnected) return watch.disconnect();
    if (box.clientWidth !== was) {
      was = box.clientWidth;
      draw();
    }
  });
  watch.observe(box);
  box.draw = draw;
  return box;
}
