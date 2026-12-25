// Share: send it from a phone, copy the link, or let another phone scan the code from this screen or from paper.
// What a reader keeps on their device (who they are, whom they saved) is never part of a link.
import { $, el, html, icon, raw, touch } from "./dom.js";
import { P, datesOf, research, stories } from "./model.js";
import { curl, sentence } from "./names.js";
import { pageLink, personLinkOut, siteLink, storyLinkOut } from "./links.js";
import { brush, level } from "./brush.js";
import { qrPath } from "./qr.js";
import { params, parse } from "./router.js";
import { SITE } from "./site.js";
import { copyLink, dialog, menu, printPage, segmented, toast, upright } from "./ui.js";

// ---------- What can be sent: what the reader is looking at first, the whole site last
const RECORDS = { source: "This source", document: "This document", question: "This question", item: "This record", log: "This entry", notes: "This note" };
const some = (list, n = 2) => (list.length > n ? `${list.slice(0, n).join("; ")} and ${list.length - n} more` : list.join("; "));

function choices({ person, title } = {}) {
  const [page, part, ...rest] = parse();
  const who = person || (page === "person" && P[+part]) || null;
  const story = page === "stories" && stories.find((s) => s.n === +part);
  const site = { value: "site", label: "Whole site", title: SITE.title, sub: SITE.branches.map(([, name]) => name).join(", "), url: siteLink() };
  const named = title ? curl(title) : document.title.replace(new RegExp(`(^|, )${SITE.title}$`), "") || SITE.title;
  // The whole address: the view, the filter and the place on the map
  const view = { value: "view", label: "This view", title: named, sub: params.size ? "With the same view and filter" : "", url: pageLink(location.hash) };
  const list = [];

  if (who) list.push({ value: "person", label: "This person", title: curl(who.name), sub: datesOf(who), url: personLinkOut(who) });
  if (page === "person" || story || page === "records") {
    // One thing with an address of its own: a filter left over from a list has no part in it.
    const here = pageLink(location.hash.split("?")[0]);
    if (story) list.push({ value: "story", label: "This story", title: curl(story.title), sub: story.when, url: storyLinkOut(story) });
    else if (page === "records" && part === "image") {
      const id = [...rest].join("/");
      const paper = research.documents?.some((d) => d.images.includes(id)) || !/photo|portrait|map|picture|drawing/i.test(research.image?.[id]?.kind || "map");
      list.push({ value: "picture", label: paper ? "This document" : "This picture", title: named, url: here });
    } else if (RECORDS[part] && rest.length) list.push({ value: "record", label: RECORDS[part], title: named, url: here });
    else if (page === "records") list.push(view);
  } else if (page === "places" && (part === "in" || part === "event") && rest[0]) {
    const [, of, year, what] = (part === "event" && rest[0].match(/^(\d+)-(\d+)-(.+?)(?:-\d+)?$/)) || [];
    const place = part === "in" ? some(rest[0].split("+")) : P[of] ? `${curl(P[of].short)}, ${sentence(what).toLowerCase()} ${year}` : named;
    list.push({ value: "place", label: part === "in" ? "This place" : "This event", title: curl(place), url: pageLink(`#places/${part}/${rest.map(encodeURIComponent).join("/").replaceAll("%2B", "+")}`) }, view);
  } else if (!["saved"].includes(part) && !(["", "family", "home"].includes(page) && !params.size)) list.push(view);
  const PAPER = { person: page === "person" && "This whole page", story: "The whole story", picture: "The picture and what it says", record: "This whole page", place: "This page", view: "This page" };
  return [...list.map((x) => ({ ...x, paper: PAPER[x.value] })), site];
}

// A very long filter does not fit a code that a phone can still read; the link itself always works.
const codeFor = (url) => {
  try {
    return qrPath(url);
  } catch {
    return null;
  }
};
const picture = ({ path, size }, title) => html`<svg class="qr" viewBox="0 0 ${size} ${size}" style="--qr:${Math.floor(212 / size) * size}px" role="img" aria-label="QR code for ${title}" shape-rendering="crispEdges"><path d="${path}"/></svg>`;
const shown = (url) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");

