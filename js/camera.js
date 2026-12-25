// One camera for every large drawing: drag, flick, pinch, wheel, trackpad, double tap and keys.
// screen = world * k + (x, y). The caller draws; the camera only decides where things are.
import { calm, clamp } from "./dom.js";

const DECAY = 325; // ms for a flick to lose about two thirds of its speed
const MOUSE_SLOP = 4;
const TOUCH_SLOP = 8;

// Past an edge the drawing follows the finger less and less.
export const soften = (over, room) => (over ? Math.sign(over) * (1 - 1 / ((Math.abs(over) * 0.55) / room + 1)) * room : 0);

// The way back: how far the finger has gone for a drawing that is now this far past the edge.
const harden = (past, room) => (past ? (Math.sign(past) * (1 / Math.max(0.02, 1 - Math.abs(past) / room) - 1) * room) / 0.55 : 0);

// The nearest place to stand so that the drawing stays in view. `inset` is what floating surfaces cover.
export function settle({ x, y, k }, [x0, y0, x1, y1], { w, h, inset = {} }) {
  const { top = 0, right = 0, bottom = 0, left = 0 } = inset;
  const axis = (at, a, b, near, far) => {
    const size = (b - a) * k;
    const room = far - near;
    if (size <= room) return near + (room - size) / 2 - a * k;
    return clamp(at, far - b * k, near - a * k);
  };
  return { x: axis(x, x0, x1, left, w - right), y: axis(y, y0, y1, top, h - bottom), k };
}

export const zoomed = (cam, k, px, py) => ({ k, x: px - ((px - cam.x) * k) / cam.k, y: py - ((py - cam.y) * k) / cam.k });

// Speed over the last tenth of a second, in pixels per millisecond.
export function speed(track, now) {
  const recent = track.filter((p) => now - p.t < 100);
  const a = recent[0];
  const b = recent.at(-1);
  const t = b && b.t - a.t;
  return t > 8 ? { x: (b.x - a.x) / t, y: (b.y - a.y) / t } : { x: 0, y: 0 };
}

