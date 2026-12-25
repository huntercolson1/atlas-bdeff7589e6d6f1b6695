"use strict";
// The family chart. Audrey is on the left and each generation is one step to the right, fathers above and mothers below.
// Every person has a row of their own, so no line ever crosses a name.
// A filled square is proven back to Audrey and a hollow one is not. The line leading to it shows how sure that link is.
const Chart = (() => {
  const pen = document.createElement("canvas").getContext("2d");
  pen.textRendering = "geometricPrecision";
  const measure = (t, size, italic) => {
    pen.font = `${italic === null ? "400" : italic ? "italic 400" : "700"} ${size}px Labels`;
    return pen.measureText(t).width;
  };
  const DASH = { solid: "", long: "10 5", short: "4 4", dots: "1.500 4" };
  const TYPE = {
    wide: { row: [60, 46, 37, 31, 27, 26, 25, 24, 24], name: [24, 21, 19, 18, 17.5, 18, 17.5, 16.5, 16] },
    touch: { row: [43, 39, 37, 35, 36, 36, 36, 36, 36], name: [22, 19, 18, 17.5, 17, 18, 17, 16.5, 16] },
  };

  // Which people show, given the filters.
  function tree(o) {
    const base = genOf(o.root),
      rel = (id) => genOf(id) - base;
    const allowed = (id) => (o.leads || counted(P[id])) && (!o.side || o.root !== 1 || P[id].side === o.side);
    const all = (id) => parentsOf(id).filter(allowed);
    const open = (id) => !o.folded.has(id) && (o.opened.has(id) || rel(id) < o.depth);
    const kids = (id) => (open(id) ? all(id) : []);
    const ids = [];
    (function walk(id) {
      const k = kids(id);
      k.filter(male).forEach(walk);
      ids.push(id);
      k.filter((i) => !male(i)).forEach(walk);
    })(o.root);
    return {
      ids,
      kids,
      rel,
      open,
      hidden: (id) => all(id).length > 0 && !open(id),
      hasParents: (id) => all(id).length > 0,
      n: Math.max(...ids.map(rel)),
    };
  }

  // What follows a name: dates, then how sure the link is when that needs saying.
  const note = (a) =>
    a.id === 1
      ? ""
      : !counted(a)
        ? a.status === "Confirmed" || a.status === "Highly probable"
          ? unproven(a)
          : a.status.toLowerCase()
        : a.status === "Confirmed"
          ? ""
          : a.status.toLowerCase();

  // A column for each generation. Count the tips in each branch to allocate
  // vertical space, then put each child between its two parents.
  function columns(T, w, h, z) {
    const rows = {},
      groups = Array.from({ length: T.n + 1 }, () => []);
    T.ids.forEach((id) => groups[T.rel(id)].push(id));
    const n = groups.length,
      margin = w < 940 ? 20 : 32,
      gap = Math.max(32, Math.min(70, w * 0.05));
    const stride = Math.min(355, Math.max(194, (w - 2 * margin + gap) / Math.min(n, 4)));
    const width = stride - gap,
      start = Math.max(margin, (w - stride * n + gap) / 2);
    // Limit the space reserved for a branch to its first three generations.
    // More distant ancestors expand their own columns rather than the root.
    const frontier = Math.min(3, T.n),
      tips = T.ids.filter((i) => T.rel(i) === frontier || (T.rel(i) < frontier && !T.kids(i).length)).length;
    const room = h - 62,
      step = Math.min(132, Math.max(69, room / tips)),
      tall = Math.min(82, step - 8);
    const depthStep = Math.max(tall + 8, Math.min(step, 84)),
      extent = Math.max(room, step * tips, ...groups.map((g) => g.length * depthStep));
    const mid = 40 + extent / 2;
    function put(id, cy) {
      const g = T.rel(id);
      rows[id] = {
        x: (start + g * stride) * z,
        y: (cy - tall / 2) * z,
        h: tall * z,
        width: width * z,
        g,
        more: T.hidden(id),
        mark: 8 * z,
        lead: 16 * z,
      };
      return cy;
    }
    let index = 0;
    function place(id) {
      const parents = T.rel(id) < frontier ? T.kids(id).map(place) : [];
      return put(
        id,
        parents.length
          ? parents.reduce((s, y) => s + y, 0) / parents.length
          : mid + (index++ + 0.5 - tips / 2) * step,
      );
    }
    place(opt.root);
    for (const group of groups.slice(frontier + 1)) {
      group.forEach((id, i) => put(id, mid + (i + 0.5 - group.length / 2) * Math.max(tall + 8, depthStep)));
    }
    const height = Math.max(h, extent + 62, ...Object.values(rows).map((r) => (r.y + r.h) / z + 26));
    return {
      T,
      rows,
      columns: true,
      z,
      w: Math.max(w, start + stride * n - gap + margin) * z,
      h: height * z,
    };
  }
  function columnWire(L, c, p) {
    const start = c.x + c.width,
      end = p.x,
      x = (start + end) / 2,
      y = c.y + c.h / 2,
      py = p.y + p.h / 2;
    if (c.g >= 3) return `M${start} ${y} C${x} ${y} ${x} ${py} ${end} ${py}`;
    const r = Math.min(9 * L.z, Math.abs(py - y) / 2),
      s = Math.sign(py - y);
    return `M${start} ${y} H${x - r} Q${x} ${y} ${x} ${y + r * s} V${py - r * s} Q${x} ${py} ${x + r} ${py} H${end}`;
  }
  function columnContent(a, r, L) {
    const title = a.short || a.name,
      short = note(a).replace("highly probable", "Highly probable").replace("path unproven", "Lead");
    const details =
      [a.years, short && cap(short)].filter(Boolean).join(" · ") ||
      ([4, 5].includes(a.id) ? "Family confirmed" : a.id === 1 ? "" : relation(a.id));
    const col = r.width / L.z,
      font = Math.min(col < 198 ? 16.5 : 18, a.id === 1 ? 20 : 17.5);
    const show = details.length < 30 ? details : short ? cap(short) : details;
    return `<span class="n" style="font-size:${font * L.z}px">${esc(title)}</span>${show ? `<span class="meta">${esc(show)}</span>` : ""}`;
  }
  function columnHeads(L) {
    return (
      '<div class="generation-strip" aria-hidden="true">' +
      Array.from({ length: L.T.n + 1 }, (_, g) => {
        const id = L.T.ids.find((i) => L.T.rel(i) === g),
          r = L.rows[id],
          level = genOf(id);
        return `<span aria-hidden="true" class="generation" style="left:${r.x}px;width:${r.width}px">${level === 0 ? "Starting person" : GENS[level]}</span>`;
      }).join("") +
      "</div>"
    );
  }

  function layout(o, w, h, zoom) {
    const T = tree(o),
      touch = w < 760,
      kind = touch ? TYPE.touch : TYPE.wide,
      side = touch ? Math.min(24, Math.max(12, (w - 300) / 5)) : w < 900 ? 32 : 48;
    if (w >= 824 && !o.compact) return columns(T, w, h, zoom);
    const slots = T.ids.length,
      space = h - 16,
      height = Math.max(slots <= 15 ? 30 : 36, Math.min(48, space / (slots + 0.4)));
    const natural = (slots + 0.4) * height;
    const pad = Math.min(w * 0.06, w < 550 ? 17 : 64),
      room = w - pad * 2;
    const estimate = {},
      rows = {};
    const step = touch ? Math.max(12, Math.min(33, w * 0.05)) : Math.min(145, w * 0.12);
    let pace = step;
    T.ids.forEach((id) => {
      const a = P[id],
        g = T.rel(id),
        size =
          (g === 0 ? (touch ? 20 : 24) : g === 1 ? (touch ? 18 : 20) : touch ? 16.6 : 18) *
          (w < 370 ? 0.91 : 1);
      const lead = g ? 18 : 22,
        marker = g ? 9 : 12,
        name = measure(a.short || a.name, size, !counted(a)) + lead + 12;
      const more = T.hidden(id);
      estimate[id] = { g, size, lead, marker, name, more };
      if (g) pace = Math.min(pace, Math.max(touch ? 12 : 40, (room - name - 44) / g));
    });
    const content = Math.max(room, ...T.ids.map((id) => estimate[id].g * pace + estimate[id].name + 44));
    const end = pad + content,
      small = touch ? 11.6 : 12.5;
    let y = Math.max(8, (h - natural) / 2);
    for (const id of T.ids) {
      const a = P[id],
        b = estimate[id],
        x = pad + pace * b.g,
        tall = b.g === 0 ? height * 1.4 : height;
      const available = end - x - b.name - 42,
        years = !!a.years && available > Math.max(64, a.years.length * small * 0.61);
      const says =
        !!note(a) &&
        available >
          (years ? Math.max(75, a.years.length * small * 0.64) : 0) + note(a).length * small * 0.62 + 18;
      rows[id] = {
        x: x * zoom,
        y: y * zoom,
        h: tall * zoom,
        width: (end - x) * zoom,
        size: b.size * zoom,
        small: small * zoom,
        lead: b.lead * zoom,
        mark: b.marker * zoom,
        g: b.g,
        more: b.more,
        years,
        says,
      };
      y += tall;
    }
    return {
      T,
      rows,
      pace: pace * zoom,
      side: pad * zoom,
      w: (end + pad) * zoom,
      h: Math.max(h, natural + 16) * zoom,
      touch,
    };
  }

  // The line from a person up or down, then across, to one of their parents.
  function wire(L, child, id) {
    if (L.columns) return columnWire(L, L.rows[child], L.rows[id]);
    const c = L.rows[child],
      p = L.rows[id],
      x = c.x + c.mark / 2,
      y0 = c.y + c.h / 2,
      y1 = p.y + p.h / 2,
      off = (c.mark / 2) * (y1 < y0 ? -1 : 1);
    return `M${x.toFixed(1)} ${(y0 + off).toFixed(1)}V${y1.toFixed(1)}H${p.x.toFixed(1)}`;
  }

  let restoring = null,
    observer;
  let host,
    canvas,
    opt,
    on = {},
    L,
    zoom = 1,
    selected = 0,
    roving = 1;
  const label = (id) =>
    `${P[id].name}, ${relation(id).toLowerCase()}${P[id].years ? ", " + P[id].years : ""}${id === 1 ? "" : `, ${P[id].status.toLowerCase()}${counted(P[id]) ? "" : ", " + unproven(P[id])}`}`;

  function draw() {
    L = layout(opt, host.clientWidth, host.clientHeight, zoom);
    const { T, rows } = L,
      path = new Set(selected && rows[selected] ? lineTo(selected) : []),
      focus = canvas.contains(document.activeElement) ? document.activeElement.dataset.id : 0;
    if (!rows[roving]) roving = opt.root;
    const lines = T.ids
      .flatMap((id) => T.kids(id).map((k) => [id, k]))
      .sort((a, b) => path.has(a[1]) - path.has(b[1]));
    canvas.classList.toggle("columns", !!L.columns);
    const out = $('.zoom [data-zoom="-1"]');
    if (out) out.disabled = zoom <= (L.columns ? 0.6 : 0.8);
    const plus = $('.zoom [data-zoom="1"]');
    if (plus) plus.disabled = zoom >= 2.5;
    canvas.style.setProperty("--z", zoom);
    const scale = $(".zoom output");
    if (scale) scale.textContent = Math.round(zoom * 100) + "%";
    canvas.style.width = L.w + "px";
    canvas.style.height = L.h + "px";
    canvas.classList.toggle("picked", path.size > 0);
    canvas.innerHTML =
      `<svg class="wires" width="${L.w}" height="${L.h}" aria-hidden="true">${lines.map(([c, k]) => `<path class="${P[k].side}${counted(P[k]) ? "" : " open"}${path.has(k) ? " on" : ""}" stroke-dasharray="${DASH[level(P[k]).line]}" d="${wire(L, c, k)}"/>`).join("")}</svg>` +
      (L.columns ? columnHeads(L) : "") +
      T.ids
        .map((id) => {
          const a = P[id],
            r = rows[id];
          return `<div class="row ${id === 1 ? "root" : a.side}${counted(a) ? "" : " open"}${path.has(id) ? " on" : ""}${id === selected ? " here" : ""}" style="width:${r.width}px;left:${r.x.toFixed(1)}px;top:${r.y.toFixed(1)}px;height:${r.h.toFixed(1)}px;--m:${r.mark}px;--gap:${(r.lead - r.mark).toFixed(1)}px"><button class="person" data-id="${id}" role="treeitem" aria-level="${r.g + 1}" aria-selected="${id === selected}"${T.hasParents(id) ? ` aria-expanded="${T.open(id)}"` : ""} tabindex="${id === roving ? 0 : -1}" aria-label="${esc(label(id))}">${L.columns ? columnContent(a, r, L) : `<i class="sq"></i><span class="n" style="font-size:${r.size}px">${esc(a.short || a.name)}</span>${r.years ? `<span class="y" style="font-size:${r.small}px">${esc(a.years)}</span>` : ""}${r.says ? `<span class="evidence" style="font-size:${r.small - 1}px">${esc(cap(note(a)))}</span>` : ""}`}</button>${r.more ? `<button class="more" data-open="${id}" tabindex="-1" aria-label="Show ${esc(own(first(a)))} parents" title="Show ${his(id)} parents"></button>` : ""}</div>`;
        })
        .join("");
    if (focus && rows[focus]) $(`[data-id="${focus}"]`, canvas)?.focus({ preventScroll: true });
    on.drawn?.(L);
  }
  // Keep whoever is chosen in sight.
  function seek(id, smoothly) {
    const r = L.rows[id];
    if (!r) return;
    const y = r.y + r.h / 2,
      top = host.scrollTop,
      seen = y > top + r.h && y < top + host.clientHeight - r.h;
    if (
      !seen ||
      !smoothly ||
      r.x < host.scrollLeft ||
      r.x + Math.min(host.clientWidth * 0.75, 300) > host.scrollLeft + host.clientWidth
    )
      host.scrollTo({
        top: Math.max(0, y - host.clientHeight / 2),
        left: Math.max(0, r.x - host.clientWidth / 3),
        behavior: smoothly ? smooth() : "instant",
      });
  }
  function zoomTo(z, x = host.clientWidth / 2, y = host.clientHeight / 2) {
    z = Math.min(2.5, Math.max(L?.columns ? 0.6 : 0.8, z));
    const k = z / zoom,
      left = host.scrollLeft,
      top = host.scrollTop;
    zoom = z;
    draw();
    host.scrollLeft = (left + x) * k - x;
    host.scrollTop = (top + y) * k - y;
  }

  function mount(el, options, handlers) {
    observer?.disconnect();
    restoring = null;
    host = el;
    opt = options;
    on = handlers;
    zoom = 1;
    selected = 0;
    roving = opt.root;
    L = null;
    canvas = document.createElement("div");
    canvas.className = "canvas";
    canvas.setAttribute("role", "tree");
    canvas.setAttribute(
      "aria-label",
      "Family chart. Up and down move between people, right goes to a parent, left goes to a child, plus and minus show or hide parents.",
    );
    el.replaceChildren(canvas);
    let drag = null,
      moved = false,
      pinch = 0;
    el.onpointerdown = (e) => {
      moved = false;
      if (e.pointerType === "mouse" && !e.button) drag = [e.clientX, e.clientY, el.scrollLeft, el.scrollTop];
    };
    el.onpointermove = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag[0],
        dy = e.clientY - drag[1];
      if (!moved && Math.hypot(dx, dy) < 6) return;
      if (!moved) {
        moved = true;
        el.setPointerCapture(e.pointerId);
        el.classList.add("dragging");
      }
      el.scrollLeft = drag[2] - dx;
      el.scrollTop = drag[3] - dy;
    };
    el.onpointerup = el.onpointercancel = () => {
      drag = null;
      el.classList.remove("dragging");
    };
    const gap = (e) =>
      Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    el.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length === 2) pinch = gap(e);
      },
      { passive: true },
    );
    el.addEventListener(
      "touchmove",
      (e) => {
        if (e.touches.length !== 2 || !pinch) return;
        e.preventDefault();
        const b = el.getBoundingClientRect(),
          d = gap(e);
        zoomTo(
          (zoom * d) / pinch,
          (e.touches[0].clientX + e.touches[1].clientX) / 2 - b.left,
          (e.touches[0].clientY + e.touches[1].clientY) / 2 - b.top,
        );
        pinch = d;
      },
      { passive: false },
    );
    el.addEventListener(
      "wheel",
      (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        const b = el.getBoundingClientRect();
        zoomTo(zoom * Math.exp(-e.deltaY * 0.01), e.clientX - b.left, e.clientY - b.top);
      },
      { passive: false },
    );
    el.onclick = (e) => {
      if (moved && e.detail) return;
      const m = e.target.closest("[data-open]"),
        p = e.target.closest("[data-id]");
      m ? on.open(+m.dataset.open) : p ? on.pick(+p.dataset.id) : on.pick(0);
    };
    el.ondblclick = (e) => {
      const p = e.target.closest("[data-id]");
      if (p) location.hash = "#person/" + p.dataset.id;
    };
    canvas.onkeydown = (e) => {
      const id = +e.target.closest("[data-id]")?.dataset.id;
      if (!id) return;
      const T = L.T,
        at = T.ids.indexOf(id);
      const go = {
        ArrowUp: () => T.ids[at - 1],
        ArrowDown: () => T.ids[at + 1],
        ArrowRight: () => T.kids(id)[0],
        ArrowLeft: () => (id === opt.root ? 0 : id >> 1),
        Home: () => T.ids[0],
        End: () => T.ids.at(-1),
      }[e.key];
      if (go) {
        e.preventDefault();
        const k = go();
        if (k) {
          $(`[data-id="${roving}"]`, canvas)?.setAttribute("tabindex", -1);
          roving = k;
          const b = $(`[data-id="${k}"]`, canvas);
          b.setAttribute("tabindex", 0);
          b.focus({ preventScroll: true });
          seek(k, true);
        }
      } else if (e.key === "+" || e.key === "=") on.open(id);
      else if (e.key === "-") on.fold(id);
    };
    let was = "";
    const watch = new ResizeObserver(() => {
      if (!el.isConnected) return watch.disconnect();
      const now = el.offsetWidth + "x" + el.offsetHeight;
      if (!el.clientWidth || now === was) return;
      was = now;
      draw();
      if (restoring) {
        el.scrollTo({ left: restoring.x, top: restoring.y, behavior: "instant" });
        restoring = null;
      } else seek(selected || opt.root);
    });
    observer = watch;
    watch.observe(el, { box: "border-box" });
  }
  const select = (id) => {
    selected = id;
    if (id) roving = id;
    if (L) {
      draw();
      if (id) seek(id, true);
    }
  };

  // A small wordless copy that shows where one person sits.
  function mini(id) {
    const T = tree({
        root: 1,
        depth: Math.max(5, genOf(id)),
        leads: true,
        side: "",
        folded: new Set(),
        opened: new Set(),
      }),
      step = 340 / T.n,
      tall = 7,
      at = {},
      line = new Set(lineTo(id));
    T.ids.forEach((k, i) => {
      at[k] = [8 + T.rel(k) * step, 6 + i * tall];
    });
    const wires = T.ids
      .flatMap((c) => T.kids(c).map((k) => [c, k]))
      .sort((a, b) => line.has(a[1]) - line.has(b[1]));
    return `<svg class="mini" viewBox="0 0 360 ${T.ids.length * tall + 6}" aria-hidden="true">${wires.map(([c, k]) => `<path class="${line.has(k) ? "on" : ""}${counted(P[k]) ? "" : " open"}" d="M${at[c][0]} ${at[c][1]}V${at[k][1]}H${at[k][0]}"/>`).join("")}${T.ids
      .map((k) => {
        const s = k === id ? 6 : line.has(k) ? 3.5 : 2;
        return `<rect class="${line.has(k) ? "on" : ""}" x="${at[k][0] - s}" y="${at[k][1] - s}" width="${s * 2}" height="${s * 2}"/>`;
      })
      .join("")}</svg>`;
  }
  return {
    mount,
    restore(state) {
      restoring = state;
      zoom = state.z;
    },
    update: draw,
    select,
    zoomTo,
    mini,
    zoomBy: (k) => zoomTo(zoom * k),
    seek,
    get zoom() {
      return zoom;
    },
    get tree() {
      return L?.T || tree(opt);
    },
  };
})();
