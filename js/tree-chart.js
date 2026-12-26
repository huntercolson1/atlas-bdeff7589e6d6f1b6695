// The tree itself: names on lines, four families on four fields, earlier generations opened by pressing "+12".
// Lines are one SVG, names are real buttons above it. Both sit in a "world" that the camera moves as a whole.
import { $, $$, calm, clamp, el, html } from "./dom.js";
import { P, childOf, datesOf, doubt, everyone, familyOf, genOf, isAbove, lineStyle, lineTo, parentsOf } from "./model.js";
import { curl, plural } from "./names.js";
import { bend, brush, level, rise, trace } from "./brush.js";
import { layoutTree } from "./tree-layout.js";
import { familyClass, sideways, upright } from "./ui.js";
import { SITE } from "./site.js";

const WEIGHT = [7, 6, 4.6, 3.2, 2.2]; // by generation from the trunk, then 1.6
const HUB = 32; // on a phone, the space between two blocks that holds the name of the person who joins them
const FEW = 10; // so many earlier ancestors open all at once
const EDGE = 8; // and at the right of the drawing
const pen = document.createElement("canvas").getContext("2d");
const widths = new Map();
export const wide = (text, font) => {
  const key = font + text;
  if (!widths.has(key)) {
    pen.font = font;
    widths.set(key, Math.ceil(pen.measureText(text).width));
  }
  return widths.get(key);
};
// People earlier than this one, each counted once; with a filter, only those it lets through.
export const countAbove = (id, passes = () => true) => new Set(everyone.filter((p) => p.ids.some((k) => k !== id && isAbove(k, id)) && passes(p)).map((p) => p.person)).size;
// What a number says while a filter is on. It begins with the words one sees.
export const matchText = (found, all) => `${found} match, of ${plural(all, "earlier ancestor")}`;

