"use strict";
// Local Natural Earth outlines. Coordinates and searches stay in this page.
const lastMap = { side: "", leads: true, query: "", eventType: "", region: "", sel: null, scope: null };
PAGES.places = (view, parts, same) => {
  if (same) return;
  const hasWords = (s, q) =>
    norm(q)
      .trim()
      .split(/\s+/)
      .every((w) => norm(s).includes(w));
  const order = stops.map((_, i) => i).sort((a, b) => stops[a][0] - stops[b][0]);
  const eventLabels = {
    Birth: "Births",
    Baptism: "Baptisms",
    Marriage: "Marriages",
    Death: "Deaths",
    Burial: "Burials",
    Census: "Census",
    Residence: "Residences",
    Migration: "Migration",
    Military: "Military service",
    Property: "Land & property",
    Estate: "Wills & probate",
    Civic: "Civic & court",
    Family: "Family records",
    Other: "Other events",
  };
  const hasType = (s, type) => s[9].split("|").includes(type);
  const categories = Object.entries(eventLabels).filter(([type]) => stops.some((s) => hasType(s, type)));
  const REGIONS = [
    ["", "All regions"],
    ["central", "Central US"],
    ["ohio", "Kentucky & Ohio"],
    ["west", "Western US"],
    ["east", "Eastern US"],
    ["europe", "Europe"],
    ["bavaria", "Bavaria"],
  ];
  const locationName = (i) =>
    stops[i][7] === "a"
      ? "New York, New York"
      : stops[i][1]
          .replace(/, USA$/, "")
          .replace(/ \((?:ED |p\. |No\. |Will Book )[^)]*\)/g, "")
          .replace(/, KY$/, ", Kentucky")
          .replace(/, OH$/, ", Ohio")
          .replace(
            /^(?:Grant (?:Center Nursing Home|County Hospital|Manor (?:Nursing Home|Care Center))|St\. Elizabeth Medical Center|University of Cincinnati Medical Center|Atkins Block|MD 2), /,
            "",
          )
          .trim();
  const locations = (indices) => [...new Set(indices.map(locationName))];
  const total = (n, noun) => n + " " + noun + (n === 1 ? "" : "s");
  const boundary = (name) =>
    name
      .split(", ")
      .at(-1)
      .replace(/ \(state only\)$/, "")
      .replace(/^Lower Bavaria$/, "Bavaria");
  function groupLabel(indices) {
    const names = locations(indices);
    if (names.length === 1) return names[0];
    const labels = [...new Set(names.map(boundary))];
    return labels.length === 1 && labels[0] !== "USA" ? labels[0] : total(names.length, "place");
  }
  const area = (s) =>
    s[2] > -30
      ? /Bavaria|Bayern/i.test(s[1])
        ? "bavaria"
        : "europe"
      : s[2] < -103
        ? "west"
        : /(?:^|, )(?:Kentucky|KY|Ohio|OH)\b/i.test(s[1])
          ? "ohio"
          : s[2] < -86
            ? "central"
            : "east";
  const lead = (s) => !counted(P[s[4]]) || ["Lead", "Probable", "Speculative"].includes(s[8]);
  let { side, leads, query, eventType, region, sel, scope } = lastMap,
    results = [],
    ids = [],
    cam,
    groups = [],
    timer = 0;
  const matching = (i) => {
    const s = stops[i],
      a = P[s[4]];
    return (
      (!side || a.side === side) &&
      (leads || !lead(s)) &&
      (!eventType || hasType(s, eventType)) &&
      (!region ||
        area(s) === region ||
        (region === "europe" && area(s) === "bavaria") ||
        (region === "europe" && s[7] === "a")) &&
      hasWords(
        [s[1], s[0], a.name, a.alt_names, s[5], s[1].includes(" MO") ? "Missouri" : ""].join(" "),
        query,
      )
    );
  };
  view.innerHTML = `<div class="places">
 <div class="atools"><h1 tabindex="-1">Places</h1>
 <label class="aquery"><svg aria-hidden="true" class="lucide lucide-search" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="m21 21-4.34-4.34" /> <circle cx="11" cy="11" r="8" /> </svg><input type="search" placeholder="Place, person or year" aria-label="Search places, people or years" value="${esc(query)}"></label>
 ${choice("eventType", "Event type", [["", "All events"], ...categories], eventType)}
 ${choice("region", "Region", REGIONS, region)}
 ${choice(
   "mapside",
   "Family side",
   [
     ["", "Both sides"],
     ["p", "Paternal"],
     ["m", "Maternal"],
   ],
   side,
 )}
 ${choice(
   "mapleads",
   "Evidence",
   [
     ["1", "All evidence"],
     ["", "Supported only"],
   ],
   leads ? "1" : "",
 )}
 <output id="acount" aria-live="polite"></output></div>
 <div class="mapside">
 <svg id="geo" role="group" aria-label="Map of family records" tabindex="0"><g id="land"><path class="land" d="${GEO[0]}"/><path class="states" d="${GEO[1]}"/></g><g id="pins"></g></svg>
 <div class="mapzoom"><button aria-label="Zoom in" title="Zoom in" data-factor="1.8"><svg aria-hidden="true" class="lucide lucide-plus" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M5 12h14" /> <path d="M12 5v14" /> </svg></button><button aria-label="Zoom out" title="Zoom out" data-factor=".55556"><svg aria-hidden="true" class="lucide lucide-minus" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M5 12h14" /> </svg></button><button aria-label="Fit locations" title="Fit locations" id="fit"><svg aria-hidden="true" class="lucide lucide-scan" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M3 7V5a2 2 0 0 1 2-2h2" /> <path d="M17 3h2a2 2 0 0 1 2 2v2" /> <path d="M21 17v2a2 2 0 0 1-2 2h-2" /> <path d="M7 21H5a2 2 0 0 1-2-2v-2" /> </svg></button></div>
 <div class="mlegend"><span class="paternal">Paternal</span><span class="maternal">Maternal</span><span class="mixed-key">Both</span></div>
 <span class="attribution">Approximate locations · <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a></span></div>
 <section class="timeline"><div class="playbar"><h2>Timeline</h2><button id="resetFilters" hidden>Reset</button><div>
 <button id="prev" title="Previous event" aria-label="Previous event"><svg aria-hidden="true" class="lucide lucide-chevron-left" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="m15 18-6-6 6-6" /> </svg></button><button id="play" aria-pressed="false"><svg aria-hidden="true" class="lucide lucide-play" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" /> </svg><span>Play</span></button><button id="next" title="Next event" aria-label="Next event"><svg aria-hidden="true" class="lucide lucide-chevron-right" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="m9 18 6-6-6-6" /> </svg></button></div></div>
 <div class="map-scope" hidden><button type="button" id="allplaces"><svg aria-hidden="true" class="lucide lucide-arrow-left" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="m12 19-7-7 7-7" /> <path d="M19 12H5" /> </svg><span>All results</span></button><div class="scope-info" aria-live="polite"></div><select id="chooseplace" aria-label="Narrow to a location" hidden></select></div>
 <div class="placelist"><ol class="stops" id="placeevents"></ol></div></section></div>`;
  const svg = $("#geo", view),
    land = $("#land", view),
    pins = $("#pins", view),
    list = $(".stops", view),
    scroller = $(".placelist", view);
  const X = (x) => (x + 180) * 10,
    Y = (y) => (90 - y) * 13,
    W = () => svg.clientWidth,
    H = () => svg.clientHeight;
  const xy = (i) => [X(stops[i][2]), Y(stops[i][3])];
  const point = ([x, y]) => [(x - cam.x) * cam.s + W() / 2, (y - cam.y) * cam.s + H() / 2];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  // Constrain automatic zoom to a regional view. The map shows state and
  // national boundaries but no streets, so a city-scale view loses context.
  const regionalScale = () => clamp(Math.min(W() / 130, H() / 94), 1.2, 6.2);
  function fit() {
    if (!W() || !H()) return;
    const pts = (ids.length ? ids : order).map(xy);
    if (!scope && ids.some((i) => stops[i][7] === "a")) pts.push([X(8.8), Y(53.08)]);
    const x = pts.map((p) => p[0]),
      y = pts.map((p) => p[1]),
      l = Math.min(...x),
      r = Math.max(...x),
      t = Math.min(...y),
      b = Math.max(...y);
    const width = Math.max(40, W() - 126),
      height = Math.max(36, H() - 94);
    const s = Math.max(
      0.035,
      Math.min(width / Math.max(r - l, 0.01), height / Math.max(b - t, 0.01), regionalScale()),
    );
    cam = { x: (l + r) / 2 + 18 / s, y: (t + b) / 2 + 6 / s, s };
    paint();
  }
  function center(i) {
    const [x, y] = xy(i),
      s = regionalScale();
    cam = { x: x + 16 / s, y: y + 6 / s, s };
    paint();
  }
  const X0 = () => Math.max(0.06, Math.min((W() - 112) / 1600, (H() - 98) / 480));
  function zoom(k, x = W() / 2, y = H() / 2) {
    if (!cam) return;
    const s = clamp(cam.s * k, Math.min(cam.s, X0()), 90);
    cam.x += (x - W() / 2) * (1 / cam.s - 1 / s);
    cam.y += (y - H() / 2) * (1 / cam.s - 1 / s);
    cam.s = s;
    paint();
  }
  function paint() {
    if (!cam || !svg.isConnected) return;
    const w = W(),
      h = H();
    let out = "";
    groups = [];
    land.setAttribute(
      "transform",
      `translate(${w / 2 - cam.x * cam.s} ${h / 2 - cam.y * cam.s}) scale(${cam.s})`,
    );
    const port = ids.some((i) => stops[i][7] === "a") ? point([X(8.8), Y(53.08)]) : null;
    if (port) {
      const end = point([X(-74), Y(40.71)]);
      out += `<path class="sail" d="M${port} Q${(port[0] + end[0]) / 2} ${Math.min(end[1], port[1]) - Math.abs(end[0] - port[0]) * 0.18} ${end}"/><circle class="port" cx="${port[0]}" cy="${port[1]}" r="3"/>`;
    }
    for (const i of ids.includes(sel) ? [sel, ...ids.filter((i) => i !== sel)] : ids) {
      const [x, y] = point(xy(i));
      if (x < -10 || x > w + 10 || y < -10 || y > h + 10) continue;
      const m = groups.find((g) => Math.hypot(g.x - x, g.y - y) < 39);
      // An expanded event represents its own location. A nearby event must
      // never inflate that highlighted marker's count or change its meaning.
      if (m && m.data[0] === sel && locationName(i) !== locationName(sel)) continue;
      if (m) m.data.push(i);
      else groups.push({ x, y, data: [i] });
    }
    groups.sort((a, b) => Number(b.data.includes(sel)) - Number(a.data.includes(sel)));
    const busy = groups.map((g) => [g.x - 19, g.y - 19, g.x + 19, g.y + 19]);
    busy.push([w - 59, 0, w, 145], [0, h - 40, w, h]);
    function label(t, x, y) {
      const len = t.length * 6.7 + 9;
      for (const [dx, dy, anchor] of [
        [23, 4, "start"],
        [-23, 4, "end"],
        [0, -25, "middle"],
        [0, 33, "middle"],
      ]) {
        const a = x + dx - (anchor === "start" ? 0 : anchor === "end" ? len : len / 2),
          b = y + dy - 13;
        if (
          a < 6 ||
          a + len > w - 6 ||
          b < 4 ||
          b + 20 > h ||
          busy.some((k) => a < k[2] && a + len > k[0] && b < k[3] && b + 20 > k[1])
        )
          continue;
        busy.push([a, b, a + len, b + 20]);
        return `<text class="spot" x="${dx}" y="${dy}" text-anchor="${anchor}">${esc(t)}</text>`;
      }
      return "";
    }
    groups.forEach(({ x, y, data }, n) => {
      const on = data.includes(sel),
        names = locations(data),
        sides = new Set(data.map((k) => P[stops[k][4]].side));
      const tone = sides.size === 1 ? [...sides][0] : "mixed";
      const text = on ? locationName(sel) : groupLabel(data).replace(/^\d+ places$/, "");
      const compact = text.split(",")[0];
      const title =
        (names.length <= 3
          ? names.join(" · ")
          : total(names.length, "location") + " including " + names.slice(0, 2).join(" and ")) +
        " · " +
        total(data.length, "event");
      const pressed = !!scope && data.length === ids.length;
      const shown = (text && label(text, x, y)) || (compact !== text && label(compact, x, y)) || "";
      out += `<g class="pin ${tone}${on ? " here" : ""}${data.every((k) => lead(stops[k])) ? " open" : ""}" tabindex="0" role="button" data-pin="${n}" aria-controls="placeevents" aria-pressed="${pressed}" aria-label="${esc(title)}" transform="translate(${x} ${y})"><title>${esc(title)}</title><circle class="hit" r="19"/><circle class="dot" r="${on ? 16 : 14}"/><text class="n" y="4">${data.length}</text>${shown}</g>`;
    });
    if (port) out += `<g transform="translate(${port})">${label("Bremen", ...port)}</g>`;
    pins.innerHTML = out;
  }
  function rows() {
    Object.assign(lastMap, { query, eventType, side, region, leads, sel, scope });
    const banner = $(".map-scope", view),
      info = $(".scope-info", view),
      chooser = $("#chooseplace", view);
    banner.hidden = !scope && sel == null;
    const names = locations(ids).sort((a, b) => a.localeCompare(b));
    const label =
      sel != null ? locationName(sel) : scope ? groupLabel(ids).replace(/^\d+ places$/, "Selected area") : "";
    const stats = scope
      ? total(names.length, "location") + " · " + total(ids.length, "event")
      : sel != null
        ? stops[sel][0] + " · " + P[stops[sel][4]].name
        : "";
    info.innerHTML = "<strong>" + esc(label) + "</strong><small>" + esc(stats) + "</small>";
    info.title = label;
    chooser.hidden = !scope || names.length < 2;
    if (!chooser.hidden)
      chooser.innerHTML =
        '<option value="">Choose a location</option>' +
        names
          .map(
            (name, n) =>
              '<option value="' +
              n +
              '">' +
              esc(name) +
              " (" +
              ids.filter((i) => locationName(i) === name).length +
              ")</option>",
          )
          .join("");
    chooser.onchange = () => {
      if (chooser.value !== "")
        narrow(
          ids.filter((i) => locationName(i) === names[+chooser.value]),
          true,
        );
    };
    $("#allplaces", view).setAttribute(
      "aria-label",
      "Back to all results, " + total(results.length, "event"),
    );

    $("#resetFilters").hidden = !(eventType || region || side || query || !leads);
    $("#acount").textContent = ids.length + " " + (ids.length === 1 ? "event" : "events");
    list.innerHTML =
      ids
        .map((i) => {
          const s = stops[i],
            a = P[s[4]],
            on = i === sel,
            weak = lead(s);
          const certainty = weak
            ? "Lead"
            : !a.path_fully_confirmed || s[8] === "Highly probable"
              ? "Highly probable"
              : "";
          return `<li class="${on ? "here" : ""} ${a.side}"><button data-stop="${i}" aria-expanded="${on}"><b>${s[0]}</b><span>${esc(s[1])}<small><strong class="event-kind">${esc(s[9].replace("|", " & "))}</strong> · ${esc(a.name)}${certainty ? ` · ${certainty}` : ""}</small></span><svg aria-hidden="true" class="lucide lucide-chevron-down" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="m6 9 6 6 6-6" /> </svg></button>${on ? `<div class="detail"><p>${esc(s[5])}</p><a href="#person/${s[4]}">View profile <svg aria-hidden="true" class="lucide lucide-arrow-up-right" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M7 7h10v10" /> <path d="M7 17 17 7" /> </svg></a>${sourceFold(s[6].split(" "))}</div>` : ""}</li>`;
        })
        .join("") ||
      '<li class="nomatch">No events match these filters. <button id="mclear">Clear filters</button></li>';
    $("#prev").disabled = !ids.length || sel == null || ids[0] === sel;
    $("#next").disabled = !ids.length || ids.at(-1) === sel;
    $("#play").disabled = ids.length < 2;
  }
  function reveal() {
    const row = $("li.here", list);
    if (row) scroller.scrollTop += row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  }
  function pick(i, how) {
    if (!ids.includes(i)) return;
    if (how === "list" && sel === i) {
      sel = null;
      rows();
      fit();
      document.querySelector('[data-stop="' + i + '"]')?.focus({ preventScroll: true });
      return;
    }
    sel = i;
    rows();
    center(i);
    reveal();
    if (how === "list") $("li.here button", list).focus({ preventScroll: true });
  }
  function pause() {
    clearInterval(timer);
    timer = 0;
    const b = $("#play", view);
    b.setAttribute("aria-pressed", "false");
    b.innerHTML =
      '<svg aria-hidden="true" class="lucide lucide-play" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" /> </svg><span>Play</span>';
  }
  function shift(d) {
    const i = ids[ids.indexOf(sel) + d];
    if (i != null) pick(i, "step");
    else pause();
  }
  $("#prev").onclick = () => {
    pause();
    shift(-1);
  };
  $("#next").onclick = () => {
    pause();
    shift(1);
  };
  $("#play").onclick = (e) => {
    if (timer) return pause();
    if (sel == null || sel === ids.at(-1)) pick(ids[0], "step");
    e.currentTarget.innerHTML =
      '<svg aria-hidden="true" class="lucide lucide-pause" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" > <rect x="14" y="3" width="5" height="18" rx="1" /> <rect x="5" y="3" width="5" height="18" rx="1" /> </svg><span>Pause</span>';
    e.currentTarget.setAttribute("aria-pressed", "true");
    timer = setInterval(() => {
      if (svg.isConnected) shift(1);
      else pause();
    }, 3800);
  };
  function reset(clear = false) {
    pause();
    if (clear) {
      $("#eventType").value = "";
      $("#region").value = "";
      $("#mapside").value = "";
      $("#mapleads").value = "1";
      $(".aquery input").value = "";
    }
    side = $("#mapside").value;
    leads = !!$("#mapleads").value;
    eventType = $("#eventType").value;
    region = $("#region").value;
    query = $(".aquery input").value;
    scope = null;
    results = order.filter(matching);
    ids = results;
    sel = null;
    scroller.scrollTop = 0;
    rows();
    fit();
  }
  for (const el of $$(".atools select,.atools input", view)) el.oninput = () => reset();
  $("#resetFilters").onclick = () => reset(true);
  list.onclick = (e) => {
    if (e.target.closest("#mclear")) return reset(true);
    const b = e.target.closest("[data-stop]");
    if (b) {
      pause();
      pick(+b.dataset.stop, "list");
    }
  };
  function narrow(indices, focus = false) {
    pause();
    const next = new Set(indices);
    if (scope && next.size === ids.length && ids.every((i) => next.has(i))) {
      if (focus) $("#allplaces", view).focus({ preventScroll: true });
      return;
    }
    scope = results.filter((i) => next.has(i));
    ids = scope;
    sel = null;
    rows();
    scroller.scrollTop = 0;
    fit();
    if (focus) $("#allplaces", view).focus({ preventScroll: true });
  }
  function allResults() {
    pause();
    scope = null;
    ids = results;
    sel = null;
    rows();
    scroller.scrollTop = 0;
    fit();
    svg.focus({ preventScroll: true });
  }
  function choose(b, keyboard) {
    if (!b) return;
    const group = groups[+b.dataset.pin];
    if (group) narrow(group.data, keyboard);
  }
  $("#allplaces", view).onclick = allResults;
  $(".places", view).addEventListener("keydown", (e) => {
    if (e.key === "Escape" && (scope || sel != null) && !e.target.closest("input,select,dialog")) {
      e.preventDefault();
      allResults();
    }
  });
  pins.onclick = (e) => {
    if (!moved || !e.detail) choose(e.target.closest("[data-pin]"), !e.detail);
  };
  pins.onkeydown = (e) => {
    if (["Enter", " "].includes(e.key)) {
      e.preventDefault();
      choose(e.target.closest("[data-pin]"), true);
    }
  };
  $("#fit").onclick = () => {
    pause();
    fit();
  };
  for (const b of $$("[data-factor]", view)) b.onclick = () => zoom(+b.dataset.factor);
  let start = null,
    moved = false;
  svg.onpointerdown = (e) => {
    if (!e.button) {
      start = [e.clientX, e.clientY, cam.x, cam.y];
      moved = false;
    }
  };
  svg.onpointermove = (e) => {
    if (!start) return;
    const dx = e.clientX - start[0],
      dy = e.clientY - start[1];
    if (!moved && Math.hypot(dx, dy) < 5) return;
    if (!moved) {
      moved = true;
      svg.setPointerCapture(e.pointerId);
    }
    cam.x = clamp(start[2] - dx / cam.s, 0, 3600);
    cam.y = clamp(start[3] - dy / cam.s, 0, 2340);
    paint();
  };
  svg.onpointercancel = svg.onpointerup = () => (start = null);
  svg.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const b = svg.getBoundingClientRect();
      zoom(
        Math.exp(-Math.max(-160, Math.min(160, e.deltaY)) * 0.0035),
        e.clientX - b.left,
        e.clientY - b.top,
      );
    },
    { passive: false },
  );
  svg.onkeydown = (e) => {
    if (e.key === "+" || e.key === "=") zoom(1.8);
    else if (e.key === "-") zoom(0.55);
    else if (e.key === "Home") fit();
    else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const d = 60 / cam.s;
      cam.x += e.key === "ArrowRight" ? d : e.key === "ArrowLeft" ? -d : 0;
      cam.y += e.key === "ArrowDown" ? d : e.key === "ArrowUp" ? -d : 0;
      paint();
    }
  };
  results = order.filter(matching);
  if (scope) scope = results.filter((i) => scope.includes(i));
  if (!scope?.length) scope = null;
  ids = scope || results;
  if (!ids.includes(sel)) sel = null;
  rows();
  if (sel != null) center(sel);
  else fit();
  reveal();
  const obs = new ResizeObserver(() => {
    if (!svg.isConnected) {
      obs.disconnect();
      clearInterval(timer);
    } else if (sel != null) center(sel);
    else fit();
  });
  obs.observe(svg);
};
