// The years under the map: how much is recorded in each decade, two handles for a range, and one year that can be played.
// The bar only reports what the reader does. The page decides what that means and tells the bar what to show.
import { $, calm, clamp, el, html, icon } from "./dom.js";
import { select } from "./ui.js";

const SPEEDS = [
  { value: "2", label: "Slow", short: "Slow" },
  { value: "5", label: "Normal speed", short: "Normal" },
  { value: "14", label: "Fast", short: "Fast" },
]; // years a second
export const decade = (year) => Math.floor(year / 10) * 10;

/* first, last   the first and last recorded year; the bar covers whole decades around them
   onRange([from, to] | null, done)   a handle moved; done is false while it is still held
   onAll()   the cross: no range and no single year
   onYear(year, { playing, done })   one year was chosen, or passed while playing
   onStep(-1 | 1)   the event before or after
   onPlay(on) */
export function createTimeline({ first, last, speed = "5", onRange, onAll, onYear, onStep, onPlay, onSpeed }) {
  const low = decade(first);
  const high = decade(last) + 10;
  const node = el(html`<section class="timebar" aria-label="Years">
    <div class="timeplay">
      <button type="button" class="btn plain only" data-step="-1" aria-label="Previous event" data-tip="Previous event">${icon("skip-back")}</button>
      <button type="button" class="btn primary only" data-play aria-label="Play the years">${icon("play")}</button>
      <button type="button" class="btn plain only" data-step="1" aria-label="Next event" data-tip="Next event">${icon("skip-forward")}</button>
    </div>
    <div class="timeread">
      <p class="timeyear"><span></span></p>
      <div class="timesays"></div>
    </div>
    <button type="button" class="btn plain only timeall" data-all aria-label="Show all years" data-tip="Show all years">${icon("x")}</button>
    <div class="timeline">
      <div class="timebins" role="slider" tabindex="0" aria-label="One year" aria-valuemin="${first}" aria-valuemax="${last}"></div>
      <span class="timehand" aria-hidden="true"><b></b></span>
      <div class="timerange">
        <i class="timespan"></i>
        <span class="timegrip" role="slider" tabindex="0" aria-label="From" aria-valuemin="${low}" aria-valuemax="${high}"></span>
        <span class="timegrip" role="slider" tabindex="0" aria-label="Until" aria-valuemin="${low}" aria-valuemax="${high}"></span>
        <div class="timeaxis" aria-hidden="true"></div>
      </div>
    </div>
  </section>`);
  const pace = select({ label: "Speed", options: SPEEDS, value: speed, initial: "5", showLabel: false, plain: true, onChange: (v) => onSpeed?.(v) });
  pace.classList.add("timepace");
  node.append(pace);
  const area = $(".timeline", node);
  const bins = $(".timebins", node);
  const hand = $(".timehand", node);
  const track = $(".timerange", node);
  const [from, to] = node.querySelectorAll(".timegrip");
  const button = $("[data-play]", node);
  const count = (high - low) / 10;
  bins.innerHTML = Array.from({ length: count }, () => "<i></i>").join("");
  const bars = [...bins.children];
  const at = (year) => ((year - low) / (high - low)) * 100;

  let state = { years: [], range: null, year: null };
  let playing = false;
  let clock = 0;
  let frame = 0;
  let timer = 0;
  const [START, END] = [low, high];
  const span = () => state.range || [START, END];
  // The years that can be played: inside the range, from the first record to the last
  const reach = () => {
    const [a, b] = span();
    const inside = state.years.filter((y) => y >= a && y <= b);
    return inside.length ? [Math.min(...inside), Math.max(...inside)] : null;
  };

  // ---------- Drawing
  const put = (year) => {
    hand.hidden = year == null;
    if (year != null) hand.style.left = at(year + 0.5) + "%";
  };
  function paint() {
    const [a, b] = span();
    from.style.left = at(a) + "%";
    to.style.left = at(b) + "%";
    $(".timespan", node).style.cssText = `left:${at(a)}%;right:${100 - at(b)}%`;
    for (const [grip, year] of [[from, a], [to, b]]) grip.setAttribute("aria-valuenow", year);
    const { year } = state;
    bars.forEach((bar, i) => {
      const y = low + i * 10;
      const kind = year != null && decade(year) === y ? "at" : y >= a && y < b ? "on" : "";
      if (bar.className !== kind) bar.className = kind;
    });
    if (!playing) put(year);
    $("b", hand).textContent = year ?? "";
    bins.setAttribute("aria-valuenow", year ?? first);
    bins.setAttribute("aria-valuetext", year == null ? "All years" : String(year));
    $(".timeall", node).classList.toggle("away", year == null && !state.range);
    $(".timeall", node).inert = year == null && !state.range;
  }
  function count10() {
    const n = new Array(count).fill(0);
    for (const y of state.years) n[Math.floor((y - low) / 10)]++;
    const top = Math.max(1, ...n);
    bars.forEach((bar, i) => (bar.style.height = n[i] ? Math.max(8, Math.sqrt(n[i] / top) * 100) + "%" : "2px"));
  }
  const watch = new ResizeObserver(() => {
    const room = area.clientWidth / ((high - low) / 100);
    const step = room > 64 ? 50 : 100;
    $(".timeaxis", node).innerHTML = Array.from({ length: Math.floor((high - low) / step) + 1 }, (_, i) => Math.ceil(low / step) * step + i * step)
      .filter((y) => y <= high && at(y) >= 0)
      .map((y) => String(html`<span style="left:${at(y).toFixed(2)}%">${y}</span>`))
      .join("");
  });
  watch.observe(area);

  // ---------- Playing. One clock moves the hand on every frame; the page only hears of whole years.
  function stop(done = true) {
    if (!playing) return;
    playing = false;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    button.innerHTML = String(icon("play"));
    button.setAttribute("aria-label", "Play the years");
    node.classList.remove("playing");
    onPlay?.(false);
    if (done) onYear(state.year, { playing: false, done: true });
  }
  function play() {
    if (playing) return stop();
    const [a, b] = reach() || [];
    if (a == null) return;
    clock = state.year != null && state.year >= a && state.year < b ? state.year : a;
    playing = true;
    button.innerHTML = String(icon("pause"));
    button.setAttribute("aria-label", "Pause");
    node.classList.add("playing");
    onPlay?.(true);
    onYear(Math.floor(clock), { playing: true });
    if (calm.matches) {
      // Without motion, the years pass from one record to the next.
      const jump = () => {
        const next = Math.min(...state.years.filter((y) => y > clock && y <= b));
        if (!isFinite(next)) return stop();
        clock = next;
        onYear(clock, { playing: true });
        put(clock);
        timer = setTimeout(jump, 3500 / +pace.value);
      };
      timer = setTimeout(jump, 900);
      return;
    }
    let before = performance.now();
    const run = (now) => {
      if (!playing) return;
      const passed = Math.min(now - before, 100) / 1000;
      before = now;
      clock = Math.min(b, clock + passed * +pace.value);
      put(clock);
      const year = Math.floor(clock);
      if (year !== state.year) onYear(year, { playing: true });
      if (clock >= b) return stop();
      frame = requestAnimationFrame(run);
    };
    frame = requestAnimationFrame(run);
  }
  const hide = () => document.hidden && stop();
  document.addEventListener("visibilitychange", hide);

  node.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.step) {
      stop(false);
      onStep(+b.dataset.step);
    } else if ("play" in b.dataset) play();
    else if ("all" in b.dataset) {
      stop(false);
      // The button is about to go, so the keyboard needs somewhere to be.
      if (document.activeElement === b) button.focus({ preventScroll: true });
      onAll();
    }
  });

  // ---------- One year: press or drag along the bars
  const yearAt = (e) => {
    const box = bins.getBoundingClientRect();
    return clamp(low + ((e.clientX - box.left) / box.width) * (high - low), low, high);
  };
  const oneYear = (e) => {
    const [a, b] = span();
    return clamp(Math.floor(yearAt(e)), Math.max(first, a), Math.min(last, b));
  };
  const drag = (target, down, move, up) => {
    let id = null;
    target.addEventListener("pointerdown", (e) => {
      if (e.button || id != null) return;
      id = e.pointerId;
      target.setPointerCapture(id);
      stop(false);
      down(e);
    });
    target.addEventListener("pointermove", (e) => e.pointerId === id && move(e));
    for (const type of ["pointerup", "pointercancel"])
      target.addEventListener(type, (e) => {
        if (e.pointerId !== id) return;
        id = null;
        up(e);
      });
  };
  const choose = (e, done) => {
    const year = oneYear(e);
    if (year !== state.year || done) onYear(year, { playing: false, done });
  };
  drag(bins, (e) => choose(e, false), (e) => choose(e, false), (e) => choose(e, true));
  bins.addEventListener("keydown", (e) => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[e.key];
    const [a, b] = [Math.max(first, span()[0]), Math.min(last, span()[1])];
    const year = e.key === "Home" ? a : e.key === "End" ? b : by ? clamp((state.year ?? (by > 0 ? a - 1 : b + 1)) + by, a, b) : null;
    if (year == null) return;
    e.preventDefault();
    e.stopPropagation();
    stop(false);
    onYear(year, { playing: false, done: true });
  });

  // ---------- The range: a press moves the nearer handle, so the two never get in each other's way
  let held = null;
  const setRange = (grip, year, done) => {
    let [a, b] = span();
    const tens = clamp(Math.round(year / 10) * 10, START, END);
    if (grip === from) a = Math.min(tens, b - 10);
    else b = Math.max(tens, a + 10);
    onRange(a <= START && b >= END ? null : [a, b], done);
  };
  drag(
    track,
    (e) => {
      const [a, b] = span();
      const y = yearAt(e);
      held = y < a ? from : y > b ? to : Math.abs(y - a) <= Math.abs(y - b) ? from : to;
      held.focus({ preventScroll: true });
      held.classList.add("held");
      held.off = Math.abs(at(y) - at(held === from ? a : b)) * area.clientWidth < 2600 ? y - (held === from ? a : b) : 0;
    },
    (e) => setRange(held, yearAt(e) - held.off, false),
    (e) => {
      held.classList.remove("held");
      setRange(held, yearAt(e) - held.off, true);
    },
  );
  for (const grip of [from, to])
    grip.addEventListener("keydown", (e) => {
      const now = span()[grip === from ? 0 : 1];
      const by = { ArrowLeft: -10, ArrowDown: -10, ArrowRight: 10, ArrowUp: 10, PageDown: -50, PageUp: 50, Home: -1e4, End: 1e4 }[e.key];
      if (!by) return;
      e.preventDefault();
      e.stopPropagation();
      stop(false);
      setRange(grip, now + by, true);
    });

  return {
    node,
    // years: every year recorded under the filter; title and says: the words beside the buttons
    set(next) {
      const fresh = next.years && next.years !== state.years;
      state = { ...state, ...next };
      if (fresh) {
        count10();
        const none = !state.years.length;
        for (const b of [button, ...node.querySelectorAll("[data-step]")]) b.disabled = none;
      }
      paint();
      const title = $(".timeyear span", node);
      if (title.textContent !== state.title) title.textContent = state.title;
      const says = String(state.says || "");
      if (node.says !== says) $(".timesays", node).innerHTML = node.says = says;
    },
    stop,
    get playing() {
      return playing;
    },
    // How long an event stays marked while the years pass: about a second.
    get trail() {
      return playing ? Math.max(1, Math.round(+pace.value * 1.1)) : 1;
    },
    end() {
      stop(false);
      watch.disconnect();
      document.removeEventListener("visibilitychange", hide);
    },
  };
}
