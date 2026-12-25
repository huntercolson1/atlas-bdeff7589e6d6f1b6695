// The picture viewer: one picture, or two to compare, over the page the reader is on, with its own address.
//   #records/image/ID            one picture        #records/image/ID?with=ID   two of them
// Drag, flick, pinch, wheel and double tap come from camera.js. On a phone the words beside the picture are a sheet.
import { $, $$, clamp, el, html, icon, memory, narrow, raw, say } from "./dom.js";
import { createCamera, settle } from "./camera.js";
import { pageLink, settleAddress } from "./links.js";
import { P, branchLabel, cutNote, everyone, loadResearch, research, sizeOf, stories, thumbOf, smallOf } from "./model.js";
import { cap, curl, sentence } from "./names.js";
import { noted, parse, replace, swap } from "./router.js";
import { createSheet } from "./sheet.js";
import { personRow, printPage, segmented } from "./ui.js";

export const imageUrl = (id) => "#records/image/" + String(id).split("/").map(encodeURIComponent).join("/");
export const imageIn = (hash) => {
  const path = String(hash || "").split("?")[0];
  return path.startsWith("#records/image/") ? parse(path).slice(2).join("/") : "";
};
// A picture by its id or file name. A file without an entry of its own is named after the file.
export const findImage = (id) =>
  (Object.hasOwn(research.image || {}, id) && research.image[id]) ||
  research.images?.find((i) => i.file === id) ||
  (/\.(jpe?g|png|webp)$/i.test(id) && research.sizes?.[id]
    ? { id, file: id, kind: /(^|[_\W])map([_\W]|$)/i.test(id) ? "Map" : "", unlisted: true, title: id.split("/").pop().replace(/\.\w+$/, "").split(/[_-]+/).map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" "), people: [], sources: [] }
    : null);
// The collection grows, and a new row may lack a field. An empty one is shown as nothing, never as an error.
export function mend() {
  if (research.mended) return;
  research.mended = true;
  for (const [rows, lists] of [[research.archive, ["pages", "sources"]], [research.documents, ["images", "people", "sources"]], [research.log, ["sources"]], [research.questions, ["sources", "people"]], [research.images, ["people", "sources"]]])
    for (const row of rows || []) {
      for (const key of lists) row[key] ||= [];
      row.title ||= row.filename || "Untitled";
    }
  for (const a of research.archive || []) a.branch ||= "";
}
export const documentsWith = (id) => (research.documents || []).filter((d) => d.images.includes(id));
// Documents are addressed by their first source, which stays the same as the collection grows.
export const docKey = (d) => {
  const same = research.documents.filter((x) => x.sources[0] === d.sources[0]);
  return d.sources[0] + (same.length > 1 && same[0] !== d ? `/${same.indexOf(d) + 1}` : "");
};
// A line cut from a wide page
export const isRibbon = (file) => {
  const [w, h] = sizeOf(file);
  return w / h > 5;
};
const tidy = (s) => curl(String(s || "").replaceAll(" · ", ", ").replace(/\s*—\s*/g, ", "));

// A picture that opens in the viewer. Pictures that share a [data-gallery] parent can be paged through.
// more: further pages of the same record, which follow this one.
// near: for long lists of large pictures. Browsers fetch far ahead, so every picture comes small first and sharp once it is near the screen.
export const picture = (id, { className = "", sizes, more = [], near } = {}) => {
  const image = findImage(id);
  if (!image) return "";
  const [w, h] = sizeOf(image.file);
  return html`<a class="picture ${className}" style="--r:${(w / h).toFixed(3)}" href="${imageUrl(image.id)}" ${more.length ? html`data-more="${more.join("|")}"` : ""} aria-label="Open the picture: ${tidy(image.title)}"><img src="${thumbOf(image.file)}" width="${w}" height="${h}" loading="lazy" decoding="async" alt="" ${near ? html`srcset="${set(smallOf(image.file))} 240w, ${set(thumbOf(image.file))} 720w" sizes="80px" data-near` : sizes ? raw(`sizes="${sizes}"`) : ""}></a>`;
};
const set = (address) => address.replace(/[ ,]/g, encodeURIComponent); // spaces and commas mean something in a srcset
const nearby = new IntersectionObserver(
  (seen) => {
    for (const { target, isIntersecting } of seen) {
      if (!isIntersecting) continue;
      nearby.unobserve(target);
      target.sizes = "720px";
    }
  },
  { rootMargin: "10% 0px" },
);
document.addEventListener(
  "load",
  (e) => {
    if (!e.target.dataset || !("near" in e.target.dataset)) return;
    delete e.target.dataset.near;
    nearby.observe(e.target);
  },
  true,
);
export const listIn = (node) => [...new Set($$('a[href^="#records/image/"]', node).flatMap((a) => [imageIn(a.getAttribute("href")), ...(a.dataset.more || "").split("|")]).filter(Boolean))];

// ---------- The open viewer
let box = null;
const pairIn = (hash) => new URLSearchParams(String(hash).split("?")[1] || "").get("with") || "";
const address = (id, other) => imageUrl(id) + (other ? "?with=" + encodeURIComponent(other) : "");
const lost = () => message(box.main, "The records didn’t load. Check the connection.", () => location.reload());

// file: an image id or its file name. list: the ids to page through.
export async function openImage(file, list, { direct = false, opener = document.activeElement } = {}) {
  if (box) return show(file);
  const under = history.state?.key;
  const other = direct ? pairIn(location.hash) : "";
  // Opened from the search, it takes the place of the search in the history.
  if (!direct) history[history.state?.sheet ? "replaceState" : "pushState"]({ over: true }, "", imageUrl(file));
  settleAddress();
  // After a refresh, or a link followed before this file had loaded, the page the reader came from is still one step back.
  const cameFrom = direct && !!(history.state?.over || history.state?.from);
  open(list?.length ? [...new Set(list)] : [file], opener, under, direct, cameFrom);
  await fill(file, other);
}
async function fill(id, other) {
  const mine = box;
  try {
    await loadResearch();
  } catch {
    if (box === mine) lost();
    return;
  }
  if (box !== mine) return;
  mend();
  box.paired = !!history.state?.pair;
  show(id);
  if (other) compare(other);
}

