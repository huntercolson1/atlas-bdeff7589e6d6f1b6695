"use strict";
// Stories, records and the index of people.
const storyContext = (i) => {
  const ctx = DATA.context_essays,
    essays = [...ctx.military_histories, ...ctx.immigration_and_regional_essays],
    essay = essays[[null, 4, 4, 4, 3, 5, 0, 6, 6, 2, 6, null][i]];
  const plate = [
    "alois_somme_1916",
    "M01",
    "M03",
    "M06",
    "M15",
    "M05",
    "M11",
    "M10",
    "M13",
    null,
    null,
    null,
  ][i];
  return (
    (plate
      ? `<details class="fold feature"><summary>${i ? "View a related image" : "See the full casualty list"}</summary>${scan(plate)}</details>`
      : "") +
    (essay
      ? `<details class="fold feature"><summary>Historical background</summary><h2>${esc(essay.title)}</h2>${essay.essay
          .split(/\n+/)
          .map((s) => `<p class="prose">${esc(s)}</p>`)
          .join("")}${sources(essay.sources)}</details>`
      : "")
  );
};
const openTale = (t) => /lead|open question/i.test(t[0]);
PAGES.stories = (view, [, n]) => {
  const index = !tales[n - 1],
    i = index ? 0 : n - 1,
    [when, title, one, two, keys, ids, im] = tales[i],
    H = index ? ["h1", "h2"] : ["h2", "h1"];
  view.innerHTML = `<div class="split${index ? " index" : ""}"><nav class="panel list" aria-label="Stories"><${H[0]} class="h1"${index ? ' tabindex="-1"' : ""}>Stories</${H[0]}>
    <ol class="tales">${tales.map((t, k) => `<li class="${openTale(t) ? "unproven" : ""}"><a href="#stories/${k + 1}"${k === i ? ' aria-current="true"' : ""}><span class="title">${esc(t[1])}</span><span class="date">${esc(tidy(t[0]))}</span></a></li>`).join("")}</ol></nav>
  <article class="main tale${openTale(tales[i]) ? " unproven" : ""}"><${H[1]} class="h1"${index ? "" : ' tabindex="-1"'}>${esc(title)}</${H[1]}><p class="date">${esc(tidy(when))}</p>
    <p class="story">${esc(one)}</p>${im ? scan(i === 0 ? "M08B" : im) : [4, 5].includes(i) ? scan({ 4: "M14", 5: "M04" }[i]) : ""}<p class="story">${esc(two)}</p>
    ${storyContext(i)}
    <div class="cols"><section><h2>People</h2>${people(ids)}</section><section><h2>Sources</h2>${sources(keys)}</section></div>
    <p class="turn"><a class="text" href="#stories">All stories</a>${tales[i + 1] ? `<a class="text" href="#stories/${i + 2}">Next story</a>` : ""}</p></article></div>`;
  if (!index && innerWidth >= 700) {
    const nav = $(".list", view),
      focus = $(".tales [aria-current]", view);
    if (focus) nav.scrollTop = Math.max(0, focus.offsetTop - nav.clientHeight / 3);
  }
};

