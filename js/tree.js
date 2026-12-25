// The first page: the family as a tree, a fan or a timeline. The person, the family and the filter carry over between them.
import { $, $$, calm, clamp, el, html, icon, memory, say, touch } from "./dom.js";
import { P, everyone, genOf, isAbove, levels, lineStyle, lineTo, maxGen, parentsOf } from "./model.js";
import { cap, curl, plural } from "./names.js";
import { createCamera } from "./camera.js";
import { createSheet } from "./sheet.js";
import { createChart } from "./tree-chart.js";
import { paperFan, paperLives, paperTree } from "./tree-print.js";
import { createFan } from "./tree-fan.js";
import { createLives } from "./tree-lives.js";
import { personPanel } from "./panel.js";
import { clearFilter, filterButton, filterChips, filtered, isFiltered, matcher, onFilter } from "./filter.js";
import { closePopover, copyLink, menu, popover, printPage, segmented, select, sideways, toast, toggleRow, upright } from "./ui.js";
import { go, params, replace, setParams } from "./router.js";
import { SITE } from "./site.js";
import { looked, toggleSaved, isSaved, you } from "./you.js";
import { OVER } from "./reset.js";

const FOOT = 60; // on a phone held upright, the tools that float under the thumb
const shape = () => (upright.matches ? "upright" : sideways.matches ? "sideways" : "wide");
const VIEWS = [
  { value: "tree", label: "Tree" },
  { value: "fan", label: "Fan" },
  { value: "time", label: "Timeline" },
];
let page = null;

// #family, #family/12, #branch/4, #branch/4/69. Old addresses such as #family/all still open the tree.
function readAddress(args, name) {
  const [a, b] = args.map((x) => +x || 0);
  let base = name === "branch" && P[a] ? a : 1;
  let selected = name === "branch" ? b : a;
  const lost = [name === "branch" ? a : 0, selected].some((id) => id > 0 && !P[id]);
  if (!P[selected]) selected = 0;
  if (selected && !isAbove(selected, base)) base = 1;
  return { base, selected, lost };
}
// An address with a number nobody has: say so, and do not pass it on.
function explain({ base, lost }) {
  if (!lost) return;
  replace(address(base, 0));
  toast("We couldn’t find that person. Here’s everyone.");
}
const address = (base, selected) => (base > 1 ? `#branch/${base}${selected ? "/" + selected : ""}` : `#family${selected ? "/" + selected : ""}`);

// ---------- Colouring by something other than the family
const REGION = (p) => {
  const birth = p.person.stops.find((s) => s.types.includes("Birth") && s.state);
  return birth ? (birth.country === "United States" ? birth.state : birth.country) : "";
};
function colouring() {
  const by = params.get("color") || "family";
  if (by === "sure") {
    const list = levels();
    return { by, keys: list, of: (p) => (p.status === "Root" ? 0 : list.indexOf(p.status) + 1) };
  }
  if (by === "born") {
    const count = new Map();
    for (const p of everyone) if (REGION(p)) count.set(REGION(p), (count.get(REGION(p)) || 0) + 1);
    const top = [...count].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k);
    return { by, keys: [...top, "Somewhere else"], of: (p) => { const r = REGION(p); return r ? (top.indexOf(r) + 1 || 7) : 0; } };
  }
  return { by: "family", keys: [], of: () => 0 };
}

