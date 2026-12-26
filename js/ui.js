// Interface parts shared by every page. Each function returns an element that looks after itself.
// Their look is in css/ui.css, which is also the design system’s stylesheet.
import { $, $$, calm, clamp, el, html, icon, narrow, raw, say } from "./dom.js";
import { P, datesOf, familyOf, research, loadResearch, loadTexts, texts } from "./model.js";
import { curl, plain, plural } from "./names.js";

// The shape of the screen, as in css/shell.css: upright is a phone in the hand, sideways a phone turned.
export const upright = matchMedia("(max-width: 560px), (max-width: 760px) and (min-height: 481px)");
export const sideways = matchMedia("(min-width: 561px) and (max-width: 960px) and (max-height: 480px)");
// iOS shows :active only on a page that listens for touches.
document.addEventListener("touchstart", () => {}, { passive: true });

// ---------- Popover: a menu beside the button that opened it
let open = null;
export function closePopover(refocus = false) {
  if (!open) return;
  const { box, anchor, done } = open;
  open = null;
  box.remove();
  anchor.setAttribute?.("aria-expanded", "false");
  watch(false);
  done?.();
  if (refocus) anchor.focus?.({ preventScroll: true });
}
// It stays until a choice, a press outside or Escape. When the page moves by itself, it moves along with its button.
const moved = (e) => open && !(e.target instanceof Node && open.box.contains(e.target)) && place(open);
// The ways to other pages: the name of the site, its menu and the path
const WAYS = ".topbar a, .path a";
// A dialog lies over the whole page. A press beside it on one of those closes it and is passed on.
export const passOn = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest(WAYS)?.click();
const outside = (e) => {
  if (!open || open.box.contains(e.target) || open.anchor.contains?.(e.target)) return;
  while (open && !(e.target instanceof Node && open.box.contains(e.target))) closePopover();
  if (e.pointerType === "mouse" || e.target.closest?.(WAYS)) return;
  // The finger that closes a menu does nothing else: what lies beneath gets neither the touch nor the click after it.
  e.stopPropagation();
  const swallow = (c) => (c.preventDefault(), c.stopPropagation());
  const lifted = () => setTimeout(() => removeEventListener("click", swallow, true), 60);
  addEventListener("click", swallow, true);
  addEventListener("pointerup", lifted, { capture: true, once: true });
  addEventListener("pointercancel", lifted, { capture: true, once: true });
};
// After a click, the focus is still on the button, so Escape is heard outside the box too.
const escaped = (e) => {
  if (e.key !== "Escape" || !open || open.box.contains(e.target)) return;
  e.preventDefault();
  e.stopPropagation();
  closePopover(true);
};
const watch = (on) => {
  const act = on ? addEventListener : removeEventListener;
  act("pointerdown", outside, true);
  act("keydown", escaped, true);
  act("resize", moved);
  act("scroll", moved, true);
};
function place({ box, anchor, align }) {
  if (anchor.isConnected === false) return; // drawn anew meanwhile
  const a = anchor.getBoundingClientRect?.() || { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0 };
  if (a.bottom < 0 || a.top > innerHeight || (anchor.checkVisibility && !anchor.checkVisibility())) return closePopover();
  box.style.minWidth = Math.min(a.width, 360) + "px";
  const width = box.offsetWidth;
  const height = box.offsetHeight;
  const below = innerHeight - a.bottom - 12;
  const up = height > below && a.top > below;
  box.style.left = clamp(align === "end" ? a.right - width : a.left, 8, Math.max(8, innerWidth - width - 8)) + "px";
  box.style.top = clamp(up ? a.top - height - 4 : a.bottom + 4, 8, Math.max(8, innerHeight - height - 8)) + "px";
  box.style.setProperty("--from", up ? "bottom" : "top");
}
// anchor: the button, or { x, y } for a menu at the pointer.
// A press with Enter or the space bar arrives as a click that no pointer made. Firefox goes on calling the focus invisible after a mouse.
let byKey = false;
addEventListener("click", (e) => (byKey = e.detail === 0), true);
export function popover(anchor, content, { align = "start", className = "", done, label } = {}) {
  const same = open?.anchor === anchor;
  closePopover();
  if (same) return null;
  const box = el(html`<div class="menu pop ${className}" tabindex="-1"></div>`);
  if (label) {
    box.setAttribute("aria-label", label);
    box.setAttribute("role", "dialog");
  }
  box.append(content);
  // Inside an open dialog, the popover has to live in that dialog to stay on top.
  (anchor.closest?.("dialog") || $("#layer")).append(box);
  place({ box, anchor, align });
  anchor.setAttribute?.("aria-expanded", "true");
  open = { box, anchor, align, done };
  watch(true);
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    closePopover(true);
  });
  // Opened with the keyboard, it goes on inside.
  if (label && (byKey || anchor.matches?.(":focus-visible"))) ($("button:not(:disabled), input, a[href]", box) || box).focus({ preventScroll: true });
  return box;
}