const kept = {
  records: { q: "", kind: "", side: "", pics: "" },
  people: { q: "", gen: "", name: "", place: "", sure: "" },
};
PAGES.records = (view, parts) => {
  if (extraPage(view, parts)) return;
  const MANY = {
    Family: "Family accounts",
    Index: "Indexes",
    Census: "Census pages",
    Parish: "Parish books",
    Passage: "Ship records",
    Military: "Military records",
    Newspaper: "Newspapers",
    Portrait: "Portraits",
    Directory: "Directories",
    School: "School records",
    Place: "Places",
  };
  const ONE = {
    Family: "Family account",
    Index: "Index",
    Census: "Census page",
    Parish: "Parish book",
    Passage: "Ship record",
    Military: "Military record",
    Newspaper: "Newspaper",
    Portrait: "Portrait",
    Directory: "City directory",
    School: "School record",
    Place: "Place",
  };
  const docs = [...DATA.documents].sort((a, b) => a[1].localeCompare(b[1])),
    kinds = Object.keys(MANY).filter((k) => docs.some((d) => d[2] === k)),
    f = kept.records;
  view.innerHTML = `<div class="wrap page">${heading("records")}<header class="head"><div class="picks">${choice("kind", "Type", [["", "All"], ...kinds.map((k) => [k, MANY[k]])], f.kind)}${choice(
    "side",
    "Side",
    [
      ["", "Both"],
      ["p", "Father’s"],
      ["m", "Mother’s"],
    ],
    f.side,
  )}${choice(
    "pics",
    "Images",
    [
      ["", "All"],
      ["1", "With image"],
    ],
    f.pics,
  )}
  <label class="pick within"><span>Search records</span><input id="q" type="search" autocomplete="off" value="${esc(f.q)}"></label></div><output></output></header><ol class="docs"></ol></div>`;
  const show = () => {
    for (const k of ["q", "kind", "side", "pics"]) f[k] = $("#" + k, view).value;
    const list = docs.filter(
      ([src, y, t, h, txt, im, ids]) =>
        (!f.kind || t === f.kind) &&
        (!f.side || ids.some((i) => P[i].side === f.side)) &&
        (!f.pics || im.length) &&
        norm(
          [
            y,
            t,
            ONE[t],
            h,
            txt,
            S[src][0],
            S[src][1],
            ...ids.map((i) => [P[i].name, P[i].alt_names, P[i].extra].join(" ")),
          ].join(" "),
        ).includes(norm(f.q.trim())),
    );
    $("output", view).textContent =
      list.length === docs.length ? `${docs.length} records` : `${list.length} of ${docs.length} records`;
    $(".docs", view).innerHTML =
      list
        .map(
          ([src, y, t, h, txt, im, ids, more], i) =>
            `<li class="doc${i && list[i - 1][1] === y ? " same" : ""}"><p class="year"><span class="y4">${esc(y)}</span>${ONE[t] || t}</p><div class="what"><h2>${esc(h)}</h2><p class="prose">${esc(tidy(txt))}</p>${sourceFold([src, ...more])}</div><div class="names">${people(ids)}</div>${im.length ? `<div class="images">${im.map(scan).join("")}</div>` : ""}</li>`,
        )
        .join("") || '<li class="none">No records match. Try a surname, or set Type to All.</li>';
  };
  $(".head", view).oninput = show;
  show();
};

