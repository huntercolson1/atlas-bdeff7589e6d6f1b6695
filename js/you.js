// What a reader keeps on their own device: who they are in the family, whom they saved and whom they looked at.
// None of it is sent anywhere or put into a link.
import { $, $$, el, html, icon, memory } from "./dom.js";
import { P, datesOf, familyOf, genOf, isAbove, isMale } from "./model.js";
import { own } from "./names.js";
import { OVER, OVER_NOTE } from "./reset.js";
import { SITE } from "./site.js";
import { dialog, select, toast } from "./ui.js";

// ---------- You
// { id, steps }: the closest person in this tree the reader descends from, and how many generations above them that person is.
export let you = memory.get("you", null);
if (you && !P[you.id]) you = null;

const kin = (gen, male) => {
  const base = male ? "grandfather" : "grandmother";
  return gen === 1 ? (male ? "father" : "mother") : gen === 2 ? base : gen === 3 ? `great-${base}` : gen === 4 ? `great-great-${base}` : `${gen - 2}× great-${base}`;
};
const CHILD = ["", "", "grand", "great-grand", "great-great-grand"];
// "Your 5× great-grandmother" when the reader said who they are and descends from this person. Someone else is told by the people the
// reader does know: "Wilma’s husband", "Wilma’s grandson", or "Not in your line. Hunter’s grandfather".
export function kinship(p) {
  if (p.id === 1) return "";
  const mine = you && p.person.ids.find((id) => isAbove(id, you.id));
  if (mine) return "Your " + kin(genOf(mine) - genOf(you.id) + you.steps, isMale(mine));
  if (you) {
    const match = p.person.unions.map((u) => P[u.partner]).filter((x) => x && isAbove(x.id, you.id)).sort((a, b) => a.id - b.id)[0];
    if (match) return `${own(match.first)} ${isMale(p.id) ? "husband" : "wife"}`;
    const down = genOf(you.id) - genOf(p.id);
    if (isAbove(you.id, p.id)) return `${own(P[you.id].first)} ${CHILD[down] ?? `${down - 2}× great-grand`}${isMale(p.id) ? "son" : "daughter"}`;
    return `Not in your line. ${own(SITE.name)} ${kin(genOf(p.id), isMale(p.id))}`;
  }
  const n = genOf(p.id);
  const family = SITE.branches[familyOf(p.id) - 1]?.[1];
  return `${n} ${n === 1 ? "generation" : "generations"} back${family ? `, ${family} family` : ""}`;
}
const STEPS = ["parent", "grandparent", "great-grandparent", "great-great-grandparent"].map((label, i) => ({ value: String(i + 1), label }));
export function chooseYou() {
  let id = you?.id || 0;
  let steps = String(you?.steps || 2);
  const box = dialog({ title: "Who are you?", className: "youbox" });
  const body = $(".dialogbody", box);
  const people = [2, 3].flatMap((gen) => Object.values(P).filter((p) => genOf(p.id) === gen));
  body.append(
    el(html`<div>
      <p class="soft">Pages then say how you are related, such as “Your great-grandmother”. This stays on your device.</p>
      <div class="ask"><span>Who is your</span><span>?</span></div>
      <div role="radiogroup" aria-label="Who is it?">
        <div class="people">${people.map((p) => html`<button type="button" class="item" data-id="${p.id}" role="radio">${icon("check")}<span class="grow"><span class="name">${p.short}</span> <span class="soft small">${datesOf(p)}</span></span></button>`)}</div>
        <hr>
        <button type="button" class="item" data-id="0" role="radio">${icon("check")}<span class="grow">Just looking</span></button>
      </div>
      <hr>
      <a class="item" href="#how">${icon("info")}<span class="grow">How we did this</span></a>
      <button type="button" class="item two" data-over>${icon("rotate-cw")}<span class="grow">${OVER}<small>${OVER_NOTE}</small></span></button>
    </div>`),
  );
  $(".ask span", body).after(select({ label: "Relationship", options: STEPS, value: steps, showLabel: false, onChange: (v) => (steps = v) }));
  const paint = () => {
    for (const b of $$("[data-id]", body)) b.setAttribute("aria-checked", String(+b.dataset.id === id));
  };
  body.onclick = (e) => {
    const b = e.target.closest("[data-id]");
    if (!b) return;
    id = +b.dataset.id;
    paint();
  };
  box.append(el(html`<footer class="dialogfoot"><button type="button" class="btn primary">Done</button></footer>`));
  $(".dialogfoot .btn", box).onclick = () => {
    you = id ? { id, steps: +steps } : null;
    memory.set("you", you);
    memory.set("greeted", 1); // the line that asks has its answer
    paintYou();
    box.close();
    dispatchEvent(new CustomEvent("you"));
  };
  paint();
}
// “You: Wilma’s grandchild”. Where the bar is short it stays “You”, and only a screen reader says the rest.
const short = matchMedia("(max-width: 1000px)");
export const paintYou = () => {
  const node = $(".you span");
  if (!node) return;
  const who = you ? `You: ${own(P[you.id].first)} ${"great-".repeat(Math.max(0, you.steps - 2))}${you.steps > 1 ? "grandchild" : "child"}` : "You";
  node.textContent = short.matches ? "You" : who;
  node.parentElement.setAttribute("aria-label", who);
};
short.addEventListener("change", paintYou);

// ---------- Saved and lately seen, by the key that never changes when the research moves someone
const keyOf = (p) => p.person.key || String(p.person.id);
const find = (keys) => keys.map((k) => Object.values(P).find((p) => p.id === p.person.id && keyOf(p) === k)).filter(Boolean);
export const saved = () => find(memory.get("saved", []));
export const isSaved = (p) => memory.get("saved", []).includes(keyOf(p));
export function toggleSaved(p) {
  const keys = memory.get("saved", []);
  const on = !keys.includes(keyOf(p));
  memory.set("saved", on ? [keyOf(p), ...keys] : keys.filter((k) => k !== keyOf(p)));
  toast(on ? `Saved ${p.first}` : `Removed ${p.first}`, on ? html`<a href="#people/saved">See saved people</a>` : "");
  dispatchEvent(new CustomEvent("saved"));
  return on;
}
export const recent = () => find(memory.get("recent", []));
export const looked = (p) => memory.set("recent", [keyOf(p), ...memory.get("recent", []).filter((k) => k !== keyOf(p))].slice(0, 8));
