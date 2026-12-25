// The timeline: one row for each life, on one ruler of years. The living stand above it: their years are nobody’s business. It opens with the generations people remember;
// each family opens further back on request. An end the records leave open fades out instead of stopping.
import { $, $$, calm, clamp, el, html, icon, touch } from "./dom.js";
import { P, datesOf, everyone, familyOf, genOf, isAbove, lineStyle, lineTo } from "./model.js";
import { curl, plural } from "./names.js";
import { SITE } from "./site.js";
import { wide as lengthOf } from "./tree-chart.js";
import { upright } from "./ui.js";

const THIS_YEAR = new Date().getFullYear();
const LONGEST = 106; // years. From then on someone still living may have been there, and we don't say when they were born.

export function createLives(ctx) {
  const phone = () => !ctx.paper && upright.matches;
  const node = el(html`<div class="lives"><section class="group now-living" aria-label="Living" hidden><h2>Living</h2><ul></ul></section><div class="ruler" aria-hidden="true"><div class="ticks"></div><output class="now" hidden></output></div><div class="groups"></div><div class="hair" hidden></div></div>`);
  const groups = $(".groups", node);
  const living = $(".now-living", node);
  const wide = new Set(); // families opened all the way back
  let led = new Set(); // people a filter finds further back
  const open = (p) => genOf(p.id) - genOf(ctx.base()) <= Math.min(ctx.depth(), 4);
  let range = [1800, 2030];
  let ppy = 3;
  let left = 0;
  let shown = [];
  const X = (year) => left + (year - range[0]) * ppy;

  function update({ again = false } = {}) {
    const base = ctx.base();
    const chosen = ctx.selected();
    const line = new Set([...lineTo(chosen || 0), ...lineTo(ctx.other() || 0)]);
    if (chosen && P[chosen] && !open(P[chosen]) && !led.has(chosen)) wide.add(familyOf(chosen));
    const within = everyone.filter((p) => p.ids.some((id) => isAbove(id, base))).map((p) => (isAbove(p.id, base) ? p : P[p.ids.find((id) => isAbove(id, base))]));
    const all = (f) => wide.has(f);
    const list = within.filter((p) => open(p) || all(familyOf(p.id)) || led.has(p.id));
    const alive = list.filter((p) => p.living).sort((a, b) => a.id - b.id);
    living.hidden = !alive.length;
    $("ul", living).innerHTML = String(html`${alive.map((p) => life(p, line, chosen))}`);
    const dated = list.filter((p) => !p.living && (p.birth.year || p.death.year));
    const first = Math.min(THIS_YEAR - 100, ...dated.map((p) => p.birth.year || p.death.year - 60));
    range = [Math.floor((first - 5) / 50) * 50, Math.ceil((Math.max(first + 100, ...dated.map((p) => p.death.year || p.birth.year)) + 5) / 10) * 10];
    const w = space();
    left = phone() ? 20 : 44;
    ppy = (w - left * 2) / (range[1] - range[0]);
    const step = ppy * 10 > 56 ? 10 : ppy * 25 > 56 ? 25 : 50;
    const ticks = [];
    for (let y = Math.ceil(range[0] / step) * step; y <= range[1]; y += step) ticks.push(y);
    $(".ticks", node).innerHTML = String(html`${ticks.map((y) => html`<span style="left:${X(y)}px">${y}</span>`)}`);
    groups.style.setProperty("--grid", ticks.map((y) => `linear-gradient(var(--line), var(--line)) ${X(y).toFixed(1)}px 0 / 1px 100% no-repeat`).join(","));

    const families = base === 1 ? [0, ...SITE.branches.map((_, i) => i + 1)] : [-1];
    shown = [...alive];
    const focused = groups.contains(document.activeElement) && document.activeElement.dataset.id;
    if (focused) requestAnimationFrame(() => document.activeElement === document.body && $(`[data-id="${focused}"]`, groups)?.focus({ preventScroll: true }));
    groups.innerHTML = String(
      html`${families.map((f) => {
        const listed = list.filter((p) => f < 0 || familyOf(p.id) === f);
        const mine = listed.filter((p) => !p.living).sort((a, b) => genOf(a.id) - genOf(b.id) || (a.birth.year || 9999) - (b.birth.year || 9999) || a.id - b.id);
        const rows = f < 0 || all(f) || led.size ? mine.sort((a, b) => start(b) - start(a)) : mine;
        const more = within.filter((p) => (f < 0 || familyOf(p.id) === f) && !listed.includes(p));
        const rest = more.length;
        const found = !ctx.paper && ctx.filtered() && more.filter(ctx.passes).length;
        const count = found === false ? plural(rest, "earlier ancestor") : phone() ? `${found} of ${rest} match` : `${plural(rest, "earlier ancestor")}, ${found} match`;
        shown.push(...rows);
        const name = f > 0 && SITE.branches[f - 1][1];
        return rows.length || (f > 0 && rest)
          ? html`<section class="group ${f > 0 ? "f" + f : ""}" aria-label="${name ? name + " family" : "Closest generations"}">${name && html`<header><h2 class="name">${name}</h2>${rest > 0 ? html`<button type="button" class="btn plain" data-wide="${f}">${icon("plus")}${count}</button>` : all(f) ? html`<button type="button" class="btn plain" data-wide="${f}">${icon("minus")}Show fewer</button>` : ""}</header>`}<ul>${rows.map((p) => life(p, line, chosen))}</ul></section>`
          : "";
      })}`,
    );
    node.classList.toggle("quiet", !!chosen);
    // The rows may have brought a scrollbar, which takes some of the width.
    if (!again && space() !== w) return update({ again: true });
    ctx.drawn?.();
  }
  const space = () => (ctx.paper ? ctx.size().w : ctx.stage.clientWidth);
  const start = (p) => p.birth.year || (p.death.year ? p.death.year - 60 : 0);
  function life(p, line, chosen) {
    const b = p.birth.year;
    const d = p.death.year;
    const off = !b && !d;
    if (p.living) return html`<li class="life off ${line.has(p.id) ? "on" : ""} ${ctx.passes(p) ? "" : "dim"}"><button type="button" data-id="${p.id}" aria-pressed="${String(p.id === chosen)}" aria-label="${curl(p.name)}, living"><span class="label"><span class="name">${phone() ? p.first : curl(p.short)}</span></span></button></li>`;
    const x0 = off ? left : X(b || d - 40);
    const x1 = off ? left : X(d || Math.min(b + 40, range[1]));
    const label = `${curl(p.name)}, ${datesOf(p)}`;
    // The name stands after the line; before it where that leaves the window; over its end where neither side has room.
    const inset = phone() ? 12 : 36; // inside the family’s colour
    const edge = space() - inset;
    const long = (lengthOf(curl(p.short), `${line.has(p.id) ? 600 : 500} ${touch.matches ? 16 : 15}px "STIX Two Text"`) + lengthOf(datesOf(p), `400 13px "Hanken Grotesk"`) + 8) * (ctx.paper ? 0.82 : 1);
    const side = phone() ? "above" : x1 + 8 + long <= edge ? "after" : x0 - 8 - long >= inset ? "before" : "over";
    const at = { above: () => clamp(edge - long, 12, x0), after: () => x1 + 8, before: () => x0 - 8 - long, over: () => edge - long }[side]();
    const style = off ? `left:${left}px` : side === "before" ? `right:calc(100% - ${x0.toFixed(1)}px + 8px)` : `left:${at.toFixed(1)}px`;
    return html`<li class="life ${off ? "off" : ""} ${line.has(p.id) ? "on" : ""} ${ctx.passes(p) ? "" : "dim"}"><button type="button" data-id="${p.id}" aria-pressed="${String(p.id === chosen)}" aria-label="${label}">${!off && html`<i class="${lineStyle(p)} ${b ? "" : "from"} ${d ? "" : "till"}" style="left:${x0.toFixed(1)}px;width:${Math.max(4, x1 - x0).toFixed(1)}px"></i>`}<span class="label ${side === "over" ? "over" : ""}" style="${style}"><span class="name">${curl(p.short)}</span> <span class="dates">${datesOf(p)}</span></span></button></li>`;
  }

  node.addEventListener("click", (e) => {
    const more = e.target.closest("[data-wide]");
    if (more) {
      const f = +more.dataset.wide;
      wide.has(f) ? wide.delete(f) : wide.add(f);
      const top = more.closest(".group").getBoundingClientRect().top;
      update();
      const again = $$(".group", groups).find((g) => g.classList.contains("f" + f));
      if (again) ctx.stage.scrollTop += again.getBoundingClientRect().top - top;
      return;
    }
    const id = +e.target.closest("[data-id]")?.dataset.id;
    if (id) ctx.pick(id);
  });
  node.addEventListener("keydown", (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || !e.target.dataset.id) return;
    e.preventDefault();
    const all = $$("[data-id]", node);
    all[clamp(all.indexOf(e.target) + step, 0, all.length - 1)].focus();
  });
  // The year under the pointer, and who was alive in it
  const hair = $(".hair", node);
  const now = $(".now", node);
  node.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const x = e.clientX - node.getBoundingClientRect().left;
    const year = Math.round(range[0] + (x - left) / ppy);
    const on = year >= range[0] && year <= Math.min(range[1], THIS_YEAR) && e.clientY > groups.getBoundingClientRect().top - 28;
    hair.hidden = now.hidden = !on;
    if (!on) return;
    const sure = year <= THIS_YEAR - LONGEST || !shown.some((p) => p.living);
    const alive = shown.filter((p) => p.birth.year && p.death.year && p.birth.year <= year && p.death.year >= year).length;
    hair.style.left = x + "px";
    hair.style.top = groups.offsetTop + "px";
    now.style.left = clamp(x, 60, node.clientWidth - 60) + "px";
    now.textContent = sure ? `${year}, ${alive} alive` : year;
  });
  node.addEventListener("pointerleave", () => (hair.hidden = now.hidden = true));

  return {
    node,
    wide,
    update,
    get led() {
      return led;
    },
    // Rows for these people as well, each in their own family
    lead(ids) {
      led = new Set(ids);
    },
    drawn: () => shown.map((p) => p.id),
    focus(id, { animate = true } = {}) {
      const b = $(`[data-id="${id}"]`, node) || $(`[data-id="${P[id].person.id}"]`, node);
      if (!b) return;
      // Only as far as needed: whoever is in sight stays where they are.
      const r = b.getBoundingClientRect();
      const top = ctx.stage.getBoundingClientRect().top;
      const low = top + ctx.clear().bottom;
      if (r.top >= top + 32 && r.bottom <= low - 8) return;
      ctx.stage.scrollBy({ top: (r.top + r.bottom - top - 28 - low) / 2, behavior: calm.matches || !animate ? "instant" : "smooth" });
    },
    end() {},
  };
}