// A menu of actions: [{ label, icon?, href?, act?, note?, checked? } | null for a line]
export function menu(anchor, items, { label = "Menu", align } = {}) {
  const content = el(
    html`<div role="menu" aria-label="${label}">${items.map((x, i) => {
      if (!x) return html`<hr>`;
      const inner = html`${x.icon && icon(x.icon)}<span class="grow">${x.label}</span>${x.note && html`<span class="end">${x.note}</span>`}${x.checked && icon("check")}`;
      return x.href
        ? html`<a class="item" role="menuitem" tabindex="-1" data-i="${i}" href="${x.href}">${inner}</a>`
        : html`<button type="button" class="item" role="menuitem" tabindex="-1" data-i="${i}">${inner}</button>`;
    })}</div>`,
  );
  const box = popover(anchor, content, { align });
  if (!box) return null;
  const rows = $$(".item", content);
  rows[0]?.focus({ preventScroll: true });
  content.onclick = (e) => {
    const row = e.target.closest(".item");
    if (!row) return;
    closePopover(true);
    items[+row.dataset.i].act?.();
  };
  content.onkeydown = (e) => {
    const at = rows.indexOf(document.activeElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key];
    if (next == null) return;
    e.preventDefault();
    rows[(next + rows.length) % rows.length].focus();
  };
  return box;
}

