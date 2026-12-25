"use strict";
// Shared helpers: how the family data is read, and the small pieces every page uses.
// The data itself lives in data/ and is never changed here.
const $ = (q, el = document) => el.querySelector(q),
  $$ = (q, el = document) => [...el.querySelectorAll(q)];
const maxDepth = 7;
const P = DATA.people,
  S = DATA.sources,
  everyone = Object.values(P),
  ancestors = everyone.filter((a) => a.id !== 1);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const norm = (s) =>
  String(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const smooth = () => (calm.matches ? "auto" : "smooth");

// People are numbered so that n's father is 2n and mother is 2n+1. Audrey is 1.
const genOf = (id) => Math.floor(Math.log2(id));
const parentsOf = (id) => [id * 2, id * 2 + 1].filter((k) => P[k]);
const lineTo = (id) => {
  const out = [];
  for (let k = id; k; k >>= 1) out.push(k);
  return out;
};
const counted = (a) => a.id === 1 || a.supported;
const male = (id) => id > 1 && id % 2 === 0;
const his = (id) => (male(id) ? "his" : "her");

const tidy = (s) =>
  String(s || "")
    .replace(/ · (?=The |A |An |Both )/g, ". ")
    .replace(/ · /g, ", ");
const placeOf = (a) => (a.place || "").replace(/ · likely$/, " (likely)").replace(/ · /g, " and ");
const bare = (a) => a.name.replace(/\?$/, "");
const first = (a) => bare(a).split(" ")[0];
const own = (s) => s + (/s$/.test(s) ? "’" : "’s");
const cap = (s) => (/^c\. /.test(s) ? s : s[0].toUpperCase() + s.slice(1));
const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven"];

function relation(id) {
  const g = genOf(id),
    f = male(id);
  if (!g) return "Starting person";
  if (g === 1) return f ? "Father" : "Mother";
  const base = f ? "grandfather" : "grandmother";
  return cap(
    g === 2 ? base : g === 3 ? "great-" + base : g === 4 ? "great-great-" + base : `${g - 2}× great-${base}`,
  );
}
const sideOf = (a) => (a.side === "p" ? "father’s side" : "mother’s side");
const fullRelation = (a) =>
  a.id > 1 && !counted(a)
    ? "Possible " + relation(a.id).toLowerCase() + " on her " + sideOf(a)
    : genOf(a.id) > 1
      ? `${relation(a.id)} on her ${sideOf(a)}`
      : a.id === 1
        ? relation(1)
        : `Audrey’s ${relation(a.id).toLowerCase()}`;
const GENS = [
  "Audrey",
  "Parents",
  "Grandparents",
  "Great-grandparents",
  "Great-great-grandparents",
  "3× great-grandparents",
  "4× great-grandparents",
  "5× great-grandparents",
];

// Certainty describes one link: from a person to their child in the tree.
const LEVELS = {
  Confirmed: { line: "solid", says: (c) => `The records state or directly support the link to ${c}.` },
  "Highly probable": { line: "long", says: (c) => `Several consistent records support the link to ${c}.` },
  Probable: { line: "short", says: (c) => `The evidence for the link to ${c} is persuasive but incomplete.` },
  Conditional: {
    line: "short",
    says: (c) => `Named in the records as ${c}’s parent, but not yet part of the count.`,
  },
  Speculative: { line: "dots", says: (c) => `Nothing yet proves the link to ${c}.` },
  Unresolved: { line: "dots", says: (c) => `Evidence is insufficient or disproven for the link to ${c}.` },
};
const level = (a) => LEVELS[a.status] || LEVELS.Speculative;
function certaintyText(a) {
  if ([4, 5].includes(a.id)) return "Audrey confirmed this relationship.";
  if (a.id === 10) return "Only his surname appears in the index.";
  if (a.id === 93) return "The death index lists only a surname.";
  if (a.id === 11)
    return "Several records point to Judith. Cherl’s birth certificate could confirm the link.";
  let t = level(a).says(first(P[a.id >> 1]));
  if (!a.supported && ["Confirmed", "Highly probable"].includes(a.status)) {
    const weak = lineTo(a.id)
      .slice(1)
      .find((k) => !["Confirmed", "Highly probable", "Root"].includes(P[k].status));
    if (weak)
      t += ` The path still depends on ${bare(P[weak])}, who isn’t proven, so ${first(a)} isn’t proven yet.`;
  }
  return t;
}
// The same mark is used in the chart key, the lists and the profiles: a line for how sure the link is, then a square, filled when proven back to Audrey.
const linkMark = (filled, line, side = "m") =>
  `<svg class="mark ${side} ${filled ? "filled" : "open"}" viewBox="0 0 34 14" width="34" height="14" aria-hidden="true"><path d="M0 7H22" stroke-dasharray="${{ solid: "", long: "9 4", short: "4 3", dots: "2 3" }[line]}"/><rect x="23" y="2" width="10" height="10"/></svg>`;
const markOf = (a) => linkMark(counted(a), level(a).line, a.side);
const unproven = (a) =>
  a.status === "Confirmed" || a.status === "Highly probable" ? "path unproven" : "unproven";
const statusOf = (a) =>
  [4, 5].includes(a.id)
    ? `<span class="status">${markOf(a)}<span>Family confirmed</span></span>`
    : a.supported && !a.path_fully_confirmed && a.status === "Confirmed"
      ? `<span class="status">${markOf(a)}<span>Confirmed link, highly probable path</span></span>`
      : `<span class="status">${markOf(a)}<span>${a.status}${counted(a) ? "" : `<span class="notyet">, ${unproven(a)}</span>`}</span></span>`;

const personLink = (id, note = "") =>
  `<a class="who${counted(P[id]) ? "" : " unproven"}" href="#person/${id}">${esc(P[id].name)}${note ? `<small>${esc(note)}</small>` : ""}</a>`;
const people = (ids) => `<ul class="whos">${ids.map((i) => `<li>${personLink(i)}</li>`).join("")}</ul>`;

function source(k) {
  const [title, where, url] = S[k];
  return `<li>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(tidy(title))}</a>` : `<b>${esc(tidy(title))}</b>`}<span>${esc(tidy(where))}</span>${ARCHIVE.some((x) => x.keys.includes(k)) ? `<a href="#records/archive/${k}">View evidence</a>` : ""}</li>`;
}
const uniq = (keys) => [...new Set(keys)].filter((k) => S[k]);
const sources = (keys) => `<ul class="sources">${uniq(keys).map(source).join("")}</ul>`;
const sourceFold = (keys) => {
  const n = uniq(keys).length;
  return n
    ? `<details class="fold"><summary>${n === 1 ? "Source" : n + " sources"}</summary>${sources(keys)}</details>`
    : "";
};

// Record images, and the source each one belongs to.
const SCANS = {
  br40: "br40",
  p40: "p40",
  pelster: "p50",
  manly: "m70",
  rose60: "m60",
  rose61: "m61",
  lenton20: "l20",
  lenton: "l00",
  lynton: "l10",
  brooks: "b00",
  linton: "l50",
  obermeier: "o50",
  linton1922: "mm",
  alois_somme_1916: "SCTX1",
  balbina_t715_p1: "SBALB1",
  balbina_t715_p2: "SBALB1",
  brooks_1840: "SB22",
  brooks_1930: "SB15",
  franziska_1910: "SBALB12",
  greenberry_1900: "SL4_7",
  manley_1812_pension: "SL4_11",
};
// Where the names start on each page (share of its width) and how wide it is for its height, so a narrow screen opens on the names.
const FRAME = {
  br40: [0.22, 16.26],
  p40: [0.1, 27.6],
  pelster: [0, 8.65],
  manly: [0.12, 5.73],
  rose60: [0.125, 7.77],
  rose61: [0.125, 7.38],
  lenton20: [0.12, 9.57],
  lenton: [0.095, 5.1],
  lynton: [0.095, 9.82],
  brooks: [0.105, 5.12],
  linton: [0, 5.1],
  obermeier: [0, 4.23],
  linton1922: [0, 0.95],
  alois_somme_1916: [0, 0.68],
  balbina_t715_p1: [0, 1.17],
  balbina_t715_p2: [0, 1.16],
  brooks_1840: [0, 1.16],
  brooks_1930: [0, 1.45],
  franziska_1910: [0, 0.97],
  greenberry_1900: [0, 1.02],
  manley_1812_pension: [0, 1.38],
};
const scanFile = (im) =>
  archivePaths[im] ||
  (DATA.plates[im]
    ? "scans/context/" + DATA.plates[im].filename
    : /\.(png|jpe?g|webp)$/i.test(im)
      ? `scans/${im}`
      : `scans/${im}${im === "linton1922" ? ".png" : ".jpg"}`);
const scanTitle = (im) => tidy((S[SCANS[im]] || [im])[0]);
const scan = (im) =>
  `<figure class="scan${(FRAME[im]?.[1] || 2) < 1.8 ? " clipping" : ""}"><button data-scan="${im}" aria-label="Enlarge: ${esc(scanTitle(im))}"><img src="${scanFile(im)}" alt="${esc(scanTitle(im))}" loading="lazy" style="--at:${(FRAME[im] || [0, 1.3])[0]};--ar:${(FRAME[im] || [0, 1.3])[1]}"></button><figcaption>${esc(scanTitle(im))}</figcaption></figure>`;

// A choice is an ordinary select with its name beside or above it.
const choice = (id, label, options, value = "") =>
  `<label class="pick"><span>${label}</span><select id="${id}" class="choice">${options.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(value) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
