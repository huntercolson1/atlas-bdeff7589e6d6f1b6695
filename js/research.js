"use strict";
const archivePaths = {};
const researchText = (s) =>
  esc(
    String(s || "")
      .replace(/\s*\([bc]\d+\)/g, "")
      .replace(/\s*—\s*/g, ", "),
  );
function initArchive() {
  for (const a of ARCHIVE) {
    a.pages.forEach((path, i) => {
      if (!/\.(?:jpe?g|webp|png)$/i.test(path)) return;
      const k = "archive" + a.id + "_" + i;
      SCANS[k] = k;
      FRAME[k] = [0, 1];
      archivePaths[k] = path;
      S[k] = [a.title, a.branch + " · " + a.filename + " · " + a.rights, S[a.keys[0]]?.[2] || ""];
    });
  }
}
function archiveButton(a) {
  const links = a.pages.map((path, i) => {
    const k = "archive" + a.id + "_" + i,
      label = a.pages.length > 1 ? "Page " + (i + 1) : "View scan";
    return archivePaths[k]
      ? `<button class="text" data-scan="${k}">${label}</button>`
      : `<a class="text" href="${esc(path)}" target="_blank" rel="noopener noreferrer">Open ${esc(path.split(".").at(-1).toUpperCase())}</a>`;
  });
  return links.length ? links.join(" ") : `<p class="soft">${esc(a.reason)}</p>`;
}
function evidence(view, specific) {
  const branches = [...new Set(ARCHIVE.map((a) => a.branch))];
  view.innerHTML = `<div class="wrap page">${heading("records", "archive")}<div class="subhead"><div><h2>Evidence archive</h2><p class="prose">Browse the ${ARCHIVE.length} items collected during the research, including supporting pages and records checked to rule out a match.</p></div></div>
 <div class="head"><div class="picks">${choice("collection", "Collection", [["", "All collections"], ...branches.map((b) => [b, b])])}<label class="pick within"><span>Search archive</span><input id="q" type="search" autocomplete="off"></label></div><output></output></div><div class="inventory"></div></div>`;
  const q = $("#q", view),
    select = $("#collection", view);
  if (specific && ARCHIVE.some((a) => a.keys.includes(specific))) q.value = specific;
  const show = () => {
    const rows = ARCHIVE.filter(
      (a) =>
        (!select.value || a.branch === select.value) &&
        (Object.hasOwn(DATA.detail, q.value)
          ? a.keys.includes(q.value)
          : includesWords(
              [a.title, a.branch, a.filename, ...a.keys.flatMap((k) => [k, S[k]?.[0]])].join(" "),
              q.value,
            )),
    );
    $("output", view).textContent = rows.length + " of " + ARCHIVE.length + " items";
    $(".inventory", view).innerHTML =
      rows
        .map(
          (a) =>
            `<article class="entry"><div><p class="soft">${esc(a.branch)}</p></div><div><h2>${researchText(a.title)}</h2><p class="fine">${esc(a.filename)}</p>${sourceFold(a.keys)}</div><div class="actions">${archiveButton(a)}</div></article>`,
        )
        .join("") || '<p class="none">No records match this search.</p>';
  };
  q.oninput = select.onchange = show;
  show();
}
const historicTimeline = () =>
  DATA.context_essays.historical_timeline
    .map(
      (e) =>
        `<article class="entry"><div><h2>${esc(e.year)}</h2>${esc(e.region)}</div><div><p class="prose">${researchText(e.event)}</p>${sourceFold(e.sources)}</div><div>${people(e.people.map((s) => +s.slice(1)).filter((id) => P[id]))}</div></article>`,
    )
    .join("");
function branchNotes(b) {
  const para = (t) => (t ? `<p class="prose">${researchText(t)}</p>` : "");
  const rows = (title, arr, format) =>
    arr.length
      ? `<details class="notebook"><summary>${title} <span>${arr.length}</span></summary>${arr.map((v) => `<article class="fieldnote">${format(v)}${sourceFold(v.sources || [])}</article>`).join("")}</details>`
      : "";
  const who = (x) => `<h3>${esc(x)}</h3>`;
  const profile = (a) =>
    who(a.name) +
    (P[a.id] ? `<a class="text" href="#person/${a.id}">Read current profile</a>` : "") +
    para(a.story) +
    para(a.issues) +
    facts(a.facts) +
    a.events
      .map(
        (e) =>
          `<div class="fieldEvent"><b>${esc([e.date, e.place].filter(Boolean).join(" · "))}</b>${para(e.what)}${sourceFold(e.sources)}</div>`,
      )
      .join("");
  return `<div class="notetitle"><a href="#records/notes" class="text">All research notes</a><h2>${esc(b.title)}</h2>${para(b.note)}<p class="fine">These are working notes from ${b.round === 5 ? "the latest family research" : b.round === 4 ? "the follow-up study" : "the earlier study"}. For the current assessment of a relationship, see the family tree.</p></div>
 ${rows("Family stories", b.stories, (s) => who(s.title) + para(s.text))}
 ${rows("People and events", b.people, profile)}
 ${rows("Parent and child links", b.links, (l) => who(l.parent + " and " + l.child) + para(l.role + " · " + l.confidence) + para(l.reasoning))}
 ${rows("Couples", b.spouses, (l) => who(l.a + " and " + l.b) + para([l.date, l.place].filter(Boolean).join(" · ")) + para(l.note))}
 ${rows("Extended family and associates", b.collateral, (c) => who(c.name) + para(c.relation) + para(c.why_it_matters))}
 ${rows("Other possibilities", b.candidates, (c) => who(c.name) + para(c.proposal) + para(c.confidence) + para(c.test))}
 ${rows("Search log", b.logs, (l) => who(l.target) + para(l.query) + para(l.result) + `<p class="fine">${esc(l.date)} ${/^https?:\/\/\S+$/.test(l.url) ? `<a class="text" target="_blank" rel="noopener noreferrer" href="${esc(l.url)}">Open reference</a>` : ""}</p>`)}
 <details class="notebook"><summary>Sources <span>${b.sources.length}</span></summary>${sources(b.sources)}</details>`;
}
function researchIndex() {
  return `<div class="studyindex">${[5, 4, 3]
    .map(
      (r) =>
        `<section><h2>${r === 5 ? "Latest findings" : r === 4 ? "Follow-up studies" : "Earlier studies"}</h2>${BRANCHES.filter(
          (b) => b.round === r,
        )
          .map((b) => `<a href="#records/notes/${b.id}">${esc(b.title)}</a>`)
          .join("")}</section>`,
    )
    .join("")}</div>
 <details class="notebook"><summary>Historical timeline <span>14</span></summary>${historicTimeline()}</details>
 <details class="notebook"><summary>Military and regional histories <span>7</span></summary>
 ${[...DATA.context_essays.military_histories, ...DATA.context_essays.immigration_and_regional_essays]
   .map(
     (e) =>
       `<article class="fieldnote"><h3>${researchText(e.title)}</h3>${e.essay
         .split(/\n+/)
         .map((p) => `<p class="prose">${researchText(p)}</p>`)
         .join(
           "",
         )}${(e.campaigns || []).map((c) => `<p class="prose"><b>${esc(c.date)}</b> · ${researchText(c.event)}</p>`).join("")}${sourceFold(e.sources)}</article>`,
   )
   .join("")}</details>${notes()}`;
}