const tool = (act, name, sign, extra = "") => html`<button type="button" class="btn plain only" data-do="${act}" aria-label="${name}" data-tip="${name}" ${raw(extra)}>${icon(sign)}</button>`;
function open(list, opener, under, direct, cameFrom) {
  const node = el(html`<dialog class="viewer" tabindex="-1" aria-label="Picture">
    <header class="vw-bar"><p class="vw-count soft" role="status"></p><div class="vw-acts">${tool("words", "About this picture", "info", 'aria-controls="vw-side"')}${tool("close", "Close", "x")}</div></header>
    <div class="vw-room">
      <button type="button" class="btn only vw-step prev" data-do="prev" aria-label="Previous picture" hidden>${icon("chevron-left")}</button>
      <button type="button" class="btn only vw-step next" data-do="next" aria-label="Next picture" hidden>${icon("chevron-right")}</button>
    </div>
    <aside class="vw-side" id="vw-side" aria-label="About this picture" hidden>
      <button type="button" class="vw-grip" aria-label="Show more or less"></button>
      <div class="vw-words" tabindex="-1"></div>
      <div class="vw-shut">${tool("words", "Close", "x")}</div>
    </aside>
  </dialog>`);
  $("#layer").append(node);
  box = { node, list, opener, under, direct, cameFrom, at: 0, image: null, second: null, paired: false, words: !narrow.matches && memory.get("viewer-words", true) };
  // The page behind a dialog can't show anything above it, so the names of the buttons come along.
  const tip = $("#tip");
  box.tip = tip && [tip, tip.parentNode];
  if (tip) node.append(tip);
  node.addEventListener("cancel", (e) => {
    e.preventDefault();
    stepOut();
  });
  // Some browsers close a dialog on a second Escape without asking.
  node.addEventListener("close", () => box?.node === node && leave());
  node.addEventListener("click", clicked);
  node.addEventListener("keydown", keys);
  node.showModal();
  box.main = pane($(".vw-room", node));
  box.active = box.main;
  layout();
  narrow.addEventListener("change", layout);
  node.focus({ preventScroll: true });
}
function clicked(e) {
  const b = e.target.closest("[data-do]");
  if (b) return ACTIONS[b.dataset.do](b);
  // A link beside the picture takes the picture’s place in the history, so Back returns to the page underneath.
  const link = e.target.closest('a[href^="#"]');
  if (!link || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  e.stopPropagation();
  const to = link.getAttribute("href");
  if (imageIn(to)) return show(imageIn(to));
  box.refocus = false;
  const steps = box.paired ? 1 : 0;
  close();
  if (!steps) return swap(to);
  // Two pictures are two steps. Go back over the second, then take the place of the first.
  addEventListener("popstate", () => swap(to), { once: true });
  passing = true;
  history.back();
}
let passing = false;
const paneOf = (b) => (box.second?.node.contains(b) ? box.second : box.main);
const ACTIONS = {
  in: (b) => (b ? paneOf(b) : box.active).cam.zoomBy(1.5),
  out: (b) => (b ? paneOf(b) : box.active).cam.zoomBy(1 / 1.5),
  fit: (b) => (b ? paneOf(b) : box.active).fit(true),
  turn: (b) => (b ? paneOf(b) : box.active).rotate(),
  words: () => {
    box.words = !box.words;
    if (!narrow.matches) memory.set("viewer-words", box.words);
    layout();
    if (narrow.matches) (box.words ? $(".vw-words", box.node) : $('[data-do="words"]', box.node)).focus({ preventScroll: true });
  },
  share: async () => (await import("./share.js")).share({ title: box.image ? tidy(box.image.title) : "" }),
  print: printPage,
  close: () => leave(),
  prev: () => step(-1),
  next: () => step(1),
  with: (b) => (box.second?.image?.id === b.dataset.id ? alone() : together(b.dataset.id)),
  alone: () => alone(),
  more: (b) => {
    const list = b.previousElementSibling;
    for (const li of $$("[hidden]", list)) li.hidden = false;
    b.remove();
  },
  copy: async (b) => {
    const from = $(b.dataset.from, box.node);
    const text = b.dataset.from === ".vw-reading" ? box.reading?.text() : from.innerText;
    const say = $("span", b);
    try {
      await navigator.clipboard.writeText(text);
      say.textContent = "Copied";
    } catch {
      getSelection().selectAllChildren(from);
      say.textContent = "Selected";
    }
    setTimeout(() => (say.textContent = "Copy"), 2000);
  },
};
const copyButton = (from) => html`<button type="button" class="btn" data-do="copy" data-from="${from}"><span aria-live="polite">Copy</span></button>`;
const step = (d) => box.list.length > 1 && !box.second && show(box.list[(box.at + d + box.list.length) % box.list.length]);

// Beside the picture on a laptop, a sheet over its lower part on a phone
let covered = 0;
function layout() {
  if (!box) return;
  const { node } = box;
  const side = $(".vw-side", node);
  $('.vw-acts [data-do="words"]', node).setAttribute("aria-expanded", String(box.words));
  if (narrow.matches) {
    if (!box.sheet && box.words) {
      side.hidden = false;
      const full = () => Math.round(innerHeight * 0.88);
      box.sheet = createSheet({
        node: side,
        handle: $(".vw-grip", side),
        body: $(".vw-words", side),
        stops: () => {
          side.style.height = full() + "px";
          return [0, Math.round(innerHeight * 0.52), full()];
        },
        onRest: (h, at) => {
          if (!box) return;
          covered = at === 1 ? h : covered;
          if (at) return box.main.settle();
          box.words = false;
          layout();
        },
      });
      box.sheet.to(1);
    } else if (box.sheet && !box.words) {
      const { sheet } = box;
      box.sheet = null;
      covered = 0;
      sheet.end();
      side.hidden = true;
      box.main.settle();
    }
    return;
  }
  if (box.sheet) {
    box.sheet.end();
    box.sheet = null;
    covered = 0;
  }
  side.removeAttribute("style");
  $(".vw-words", side).removeAttribute("style");
  side.hidden = !box.words;
}

// ---------- One picture on screen, with its own camera
const PAD = 12;
function pane(room, second = false) {
  const node = el(html`<section class="vw-pane">
    <div class="vw-stage" tabindex="0" role="group" aria-label="Picture"><div class="vw-world"><div class="vw-turn" ${second ? "" : "data-picture"}><img class="vw-thumb" alt="" draggable="false"><img class="vw-full" alt="" draggable="false"><i class="vw-line" hidden></i></div></div></div>
    <div class="vw-note" role="status" hidden></div>
    <footer class="vw-foot"><div class="vw-title"><p class="name"></p><p class="soft small"></p></div>
      <div class="vw-zoom" role="group" aria-label="Zoom">${tool("out", "Zoom out", "minus")}${tool("in", "Zoom in", "plus")}${tool("fit", "Show all of it", "maximize")}${tool("turn", "Rotate", "rotate-cw")}${second && tool("alone", "Stop comparing", "x")}</div></footer>
  </section>`);
  const stage = $(".vw-stage", node);
  const world = $(".vw-world", node);
  const [thumb, full] = [$(".vw-thumb", node), $(".vw-full", node)];
  const me = { node, stage, image: null, turn: 0, size: [4, 3], onTap: null };
  let slow;
  const turned = () => (me.turn % 180 ? [me.size[1], me.size[0]] : me.size);
  // The part of the stage that nothing lies over
  const inset = () => {
    if (!covered || second) return {};
    const r = stage.getBoundingClientRect();
    return { bottom: Math.max(0, Math.min(r.height - 80, r.bottom - (innerHeight - covered))) };
  };
  const view = () => {
    const s = me.cam.size();
    return { w: s.w, h: s.h - (inset().bottom || 0) };
  };
  const least = () => {
    const [w, h] = turned();
    const s = view();
    return Math.max(0.001, Math.min((s.w - 2 * PAD) / w, (s.h - 2 * PAD) / h, 2));
  };
  const most = () => Math.max(least() * 6, 2);
  const bounds = () => {
    const pad = PAD / me.cam.get().k;
    return [-pad, -pad, turned()[0] + pad, turned()[1] + pad];
  };
  me.zoomed = () => me.cam.get().k > least() * 1.01;
  me.shape = () => {
    const [w, h] = me.size;
    const [W, H] = turned();
    $(".vw-turn", node).style.cssText = `width:${w}px;height:${h}px;left:${(W - w) / 2}px;top:${(H - h) / 2}px;transform:rotate(${me.turn}deg)`;
  };
  // Whether the picture is shown whole. Measured against the room it was last placed in: when the room itself
  // changes, the reader hasn't zoomed.
  let whole = true;
  let fitted = 1;
  me.fit = (animate) => {
    const [w, h] = turned();
    const s = view();
    const k = least();
    fitted = k;
    // A strip cut from a wide page would be a thin line. Start at a readable height, from its left edge.
    if (!animate && w / h > 5 && h * k < 110) {
      const near = clamp(130 / h, k, 1.5);
      return me.cam.moveTo({ k: near, x: PAD, y: (s.h - h * near) / 2 }, { animate: false });
    }
    me.cam.moveTo({ k, x: (s.w - w * k) / 2, y: (s.h - h * k) / 2 }, { animate });
  };
  const keep = () => ((fitted = least()), me.cam.rest?.());
  me.settle = () => (whole ? me.fit(true) : keep());
  me.rotate = () => {
    me.turn = (me.turn + 90) % 360;
    me.shape();
    me.fit(false);
  };
  // Where a box on the picture, in parts of its width and height, is now
  const place = ([x, y, w, h]) => {
    const [a, b] = me.size;
    const [X, Y, W, H] = [x * a, y * b, w * a, h * b];
    return { 0: [X, Y, W, H], 90: [b - Y - H, X, H, W], 180: [a - X - W, b - Y - H, W, H], 270: [Y, a - X - W, H, W] }[me.turn];
  };
  // Outline a line of the text, and bring it into view without swinging the picture about.
  me.mark = ({ box: at, tilt = 0 } = {}, { closer = false } = {}) => {
    const line = $(".vw-line", node);
    line.hidden = !at;
    if (!at) return;
    const lean = Math.atan((tilt * me.size[1]) / (at[2] * me.size[0]));
    line.style.cssText = `left:${at[0] * 100}%;top:${at[1] * 100}%;width:${at[2] * 100}%;height:${at[3] * 100}%${tilt ? `;transform:skewY(${lean.toFixed(5)}rad)` : ""}`;
    const [x, y, w, h] = place([at[0], at[1] - Math.abs(tilt) / 2, at[2], at[3] + Math.abs(tilt)]);
    const s = view();
    const c = me.cam.get();
    const inView = c.x + x * c.k >= 0 && c.y + y * c.k >= 0 && c.x + (x + w) * c.k <= s.w && c.y + (y + h) * c.k <= s.h;
    if (inView && !closer) return;
    const room = Math.min((s.w * 0.92) / w, (s.h * 0.5) / h, most());
    const k = closer ? clamp(Math.max(c.k, room), least(), Math.max(room, least())) : c.k;
    if (inView && Math.abs(k / c.k - 1) < 0.05) return;
    // A line longer than the screen starts at its beginning.
    const left = w * k > s.w * 0.96 ? PAD * 2 - x * k : s.w / 2 - (x + w / 2) * k;
    whole = k <= least() * 1.01;
    const pad = PAD / k;
    me.cam.moveTo(settle({ k, x: left, y: s.h / 2 - (y + h / 2) * k }, [-pad, -pad, turned()[0] + pad, turned()[1] + pad], { ...me.cam.size(), inset: inset() }));
  };
  // From a point on the stage to parts of the picture
  me.under = (p) => {
    const c = me.cam.get();
    const [a, b] = me.size;
    const [X, Y] = [(p.x - c.x) / c.k, (p.y - c.y) / c.k];
    const [x, y] = { 0: [X, Y], 90: [Y, b - X], 180: [a - X, b - Y], 270: [a - Y, X] }[me.turn];
    return [x / a, y / b];
  };
  me.show = (image) => {
    clearTimeout(slow);
    Object.assign(me, { image, turn: 0, size: sizeOf(image.file) });
    const name = tidy(image.title);
    stage.setAttribute("aria-label", name);
    $(".vw-title .name", node).textContent = name;
    $(".vw-title .soft", node).textContent = under(image);
    me.mark();
    message(me, "");
    full.removeAttribute("src");
    full.classList.remove("ready");
    thumb.classList.remove("ready");
    const mine = () => box && me.image === image && node.isConnected;
    thumb.onload = () => mine() && thumb.classList.add("ready");
    thumb.src = thumbOf(image.file);
    if (thumb.complete && thumb.naturalWidth) thumb.classList.add("ready");
    me.shape();
    me.fit(false);
    const load = () => {
      clearTimeout(slow);
      slow = setTimeout(() => mine() && message(me, "Loading the full picture"), 700);
      full.src = image.file;
    };
    full.onload = () => {
      if (!mine()) return;
      clearTimeout(slow);
      message(me, "");
      full.classList.add("ready");
      if (!research.sizes?.[image.file]) {
        me.size = [full.naturalWidth, full.naturalHeight];
        me.shape();
        me.fit(false);
      }
    };
    full.onerror = () => {
      if (!mine() || !full.getAttribute("src")) return;
      clearTimeout(slow);
      message(me, thumb.classList.contains("ready") ? "The full picture didn’t load. This is a smaller copy." : "This picture didn’t load.", () => {
        full.removeAttribute("src");
        message(me, "");
        if (!thumb.classList.contains("ready")) thumb.src = thumbOf(image.file) + "?again";
        load();
      });
    };
    load();
  };
  me.end = () => {
    clearTimeout(slow);
    watch.disconnect();
    me.cam.end();
    node.remove();
  };

  room.append(node);
  me.cam = createCamera(stage, {
    bounds,
    limits: () => [least(), most()],
    inset,
    wheel: "pan",
    onMove: (c) => {
      world.style.transform = `translate(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px) scale(${c.k.toFixed(5)})`;
      world.style.setProperty("--one", 1 / c.k + "px");
      if (!me.cam) return;
      const more = me.zoomed();
      whole = c.k <= fitted * 1.01;
      stage.classList.toggle("zoomed", more);
      for (const act of ["out", "fit"]) $(`[data-do="${act}"]`, node).disabled = !more;
      $('[data-do="in"]', node).disabled = c.k >= most() * 0.999;
    },
    onTap: (p) => me.onTap?.(me.under(p)),
  });
  node.addEventListener("pointerdown", () => box && (box.active = me));
  node.addEventListener("focusin", () => box && (box.active = me));
  // When the room changes, a picture shown whole stays whole.
  const watch = new ResizeObserver(() => requestAnimationFrame(() => box && node.isConnected && me.image && (whole || me.cam.get().k < least() ? me.fit(false) : keep())));
  watch.observe(stage);
  gestures(me, stage);
  return me;
}
function gestures(me, stage) {
  // A mouse wheel zooms at the pointer. Two fingers on a trackpad move the picture.
  stage.parentNode.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.deltaX || !stage.contains(e.target)) return;
      if (!(e.deltaMode || (e.wheelDeltaY && Math.abs(e.wheelDeltaY) % 120 === 0))) return;
      e.preventDefault();
      e.stopPropagation();
      const r = stage.getBoundingClientRect();
      me.cam.zoomBy(Math.exp(-Math.sign(e.deltaY) * 0.28), e.clientX - r.left, e.clientY - r.top, false);
    },
    { capture: true, passive: false },
  );
  // Double tap and double click: closer, and back to the whole picture. The camera has already started to zoom in by then.
  let kind = "mouse";
  let tap = { t: 0 };
  let start = null;
  const fingers = new Set();
  const twice = () => me.zoomed() && me.fit(true);
  stage.parentNode.addEventListener("dblclick", (e) => kind !== "mouse" && stage.contains(e.target) && e.stopPropagation(), true);
  stage.addEventListener("dblclick", twice);
  stage.addEventListener("pointerdown", (e) => {
    kind = e.pointerType;
    fingers.add(e.pointerId);
    start = fingers.size === 1 && kind !== "mouse" && !me.zoomed() ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
  });
  const end = (e) => {
    fingers.delete(e.pointerId);
    if (kind === "mouse" || fingers.size) return;
    const from = start;
    start = null;
    if (e.type === "pointercancel") return;
    const [dx, dy] = from ? [e.clientX - from.x, e.clientY - from.y] : [0, 0];
    if (from && Math.hypot(dx, dy) > 40) {
      if (box.second) return;
      // A whole picture can be pushed aside for the next one, or down to put it away.
      if (Math.abs(dx) > Math.abs(dy) * 1.4 && (Math.abs(dx) > 70 || e.timeStamp - from.t < 260)) return step(dx < 0 ? 1 : -1);
      if (dy > 110 && dy > Math.abs(dx) * 1.4) return leave();
      return;
    }
    if (e.timeStamp - tap.t < 300 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30) {
      tap = { t: 0 };
      return twice();
    }
    tap = { t: e.timeStamp, x: e.clientX, y: e.clientY };
  };
  stage.addEventListener("pointerup", end);
  stage.addEventListener("pointercancel", end);
}
function message(where, text, retry) {
  const note = $(".vw-note", where.node);
  note.hidden = !text;
  note.replaceChildren(...(text ? [el(html`<span>${text}</span>`)] : []));
  if (!retry) return;
  const b = el(html`<button type="button" class="link">Try again</button>`);
  b.onclick = retry;
  note.append(b);
}