// ---------- Select
// options: [{ value, label, short?, count?, note?, group? }]. The first option is the default unless `initial` is given.
let ids = 0;
export function select({ label, options, value, initial, onChange, showLabel = true, searchable, plain: bare }) {
  const id = "sel" + ++ids;
  const node = el(
    html`<button type="button" class="btn select ${bare ? "plain" : ""}" aria-haspopup="listbox" aria-expanded="false"><span class="k soft"></span><span class="v"></span>${icon("chevron-down")}</button>`,
  );
  let now = value ?? options[0]?.value ?? "";
  const first = () => initial ?? options[0]?.value ?? "";
  const paint = () => {
    const chosen = options.find((o) => o.value === now) || options[0];
    $(".k", node).textContent = showLabel ? label : "";
    $(".k", node).hidden = !showLabel;
    $(".v", node).textContent = chosen?.short || chosen?.label || "";
    node.setAttribute("aria-label", `${label}: ${chosen?.label || ""}`);
  };
  function choose(next) {
    closePopover(true);
    if (next === now) return;
    now = next;
    paint();
    onChange?.(now);
  }
  function show() {
    const search = searchable ?? options.length > 14;
    const content = el(
      html`<div class="selectbody">${search && html`<label class="field">${icon("search")}<input type="search" placeholder="Find" aria-label="Find in ${label}" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="${id}"></label>`}<div class="options" id="${id}" role="listbox" aria-label="${label}" tabindex="-1"></div></div>`,
    );
    // The menu that holds this select stays open underneath.
    const under = node.closest(".pop");
    const box = under ? layered(node, content) : popover(node, content);
    if (!box) return;
    const list = $(".options", content);
    const input = $("input", content);
    const owner = input || list;
    let shown = [];
    let at = 0;
    const mark = (n, scroll = true) => {
      if (!shown.length) return;
      at = (n + shown.length) % shown.length;
      const rows = $$(".item", list);
      rows.forEach((r, i) => r.classList.toggle("at", i === at));
      owner.setAttribute("aria-activedescendant", rows[at].id);
      if (scroll) rows[at].scrollIntoView({ block: "nearest" });
    };
    const draw = () => {
      const q = plain(input?.value || "").trim();
      shown = options.filter((o) => !q || plain(o.label + " " + (o.note || "")).includes(q));
      let group;
      list.innerHTML = shown.length
        ? shown
            .map((o, i) => {
              const head = o.group && o.group !== group ? html`<div class="label" role="presentation">${(group = o.group)}</div>` : "";
              return html`${raw(head)}<div class="item" role="option" id="${id}-${i}" data-i="${i}" aria-selected="${String(o.value === now)}"><span class="grow">${o.label}${o.note && html`<small>${o.note}</small>`}</span>${o.count != null && html`<span class="end">${o.count.toLocaleString("en-US")}</span>`}${icon("check")}</div>`;
            })
            .join("")
        : String(html`<p class="label">Nothing matches</p>`);
      mark(Math.max(0, shown.findIndex((o) => o.value === now)));
    };
    list.onclick = (e) => {
      const row = e.target.closest(".item");
      if (row) choose(shown[+row.dataset.i].value);
    };
    list.onpointermove = (e) => {
      const row = e.target.closest(".item");
      if (row && +row.dataset.i !== at) mark(+row.dataset.i, false);
    };
    if (input) input.oninput = draw;
    let typed = "";
    let timer;
    content.onkeydown = (e) => {
      const step = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: shown.length - 1 }[e.key];
      if (step != null && !(input && ["Home", "End"].includes(e.key))) {
        e.preventDefault();
        mark(step);
      } else if (e.key === "Enter" || (e.key === " " && !input)) {
        e.preventDefault();
        if (shown[at]) choose(shown[at].value);
      } else if (!input && e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
        clearTimeout(timer);
        timer = setTimeout(() => (typed = ""), 700);
        typed += plain(e.key);
        const hit = shown.findIndex((o) => plain(o.label).startsWith(typed));
        if (hit >= 0) mark(hit);
      }
    };
    draw();
    if (open?.box === box) place(open); // only now is it known how tall the list is
    owner.focus({ preventScroll: true });
  }
  node.onclick = show;
  node.onkeydown = (e) => {
    if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    if (node.getAttribute("aria-expanded") !== "true") show();
  };
  Object.defineProperties(node, {
    value: { get: () => now, set: (v) => ((now = v), paint()) },
    options: {
      get: () => options,
      set: (list) => {
        options = list;
        if (!options.some((o) => o.value === now)) now = first();
        paint();
      },
    },
    isActive: { get: () => now !== first() },
    reset: { value: () => ((now = first()), paint()) },
  });
  paint();
  return node;
}
// A list opened from inside a menu: it replaces nothing and closes first.
function layered(anchor, content) {
  const parent = open;
  open = null;
  const box = popover(anchor, content, {
    done: () => {
      open = parent;
      if (parent) watch(true);
    },
  });
  return box;
}

// ---------- Segmented choice
export function segmented({ label, options, value, onChange }) {
  const node = el(
    html`<div class="seg" role="radiogroup" aria-label="${label}">${options.map((o) => html`<button type="button" role="radio" data-v="${o.value}">${o.label}</button>`)}</div>`,
  );
  const paint = () =>
    $$("button", node).forEach((b) => {
      const on = b.dataset.v === value;
      b.setAttribute("aria-checked", on);
      b.tabIndex = on ? 0 : -1;
    });
  const pick = (v, focus) => {
    if (v !== value) {
      value = v;
      paint();
      onChange?.(v);
    }
    if (focus) $(`[data-v="${v}"]`, node)?.focus();
  };
  node.onclick = (e) => {
    const b = e.target.closest("button");
    if (b) pick(b.dataset.v);
  };
  node.onkeydown = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === value);
    pick(options[(i + step + options.length) % options.length].value, true);
  };
  Object.defineProperty(node, "value", { get: () => value, set: (v) => ((value = v), paint()) });
  paint();
  return node;
}

