// A QR code for any text, drawn here so that no other service ever sees a family link.
// Byte mode, error correction M (a quarter of the code may be dirty or creased), versions 1 to 20.
const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26]; // check bytes in each block
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];

// Arithmetic of the 256-element field that the check bytes live in
const EXP = [];
const LOG = [];
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x > 127 ? 0x11d : 0);
}
const times = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
function checkBytes(data, count) {
  let g = [1];
  for (let i = 0; i < count; i++) g = [...g, 0].map((c, k) => c ^ (k ? times(g[k - 1], EXP[i]) : 0));
  const rest = [...data, ...Array(count).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i];
    if (lead) g.forEach((c, k) => (rest[i + k] ^= times(c, lead)));
  }
  return rest.slice(data.length);
}

const capacity = (v) => {
  let bits = (16 * v + 128) * v + 64;
  if (v > 1) {
    const n = Math.floor(v / 7) + 2;
    bits -= (25 * n - 10) * n - 55;
    if (v > 6) bits -= 36;
  }
  return bits >> 3;
};
function centres(v) {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2;
  const step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
  const list = [6];
  for (let at = v * 4 + 10; list.length < n; at -= step) list.splice(1, 0, at);
  return list;
}
const MASKS = [
  (x, y) => (x + y) % 2,
  (x, y) => y % 2,
  (x) => x % 3,
  (x, y) => (x + y) % 3,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3),
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];
// The remainder that lets a reader correct the version and the mask
const guard = (value, bits, poly) => {
  let r = value;
  for (let i = 0; i < bits; i++) r = (r << 1) ^ ((r >> (bits - 1)) * poly);
  return (value << bits) | r;
};

// Rows of true (dark) and false (light), without the empty edge
export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const room = (v) => capacity(v) - ECC[v] * BLOCKS[v];
  let v = 1;
  while (v <= 20 && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > room(v) * 8) v++;
  if (v > 20) throw new Error("Too long for a QR code");
  const bits = [];
  const push = (value, n) => {
    for (let i = n - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  push(4, 4);
  push(bytes.length, v < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, room(v) * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let pad = 0xec; data.length < room(v); pad ^= 0xec ^ 0x11) data.push(pad);

  // Split into blocks, add check bytes, and deal them out one by one
  const n = BLOCKS[v];
  const short = n - (capacity(v) % n);
  const size = Math.floor(capacity(v) / n) - ECC[v];
  const blocks = [];
  for (let i = 0, at = 0; i < n; i++) {
    const part = data.slice(at, (at += size + (i < short ? 0 : 1)));
    blocks.push([part, checkBytes(part, ECC[v])]);
  }
  const out = [];
  for (let i = 0; i <= size; i++) for (const [part] of blocks) if (i < part.length) out.push(part[i]);
  for (let i = 0; i < ECC[v]; i++) for (const [, check] of blocks) out.push(check[i]);

  // The fixed marks
  const w = v * 4 + 17;
  const dark = Array.from({ length: w }, () => Array(w).fill(false));
  const fixed = Array.from({ length: w }, () => Array(w).fill(false));
  const set = (x, y, on) => {
    if (x < 0 || y < 0 || x >= w || y >= w) return;
    dark[y][x] = !!on;
    fixed[y][x] = true;
  };
  for (let i = 0; i < w; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [w - 4, 3], [3, w - 4]])
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const r = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, r !== 2 && r !== 4);
      }
  const c = centres(v);
  c.forEach((cx, i) =>
    c.forEach((cy, j) => {
      if ((!i && !j) || (!i && j === c.length - 1) || (!j && i === c.length - 1)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }),
  );
  if (v > 6) {
    const info = guard(v, 12, 0x1f25);
    for (let i = 0; i < 18; i++) {
      const [a, b] = [w - 11 + (i % 3), Math.floor(i / 3)];
      set(a, b, (info >> i) & 1);
      set(b, a, (info >> i) & 1);
    }
  }
  const writeMask = (mask) => {
    const info = guard(mask, 10, 0x537) ^ 0x5412; // level M is 00
    const bit = (i) => (info >> i) & 1;
    for (let i = 0; i < 6; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(w - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, w - 15 + i, bit(i));
    set(8, w - 8, true);
  };
  writeMask(0);
  let i = 0;
  for (let right = w - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < w; k++)
      for (const x of [right, right - 1]) {
        const y = ((right + 1) & 2) === 0 ? w - 1 - k : k;
        if (fixed[y][x]) continue;
        dark[y][x] = i < out.length * 8 && !!((out[i >> 3] >> (7 - (i & 7))) & 1);
        i++;
      }
  }
  // Try the eight masks and keep the calmest picture
  const flip = (m) => {
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) if (!fixed[y][x] && MASKS[m](x, y) === 0) dark[y][x] = !dark[y][x];
  };
  let best = [Infinity, 0];
  for (let m = 0; m < 8; m++) {
    flip(m);
    writeMask(m);
    const p = penalty(dark);
    if (p < best[0]) best = [p, m];
    flip(m);
  }
  flip(best[1]);
  writeMask(best[1]);
  return dark;
}
function penalty(d) {
  const w = d.length;
  let p = 0;
  let on = 0;
  for (const at of [(a, b) => d[a][b], (a, b) => d[b][a]])
    for (let a = 0; a < w; a++) {
      let run = 1;
      let line = "";
      for (let b = 0; b < w; b++) {
        line += at(a, b) ? 1 : 0;
        if (b && at(a, b) === at(a, b - 1)) run++;
        else run = 1;
        if (run === 5) p += 3;
        else if (run > 5) p++;
      }
      for (const mark of ["10111010000", "00001011101"]) for (let k = line.indexOf(mark); k >= 0; k = line.indexOf(mark, k + 1)) p += 40;
    }
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      if (d[y][x]) on++;
      if (x && y && d[y][x] === d[y - 1][x] && d[y][x] === d[y][x - 1] && d[y][x] === d[y - 1][x - 1]) p += 3;
    }
  return p + Math.floor(Math.abs((on * 20) / (w * w) - 10)) * 10;
}

// One path for all dark squares, with the four-square edge every reader needs
export function qrPath(text) {
  const d = qr(text);
  let path = "";
  d.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let n = 1;
      while (row[x + n]) n++;
      path += `M${x + 4} ${y + 4}h${n}v1h-${n}z`;
      x += n;
    }
  });
  return { path, size: d.length + 8 };
}
