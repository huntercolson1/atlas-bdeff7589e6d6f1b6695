// The map: outlines, projection, gathering events into markers, names that keep clear of them, and lines between places.
// Outlines are static files built by tools/geo.mjs. Nothing about the family leaves the page.
import { clamp, el, html, narrow } from "./dom.js";
import { P, familyOf } from "./model.js";
import { plural } from "./names.js";
import { createCamera } from "./camera.js";

// ---------- Projection: Web Mercator, in degrees, with y growing downwards
const RAD = Math.PI / 180;
export const Y = (lat) => -Math.log(Math.tan((45 + clamp(lat, -84, 84) / 2) * RAD)) / RAD;
export const latOf = (y) => (2 * Math.atan(Math.exp(-y * RAD))) / RAD - 90;

// ---------- Outline files
const VERSION = new URL(import.meta.url).searchParams.get("v") || "";
const files = new Map();
function load(name) {
  if (!files.has(name))
    files.set(
      name,
      fetch(`assets/geo/${name}.json?v=${VERSION}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Could not load the map (${r.status})`))))
        .catch((error) => {
          files.delete(name);
          throw error;
        }),
    );
  return files.get(name);
}
// Turns [name, polygons, lon, lat, size, code] rows into shapes that can be drawn and tested.
function shapes(file, list) {
  const [sx, sy, tx, ty] = file.t;
  const lines = (file.lines ??= file.arcs.map((flat) => {
    const points = new Float64Array(flat.length);
    let x = 0;
    let y = 0;
    for (let i = 0; i < flat.length; i += 2) {
      points[i] = (x += flat[i]) * sx + tx;
      points[i + 1] = Y((y += flat[i + 1]) * sy + ty);
    }
    return points;
  }));
  return file[list].map(([name, polygons, lon, lat, size, code]) => {
    const path = new Path2D();
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const ring of polygons.flat()) {
      let started = false;
      let turn = 0; // a coast that crosses the date line continues past 180 degrees
      let last = 0;
      for (const i of ring) {
        const line = lines[i < 0 ? ~i : i];
        for (let n = 0; n < line.length; n += 2) {
          const at = i < 0 ? line.length - 2 - n : n;
          if (started && Math.abs(line[at] - last) > 180) turn += line[at] < last ? 360 : -360;
          last = line[at];
          const x = last + turn;
          const y = line[at + 1];
          if (started) path.lineTo(x, y);
          else path.moveTo(x, y);
          started = true;
          if (x < box[0]) box[0] = x;
          if (y < box[1]) box[1] = y;
          if (x > box[2]) box[2] = x;
          if (y > box[3]) box[3] = y;
        }
      }
      path.closePath();
    }
    return { name, code, path, box, x: lon, y: Y(lat), size };
  });
}
let base = null; // once loaded: { countries, states, towns, detail }
let pending;
export const loadBase = () =>
  (pending ??= load("base")
    .then(
      (raw) =>
        (base = {
          countries: shapes(raw, "countries"),
          states: shapes(raw.us, "states"),
          towns: raw.towns.map(([name, lon, lat, people]) => ({ name, x: lon, y: Y(lat), people })),
          detail: raw.detail.map(([file, w, s, e, n, from]) => ({ file, box: [w, Y(n), e, Y(s)], from, code: file.split("/")[1] })),
        }),
    )
    .catch((error) => {
      pending = null;
      throw error;
    }));
export const townOf = (name) => base?.towns.find((t) => t.name === name);

// ---------- Places
// A part is a name that can also be an address: #places/in/Kentucky, or one county, or one town.
export const ONLY = " (state only)";
const countyPart = (place) => place.split(", ").find((part) => /\b(?:County|Counties|counties|Co\.)/.test(part));
// Counties are named as they are today where the record says so: "Pendleton (now Grant) County" is with Grant County.
export const countyOf = (s) => {
  const part = s.precision !== "state" && countyPart(s.place);
  if (!part) return "";
  const now = /\(now ([^)]+?)(?: County)?\)/.exec(part)?.[1];
  return now ? `${now} County` : part.replace(/ Co\.$/, " County").replace(/ County Court$/, " County");
};
export const isIn = (s, part) =>
  s.mapped &&
  (part.endsWith(ONLY)
    ? s.precision === "state" && s.state + ONLY === part
    : s.state === part || s.country === part || s.place === part || `${countyOf(s)}, ${s.state}` === part);
export const isSpot = (s) => s.mapped && s.precision !== "state"; // has a point of its own
export const peopleIn = (list) => new Set(list.map((s) => P[s.person].person.id));