// ---------- Switch in a menu
export function toggleRow({ label, on, onChange }) {
  const node = el(
    html`<label class="item"><span class="grow">${label}</span><input type="checkbox" role="switch" ${on ? html`checked` : ""}><span class="switch"></span></label>`,
  );
  $("input", node).onchange = (e) => onChange(e.target.checked);
  return node;
}

// ---------- Search field
export function searchField({ label, placeholder = label, value = "", onInput }) {
  const node = el(
    html`<label class="field">${icon("search")}<input type="search" placeholder="${placeholder}" aria-label="${label}" value="${value}" autocomplete="off" spellcheck="false" enterkeyhint="search"><button type="button" class="clear" aria-label="Clear search">${icon("x")}</button></label>`,
  );
  const input = $("input", node);
  const clear = $(".clear", node);
  const paint = () => (clear.hidden = !input.value);
  let timer;
  input.oninput = () => {
    paint();
    clearTimeout(timer);
    timer = setTimeout(() => onInput?.(input.value.trim()), 90);
  };
  clear.onclick = (e) => {
    e.preventDefault();
    input.value = "";
    paint();
    onInput?.("");
    input.focus();
  };
  Object.defineProperties(node, {
    value: { get: () => input.value.trim(), set: (v) => ((input.value = v), paint()) },
    isActive: { get: () => !!input.value.trim() },
  });
  paint();
  return node;
}

