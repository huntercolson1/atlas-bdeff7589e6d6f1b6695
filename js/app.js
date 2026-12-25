"use strict";
// Moving between pages, finding people and enlarging records.
const view = $("#view"),
  finder = $("#finder"),
  viewer = $("#viewer");
const NAMES = {
  family: "",
  branch: "",
  stories: "Stories, ",
  places: "Places, ",
  records: "Records, ",
  people: "People, ",
};
let priorTree, priorPlace;
let page = "",
  scrolls = {};

function go() {
  let parts = location.hash.slice(1).split("/");
  if (!Object.hasOwn(PAGES, parts[0]) || (parts[0] === "person" && !Object.hasOwn(P, parts[1])))
    parts = ["family"];
  const kind = parts[0] === "branch" ? "family" : parts[0],
    same = kind === page;
  if (finder.open) finder.close();
  if (viewer.open) viewer.close();
  if (page === "family" && !same) $(".key[open]")?.removeAttribute("open");
  if (!same) document.body.dataset.page = kind;
  page = kind;
  PAGES[parts[0]](view, parts, same);
  document.title =
    (parts[0] === "person"
      ? bare(P[parts[1]]) + ", "
      : kind === "stories" && tales[parts[1] - 1]
        ? tales[parts[1] - 1][1] + ", "
        : NAMES[parts[0]]) + "Audrey’s family";
  const at = { person: "people", branch: "family" }[kind] || kind;
  $$("#top nav a").forEach((a) =>
    a.getAttribute("href") === "#" + at
      ? a.setAttribute("aria-current", kind === "person" ? "true" : "page")
      : a.removeAttribute("aria-current"),
  );
}
// Back returns to the same spot on the page. A new page starts at the top.
history.scrollRestoration = "manual";
let here = location.hash || "#family";
addEventListener(
  "scroll",
  () => {
    scrolls[here] = scrollY;
  },
  { passive: true },
);
function change(first) {
  const from = here,
    was = page;
  here = location.hash || "#family";
  const returning = !first && linked !== here;
  const known = !first && scrolls[here] && linked !== here ? scrolls[here] : 0;
  linked = "";
  if (was === "family" && $(".stage")) {
    const stage = $(".stage"),
      o = Family.shown;
    priorTree = {
      hash: from,
      x: stage.scrollLeft,
      y: stage.scrollTop,
      z: Chart.zoom,
      opt: { ...o, opened: new Set(o.opened), folded: new Set(o.folded) },
    };
  }
  const back = was !== "family" && priorTree?.hash === here;
  if (back) Object.assign(Family.shown, priorTree.opt);
  if (was === "places" && $(".placelist")) priorPlace = $(".placelist").scrollTop;
  go();
  here = location.hash || "#family";
  if (back && page === "family") Chart.restore(priorTree);
  if (page === "places" && priorPlace && returning) $(".placelist").scrollTop = priorPlace;
  const stay = was === page && ["family", "places"].includes(page);
  if (!stay) {
    scrollTo({ top: known, behavior: "instant" });
    if (!first && !known) ($("h1", view) || view).focus?.({ preventScroll: true });
  }
}
let linked = "";
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (a) {
    linked = a.getAttribute("href");
    if (linked === location.hash && a.matches("#top a")) {
      e.preventDefault();
      if (page === "family") Family.reset();
      else {
        window.scrollTo(0, 0);
        $(".placelist")?.scrollTo(0, 0);
        $(".list")?.scrollTo(0, 0);
      }
      linked = "";
    }
  }
});
addEventListener("hashchange", () => change(false));