const tally = (list, key) => {
  const n = new Map();
  for (const s of list) n.set(key(s), (n.get(key(s)) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([k]) => k);
};
export function nameOf(list, { long = false } = {}) {
  const places = tally(list, (s) => s.place);
  if (places.length === 1) return long ? places[0] : places[0].split(", ")[0];
  const states = tally(list, (s) => s.state);
  if (states.length === 1) {
    const within = long ? `, ${states[0]}` : "";
    const [main, ...others] = tally(list, (s) => (s.precision === "state" ? "" : countyOf(s) || s.place.split(", ")[0]));
    if (!main) return states[0];
    if (!others.length) return main + within;
    if (others.length === 1 && others[0] && main.length + others[0].length < 34) return `${main} and ${others[0]}${within}`;
    return `${main} and nearby${within}`;
  }
  if (states.length === 2) return states.join(" and ");
  return `${states[0]} and ${states.length - 1} other areas`;
}

// ---------- Gathering events into groups
// Groups change at fixed steps of zoom and depend only on the filter, never on the years, so nothing jumps while time passes.
const STEP = Math.log(1.3);
const COUNTY_BELOW = 260; // pixels per degree
export const levelOf = (k) => Math.round(Math.log(k) / STEP);
export const radius = (people) => (people < 2 ? 7 : clamp(7.4 + Math.sqrt(people) * 2.1, 10, 23));
export function gather(list, level) {
  const k = Math.exp(level * STEP) * 0.92;
  const units = new Map();
  for (const s of list) {
    if (!isSpot(s)) continue;
    const county = k < COUNTY_BELOW && countyOf(s);
    const key = county ? `${county}, ${s.state}` : `${s.lon.toFixed(3)},${s.lat.toFixed(3)}`;
    if (!units.has(key)) units.set(key, { stops: [], points: new Map(), county: county && key });
    const u = units.get(key);
    u.stops.push(s);
    u.points.set(s.lon + "," + s.lat, [s.lon, Y(s.lat)]);
  }
  for (const u of units.values()) {
    const points = [...u.points.values()];
    u.x = points.reduce((n, p) => n + p[0], 0) / points.length;
    u.y = points.reduce((n, p) => n + p[1], 0) / points.length;
    u.parts = new Set(u.county ? [u.county] : tally(u.stops, (s) => s.place));
    u.key = [...u.parts][0];
    u.r = radius(peopleIn(u.stops).size);
    u.spots = u.points.size;
  }
  const groups = [];
  for (const u of [...units.values()].sort((a, b) => b.stops.length - a.stops.length || (a.key < b.key ? -1 : 1))) {
    const near = groups.find((g) => Math.hypot((g.x - u.x) * k, (g.y - u.y) * k) < g.r + u.r + 1);
    if (!near) {
      groups.push({ ...u, stops: [...u.stops] });
      continue;
    }
    near.stops.push(...u.stops);
    for (const part of u.parts) near.parts.add(part);
    near.spots += u.spots;
    near.r = radius(peopleIn(near.stops).size);
  }
  return groups;
}

// The colours of a marker: how many people of each family it stands for.
export const hue = (id) => (familyOf(id) ? ((familyOf(id) - 1) % 4) + 1 : 0);
const paint = (f) => (f ? `var(--family-${f}-mid)` : "var(--grey-2)");
export function pieOf(families) {
  const total = families.reduce((n, [, c]) => n + c, 0);
  if (families.length < 2) return paint(families[0]?.[0] || 0);
  let from = 0;
  return `conic-gradient(${families
    .map(([f, c]) => {
      const to = from + (c / total) * 100;
      const part = `${paint(f)} ${from.toFixed(1)}% ${to.toFixed(1)}%`;
      from = to;
      return part;
    })
    .join(", ")})`;
}
const deep = (families) => (families.length === 1 && families[0][0] ? `color-mix(in srgb, ${paint(families[0][0])} 48%, #141413)` : "#5e5d59");
export function familiesIn(list) {
  const people = new Map();
  for (const s of list) people.set(P[s.person].person.id, hue(s.person));
  const n = new Map();
  for (const f of people.values()) n.set(f, (n.get(f) || 0) + 1);
  return [...n].sort((a, b) => a[0] - b[0]);
}

// ---------- One person's way through the recorded places, in date order
// Nothing is skipped: a stop known only by state is a stop, and one without a place is counted on the leg that passes over it.
// "Recorded as “Bremen to New York …”" also names where a voyage began.
const sailedFrom = (s) => s.types.includes("Migration") && /“([\p{Lu}][\p{L} .-]+?) to \p{Lu}/u.exec(s.text)?.[1];
export const portOf = (s) => {
  const name = sailedFrom(s);
  return name ? townOf(name) : null;
};
export function routeOf(list) {
  const sorted = [...list].sort((a, b) => a.year - b.year || a.n - b.n);
  const legs = [];
  let last = null;
  let missed = 0;
  for (const s of sorted) {
    if (!s.mapped) {
      if (last) missed++;
      continue;
    }
    const here = { x: s.lon, y: Y(s.lat), stop: s };
    const port = portOf(s);
    if (port) {
      const from = { x: port.x, y: port.y, port: port.name };
      if (last) legs.push({ from: last, to: from, missed });
      legs.push({ from, to: here, sail: s.year });
    } else if (last && (last.x !== here.x || last.y !== here.y)) legs.push({ from: last, to: here, missed });
    last = here;
    missed = 0;
  }
  return { sorted, legs, ports: sorted.map(portOf).filter(Boolean) };
}

// ---------- A map in an element
const MOST = 3200;
const ROOM = 140; // the land is drawn this much wider than the view, so that panning only moves a finished picture
const testing = document.createElement("canvas").getContext("2d");
const widths = new Map();
function wide(text, size) {
  const key = size + text;
  if (!widths.has(key)) {
    testing.font = `400 ${size}px "Hanken Grotesk"`;
    widths.set(key, testing.measureText(text).width + 2);
  }
  return widths.get(key);
}

/* still     a picture: no moving, no buttons
   inset     () => what floating surfaces cover, as in camera.js
   avoid     () => elements the names have to keep clear of
   onMark, onNote, onTap, onRest   what the reader did */
export function createMap(root, { still = false, label = "Map", inset = () => ({}), avoid = () => [], onMark, onNote, onTap, onRest } = {}) {
  const node = el(
    html`<div class="geomap map ${still ? "still" : ""}"><canvas aria-hidden="true"></canvas><div class="mapworld"><svg class="mapways" aria-hidden="true"></svg><div class="mapnames" aria-hidden="true"></div><div class="mapnotes"></div><div class="mappins"></div></div></div>`,
  );
  root.append(node);
  if (!still) {
    node.tabIndex = 0;
    node.setAttribute("role", "group");
    node.setAttribute("aria-label", label);
  }
  const canvas = node.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const pins = node.querySelector(".mapworld");
  const ways = node.querySelector(".mapways");
  const names = node.querySelector(".mapnames");
  const notes = node.querySelector(".mapnotes");
  const holder = node.querySelector(".mappins");

  let W = node.clientWidth;
  let H = node.clientHeight;
  let cam = { x: 0, y: 0, k: 20 };
  let drawn = null; // the camera the land was last drawn for
  let origin = { x: 0, y: 0, k: 0 }; // what the markers were last placed against
  let level = null;
  const regions = new Map(); // detail files that have arrived
  let view = { marks: () => [], legs: () => [], notes: [], ours: new Set(), shaded: new Set(), chosen: "" };
  let marks = []; // the ones with someone in them now
  let spots = []; // every place a marker may appear, so that names stay clear of all of them
  let legs = [];
  let frame = 0;
  let later = 0;
  let ended = false;
  let moving = false; // while the map moves the land is drawn lightly, and sharply as soon as it rests
  let rough = false;
  const buttons = new Map();
  const written = new Map(); // names on the map now: id -> { node, x, y, dx, dy }
  const least = () => Math.max(1.2, Math.min(W / 330, H / 170));

  // ---------- Following the camera. Panning moves two layers and nothing else.
  function follow(c) {
    cam = c;
    if (!W) return;
    if (drawn) {
      const s = c.k / drawn.k;
      canvas.style.transform = `translate3d(${(c.x - (ROOM + drawn.x) * s).toFixed(2)}px, ${(c.y - (ROOM + drawn.y) * s).toFixed(2)}px, 0) scale(${s.toFixed(5)})`;
      if (s > 1.45 || s < 0.75 || Math.abs(c.x - drawn.x * s) > ROOM * 0.9 * (s < 1 ? s : 1) || Math.abs(c.y - drawn.y * s) > ROOM * 0.9) {
        moving = !still;
        redraw();
      }
    } else redraw();
    if (c.k !== origin.k) {
      if (levelOf(c.k) !== level) sort();
      else spread();
    }
    pins.style.transform = `translate3d(${(origin.x * c.k + c.x).toFixed(2)}px, ${(origin.y * c.k + c.y).toFixed(2)}px, 0)`;
    clearTimeout(later);
    if (!still) later = setTimeout(settled, 90);
  }
  function settled() {
    if (ended) return;
    moving = false;
    if (rough || !drawn || drawn.k !== cam.k || Math.hypot(cam.x - drawn.x, cam.y - drawn.y) > ROOM / 3) redraw();
    write();
  }
  const redraw = () => (frame ||= requestAnimationFrame(land));
  const px = (x) => ((x - origin.x) * cam.k).toFixed(1);
  const py = (y) => ((y - origin.y) * cam.k).toFixed(1);
  function spread() {
    origin = { x: (W / 2 - cam.x) / cam.k, y: (H / 2 - cam.y) / cam.k, k: cam.k };
    for (const m of marks) m.node.style.transform = `translate(${px(m.x)}px, ${py(m.y)}px)`;
    for (const w of written.values()) w.node.style.transform = `translate(${(+px(w.x) + w.dx).toFixed(1)}px, ${(+py(w.y) + w.dy).toFixed(1)}px)`;
    trace();
  }

  // ---------- Land
  const inside = (box, v) => box[0] <= v[2] && box[2] >= v[0] && box[1] <= v[3] && box[3] >= v[1];
  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const [LAND, OURS, CHOSEN, COAST, EDGE] = ["--land", "--land-ours", "--fill-strong", "--grey-2", "--ink-quiet"].map(token);
  const fillOf = (s, country) => (view.chosen === `${s.name}|${country}` ? CHOSEN : view.shaded.has(`${s.name}|${country}`) ? OURS : LAND);
  function land() {
    frame = 0;
    if (ended || !W || !node.isConnected) return;
    rough = moving && devicePixelRatio > 1;
    const dpr = rough ? 1 : Math.min(devicePixelRatio || 1, 2);
    const cw = Math.round((W + 2 * ROOM) * dpr);
    const ch = Math.round((H + 2 * ROOM) * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
      canvas.style.width = W + 2 * ROOM + "px";
      canvas.style.height = H + 2 * ROOM + "px";
    }
    const { k } = cam;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    drawn = cam;
    canvas.style.transform = `translate3d(${-ROOM}px, ${-ROOM}px, 0)`;
    if (!base) return;
    const v = [(-ROOM - cam.x) / k, (-ROOM - cam.y) / k, (W + ROOM - cam.x) / k, (H + ROOM - cam.y) / k];
    ctx.setTransform(k * dpr, 0, 0, k * dpr, (cam.x + ROOM) * dpr, (cam.y + ROOM) * dpr);
    ctx.lineJoin = "round";
    const near = base.detail.filter((d) => k >= d.from && inside(d.box, v));
    for (const d of near) if (!regions.has(d.file)) fetchDetail(d.file);
    const fine = near.filter((d) => regions.get(d.file)?.length);
    const codes = new Set(fine.map((d) => d.code));
    const put = (list, country, line, width, colour) => {
      ctx.strokeStyle = line;
      ctx.lineWidth = width / k;
      for (const s of list) {
        if (!inside(s.box, v)) continue;
        ctx.fillStyle = colour || fillOf(s, country ?? s.name);
        ctx.fill(s.path, "evenodd");
        ctx.stroke(s.path);
      }
    };
    put(base.countries.filter((c) => !codes.has(c.code)), null, COAST, 1);
    put(base.states.filter((s) => !codes.has(s.code)), "United States", "#fff", k < 12 ? 0.8 : 1.4);
    for (const d of fine) {
      const county = d.file[0] === "c";
      const country = county ? "United States" : base.countries.find((c) => c.code === d.code)?.name;
      const state = county && base.states.find((s) => s.code === d.code);
      put(regions.get(d.file), country, "#fff", county ? 1 : 1.4, state ? fillOf(state, country) : "");
    }
    // Only the borders that matter are drawn to be read: the states and countries where something is recorded.
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 0.9 / k;
    const edge = (list, country) => {
      for (const s of list) if (view.ours.has(`${s.name}|${country ?? s.name}`) && inside(s.box, v)) ctx.stroke(s.path);
    };
    if (k >= 12) {
      if (k < COUNTY_BELOW) edge(base.states, "United States");
      edge(base.countries.filter((c) => c.name !== "United States" && !codes.has(c.code)));
      for (const d of fine) if (d.file[0] === "r") edge(regions.get(d.file), base.countries.find((c) => c.code === d.code)?.name);
    }
  }
  function fetchDetail(file) {
    regions.set(file, null);
    load(file)
      .then((raw) => {
        if (ended) return;
        regions.set(file, shapes(raw, "regions"));
        redraw();
        clearTimeout(later);
        later = setTimeout(settled, 90);
      })
      .catch(() => regions.delete(file));
  }
  const shapeOf = (state, country) =>
    (country === "United States" && base?.states.find((s) => s.name === state)) ||
    [...regions.values()].flatMap((l) => l || []).find((r) => r.name === state) ||
    base?.countries.find((c) => c.name === state || c.name === country);

  // ---------- Markers are real buttons, so they work with a keyboard and a screen reader
  function sort() {
    level = levelOf(cam.k);
    spots = view.marks(level);
    marks = spots.filter((m) => m.n);
    legs = view.legs(level, marks);
    const seen = new Set();
    for (const m of marks) {
      seen.add(m.key);
      let b = buttons.get(m.key);
      if (!b) {
        b = el(still ? html`<span class="pin"><span></span></span>` : html`<button type="button" class="pin"><span></span></button>`);
        buttons.set(m.key, b);
        holder.append(b);
      }
      m.node = b;
      b.mark = m;
      const kind = `pin${m.n > 1 ? "" : " one"}${m.open ? " open" : ""}${m.area ? " area" : ""}${m.old ? " old" : ""}${m.on ? " on" : ""}${m.hot ? " hot" : ""}${m.dim ? " dim" : ""}`;
      if (b.className !== kind) b.className = kind;
      const look = `${m.r}|${pieOf(m.families)}`;
      if (b.look !== look) {
        b.look = look;
        b.style.setProperty("--d", (m.r * 2).toFixed(1) + "px");
        b.style.setProperty("--pie", pieOf(m.families));
        b.style.setProperty("--deep", deep(m.families));
      }
      const text = m.n > 1 ? String(m.n) : "";
      if (b.firstChild.textContent !== text) b.firstChild.textContent = text;
      if (!still && b.dataset.tip !== m.title) {
        b.dataset.tip = m.title;
        b.setAttribute("aria-label", m.title);
      }
      if (!still) b.setAttribute("aria-pressed", String(!!m.on));
    }
    for (const [key, b] of buttons)
      if (!seen.has(key)) {
        if (b === document.activeElement) node.focus({ preventScroll: true });
        b.remove();
        buttons.delete(key);
      }
    spread();
  }

  // ---------- Lines between places
  function trace() {
    ways.innerHTML = legs
      .map((l) => {
        const [x1, y1, x2, y2] = [+px(l.from.x), +py(l.from.y), +px(l.to.x), +py(l.to.y)];
        const length = Math.hypot(x2 - x1, y2 - y1);
        if (length < 14) return "";
        const bend = l.sail ? 0.18 : 0.1;
        const [cx, cy] = [(x1 + x2) / 2 + (y2 - y1) * bend, (y1 + y2) / 2 - (x2 - x1) * bend];
        return `<path class="${l.sail ? "sail" : ""}${l.dim ? " dim" : ""}" d="M${x1} ${y1}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2} ${y2}"/>${l.from.port ? `<circle cx="${x1}" cy="${y1}" r="3.5"/>` : ""}`;
      })
      .join("");
  }

  // The words of a note, for the years that are on
  function retell(own, n) {
    const text = own.long ? n.long : n.short;
    if (own.lastChild.textContent !== text) own.lastChild.textContent = text;
    own.setAttribute("aria-label", n.title);
    own.dataset.tip = n.title;
    own.classList.toggle("on", !!n.on);
    own.style.visibility = n.n ? "" : "hidden";
  }

  // ---------- Names. The most useful first; each finds a free spot or stays away.
  function write() {
    if (!W || ended) return;
    const { k } = cam;
    const i = inset();
    const open = [(i.left || 0) + 4, (i.top || 0) + 4, W - (i.right || 0) - 4, H - (i.bottom || 0) - 4];
    const size = narrow.matches && !still ? 14 : 13;
    const taken = spots.map((m) => {
      const [x, y, r] = [m.x * k + cam.x, m.y * k + cam.y, m.r + 3];
      return [x - r, y - r, x + r, y + r];
    });
    if (!still) {
      const at = node.getBoundingClientRect();
      for (const n of avoid()) {
        const a = n.getBoundingClientRect();
        if (a.width) taken.push([a.left - at.left - 6, a.top - at.top - 6, a.right - at.left + 6, a.bottom - at.top + 6]);
      }
    }
    const free = (b) => b[0] >= open[0] && b[1] >= open[1] && b[2] <= open[2] && b[3] <= open[3] && taken.every((t) => b[2] < t[0] || b[0] > t[2] || b[3] < t[1] || b[1] > t[3]);
    const seen = new Set();
    const set = (id, make, x, y, dx, dy, w, h) => {
      taken.push([x * k + cam.x + dx - 3, y * k + cam.y + dy - 1, x * k + cam.x + dx + w + 3, y * k + cam.y + dy + h + 1]);
      seen.add(id);
      let own = written.get(id);
      if (!own) {
        own = { node: make() };
        written.set(id, own);
        (own.node.matches("button") ? notes : names).append(own.node);
      }
      Object.assign(own, { x, y, dx, dy });
      own.node.style.transform = `translate(${(+px(x) + dx).toFixed(1)}px, ${(+py(y) + dy).toFixed(1)}px)`;
    };
    // Inside its own outline, as near to the middle as the markers allow. A name that still fits where it was stays there.
    const within = (id, shape, w, h, strict = true) => {
      const fits = (sx, sy) => {
        if (!free([sx - w / 2 - 4, sy - h / 2 - 2, sx + w / 2 + 4, sy + h / 2 + 2])) return false;
        const [x, y, half] = [(sx - cam.x) / k, (sy - cam.y) / k, w / 2 / k];
        const ends = strict ? [-half, 0, half] : [0];
        return ends.every((d) => testing.isPointInPath(shape.path, x + d, y, "evenodd"));
      };
      const was = written.get(id);
      if (was && fits(was.x * k + cam.x, was.y * k + cam.y)) return was;
      const [x0, y0, x1, y1] = [Math.max(shape.box[0] * k + cam.x, open[0]), Math.max(shape.box[1] * k + cam.y, open[1]), Math.min(shape.box[2] * k + cam.x, open[2]), Math.min(shape.box[3] * k + cam.y, open[3])];
      if (x1 <= x0 || y1 <= y0) return null;
      const [mx, my] = [clamp(shape.x * k + cam.x, x0, x1), clamp(shape.y * k + cam.y, y0, y1)];
      const spots = [[mx, my, 0]];
      const [nx, ny] = [14, 12];
      for (let a = 0; a <= nx; a++)
        for (let b = 0; b <= ny; b++) {
          const [sx, sy] = [x0 + ((x1 - x0) * a) / nx, y0 + ((y1 - y0) * b) / ny];
          spots.push([sx, sy, Math.hypot(sx - mx, (sy - my) * 1.4)]);
        }
      const hit = spots.sort((p, q) => p[2] - q[2]).find(([sx, sy]) => fits(sx, sy));
      return hit && { x: (hit[0] - cam.x) / k, y: (hit[1] - cam.y) / k };
    };

    // Words the markers and lines need. A year stands beside its marker, off the lines if there is room.
    const track = legs.flatMap((l) => {
      const bend = l.sail ? 0.18 : 0.1;
      const [cx, cy] = [(l.from.x + l.to.x) / 2 + (l.to.y - l.from.y) * bend, (l.from.y + l.to.y) / 2 - (l.to.x - l.from.x) * bend];
      return Array.from({ length: 61 }, (_, i) => {
        const [t, u] = [i / 60, 1 - i / 60];
        return [(u * u * l.from.x + 2 * u * t * cx + t * t * l.to.x) * k + cam.x, (u * u * l.from.y + 2 * u * t * cy + t * t * l.to.y) * k + cam.y];
      });
    });
    const clear = (b) => !track.some(([x, y]) => x > b[0] && x < b[2] && y > b[1] && y < b[3]);
    for (const m of marks) {
      if (!m.label) continue;
      const [x, y, w] = [m.x * k + cam.x, m.y * k + cam.y, wide(m.label, size)];
      const h = size + 5;
      const g = m.r + 5;
      const open4 = [[g, -h / 2], [-g - w, -h / 2], [-w / 2, g - 1], [-w / 2, -g - h + 1]].filter(([dx, dy]) => free([x + dx, y + dy, x + dx + w, y + dy + h]));
      const spot = open4.find(([dx, dy]) => clear([x + dx, y + dy, x + dx + w, y + dy + h])) || open4[0];
      if (spot) set("m:" + m.key + m.label, () => el(html`<span data-kind="mark">${m.label}</span>`), m.x, m.y, spot[0], spot[1], w, h);
    }
    if (base)
      for (const n of view.notes) {
        const shape = shapeOf(n.state, n.country);
        const h = size + 7;
        const full = Math.max(wide(n.state, size), wide(n.long, size) + 14);
        const short = wide(n.state, size) + wide(n.short, size) + 20;
        const make = (long) => () => {
          const b = el(html`<button type="button" class="mapnote${long ? " long" : ""}${n.at ? " stop" : ""}" data-note="${n.key}"><span>${n.state}</span><b>${long ? n.long : n.short}</b></button>`);
          return b;
        };
        // A stop on someone’s route: beside the middle of the state, clear of the markers.
        const beside = (w, high) => {
          const [x, y] = [n.at.x * k + cam.x, n.at.y * k + cam.y];
          const hit = [[0, 0], [0, high], [0, -high], [w / 2 + 12, 0], [-w / 2 - 12, 0], [0, high * 2], [0, -high * 2]].find(([dx, dy]) => free([x + dx - w / 2, y + dy - high / 2, x + dx + w / 2, y + dy + high / 2]));
          return hit && { x: (x + hit[0] - cam.x) / k, y: (y + hit[1] - cam.y) / k };
        };
        const tries = n.at
          ? [["long", full, h * 2, beside(full, h * 2)], ["", short, h, beside(short, h)], ["", short, h, n.at]]
          : [["long", full, h * 2 + 4, shape && within(n.key + "long", shape, full, h * 2 + 4)], ["", short, h, shape && within(n.key, shape, short, h)]];
        const hit = tries.find((t) => t[3]);
        if (!hit) continue;
        const id = n.key + hit[0];
        set(id, make(hit[0]), hit[3].x, hit[3].y, -hit[1] / 2, -hit[2] / 2, hit[1], hit[2]);
        const own = written.get(id).node;
        own.long = !!hit[0];
        retell(own, n);
      }
    for (const l of [...legs].sort((a, b) => !!b.sail - !!a.sail)) {
      const [x1, y1, x2, y2] = [l.from.x, l.from.y, l.to.x, l.to.y];
      const length = Math.hypot(x2 - x1, y2 - y1) * k;
      const text = l.label;
      if (!text || length < wide(text, size) + 40) continue;
      const bend = l.sail ? 0.18 : 0.1;
      const [cx, cy] = [(x1 + x2) / 2 + (y2 - y1) * bend, (y1 + y2) / 2 - (x2 - x1) * bend];
      const w = wide(text, size);
      const h = size + 5;
      for (const t of [0.5, 0.38, 0.62, 0.28, 0.72]) {
        const u = 1 - t;
        const [x, y] = [u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2];
        const [sx, sy] = [x * k + cam.x, y * k + cam.y];
        if (!free([sx - w / 2 - 2, sy - h / 2, sx + w / 2 + 2, sy + h / 2])) continue;
        set("l:" + l.key + text, () => el(html`<span data-kind="leg">${text}</span>`), x, y, -w / 2, -h / 2, w, h);
        break;
      }
    }
    // Then the places themselves, those with most people first: under the marker, or not at all
    for (const m of [...marks].sort((a, b) => b.n - a.n)) {
      if (!m.name || m.label) continue;
      const [w, h] = [wide(m.name, size), size + 5];
      const [x, y] = [m.x * k + cam.x, m.y * k + cam.y];
      if (free([x - w / 2 - 2, y + m.r + 4, x + w / 2 + 2, y + m.r + 4 + h])) set("n:" + m.key + m.name, () => el(html`<span data-kind="place">${m.name}</span>`), m.x, m.y, -w / 2, m.r + 4, w, h);
    }
    if (base) {
      const noted = new Set([...view.notes].map((n) => n.state));
      const area = (list, cls, room) => {
        for (const s of list) {
          if (noted.has(s.name) || !inside(s.box, [(open[0] - cam.x) / k, (open[1] - cam.y) / k, (open[2] - cam.x) / k, (open[3] - cam.y) / k])) continue;
          const w = wide(s.name, size);
          if (Math.sqrt(s.size) * k < room(w)) continue;
          const id = cls + ":" + s.name;
          const spot = within(id, s, w, size + 3);
          if (spot) set(id, () => el(html`<span data-kind="${cls}">${s.name}</span>`), spot.x, spot.y, -w / 2, -(size + 5) / 2, w, size + 5);
        }
      };
      const states = still ? 9 : 13;
      if (k < 60) area(base.countries.filter((c) => c.name !== "United States" || k < states + 4), "country", (w) => w * 0.55);
      if (k >= states) area(base.states, "state", (w) => w * 0.5);
      for (const d of base.detail) {
        if (k < d.from || !regions.get(d.file)) continue;
        if (d.file[0] === "r") area(regions.get(d.file), "state", (w) => w * 0.6);
        else if (k > 120) area(regions.get(d.file), "county", (w) => w * 0.72);
      }
      // Then a few towns, to know where one is.
      const people = k < 8 ? 9000 : k < 14 ? 4000 : k < 30 ? 1500 : k < 70 ? 500 : k < 160 ? 150 : 20;
      let room = still ? 4 : Math.round((W * H) / 42000);
      const ports = new Set(legs.map((l) => l.from.port).filter(Boolean));
      for (const t of [...base.towns.filter((t) => ports.has(t.name)), ...base.towns]) {
        const port = ports.has(t.name);
        if (!port && (t.people < people || !room)) break;
        const [x, y] = [t.x * k + cam.x, t.y * k + cam.y];
        if (seen.has("town:" + t.name) || x < open[0] || x > open[2] || y < open[1] || y > open[3]) continue;
        const [w, h] = [wide(t.name, size), size + 5];
        const home = k < 70 && base.states.find((s) => inside(s.box, [t.x, t.y, t.x, t.y]) && testing.isPointInPath(s.path, t.x, t.y, "evenodd"));
        const stays = (dx) => !home || [0.5, 1].every((part) => [-7, 7].every((up) => testing.isPointInPath(home.path, (x + (dx < 0 ? -6 - w * part : 6 + w * part) - cam.x) / k, t.y + up / k, "evenodd")));
        const side = [6, -6 - w].find((dx) => stays(dx) && clear([x + dx, y - h / 2, x + dx + w, y + h / 2]) && free([Math.min(x - 4, x + dx), y - h / 2, Math.max(x + 4, x + dx + w), y + h / 2]));
        if (side == null) continue;
        set("town:" + t.name, () => el(html`<span data-kind="town">${t.name}</span>`), t.x, t.y, side, -h / 2, w, h);
        const own = written.get("town:" + t.name).node;
        own.classList.toggle("left", side < 0);
        taken.push([x - 4, y - 4, x + 4, y + 4]);
        if (!port) room--;
      }
    }
    for (const [id, own] of written)
      if (!seen.has(id)) {
        own.node.remove();
        written.delete(id);
      }
  }

  // ---------- Moving
  let camera = null;
  if (!still) {
    camera = createCamera(node, {
      bounds: () => [-179, Y(79), 179, Y(-57)],
      limits: () => [least(), MOST],
      inset,
      wheel: "zoom",
      onMove: follow,
      // A finger is wider than a dot, so a tap goes to the nearest marker within reach.
      onTap(p, e) {
        const reach = e.pointerType === "mouse" ? 0 : 26;
        const near = marks
          .map((m) => [Math.hypot(m.x * cam.k + cam.x - p.x, m.y * cam.k + cam.y - p.y) - m.r, m])
          .filter(([d]) => d < reach - 7)
          .sort((a, b) => a[0] - b[0])[0];
        if (near) onMark?.(near[1]);
        else onTap?.();
      },
      onRest: (c) => {
        clearTimeout(later);
        later = setTimeout(settled, 30);
        onRest?.(c);
      },
    });
    node.addEventListener("click", (e) => {
      const pin = e.target.closest(".pin");
      if (pin) onMark?.(pin.mark);
      const note = e.target.closest("[data-note]");
      if (note) onNote?.(note.dataset.note);
    });
    node.addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const pan = { ArrowLeft: [90, 0], ArrowRight: [-90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] }[e.key];
      if (!pan) return;
      e.preventDefault();
      camera.panBy(...pan);
    });
    // A marker reached with Tab has to be in view.
    holder.addEventListener("focusin", (e) => {
      const m = e.target.mark;
      node.scrollTop = node.scrollLeft = 0;
      if (m && e.target.matches(":focus-visible")) camera.reveal(m.x, m.y, { margin: 40 });
    });
  }
  const boxOf = (points) => {
    const xs = points.map((p) => p.x ?? p.lon);
    const ys = points.map((p) => (p.lat != null ? Y(p.lat) : p.y));
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  let held = null; // what a still map shows, kept through a change of size
  function show(points, { pad = 48, most = 260, animate = true } = {}) {
    if (!points.length) return;
    const box = boxOf(points);
    if (camera) return camera.show(box, { pad, most, animate });
    held = { points, pad, most };
    if (!W) return;
    const k = clamp(Math.min((W - pad * 2) / (box[2] - box[0] || 1e-6), (H - pad * 2) / (box[3] - box[1] || 1e-6)), least(), most);
    follow({ k, x: W / 2 - ((box[0] + box[2]) / 2) * k, y: H / 2 - ((box[1] + box[3]) / 2) * k });
    settled();
  }
  const watch = new ResizeObserver(() => {
    const [w, h] = [node.clientWidth, node.clientHeight];
    if (!w || !h || (w === W && h === H && drawn)) return;
    W = w;
    H = h;
    drawn = null;
    origin.k = 0;
    if (held) return show(held.points, held);
    // The camera hears of the new size by itself; this only draws it.
    requestAnimationFrame(() => follow(camera ? camera.get() : cam));
  });
  watch.observe(node);
  loadBase()
    .then(() => {
      if (ended) return;
      node.dataset.ready = "";
      update({});
    })
    .catch(() => (node.dataset.failed = ""));

  /* marks   (level) => [{ key, x, y, r, n, families, open, area, old, on, hot, dim, label, title }]
     legs    (level, marks) => [{ key, from, to, sail, label }]
     notes   [{ key, state, country, n, short, long, title, on, at }] for what is only known by state
     ours, shaded   sets of "state|country"; chosen: one of them
     keep    only the markers changed, so the names and the land can stay */
  function update(next, { keep = false } = {}) {
    Object.assign(view, next);
    if (!W) return;
    sort();
    pins.style.transform = `translate3d(${(origin.x * cam.k + cam.x).toFixed(2)}px, ${(origin.y * cam.k + cam.y).toFixed(2)}px, 0)`;
    if (keep) {
      for (const n of view.notes)
        for (const id of [n.key, n.key + "long"]) if (written.has(id)) retell(written.get(id).node, n);
      return;
    }
    redraw();
    write();
  }
  return {
    node,
    camera,
    update,
    show,
    get marks() {
      return marks;
    },
    get level() {
      return level ?? levelOf(cam.k);
    },
    // Is any of these points in the open part of the view?
    sees(points, margin = 16) {
      const i = inset();
      return points.some((p) => {
        const [x, y] = [(p.x ?? p.lon) * cam.k + cam.x, (p.lat != null ? Y(p.lat) : p.y) * cam.k + cam.y];
        return x > (i.left || 0) + margin && x < W - (i.right || 0) - margin && y > (i.top || 0) + margin && y < H - (i.bottom || 0) - margin;
      });
    },
    middleOf(state, country) {
      const s = shapeOf(state, country);
      return s && { x: s.x, y: s.y };
    },
    whenReady: loadBase,
    // What is on screen, as a figure that can be printed
    figure() {
      const copy = node.cloneNode(true);
      copy.style.cssText = `width:${W}px;height:${H}px`;
      copy.querySelector("canvas").getContext("2d").drawImage(canvas, 0, 0);
      return { copy, box: [0, 0, W, H] };
    },
    end() {
      ended = true;
      clearTimeout(later);
      cancelAnimationFrame(frame);
      watch.disconnect();
      camera?.end();
      node.remove();
    },
  };
}