// ---------- Dialog: in the middle of a laptop, a sheet from the bottom of a phone
export function dialog({ title, onClose, className = "" }) {
  const node = el(
    html`<dialog class="dialog ${className}" aria-label="${title}"><header class="dialoghead"><h2 class="subheading" tabindex="-1" autofocus>${title}</h2><button type="button" class="btn plain only" data-close aria-label="Close">${icon("x")}</button></header><div class="dialogbody"></div></dialog>`,
  );
  closePopover();
  $("#layer").append(node);
  let pressed = null;
  node.addEventListener("pointerdown", (e) => (pressed = e.target));
  node.addEventListener("click", (e) => {
    const beside = e.target === node && pressed === node;
    if (beside || e.target.closest("[data-close]")) node.close();
    if (beside) passOn(e);
  });
  node.addEventListener("close", () => {
    closePopover();
    onClose?.();
    if (!upright.matches || calm.matches) return node.remove();
    // It has already let go of the page; what is left is only the picture of it going down.
    node.classList.add("leaving");
    node.inert = true;
    const down = node.animate([{ translate: `0 ${pulled}px` }, { translate: "0 100%" }], { duration: 200, easing: "ease-in", fill: "forwards" });
    down.finished.finally(() => node.remove());
  });
  let pulled = 0;
  pull(node, $(".dialoghead", node), (y) => {
    pulled = y;
    node.close();
  });
  node.showModal();
  return node;
}
// On a phone the head of a dialog drags it down. Let go lower, or flick, and it closes; otherwise it returns.
function pull(node, head, close) {
  let from = null;
  head.addEventListener("pointerdown", (e) => {
    if (!upright.matches || e.button || e.target.closest("button, input, a")) return;
    from = { id: e.pointerId, y: e.clientY, last: e.clientY, t: e.timeStamp, v: 0 };
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener("pointermove", (e) => {
    if (e.pointerId !== from?.id) return;
    const dt = e.timeStamp - from.t;
    if (dt > 0) from.v = 0.6 * from.v + (0.4 * (e.clientY - from.last)) / dt;
    from.last = e.clientY;
    from.t = e.timeStamp;
    node.classList.add("pulled");
    node.style.translate = `0 ${Math.max(0, e.clientY - from.y)}px`;
  });
  const end = (e) => {
    if (e.pointerId !== from?.id) return;
    const y = Math.max(0, from.last - from.y);
    const v = e.timeStamp - from.t > 80 ? 0 : from.v;
    from = null;
    node.style.translate = "";
    if (!y) return;
    if (e.type === "pointerup" && y + v * 180 > node.offsetHeight * 0.35) return close(y);
    node.animate([{ translate: `0 ${y}px` }, { translate: "0 0" }], { duration: calm.matches ? 0 : 240, easing: "ease-out" });
  };
  head.addEventListener("pointerup", end);
  head.addEventListener("pointercancel", end);
}

// ---------- A short message that goes away by itself
let toastTimer;
export function toast(text, action = "") {
  $(".toast")?.remove();
  const node = el(html`<div class="toast" role="status">${text}${action}</div>`);
  $("#layer").append(node);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.remove(), 4000);
}

// ---------- Tooltips: any element with data-tip, after a short pause, for mouse and keyboard
const tip = $("#tip");
let tipTimer;
const hideTip = () => {
  clearTimeout(tipTimer);
  tip.hidden = true;
};
function showTip(target) {
  tip.textContent = target.dataset.tip;
  tip.hidden = false;
  const a = target.getBoundingClientRect();
  tip.style.left = clamp(a.left + a.width / 2 - tip.offsetWidth / 2, 6, innerWidth - tip.offsetWidth - 6) + "px";
  tip.style.top = (a.top > tip.offsetHeight + 12 ? a.top - tip.offsetHeight - 6 : a.bottom + 6) + "px";
}
document.addEventListener("pointerover", (e) => {
  const target = e.pointerType === "mouse" && e.target.closest?.("[data-tip]");
  hideTip();
  if (target) tipTimer = setTimeout(() => target.isConnected && showTip(target), 420);
});
document.addEventListener("focusin", (e) => {
  const target = e.target.closest?.("[data-tip]");
  if (target?.matches(":focus-visible")) showTip(target);
  else hideTip();
});
for (const type of ["pointerdown", "keydown", "scroll"]) document.addEventListener(type, hideTip, true);

// ---------- Sharing: one button on every page
export async function copyLink(url = location.href) {
  try {
    await navigator.clipboard.writeText(url);
    toast("Link copied");
  } catch {
    prompt("Copy this link", url);
  }
}
// Printing cannot wait once it has begun, so everything the page will need is there before it does: the pictures that load
// only when they come into view, the sources, and what a page announces it still has to fetch.
const seconds = (n) => new Promise((done) => setTimeout(done, n * 1000));
let readying = false;
export async function printPage() {
  if (readying) return;
  readying = true;
  const slow = setTimeout(() => toast("Getting everything ready to print"), 400);
  const wait = [loadResearch().catch(() => {})];
  document.dispatchEvent(new CustomEvent("printsoon", { detail: { wait } }));
  await Promise.race([Promise.all(wait), seconds(10)]);
  const pictures = [...document.querySelectorAll("#view img")].filter((x) => !x.complete || x.loading === "lazy");
  for (const x of pictures) x.loading = "eager";
  await Promise.race([Promise.all(pictures.map((x) => x.decode().catch(() => {}))), seconds(8)]);
  clearTimeout(slow);
  readying = false;
  print();
}
// The keys for printing do the same as the button.
addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() !== "p" || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (!e.repeat) printPage();
});
export const printButton = (what = "Print", kind = "") => html`<button type="button" class="btn ${kind}" data-print aria-label="${what}" data-tip="${what}">${icon("printer")}</button>`;

// ---------- People and sources
// The two lines every person has everywhere: the name, then the dates with the word for how sure we are.
export const personRow = (p, { note, href = "#person/" + p.id, className = "" } = {}) =>
  html`<a class="pair ${className}" href="${href}" data-id="${p.id}"><span class="name">${curl(p.short)}</span><span>${note || datesOf(p)}</span></a>`;