PAGES.people = (view, parts) => {
  if (extraPage(view, parts)) return;
  const slots = Array.from({ length: 254 }, (_, i) => i + 2),
    known = slots.filter((i) => P[i]?.supported).length,
    confirmed = slots.filter((i) => P[i]?.path_fully_confirmed).length,
    f = kept.people;
  const surname = (a) => {
    const b = bare(a)
      .replace(/\[|\]/g, "")
      .replace(/ Sr\.$/, "")
      .trim();
    const n = b.split(" ");
    return n.length > 1 && b !== "Anna Maria" ? n.at(-1) : "";
  };
  const REG = [
    ["Oklahoma", /oklahoma|\bok\b/i],
    ["Missouri", /missouri|\bmo\b/i],
    ["Kansas", /kansas|\bks\b/i],
    ["Iowa", /iowa|\bia\b/i],
    ["Kentucky", /kentucky|, ky|\bky\b/i],
    [
      "Germany (Bavaria)",
      /bavaria|kruckenberg|konzell|niederachdorf|auburg|kirchroth|rettenbach|gschwellhof|wörth|wiesent|germany/i,
    ],
    ["Ohio", /ohio|\boh\b/i],
    ["Pennsylvania", /pennsylvania|\bpa\b/i],
    ["Virginia", /virginia|\bva\b/i],
    ["California", /california|, ca\b/i],
    ["Missouri", /missouri|, mo\b/i],
  ];
  const names = [...new Set(ancestors.map(surname).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const open = [
    [
      "Who were Cherl’s parents?",
      "Audrey confirmed that Cherl is her grandmother. A Social Security name change in 1944 points to Judith Scott as Cherl’s mother. The full Riverside County birth record could identify both parents.",
      [5, 10, 11],
    ],
    [
      "Who was Balbina Hofmann’s mother?",
      "The 1925 passenger list names Jakob Hofmann as her father and gives Konzell as her birthplace. A baptismal entry there or her Kentucky death certificate could name her mother.",
      [15, 30],
    ],
    [
      "Who were William Linton’s parents?",
      "The census shows William and Greenberry Linton Jr. in different households in 1900. William’s original Kentucky death certificate, number 18727, could help identify his parents.",
      [24, 48, 49],
    ],
    [
      "How are the two veterans related to Audrey?",
      "The pension files of Joseph Brooks and James Manley may name their children. Charles and Anna Brooks’s 1942 death certificates could also help trace the Brooks line.",
      [26, 27, 52, 55, 100],
    ],
    [
      "Who was Anna Brooks’s biological father?",
      "The 1880 census describes Anna as Joseph Brooks’s stepdaughter. Her 1886 marriage bond or 1942 death certificate could help identify her father.",
      [27, 55],
    ],
    [
      "Who were Lydia Mitchell’s parents?",
      "A marriage bond, probate file or guardianship record in Bath County could connect Lydia to a particular Mitchell household.",
      [51, 50],
    ],
  ];

  view.innerHTML = `<div class="wrap page">${heading("people")}<header class="head"><div class="picks">${choice("gen", "Generation", [["", "All"], ...[1, 2, 3, 4, 5, 6, 7].map((g) => [g, GENS[g]])], f.gen)}${choice("name", "Surname", [["", "All"], ...names.map((n) => [n, n])], f.name)}${choice("place", "Geography", [["", "All"], ...REG.map((r) => [r[0], r[0]])], f.place)}${choice("sure", "Certainty", [["", "All"], ...["Confirmed", "Highly probable", "Probable", "Speculative", "Unresolved"].map((c) => [c, c])], f.sure)}
  <label class="pick within"><span>Search names</span><input id="q" type="search" autocomplete="off" value="${esc(f.q)}"></label></div><output></output></header><div class="roll"></div></div>
  <section class="questions"><div class="wrap"><h2>Open questions</h2><div class="four">${open.map(([q, t, ids]) => `<div><h3>${q}</h3><p class="prose">${t}</p>${people(ids)}</div>`).join("")}</div></div></section>
  <p class="wrap fine">Across seven generations, ${confirmed} paths to Audrey are confirmed and ${known - confirmed} are highly probable. ${DATA.stats.unproven_direct_leads} other entries remain leads. Research through December 24, 2026.</p>`;
  const show = () => {
    for (const k of ["q", "gen", "name", "place", "sure"]) f[k] = $("#" + k, view).value;
    const reg = REG.find((r) => r[0] === f.place),
      rows = ancestors.filter(
        (a) =>
          includesWords([a.name, a.short, a.extra, a.alt_names, a.maiden].join(" "), f.q) &&
          (!f.gen || genOf(a.id) === +f.gen) &&
          (!f.name || surname(a) === f.name) &&
          (!reg || reg[1].test([a.place, a.birth_place, a.death_place].join(" "))) &&
          (!f.sure || a.status === f.sure),
      );
    $("output", view).textContent =
      rows.length === ancestors.length
        ? `${rows.length} people (${known} supported)`
        : `${rows.length} of ${ancestors.length} people`;
    $(".roll", view).innerHTML =
      [1, 2, 3, 4, 5, 6, 7]
        .map((g) => {
          const mine = rows.filter((a) => genOf(a.id) === g),
            n = slots.filter((i) => genOf(i) === g && P[i]?.supported).length;
          return mine.length
            ? `<section><div class="gen"><h2>${GENS[g]}</h2><span>${n} of ${2 ** g} supported · ${DATA.stats.by_generation[g].pct_supported}%</span></div><ul>${mine.map((a) => `<li><a href="#person/${a.id}" class="${counted(a) ? "" : "unproven"}"><span class="name">${esc(a.name)}</span><span class="d">${a.years ? esc(cap(a.years)) : '<span class="unknown">No dates</span>'}</span><span class="pl">${esc(placeOf(a)) || '<span class="unknown">Place unknown</span>'}</span><span class="sd">${cap(sideOf(a))}</span>${statusOf(a)}</a></li>`).join("")}</ul></section>`
            : "";
        })
        .join("") || '<p class="none">No one matches. Set one of the choices above to All.</p>';
  };
  $(".head", view).oninput = show;
  show();
};
