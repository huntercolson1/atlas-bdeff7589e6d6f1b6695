// The one drawn thing in the interface: a branch that tapers and wavers a little, like ink from a brush.
const noise = (seed, t) =>
  (Math.sin(t * 1.7 + seed * 2.3) + Math.sin(t * 2.9 + seed * 5.1) * 0.6 + Math.sin(t * 5.3 + seed * 1.1) * 0.35) / 1.95;
const f = (n) => n.toFixed(1);

// Points along a curve from a to b that leaves and arrives level.
export function bend([ax, ay], [bx, by]) {
  const m = (ax + bx) / 2;
  const n = Math.max(6, Math.min(24, Math.round(Math.hypot(bx - ax, by - ay) / 8)));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    return [u * u * u * ax + 3 * u * u * t * m + 3 * u * t * t * m + t * t * t * bx, u * u * (u + 3 * t) * ay + t * t * (t + 3 * u) * by];
  });
}
// Up or down from a, then away to b: level at the end, or still upright when b is another joint.
export function rise([ax, ay], [bx, by], upright) {
  const c = [ax, ay + (by - ay) * 0.6];
  const d = upright ? [bx, by - (by - ay) * 0.4] : [ax + (bx - ax) * 0.2, by];
  const n = 20;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    return [0, 1].map((k) => u * u * u * [ax, ay][k] + 3 * u * u * t * c[k] + 3 * u * t * t * d[k] + t * t * t * [bx, by][k]);
  });
}
export const level = (x0, x1, y) => {
  const n = Math.max(2, Math.round((x1 - x0) / 24));
  return Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y]);
};
export const trace = (points) => "M" + points.map(([x, y]) => f(x) + " " + f(y)).join("L");

// An outline to fill: w0 thick at the start, w1 at the end.
export function brush(points, w0, w1, seed = 1, rough = 0.06) {
  const total = points.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) : 0), 0) || 1;
  const left = [];
  const right = [];
  let s = 0;
  points.forEach(([x, y], i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    if (i) s += Math.hypot(x - a[0], y - a[1]);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l;
    const ny = (b[0] - a[0]) / l;
    const w = (w0 + ((w1 - w0) * s) / total) / 2;
    const p = w * (1 + rough * noise(seed, s / 22));
    const q = w * (1 + rough * noise(seed + 7, s / 19));
    left.push(f(x + nx * p) + " " + f(y + ny * p));
    right.push(f(x - nx * q) + " " + f(y - ny * q));
  });
  const r = f(w1 / 2);
  return `M${left.join("L")}A${r} ${r} 0 0 0 ${right.reverse().join("L")}Z`;
}
