"use strict";
// The opening page: the chart, a caption for whoever is chosen, and the filters.
const PAGES = {};
const Family = (() => {
  const initialDepth = () => (innerHeight < (innerWidth >= 990 ? 705 : 778) ? 2 : 3);
  const shown = {
    compact: true,
    root: 1,
    depth: initialDepth(),
    side: "",
    leads: true,
    folded: new Set(),
    opened: new Set(),
  };
  let el,
    chosen = 0;

  // Make sure a person is on the chart before pointing at them.
  function reveal(id) {
    if (!lineTo(id).includes(shown.root)) shown.root = 1;
    if (!counted(P[id])) shown.leads = true;
    if (shown.side && id > 1 && P[id].side !== shown.side) shown.side = "";
    lineTo(id)
      .slice(1)
      .forEach((k) => {
        shown.folded.delete(k);
        if (genOf(k) - genOf(shown.root) >= shown.depth) shown.opened.add(k);
      });
  }
  const href = (sel = 0) =>
    shown.root === 1 ? "#family" + (sel ? "/" + sel : "") : `#branch/${shown.root}${sel ? "/" + sel : ""}`;

  function path(id) {
    const line = lineTo(id);
    if (line.length < 3) return "";
    const says = line
      .slice(1)
      .map(
        (k, i) =>
          `${male(line[i]) ? "father" : "mother"} of ${k === 1 ? "Audrey" : `<a href="#family/${k}">${esc(first(P[k]))}</a>`}`,
      )
      .join(", ");
    return `<p class="path">${counted(P[id]) ? "" : "Proposed line through "}${esc(first(P[id]))}, ${says}.</p>`;
  }
  function caption() {
    const allLink = $(".hint a", el);
    allLink.hidden = shown.depth === maxDepth && !shown.side && shown.leads && !shown.folded.size;
    const a = P[chosen],
      box = $(".caption", el);
    el.classList.toggle("chosen", !!chosen);
    box.hidden = !chosen;
    box.classList.toggle("lead", !!chosen && !counted(a));
    box.classList.toggle("side-p", a?.side === "p" && chosen !== 1);
    if (!chosen) return (box.innerHTML = "");
    const T = Chart.tree,
      parents = T.hasParents(chosen),
      open = parents && T.open(chosen),
      who = first(a);
    box.innerHTML = `<button class="close" data-clear aria-label="Clear ${esc(a.name)}"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 2L14 14M14 2L2 14"/></svg></button>
      <h2>${esc(a.name)}</h2><p class="rel">${esc(fullRelation(a))}${a.years ? `<span>${esc(cap(a.years))}</span>` : ""}</p>
      ${chosen === 1 ? "" : statusOf(a)}${path(chosen)}
      <p class="acts"><a class="button" href="#person/${chosen}">View profile<svg aria-hidden="true" class="lucide lucide-arrow-right" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M5 12h14" /> <path d="m12 5 7 7-7 7" /> </svg></a>
      ${parents && chosen !== shown.root ? `<a class="text" href="#branch/${chosen}"><svg aria-hidden="true" class="lucide lucide-git-branch" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M15 6a9 9 0 0 0-9 9V3" /> <circle cx="18" cy="6" r="3" /> <circle cx="6" cy="18" r="3" /> </svg>Branch</a>` : ""}
      ${parents ? `<button class="text" data-${open ? "fold" : "open"}="${chosen}">${open ? `Hide ${his(chosen)} ancestors` : `Show ${his(chosen)} parents`}</button>` : ""}</p>`;
  }
  function filters() {
    $(".filters", el).innerHTML =
      shown.root !== 1
        ? `<p>${esc(own(bare(P[shown.root])))} branch</p><p><a class="text" href="#family/${shown.root}"><svg aria-hidden="true" class="lucide lucide-arrow-left" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="m12 19-7-7 7-7" /> <path d="M19 12H5" /> </svg>Full tree</a></p>`
        : `<div class="picks">${choice(
            "side",
            "Side",
            [
              ["", "Both"],
              ["p", "Father’s"],
              ["m", "Mother’s"],
            ],
            shown.side,
          )}${choice(
            "depth",
            "Generations",
            Array.from({ length: maxDepth - 1 }, (_, i) => [i + 2, String(i + 2)]),
            shown.depth,
          )}${choice(
            "branch",
            "Branch",
            [
              ["1", "All"],
              ["4", "Pelster"],
              ["5", "Cummins"],
              ["6", "Linton"],
              ["7", "Obermeier"],
            ],
            String(shown.root),
          )}${choice(
            "leads",
            "Leads",
            [
              ["1", "Shown"],
              ["", "Hidden"],
            ],
            shown.leads ? "1" : "",
          )}</div>`;
  }
  const redraw = () => {
    Chart.update();
    caption();
  };

  function open(id) {
    if (!Chart.tree.hasParents(id)) return;
    shown.folded.delete(id);
    shown.opened.add(id);
    redraw();
    Chart.seek(id);
  }
  function fold(id) {
    shown.opened.delete(id);
    shown.folded.add(id);
    redraw();
  }

  function render(view, [sel, root]) {
    shown.root = root;
    chosen = 0;
    el?.cleanup?.();
    view.innerHTML = `<div class="family">
      <div class="intro panel"><h1>Audrey’s family</h1><div class="tree-stat"><strong>${everyone.length}</strong> people <span></span> <strong>${maxDepth}</strong> generations</div><div class="filters"></div><div class="hint"><a class="text" href="#family/all"><svg aria-hidden="true" class="lucide lucide-expand" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="m15 15 6 6" /> <path d="m15 9 6-6" /> <path d="M21 16v5h-5" /> <path d="M21 8V3h-5" /> <path d="M3 16v5h5" /> <path d="m3 21 6-6" /> <path d="M3 8V3h5" /> <path d="M9 9 3 3" /> </svg>See all generations</a><a class="text" href="#records/files"><svg aria-hidden="true" class="lucide lucide-book-open" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M12 5v16" /> <path d="M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z" /> </svg>Family book &amp; charts</a></div><section class="caption" aria-live="polite" hidden></section></div>
      <div class="stage"></div>
      <div class="foot"><details class="key panel"><summary><svg aria-hidden="true" class="lucide lucide-info" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <circle cx="12" cy="12" r="10" /> <path d="M12 16v-4" /> <path d="M12 8h.01" /> </svg>Legend</summary><ul>
        <li>${linkMark(true, "solid")}<span>Maternal</span></li><li>${linkMark(true, "solid", "p")}<span>Paternal</span></li>
        <li>${linkMark(true, "long")}<span>Highly probable link</span></li><li>${linkMark(false, "solid")}<span>Unverified ancestry</span></li>
        <li>${linkMark(false, "short")}<span>Probable link</span></li><li>${linkMark(false, "dots")}<span>Speculative or unresolved</span></li></ul></details>
      <div class="overview"><span class="paternal">Paternal</span><span class="maternal">Maternal</span><span class="numbers">${ancestors.filter(counted).length} supported · ${ancestors.filter((a) => !counted(a)).length} leads</span></div><div class="zoom"><span class="pan" hidden><button data-shift="-1" aria-label="Younger generations" title="Younger generations"><svg aria-hidden="true" class="lucide lucide-chevron-left" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="m15 18-6-6 6-6" /> </svg></button><button data-shift="1" aria-label="Older generations" title="Older generations"><svg aria-hidden="true" class="lucide lucide-chevron-right" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="m9 18 6-6-6-6" /> </svg></button></span><button data-layout aria-label="Column view" title="Column view" aria-pressed="${!shown.compact}"><svg aria-hidden="true" class="lucide lucide-columns-3" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <rect width="18" height="18" x="3" y="3" rx="2" /> <path d="M9 3v18" /> <path d="M15 3v18" /> </svg></button><button class="refocus" aria-label="Reset family tree" title="Reset family tree" data-reset><svg aria-hidden="true" class="lucide lucide-scan" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M3 7V5a2 2 0 0 1 2-2h2" /> <path d="M17 3h2a2 2 0 0 1 2 2v2" /> <path d="M21 17v2a2 2 0 0 1-2 2h-2" /> <path d="M7 21H5a2 2 0 0 1-2-2v-2" /> </svg></button><button data-zoom="-1" aria-label="Zoom out" title="Zoom out"><svg aria-hidden="true" class="lucide lucide-minus" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M5 12h14" /> </svg></button><output>100%</output><button data-zoom="1" aria-label="Zoom in" title="Zoom in"><svg aria-hidden="true" class="lucide lucide-plus" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M5 12h14" /> <path d="M12 5v14" /> </svg></button></div></div></div>`;
    el = $(".family", view);
    const key = $(".key", el);
    key.ontoggle = () => {
      if (key.open) key.querySelector("summary").focus({ preventScroll: true });
    };
    const dismiss = (e) => {
      if (key.open && !key.contains(e.target)) key.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    el.cleanup = () => document.removeEventListener("pointerdown", dismiss);
    if (root !== 1) shown.leads = true;
    if (sel) reveal(sel);
    el.classList.toggle("branch", root !== 1);
    filters();
    Chart.mount($(".stage", el), shown, {
      drawn: (L) => {
        const stage = $(".stage", el),
          pan = $(".pan", el);
        if (!pan) return;
        pan.hidden = !L.columns || L.w <= stage.clientWidth + 1;
        const sync = () => {
          pan.firstElementChild.disabled = stage.scrollLeft < 2;
          pan.lastElementChild.disabled = stage.scrollLeft + stage.clientWidth >= stage.scrollWidth - 2;
        };
        stage.onscroll = sync;
        sync();
      },
      pick: (id) => {
        const to = href(id && id !== chosen ? id : 0);
        if (location.hash !== to) location.hash = to;
      },
      open,
      fold,
    });
    el.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.shift) {
        const stage = $(".stage", el),
          heads = $$(".generation", stage);
        if (heads.length > 1)
          stage.scrollBy({
            left: (heads[1].offsetLeft - heads[0].offsetLeft) * Number(b.dataset.shift),
            behavior: smooth(),
          });
        return;
      }
      if ("layout" in b.dataset) {
        shown.compact = !shown.compact;
        b.setAttribute("aria-pressed", String(!shown.compact));
        redraw();
        Chart.seek(chosen || shown.root);
        return;
      }
      if ("reset" in b.dataset) return reset();
      if ("clear" in b.dataset) location.hash = href();
      if (b.dataset.zoom) Chart.zoomBy(b.dataset.zoom > 0 ? 1.4 : 1 / 1.4);
      if (b.closest(".stage")) return;
      if (b.dataset.open) {
        open(+b.dataset.open);
        $(".acts button", el)?.focus();
      }
      if (b.dataset.fold) {
        fold(+b.dataset.fold);
        $(".acts button", el)?.focus();
      }
    };
    el.onchange = (e) => {
      const v = e.target.value;
      if (e.target.id === "branch") {
        shown.side = "";
        shown.folded.clear();
        shown.opened.clear();
        if (v === "2") shown.leads = true;
        location.hash = v === "1" ? "#family" : "#branch/" + v;
        return;
      }
      if (e.target.id === "side") shown.side = v;
      if (e.target.id === "leads") shown.leads = !!v;
      if (e.target.id === "depth") {
        shown.depth = +v;
        shown.folded.clear();
        shown.opened.clear();
      }
      if (
        chosen &&
        ((!shown.leads && !counted(P[chosen])) ||
          (shown.side && P[chosen].side !== shown.side && chosen > 1) ||
          genOf(chosen) > shown.depth)
      )
        location.hash = href();
      else {
        redraw();
        Chart.seek(chosen || shown.root);
      }
    };
    if (sel) pick(sel);
    else {
      Chart.select(0);
      caption();
    }
  }
  function pick(sel) {
    if (sel) reveal(sel);
    chosen = sel;
    filters();
    if (chosen) $(".intro", el).scrollTop = 0;
    el.classList.toggle("branch", shown.root !== 1);
    Chart.select(sel);
    caption();
  }
  // Moving between people keeps the chart in place and only changes what is lit.
  function route(view, parts, same) {
    if (parts[0] === "family" && parts[1] === "all") {
      shown.side = "";
      shown.leads = true;
      shown.opened.clear();
      shown.folded.clear();
      shown.depth = maxDepth;
      history.replaceState(null, "", "#family");
      same = false;
    }
    const branch = parts[0] === "branch",
      root = branch && P[parts[1]] ? +parts[1] : 1,
      sel = +parts[branch ? 2 : 1] || 0,
      who = P[sel] ? sel : 0;
    if (same && el?.isConnected) {
      const before = JSON.stringify([
        shown.root,
        shown.side,
        shown.leads,
        [...shown.opened],
        [...shown.folded],
      ]);
      if (shown.root !== root) {
        shown.root = root;
        shown.folded.clear();
        shown.opened.clear();
        if (root !== 1) shown.leads = true;
        if (root === 1) shown.side = "";
      }
      pick(who);
      if (
        before !== JSON.stringify([shown.root, shown.side, shown.leads, [...shown.opened], [...shown.folded]])
      ) {
        redraw();
        if (!who) Chart.seek(root);
      }
      return;
    }
    render(view, [who, root]);
  }
  function reset() {
    shown.side = "";
    shown.leads = true;
    shown.folded.clear();
    shown.opened.clear();
    shown.compact = true;
    shown.depth = initialDepth();
    shown.root = 1;
    history.replaceState(null, "", "#family");
    here = "#family";
    priorTree = null;
    render($("#view"), [0, 1]);
  }
  return { route, shown, reset, title: () => (chosen ? bare(P[chosen]) + ", " : "") };
})();
PAGES.family = PAGES.branch = Family.route;