export const familyClass = (id) => (familyOf(id) ? "f" + (((familyOf(id) - 1) % 4) + 1) : "");
export const personLink = (id, text) => html`<a class="name link" href="#person/${id}">${curl(text || P[id].name)}</a>`;
// Some sources have their whole report where the archive's name belongs. A list shows the name, and the source's own page has the rest.
// A few have the researcher's own notes there ("Visually verified at full HD", "BREAKTHROUGH FOR AHN 47"), which a list leaves out.
const NOTES = /\b(?:EOI|AHN|HD)\b|\b(?:confirm|establish|verify)ing\b|^(?:Visually|Directly|Direct high|Corroborat|Documents |Completes |Exhaustive|Invaluable|Exclusion|Systematic|Surviving clerk|Three independent|Judicial opinion)|^(?:Find )?(?:[\p{Lu}\d#%&'’]+[ ,-]+){2}[\p{Lu}\d]{3,}/u;
const keeper = (where) => {
  const text = String(where || "");
  if (NOTES.test(text)) return "";
  if (text.length <= 90) return text;
  const name = text.split(/ \(|(?<!\b(?:St|U\.S|Dept|Co|No|pp?|\p{Lu}))[.;:] /u)[0];
  return name.length <= 140 ? name : name.slice(0, 120).replace(/[\s,/]+\S*$/, "") + "…";
};
export const sourceList = (keys) => {
  const found = [...new Set(keys)].map((k) => research.byId?.[k]).filter(Boolean);
  return html`<ul class="sources">${found.map((s) => html`<li><a class="link" href="#records/source/${s.id}">${s.title}</a>${keeper(s.where) && html`<span class="soft small">${keeper(s.where)}</span>`}</li>`)}</ul>`;
};
export const sourceFold = (keys) => {
  const n = new Set(keys).size;
  return n
    ? html`<details class="fold" data-sources="${[...new Set(keys)].join(" ")}"><summary>${icon("chevron-right")}${plural(n, "source")}</summary>${research.ready ? sourceList(keys) : ""}</details>`
    : "";
};
// Folds opened before the sources have arrived fill in as soon as they do.
document.addEventListener(
  "toggle",
  async (e) => {
    const fold = e.target.closest?.("[data-sources]");
    if (!fold?.open || $(".sources", fold)) return;
    const { loadResearch } = await import("./model.js");
    await loadResearch();
    if (!$(".sources", fold)) fold.append(el(sourceList(fold.dataset.sources.split(" "))));
  },
  true,
);

// ---------- Texts that come after the page
/* The long texts have a file of their own. While it is on its way the page shows its name already.
   Answers false when the reader has gone on in the meantime. */
export async function awaiting(root, node, ready) {
  const word = el(html`<p class="soft vh" role="status">Loading</p>`);
  node.setAttribute("aria-busy", "true");
  node.append(word);
  root.append(node);
  const late = setTimeout(() => word.classList.remove("vh"), 600);
  await ready;
  clearTimeout(late);
  const here = node.isConnected;
  node.remove();
  return here;
}
// If it didn't come, the page says so and offers to try again.
export const lost = (what, look = "soft") => texts.failed && html`<p class="${look} lost-texts" role="status">${what} didn’t load. Check the connection. <button type="button" class="link noprint" data-texts>Try again</button></p>`;
document.addEventListener("click", async (e) => {
  const again = e.target.closest?.("[data-texts]");
  if (!again || again.disabled) return;
  again.disabled = true;
  // Draw the page anew when the texts are here, or when the site itself has changed.
  const arrived = await loadTexts().then(() => true, (error) => error.newer);
  if (arrived) return location.reload();
  again.disabled = false;
  say("Still no connection");
});

export const empty = (title, text, action, picture) =>
  html`<div class="empty">${picture}<h2 class="subheading">${title}</h2>${text && html`<p class="soft">${text}</p>`}${action}</div>`;