// ---------- A small still map, for a person’s page
// miniMap(root, stops, { route = true, label, href }) draws these events in root, which needs a height of its own.
// It returns { select(stop | null), destroy() }, or null when none of them has a point on the map.
export function miniMap(root, stops, { route = true, label = "", href } = {}) {
  const shown = stops.filter((s) => s.mapped);
  if (!shown.length) return null;
  const places = [...new Set(shown.map((s) => s.place))];
  const frame = el(
    href
      ? html`<a class="minimap" href="${href}" aria-label="${label || "Open on the map"}: ${places.join("; ")}"></a>`
      : html`<div class="minimap" role="img" aria-label="${label || "Map"}: ${places.join("; ")}"></div>`,
  );
  root.append(frame);
  const map = createMap(frame, { still: true });
  let chosen = null;
  const spots = shown.filter(isSpot);
  const vague = [...new Map(shown.filter((s) => !isSpot(s)).map((s) => [`${s.state}|${s.country}`, s])).keys()];
  const draw = () =>
    map.update({
      marks: (level) =>
        gather(spots, level).map((g) => ({
          ...g,
          r: 7,
          n: 1,
          families: familiesIn(g.stops),
          open: g.stops.every((s) => s.lead),
          area: g.stops.every((s) => s.precision === "area"),
          on: !!chosen && g.stops.includes(chosen),
          dim: !!chosen && !g.stops.includes(chosen),
        })),
      legs: (level, marks) => (route ? legsBetween(routeOf(stops), marks) : []),
      ours: new Set(shown.map((s) => `${s.state}|${s.country}`)),
      shaded: new Set(vague),
      chosen: chosen && !isSpot(chosen) ? `${chosen.state}|${chosen.country}` : "",
    });
  draw();
  const see = () => map.show([...(spots.length ? spots : shown), ...(route ? routeOf(stops).ports : [])], { most: spots.length ? 95 : 26, pad: 40 });
  see();
  map.whenReady().then(see, () => {});
  return {
    select(stop) {
      chosen = stop && stop.mapped ? stop : null;
      draw();
    },
    destroy() {
      map.end();
      frame.remove();
    },
  };
}
// The legs of a route, tied to the markers as they are gathered at this zoom.
export function legsBetween({ legs }, marks, label = () => "") {
  const at = new Map();
  for (const m of marks) for (const s of m.stops) at.set(s.n, m);
  const end = (p) => (p.stop && at.get(p.stop.n)) || p;
  return legs
    .map((l, i) => ({ ...l, key: i, from: end(l.from), to: end(l.to), label: label(l) }))
    .filter((l) => l.from !== l.to && (l.from.x !== l.to.x || l.from.y !== l.to.y));
}
export const gapText = (l) => (l.sail ? `Sailed ${l.sail}` : l.missed ? `Route not recorded, ${plural(l.missed, "stop")} not mapped` : "Route not recorded");
