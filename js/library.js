"use strict";
initArchive();
const sections = {
  people: [
    ["", "Ancestors"],
    ["kin", "Extended family"],
    ["candidates", "Research leads"],
    ["names", "Surnames"],
  ],
  records: [
    ["", "Documents"],
    ["archive", "Archive"],
    ["sources", "Sources"],
    ["gallery", "Gallery"],
    ["files", "Book & charts"],
    ["notes", "Research notes"],
  ],
};
function heading(page, sub = "") {
  return `<header class="sectionhead"><h1 tabindex="-1">${cap(page)}</h1><nav aria-label="${cap(page)} sections">${sections[page].map(([key, title]) => `<a href="#${page}${key ? "/" + key : ""}" ${key === sub ? 'aria-current="page"' : ""}>${title}</a>`).join("")}</nav></header>`;
}
const includesWords = (text, q) =>
  norm(q)
    .trim()
    .split(/\s+/)
    .every((w) => norm(text).includes(w));
function otherMatches(q) {
  if (!q.trim()) return [];
  return DATA.collateral.flatMap((c, i) =>
    includesWords([c.name, c.relation].join(" "), q)
      ? [{ ...c, label: "Extended family & associates", url: "#people/kin/" + (i + 1), code: "kin" + i }]
      : [],
  );
}
for (const [key, pic] of Object.entries(DATA.plates)) {
  SCANS[key] = "plate" + key;
  FRAME[key] = [0, pic.width / pic.height];
  S[SCANS[key]] = [pic.title.replaceAll(" — ", ", "), pic.attribution, pic.source_url];
}
const gallery = () => `<div class="gallery">${Object.keys(DATA.plates).map(scan).join("")}</div>`;
function kinEntry(c, i) {
  return `<article class="entry"><div><h2>${esc(c.name)}</h2><p class="soft">${esc(c.branch)}</p></div>
 <div><p class="prose"><b>${esc(cap(c.relation))}</b></p><p class="prose">${esc(c.why_it_matters)}</p>${sourceFold(c.sources)}</div><div>${people(c.ids)}</div></article>`;
}
function candidate(c) {
  return `<article class="entry"><div><h2>${personLink(c.id)}</h2><div>${statusOf(c)}</div></div><div>${c.issue ? `<p class="prose">${esc(c.issue)}</p>` : esc(certaintyText(c))}${sourceFold(c.edge)}</div><div><a href="#family/${c.id}">Show in the chart</a></div></article>`;
}
function facts(pairs) {
  return `<dl class="facts">${pairs
    .map(([label, val]) => [label, [val].flat().filter(Boolean).join(" · ")])
    .filter(([, s]) => s)
    .map(([l, s]) => `<div><dt>${esc(l)}</dt><dd>${esc(s)}</dd></div>`)
    .join("")}</dl>`;
}
const surnameNote = (s) =>
  `<article class="entry"><div><h2>${esc(s.surname)}</h2><p class="soft">${esc(s.variants.join(", "))}</p></div><div><p class="prose"><b>${esc(s.origin)}</b></p><p class="prose">${esc(s.meaning)}</p></div><div>${people(everyone.filter((a) => s.variants.some((v) => norm(a.name).includes(norm(v)))).map((a) => a.id))}</div></article>`;
const notes = () =>
  [
    ["conflicts", "Conflicting evidence"],
    ["dead_ends", "Unsuccessful searches"],
    ["next_steps", "Records to look for"],
  ]
    .map(
      ([key, label]) =>
        `<details class="notebook"><summary>${label} <span>${DATA[key].length}</span></summary>${DATA[key].map((row) => `<div class="entry"><h3>${esc(row.branch)}</h3><p class="prose">${esc(row.note)}</p></div>`).join("")}</details>`,
    )
    .join("");