// ---------- Which picture
function show(id) {
  const image = findImage(id);
  const { node } = box;
  if (box.second && image !== box.image) unpair();
  if (!image) {
    box.image = null;
    node.classList.add("vw-none");
    $(".vw-words", node).innerHTML = String(html`<h2 class="heading">We can’t find that picture</h2><p class="soft">The address may be out of date.</p>`);
    return message(box.main, "We can’t find that picture. The address may be out of date.");
  }
  node.classList.remove("vw-none");
  let at = box.list.findIndex((x) => findImage(x) === image);
  if (at < 0) at = box.list.push(image.id) - 1;
  Object.assign(box, { at, image });
  record();
  const many = box.list.length > 1;
  const name = tidy(image.title);
  node.setAttribute("aria-label", name);
  $(".vw-count", node).textContent = many ? `${at + 1} of ${box.list.length}` : "";
  for (const b of $$(".vw-step", node)) b.hidden = !many;
  const words = $(".vw-words", node);
  words.replaceChildren(el(html`<div>${about(image)}</div>`));
  words.scrollTop = 0;
  box.main.show(image);
  box.reading = reading(image, $("[data-reading]", words));
  say(many ? `${name}, ${at + 1} of ${box.list.length}` : name);
  // Have the neighbours ready.
  if (many && !navigator.connection?.saveData)
    for (const d of [1, -1]) {
      const other = findImage(box.list[(at + d + box.list.length) % box.list.length]);
      if (other) new Image().src = thumbOf(other.file);
    }
}
// Browsers limit how often an address may change, and a held arrow key would pass that limit.
function record() {
  clearTimeout(box.address);
  const was = location.hash;
  const { image } = box;
  box.address = setTimeout(() => {
    if (box?.image !== image || location.hash !== was) return;
    const now = address(image.id, box.second?.image.id);
    if (now !== was) (history.replaceState(history.state, "", now), settleAddress());
    noted();
  }, 120);
}

