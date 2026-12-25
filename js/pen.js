// The brush. Turns a few points into a stroke that swells, wavers and lifts, and closed shapes into cut paper.
// Knows nothing of the page, so tools/draw.mjs can use it too.
export const FINE = 5; // paths are written in whole numbers, five to a unit
const put = (...list) => list.map(Math.round).join(" ").replaceAll(" -", "-");
const waver = (seed, t) => (Math.sin(t * 1.7 + seed * 2.3) + Math.sin(t * 2.9 + seed * 5.1) * 0.6 + Math.sin(t * 5.3 + seed * 1.1) * 0.35) / 1.95;
// "10 20 30 40! 50 60": points, "!" after one that is a corner.
const read = (text) => {
  const at = text.split(" ");
  return Array.from({ length: at.length / 2 }, (_, i) => ({ x: +at[2 * i], y: parseFloat(at[2 * i + 1]), corner: at[2 * i + 1].endsWith("!") }));
};
// A smooth line through the points, as Bézier pieces (centripetal, so it never loops or overshoots).
function smooth(p, closed) {
  const n = p.length;
  const get = (i) => (closed ? p[(i + n) % n] : p[i]);
  const far = (a, b) => Math.sqrt(Math.hypot(a.x - b.x, a.y - b.y)) || 1e-3;
  return Array.from({ length: closed ? n : n - 1 }, (_, i) => {
    const [b, c] = [get(i), get(i + 1)];
    const a = b.corner ? null : get(i - 1);
    const d = c.corner ? null : get(i + 2);
    const m = far(b, c);
    const lean = (o, near, other) => {
      if (!o) return { x: near.x + (other.x - near.x) / 3, y: near.y + (other.y - near.y) / 3 };
      const k = far(o, near);
      const on = (q) => (k * k * other[q] - m * m * o[q] + (2 * k * k + 3 * k * m + m * m) * near[q]) / (3 * k * (k + m));
      return { x: on("x"), y: on("y") };
    };
    return [b, lean(a, b, c), lean(d, c, b), c];
  });
}
const cut = (text) => {
  const pieces = smooth(read(text), true);
  return `M${put(pieces[0][0].x * FINE, pieces[0][0].y * FINE)}${pieces.map(([a, ...rest]) => "c" + put(...rest.flatMap((q) => [(q.x - a.x) * FINE, (q.y - a.y) * FINE]))).join("")}z`;
};
// The two edges of one stroke, w0 wide where the brush lands and w1 where it lifts.
function edges(points, w0, w1, seed, lands, lifts) {
  const line = [];
  for (const [a, b, c, d] of smooth(points)) {
    const steps = Math.max(2, Math.ceil(Math.hypot(d.x - a.x, d.y - a.y) / 2));
    for (let i = line.length ? 1 : 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      line.push(["x", "y"].map((q) => u * u * u * a[q] + 3 * u * u * t * b[q] + 3 * u * t * t * c[q] + t * t * t * d[q]));
    }
  }
  const run = [0];
  for (let i = 1; i < line.length; i++) run.push(run[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = run.at(-1);
  const left = [];
  const right = [];
  let turned = 9;
  let last = -99;
  let before = null;
  line.forEach(([x, y], i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const way = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const turn = before == null ? 0 : Math.abs(Math.atan2(Math.sin(way - before), Math.cos(way - before)));
    before = way;
    turned += turn;
    const s = run[i];
    const end = i === line.length - 1;
    if (i && !end && !(turned > 0.22 && s - last > 2) && s - last < 10) return;
    if (i && !end && total - s < 3) return;
    turned = 0;
    last = s;
    const base = w0 + ((w1 - w0) * s) / total;
    const press = (1 + 0.2 * waver(seed, s / 24)) * (lands ? Math.min(1, 0.82 + (0.18 * s) / (w0 * 1.5)) : 1) * (lifts ? Math.min(1, 0.66 + (0.34 * (total - s)) / (w0 * 3)) : 1);
    const w = (base * press) / 2;
    const off = i && !end ? 0.09 * base * waver(seed + 3, s / 21) : 0;
    const [nx, ny] = [-Math.sin(way), Math.cos(way)];
    left.push([x + nx * (off + w), y + ny * (off + w)]);
    right.push([x + nx * (off - w), y + ny * (off - w)]);
    if (!i || end) {
      const reach = (i ? 0.62 : -0.62) * w;
      for (const [side, k] of [[left, 0.72], [right, -0.72]]) side.splice(i ? side.length : 0, 0, [x + nx * w * k + Math.cos(way) * reach * 1.3, y + ny * w * k + Math.sin(way) * reach * 1.3]);
    }
  });
  return { left, right, total };
}
// The outline to fill. With part below 1 the brush has come only that far.
function outline({ left, right }, part = 1) {
  const n = part < 1 ? Math.max(3, Math.ceil(left.length * part)) : left.length;
  const ring = [...left.slice(0, n), ...right.slice(0, n).reverse()];
  const half = ring.map((q, i) => [(q[0] + ring[(i + 1) % ring.length][0]) / 2, (q[1] + ring[(i + 1) % ring.length][1]) / 2]);
  let [px, py] = half.at(-1).map((v) => Math.round(v * FINE));
  const start = put(px, py);
  const steps = ring.flatMap(([x, y], i) => {
    const step = [x * FINE - px, y * FINE - py, half[i][0] * FINE - px, half[i][1] * FINE - py].map(Math.round);
    px += step[2];
    py += step[3];
    return step;
  });
  return `M${start}q${put(...steps)}z`;
}
// "5" or "7>2" wide, several strokes parted by ";". A corner turns the brush without lifting it.
function trails(width, text, seed) {
  const [w0, w1 = w0] = String(width).split(">").map(Number);
  return text.split(";").flatMap((part, k) => {
    const points = read(part.trim());
    const cuts = [0, ...points.flatMap((p, i) => (p.corner && i && i < points.length - 1 ? [i] : [])), points.length - 1];
    return cuts.slice(1).map((to, i) => {
      const mix = (at) => w0 + ((w1 - w0) * at) / (points.length - 1);
      return edges(points.slice(cuts[i], to + 1).map((p) => ({ x: p.x, y: p.y })), mix(cuts[i]), mix(to), seed + k * 1.7 + i, !i, i === cuts.length - 2);
    });
  });
}

// ---------- A drawing: a list of marks, the later ones on top.
// ["mid" | "page" | "ink", points] is a cut-paper shape, [width, points] is a brush stroke.
const FLAT = ["mid", "page", "ink"];
const seedOf = (i) => i * 3.1 + 1;
export const drawn = (marks) =>
  marks
    .map(([kind, text], i) => {
      if (FLAT.includes(kind)) return `<path class="${kind}" d="${cut(text)}"/>`;
      // Strokes that follow each other are one path.
      const first = !i || FLAT.includes(marks[i - 1][0]);
      const last = i === marks.length - 1 || FLAT.includes(marks[i + 1][0]);
      return (first ? '<path class="ink" d="' : "") + trails(kind, text, seedOf(i)).map((t) => outline(t)).join("") + (last ? '"/>' : "");
    })
    .join("");
// The same drawing mark by mark, for drawing it before the reader's eyes: d is the whole path, long how far the brush
// travels, and upTo(part) the path when it has come that far.
export const steps = (marks) =>
  marks.map(([kind, text], i) => {
    if (FLAT.includes(kind)) return { kind, d: cut(text), long: 0 };
    const all = trails(kind, text, seedOf(i));
    const long = all.reduce((sum, t) => sum + t.total, 0);
    const upTo = (part) => {
      let left = long * part;
      return all.map((t) => {
        const share = left <= 0 ? 0 : Math.min(1, left / t.total);
        left -= t.total;
        return share ? outline(t, share) : "";
      }).join("");
    };
    return { kind: "ink", d: upTo(1), long, upTo };
  });