// ---------- The dialog
/* A phone gets the buttons under the thumb and the code on request, as wide as the screen.
   A larger screen has the code beside the link from the start: that is how a link gets from here to a phone. */
export function share(what) {
  const list = choices(what);
  let now = list[0];
  let scanning = false;
  let awake = null; // keeps the screen lit while the code is up
  const rest = () => (awake?.then((lock) => lock.release()).catch(() => {}), (awake = null));
  const again = () => (scanning && !upright.matches && show(false), paint());
  const box = dialog({
    title: "Share",
    className: "sharebox",
    onClose: () => {
      upright.removeEventListener("change", again);
      rest();
    },
  });
  upright.addEventListener("change", again);
  const body = $(".dialogbody", box);
  const pick = segmented({
    label: "What to share",
    options: list.map(({ value, label }) => ({ value, label })),
    value: now.value,
    onChange: (v) => {
      now = list.find((x) => x.value === v);
      paint();
    },
  });
  if (list.length > 1) body.append(pick);
  const card = el(html`<div class="sharecard"></div>`);
  const foot = el(html`<footer class="dialogfoot"></footer>`);
  body.append(card);
  box.append(foot);

  const button = (act, name, label, kind = "") => html`<button type="button" class="btn ${kind}" data-do="${act}">${name && icon(name)}${label}</button>`;
  function paint() {
    const code = codeFor(now.url);
    const phone = upright.matches;
    const send = phone || touch.matches;
    box.classList.toggle("scanning", scanning);
    pick.hidden = scanning;
    card.innerHTML = String(html`${code && (!phone || scanning) && picture(code, now.title)}<div class="sharetext"><p class="name">${now.title}</p>${(scanning || now.sub) && html`<p class="soft">${scanning ? "Scan this with the other phone" : now.sub}</p>`}${!phone && html`<p class="soft small address">${raw(String(html`${shown(now.url)}`).replaceAll("/", "/<wbr>"))}</p>`}</div>`);
    const paper = code && html`${button("print", "printer", "Print")}${button("save", "download", "Save QR code")}`;
    foot.innerHTML = String(
      scanning
        ? html`${button("back", "chevron-left", "Back")}${paper}`
        : phone
          ? html`${button("send", "share", "Send", "primary")}${button("copy", "link", "Copy link")}${code && button("scan", "scan", "Show QR code", "plain")}`
          : html`${paper}${button("copy", "link", "Copy link", send ? "" : "primary")}${send && button("send", "share", "Send", "primary")}`,
    );
  }
  function show(on) {
    scanning = on;
    rest();
    if (on) awake = navigator.wakeLock?.request("screen").catch(() => null);
    paint();
    $(on ? '[data-do="back"]' : '[data-do="scan"]', foot)?.focus({ preventScroll: true });
  }
  paint();
  foot.onclick = (e) => {
    const b = e.target.closest("[data-do]");
    const act = b?.dataset.do;
    if (act === "copy") {
      box.close();
      copyLink(now.url);
    }
    if (act === "send") send(now).then((gone) => gone && box.close());
    if (act === "scan") show(true);
    if (act === "back") show(false);
    if (act === "save") save(now);
    if (act === "print")
      menu(b, [
        // What is on the page comes first. A card with nothing but the code is for a frame or a reunion table.
        now.paper && { label: now.paper, icon: "printer", act: () => (box.close(), printPage()) },
        { label: "One large card with the QR code", icon: "scan", act: () => printCards(now, 1) },
        { label: "Eight small cards to cut out", icon: "scan", act: () => printCards(now, 8) },
      ].filter(Boolean), { label: "Print" });
  };
}

// The phone's own way of sending. Where a browser has none, a message that is already written.
async function send({ title, url }) {
  if (!navigator.share) {
    location.href = `sms:?&body=${encodeURIComponent(`${title}\n${url}`)}`;
    return true;
  }
  try {
    await navigator.share({ title, url });
    return true;
  } catch (error) {
    if (error.name !== "AbortError") copyLink(url);
    return false;
  }
}

