"use strict";
// One page per person.
PAGES.person = (view, [, key]) => {
  const id = +key,
    a = P[id],
    sure = counted(a),
    child = id > 1 ? id >> 1 : 0,
    who = first(a);
  const line = lineTo(id),
    family = [
      ...parentsOf(id).map((k) => [k, (counted(P[k]) ? "" : "Possible ") + (male(k) ? "father" : "mother")]),
      ...a.kin.map(([k, label]) => [
        k,
        label === "Co-parent" ? "Co-parent" : id > 3 ? (male(k) ? "Husband" : "Wife") : "Marriage index",
      ]),
      ...(child ? [[child, (sure ? "" : "Possible ") + (child % 2 ? "daughter" : "son")]] : []),
    ];
  const refs = [...a.edge, ...a.refs, ...a.events.flatMap((e) => e[2].split(" "))];
  const related = tales
    .map((t, i) => (t[5].includes(id) ? `<li><a href="#stories/${i + 1}">${esc(t[1])}</a></li>` : ""))
    .join("");
  const relatives = DATA.collateral
    .map((c, i) => (c.ids.includes(id) ? `<li><a href="#people/kin/${i + 1}">${esc(c.name)}</a></li>` : ""))
    .join("");
  const alt = DATA.alternatives.filter((c) => c.child === id);
  const portrait = {
    7: ["Her memorial page includes a portrait.", "e"],
    14: ["His sister Mildred’s memorial page includes her photograph.", "mil"],
  }[id];
  const path = line
    .slice(1)
    .map(
      (k, i) =>
        `${male(line[i]) ? "father" : "mother"} of ${`<a href="#person/${k}">${esc(k === 1 ? "Audrey" : bare(P[k]))}</a>`}`,
    )
    .join(", ");
  view.innerHTML = `<article class="split ${a.side}">
  <header class="panel id ${sure ? "" : "open"} ${id === 1 ? "m" : a.side}">
    <h1 tabindex="-1">${esc(a.name)}</h1><p class="rel">${esc(fullRelation(a))}</p>
    ${a.years || a.place ? `<dl class="vitals">${a.years ? `<div><dt class="vh">Dates</dt><dd>${esc(cap(a.years))}</dd></div>` : ""}${a.place ? `<div><dt class="vh">Places</dt><dd>${esc(placeOf(a))}</dd></div>` : ""}</dl>` : ""}
    ${id === 1 ? "" : `<div class="sure">${statusOf(a)}<p>${esc(certaintyText(a))}</p></div>`}
    <a class="seat" href="#family/${id}">${Chart.mini(id)}<span><svg aria-hidden="true" class="lucide lucide-network" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <rect x="16" y="16" width="6" height="6" rx="1" /> <rect x="2" y="16" width="6" height="6" rx="1" /> <rect x="9" y="2" width="6" height="6" rx="1" /> <path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" /> <path d="M12 12V8" /> </svg>${id === 1 ? "Family chart" : "Show in tree"}</span></a>
  </header>
  <div class="main"><p class="story">${esc(a.story)}</p>
    ${facts([
      ["Born", [a.birth_date, a.birth_place]],
      ["Died", [a.death_date, a.death_place]],
      ["Other names", a.alt_names],
      ["Maiden name", a.maiden],
      ["Occupation", a.occupation],
      ["Military service", a.military],
      ["Migration", a.immigration],
      ["Burial", a.burial],
      ["Religion", a.religion],
    ])}
    ${a.image ? scan(a.image) : ""}${a.recordScans?.length ? `<section class="feature"><h2>Family records</h2>${a.recordScans.map(scan).join("")}</section>` : ""}
    <div class="cols"><div>
      ${a.events.length ? `<section><h2>In the records</h2><ol class="events">${a.events.map(([y, t, k]) => `<li><b>${esc(y)}</b><div><p class="prose">${esc(t)}</p>${sourceFold(k.split(" "))}</div></li>`).join("")}</ol></section>` : ""}
      ${a.issue ? `<section><h2>${sure ? "Evidence and questions" : "Why this is unproven"}</h2><p class="prose">${esc(a.issue)}</p></section>` : ""}
      ${alt.map((c) => `<section><h2>Another proposal</h2><p class="prose">${esc(c.proposed)}. ${esc(c.issue)}</p>${sourceFold(c.refs)}</section>`).join("")}
    </div><div>
      <section><h2>Family</h2><ul class="kin">${family.map(([k, w]) => `<li><span>${cap(w)}</span>${personLink(k)}</li>`).join("")}</ul>
      ${line.length > 2 ? `<p class="prose">${sure ? "" : "Proposed line through "}${esc(who)}, ${path}.</p>` : ""}${id === 1 ? '<p class="prose">Husband · Hunter Colson</p>' : ""}${a.family ? `<p class="prose">${esc(a.family)}</p>` : ""}
      ${portrait ? `<p class="prose">${portrait[0]}</p>${sources([portrait[1]])}` : ""}</section>
      ${related ? `<section><h2>Stories</h2><ul class="links">${related}</ul></section>` : ""}
      ${relatives ? `<section><h2>Extended family and associates</h2><ul class="links">${relatives}</ul></section>` : ""}
      ${
        BRANCHES.some((b) => b.people.some((p) => p.id === id))
          ? `<section><h2>Research notes</h2><ul class="links">${BRANCHES.filter((b) =>
              b.people.some((p) => p.id === id),
            )
              .map(
                (b) =>
                  `<li><a href="#records/notes/${b.id}">${esc(b.title)} · ${b.round === 5 ? "Latest findings" : b.round === 4 ? "Follow-up" : "Earlier study"}</a></li>`,
              )
              .join("")}</ul></section>`
          : ""
      }
      
    </div></div>
    <section class="all"><h2>Sources</h2>${sources(refs)}</section>
  </div></article>`;
};