// ---------- Two pictures at once
// Back takes the second one away again, so it is a step of its own.
function together(id) {
  const other = findImage(id);
  if (!other || !box.image) return;
  clearTimeout(box.address);
  if (box.second) (history.replaceState(history.state, "", address(box.image.id, other.id)), settleAddress());
  else {
    history.replaceState(history.state, "", address(box.image.id));
    history.pushState({ over: true, pair: true }, "", address(box.image.id, other.id));
    settleAddress();
    box.paired = true;
  }
  compare(other.id);
  if (narrow.matches && box.words) ACTIONS.words();
}
function compare(id) {
  const other = findImage(id);
  if (!other || other === box.image) return;
  box.node.classList.add("vw-two");
  for (const b of $$(".vw-step", box.node)) b.hidden = true;
  box.second ??= pane($(".vw-room", box.node), true);
  box.second.show(other);
  paintPair();
  say(`Beside it: ${tidy(other.title)}`);
}
function unpair() {
  if (!box?.second) return;
  box.second.end();
  box.second = null;
  box.paired = false;
  box.active = box.main;
  box.node.classList.remove("vw-two");
  for (const b of $$(".vw-step", box.node)) b.hidden = box.list.length < 2;
  paintPair();
}
const paintPair = () => $$('[data-do="with"]', box.node).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === box.second?.image.id)));
function alone() {
  if (box.paired) return history.back(); // the address change below puts it away
  unpair();
  record();
}
// Other pictures of the same record, the same source or the same people, and why each is offered
function related(image) {
  const peopleOf = (i) => new Set([...(i.people || []), ...documentsWith(i.id).flatMap((d) => d.people || [])].filter((id) => P[id]).map((id) => P[id].person.id));
  const who = peopleOf(image);
  const docs = documentsWith(image.id);
  const kept = (research.archive || []).filter((a) => a.pages.some((p) => p.image === image.id));
  const out = [];
  for (const other of research.images) {
    if (other.id === image.id || other.file === image.file) continue;
    const same = docs.some((d) => d.images.includes(other.id)) || kept.some((a) => a.pages.some((p) => p.image === other.id));
    const source = (image.sources || []).some((s) => other.sources?.includes(s));
    const shared = same || source ? [] : [...peopleOf(other)].filter((id) => who.has(id));
    if (!same && !source && !shared.length) continue;
    out.push({ other, rank: same ? 0 : source ? 1 : 2, n: shared.length, why: same ? "Same record" : source ? "Same source" : `Also ${shared.slice(0, 2).map((id) => curl(P[id].short)).join(" and ")}${shared.length > 2 ? ` and ${shared.length - 2} more` : ""}` });
  }
  return out.sort((a, b) => a.rank - b.rank || b.n - a.n);
}

