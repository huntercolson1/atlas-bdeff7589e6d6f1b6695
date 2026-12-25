// A sheet that rises from the bottom of a phone and rests at a few heights.
// It follows the finger exactly, keeps the speed of a flick, and hands over to scrolling at full height.
import { calm, clamp } from "./dom.js";
import { speed, soften } from "./camera.js";

// Where a flick would come to rest, then the nearest stop to that.
export function landing(height, velocity, stops) {
  const reach = height + velocity * 180;
  return stops.reduce((best, s) => (Math.abs(s - reach) < Math.abs(best - reach) ? s : best));
}

/* node     the sheet: position fixed, bottom 0, its height set to the tallest stop
   handle   the part that always drags; a <button> so that it also works by key
   body     the part that scrolls
   stops    () => heights in px, lowest first; a first stop of 0 lets the reader put the sheet away */
export function createSheet({ node, handle, body, stops, onMove, onRest }) {
  let height = 0;
  let frame = 0;
  let v = 0;
  let target = 0;
  let top = 0;
  let at = -1; // the stop it rests at or is going to
  let changed = false; // the window changed its size under a finger
  const tallest = () => (top ||= stops().at(-1));
  const paint = (h) => {
    height = h;
    node.style.transform = `translate3d(0, ${tallest() - h}px, 0)`;
    onMove?.(h);
  };
  const arrive = () => {
    frame = 0;
    v = 0;
    paint(target);
    const all = stops();
    node.dataset.stop = at = all.indexOf(target);
    // Only at full height does the content scroll by itself.
    body.style.overflowY = target === all.at(-1) ? "auto" : "hidden";
    body.style.touchAction = target === all.at(-1) ? "pan-y" : "none";
    handle?.setAttribute("aria-expanded", String(target === all.at(-1)));
    onRest?.(target, all.indexOf(target));
  };
  // A critically damped spring: it keeps the finger's speed and never bounces.
  function settleAt(next, velocity = 0) {
    target = next;
    v = velocity;
    top = 0;
    at = stops().indexOf(next);
    cancelAnimationFrame(frame);
    // Lower down only the beginning shows.
    if (next < tallest() && body.scrollTop) body.scrollTo({ top: 0, behavior: calm.matches ? "instant" : "smooth" });
    if (calm.matches) return arrive();
    const w = 0.021;
    let before = performance.now();
    const tick = (now) => {
      let dt = Math.min(now - before, 48);
      before = now;
      for (; dt > 0; dt -= 4) {
        const step = Math.min(dt, 4);
        v += (-w * w * (height - target) - 2 * w * v) * step;
        height += v * step;
      }
      if (Math.abs(height - target) < 0.4 && Math.abs(v) < 0.02) return arrive();
      paint(height);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }

  let grip = null;
  const down = (e) => {
    if (e.button || (grip && grip.id !== e.pointerId && !e.isPrimary)) return;
    top = 0;
    // The stops stay as they are until the finger lifts, whatever the window does.
    grip = { id: e.pointerId, x: e.clientX, y: e.clientY, last: e.clientY, inner: innerHeight, all: stops(), height, live: false, held: !!handle?.contains(e.target), track: [] };
    cancelAnimationFrame(frame);
    frame = 0;
  };
  const move = (e) => {
    if (e.pointerId !== grip?.id) return;
    const dy = e.clientY - grip.y;
    const { all } = grip;
    grip.last = e.clientY;
    if (!grip.live) {
      if (Math.abs(dy) < 6 || Math.abs(dy) < Math.abs(e.clientX - grip.x)) return;
      const full = Math.abs(grip.height - all.at(-1)) < 1;
      // At full height the content scrolls, except when it's pulled down from its top.
      if (full && !grip.held && (dy < 0 || body.scrollTop > 0)) return letGo();
      grip.live = true;
      grip.y = e.clientY;
      node.setPointerCapture(e.pointerId);
      node.classList.add("dragging");
    }
    grip.track.push({ x: 0, y: e.clientY, t: e.timeStamp });
    if (grip.track.length > 24) grip.track.shift();
    follow();
  };
  // The sheet hangs on the lower edge of the window: when that edge moves, the sheet grows with it and stays at the finger.
  const follow = () => {
    const { all } = grip;
    const h = grip.height + innerHeight - grip.inner - (grip.last - grip.y);
    const inside = clamp(h, all[0], all.at(-1));
    paint(inside + soften(h - inside, 80));
  };
  const letGo = () => {
    grip = null;
    if (changed) resized();
  };
  const up = (e) => {
    if (e.pointerId !== grip?.id) return;
    const { live, track, height: was } = grip;
    grip = null;
    node.classList.remove("dragging");
    if (!live && changed) return resized();
    changed = false;
    if (!live)
      return Math.abs(height - was) < 1 && node.dataset.stop !== undefined && !frame
        ? settleAt(landing(height, 0, stops()))
        : undefined;
    const swallow = (c) => (c.preventDefault(), c.stopPropagation());
    node.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => node.removeEventListener("click", swallow, true), 60);
    const flick = e.type === "pointercancel" ? 0 : -speed(track, e.timeStamp).y;
    settleAt(landing(height, flick, stops()), flick);
  };
  const turn = () => {
    const all = stops().filter(Boolean);
    const i = all.indexOf(target);
    settleAt(all[i + 1] ?? all[0]);
  };
  const resized = () => {
    // iPhone Safari shows and hides its address bar in the middle of a drag.
    if (grip) {
      changed = true;
      if (grip.live) follow();
      return;
    }
    changed = false;
    if (at < 0) return;
    const all = stops();
    const next = all[clamp(at, 0, all.length - 1)];
    // Under way it goes on to the same stop, at its speed; at rest it is simply there.
    if (frame) return settleAt(next, v);
    top = 0;
    target = next;
    arrive();
  };
  // A finger that starts to scroll the sheet's content must not scroll the page as well.
  const hold = (e) => grip?.live && e.cancelable && e.preventDefault();
  node.addEventListener("pointerdown", down);
  node.addEventListener("pointermove", move);
  node.addEventListener("pointerup", up);
  node.addEventListener("pointercancel", up);
  node.addEventListener("touchmove", hold, { passive: false });
  handle?.addEventListener("click", turn);
  addEventListener("resize", resized);

  return {
    height: () => height,
    goal: () => (grip?.live ? height : target), // where it is going
    stop: () => at,
    to: (i, { animate = true } = {}) => {
      top = 0;
      target = stops()[clamp(i, 0, stops().length - 1)];
      if (animate) settleAt(target);
      else arrive();
    },
    end() {
      cancelAnimationFrame(frame);
      removeEventListener("resize", resized);
      node.removeEventListener("pointerdown", down);
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerup", up);
      node.removeEventListener("pointercancel", up);
      node.removeEventListener("touchmove", hold);
      handle?.removeEventListener("click", turn);
    },
  };
}
