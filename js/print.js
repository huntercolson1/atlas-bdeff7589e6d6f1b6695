// Paper. Whatever is on screen prints as a set page: a heading, the content without its controls, and a foot with the address
// and a QR code, so that a sheet in a drawer still leads back here. Works for the Print buttons and for the browser’s own print.
import { el, html } from "./dom.js";
import { pageLink, siteLink, personLinkOut, storyLinkOut } from "./links.js";
import { P, stories } from "./model.js";
import { qrPath } from "./qr.js";
import { parse } from "./router.js";
import { SITE } from "./site.js";
import { sourceList } from "./ui.js";

let added = [];
const RUNNING = 'font: 400 8pt "Hanken Grotesk", system-ui, sans-serif; color: #5e5d59;';
const code = (url) => {
  try {
    const { path, size } = qrPath(url);
    return html`<svg class="printqr" viewBox="4 4 ${size - 8} ${size - 8}" shape-rendering="crispEdges" aria-hidden="true"><path d="${path}"/></svg>`;
  } catch {
    return "";
  }
};
const head = (right) => html`<header class="printhead"><span class="brand"><svg class="mark" viewBox="0 0 24 24"><use href="#i-mark"/></svg><span>${SITE.title}</span></span><span>${right}</span></header>`;
const foot = (url, note) => html`<footer class="printfoot"><p>${note && html`<span>${note}</span>`}<span>${url.replace(/^https?:\/\//, "").replace(/\/$/, "")}, research as of ${SITE.asOf}</span></p>${code(url)}</footer>`;

function linkOfPage() {
  const [page, part] = parse();
  if (page === "person" && P[+part]) return personLinkOut(P[+part]);
  const story = page === "stories" && stories.find((s) => s.n === +part);
  if (story) return storyLinkOut(story);
  return location.hash.length > 1 && location.hash !== "#family" ? pageLink(location.hash) : siteLink();
}
const SHEET = { w: 968, h: 580 }; // room for a figure under a title, as in js/tree-print.js
const PAGE = 668; // the width of an upright page, on letter and on A4; css/print.css has the same
const px = (n) => n.toFixed(1) + "px";
const drawing = ({ figure, box: [left, top], k, x, y, w, h, pad, heading, tint = "" }) => {
  const node = el(html`<section class="printchart ${tint}">${heading && html`<h2><b>Chart ${heading.number}</b> ${heading.name}<small>${heading.note}</small></h2>`}<div class="printfigure"></div></section>`);
  node.style.cssText = `left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)};padding:${px(pad)}`;
  figure.style.transform = `scale(${k.toFixed(4)}) translate(${-left}px,${-top}px)`;
  node.querySelector(".printfigure").append(figure);
  return node;
};
// One figure without a place of its own fills the sheet as far as it can and stands in the middle.
const alone = ({ figure, box: [l, t, r, b] }) => {
  const k = Math.min(1, SHEET.w / (r - l), SHEET.h / (b - t));
  return [{ figure, box: [l, t], k, x: (SHEET.w - (r - l) * k) / 2, y: 0, w: (r - l) * k, h: (b - t) * k, pad: 0 }];
};
/* A page with a drawing answers the "printout" event with sheets:
   [{ title, number, sub, key, note, figures: [{ figure, box: [left, top, right, bottom], k, x, y, w, h, pad, tint, heading: { number, name, note } }] }]
   or, for one drawing that may be scaled to fit, [{ title, sub, figure, box }].
   A thing that lies over the page sets detail.paper = { node, url } instead, and prints upright like any page.
   A figure is drawn k times its size, with the left top of its box in a frame of w × h at x, y. */