/* ctx: { paper (drawn for print), world, base(), selected(), other(), passes(p), filtered(), show: { dates, places }, color(), depth(), size(), pick(id), moved(anchor) } */
export function createChart(ctx) {
  const phone = () => !ctx.paper && upright.matches;
  const low = () => !ctx.paper && sideways.matches;
  // The room the tree was last fitted to. Once the reader has moved it, a panel that opens lies over it and nothing jumps.
  const room = () => (ctx.paper ? ctx.size() : ctx.room());
  const counting = () => !ctx.paper && ctx.filtered(); // “12 match” instead of “+62”
  const tag = () => (phone() ? (counting() ? 76 : 48) : counting() ? 84 : 60); // the room such a number takes
  const FIELD_PAD = phone() ? 8 : 4; // above and below the names in a family’s field, together
  const node = el(html`<div class="chart"><svg class="lines" aria-hidden="true"><g class="fields"></g><g class="ribbon"></g><g class="strokes"></g><g class="path"></g></svg><div class="names" role="group" aria-label="Family tree"></div></div>`);
  const [fields, ribbon, strokes, path] = ["fields", "ribbon", "strokes", "path"].map((c) => $("." + c, node));
  const names = $(".names", node);
  const open = new Set(); // people whose parents are shown
  let from = null;
  let layout;
  let now = new Map(); // id -> { x, y } as drawn at this moment
  let frame = 0;
  let row = 52;
  let gap = 64;
  let shrink = 1;
  let right = 0;
  let hubs = false;
  let tall = false; // much taller than the screen
  let planned = false;

  const start = () => {
    const base = ctx.base();
    if (from === base + ":" + ctx.depth()) return;
    from = base + ":" + ctx.depth();
    open.clear();
    for (const p of Object.values(P)) if (isAbove(p.id, base) && genOf(p.id) - genOf(base) < ctx.depth()) open.add(p.id);
  };
  const reachSelected = () => {
    for (const id of [ctx.selected(), ctx.other()]) if (id && isAbove(id, ctx.base())) for (const k of lineTo(id).slice(1)) if (isAbove(k, ctx.base())) open.add(k);
  };
  const grows = (id) => !open.has(id) && parentsOf(id).length > 0; // someone with a “+12”
  const shuts = (id) => open.has(id) && genOf(id) - genOf(ctx.base()) >= ctx.depth() && parentsOf(id).length > 0; // someone with a “–”
  const beside = (id) => (grows(id) ? tag() : shuts(id) ? 30 : 0); // what the dates leave free for it on a phone
  const visibleParents = (id) => (open.has(id) ? parentsOf(id) : []);

  const leaves = (id) => visibleParents(id).reduce((n, k) => n + leaves(k), 0) || 1;
  // How many lines a text takes in this much room
  const linesOf = (text, font, room) => {
    let n = 1;
    let line = "";
    for (const word of text.split(" ")) {
      const next = line ? line + " " + word : word;
      if (line && wide(next, font) > room) (n++, (line = word));
      else line = next;
    }
    return n;
  };
  // On a phone the first two generations stand between the blocks of their parents, which leaves the width to the names.
  // That needs two parents for each of them; a person with one known parent gets a line like everyone else.
  const canHub = (base) => {
    const two = visibleParents(base);
    return two.length === 2 && two.every((k) => visibleParents(k).length !== 1) && two.some((k) => visibleParents(k).length);
  };
  function measurePhone(byDepth) {
    const { w, h } = room();
    const base = ctx.base();
    const last = Math.min(ctx.depth(), byDepth.length - 1);
    const n = leaves(base);
    const settled = layout && ![...open].every((id) => genOf(id) - genOf(base) < ctx.depth());
    const between = hubs ? 3 * HUB + 4 * FIELD_PAD : 0;
    const columnsAt = (W) => {
      const columns = hubs ? [{ x: 14, w: 240, hub: 4 }, { x: 34, w: 240, hub: 20 }] : [];
      let at = hubs ? 60 : 12;
      for (let d = columns.length; d < byDepth.length; d++) {
        const room = W - EDGE - 12 - at;
        // The last generation gets the width its names need; the one before it what is left.
        const width = d === last && room >= 96 ? Math.min(room, 220) : d < last ? Math.min(byDepth[d], clamp(room - 22 - byDepth[last], 106, 140)) : byDepth[d];
        columns[d] = { x: at, w: width };
        at += width + (d < last ? 22 : 44);
      }
      return columns;
    };
    // The names of the last column decide how close the rows may be.
    const least = (columns) => {
      let name = 1;
      let second = 1;
      for (const id of [...open].flatMap(visibleParents)) {
        const d = genOf(id) - genOf(base);
        if (d > last || columns[d].hub != null || (d < last && visibleParents(id).length > 1)) continue;
        const room = columns[d].w;
        name = Math.max(name, linesOf(curl(P[id].short), `500 15px "STIX Two Text"`, room));
        const text = secondLine(P[id]);
        if (text) second = Math.max(second, linesOf(text, `400 13px "Hanken Grotesk"`, room - beside(id)));
      }
      return Math.max(53, name * 17 + second * 15 + 21);
    };
    if (settled) return columnsAt(w / shrink);
    // Everyone on one screen if that stays readable; a little smaller if that is enough; otherwise the tree is taller than the screen.
    let columns;
    for (shrink of [1, 0.95, 0.9]) {
      columns = columnsAt(w / shrink);
      row = clamp((h / shrink - 12 - between) / Math.max(4, n), least(columns), 66);
      if ((n * row + between + 12) * shrink <= h) break;
    }
    return columns;
  }
  // The columns are as wide as the longest name in them, and the space left over goes between them.
  function measure() {
    const { w, h } = room();
    const small = phone();
    const base = ctx.base();
    const whole = base === 1;
    let byDepth = [];
    const least = []; // what names and dates need
    const most = []; // with the whole place
    const walk = (id, d) => {
      const p = P[id];
      const second = secondLine(p);
      if (!small) {
        const name = wide(curl(p.short), `500 ${d < 2 ? 16 : 15}px "STIX Two Text"`);
        least[d] = Math.max(least[d] || 90, Math.min(name, 210), wide(secondLine(p, 0), `400 13px "Hanken Grotesk"`)) + 0;
        most[d] = Math.max(most[d] || 0, wide(second, `400 13px "Hanken Grotesk"`));
      }
      const width = Math.max(wide(curl(p.short), `500 ${d < 2 && !small ? 16 : 15}px "STIX Two Text"`), second ? wide(second, `400 13px "Hanken Grotesk"`) + (small ? beside(id) : 0) : 0);
      byDepth[d] = Math.max(byDepth[d] || (small ? 60 : 96), Math.min(width, small ? 250 : 210) + 6);
      for (const k of visibleParents(id)) walk(k, d + 1);
    };
    walk(base, 0);
    hubs = small && canHub(base);
    if (small) return measurePhone(byDepth);
    const first = Math.min(ctx.depth(), byDepth.length - 1);
    // Name, dates and place are one block. Where the screen is too narrow for that, the places get shorter.
    const apart = ctx.paper ? 28 : counting() ? 76 : w < 1100 ? 34 : 44;
    if (!ctx.paper) {
      const room = w / 0.87 - 24 - 64 - (whole ? 60 : 0) - first * apart;
      for (let cap = 260; cap >= 100; cap -= 10) {
        byDepth = least.map((n, d) => Math.max(n, Math.min(most[d], cap)) + 6);
        if (byDepth.slice(0, first + 1).reduce((a, b) => a + b, 0) <= room) break;
      }
    }
    const used = byDepth.slice(0, first + 1).reduce((a, b) => a + b, 0) + 64;
    const n = leaves(base);
    const families = whole ? SITE.branches.length : 1;
    const between = whole ? (families - 1) * 8 : 0;
    const opening = [...open].every((id) => genOf(id) - genOf(base) < ctx.depth());
    if (opening || !layout) row = clamp((h - (ctx.paper ? 20 : 32) - between - families * FIELD_PAD) / Math.max(4, n), ctx.paper ? 44 : low() ? 46 : 52, ctx.paper ? 62 : 84);
    // A low window shows the tree a little smaller, but never so small that dates fall under 11 px. The rest is a drag away.
    if (opening || !layout) shrink = clamp((h - (ctx.paper ? 16 : 32)) / (n * row + between + families * FIELD_PAD), ctx.paper ? 0.7 : 0.87, 1);
    gap = clamp((w / shrink - 24 - used - (whole ? 60 : 0)) / Math.max(1, first), apart, ctx.paper ? (whole ? 96 : 72) : Math.max(whole ? 96 : 72, w * 0.1));
    // What is left then makes the lines longer.
    if (!ctx.paper) {
      const more = clamp((w / shrink - 24 - used - (whole ? 60 : 0) - gap * first) / (first + 1), 0, 72);
      byDepth = byDepth.map((width, d) => (d <= first ? width + more : width));
    }
    const columns = [];
    let x = 0;
    byDepth.forEach((width, d) => {
      columns[d] = { x, w: width };
      // From the last generation it opens with, a number can stand beside a branch that goes on.
      x += width + (ctx.paper || d < first ? gap : Math.max(gap, counting() ? 80 : 50));
    });
    return columns;
  }
  // Dates and, if there is room, the place: whole, then without the state.
  const secondLine = (p, room = Infinity) => {
    const parts = [];
    if (ctx.show.dates) parts.push(datesOf(p));
    else if (doubt(p)) parts.push(doubt(p).toLowerCase());
    if (!ctx.show.places || p.living || !p.birth.place) return parts.join(", ");
    const place = shortPlace(p.birth.place);
    if (phone()) return [...parts, place.split(", ")[0]].join(", ");
    for (const text of [place, place.split(", ")[0]]) {
      const line = [...parts, text].join(", ");
      if (wide(line, `400 13px "Hanken Grotesk"`) <= room) return line;
    }
    return parts.join(", ");
  };

  function arrange() {
    start();
    reachSelected();
    const columns = measure();
    const base = ctx.base();
    const small = phone();
    const fresh = !layout;
    layout = layoutTree({
      base,
      parents: visibleParents,
      row,
      columns: (d) => columns[d],
      // Families keep apart; on a phone the gap also holds the name of the person who joins them.
      apart: (id) => (hubs ? (genOf(id) - genOf(base) < 2 ? row + FIELD_PAD + HUB : 0) : base === 1 && id < 4 && SITE.branches.length > 1 ? row + FIELD_PAD + 8 : 0),
    });
    // A name between two blocks stands in the middle of the space between them, however unequal they are.
    if (hubs)
      for (const n of layout.nodes.values())
        if (n.d < 2 && n.above.length === 2) n.y = (layout.nodes.get(n.above[0]).bottom + layout.nodes.get(n.above[1]).top) / 2;
    const n = leaves(base);
    if (!layout.nodes.size || ![...open].some((id) => genOf(id) - genOf(base) >= ctx.depth()) || fresh) tall = !ctx.paper && n * row * shrink > room().h * 1.5;
    if (tall) gather(layout.nodes, base);
    right = Math.max(...[...layout.nodes.values()].map((n) => (n.hub == null ? n.x + n.w : 0))) + (small ? 12 : ctx.paper ? 72 : tag());
    if (small) right = Math.max(right, room().w / shrink - EDGE);
    else if (base === 1) right = Math.max(right, room().w / shrink - 48);
  }

  // In a tree much taller than the screen the first generations would stand far apart, with nothing but lines between them.
  // They move towards the first person instead, each within the height of their own ancestors, so that no lines cross.
  function gather(nodes, base) {
    const home = nodes.get(base).y;
    const columns = [];
    for (const n of nodes.values()) if (n.d) (columns[n.d] ||= []).push(n);
    for (const list of columns) {
      if (!list || list[0].hub != null) continue;
      const above = list.filter((n) => n.y < home).sort((a, b) => b.y - a.y);
      const below = list.filter((n) => n.y >= home).sort((a, b) => a.y - b.y);
      const want = (n) => {
        const child = nodes.get(childOf(n.id));
        return (child.hub != null ? home : child.y) + (n.id % 2 ? 1 : -1) * row * 1.2;
      };
      let last = Math.min(home + row / 2, below.length ? below[0].y : Infinity);
      for (const n of above) {
        if (n.above.length) n.y = Math.max(n.y, Math.min(want(n), n.bottom, last - row));
        last = n.y;
      }
      last = Math.max(home - row / 2, above.length ? above[0].y : -Infinity);
      for (const n of below) {
        if (n.above.length) n.y = Math.min(n.y, Math.max(want(n), n.top, last + row));
        last = n.y;
      }
    }
  }

  // ---------- Names
  const buttons = new Map();
  function write() {
    const seen = new Set();
    const { nodes } = layout;
    const chosen = ctx.selected();
    const line = lines();
    let after = null;
    // “+26 earlier” where every number has room for the word
    const dateFont = `400 13px "Hanken Grotesk"`;
    const only = counting();
    const words = phone() && !only && [...nodes.values()].every((n) => !grows(n.id) || wide(secondLine(P[n.id]), dateFont) + 100 < n.w);
    names.style.setProperty("--grow", words ? "92px" : only ? "74px" : "46px");
    const order = [...nodes.values()].sort((a, b) => a.d - b.d || a.y - b.y);
    for (const n of order) {
      const p = P[n.id];
      let b = buttons.get(n.id);
      if (!b) {
        b = el(html`<div class="node"><button type="button" class="who" data-id="${n.id}"><span class="name"></span><span class="dates"></span></button></div>`);
        buttons.set(n.id, b);
      }
      seen.add(n.id);
      // Moving a button takes the finger and the focus off it, so only what is out of order moves.
      const next = after ? after.nextSibling : names.firstChild;
      if (next !== b) names.insertBefore(b, next);
      after = b;
      const second = secondLine(p, phone() || ctx.paper ? undefined : n.w);
      const who = $(".who", b);
      $(".name", b).textContent = curl(p.short);
      $(".dates", b).textContent = n.hub != null && p.living ? "" : second;
      who.setAttribute("aria-label", `${curl(p.name)}, ${datesOf(p)}`);
      who.setAttribute("aria-pressed", String(n.id === chosen));
      who.tabIndex = n.id === (chosen && nodes.has(chosen) ? chosen : ctx.base()) ? 0 : -1;
      b.style.width = n.w + "px";
      b.className = `node d${Math.min(n.d, 5)} ${ctx.color() !== "family" ? "tinted" : ""}`;
      b.classList.toggle("on", line.has(n.id));
      b.classList.toggle("off", !!chosen && !line.has(n.id));
      b.classList.toggle("dim", !ctx.passes(p));
      b.classList.toggle("chosen", n.id === chosen);
      const key = ctx.color() !== "family" && ctx.tint(p);
      b.dataset.k = key || "";
      const earlier = !open.has(n.id) && parentsOf(n.id).length ? countAbove(n.id) : 0;
      const extra = open.has(n.id) && n.d >= ctx.depth() && parentsOf(n.id).length;
      b.classList.toggle("hub", n.hub != null);
      b.classList.toggle("under", n.d > 0 && n.id % 2 === 1);
      b.classList.toggle("grows", !!earlier);
      b.classList.toggle("shuts", !earlier && !!extra);
      let more = $(".more", b);
      if (earlier || extra) {
        if (!more) b.append((more = el(html`<button type="button" class="more"></button>`)));
        more.dataset.open = n.id;
        more.tabIndex = -1;
        const found = earlier && only ? countAbove(n.id, ctx.passes) : 0;
        more.classList.toggle("less", !earlier);
        more.classList.toggle("hits", found > 0);
        more.classList.toggle("none", !!earlier && only && !found);
        more.textContent = !earlier ? "–" : only ? `${found} match` : `${words ? "" : "+"}${earlier}${words ? " earlier" : ""}`;
        const all = earlier <= FEW;
        more.setAttribute("aria-label", !earlier ? `Hide the ancestors of ${p.first}` : only ? `${matchText(found, earlier)} of ${p.first}. Show ${all ? "them all" : "the next two generations"}` : all ? `Show ${plural(earlier, "earlier ancestor")} of ${p.first}` : `${plural(earlier, "earlier ancestor")} of ${p.first}. Show the next two generations`);
        more.dataset.tip = !earlier ? "Hide earlier ancestors" : only ? matchText(found, earlier) : all ? `Show ${plural(earlier, "earlier ancestor")}` : `${plural(earlier, "earlier ancestor")}, two generations at a time`;
      } else more?.remove();
    }
    for (const [id, b] of buttons) if (!seen.has(id)) (b.remove(), buttons.delete(id));
  }
  const lines = () => {
    const set = new Set();
    for (const id of [ctx.selected(), ctx.other()]) if (id) for (const k of lineTo(id)) set.add(k);
    return set;
  };

  // ---------- Lines, drawn from wherever everyone is at this moment
  function draw() {
    const { nodes } = layout;
    const at = (id) => now.get(id);
    const line = lines();
    const chosen = ctx.selected();
    const thin = !!chosen;
    let solid = "";
    let other = "";
    const paths = { solid: "", thin: "", dashed: "", away: "" };
    const hot = [];
    for (const n of nodes.values()) {
      const me = at(n.id);
      const end = me.x + (n.above.length || $(".more", buttons.get(n.id)) ? n.w : Math.min(n.w, tipWidth(n)));
      const begin = me.x - 400;
      const child = nodes.get(childOf(n.id));
      const points = [];
      if (child && n.d) points.push(...joint(child, at(child.id), n, me));
      if (n.hub == null) points.push(...level(n.d ? me.x : begin, end, me.y).slice(points.length ? 1 : 0));
      else if (!n.d) points.push(...level(begin, n.hub, me.y));
      if (line.has(n.id)) hot.push([n, points]);
      const style = lineStyle(P[n.id]);
      const dim = !ctx.passes(P[n.id]) || (thin && !line.has(n.id));
      if (line.has(n.id) && thin) continue;
      if (style === "solid" && !thin && n.d < WEIGHT.length) {
        const w = WEIGHT[n.d];
        const d = brush(points, n.d ? w * 1.15 : w, w * 0.92, n.id, ctx.paper ? 0 : undefined);
        if (dim) other += d;
        else solid += d;
        continue;
      }
      paths[ctx.passes(P[n.id]) ? style : "away"] += flow(points);
    }
    strokes.innerHTML = `<path class="brush" d="${solid}"/><path class="brush faint" d="${other}"/><path class="s away" d="${paths.away}"/><path class="s" d="${paths.solid}"/><path class="s probable" d="${paths.thin}"/><path class="s lead" d="${paths.dashed}"/>`;
    strokes.classList.toggle("quiet", thin);
    // The line that was asked for: one heavy brush on a ribbon in the family’s colour.
    path.innerHTML = "";
    ribbon.innerHTML = "";
    if (chosen && nodes.has(chosen)) {
      const fam = familyClass(chosen) || familyClass(ctx.other() || 0);
      for (const id of [chosen, ctx.other()].filter((k) => k && nodes.has(k))) {
        const parts = lineTo(id).filter((k) => nodes.has(k)).reverse().map((k) => [lineStyle(P[k]) === "dashed", hot.find(([n]) => n.id === k)?.[1] || []]);
        const points = parts.flatMap(([, part]) => part);
        if (!points.length) continue;
        ribbon.innerHTML += `<path class="${familyClass(id) || fam}" d="${flow(points)}"/>`;
        // Links that are only a lead stay broken lines, here too.
        const runs = [];
        for (const [lead, part] of parts) {
          if (runs.at(-1)?.[0] === lead) runs.at(-1)[1].push(...part);
          else runs.push([lead, [...part]]);
        }
        for (const [lead, run] of runs) if (run.length) path.innerHTML += lead ? `<path class="lead" d="${flow(run)}"/>` : `<path d="${brush(run, 5, 4, 3, ctx.paper ? 0 : 0.05)}"/>`;
      }
    }
    // Fields
    if (ctx.base() === 1 && ctx.color() === "family") {
      fields.innerHTML = SITE.branches
        .map(([id]) => {
          const n = nodes.get(id);
          if (!n) return "";
          let top = Infinity;
          let bottom = -Infinity;
          for (const m of nodes.values()) if (isAbove(m.id, id)) ((top = Math.min(top, at(m.id).y)), (bottom = Math.max(bottom, at(m.id).y)));
          const x = at(id).x - (phone() ? 12 : 20);
          return `<rect class="${familyClass(id)} ${thin && ![...line].some((k) => isAbove(k, id)) ? "away" : ""}" x="${x}" y="${top - row / 2 - FIELD_PAD * (phone() ? 0.8 : 0.5) - 1}" width="${right - x}" height="${bottom - top + row + FIELD_PAD}" rx="16"/>`;
        })
        .join("");
    } else fields.innerHTML = "";
    for (const [id, b] of buttons) {
      const me = at(id);
      b.style.transform = `translate(${me.x.toFixed(1)}px, ${me.y.toFixed(1)}px)`;
      b.style.opacity = me.o ?? 1;
    }
  }
  const tipWidth = (n) => {
    const p = P[n.id];
    const second = secondLine(p, phone() || ctx.paper ? undefined : n.w);
    return Math.max(wide(curl(p.short), `500 15px "STIX Two Text"`), second ? wide(second, `400 13px "Hanken Grotesk"`) : 0) + 2;
  };
  // From the end of the child’s line to the start of the parent’s.
  const joint = (child, c, n, me) =>
    child.hub == null ? smooth(bend([c.x + child.w, c.y], [me.x, me.y])) : smooth(rise([child.hub, c.y], [n.hub ?? me.x, me.y], n.hub != null));

  // Points close enough that nobody sees a corner, on paper or on a screen.
  const smooth = (points) =>
    points.flatMap((b, i) => {
      if (!i) return [b];
      const [a, before, after] = [points[i - 1], points[Math.max(0, i - 2)], points[Math.min(points.length - 1, i + 1)]];
      const at = (t, k) => a[k] + 0.5 * t * (b[k] - before[k] + t * (2 * before[k] - 5 * a[k] + 4 * b[k] - after[k] + t * (3 * (a[k] - b[k]) + after[k] - before[k])));
      return [0.25, 0.5, 0.75, 1].map((t) => [at(t, 0), at(t, 1)]);
    });
  // A thin line through the points, as cubic curves
  const flow = (points) => {
    if (ctx.paper) return trace(points);
    const f = (n) => n.toFixed(1);
    let d = `M${f(points[0][0])} ${f(points[0][1])}`;
    for (let i = 1; i < points.length; i++) {
      const [a, b, before, after] = [points[i - 1], points[i], points[Math.max(0, i - 2)], points[Math.min(points.length - 1, i + 1)]];
      d += `C${[0, 1].map((k) => f(a[k] + (b[k] - before[k]) / 6)).join(" ")} ${[0, 1].map((k) => f(b[k] - (after[k] - a[k]) / 6)).join(" ")} ${f(b[0])} ${f(b[1])}`;
    }
    return d;
  };

  function update({ animate = true, anchor } = {}) {
    const before = new Map(now);
    if (!planned) arrange();
    planned = false;
    const to = layout.nodes;
    write();
    ctx.drawn?.();
    const keep = anchor && before.get(anchor) && to.has(anchor) ? anchor : null;
    if (keep) ctx.hold(before.get(keep), to.get(keep)); // the pressed person stays where they are
    cancelAnimationFrame(frame);
    const finish = () => {
      now = new Map([...to].map(([id, n]) => [id, { x: n.x, y: n.y }]));
      draw();
    };
    if (!animate || calm.matches || !before.size) return finish();
    const shift = keep ? { x: to.get(keep).x - before.get(keep).x, y: to.get(keep).y - before.get(keep).y } : { x: 0, y: 0 };
    const first = new Map(
      [...to].map(([id, n]) => {
        let k = id;
        while (k && !before.has(k)) k >>= 1;
        const b = before.get(k) || n;
        return [id, { x: b.x + shift.x, y: b.y + shift.y, o: before.has(id) ? 1 : 0 }];
      }),
    );
    const began = performance.now();
    const tick = (t) => {
      const u = clamp((t - began) / 320, 0, 1);
      const e = 1 - (1 - u) ** 3;
      if (u === 1) return finish();
      now = new Map([...to].map(([id, n]) => {
        const a = first.get(id);
        return [id, { x: a.x + (n.x - a.x) * e, y: a.y + (n.y - a.y) * e, o: a.o + (1 - a.o) * e }];
      }));
      draw();
      frame = requestAnimationFrame(tick);
    };
    tick(began);
  }

  names.addEventListener("click", (e) => {
    const more = e.target.closest(".more");
    if (more) {
      toggle(+more.dataset.open);
      return;
    }
    const who = e.target.closest(".who");
    if (who) ctx.pick(+who.dataset.id);
  });
  // Opening shows the next two generations, or everyone when only a few are left.
  function toggle(id) {
    const [seen, all] = [layout.nodes.size, countAbove(id)];
    if (open.has(id) && parentsOf(id).length) {
      if (ctx.fold(id)) return;
      for (const k of [...open]) isAbove(k, id) && open.delete(k);
    } else {
      ctx.step(id);
      const show = (k, d) => {
        open.add(k);
        if (all <= FEW || d < 1) for (const q of parentsOf(k)) show(q, d + 1);
      };
      show(id, 0);
    }
    update({ anchor: id });
    ctx.opened(id, { shown: layout.nodes.size - seen, all });
  }
  names.addEventListener("keydown", (e) => {
    const id = +e.target.closest("[data-id]")?.dataset.id;
    if (!id) return;
    const n = layout.nodes.get(id);
    const same = [...layout.nodes.values()].filter((m) => m.d === n.d).sort((a, b) => a.y - b.y);
    const next = {
      ArrowLeft: layout.nodes.has(childOf(id)) && childOf(id),
      ArrowRight: n.above[0] || (parentsOf(id).length && (toggle(id), parentsOf(id)[0])),
      ArrowUp: same[same.findIndex((m) => m.id === id) - 1]?.id,
      ArrowDown: same[same.findIndex((m) => m.id === id) + 1]?.id,
      Home: ctx.base(),
    }[e.key];
    if (e.key.startsWith("Arrow") || e.key === "Home") e.preventDefault();
    if (!next) return;
    const b = $(".who", buttons.get(next));
    for (const x of $$(".who", names)) x.tabIndex = -1;
    b.tabIndex = 0;
    b.focus({ preventScroll: true });
    ctx.reveal(next);
  });

  return {
    node,
    update,
    // Lay everyone out as at the beginning, for the room there is now. The next update draws it.
    plan() {
      from = null;
      layout = undefined;
      arrange();
      planned = true;
    },
    // Open the branches that lead to these people and fold the others. The families stay in sight. The next update draws it.
    lead(ids) {
      const base = ctx.base();
      start();
      open.clear();
      for (const k of [base, ...parentsOf(base)]) open.add(k);
      for (const id of ids) for (const k of lineTo(id).slice(1)) if (isAbove(k, base)) open.add(k);
      layout = undefined;
      arrange();
      planned = true;
    },
    toggle,
    open,
    drawn: () => [...layout.nodes.keys()],
    scale: () => shrink,
    has: (id) => layout.nodes.has(id),
    place: (id) => layout.nodes.get(id),
    box: () => ({ top: layout.top - row / 2 - 4, bottom: layout.bottom + row / 2 + 4, left: 0, right }),
    // The box around one person’s part of the tree
    around(id) {
      const n = layout.nodes.get(id);
      return n && [n.x, n.top - 30, Math.max(...[...layout.nodes.values()].filter((m) => isAbove(m.id, id)).map((m) => m.x + m.w + tag())), n.bottom + 30];
    },
    nearest(x, y) {
      return [...layout.nodes.values()].reduce((a, b) => (Math.hypot(b.x + b.w / 2 - x, b.y - y) < Math.hypot(a.x + a.w / 2 - x, a.y - y) ? b : a)).id;
    },
    reset: () => (from = null), // the next drawing opens as at the beginning
    // also: on top of the generations it opens with
    restore(ids, also) {
      start();
      if (!also) open.clear();
      for (const id of ids) open.add(id);
    },
    end: () => cancelAnimationFrame(frame),
  };
}
const shortPlace = (place) => {
  const parts = place.replace(/, (USA|United States)$/, "").replace(/\s*\([^)]*\)/g, "").split(", ");
  return parts.slice(-2).join(", ");
};
