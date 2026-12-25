// Start over: the site as on a first visit, for someone who has set so much that they can’t find their way back.
// What it puts away waits for one Undo. The people a reader saved are never touched.
import { $, el, html } from "./dom.js";

export const OVER = "Start over";
export const OVER_NOTE = "Clears your filters and settings. People you saved stay.";
const OURS = "family:";
const SAVED = OURS + "saved";
const BEFORE = OURS + "before";
const AT = OURS + "at"; // where every page stood, written by the router
const quietly = (act) => {
  try {
    return act();
  } catch {
    return null; // a private window may refuse storage; the page still opens anew
  }
};
const ours = (store) => Object.keys(store).filter((k) => k.startsWith(OURS) && k !== SAVED);
const clear = (store) => ours(store).forEach((k) => store.removeItem(k));

// The router writes its notes when the page is left. `last` runs after it and has the last word.
function reopen(hash, state, last) {
  addEventListener("pagehide", () => quietly(last));
  history.replaceState(state, "", hash);
  location.reload();
}
/* from: the address the reader was on, when it isn’t the one in the bar any more; null when they came by a link to #reset */
export function reset({ from } = {}) {
  const before = { hash: (from ?? location.hash) || "#family", state: from === undefined ? history.state : null };
  if (from === null) before.hash = "#family";
  quietly(() => {
    before.settings = Object.fromEntries(ours(localStorage).map((k) => [k, localStorage.getItem(k)]));
    clear(localStorage);
  });
  reopen("#family", null, () => {
    if (from !== null) before.at = sessionStorage.getItem(AT);
    // The page that was left last stands last in the notes.
    if (from && before.at) before.state = { key: JSON.parse(before.at).at(-1)?.[0] };
    clear(sessionStorage);
    sessionStorage.setItem(BEFORE, JSON.stringify(before));
  });
}
function undo({ hash, state, settings, at }) {
  quietly(() => {
    clear(localStorage);
    for (const [k, v] of Object.entries(settings || {})) localStorage.setItem(k, v);
  });
  reopen(hash, state, () => at && sessionStorage.setItem(AT, at));
}
// After the page has opened again. The message stays longer than others, and as long as someone is on it, so that Undo can be reached.
export function arrive() {
  const before = quietly(() => JSON.parse(sessionStorage.getItem(BEFORE)));
  if (!before) return;
  quietly(() => sessionStorage.removeItem(BEFORE));
  $(".toast")?.remove();
  const node = el(html`<div class="toast" role="status">Everything’s back to how it started<button type="button" class="link">Undo</button></div>`);
  $("button", node).onclick = () => undo(before);
  $("#layer").append(node);
  let timer;
  const wait = () => (timer = setTimeout(() => node.remove(), 15000));
  const hold = () => clearTimeout(timer);
  for (const type of ["pointerenter", "focusin"]) node.addEventListener(type, hold);
  for (const type of ["pointerleave", "focusout"]) node.addEventListener(type, () => (hold(), wait()));
  wait();
}