// ---------- What the picture is, what it says, and whom it is about: only what the records hold
const citedBy = (image) => [...new Set([...(image.sources || []), ...documentsWith(image.id).flatMap((d) => d.sources.slice(0, 1))])].map((id) => research.byId[id]).filter(Boolean);
const dateOf = (image) => String(image.year || documentsWith(image.id).map((d) => d.year).find(Boolean) || citedBy(image).map((s) => s.year).find(Boolean) || "");
// Date and repository, under the picture. A long account of where it is kept stays in the panel.
const under = (image) => {
  const where = tidy(citedBy(image).map((s) => s.where).find(Boolean) || "");
  return [dateOf(image), where.length <= 90 && where].filter(Boolean).join(", ");
};
const ofResearch = (s) => tidy(String(s || "").replace(/(?:#\d+\/)*#\d+ (?=\p{Lu})/gu, "").replace(/\s*\(#\d+\)/g, "").replace(/\s*\([bc]\d+\)/g, ""));
const FEW = 5;
const some = (items, draw) => html`<ul>${items.map((x, i) => html`<li ${i >= FEW ? raw("hidden") : ""}>${draw(x)}</li>`)}</ul>${items.length > FEW && html`<button type="button" class="btn" data-do="more">Show all ${items.length}</button>`}`;
function about(image) {
  const docs = documentsWith(image.id);
  const kept = (research.archive || []).filter((a) => a.pages.some((p) => p.image === image.id));
  const told = stories.filter((s) => s.images.includes(image.id));
  const cites = citedBy(image);
  const read = cites.map((s) => [s, beyond(s, image)]).filter(([, text]) => text.length);
  const people = [...new Set([...(image.people || []), ...docs.flatMap((d) => d.people || [])].filter((id) => P[id]).map((id) => P[id].person.id))];
  // What the family record says happened, where it cites this source. Nothing is said about the living.
  const events = everyone.flatMap(({ person }) => (person.living ? [] : person.events.filter((e) => cites.some((s) => e.sources?.includes(s.id))).map((e) => [person, e])));
  const near = related(image);
  const part = (title, content, extra = "", kind = "") => html`<section class="section ${kind}"><div class="vw-head"><h3>${title}</h3>${extra}</div>${content}</section>`;
  const row = (href, name, note) => html`<a class="pair" href="${href}"><span class="name">${tidy(name)}</span>${note && html`<span>${tidy(note)}</span>`}</a>`;
  const kind = [image.kind, dateOf(image), image.group && sentence(image.group) !== sentence(image.kind) ? tidy(branchLabel(image.group)) + (/family|branch|line/i.test(image.group) ? "" : " family") : ""].filter(Boolean).join(", ");
  const says = [...new Set([image.caption, ...docs.map((d) => d.text)].filter(Boolean).map(tidy))];
  const rights = [...new Set([...cites.map((s) => s.rights), ...kept.map((a) => a.rights)].filter(Boolean))];
  return html`<header class="vw-top"><h2 class="heading">${tidy(image.title)}</h2>${kind && html`<p class="soft">${kind}</p>`}</header>
    ${cutNote(image.file) && html`<p>${cutNote(image.file)}</p>`}
    ${image.unlisted && html`<p class="soft">No title, date or credit is recorded for this picture. Its name comes from the file.</p>`}
    ${says.map((t) => html`<p>${t}</p>`)}
    ${read.map(([s, text], i) => part("Transcription", html`<div class="vw-script" data-script="${i}">${text.map((t) => html`<p>${curl(t)}</p>`)}</div>${s.images.length > 1 && html`<p class="soft small">This covers all ${s.images.length} pictures of the source.</p>`}`, copyButton(`[data-script="${i}"]`)))}
    <div data-reading></div>
    <div class="buttons noprint">${/^https?:/.test(image.url || "") && html`<a class="btn" href="${image.url}" target="_blank" rel="noopener noreferrer">Open the original${icon("external-link")}</a>`}<a class="btn" href="${image.file}" download>${icon("download")}Download</a><button type="button" class="btn" data-do="share">${icon("share")}Share</button><button type="button" class="btn" data-do="print">${icon("printer")}Print</button></div>
    ${near.length > 0 && part("Compare with", some(near, ({ other, why }) => html`<button type="button" class="item two" data-do="with" data-id="${other.id}" aria-pressed="false"><img class="vw-mini" src="${smallOf(other.file)}" alt="" loading="lazy" decoding="async"><span class="grow"><span class="name">${tidy(other.title)}</span><small>${why}</small></span></button>`), "", "noprint")}
    ${people.length > 0 && part("People", people.map((id) => personRow(P[id])))}
    ${events.length > 0 && part("Used for", some(events, ([p, e]) => html`<a class="pair vw-event" href="#person/${p.id}"><span class="name">${curl(P[p.id].short)}</span><span>${tidy([cap(e.type || ""), e.date, e.place].filter(Boolean).join(", "))}</span></a>`), "", "noprint")}
    ${cites.map((s, i) => part(cites.length > 1 ? `Source ${i + 1} of ${cites.length}` : "Source", html`<a class="pair vw-event" href="#records/source/${encodeURIComponent(s.id)}"><span class="name">${ofResearch(s.title)}</span><span>${tidy(s.where)}</span></a>${indexed(s) && html`<dl class="vw-facts">${indexed(s).map(([k, v]) => html`<div><dt>${k}</dt><dd>${curl(v)}</dd></div>`)}</dl>`}${s.citation && html`<p class="vw-cite" data-cite="${i}">${ofResearch(s.citation)}</p>`}${(s.significance || (!says.length && s.summary)) && html`<p class="soft">${ofResearch(s.significance || s.summary)}</p>`}`, s.citation && copyButton(`[data-cite="${i}"]`)))}
    ${rights.length > 0 && part("Rights", rights.map((r) => html`<p>${tidy(r)}</p>`))}
    ${docs.length + kept.length > 0 && part("Record", html`${docs.map((d) => row(`#records/document/${docKey(d)}`, d.title, String(d.year)))}${kept.map((a) => row(`#records/item/${a.id}`, a.title))}`, "", "noprint")}
    ${told.length > 0 && part(told.length > 1 ? "In these stories" : "In this story", told.map((s) => row(s.url, s.title)), "", "noprint")}
    ${(image.facts || []).map(([k, v]) => part(k, html`<p>${tidy([v].flat().join(", "))}</p>`))}`;
}

// ---------- A transcription in the research
/* An index gives facts: "Patent #717.0 | Grantee: Marksbury, John | Grant Book & Pg: B 238". They make a list: [[name, value]].
   null for anything that is written out as text. */
export function indexed({ transcription }) {
  const parts = String(transcription || "").split(/\s*\|\s*/).filter(Boolean);
  const pairs = parts.map((t) => t.match(/^(Patent) #\s*(.+)$/) || t.match(/^(\p{L}[^:|]{1,30}):\s+(.+)$/su)).filter(Boolean);
  if (parts.length < 3 || pairs.length < parts.length) return null;
  return pairs.map(([, name, value]) => [sentence(name.replace(/ & Pg\b/, " and page")), value.replace(/^(\d+)\.0$/, "$1")]);
}
const wordsOf = (text) => String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
// Where the lines on the picture can be pressed they are the transcription. What it has beyond them stays: one paragraph for each run of it.
function beyond(source, image) {
  if (!source.transcription || indexed(source)) return [];
  const whole = String(source.transcription).split(/\n+/);
  const lines = shownLines(research.readings?.[image.file]).lines;
  if (!lines.length) return whole;
  const known = new Set(lines.flatMap((l) => wordsOf(`${l.text} ${l.english || ""}`)));
  const out = [];
  let run = null;
  for (const piece of whole.flatMap((t) => t.split(/(?<=[.;:]["”’']?) +|(?<= [|/]) +/))) {
    const words = wordsOf(piece).filter((w) => w.length > 2);
    if (!words.length || words.filter((w) => known.has(w)).length >= words.length * 0.6) run = null;
    else if (run === null) run = out.push(piece) - 1;
    else out[run] += " " + piece;
  }
  return out;
}

// ---------- What it says: read by a computer, line by line, and never mixed with the research
const LANGUAGES = { en: "English", de: "German", la: "Latin", fr: "French", nl: "Dutch" };
const cellsOf = (text) => text.split("|").map((t) => t.trim());
// What could not be read is quieter than what could.
const doubtful = (text) => String(text).split(/(\[[^\]]*\])/).map((t) => (/^\[.*\]$/.test(t) ? html`<span class="vw-doubt">${t}</span>` : t));
// Rows with the same number of cells are one table when the first of them names its columns. Forms are written
// the same way, "Sex: Male | Color: White", and there the first row names nothing. In doubt a row is shown as it is:
// a value beside the wrong name would be a false reading.
const labelled = (c) => /^[^:]*\p{L}[^:]*:\s*\S/u.test(c);
const naming = (cells) => cells.every((c) => /\p{L}/u.test(c) && !/[:[]/.test(c)) && (cells.length > 2 || /^(line|no\.|name)/i.test(cells[0]));
function tables(lines) {
  const heads = new Map();
  const sizes = new Map();
  for (const l of lines) {
    const cells = cellsOf(l.text);
    if (cells.length > 1) sizes.set(cells.length, [...(sizes.get(cells.length) || []), [l, cells]]);
  }
  for (const [n, rows] of sizes) {
    if (rows.some(([, cells]) => cells.filter(labelled).length * 2 >= n)) continue;
    let head = naming(rows[0][1]) ? rows[0] : null;
    for (const row of rows.slice(1)) {
      if (!head) break;
      // The same table may begin again further down.
      if (row[1][0] === head[1][0] && naming(row[1])) head = row;
      else heads.set(row[0], head[0]);
    }
  }
  return heads;
}
// The number of a column or a question belongs to the form: "7 Name", "17. Informant: …"
const MONTH = "(?:Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sept?|Oct|Nov|Dec)";
const unnumbered = (name) => name.replace(new RegExp(`^(?:\\d{1,2}[a-z]?\\.?|[a-z]\\.) (?=\\p{Lu})(?!${MONTH}\\b)`, "u"), "");
const spokenCell = (c) => (labelled(c) ? unnumbered(c) : c);
// A line whose words were all left out has nothing to show: "15 | [not transcribed]", "The cause of death: [not transcribed]".
const LEFT_OUT = /\[not transcribed\]/gi;
const silent = (text) => text.search(LEFT_OUT) >= 0 && cellsOf(text).every((c) => /^(?:\d{0,3}|[^:]*:)$/.test(c.replace(LEFT_OUT, "").trim()));
function shownLines(found) {
  const all = found?.lines || [];
  const heads = tables(all);
  const said = new Set(heads.values());
  const lines = all.filter((l) => !said.has(l) && !silent(l.text));
  return { heads, lines, titles: new Set(lines.map((l) => heads.get(l)).filter(Boolean)) };
}
// What the reading says of itself, without the sentence on lines that are not shown
const noteOf = (found) => curl(String(found.about || "").replace(/[^.]*\[not transcribed\][^.]*\.\s*/gi, "").trim());
// The lines as they are shown. The row of headings is said again beside every value, so it is left out itself.
function linesOf(found, version, wrap) {
  const of = (l) => (version === "english" ? l.english || l.text : l.text);
  const { heads, lines } = shownLines(found);
  return lines
    .map((l) => {
      const i = found.lines.indexOf(l);
      const cells = cellsOf(of(l)).map(spokenCell);
      const names = heads.has(l) ? cellsOf(of(heads.get(l))).map(unnumbered) : [];
      const what = names.length === cells.length ? html`<span class="vw-cells">${cells.map((c, n) => (c && !silent(c) ? html`<span><span class="soft small">${names[n]}</span> <span>${doubtful(c)}</span></span>` : ""))}</span>` : cells.length > 1 ? html`<span class="vw-row">${cells.map((c) => html`<span>${doubtful(c)}</span> `)}</span>` : doubtful(cells[0]);
      return html`<li>${wrap(what, i)}</li>`;
    })
    .join("");
}
const inEnglish = ({ language = "en", lines }) => language !== "en" && lines.some((l) => l.english);
const languages = (language, value, onChange) => segmented({ label: "Language", options: [{ value: "text", label: LANGUAGES[language] || "Original" }, { value: "english", label: "English" }], value, onChange: (v) => (memory.set("viewer-english", v === "english"), onChange(v)) });
// A PDF can’t be drawn on here, so its reading stands on the record’s own page, without outlines.
export function readingOf(file, name = "What it says") {
  const found = research.readings?.[file];
  if (!shownLines(found).lines.length) return null;
  const foreign = inEnglish(found);
  let version = foreign && memory.get("viewer-english", false) ? "english" : "text";
  const part = el(html`<section class="vw-said"><h2 class="subheading">${name}</h2>${noteOf(found) && html`<p class="soft">${noteOf(found)}</p>`}<ol class="vw-reading"></ol><p class="soft small">Read by computer. Check it against the document.</p></section>`);
  const draw = () => {
    $("ol", part).lang = version === "english" ? "en" : found.language || "en";
    $("ol", part).innerHTML = linesOf(found, version, (what) => html`<div>${what}</div>`);
  };
  if (foreign) $("ol", part).before(languages(found.language, version, (v) => ((version = v), draw())));
  draw();
  return part;
}
function reading(image, slot) {
  const found = research.readings?.[image.file];
  box.main.onTap = null;
  const { lines: seen, titles } = shownLines(found);
  if (!seen.length || !slot) return null;
  const { lines, language = "en" } = found;
  const foreign = inEnglish(found);
  let version = foreign && memory.get("viewer-english", false) ? "english" : "text";
  let chosen = -1;
  const part = el(html`<section class="section"><div class="vw-head"><h3>What it says</h3>${copyButton(".vw-reading")}</div>${noteOf(found) && html`<p class="soft">${noteOf(found)}</p>`}<ol class="vw-reading"></ol><p class="soft small">Read by computer. Check it against the image.</p></section>`);
  const list = $("ol", part);
  const of = (l) => (version === "english" ? l.english || l.text : l.text);
  const draw = () => {
    list.lang = version === "english" ? "en" : language;
    list.innerHTML = linesOf(found, version, (what, i) => html`<button type="button" data-line="${i}" aria-pressed="${String(i === chosen)}">${what}</button>`);
  };
  const pick = (i, opts) => {
    chosen = i;
    for (const b of $$("[data-line]", list)) b.setAttribute("aria-pressed", String(+b.dataset.line === i));
    box.main.mark(lines[i], opts);
  };
  if (foreign) {
    const seg = languages(language, version, (next) => ((version = next), draw()));
    $(".vw-head", part).after(seg);
  }
  draw();
  list.addEventListener("click", (e) => {
    const b = e.target.closest("[data-line]");
    if (!b) return;
    pick(+b.dataset.line === chosen ? -1 : +b.dataset.line, { closer: true });
  });
  // Pointing at a line shows where it is; pressing goes there.
  list.addEventListener("pointerover", (e) => {
    const b = e.pointerType === "mouse" && e.target.closest("[data-line]");
    if (b) box.main.mark(lines[+b.dataset.line]);
  });
  list.addEventListener("pointerleave", () => box?.main.mark(lines[chosen]));
  box.main.onTap = ([x, y]) => {
    // The smallest box under the finger, where boxes lie over each other
    const within = ({ box: b, tilt = 0 }) => {
      const down = y - (tilt * (x - b[0] - b[2] / 2)) / b[2]; // where the line leans
      return x >= b[0] && down >= b[1] && x <= b[0] + b[2] && down <= b[1] + b[3];
    };
    const hit = seen.filter((l) => l.box && within(l)).map((l) => [l.box, lines.indexOf(l)]).sort((a, b) => a[0][2] * a[0][3] - b[0][2] * b[0][3])[0];
    if (!hit) return pick(-1);
    pick(hit[1]);
    if (!box.words) return;
    $(`[data-line="${hit[1]}"]`, list)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  slot.replaceWith(part);
  // On paper there is no switch, so a foreign text is there in both languages.
  const copied = (l) => cellsOf(of(l)).map(titles.has(l) ? unnumbered : spokenCell).join(" | ");
  return { text: () => lines.filter((l) => seen.includes(l) || titles.has(l)).map(copied).join("\n"), both: foreign && seen.map((l) => [l.text, l.english]) };
}

function keys(e) {
  if (e.key === "Escape") {
    e.preventDefault();
    return stepOut();
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const inWords = e.target.closest(".vw-side");
  // Arrow keys belong to the switch while it has the focus.
  if (e.defaultPrevented || e.target.closest(".seg")) return;
  const arrow = { ArrowLeft: [90, 0], ArrowRight: [-90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] }[e.key];
  if (arrow && inWords && arrow[1]) return;
  const now = box.active;
  if (arrow && now.image && now.zoomed()) {
    const c = now.cam.get();
    const w = now.turn % 180 ? now.size[1] : now.size[0];
    // At the edge of the picture the arrow keys carry on to the next one.
    const more = arrow[0] > 0 ? c.x < 0 : c.x + w * c.k > now.cam.size().w;
    if (arrow[1] || more) return e.preventDefault(), now.cam.panBy(...arrow);
  }
  const act = { ArrowLeft: "prev", ArrowRight: "next", PageUp: "prev", PageDown: "next", "+": "in", "=": "in", "-": "out", _: "out", 0: "fit", r: "turn", i: "words" }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!act || !box.image || (inWords && e.key.startsWith("Page"))) return;
  e.preventDefault();
  ACTIONS[act]();
}

// ---------- Leaving
// Escape puts away one thing at a time: the sheet, the second picture, the viewer.
function stepOut() {
  if (box.sheet) return ACTIONS.words();
  if (box.second) return alone();
  leave();
}
function close() {
  const { node, opener, main, second, sheet, tip, refocus = true } = box;
  clearTimeout(box.address);
  box = null;
  covered = 0;
  narrow.removeEventListener("change", layout);
  main?.end();
  second?.end();
  sheet?.end();
  if (tip) {
    tip[0].hidden = true;
    tip[1].append(tip[0]);
  }
  node.close();
  node.remove();
  if (refocus && opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
}
function leave() {
  if (!box) return;
  if (!box.direct || box.cameFrom) return history.go(box.paired ? -2 : -1); // the address change below closes it
  const back = box.back || "#records";
  close();
  replace(back);
}
// Where closing goes when the picture was opened from its own address.
export const closeTo = (hash) => {
  if (box) box.back = hash;
};

// ---------- On paper: the picture as large as the page allows, and under it what it says and where it is from
document.addEventListener("printsoon", (e) => {
  if (!box?.image) return;
  box.paper = [box.image, box.second?.image].filter(Boolean).map((i) => Object.assign(new Image(), { src: i.file, alt: "" }));
  e.detail.wait.push(...box.paper.map((x) => x.decode().catch(() => {})));
});
document.addEventListener("printout", (e) => {
  if (!box?.image) return;
  const words = $(".vw-words > div", box.node).cloneNode(true);
  for (const x of $$("[hidden]", words)) x.hidden = false;
  // An empty cell of a form is worth no ink.
  for (const x of $$(".vw-cells > span, .vw-row > span", words)) if (/^\W*blank\W*$/i.test((x.children[1] || x).textContent)) x.hidden = true;
  if (box.reading?.both) $(".vw-reading", words)?.replaceChildren(...box.reading.both.map(([text, english]) => el(html`<li><div>${text}${english && html`<br><i>${english}</i>`}</div></li>`)));
  const node = el(html`<div class="vw-words"></div>`);
  const figure = (picture) => {
    const f = document.createElement("figure");
    f.append(picture);
    return f;
  };
  node.append(...(box.paper || [Object.assign(new Image(), { src: box.image.file, alt: "" })]).map(figure), words);
  e.detail.paper = { node, url: pageLink(imageUrl(box.image.id)) };
});

document.addEventListener("click", (e) => {
  const link = e.target.closest?.('a[href^="#records/image/"]');
  if (!link || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button || link.target) return;
  e.preventDefault();
  openImage(imageIn(link.getAttribute("href")), listIn(link.closest("[data-gallery]") || $("#view")), { opener: link });
});
// Runs before the router (capture), so the page underneath stays exactly as it is.
addEventListener("hashchange", arrive, true);
function arrive(e) {
  if (passing) {
    // On the way over the second picture to a page
    passing = false;
    e.stopImmediatePropagation();
    return;
  }
  const id = imageIn(location.hash);
  if (box) {
    if (id) {
      e.stopImmediatePropagation();
      const other = pairIn(location.hash);
      if (findImage(id) !== box.image) show(id);
      if (!other) unpair();
      else if (box.second?.image.id !== other) compare(other);
      box.paired = !!history.state?.pair;
      return;
    }
    const same = !box.direct && history.state?.key === box.under;
    if (!same) box.refocus = false;
    close();
    if (same) e.stopImmediatePropagation();
  } else if (id && $("#view").childElementCount) {
    // Forward, or a typed address: over the page that is already there.
    e.stopImmediatePropagation();
    history.replaceState({ over: true, pair: history.state?.pair }, "");
    settleAddress();
    const list = listIn($("#view"));
    open(list.includes(id) ? list : [id], null, forwardFrom, false, false);
    fill(id, pairIn(location.hash));
  }
}
// The entry the reader is on, for the case where they come Forward to a picture.
let forwardFrom;
addEventListener("popstate", () => {
  if (!imageIn(location.hash)) forwardFrom = history.state?.key;
});