// Find someone
function matches(q) {
  const words = norm(q)
    .replace(/[.,'’“”\x22]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return [];
  return everyone
    .map((a) => {
      const name = norm(a.name).replace(/[.,'’“”\x22]/g, ""),
        all = norm(
          [
            name,
            a.name,
            a.short,
            a.name.replace(/[\"“”]/g, ""),
            a.extra,
            a.alt_names,
            a.maiden,
            a.place,
            a.birth_place,
            a.death_place,
            a.residences,
            relation(a.id),
            a.years,
          ].join(" "),
        );
      return words.every((w) => all.includes(w))
        ? [words.every((w) => name.includes(w)) ? 0 : 1, a.id, a]
        : null;
    })
    .filter(Boolean)
    .sort((x, y) => x[0] - y[0] || x[1] - y[1])
    .map((x) => x[2]);
}
function openFinder() {
  finder.innerHTML = `<form method="dialog"><label for="find">Find someone</label><div class="line"><input id="find" type="search" autocomplete="off" spellcheck="false" placeholder="Name, place or year" role="combobox" aria-expanded="false" aria-controls="found" aria-autocomplete="list"><button class="text" value="close"><svg aria-hidden="true" class="lucide lucide-x" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M18 6 6 18" /> <path d="m6 6 12 12" /> </svg>Close</button></div></form><div id="found" role="listbox" aria-label="People found"></div>`;
  const box = $("#find", finder),
    out = $("#found", finder);
  let at = 0;
  const mark = (n) => {
    const all = $$("a", out);
    if (!all.length) return;
    at = (n + all.length) % all.length;
    all.forEach((x, i) => x.setAttribute("aria-selected", i === at));
    box.setAttribute("aria-activedescendant", all[at].id);
    all[at].scrollIntoView({ block: "nearest" });
  };
  const show = () => {
    out.scrollTop = 0;
    const q = box.value.trim(),
      list = [...matches(q), ...otherMatches(q)];
    box.setAttribute("aria-expanded", !!list.length);
    box.removeAttribute("aria-activedescendant");
    out.innerHTML = !q
      ? ""
      : list
          .map((a) =>
            a.url
              ? `<a role="option" tabindex="-1" id="hit${a.code}" href="${a.url}" class="${a.possible ? "unproven" : ""}"><b>${esc(a.name)}</b><span>${a.label}</span></a>`
              : `<a role="option" tabindex="-1" id="hit${a.id}" href="#person/${a.id}" class="${counted(a) ? "" : "unproven"}"><b>${esc(a.name)}</b><span>${esc(fullRelation(a))}${a.years ? `, <span class="when">${esc(a.years)}</span>` : ""}</span></a>`,
          )
          .join("") ||
        `<p>No one matches “${esc(q)}”. Try a surname such as Pelster, or a place such as Kentucky.</p>`;
    mark(0);
  };
  box.oninput = show;
  finder.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      finder.close();
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      mark(at + 1);
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      mark(at - 1);
    }
    if (e.key === "Enter" && e.target === box) {
      e.preventDefault();
      $$("a", out)[at]?.click();
    }
  };
  finder.onclick = (e) => {
    if (e.target === finder || e.target.closest("a")) finder.close();
  };
  finder.showModal();
  finder.scrollTop = 0;
  box.focus({ preventScroll: true });
}
$("#findopen").onclick = openFinder;

// Enlarge a record
function openScan(im) {
  viewer.innerHTML = `<div class="bar"><h2>${esc(scanTitle(im))}</h2><span class="zoomers"><button data-z="-1" aria-label="Smaller">−</button><button data-z="1" aria-label="Larger">+</button></span><button class="text" data-close><svg aria-hidden="true" class="lucide lucide-x" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M18 6 6 18" /> <path d="m6 6 12 12" /> </svg>Close</button></div><div class="sheet" tabindex="0" role="group" aria-label="${esc(scanTitle(im))}, scroll to see all of it"><img src="${scanFile(im)}" alt="${esc(scanTitle(im))}"></div><p>${esc(tidy(S[SCANS[im]][1]))}${S[SCANS[im]][2] ? ` <a href="${esc(S[SCANS[im]][2])}" target="_blank" rel="noopener noreferrer">See the original page</a>` : ""}</p>`;
  const img = $("img", viewer),
    sheet = $(".sheet", viewer);
  let h = 0;
  const size = (v) => {
    const y = (sheet.scrollTop + sheet.clientHeight / 2) / (img.clientHeight || 1),
      x = (sheet.scrollLeft + sheet.clientWidth / 2) / (img.clientWidth || 1);
    h = Math.min(Math.max(2800, img.naturalHeight * 1.4), Math.max(120, v));
    img.style.height = h + "px";
    sheet.scrollTop = y * img.clientHeight - sheet.clientHeight / 2;
    sheet.scrollLeft = x * img.clientWidth - sheet.clientWidth / 2;
  };
  const ready = () => {
    size(Math.min(sheet.clientHeight - 48, Math.max(260, img.naturalHeight * 1.35)));
    sheet.scrollTop = 0;
    sheet.scrollLeft = FRAME[im][0] * img.clientWidth * 0.92;
  };
  viewer.onclick = (e) => {
    if (e.target === viewer || e.target.closest("[data-close]")) return viewer.close();
    const z = e.target.closest("[data-z]");
    if (z) size(h * (z.dataset.z > 0 ? 1.35 : 1 / 1.35));
  };
  viewer.showModal();
  sheet.focus();
  img.complete && img.naturalHeight ? ready() : (img.onload = ready);
}
document.addEventListener("click", (e) => {
  const s = e.target.closest("[data-scan]");
  if (s) openScan(s.dataset.scan);
  if (e.target.closest("[data-skip]")) {
    e.preventDefault();
    view.focus();
  }
});
document.addEventListener("keydown", (e) => {
  if (finder.open || viewer.open) return;
  if (e.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
    e.preventDefault();
    openFinder();
  }
  if (e.key === "Escape" && $(".key[open]")) {
    $(".key").open = false;
    $(".key summary").focus();
    return;
  }
  if (e.key === "Escape" && page === "family") $("[data-clear]")?.click();
});
Promise.all(
  ["400 20px Labels", "700 20px Labels", "italic 400 20px Labels"].map((f) => document.fonts.load(f)),
).finally(() => change(true));
