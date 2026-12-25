// The fan: one ring for each generation, one wedge for each ancestor the research has found. Nothing is drawn for a gap.
import { $, clamp, el, html } from "./dom.js";
import { P, childOf, datesOf, doubt, genOf, isAbove, lineStyle, lineTo, parentsOf } from "./model.js";
import { curl, plural } from "./names.js";
import { countAbove, matchText } from "./tree-chart.js";
import { familyClass, sideways, upright } from "./ui.js";

const SPREAD = Math.PI; // half a circle
const pen = document.createElement("canvas").getContext("2d");
const wide = (text, size) => {
  pen.font = `500 ${size}px "STIX Two Text"`;
  return pen.measureText(text).width;
};

export function createFan(ctx) {
  const node = el(html`<div class="fan"><svg role="group" aria-label="Family fan"></svg></div>`);
  const svg = $("svg", node);
  let places = new Map();
  let outer = 0;
  let reach = 0; // rings drawn beyond what was asked for, up to the first people a filter finds
  // A phone is tall, so there the fan opens to the right. That makes it twice as large as one that opens upward.
  // On its side it is low: a small fan that opens upward, with names that can still be read.
  const small = !ctx.paper && upright.matches;
  const low = !ctx.paper && sideways.matches;
  let INNER = low ? 44 : small ? 56 : 92;
  const START = INNER;
  let thin = 1; // on a phone the rings may be somewhat thinner, so that the whole fan fits above the tools
  // Rings where names follow the curve are thinner than rings where names stand on end.
  const ring = (d) => (low ? [0, 64, 80, 104][d] || 104 : small ? ([0, 68, 84, 96][d] || 140) * (d < 4 ? thin : 1) : d <= 2 ? 92 : d === 3 ? 124 : 140);
  const edge = (d) => {
    let r = INNER;
    for (let i = 1; i < d; i++) r += ring(i);
    return r;
  };
  const point = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
  const n1 = (x) => x.toFixed(2);
  const wedge = (r0, r1, a0, a1) => {
    const big = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = point(r1, a0);
    const [x1, y1] = point(r1, a1);
    const [x2, y2] = point(r0, a1);
    const [x3, y3] = point(r0, a0);
    return `M${n1(x0)} ${n1(y0)}A${n1(r1)} ${n1(r1)} 0 ${big} 1 ${n1(x1)} ${n1(y1)}L${n1(x2)} ${n1(y2)}A${n1(r0)} ${n1(r0)} 0 ${big} 0 ${n1(x3)} ${n1(y3)}Z`;
  };
  // Break a name into as few lines as fit; shrink a little before giving up on the full name.
  function fitName(text, room, lines, sizes) {
    const words = text.split(" ");
    for (const size of sizes) {
      const out = [""];
      for (const w of words) {
        const next = out.at(-1) ? out.at(-1) + " " + w : w;
        if (wide(next, size) <= room || !out.at(-1)) out[out.length - 1] = next;
        else out.push(w);
      }
      if (out.length <= lines && out.every((l) => wide(l, size) <= room)) return { size, lines: out };
    }
    // First name and surname; “Sr.” or “III” is not a surname
    const short = words.length > 2 ? `${words[0]} ${words.findLast((w, i) => i && !/^(Sr|Jr)\.?$|^[IVX]+$/.test(w)) || words.at(-1)}`.replace(/,$/, "") : text;
    if (short !== text) return fitName(short, room, lines, sizes);
    return { size: sizes.at(-1), lines: words.length <= lines ? words : [text] };
  }

  function update() {
    layRings();
    ctx.drawn?.();
  }
  function layRings() {
    thin = 1;
    draw();
    if (!small || ctx.depth() > 3) return;
    const { w, h } = ctx.size();
    const fits = () => 2 * outer * Math.min(1, (w - 16) / (INNER + outer)) <= h - 16;
    while (!fits() && thin > 0.72) {
      thin -= 0.04;
      draw();
    }
    if (fits()) return;
    thin = 1;
    draw();
  }
  function draw() {
    const base = ctx.base();
    const chosen = ctx.selected();
    const line = new Set([...lineTo(chosen || 0), ...lineTo(ctx.other() || 0)]);
    const above = (id) => (id && isAbove(id, base) ? genOf(id) - genOf(base) : 0);
    // As many rings as asked for, and always the ring of whoever is chosen.
    const asked = Math.max(ctx.paper ? 3 : 2, ctx.depth() + (small || low ? 0 : 1));
    const most = ctx.paper ? Math.min(asked, 7) : Math.max(asked, reach, above(chosen), above(ctx.other()));
    const only = !ctx.paper && ctx.filtered(); // the numbers count matches
    // Everyone gets half of their child’s arc, unless the names of one side need more than that. The gaps in the research make room.
    // Enough for a name, the years and how sure we are, as long as there is room for that; at the least for one line.
    const needs = new Map();
    let wish = 0;
    const need = (id) => {
      const d = genOf(id) - genOf(base);
      const own = d ? wish / (edge(d) + ring(d) / 2) : 0;
      const sum = d < most ? parentsOf(id).reduce((n, k) => n + need(k), 0) : 0;
      needs.set(id, Math.max(own, sum));
      return needs.get(id);
    };
    INNER = START;
    for (wish of [75, 57, 38, 19]) if (need(base) <= SPREAD) break;
    while (need(base) > SPREAD && INNER < START * 30) INNER += 20;
    const circles = []; // the +N already placed
    places = new Map();
    outer = INNER;
    let wedges = "";
    let labels = "";
    let hot = "";
    const show = (id, a0, a1) => {
      const p = P[id];
      const d = genOf(id) - genOf(base);
      const mid = (a0 + a1) / 2;
      const r0 = d ? edge(d) : 0;
      const r1 = d ? r0 + ring(d) : INNER - 2;
      const more = d === most ? countAbove(id) : 0;
      outer = Math.max(outer, r1);
      const rMid = (r0 + r1) / 2;
      const [cx, cy] = d ? point(rMid, mid) : [0, 0];
      places.set(id, { x: cx, y: cy, w: 0, d });
      const tint = ctx.color() === "family" ? familyClass(id) : "k" + (ctx.tint(p) || 0);
      const cls = `${tint} ${lineStyle(p)} ${line.has(id) ? "on" : ""} ${id === chosen ? "chosen" : ""} ${ctx.passes(p) ? "" : "dim"}`;
      const shape = d ? wedge(r0, r1, a0, a1) : `M${-r1} 0A${r1} ${r1} 0 1 1 ${r1} 0A${r1} ${r1} 0 1 1 ${-r1} 0Z`;
      wedges += html`<path class="wedge ${cls}" d="${shape}"/>`;
      if (line.has(id) && chosen) hot += html`<path d="${shape}"/>`;
      const dates = ctx.show.dates ? datesOf(p) : doubt(p).toLowerCase();
      const arc = (a1 - a0) * rMid;
      const label = html`${curl(p.name)}, ${datesOf(p)}`;
      let beyond = ""; // the number on the rim is a button of its own, beside the person
      let inner = "";
      if (!d) {
        const t = fitName(curl(p.short), INNER * 1.6, 2, low ? [15, 14, 13] : [17, 15, 13]);
        inner = html`${t.lines.map((l, i) => html`<text class="n" font-size="${t.size}" x="0" y="${(small || low ? 4 : -INNER * 0.28) + i * (t.size + 3) - (t.lines.length - 1) * (t.size / 2)}">${l}</text>`)}`;
      } else {
        // The name follows the curve, or stands on end where that is roomier (on a phone, where that is more level).
        const along = low ? d < 4 : small ? Math.abs(mid) > 0.75 && arc > 90 : arc > 118;
        const room = along ? arc - 20 : r1 - r0 - 16;
        const cross = along ? r1 - r0 : arc;
        const withDates = dates && cross >= 50;
        // How sure we are stands under the years where one line is too short for both.
        const sure = doubt(p).toLowerCase();
        const split = withDates && sure && p.years && ctx.show.dates && wide(dates, 13) * 0.94 > room;
        const third = split && cross >= 56;
        const rows = Math.max(1, Math.floor((cross - (third ? 38 : withDates ? 18 : 4)) / 17));
        const t = fitName(curl(p.short), room, Math.min(rows, along ? 3 : 2), d < 3 ? [16, 15, 14] : small || low ? [15, 14, 13] : [15, 14]);
        let high = t.lines.length * (t.size + 3) + (withDates ? 17 : 0);
        if (third) high += 17;
        const lines = [...t.lines.map((l) => ["n", t.size, l]), ...(third ? [["y", 13, p.years], ["y", 13, sure]] : withDates ? [["y", 13, split ? p.years : dates]] : [])];
        let at = -high / 2;
        // Turned so that nobody has to read upside down.
        const turn = along ? (mid * 180) / Math.PI + (Math.sin(mid) > 0.01 ? -90 : 90) : (mid * 180) / Math.PI + (Math.cos(mid) < 0 ? 180 : 0);
        inner = html`<g transform="translate(${n1(cx)} ${n1(cy)}) rotate(${n1(turn)})">${lines.map(([c, size, l]) => {
          const h = c === "n" ? size + 3 : 17;
          at += h;
          return html`<text class="${c}" font-size="${size}" y="${n1(at - h * 0.24)}">${l}</text>`;
        })}</g>`;
        if (more) {
          // Next to each other on the rim, or further out where they would touch.
          let r = r1 + 20;
          let at = point(r, mid);
          while (circles.some(([x, y]) => Math.hypot(x - at[0], y - at[1]) < 38)) at = point((r += 6), mid);
          circles.push(at);
          outer = Math.max(outer, r + 20);
          const [mx, my] = at;
          const found = only ? countAbove(id, ctx.passes) : 0;
          beyond = html`<g class="beyond ${only ? (found ? "hits" : "none") : ""}" data-open="${id}" role="button" tabindex="-1" aria-label="${only ? `${matchText(found, more)} of ${p.first}. Show them` : `Show ${plural(more, "earlier ancestor")} of ${p.first}`}" ${only && html`data-tip="${matchText(found, more)}"`}><circle cx="${n1(mx)}" cy="${n1(my)}" r="17"/><circle class="reach" cx="${n1(mx)}" cy="${n1(my)}" r="24"/><text class="y" font-size="13" x="${n1(mx)}" y="${n1(my + 4.5)}">${only ? found : "+" + more}</text></g>`;
        }
      }
      labels += html`<g class="cell ${cls}" data-id="${id}" role="button" tabindex="${id === (chosen || base) ? 0 : -1}" aria-label="${label}" aria-pressed="${String(id === chosen)}"><path class="zone" d="${shape}"/>${inner}</g>${beyond}`;
      if (d === most) return;
      const [father, mother] = [0, 1].map((i) => needs.get(id * 2 + i) || 0);
      const half = clamp((a1 - a0) / 2, father, Math.max(father, a1 - a0 - mother));
      for (const k of parentsOf(id)) show(k, k % 2 ? a0 + half : a0, k % 2 ? a1 : a0 + half);
    };
    const middle = small ? 0 : -Math.PI / 2;
    show(base, middle - SPREAD / 2, middle + SPREAD / 2);
    const w = outer + 8;
    const near = INNER + 8;
    const [left, across, high] = small ? [-near, near + w, 2 * w] : [-w, 2 * w, w + near];
    svg.setAttribute("viewBox", `${left} ${-w} ${across} ${high}`);
    svg.setAttribute("width", across);
    svg.setAttribute("height", high);
    svg.style.cssText = `position:absolute;left:${left}px;top:${-w}px`;
    const focused = svg.contains(document.activeElement) && document.activeElement.closest(".cell")?.dataset.id;
    svg.innerHTML = wedges + `<g class="hot">${hot}</g>` + labels;
    svg.classList.toggle("quiet", !!chosen);
    if (focused) $(`.cell[data-id="${focused}"]`, svg)?.focus({ preventScroll: true });
  }
  svg.addEventListener("click", (e) => {
    const far = e.target.closest("[data-open]");
    if (far) return ctx.startAt(+far.dataset.open);
    const id = +e.target.closest("[data-id]")?.dataset.id;
    if (id) ctx.pick(id);
  });
  svg.addEventListener("keydown", (e) => {
    const far = e.target.closest("[data-open]");
    if (far) {
      if (!["Enter", " ", "ArrowDown", "Escape"].includes(e.key)) return;
      e.preventDefault();
      if (e.key === "Enter" || e.key === " ") return ctx.startAt(+far.dataset.open);
      return $(`.cell[data-id="${far.dataset.open}"]`, svg)?.focus();
    }
    const id = +e.target.closest("[data-id]")?.dataset.id;
    if (!id) return;
    if (e.key === "ArrowUp" && !parentsOf(id).some((k) => places.has(k))) {
      const further = $(`[data-open="${id}"]`, svg);
      if (further) (e.preventDefault(), further.focus());
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      return ctx.pick(id);
    }
    const near = (step) => {
      const d = genOf(id);
      for (let k = id + step; genOf(k) === d; k += step) if (places.has(k)) return k;
      return 0;
    };
    const next = { ArrowUp: parentsOf(id).find((k) => places.has(k)), ArrowDown: places.has(childOf(id)) && childOf(id), ArrowLeft: near(-1), ArrowRight: near(1) }[e.key];
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    if (!next) return;
    const b = $(`.cell[data-id="${next}"]`, svg);
    e.target.closest(".cell").setAttribute("tabindex", -1);
    b.setAttribute("tabindex", 0);
    b.focus();
    ctx.reveal(next);
  });
  return {
    node,
    update,
    plan: update,
    lead(ids) {
      reach = Math.min(...ids.map(genOf)) - genOf(ctx.base());
    },
    get open() {
      return [reach];
    },
    restore([rings = 0]) {
      reach = rings;
    },
    drawn: () => [...places.keys()],
    place: (id) => places.get(id),
    nearest: (x, y) => [...places].reduce((a, b) => (Math.hypot(b[1].x - x, b[1].y - y) < Math.hypot(a[1].x - x, a[1].y - y) ? b : a))[0],
    box: () => (small ? { left: -INNER, right: outer, top: -outer, bottom: outer } : { left: -outer, right: outer, top: -outer, bottom: INNER }),
    around: () => null,
    end() {},
  };
}
