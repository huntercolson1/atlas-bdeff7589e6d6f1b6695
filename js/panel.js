// Who this is, in the panel beside the tree and in the sheet on a phone.
import { html, icon } from "./dom.js";
import { artFor } from "./art.js";
import { P, childOf, datesOf, doubt, evidence, familyOf, isMale, lineTo, parentsOf } from "./model.js";
import { curl, own } from "./names.js";
import { isSaved, kinship } from "./you.js";

const HER = (p) => (p.sex === "F" ? "her" : p.sex === "M" ? "his" : "their");
const row = (id, { dates = true } = {}) =>
  html`<button type="button" class="pair" data-pick="${id}"><span class="name">${curl(P[id].short)}</span>${dates && html`<span>${datesOf(P[id])}</span>`}</button>`;
const part = (title, body) => html`<section class="section"><h3>${title}</h3>${body}</section>`;

const event = (word, e) => {
  const when = [e.date, e.place && curl(e.place.replace(/, (USA|United States)$/, ""))].filter(Boolean);
  return when.length ? html`<div class="fact"><dt>${word}</dt><dd>${when[0]}${when[1] && html`<span class="soft small">${when[1]}</span>`}</dd></div>` : "";
};

// base: the person the tree starts from. with: a second person whose line is shown too.
export function personPanel(p, { base = 1, other = 0, chart } = {}) {
  const e = evidence(p);
  const partners = [...new Set(p.person.unions.map((u) => u.partner))].filter((id) => P[id]);
  // Someone can stand in two places of the tree: the husband or wife beside this person comes first.
  const beside = (id) => (P[id].person.ids.includes(p.id ^ 1) ? p.id ^ 1 : id);
  const line = lineTo(p.id).slice(1).filter((id) => id >= base);
  const told = p.person.stories.length;
  return html`
    <header class="who-head">
      <h2 class="heading" tabindex="-1">${curl(p.name)}</h2>
      <p class="soft">${p.living ? "Living" : p.years || "Dates not known"}</p>
      ${p.id > 1 && html`<p class="soft">${kinship(p)}</p>`}
    </header>
    <div class="buttons">
      <a class="btn primary" href="#person/${p.id}">Open ${HER(p)} page</a>
      ${p.person.stops.some((s) => s.mapped) && html`<a class="btn" href="#places?person=${p.person.id}">Places</a>`}
      ${p.id > 1 && html`<a class="btn" href="#line/${p.id}">Follow the line</a>`}<button type="button" class="btn only" data-save aria-pressed="${String(isSaved(p))}" aria-label="${isSaved(p) ? "Remove from saved" : "Save"}" data-tip="${isSaved(p) ? "Saved" : "Save"}">${icon("bookmark")}</button>
      <button type="button" class="btn only" data-more aria-label="More" aria-haspopup="menu" data-tip="More">${icon("ellipsis")}</button>
    </div>
    ${other && P[other] ? meeting(p, P[other]) : ""}
    ${(p.birth.date || p.birth.place || p.death.date || p.death.place) && !p.living && html`<section class="section"><dl class="facts">${event("Born", p.birth)}${event("Died", p.death)}</dl></section>`}
    ${parentsOf(p.id).length ? part("Parents", parentsOf(p.id).map((id) => row(id))) : part("Parents", html`<p class="soft">Not found yet</p>`)}
    ${partners.length ? part("Married", partners.map((id) => row(beside(id)))) : ""}
    ${p.id > 1 && part(isMale(childOf(p.id)) ? "Son in this line" : "Daughter in this line", row(childOf(p.id)))}
    ${p.id > 1 &&
    part(
      "How sure we are",
      html`<p class="sure"><b>${e.label}</b> as the ${isMale(p.id) ? "father" : "mother"} of ${curl(P[childOf(p.id)].first)}. ${e.text}</p><p><a class="link" href="#person/${p.id}/evidence">See the evidence</a></p>`,
    )}
    ${told ? part(told > 1 ? "In these stories" : "In this story", p.person.stories.slice(0, 3).map((s) => html`<a class="pair story" href="${s.url}"><span class="mini">${artFor(s, { ratio: "square", family: familyOf(p.id) })}</span><span class="name">${curl(s.title)}</span></a>`)) : ""}
    ${line.length > 1 ? part("The line down from here", html`<ol class="descent">${line.map((id) => html`<li>${row(id, { dates: false })}</li>`)}</ol>`) : ""}
    ${chart && html`<p class="noprint">${chart}</p>`}`;
}

// Where two lines come together
// The end of a sentence: “Sr.” already has its full stop.
const stop = (s) => curl(s).replace(/\.$/, "") + ".";
export function meeting(a, b) {
  // Someone can stand in two places of the tree, so every place of both is looked at and the closest answer wins.
  if (a.person === b.person) return html`<section class="section related"><h3>With ${curl(b.short)}</h3><p>That’s the same person, in another place of the tree.</p><button type="button" class="link" data-alone>Show one line only</button></section>`;
  const depth = (id) => Math.floor(Math.log2(id));
  let best = null;
  for (const x of a.person.ids)
    for (const y of b.person.ids) {
      let [m, n] = [x, y];
      while (m !== n) m > n ? (m >>= 1) : (n >>= 1);
      const steps = depth(x) + depth(y) - 2 * depth(m);
      const direct = m === x || m === y;
      if (!best || direct > best.direct || (direct === best.direct && steps < best.steps)) best = { x, y, at: m, steps, direct };
    }
  const { x, y, at } = best;
  const parents = (p) => p.person.ids.flatMap((id) => [P[id * 2], P[id * 2 + 1]]).filter(Boolean).map((q) => q.person);
  const shared = [...new Set(parents(a).filter((q) => parents(b).includes(q)))];
  const m = P[at];
  const how = (id) => {
    const n = depth(id) - depth(at);
    const word = isMale(id) ? "father" : "mother";
    return n === 1 ? word : n === 2 ? "grand" + word : n === 3 ? "great-grand" + word : `${n - 2}× great-grand${word}`;
  };
  const sibling = (p) => (isMale(p.id) ? "brother" : "sister");
  const text = best.direct
    ? html`${curl((at === x ? b : a).first)} is the ${how(at === x ? y : x)} of ${stop(m.short)}`
    : shared.length
      ? html`They are ${isMale(a.id) === isMale(b.id) ? sibling(a) + "s" : "brother and sister"}, and children of ${stop(P[shared[0].id].short + (shared[1] ? ` and ${P[shared[1].id].short}` : ""))}`
      : best.steps === 2
        ? html`They are the parents of ${stop(m.short)}`
        : html`Their lines meet in ${stop(m.short)} ${curl(a.first)} is ${own(m.first)} ${how(x)}, and ${curl(b.first)} is ${own(m.first)} ${how(y)}.`;
  const unsure = [...new Set([x, y].flatMap((id) => lineTo(id).filter((k) => k > at)))].filter((k) => doubt(P[k])).length;
  return html`<section class="section related"><h3>With ${curl(b.short)}</h3><p>${text}${unsure ? html` <span class="soft">${unsure === 1 ? "One link on the way is" : `${unsure} links on the way are`} not confirmed yet.</span>` : ""}</p><button type="button" class="link" data-alone>Show one line only</button></section>`;
}