function before() {
  if (added.length || document.body.classList.contains("printing-card")) return;
  const ask = new CustomEvent("printout", { detail: { sheets: [], paper: null } });
  document.dispatchEvent(ask);
  const { sheets, paper } = ask.detail;
  // Something that lies over the page, like an open picture, brings its own paper.
  if (paper) {
    const node = el(html`<section class="printpage">${head("")}${foot(paper.url)}</section>`);
    node.firstElementChild.after(paper.node);
    const page = document.createElement("style");
    page.textContent = `@page { margin: 0.55in 0.65in; @bottom-center { content: "Page " counter(page) " of " counter(pages); ${RUNNING} } }`;
    document.head.append(page);
    document.body.append(node);
    document.body.classList.add("printing-page");
    added = [node, page];
    return;
  }
  if (sheets.length) {
    document.body.classList.add("printing-sheets");
    const page = document.createElement("style");
    page.textContent = "@page { size: landscape; margin: 0.4in; }"; // named pages are not known to every browser
    document.head.append(page);
    added.push(page);
    sheets.forEach(({ title, number, sub, key, note, figures, ...one }, i) => {
      const node = el(html`<section class="printsheet">${head(sheets.length > 1 ? `Sheet ${i + 1} of ${sheets.length}` : "")}${(title || key) && html`<div class="printtitle">${title && html`<h1>${title}</h1>`}${number && html`<span>Chart ${number}</span>`}${sub && html`<span>${sub}</span>`}</div>`}<div class="printcharts"></div>${foot(siteLink(), note)}</section>`);
      if (key) node.querySelector(".printtitle").append(key.cloneNode(true));
      node.querySelector(".printcharts").append(...(figures || alone(one)).map(drawing));
      document.body.append(node);
      added.push(node);
    });
    return;
  }
  const view = document.querySelector("#view");
  const [first, last] = [el(head("")), el(foot(linkOfPage()))];
  view.prepend(first);
  view.append(last);
  // Later pages carry the name of the first, and every page its number.
  const name = JSON.stringify(view.querySelector("h1")?.textContent.trim() || SITE.title);
  const page = document.createElement("style");
  page.textContent = `@page { margin: 0.7in 0.65in; @top-center { content: ${name}; ${RUNNING} } @bottom-center { content: "Page " counter(page) " of " counter(pages); ${RUNNING} } } @page :first { margin-top: 0.55in; @top-center { content: none; } }`;
  document.head.append(page);
  // On paper nothing can be opened, so everything is. The sources of each event stay closed where the page lists them all.
  const lists = [...view.querySelectorAll(".sources")].filter((x) => !x.closest("[data-sources]"));
  const listed = lists.length > 0;
  // A passage may rest on a source the page’s own list leaves out. It joins that list on paper.
  const named = new Set(lists.flatMap((x) => [...x.querySelectorAll("a")].map((a) => a.hash)));
  const more = listed
    ? [...new Set([...view.querySelectorAll("[data-sources]")].flatMap((d) => d.dataset.sources.split(" ")))].flatMap((k) => [...el(html`<div>${sourceList([k])}</div>`).querySelectorAll("li")]).filter((li) => !named.has(li.querySelector("a").hash))
    : [];
  lists.at(-1)?.append(...more);
  document.body.classList.toggle("printing-listed", listed);
  const folds = [...view.querySelectorAll("details:not([open])")].filter((d) => !listed || !d.matches("[data-sources]"));
  for (const d of folds) d.open = true;
  // “12 more” stands above the twelve once they are all there.
  const counts = folds.map((d) => d.firstElementChild).filter((x) => /^\d+ more$/.test(x?.textContent.trim()));
  for (const x of counts) x.classList.add("noprint");
  // A line that is nothing but a way to another page says nothing on paper.
  const ways = [...view.querySelectorAll("p > a[href^='#']:only-child, p > button:only-child")].map((a) => a.parentElement).filter((p) => p.textContent.trim() === p.firstElementChild.textContent.trim() && !p.classList.contains("noprint"));
  for (const p of ways) p.classList.add("noprint");
  // A phone keeps the smaller facts at the end of a person's page. Paper is wide enough to have them beside the family, and they
  // must be there before the pages are counted: moved later, they leave an empty page behind.
  const [beside, extra] = [view.querySelector(".beside"), view.querySelector(".extra")];
  const seat = beside && extra && !beside.contains(extra) && { parent: extra.parentNode, next: extra.nextSibling };
  if (seat) beside.append(extra);
  // Drawings that measure their own width are drawn again for the page.
  const drawn = [...view.querySelectorAll("*")].filter((x) => typeof x.draw === "function");
  for (const x of drawn) ((x.style.width = PAGE + "px"), x.draw());
  const back = () => {
    for (const li of more) li.remove();
    for (const d of folds) d.open = false;
    for (const x of counts) if ((x.classList.remove("noprint"), !x.className)) x.removeAttribute("class");
    for (const p of ways) if ((p.classList.remove("noprint"), !p.className)) p.removeAttribute("class");
    if (seat) seat.parent.insertBefore(extra, seat.next?.parentNode === seat.parent ? seat.next : null);
    for (const x of drawn) ((x.style.width = ""), x.draw());
  };
  added = [first, last, page, { remove: back }];
}
function after() {
  for (const x of added) x.remove();
  added = [];
  document.body.classList.remove("printing-sheets", "printing-page", "printing-listed");
}
addEventListener("beforeprint", before);
addEventListener("afterprint", after);