// ---------- The code as a picture, with the name under it, for a message or an invitation
async function save({ title, sub, url }) {
  const { path, size } = qrPath(url);
  const canvas = document.createElement("canvas");
  const c = canvas.getContext("2d");
  const wide = 1200;
  // Long names take a second and a third line before they get smaller.
  const broken = (text, font) => {
    c.font = font;
    const lines = [""];
    for (const word of text.split(" ")) {
      const longer = `${lines.at(-1)} ${word}`.trim();
      if (c.measureText(longer).width > wide - 160 && lines.at(-1)) lines.push(word);
      else lines[lines.length - 1] = longer;
    }
    return lines;
  };
  const px = [68, 60, 52].find((n) => broken(title, `500 ${n}px "STIX Two Text"`).length < 3) || 48;
  const text = [
    ...broken(title, `500 ${px}px "STIX Two Text"`).map((line) => [line, c.font, px * 1.2, "#141413"]),
    ...(sub ? broken(sub, '400 38px "Hanken Grotesk"').map((line) => [line, c.font, 52, "#5e5d59"]) : []),
  ];
  const k = Math.floor(1120 / size);
  canvas.width = wide;
  canvas.height = Math.round(40 + k * size + 24 + text.reduce((sum, [, , high]) => sum + high, 0) + 72);
  c.fillStyle = "#fff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.save();
  c.fillStyle = "#141413";
  c.translate((wide - k * size) / 2, 40);
  c.scale(k, k);
  c.fill(new Path2D(path));
  c.restore();
  c.textAlign = "center";
  let y = 40 + k * size + 24;
  for (const [line, font, high, ink] of text) {
    c.font = font;
    c.fillStyle = ink;
    c.fillText(line, wide / 2, (y += high));
  }
  const blob = await new Promise((done) => canvas.toBlob(done, "image/png"));
  const name = `${title.replace(/[^\p{L}\p{N}]+/gu, " ").trim()} QR.png`;
  // A phone keeps pictures among its photographs, and only its own menu can put one there.
  const files = [new File([blob], name, { type: "image/png" })];
  if (touch.matches && navigator.canShare?.({ files })) return navigator.share({ files }).catch(() => {});
  // A link saves only when it is in the page, and beside an open sheet nothing can be pressed or heard. So both go into the sheet.
  const place = $("dialog.sharebox[open]") || document.body;
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name, hidden: true });
  place.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast("QR code saved");
  place.append($(".toast"));
}

// ---------- Paper: one card for a frame or an album, or eight to cut apart for a reunion table. Letter and A4.
function printCards({ title, sub, url }, count) {
  const { path, size } = qrPath(url);
  const code = html`<svg class="code" viewBox="4 4 ${size - 8} ${size - 8}" shape-rendering="crispEdges"><path d="${path}"/></svg>`;
  const brand = html`<p class="brand"><svg class="mark" viewBox="0 0 24 24"><use href="#i-mark"/></svg>${SITE.title}</p>`;
  const branch = html`<svg class="branch" viewBox="0 0 400 16" preserveAspectRatio="none"><path d="${brush(level(-6, 392, 8), 10, 5, 2)}"/></svg>`;
  const words = html`<div class="words"><p class="who">${title}</p>${branch}${sub && html`<p>${sub}</p>`}</div>`;
  const one = html`<section class="printcard ${title.length > 34 ? "long" : ""}">${title !== SITE.title && brand}${words}${code}${count === 1 && html`<p class="where">${raw(String(html`${shown(url)}`).replaceAll("/", "/<wbr>"))}</p>`}</section>`;
  const sheet = el(html`<div class="printcards ${count > 1 ? "many" : "one"}">${Array.from({ length: count }, () => one)}</div>`);
  document.body.append(sheet);
  document.body.classList.add("printing-card");
  addEventListener(
    "afterprint",
    // Some phones say so before they have read the page.
    () => setTimeout(() => (sheet.remove(), document.body.classList.remove("printing-card")), 1000),
    { once: true },
  );
  print();
}