function sourceRow(key) {
  const r = DATA.detail[key],
    [title, where, url] = S[key],
    what = [r.repository, r.locator, r.says].filter(Boolean);
  return `<article class="entry"><div><h2>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(title)}</a>` : esc(title)}</h2>${ARCHIVE.some((a) => a.keys.includes(key)) ? `<a class="text" href="#records/archive/${key}">View in archive</a>` : ""}</div>
 <div>${[...new Set(what.length ? what : [where])].map((t) => `<p class="prose">${esc(t)}</p>`).join("")}</div><div>${people(everyone.filter((a) => [...a.refs, ...a.edge, ...a.events.flatMap((e) => e[2].split(" "))].includes(key)).map((a) => a.id))}</div></article>`;
}
const lastQuery = {};
function extraPage(view, [page, sub, index]) {
  const ctx = DATA.context_essays;
  if (page === "people" && sub === "candidates" && Number(index) > 0 && Number(index) <= 12) {
    const id = [16, 17, 32, 33, 34, 35, 18, 19, 36, 37, 38, 39][Number(index) - 1];
    PAGES.person(view, ["person", id]);
    return true;
  }
  if (page === "records" && sub === "archive") {
    evidence(view, index);
    return true;
  }
  const b = page === "records" && sub === "notes" && BRANCHES.find((a) => a.id === index);
  if (b) {
    view.innerHTML = `<div class="wrap page">${heading(page, sub)}${branchNotes(b)}</div>`;
    return true;
  }
  const choices = {
    kin: [
      "Extended family and associates",
      "Siblings, cousins, neighbors and other households mentioned in the records. Some entries cover several people. The notes distinguish known relationships from possible ones.",
      DATA.collateral,
      kinEntry,
    ],
    candidates: [
      "Research leads",
      "Each person below has at least one uncertain connection to Audrey. Select a name to read the evidence.",
      ancestors.filter((a) => !counted(a)),
      candidate,
    ],
    names: [
      "Surname origins",
      "These are possible meanings and spellings. A name alone cannot establish kinship or a place of birth.",
      ctx.surname_origins,
      surnameNote,
    ],
    sources: [
      "Source index",
      "Search across the citations, names and locations in the research. Some repositories require an account.",
      Object.keys(DATA.detail).sort((a, b) => S[a][0].localeCompare(S[b][0])),
      sourceRow,
    ],
    gallery: [
      "Photographs, maps and illustrations",
      "These images show places, ships and events from the family’s history. Select an image to see its credit and original source.",
      null,
      gallery,
    ],
    notes: [
      "Research notes",
      "These working notes preserve the course of the research. Later records resolve some of the earlier questions. The profiles reflect the latest conclusions.",
      null,
      researchIndex,
    ],
    files: ["Family book and charts", "", null, downloadList],
  };
  if (!sub || !sections[page].some(([key]) => key === sub)) return false;
  const [title, intro, items, render] = choices[sub],
    one = items && sub === "kin" && items[Number(index) - 1];
  view.innerHTML = `<div class="wrap page">${heading(page, sub)}<div class="subhead"><div><h2>${title}</h2>${intro ? `<p class="prose">${intro}</p>` : ""}</div>
 ${one ? `<a class="text" href="#${page}/${sub}">See all entries</a>` : items ? `<label class="pick within"><span>Search <output></output></span><input id="q" type="search" autocomplete="off"></label>` : ""}</div><div class="entries"></div></div>`;
  const out = $(".entries", view);
  if (!items) {
    out.innerHTML = render();
    return true;
  }
  if (one) {
    out.innerHTML = render(one);
    return true;
  }
  $("#q", view).value = lastQuery[sub] || "";
  const search = () => {
    const q = (lastQuery[sub] = $("#q", view).value),
      filtered = items.filter((it) =>
        includesWords(
          sub === "sources"
            ? [it, S[it], ...Object.values(DATA.detail[it])].join(" ")
            : Object.values(it).join(" "),
          q,
        ),
      );
    $("output", view).textContent =
      filtered.length === items.length
        ? "· " + items.length + " entries"
        : filtered.length + " of " + items.length;
    out.innerHTML = filtered.map(render).join("") || '<p class="none">No matches. Try another spelling.</p>';
  };
  $("#q", view).oninput = search;
  search();
  return true;
}
function downloadList() {
  const stem = "Audrey_Pelster_Colson_",
    charts = [
      ["Audrey_Master_Family_Tree_36x24", "The family tree", "36 × 24 in"],
      ["Audrey_Heirloom_Fan_Chart_24x24", "Fan chart", "24 × 24 in"],
      [
        "Detail_01_Maternal_Grandmother_Emilie_Obermeier_Bavaria",
        "Emilie Obermeier’s Bavarian family",
        "18 × 12 in",
      ],
      [
        "Detail_02_Maternal_Grandfather_Bob_Linton_Brooks_Manley",
        "Robert Linton’s Kentucky and Ohio family",
        "18 × 12 in",
      ],
      ["Detail_03_Paternal_Pelster_Cummins_Research_Map", "Pelster and Cummins family lines", "18 × 12 in"],
    ];
  const file = (path, label) =>
    `<a href="downloads/${path}" ${path.endsWith(".pdf") ? 'target="_blank" rel="noopener noreferrer"' : "download"}><svg aria-hidden="true" class="lucide lucide-download" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M12 15V3" /> <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /> <path d="m7 10 5 5 5-5" /> </svg>${label}</a>`;
  const row = (title, note, links) =>
    `<div class="file"><div><h3>${title}</h3><p>${note}</p></div><div>${links}</div></div>`;
  return `<div class="book"><img src="scans/context/woerth_an_der_donau_wening_1726.jpg" alt="Wörth an der Donau in a 1726 engraving by Michael Wening"><div><h2>Audrey Lee Pelster Colson</h2><p class="prose">The illustrated family history brings together the parish books of Bavaria, passenger lists from Bremen and family records from Kentucky, Ohio and California.</p>${file(stem + "Family_History_Book.pdf", "Family book (PDF)")}</div></div>
 <div class="filegroup"><h2>Printable charts</h2><div>${charts.map(([key, title, size]) => row(title, size, file(key + ".pdf", "PDF") + file(key + ".svg", "SVG"))).join("")}</div></div>
 <div class="filegroup"><h2>Research files</h2><div>
 ${row("Research summary", "Coverage, evidence and open questions", file("RESEARCH_SUMMARY.pdf", "PDF") + file("RESEARCH_SUMMARY.md", "Text"))}
 ${row("Genealogy workbook", `Family data and ${DATA.stats.total_sources} sources`, file(stem + "Master_Genealogy.xlsx", "Excel"))}
 ${row("Family database", "People, relationships, evidence and notes", file("master_tree.json", "JSON") + file("genealogy.sqlite", "SQLite"))}
 ${row("Branch notebooks", `${BRANCHES.length} studies with search logs and source references`, file("branch-notebooks.json", "JSON"))}
 ${row("Archive catalogue", "Branch, filename, usage rights and source references", file("archive-index.json", "JSON"))}
 ${row("Supported tree", `${DATA.stats.fully_confirmed_ancestors} confirmed and ${DATA.stats.highly_probable_path_ancestors} highly probable paths`, file(stem + "Verified_Tree.ged", "GEDCOM"))}
 ${row("Unproven leads", "Separate file for possible connections", file(stem + "Unverified_Leads_and_Candidates.ged", "GEDCOM"))}</div></div>`;
}