function build(root, args, saved, name) {
  const at = readAddress(args, name);
  explain(at);
  const state = {
    ...at,
    show: { dates: true, places: false, ...memory.get("show", {}) },
    colour: colouring(),
  };
  let fewer = 0; // generations left out at the opening, because the names would be too small to read
  const depth = () => {
    const asked = +params.get("gen") || 0;
    return asked || (shape() !== "wide" ? 3 : state.base === 1 ? SITE.startDepth || 4 : 4) - fewer;
  };
  const other = () => (P[+params.get("with")] ? +params.get("with") : 0);
  const kind = () => (VIEWS.some((v) => v.value === params.get("view")) ? params.get("view") : "tree");

  const node = el(html`<div class="treepage">
    <h1 class="vh" tabindex="-1">Family tree</h1>
    <div class="tools"><nav class="tabs" aria-label="Families"></nav><div class="acts"></div></div>
    <div class="bar"><div class="key" hidden></div></div>
    <div class="stage"><div class="world"></div></div>
    <div class="zoom on-map noprint" role="group" aria-label="Zoom">
      <button type="button" class="btn plain only" data-zoom="out" aria-label="Zoom out" data-tip="Zoom out">${icon("minus")}</button>
      <button type="button" class="btn plain only" data-zoom="in" aria-label="Zoom in" data-tip="Zoom in">${icon("plus")}</button>
      <button type="button" class="btn plain only" data-zoom="fit" aria-label="Fit to window" data-tip="Fit to window">${icon("maximize")}</button>
    </div>
    <aside class="side" aria-label="Chosen person" hidden><button type="button" class="grip" aria-label="Make the sheet taller"></button><button type="button" class="btn plain only close" data-shut aria-label="Close">${icon("x")}</button><div class="panel"></div></aside>
  </div>`);
  root.append(node);
  const stage = $(".stage", node);
  const world = $(".world", node);
  const side = $(".side", node);
  const panel = $(".panel", node);
  const zoom = $(".zoom", node);

  let sheet = null;
  let greeting = null;
  let atStart = false; // the reader has not moved the drawing since it opened
  let moved = false; // …nor since someone was chosen
  let before = null; // where the drawing stood before someone was chosen
  let shutting = false;
  let deep = history.state?.deep || 0; // people chosen one after another, each a step in the history
  const foot = () => (upright.matches ? FOOT : 0);
  const edge = () => parseFloat(getComputedStyle($(".tools", node)).paddingLeft); // wider beside a notch
  const beside = () => (side.hidden || upright.matches ? 0 : side.offsetWidth);
  // What floats over the drawing
  const covered = () => {
    if (!upright.matches) return { right: beside(), left: sideways.matches ? edge() - 24 : 0 };
    const up = sheet && state.selected ? sheet.goal() - (innerHeight - stage.getBoundingClientRect().bottom) : 0;
    return { bottom: Math.max(foot(), Math.min(up, stage.clientHeight * 0.6)) };
  };
  // The part of the stage that nothing covers
  const clear = () => {
    const { left = 0, right = 0, bottom = 0 } = covered();
    return { left, top: 0, right: stage.clientWidth - right, bottom: stage.clientHeight - bottom };
  };

  // ---------- What the three views share
  let view = null;
  let cam = null;
  const ctx = {
    base: () => state.base,
    selected: () => state.selected,
    other,
    depth,
    show: state.show,
    color: () => state.colour.by,
    tint: (p) => state.colour.of(p),
    passes: (p) => pass(p),
    filtered: isFiltered,
    size: () => ({ w: stage.clientWidth - beside(), h: stage.clientHeight - foot() }),
    room: () => ({ w: stage.clientWidth - laid, h: stage.clientHeight - foot() }),
    clear,
    // A second press puts the panel away; on a phone it raises the sheet. Two quick ones count once.
    pick(id) {
      const quick = performance.now() - picked < 400;
      picked = performance.now();
      if (id !== state.selected) choose(id);
      else if (!quick) upright.matches ? sheet?.to(2) : choose(0);
    },
    startAt: (id) => go(address(id, 0) + (params.size ? "?" + params.toString() : "")),
    reveal: (id) => reveal(id),
    drawn() {
      paintNobody();
      paintFit();
    },
    step: (id) => step(id),
    // The branch opened last folds by going back, so that Back never leads to something already closed.
    fold: (id) => steps > 0 && trail[steps - 1]?.id === id && (history.back(), true),
    opened(id, { shown, all }) {
      requestAnimationFrame(() => (shown > 0 ? showAround(id) : refit(id)));
      greeting?.done();
      if (shown <= 0 || shown >= all || isFiltered() || memory.get("opened")) return;
      // Said once: the number counts everyone further back, a press opens the next generations.
      memory.set("opened", 1);
      tell(`${shown} of ${all} earlier ancestors shown`);
    },
    // Keep someone where they are on the screen while everything around them moves.
    hold(before, after) {
      const { k } = cam.get();
      cam.shift((before.x - after.x) * k, (before.y - after.y) * k);
    },
  };
  let laid = 0; // the width of the panel the layout made room for
  let picked = 0;
  let pass = matcher();

  const paintCamera = (c) => {
    world.style.transform = `translate(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px) scale(${c.k.toFixed(4)})`;
    const far = c.k < 0.42 ? "2" : c.k < 0.68 ? "1" : "0";
    if (stage.dataset.far !== far) stage.dataset.far = far;
    // Only the names seen from far away use --back; every change of it restyles the whole tree, so it moves in steps.
    const back = far === "2" ? (Math.ceil(10 / c.k) / 10).toFixed(1) : "";
    if (back && back !== stage.style.getPropertyValue("--back")) stage.style.setProperty("--back", back);
  };
  function fit({ animate = true } = {}) {
    if (!cam) return;
    const b = view.box();
    atStart = false;
    cam.show([b.left, b.top, b.right, b.bottom], { pad: shape() === "wide" ? 12 : 8, most: 1, animate });
  }
  // Names stay at 13 px or more, everything else at 11.
  const least = () => (kind() !== "fan" ? 0.87 : shape() === "wide" ? 0.93 : 1);
  const margin = () => (shape() === "wide" ? 12 : 6);
  const begin = () => (kind() === "fan" ? margin() : shape() === "wide" ? 24 : edge());
  // What a message says holds until the next touch, or until the branch is folded again.
  let said = null;
  const tell = (text) => {
    toast(text);
    said = $(".toast");
    setTimeout(() => addEventListener("pointerdown", () => said.remove(), { capture: true, once: true }));
  };
  // How large the drawing can be with all of it in sight
  const largest = () => {
    const b = view.box();
    const { w, h } = ctx.size();
    return Math.min(1, (h - 2 * margin()) / (b.bottom - b.top), (w - begin() - margin()) / (b.right - b.left));
  };
  // The opening shows the whole of what it draws. Where that would make the names too small to read, it draws one
  // generation fewer, and the +N open the rest. Only a number of generations someone asked for goes beyond the window.
  function settle({ animate = false } = {}) {
    if (upright.matches) {
      fewer = 0;
      view.update({ animate: false });
      // A low phone shows the fan with one generation fewer, if that brings all of it above the tools.
      const all = () => ((b, { w, h }) => (b.bottom - b.top) * Math.min(1, (w - 16) / (b.right - b.left)) <= h - 16)(view.box(), ctx.size());
      if (kind() === "fan" && !params.get("gen") && !state.selected && !all()) {
        fewer = 1;
        view.update({ animate: false });
        if (!all()) {
          fewer = 0;
          view.update({ animate: false });
        }
      }
      return opening({ animate });
    }
    const fits = () => {
      fewer = 0;
      if (turned) return view.plan(), largest() >= least();
      for (view.plan(); largest() < least() && !params.get("gen") && depth() > 1; view.plan()) fewer++;
      return largest() >= least();
    };
    laid = beside();
    // A small tablet has no room for the tree beside the panel: then nobody goes away and the chosen person is in sight.
    if (!fits() && laid) {
      laid = 0;
      const room = ctx.size;
      ctx.size = ctx.room;
      fits();
      ctx.size = room;
    }
    view.update({ animate });
    opening({ animate });
  }
  function opening({ animate = false } = {}) {
    const b = view.box();
    const { w, h } = ctx.size();
    const [wide, high] = [b.right - b.left, b.bottom - b.top];
    const fan = kind() === "fan";
    let k = Math.min(1, (h - 16) / high);
    if (!upright.matches) {
      k = Math.max(largest(), least());
      let x = fan ? (w - wide * k) / 2 - b.left * k : begin();
      let y = high * k <= h ? (h - high * k) / 2 - b.top * k : fan ? h - margin() - b.bottom * k : h / 2 - (view.place(state.selected) || view.place(state.base)).y * k;
      // Many generations go beyond the window: whoever is chosen is in sight.
      const n = view.place(state.selected);
      if (n && largest() < k) {
        const [l, r] = fan ? [n.x - 80, n.x + 80] : [n.x - 24, n.x + n.w + 48];
        x = Math.max(Math.min(x, w - margin() - r * k), margin() - l * k);
        y = Math.max(Math.min(y, h - margin() - (n.y + 80) * k), margin() - (n.y - 80) * k);
      }
      cam.moveTo({ k, x, y }, { animate, time: 320 });
      atStart = true;
      return;
    }
    // A phone never makes the names too small to read. What does not fit is a short drag away, around the first person.
    const across = (w - 16) / wide;
    k = fan ? Math.max(Math.min(1, across), depth() > 3 ? 0.93 : 0) : view.scale();
    const x = fan ? Math.max((w - wide * k) / 2, 8) - b.left * k : 0;
    const room = h - high * k;
    // What is taller than the screen starts at its top edge and goes on downwards, like a page. Very many generations
    // start around the first person.
    const y = room >= 0 ? room / 2 - b.top * k : depth() > 3 ? h / 2 - view.place(state.base).y * k : 4 - b.top * k;
    cam.moveTo({ k, x, y }, { animate });
    atStart = true;
  }
  // Move only as far as needed to bring a box [x0, y0, x1, y1] into the open part of the stage.
  function bring([x0, y0, x1, y1], margin = 16, { animate = true } = {}) {
    if (!cam) return;
    const c = cam.get();
    const { left, right, bottom } = clear();
    const need = { x: 0, y: 0 };
    const [l, t, r, b] = [x0 * c.k + c.x, y0 * c.k + c.y, x1 * c.k + c.x, y1 * c.k + c.y];
    if (r > right - margin) need.x = right - margin - r;
    if (l + need.x < left + margin) need.x = left + margin - l;
    if (b > bottom - margin) need.y = bottom - margin - b;
    // The zoom control covers nobody that is shown on purpose.
    const [zr, zt] = zoom.offsetWidth ? [zoom.offsetLeft + zoom.offsetWidth + 8, zoom.offsetTop - stage.offsetTop - 8] : [0, Infinity];
    if (l + need.x < zr && b + need.y > zt) need.y = zt - b;
    if (t + need.y < margin) need.y = margin - t;
    if (Math.abs(need.x) < 1 && Math.abs(need.y) < 1) return;
    atStart = false;
    cam.moveTo({ ...c, x: c.x + need.x, y: c.y + need.y }, { animate });
  }
  function reveal(id, options) {
    const n = view.place?.(id);
    if (!n) return;
    const hub = n.hub != null; // on a phone, a name beside the trunk without a line of its own
    const [near, far] = !upright.matches ? [24, 48] : n.w ? [4, hub ? -60 : 4] : [60, 0];
    if (kind() === "fan" && !upright.matches) return bring([n.x - 80, n.y - 80, n.x + 80, n.y + 80], 8, options);
    bring([n.x - near, n.y - 50, n.x + (n.w || 60) + far, n.y + 50], shape() === "wide" ? 32 : 8, options);
  }
  // After opening or closing the ancestors of someone: slide sideways until the next generation shows. The person
  // pressed stays at the same height, unless everyone new fits on the screen.
  function showAround(id) {
    const box = view.around?.(id);
    if (!box || !cam) return;
    atStart = false;
    const c = cam.get();
    const { left, right, bottom } = clear();
    const m = upright.matches ? 8 : 16;
    const [l, t, r, b] = [box[0] * c.k + c.x, box[1] * c.k + c.y, box[2] * c.k + c.x, box[3] * c.k + c.y];
    let dx = r > right - m ? Math.max(right - m - r, left + m - l) : 0;
    if (l + dx < left + m) dx = left + m - l;
    const y = view.place(id).y * c.k + c.y;
    const [top, low] = b - t <= bottom - 2 * m ? [t, b] : [y - 44, y + 30];
    let dy = low > bottom - m ? bottom - m - low : 0;
    if (top + dy < m) dy = m - top;
    if (dx || dy) cam.moveTo({ ...c, x: c.x + dx, y: c.y + dy });
    else cam.rest();
  }
  // A branch was folded: what is left goes back to the beginning of its lines, so that no name stays cut off.
  function refit(id) {
    if (!cam) return;
    const b = view.box();
    const c = cam.get();
    const { w } = ctx.size();
    if ((b.right - b.left) * c.k > w + 2) return showAround(id);
    atStart = false;
    cam.moveTo({ ...c, x: (upright.matches ? 0 : begin()) - b.left * c.k });
  }

  // ---------- Every branch that is opened is a step, so Back folds it again
  const taken = () => history.state?.taken || 0;
  let trail = (history.state?.taken != null && saved?.trail) || []; // [{ id, before, after }]
  let steps = trail.length ? saved.steps : 0; // how many of them are taken now
  let entry = history.state?.key;
  function step(id) {
    if (!cam) return;
    trail.length = Math.min(trail.length, steps);
    trail[steps++] = { id, before: standing() };
    if (deep) deep++;
    history.pushState({ ...history.state, deep, taken: steps }, "");
  }
  function popped() {
    const n = taken();
    if (history.state?.key !== entry || n === steps) return;
    deep = history.state.deep || 0;
    // The filter and the choice stay as they are now.
    replace(address(state.base, state.selected));
    if (n < steps && trail[steps - 1]) trail[steps - 1].after = standing();
    const memo = n < steps ? trail[n]?.before : trail[n - 1]?.after;
    const back = n < steps;
    said?.remove();
    steps = n;
    if (cam && memo) resume(memo);
    else if (cam && back) home();
  }
  addEventListener("popstate", popped);
  function resume(memo, anchor = state.selected || state.base) {
    if (memo.start && cam && !upright.matches) {
      if (kind() === "fan") view.restore(memo.open);
      return settle({ animate: true });
    }
    fewer = memo.fewer || 0;
    if (memo.open) view.restore?.(memo.open);
    view.update({ anchor });
    if (!cam) stage.scrollTo({ top: memo.scroll || 0, behavior: calm.matches ? "instant" : "smooth" });
    else if (memo.start && !state.selected) opening({ animate: true });
    else stand(memo);
  }

  // Where the drawing stands: someone near the middle, and where on the screen they are.
  function standing() {
    if (!cam) return { scroll: stage.scrollTop };
    const c = cam.get();
    const { w, h } = cam.size();
    const { left = 0, right = 0, bottom = 0 } = covered();
    const [mx, my] = [(left + w - right) / 2, (h - bottom) / 2];
    const id = state.selected && view.place(state.selected) ? state.selected : view.nearest((mx - c.x) / c.k, (my - c.y) / c.k);
    const n = view.place(id);
    return { cam: { id, k: c.k, x: n.x * c.k + c.x, y: n.y * c.k + c.y, w, h }, start: atStart, open: view.open && [...view.open], fewer };
  }
  // Back to such a place, also on a screen of another size
  function stand(memo, options) {
    const at = memo.cam;
    const n = at && view.place(at.id);
    if (!n) return settle(options);
    const { w, h } = cam.size();
    atStart = false;
    cam.moveTo({ k: at.k, x: at.x * (w / (at.w || w)) - n.x * at.k, y: at.y * (h / (at.h || h)) - n.y * at.k }, options);
  }

  // ---------- Drawing one of the three
  const spots = new Map(); // view and first person -> where the reader left it
  const spot = () => stage.dataset.kind + state.base;
  let turned = false; // the phone was turned: as many generations as before
  function draw(memo, { turn = false } = {}) {
    turned = turn;
    view?.end();
    cam?.end();
    cam = null;
    world.replaceChildren();
    world.removeAttribute("style");
    stage.dataset.kind = kind();
    delete stage.dataset.far;
    zoom.hidden = kind() === "time";
    if (kind() === "time") {
      view = createLives({ ...ctx, stage });
      world.append(view.node);
      view.update({ animate: false });
      if (memo?.scroll != null) stage.scrollTop = memo.scroll;
      else if (state.selected) view.focus(state.selected, { animate: false });
      return;
    }
    stage.scrollTop = 0;
    fewer = (!memo?.start && memo?.fewer) || 0;
    laid = 0;
    view = kind() === "fan" ? createFan(ctx) : createChart(ctx);
    if (memo?.open && view.restore && !(turn && memo.start)) view.restore(memo.open, turn);
    world.append(view.node);
    cam = createCamera(stage, {
      bounds: () => {
        const b = view.box();
        const room = 80;
        return [b.left - room, b.top - room, b.right + room, b.bottom + room];
      },
      limits: () => {
        const b = view.box();
        const { w, h } = ctx.size();
        return [Math.min(0.6, (w - 24) / (b.right - b.left), (h - 16) / (b.bottom - b.top)), 2.5];
      },
      inset: covered,
      wheel: "pan",
      onMove: paintCamera,
      onGrab: () => {
        moved = true;
        atStart = false;
      },
      // The window, the first line, the chips or the key took or left some height: an untouched drawing fits itself again.
      onSize(hold, above) {
        if (!fitsItself()) return false;
        hold();
        settle({ animate: above });
        return true;
      },
      onTap: (e) => {
        if (!e.target?.closest?.("button, a, [data-id]") && state.selected && !touch.matches) choose(0);
      },
    });
    if (memo?.cam && !memo.start && turn) {
      fewer = 0;
      view.update({ animate: false });
      opening();
      reveal(memo.cam.id, { animate: false });
    } else if (memo?.cam && !memo.start) {
      view.update({ animate: false });
      stand(memo, { animate: false });
    } else settle();
    if (state.selected && !memo?.exact && !fitsItself()) reveal(state.selected, { animate: false });
  }
  // Nobody has moved the drawing, and no sheet lies over it.
  const fitsItself = () => !!cam && atStart && !(upright.matches && state.selected);

  // ---------- Choosing someone
  function choose(id) {
    if (id && !P[id]) return;
    const was = state.selected;
    if (id && !was) {
      before = standing();
      moved = false;
    }
    if (id) greeting?.done();
    // Every person is a step, so Back leads through the people one has looked at.
    if (id && id !== was) return go(address(isAbove(id, state.base) ? state.base : 1, id) + (params.size ? "?" + params.toString().replaceAll("%2C", ",") : ""));
    state.selected = id;
    if (!id) params.delete("with");
    replace(address(state.base, id));
    paintPanel();
    paintTabs();
    if (fitsItself() && !upright.matches) {
      before = null;
      return settle({ animate: true });
    }
    view.update({ anchor: id && view.place?.(id) ? id : was });
    if (id) requestAnimationFrame(() => state.selected === id && (kind() === "time" ? view.focus(id) : reveal(id)));
    else goBack();
  }
  // Nobody is chosen any more: the drawing returns to where it stood, unless the reader has moved it since.
  function goBack() {
    if (cam && before?.cam && !moved && view.place(before.cam.id)) before.start ? settle({ animate: true }) : stand(before);
    else cam?.rest();
    before = null;
  }
  let shownFor = 0;
  let peek = 236;
  const putAway = () => {
    side.hidden = true;
    shownFor = 0;
    sheet?.end();
    sheet = null;
    side.removeAttribute("style");
    panel.removeAttribute("style");
    delete side.dataset.stop;
  };
  // The lowest stop shows who it is and what can be done, whole.
  const measurePeek = () => {
    const last = $(".related", panel) || $(".buttons", panel);
    const home = parseFloat(getComputedStyle(panel).paddingBottom) - 32; // the home indicator
    peek = Math.round(clamp(last.offsetTop + last.offsetHeight + 16 + home, 160, innerHeight * 0.7));
  };
  function paintPanel({ stop = 1, y = 0, animate = true } = {}) {
    const p = P[state.selected];
    node.classList.toggle("has-panel", !!p);
    side.inert = !p;
    if (!p) return sheet && sheet.height() > 0 && animate ? sheet.to(0) : putAway();
    looked(p);
    const same = shownFor === p.id;
    const kept = same ? panel.scrollTop : y;
    const inside = !same && panel.contains(document.activeElement);
    const focused = same && document.activeElement?.closest(".panel") && ["save", "more", "alone"].find((k) => k in document.activeElement.dataset);
    panel.innerHTML = String(personPanel(p, { base: state.base, other: other() }));
    if (focused) $(`[data-${focused}]`, panel)?.focus({ preventScroll: true });
    if (inside) $("h2", panel).focus({ preventScroll: true });
    side.setAttribute("aria-label", p.name);
    if (!same) say(`${p.name} chosen`);
    shownFor = p.id;
    side.hidden = false;
    if (upright.matches) {
      const full = () => Math.round(innerHeight * 0.86);
      const fresh = !sheet;
      const at = fresh || side.dataset.stop === "0" ? stop : +(side.dataset.stop ?? stop);
      sheet ||= createSheet({
        node: side,
        handle: $(".grip", side),
        body: panel,
        stops: () => {
          side.style.height = full() + "px";
          return [0, Math.min(peek, full()), Math.max(peek + 40, Math.round(innerHeight * 0.56)), full()];
        },
        onRest: (h, i) => {
          if (h === 0) return state.selected ? close() : putAway();
          if (i < 3 && cam && state.selected && !moved) reveal(state.selected);
        },
      });
      side.style.height = full() + "px";
      measurePeek();
      sheet.to(at, { animate });
    }
    panel.scrollTop = kept;
  }
  // By the cross, by pulling the sheet down, or with Escape: back in the history to where the choosing began.
  const close = () => {
    if (!deep) return choose(0);
    shutting = true;
    history.go(-deep);
  };
  function actions(p, anchor) {
    const isBase = p.id === state.base;
    menu(
      anchor,
      [
        { label: "Open page", href: `#person/${p.id}` },
        p.person.stops.some((s) => s.shown) && { label: "Show places", href: `#places?person=${p.person.id}` },
        kind() !== "time" ? { label: "Show in the timeline", act: () => (setParams({ view: "time" }), sync()) } : { label: "Show in the tree", act: () => (setParams({ view: "" }), sync()) },
        !isBase && parentsOf(p.id).length && { label: "Start the tree here", act: () => go(address(p.id, 0)) },
        { label: "How are they related to…", act: () => relate(p) },
        null,
        { label: isSaved(p) ? "Remove from saved" : "Save", icon: "bookmark", act: () => (toggleSaved(p), state.selected && paintPanel()) },
        { label: "Share", icon: "share", act: async () => (await import("./share.js")).share({ person: p }) },
      ].filter((x) => x !== false && x !== 0),
      { label: p.name },
    );
  }
  async function relate(p) {
    const { pickPerson } = await import("./search.js");
    const id = await pickPerson(`How is ${curl(p.first)} related to…`, { not: p.id });
    if (!id) return;
    if (kind() === "time") params.delete("view");
    params.set("with", id);
    if (state.selected !== p.id || state.base !== 1) {
      both = true;
      go(address(1, p.id) + "?" + params.toString().replaceAll("%2C", ","));
      return;
    }
    setParams({ with: id });
    paintPanel();
    sync();
    requestAnimationFrame(showBoth);
  }
  let both = false;
  // Two people and where their lines meet; on a phone only if the names can still be read.
  function showBoth() {
    if (!cam || !view.around) return;
    const ids = [state.selected, other()].filter((id) => id && view.place(id));
    const up = ids.map((id) => lineTo(id).filter((k) => view.place(k)));
    const meet = up[0]?.find((k) => up.every((list) => list.includes(k)));
    const line = up.flatMap((list) => list.filter((k) => k >= meet)).map((k) => view.place(k));
    if (!line.length || kind() === "fan") return fit();
    const box = [Math.min(...line.map((n) => n.x)) - 8, Math.min(...line.map((n) => n.y)) - 48, Math.max(...line.map((n) => n.x + (n.hub == null ? n.w : 150))) + 8, Math.max(...line.map((n) => n.y)) + 36];
    const { left, right, bottom } = clear();
    const k = Math.min((right - left) / (box[2] - box[0]), bottom / (box[3] - box[1]));
    if (shape() !== "wide" && k < 0.5) return reveal(state.selected);
    atStart = false;
    cam.show(box, { pad: 8, most: 1 });
  }

  // ---------- Tools
  const tabs = $(".tabs", node);
  let listed = "";
  function paintTabs() {
    const keep = params.size ? "?" + params.toString().replaceAll("%2C", ",") : "";
    const list = [[1, "Everyone"], ...SITE.branches];
    const out = !list.some(([id]) => id === state.base);
    const text = String(html`${list.map(([id, label]) => html`<a href="${address(id, 0) + keep}" ${id === state.base ? html`aria-current="page"` : ""}>${label}</a>`)}${out && html`<a href="${address(state.base, 0) + keep}" aria-current="page">From ${curl(P[state.base].short)}</a>`}`);
    if (text === listed) return;
    listed = text;
    const at = tabs.scrollLeft;
    tabs.innerHTML = text;
    tabs.scrollLeft = at;
    const on = $("[aria-current]", tabs);
    if (on && (on.offsetLeft < at || on.offsetLeft + on.offsetWidth > at + tabs.clientWidth)) tabs.scrollLeft = on.offsetLeft - 24;
  }
  // The family already open: back to its beginning
  tabs.onclick = (e) => {
    if (state.selected || e.metaKey || e.ctrlKey || !e.target.closest("[aria-current]")) return;
    e.preventDefault();
    home();
  };
  function home() {
    if (!cam) return stage.scrollTo({ top: 0, behavior: calm.matches ? "instant" : "smooth" });
    view.reset?.();
    settle({ animate: true });
  }
  const acts = $(".acts", node);
  const viewButton = el(html`<button type="button" class="btn plain viewbtn" aria-label="View" aria-haspopup="dialog" aria-expanded="false">${icon("sliders-horizontal")}<span>View</span></button>`);
  const shareButton = el(html`<button type="button" class="btn plain only share" aria-label="Share" data-tip="Share">${icon("share")}</button>`);
  const views = segmented({ label: "Show as", options: VIEWS, value: kind(), onChange: (v) => (setParams({ view: v === "tree" ? "" : v }), sync()) });
  viewButton.onclick = () => openView(viewButton);
  shareButton.onclick = async () => (await import("./share.js")).share({ person: P[state.selected] });
  acts.append(filterButton(), viewButton, shareButton, views);
  $(".bar", node).prepend(filterChips());
  $(".chips", node).dataset.scrollX = ""; // one row on a phone

  function openView(anchor) {
    const body = el(html`<div class="viewmenu"></div>`);
    const sections = [];
    const options = Array.from({ length: maxGen() - genOf(state.base) }, (_, i) => ({ value: String(i + 1), label: i + 1 === maxGen() - genOf(state.base) ? `All ${i + 2}` : String(i + 2) }));
    const generations = el(html`<div class="item still"><span class="grow">Generations</span></div>`);
    generations.append(
      select({ label: "Generations", showLabel: false, plain: true, searchable: false, options, value: String(Math.min(depth(), options.length)), onChange: (v) => (setParams({ gen: v }), sync({ whole: true })) }),
    );
    if (upright.matches) {
      // What a laptop has beside this button
      const more = el(html`<div>${kind() !== "time" && html`<button type="button" class="item" data-everyone>${icon("maximize")}<span class="grow">${fitName()}</span></button>`}<button type="button" class="item" data-share>${icon("share")}<span class="grow">Share</span></button></div>`);
      more.onclick = (e) => {
        if (!e.target.closest("button")) return;
        closePopover();
        e.target.closest("[data-share]") ? shareButton.click() : fit();
      };
      sections.push(more);
    }
    if (kind() !== "time" && options.length) sections.push(generations);
    const colour = el(html`<div role="radiogroup" aria-label="Color by"><p class="label">Color by</p>${[["family", "Family"], ["sure", "How sure we are"], ["born", "Where they were born"]].map(([v, l]) => html`<button type="button" class="item" role="radio" data-color="${v}" aria-checked="${String(state.colour.by === v)}"><span class="grow">${l}</span>${icon("check")}</button>`)}</div>`);
    colour.onclick = (e) => {
      const b = e.target.closest("[data-color]");
      if (!b) return;
      setParams({ color: b.dataset.color === "family" ? "" : b.dataset.color });
      for (const x of $$("[data-color]", colour)) x.setAttribute("aria-checked", String(x === b));
      sync();
    };
    const save = (key, on) => {
      state.show[key] = on;
      memory.set("show", state.show);
      sync();
    };
    const shows = el(html`<div><p class="label">Show</p></div>`);
    shows.append(
      toggleRow({ label: "Dates", on: state.show.dates, onChange: (v) => save("dates", v) }),
      toggleRow({ label: "Birthplaces", on: state.show.places, onChange: (v) => save("places", v) }),
    );
    const last = el(html`<div><button type="button" class="item" data-print>${icon("printer")}<span class="grow">Print this view</span></button>${kind() === "tree" && html`<button type="button" class="item" data-print-all>${icon("printer")}<span class="grow">Print every generation</span></button>`}<button type="button" class="item" data-copy>${icon("link")}<span class="grow">Copy a link to this view</span></button></div>`);
    const over = el(html`<button type="button" class="item" data-over>${icon("rotate-cw")}<span class="grow">${OVER}</span></button>`);
    $("[data-print]", last).onclick = printPage;
    const every = $("[data-print-all]", last);
    if (every) every.onclick = printAll;
    $("[data-copy]", last).onclick = () => copyLink();
    // A line between two sections, and none above the first
    sections.push(colour, shows, last, over);
    body.append(...sections.flatMap((s, i) => (i ? [el(html`<hr>`), s] : [s])));
    popover(anchor, body, { label: "View", align: "end" });
  }
  // A filter that fits nobody says so, with the way back beside it. When those it fits are further back, it leads to them.
  const nobody = el(html`<div class="nobody" role="status" hidden><span></span><button type="button" class="btn"></button></div>`);
  let wayOut = clearFilter;
  $("button", nobody).onclick = () => wayOut();
  $(".stage", node).after(nobody);
  const within = (p) => p.ids.filter((id) => isAbove(id, state.base));
  function paintNobody() {
    const all = isFiltered() ? filtered() : [];
    const here = all.filter((p) => within(p).length);
    let [text, label] = ["", ""];
    if (isFiltered() && !all.length) [text, label, wayOut] = ["No one matches this filter", "Clear filter", clearFilter];
    else if (isFiltered() && !here.length) [text, label, wayOut] = ["No one here matches this filter", "See everyone", () => go(address(1, 0) + "?" + params.toString().replaceAll("%2C", ","))];
    else if (here.length && !view?.drawn().some((id) => pass(P[id]))) [text, label, wayOut] = [`${plural(here.length, "person matches", "people match")}, further back`, "Show them", showMatches];
    nobody.hidden = !text;
    if ($("span", nobody).textContent === text) return;
    $("span", nobody).textContent = text;
    $("button", nobody).textContent = label;
  }
  // Open the branches that lead to them, the closest first, and only as many as can still be read together.
  function showMatches() {
    const ids = filtered().map((p) => within(p).find((id) => pass(P[id])) || within(p)[0]).filter(Boolean).sort((a, b) => a - b);
    greeting?.done();
    if (!cam) {
      view.lead(ids);
      view.update();
      view.focus(ids[0]);
      return $(`[data-id="${ids[0]}"]`, world)?.focus({ preventScroll: true });
    }
    const fan = kind() === "fan";
    const { left, right, bottom } = clear();
    const [pad, enough] = shape() === "wide" ? [24, 0.7] : [8, 0.85];
    const around = (list) => {
      const spots = list.map(view.place).filter(Boolean);
      const [l, t, r, b] = fan ? [90, 70, 90, 70] : [16, 32, 84, 30];
      return [Math.min(...spots.map((n) => n.x)) - l, Math.min(...spots.map((n) => n.y)) - t, Math.max(...spots.map((n) => n.x + n.w)) + r, Math.max(...spots.map((n) => n.y)) + b];
    };
    const reads = ([x0, y0, x1, y1]) => Math.min((right - left - 2 * pad) / (x1 - x0), (bottom - 2 * pad) / (y1 - y0)) >= enough;
    const some = (n) => {
      if (!fan) view.lead(ids.slice(0, n));
      return reads(around(ids.slice(0, n)));
    };
    step(0);
    if (fan) {
      view.lead(ids);
      view.update();
      ids.splice(0, ids.length, ...ids.filter(view.place));
    }
    let [n, most] = [1, ids.length + 1];
    while (most - n > 1) some((n + most) >> 1) ? (n = (n + most) >> 1) : (most = (n + most) >> 1);
    some(n);
    if (!fan) view.update();
    moved = !(atStart = false);
    const b = view.box();
    const whole = [b.left, b.top, b.right, b.bottom];
    cam.show(reads(whole) ? whole : around(ids.slice(0, n)), { pad, most: 1 });
    const total = filtered().filter((p) => within(p).length).length;
    const seen = new Set(view.drawn().filter((id) => pass(P[id])).map((id) => P[id].person)).size;
    if (seen < total) tell(`The closest ${seen} of ${total}. The numbers show where the rest are.`);
    $(`[data-id="${ids[0]}"]`, world)?.focus({ preventScroll: true });
  }
  // The button fits what is open to the window. Only when nobody is left out does it show everyone.
  const fitName = () => (new Set(view.drawn().map((id) => P[id].person)).size === everyone.filter((p) => within(p).length).length ? "Show everyone" : "Fit to window");
  const fitButton = $('[data-zoom="fit"]', zoom);
  function paintFit() {
    if (kind() !== "time") {
      fitButton.dataset.tip = fitName();
      fitButton.setAttribute("aria-label", fitName());
    }
  }
  // Tabs that go on beyond the edge fade out there.
  const fade = () => tabs.toggleAttribute("data-more", tabs.scrollLeft + tabs.clientWidth < tabs.scrollWidth - 2);
  tabs.addEventListener("scroll", fade, { passive: true });
  new ResizeObserver(fade).observe(tabs);
  function paintKey() {
    const key = $(".key", node);
    const { keys } = state.colour;
    const fan = kind() === "fan" && !keys.length;
    key.hidden = !keys.length && !fan;
    key.innerHTML = String(
      fan
        ? html`${["solid", "thin", "dashed"].map((line, i) => [levels().filter((l) => lineStyle({ status: l }) === line), i + 1]).filter(([names]) => names.length).map(([names, i]) => html`<span><i class="s${i}"></i>${names.map((l, n) => (n ? l.toLowerCase() : l)).join(" or ")}</span>`)}`
        : html`${keys.map((k, i) => html`<span><i class="k${i + 1}"></i>${k}</span>`)}`,
    );
  }

  // Something in the address changed: draw what is needed and no more.
  function sync({ whole = false, memo } = {}) {
    state.colour = colouring();
    pass = matcher();
    paintKey();
    views.value = kind();
    if (stage.dataset.kind !== kind()) {
      spots.set(spot(), standing());
      draw(memo || spots.get(kind() + state.base));
    } else if (cam && !upright.matches && (whole || atStart)) settle({ animate: true });
    else {
      view.update({ anchor: state.selected || state.base });
      if (whole) requestAnimationFrame(() => {
        opening({ animate: true });
        if (state.selected) reveal(state.selected);
      });
    }
    paintTabs();
    paintKey(); // again: the circles of the fan are there now
  }
  const stopFilter = onFilter((keys) => {
    if (!node.isConnected) return stopFilter();
    if (!keys.some((k) => ["family", "sure", "born", "place", "how", "story", "picture"].includes(k))) return;
    pass = matcher();
    if (!cam) view?.lead([]);
    view?.update({ animate: false });
  });

  zoom.onclick = (e) => {
    const what = e.target.closest("[data-zoom]")?.dataset.zoom;
    if (what) moved = !(atStart = false);
    if (what === "fit") fit();
    else if (what) cam.zoomBy(what === "in" ? 1.4 : 1 / 1.4);
  };
  side.addEventListener("click", (e) => {
    const p = P[state.selected];
    if (e.target.closest("[data-shut]")) close();
    const to = e.target.closest("[data-pick]");
    if (to) choose(+to.dataset.pick);
    if (e.target.closest("[data-save]")) (toggleSaved(p), paintPanel());
    if (e.target.closest("[data-alone]")) (setParams({ with: "" }), paintPanel(), sync());
    const more = e.target.closest("[data-more]");
    if (more) actions(p, more);
  });
  stage.addEventListener("contextmenu", (e) => {
    const id = +e.target.closest("[data-id]")?.dataset.id;
    if (!id) return;
    e.preventDefault();
    actions(P[id], { x: e.clientX, y: e.clientY });
  });
  const keys = (e) => {
    if (e.target.closest?.("input, textarea, dialog, .pop") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape" && state.selected) return close();
    if (!cam) return;
    if ("+=-0".includes(e.key)) moved = !(atStart = false);
    if (e.key === "+" || e.key === "=") cam.zoomBy(1.25);
    if (e.key === "-") cam.zoomBy(0.8);
    if (e.key === "0") fit();
  };
  document.addEventListener("keydown", keys);
  const redraw = () => state.selected && paintPanel();
  addEventListener("you", redraw);
  const answered = () => greeting?.done();
  addEventListener("you", answered);
  let size = [innerWidth, innerHeight, shape()];
  let later = 0;
  const resized = () => {
    const next = [innerWidth, innerHeight, shape()];
    const [w, , form] = size;
    size = next;
    if (next[2] !== form) {
      // The phone was turned: another arrangement, the same people in view, the same panel.
      const memo = standing();
      const at = { stop: +(side.dataset.stop || 1) || 1, y: panel.scrollTop, animate: false };
      putAway();
      paintPanel(at);
      return draw(memo, { turn: shape() !== "wide" && form !== "wide" });
    }
    if (next[0] !== w && !fitsItself()) {
      view?.update({ animate: false });
      // Whoever is chosen may be behind the panel now. The drawing has its new size only after this event.
      clearTimeout(later);
      if (state.selected) later = setTimeout(() => state.selected && view && (kind() === "time" ? view.focus(state.selected) : reveal(state.selected)), 120);
    }
    if (sheet) measurePeek();
  };
  addEventListener("resize", resized);
  // On paper: what is on screen now, or every generation when that was asked for
  let whole = false;
  const onPrint = (e) => {
    const { base } = state;
    const name = SITE.branches.find(([id]) => id === base)?.[1];
    const names = SITE.branches.map(([, n]) => n);
    const title = name ? `${name} family` : base > 1 ? `Ancestors of ${curl(P[base].name)}` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)} families` : names.length ? `${names[0]} family` : SITE.title;
    const chosen = P[state.selected];
    const sub = chosen ? `The line of ${curl(chosen.name)} is drawn heavier.` : "";
    const key = $(".key", node);
    const about = { title, sub, whole, open: view.open, wide: view.wide, led: view.led, key: key.hidden ? null : key };
    whole = false; // here and not in printAll: some phones ask for the paper after print() has returned
    const sheets = kind() === "fan" ? paperFan(ctx, about) : kind() === "time" ? paperLives(ctx, about) : paperTree(ctx, about);
    if (about.key) for (const s of sheets) s.key = key;
    e.detail.sheets.push(...sheets);
  };
  const printAll = () => {
    whole = true;
    print();
  };
  document.addEventListener("printout", onPrint);

  paintTabs();
  paintKey();
  paintPanel({ stop: saved?.stop, y: saved?.y, animate: false });
  greeting = greet(node);
  draw(saved && { ...saved, exact: true });
  paintKey();
  if (trail.length) popped();

  return {
    node,
    go(args, memo, name) {
      const to = readAddress(args, name);
      explain(to);
      const other = to.base !== state.base;
      const was = state.selected;
      const stay = shutting;
      shutting = false;
      const together = both;
      both = false;
      if (memo && !stay && history.state?.taken != null && memo.trail) [trail, steps] = [memo.trail, memo.steps];
      else if (memo) steps = taken();
      // How many steps back the choosing began; kept with the history entry.
      if (memo) deep = history.state?.deep || 0;
      else {
        deep = to.selected ? (was ? deep + 1 : 1) : 0;
        history.replaceState({ ...history.state, deep, taken: steps }, "");
      }
      entry = history.state?.key;
      Object.assign(state, to);
      state.colour = colouring();
      pass = matcher();
      views.value = kind();
      paintKey();
      paintPanel({ stop: memo?.stop, y: memo?.y });
      paintTabs();
      if (other || stage.dataset.kind !== kind()) {
        draw(memo && { ...memo, exact: true });
        return memo && !stay && popped();
      }
      const anchor = state.selected && view.place?.(state.selected) ? state.selected : was;
      if (memo && !stay) {
        // Back or Forward within the same drawing: glide to where it stood.
        before = null;
        resume(memo, anchor);
        return popped();
      }
      if (fitsItself() && !upright.matches && !together) {
        before = null;
        return settle({ animate: true });
      }
      view.update({ anchor });
      if (!state.selected) return goBack();
      const id = state.selected;
      if (together) return requestAnimationFrame(showBoth);
      requestAnimationFrame(() => state.selected === id && (kind() === "time" ? view.focus(id) : reveal(id)));
    },
    leave: () => ({ ...standing(), trail, steps, stop: +side.dataset.stop || undefined, y: panel.scrollTop }),
    again() {
      if (state.base === 1 && !state.selected) home();
      go("#family");
    },
    close() {
      stopFilter();
      view?.end();
      cam?.end();
      sheet?.end();
      document.removeEventListener("keydown", keys);
      removeEventListener("you", redraw);
      removeEventListener("you", answered);
      removeEventListener("popstate", popped);
      clearTimeout(later);
      removeEventListener("resize", resized);
      document.removeEventListener("printout", onPrint);
      page = null;
    },
  };
}

// One line for someone who has never been here. It goes away for good when it is closed or followed.
function greet(node) {
  if (memory.get("greeted") || you || page) return null;
  const story = "#stories";
  const box = el(html`<div class="greet noprint" role="note"><p>Start with a grandparent, <a class="link" href="${story}">read a story</a>, or <button type="button" class="link" data-you>say who you are</button>.</p><button type="button" class="btn plain only" aria-label="Close">${icon("x")}</button></div>`);
  const done = () => {
    if (!box.isConnected) return;
    memory.set("greeted", 1);
    box.remove();
  };
  box.done = done;
  box.onclick = (e) => e.target.closest("button, a") && done();
  $(".bar", node).prepend(box);
  // The first touch of the tree is answer enough: the line doesn’t come again. It stays for now, because without it
  // everything would move up, and the next press would miss what it was meant for.
  $(".stage", node).addEventListener("pointerup", () => memory.set("greeted", 1), { once: true });
  return box;
}

export default {
  section: "family",
  layout: "app",
  title(args, name) {
    const { base, selected } = readAddress(args, name);
    return selected ? curl(P[selected].short) : base > 1 ? `${SITE.branches.find(([id]) => id === base)?.[1] || curl(P[base].short)} family` : "";
  },
  open(root, args, saved, name) {
    page = build(root, args, saved, name);
  },
  update: (args, saved, name) => (page ? page.go(args, saved, name) : false),
  leave: () => page?.leave(),
  again: () => page?.again(),
  close: () => page?.close(),
};