export function createCamera(
  node,
  { bounds, limits = () => [0.05, 4], inset = () => ({}), wheel = "pan", onMove, onTap, onRest, onGrab, onSize },
) {
  let cam = { x: 0, y: 0, k: 1 };
  let frame = 0;
  let drift = { x: 0, y: 0 }; // how far the page around the drawing has moved during a movement
  let pinch = null; // where the last two fingers were
  let gliding = 0; // px per ms, after a flick
  const place = () => {
    const r = node.getBoundingClientRect();
    return { w: node.clientWidth, h: node.clientHeight, left: r.left, top: r.top };
  };
  let size = place();
  const box = () => ({ ...size, inset: inset() });
  const set = (next) => {
    cam = next;
    onMove(cam);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    gliding = 0;
  };
  // While it moves, the drawing is a picture of its own that is only pushed around; at rest it is drawn sharp again.
  const still = () => {
    node.classList.remove("moving");
    onRest?.(cam);
  };
  const run = (step) => {
    stop();
    node.classList.add("moving");
    drift = { x: 0, y: 0 };
    let before = performance.now();
    const tick = (now) => {
      const more = step(now, Math.min(now - before, 48));
      before = now;
      if (more) frame = requestAnimationFrame(tick);
      else {
        frame = 0;
        still();
      }
    };
    frame = requestAnimationFrame(tick);
  };

  function moveTo(next, { animate = true, time } = {}) {
    if (!animate || calm.matches || !size.w) {
      stop();
      set(next);
      still();
      return;
    }
    // Keep the middle of the view travelling in a straight line while the scale changes evenly.
    const mx = size.w / 2;
    const my = size.h / 2;
    const from = { x: (mx - cam.x) / cam.k, y: (my - cam.y) / cam.k, k: cam.k };
    const to = { x: (mx - next.x) / next.k, y: (my - next.y) / next.k, k: next.k };
    const far = Math.hypot(to.x - from.x, to.y - from.y) * Math.min(from.k, to.k);
    const length = time ?? clamp(220 + far * 0.18 + Math.abs(Math.log(to.k / from.k)) * 140, 220, 620);
    const start = performance.now();
    run((now) => {
      const t = Math.min(1, (now - start) / length);
      const e = 1 - (1 - t) ** 4;
      const k = from.k * (to.k / from.k) ** e;
      // Position is eased by how much of the scale change has happened, so nothing swings.
      const s = Math.abs(to.k - from.k) < 1e-4 ? e : (1 / k - 1 / from.k) / (1 / to.k - 1 / from.k);
      const x = from.x + (to.x - from.x) * s;
      const y = from.y + (to.y - from.y) * s;
      set({ k, x: mx - x * k + drift.x, y: my - y * k + drift.y });
      return t < 1;
    });
  }
  const inBounds = (c) => settle(c, bounds(), box());
  const rest = () => {
    const [min, max] = limits();
    let c = cam;
    const about = pinch || { x: size.w / 2, y: size.h / 2 };
    pinch = null;
    if (c.k < min || c.k > max) c = zoomed(c, clamp(c.k, min, max), about.x, about.y);
    c = inBounds(c);
    if (Math.hypot(c.x - cam.x, c.y - cam.y) > 0.5 || c.k !== cam.k) moveTo(c, { time: 320 });
    else still();
  };
  function glide(v) {
    if (calm.matches || Math.hypot(v.x, v.y) < 0.08) return rest();
    run((now, dt) => {
      const keep = Math.exp(-dt / DECAY);
      const next = { ...cam, x: cam.x + v.x * dt, y: cam.y + v.y * dt };
      const inside = inBounds(next);
      // An edge takes the speed out of that direction at once.
      if (Math.abs(inside.x - next.x) > 1) v.x *= 0.7;
      if (Math.abs(inside.y - next.y) > 1) v.y *= 0.7;
      v.x *= keep;
      v.y *= keep;
      set(next);
      gliding = Math.hypot(v.x, v.y);
      if (gliding > 0.02) return true;
      gliding = 0;
      queueMicrotask(rest);
      return false;
    });
  }
  const zoomBy = (factor, px = size.w / 2, py = size.h / 2, animate = true) => {
    const [min, max] = limits();
    moveTo(inBounds(zoomed(cam, clamp(cam.k * factor, min, max), px, py)), { animate, time: 220 });
  };

  function stand([x0, y0, x1, y1], { pad = 32, most = Infinity } = {}) {
    const { w, h, inset: i } = box();
    const left = (i.left || 0) + pad;
    const top = (i.top || 0) + pad;
    const wide = Math.max(40, w - left - (i.right || 0) - pad);
    const high = Math.max(40, h - top - (i.bottom || 0) - pad);
    const [min, max] = limits();
    const k = clamp(Math.min(wide / (x1 - x0 || 1), high / (y1 - y0 || 1), most), min, max);
    return inBounds({ k, x: left + (wide - (x1 - x0) * k) / 2 - x0 * k, y: top + (high - (y1 - y0) * k) / 2 - y0 * k });
  }

  // Fingers and mouse
  const fingers = new Map();
  let track = [];
  let from = null;
  let dragging = false;
  let pinched = 0;
  let finger = false; // the last press was not a mouse
  let tapped = null;
  const at = (e) => {
    const r = node.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const middle = () => {
    const all = [...fingers.values()];
    const x = all.reduce((n, p) => n + p.x, 0) / all.length;
    const y = all.reduce((n, p) => n + p.y, 0) / all.length;
    return { x, y, d: all.length > 1 ? Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y) : 0 };
  };
  // Where the drawing would be if edges and limits did not hold it back. Starting from there, a new grip moves nothing.
  const free = () => {
    const [min, max] = limits();
    const inside = inBounds(cam);
    const x = inside.x + harden(cam.x - inside.x, size.w / 3);
    const y = inside.y + harden(cam.y - inside.y, size.h / 3);
    const k = cam.k > max ? max * (1 + harden(cam.k / max - 1, 0.35)) : cam.k < min ? min / (1 + harden(min / cam.k - 1, 0.35)) : cam.k;
    return { x, y, k };
  };
  const grip = () => (from = { cam: free(), drawn: cam, ...middle() });
  const swallow = (e) => (e.preventDefault(), e.stopPropagation());

  function down(e) {
    if (e.button || e.target.closest?.("[data-nopan]")) return;
    if (e.isPrimary) fingers.clear(); // a finger whose end was never told
    if (!fingers.size) size = place();
    const moving = gliding > 0.12;
    stop();
    finger = e.pointerType !== "mouse";
    fingers.set(e.pointerId, at(e));
    if (fingers.size === 1) {
      dragging = false;
      pinched = 0;
      track = [{ ...at(e), t: e.timeStamp }];
      from = null;
      node.dataset.caught = moving ? "1" : ""; // a press that only stops a flick isn't a tap
    } else {
      dragging = true;
      node.classList.add("moving");
      onGrab?.();
    }
    for (const id of dragging ? fingers.keys() : []) node.setPointerCapture?.(id);
    grip();
  }
  function move(e) {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX - size.left, y: e.clientY - size.top });
    const m = middle();
    if (!dragging) {
      if (Math.hypot(m.x - from.x, m.y - from.y) < (e.pointerType === "mouse" ? MOUSE_SLOP : TOUCH_SLOP)) return;
      dragging = true;
      node.setPointerCapture?.(e.pointerId);
      node.classList.add("grabbing", "moving");
      onGrab?.();
      grip(); // start from here, so nothing jumps
    }
    track.push({ x: m.x, y: m.y, t: e.timeStamp });
    if (track.length > 24) track.shift();
    if (m.d) pinch = m;
    const [min, max] = limits();
    let k = from.d && m.d ? (from.cam.k * m.d) / from.d : from.cam.k;
    if (k > max) k = max * (1 + soften(k / max - 1, 0.35));
    if (k < min) k = min / (1 + soften(min / k - 1, 0.35));
    // The point between the fingers stays between the fingers.
    const next = zoomed({ ...from.cam, k: from.drawn.k }, k, from.x, from.y);
    next.x += m.x - from.x;
    next.y += m.y - from.y;
    const inside = inBounds(next);
    set({ k, x: inside.x + soften(next.x - inside.x, size.w / 3), y: inside.y + soften(next.y - inside.y, size.h / 3) });
  }
  function up(e) {
    if (!fingers.has(e.pointerId)) return;
    fingers.delete(e.pointerId);
    if (fingers.size) {
      track = [];
      pinched = e.timeStamp;
      return grip();
    }
    node.classList.remove("grabbing");
    if (dragging) {
      dragging = false;
      // The click that follows a drag isn't a choice.
      node.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => node.removeEventListener("click", swallow, true), 60);
      const v = speed(track, e.timeStamp);
      // Two fingers never leave at the same moment; the last one is not a flick.
      return e.type === "pointercancel" || e.timeStamp - pinched < 160 ? rest() : glide(v);
    }
    if (e.type !== "pointercancel" && node.dataset.caught) {
      node.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => node.removeEventListener("click", swallow, true), 60);
    }
    if (e.type === "pointercancel" || node.dataset.caught) return rest();
    const p = at(e);
    const onControl = e.target.closest?.("a, button");
    if (e.pointerType !== "mouse" && tapped && e.timeStamp - tapped.t < 300 && Math.hypot(p.x - tapped.x, p.y - tapped.y) < 30) {
      tapped = null;
      onGrab?.();
      // Closer, and from close by back to the natural size.
      return zoomBy(cam.k > 1.9 ? 1 / cam.k : 2, p.x, p.y);
    }
    tapped = onControl ? null : { ...p, t: e.timeStamp };
    if (!onControl) onTap?.(p, e);
  }
  function onWheel(e) {
    if (e.target.closest?.("[data-nopan]")) return;
    e.preventDefault();
    stop();
    onGrab?.();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? size.h : 1;
    const p = at(e);
    // A trackpad pinch arrives as a wheel with Ctrl held.
    if (e.ctrlKey || e.metaKey || (wheel === "zoom" && Math.abs(e.deltaY) >= Math.abs(e.deltaX))) {
      const [min, max] = limits();
      const factor = Math.exp(-clamp(e.deltaY * unit, -60, 60) * (e.ctrlKey ? 0.01 : 0.0035));
      set(inBounds(zoomed(cam, clamp(cam.k * factor, min, max), p.x, p.y)));
    } else {
      const sideways = e.shiftKey && !e.deltaX;
      const dx = (sideways ? e.deltaY : e.deltaX) * unit;
      const dy = (sideways ? 0 : e.deltaY) * unit;
      set(inBounds({ ...cam, x: cam.x - dx, y: cam.y - dy }));
    }
    clearTimeout(onWheel.later);
    onWheel.later = setTimeout(() => still(), 120);
  }
  // Safari reports a trackpad pinch in its own way.
  let turn = 1;
  const gestures = {
    gesturestart: (e) => (e.preventDefault(), (turn = 1)),
    gesturechange: (e) => {
      e.preventDefault();
      if (fingers.size) return;
      const p = at(e);
      const [min, max] = limits();
      set(inBounds(zoomed(cam, clamp((cam.k * e.scale) / turn, min, max), p.x, p.y)));
      turn = e.scale;
    },
    dblclick: (e) => {
      if (finger) return; // a double tap has been dealt with
      onGrab?.();
      if (e.target.closest?.("a, button, [data-nopan]")) return;
      const p = at(e);
      zoomBy(e.altKey ? 0.5 : 2, p.x, p.y);
    },
  };
  // A browser that brings something into view scrolls the frame itself. The camera takes that over, so that both agree.
  const scrolled = () => {
    const { scrollLeft: x, scrollTop: y } = node;
    if (!x && !y) return;
    node.scrollLeft = node.scrollTop = 0;
    set({ ...cam, x: cam.x - x, y: cam.y - y });
    still();
  };
  const listeners = { scroll: scrolled, pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, ...gestures };
  for (const [type, act] of Object.entries(listeners)) node.addEventListener(type, act);
  node.addEventListener("wheel", onWheel, { passive: false });
  const watch = new ResizeObserver(() => {
    const now = place();
    if (!now.w || (now.w === size.w && now.h === size.h)) return;
    // Hold the middle of the view still when the window changes. When something appears above the drawing,
    // the drawing stays where it is on the screen.
    const above = now.top !== size.top;
    const held = { ...cam, x: cam.x + (now.w - size.w) / 2, y: cam.y + (above ? size.top - now.top : (now.h - size.h) / 2) };
    const up = size.top - now.top;
    size = now;
    // Whoever owns the drawing may fit it to the new size instead.
    if (!fingers.size && onSize?.(() => above && set({ ...cam, y: cam.y + up }), above)) return;
    if (above && (frame || fingers.size)) {
      // Something above went away under a moving finger or a gliding drawing: neither notices.
      drift.y += up;
      set({ ...cam, y: cam.y + up });
      for (const p of fingers.values()) p.y += up;
      for (const p of track) p.y += up;
      if (from) grip();
      return;
    }
    if (frame) return;
    if (!above) return set(inBounds(held));
    set(held);
    rest();
  });
  watch.observe(node);

  return {
    get: () => cam,
    size: () => size,
    moveTo: (next, options) => moveTo(inBounds(next), options),
    zoomBy,
    panBy: (dx, dy) => moveTo(inBounds({ ...cam, x: cam.x + dx, y: cam.y + dy }), { time: 180 }),
    // Show a part of the world, or only say where the camera would stand for it: [x0, y0, x1, y1].
    show: (part, options) => moveTo(stand(part, options), options),
    frame: stand,
    // Bring a point into the open part of the view only if it's hidden or near an edge.
    reveal(x, y, { margin = 60, ...options } = {}) {
      const { w, h, inset: i } = box();
      const sx = x * cam.k + cam.x;
      const sy = y * cam.k + cam.y;
      const nx = clamp(sx, (i.left || 0) + margin, Math.max((i.left || 0) + margin, w - (i.right || 0) - margin));
      const ny = clamp(sy, (i.top || 0) + margin, Math.max((i.top || 0) + margin, h - (i.bottom || 0) - margin));
      if (nx !== sx || ny !== sy) moveTo(inBounds({ ...cam, x: cam.x + nx - sx, y: cam.y + ny - sy }), options);
    },
    rest,
    // Move at once, even past an edge. For keeping someone still while the drawing around them changes.
    shift(dx, dy) {
      stop();
      set({ ...cam, x: cam.x + dx, y: cam.y + dy });
    },
    end() {
      stop();
      watch.disconnect();
      for (const [type, act] of Object.entries(listeners)) node.removeEventListener(type, act);
      node.removeEventListener("wheel", onWheel);
    },
  };
}
