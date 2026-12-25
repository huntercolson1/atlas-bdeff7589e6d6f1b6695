// How we did this: for a relative who has never done any genealogy, from the first idea to the standard and the mistakes.
/* #how            the whole page
   #how/ratings    the same page, opened at one part
   The words that differ between the families are under "how" in _data/display.json. Every number is counted here. */
import { $, el, html, icon } from "./dom.js";
import { slug } from "./links.js";
import { P, childOf, everyone, isMale, levels, levelText, lineStyle, loadResearch, research, maxGen, relatives } from "./model.js";
import { curl, plural } from "./names.js";
import { backLink } from "./router.js";
import { SITE } from "./site.js";
import { personLink, printPage, sourceFold } from "./ui.js";

const words = () => SITE.display.how || {};
const part = (id, title, body) => html`<section id="how-${id}"><h2 class="heading" tabindex="-1">${title}</h2>${body}</section>`;
const paras = (list) => (list || []).map((t) => html`<p>${curl(t)}</p>`);

const PARTS = [
  ["start", "Where to start", start],
  ["step", "One step at a time", step],
  ["records", "The records we used", records],
  ["numbers", "The numbers", numbers],
  ["proof", "The standard we followed", proof],
  ["ratings", "How sure we are", ratings],
  ["examples", "Examples", examples],
  ["wrong", "Links we took out", wrong],
  ["conflicts", "When records disagree", conflicts],
  ["who", "Who did the work", who],
  ["pictures", "Pictures, drawings and the map", pictures],
  ["living", "Privacy", living],
  ["help", "How you can help", help],
];
const list = (names) => (names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0] || "");

function start() {
  const names = SITE.branches.map(([, name]) => name);
  return html`<p>A family tree gets built backward. You start with people you know, look for a record that names their parents, and then do the same for the parents. The number doubles each time. There are 4 grandparents, 8 great-grandparents and 16 in the generation before that. Ten generations back there are 1,024 places to fill, and almost nobody fills them all.</p>
    <p>We began with the grandparents and what was already known about their parents. Then we split the work into their four families, ${list(names)}, and followed each one back as far as we could find records. We did that for the mothers’ families too, so there are a lot of surnames here that nobody in the family uses anymore.</p>
    <p>So far that has turned up <a class="link" href="#people">${plural(everyone.length - 1, "ancestor")}</a>. Some are certain and some are guesses, and the site says which is which.</p>`;
}

function step() {
  return html`<p>Most of the work is one question, asked over and over: who were this person’s parents? For somebody born after about 1840 it usually went like this.</p>
    <ol>
      <li>Find them as an adult in the census. The government counts everyone every ten years and keeps the pages closed for 72 years, so 1950 is the newest one we can read. It gives ages, birthplaces, jobs and everybody in the house.</li>
      <li>Go back ten years at a time until they’re a child in somebody’s house. From 1880 on, the census says how each person was related to the head of the house. The pages from 1850 to 1870 have everyone’s name but leave that out. Before 1850 only the head of the house is named, and the others are a count by age.</li>
      <li>Look for a second record that names the parents, like a marriage record, a death certificate, an obituary or a will.</li>
      <li>Check that it’s the same person each time. We compared the age, the birthplace, the husband or wife, the brothers and sisters, and the neighbors.</li>
      <li>Write down what we found and where, and start again with the parents.</li>
    </ol>
    <p>Almost every family has a gap in the 1890s, because a fire in Washington in 1921 destroyed most of the 1890 census. The first census was in 1790. For anyone earlier than that we needed church books, wills, deeds and court records.</p>`;
}

const KINDS = [
  ["census", "Census pages", "Who lived in a house, how old they were, where they were born and what they did for a living."],
  ["marriage", "Marriage records", "The bride’s name before she married. Kentucky counties also kept bonds, and the man who signed one was often her father or brother."],
  ["death", "Birth and death certificates", "Both parents’ names, in most cases. On a death certificate somebody else gave the answers, so the date of death is usually right and the parents’ names can be wrong."],
  ["papers", "Newspapers and obituaries", "Children, brothers and sisters and where they lived. Small-town papers also printed accidents, visits and who was sick."],
  ["graves", "Cemeteries", "Dates, and who is buried next to whom."],
  ["wills", "Wills and estates", "Children by name, and often the daughters’ husbands. For the 1700s this is one of the best records there is."],
  ["land", "Deeds and land grants", "Where somebody lived and when. A wife usually had to sign too, so her first name is on it."],
  ["war", "Military and pension files", "Old soldiers and their widows had to tell a court where they’d served, and a lot of them said more than they had to."],
  ["church", "Church books", "Baptisms, marriages and burials, written down by the priest or minister. In German villages they’re the main record for anyone born before 1876."],
  ["ships", "Passenger lists", "The ship, the day it came in, and who they were going to stay with."],
];
function records() {
  const used = words().used || {};
  return html`${paras(words().looked)}
    <dl class="how-kinds">${KINDS.filter(([key]) => used[key]).map(([key, name, tells]) => html`<div><dt>${name}</dt><dd>${tells} <span class="soft">${curl(used[key])}</span></dd></div>`)}</dl>
    <p>Other people’s online family trees are everywhere, and they copy from each other. We used them to find out where to look. A link that only an online tree gives can’t be rated confirmed here.</p>
    <p>All <a class="link" href="#records/sources">${plural(research.sources.length, "source")}</a> are listed under Records, and each one says what it is and where to find it.${research.log.length > 0 && html` The <a class="link" href="#records/log">research log</a> has the searches, so nobody has to do the same ones again.`}</p>`;
}

// Every number is counted from the research, so new people and searches change them without anyone editing this page.
const searchCount = () => research.log.length + research.notebooks.reduce((n, b) => n + (b.logs?.length || 0), 0);
const websites = () => new Set(research.sources.map((s) => /^https?:\/\/(?:www\.)?([^/:]+)/.exec(s.url || "")?.[1]).filter(Boolean)).size;
function firstNames() {
  const count = {};
  for (const p of everyone) {
    const name = /^\p{Lu}\p{Ll}+/u.exec(p.name || "")?.[0];
    if (p.id > 1 && name && !/^(?:Unknown|Unnamed|Mrs|Miss|Captain|Colonel|Major|Reverend|Rev|Capt|Col)$/.test(name)) count[name] = (count[name] || 0) + 1;
  }
  return Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 2);
}
// How far back every place in the tree has a name in it: person n has parents 2n and 2n + 1.
function filled() {
  const ids = new Set(everyone.flatMap((p) => p.ids));
  const has = (g) => Array.from({ length: 2 ** g }, (_, i) => 2 ** g + i).filter((id) => ids.has(id)).length;
  let full = 0;
  while (has(full + 1) === 2 ** (full + 1)) full++;
  return { full, places: 2 ** full, next: has(full + 1), of: 2 ** (full + 1) };
}
function numbers() {
  const n = (x) => x.toLocaleString("en-US");
  const census = research.sources.filter((s) => /census/i.test(s.title)).length;
  const pages = research.images.length;
  const [first, second] = firstNames();
  const f = filled();
  const rows = [
    [everyone.length - 1, html`ancestors with a page of their own, going back ${maxGen()} generations`],
    [research.sources.length, html`sources, and ${n(census)} of those are from a census`],
    [websites(), "websites and online archives that those records came from"],
    [searchCount(), "notes on searches, including the ones that came up empty"],
    [pages, "scans, photographs and maps"],
    [relatives.length, "aunts, uncles, cousins and other relatives who turned up along the way"],
  ].filter(([x]) => x > 0);
  return html`<table class="how-numbers"><tbody>${rows.map(([x, text]) => html`<tr><th scope="row">${n(x)}</th><td>${text}</td></tr>`)}</tbody></table>
    ${f.full > 1 && html`<p>Going back ${f.full} generations there are ${n(f.places)} places in the tree, and all of them have a name. In the generation before that we have ${n(f.next)} out of ${n(f.of)}.</p>`}
    ${second && html`<p>The most common first name is ${first[0]}, with ${n(first[1])} of them, and then ${second[0]} with ${n(second[1])}.</p>`}
    ${paras(words().facts)}`;
}

function proof() {
  return html`<p>We used the <a class="link" href="https://bcgcertification.org/ethics-standards/" target="_blank" rel="noopener">Genealogical Proof Standard</a> as our guide. It comes from the Board for Certification of Genealogists, and it’s what professional genealogists in the United States go by. It has five parts. Here they are, with what we did for each one.</p>
    <ol>
      <li><b>Look everywhere you reasonably can.</b> We checked more than one kind of record for each person where we could, and the brothers, sisters and neighbors when the person’s own records ran out.</li>
      <li><b>Say where every fact comes from.</b> The sources are listed on each person’s page, with a link when the record is online.</li>
      <li><b>Compare the records with each other.</b> A page the clerk wrote himself counts for more than a typed copy of it. Somebody who was there counts for more than somebody who heard about it later. Two records that both come from the same person count as one.</li>
      <li><b>Deal with the ones that don’t fit.</b> When two records disagree, the person’s page says so.</li>
      <li><b>Write down the reasoning.</b> Every link between a child and a parent has a note that says why we think it’s right. It’s under “How sure we are” on each page.</li>
    </ol>
    <p>The first part is where this tree falls short. We only used records that are free and online. Some wills and certificates are still in a courthouse or behind a paid account, and for a lot of the older ones we’ve read a typed copy and haven’t seen the page itself.</p>`;
}

function ratings() {
  const all = everyone.filter((p) => p.id > 1);
  return html`<p>Every link between a child and a parent has one of these ratings.</p>
    <table class="how-levels"><thead><tr><th scope="col">Rating</th><th scope="col">What it means</th><th scope="col" class="n">People</th></tr></thead><tbody>${levels().map((l) => {
      const here = all.filter((p) => p.status === l);
      return html`<tr><th scope="row"><a class="link" href="#people?sure=${slug(l)}">${l}</a><span class="rec-line ${lineStyle(here[0])}" aria-hidden="true"></span></th><td>${MEANS[l] || levelText(l)}</td><td class="n">${here.length.toLocaleString("en-US")}</td></tr>`;
    })}</tbody></table>
    <p>In the tree, a solid line is confirmed or highly probable, a thin line is probable, and a dashed line is a guess we’re still working on. One weak link makes everything behind it uncertain, so a person’s page shows every step on the way down to today.</p>
    <p><a class="link" href="#records/coverage">How much of the tree is confirmed</a></p>`;
}
const MEANS = {
  Confirmed: "A good record says so directly, and we haven’t found one that says otherwise.",
  "Highly probable": "Several records fit together and don’t depend on each other. One small piece is missing.",
  Probable: "It fits well, but we haven’t seen the record that would prove it.",
  Conditional: "A record mentions it, and we haven’t been able to check it yet.",
  Speculative: "Only a lead. It could be right, and it could be somebody else with the same name.",
  Unresolved: "Records are missing, or the ones we have don’t agree.",
};

function examples() {
  // An example is shown only while the rating it explains is still the one in the tree.
  const list = (words().examples || []).filter((x) => P[x.id]?.status === x.status);
  if (!list.length) return null;
  return list.map(
    (x) => html`<div class="how-example"><h3 class="subheading">${x.status}: ${personLink(childOf(x.id), P[childOf(x.id)].short)} and ${isMale(childOf(x.id)) ? "his" : "her"} ${isMale(x.id) ? "father" : "mother"}, ${personLink(x.id, P[x.id].short)}</h3>${paras(x.text)}${sourceFold(P[x.id].link?.sources || [])}</div>`,
  );
}

function wrong() {
  const list = words().wrong || [];
  if (!list.length) return null;
  return html`<p>Some links looked right at first and turned out to be somebody else. These are a few of them.</p><ul>${list.map((t) => html`<li>${curl(t)}</li>`)}</ul>`;
}

function conflicts() {
  const open = research.questions.length;
  return html`<p>They disagree all the time. People gave the census taker a rounded age, clerks spelled names the way they heard them, and some gravestones were ordered years later by a grandchild.</p>
    ${paras(words().conflict)}
    <p>We trust a record made at the time by somebody who was there over one written later from memory. When we still can’t tell, both versions are on the page. “c. 1840” means about 1840, and “bef. 1840” means some time before it.</p>
    ${open > 0 && html`<p>There are ${open.toLocaleString("en-US")} <a class="link" href="#records/questions">questions</a> we looked into separately. Some have an answer now and some are still open.</p>`}`;
}

function who() {
  return html`${paras(words().who)}
    <p>AI tools make mistakes and can sound very sure while they do it, so every link says what it’s based on and you can look it up yourself. No professional genealogist has gone over this tree.</p>`;
}

function pictures() {
  return html`<p>Before a scan goes on somebody’s page, we look at it to make sure the person is on it. Some turned out to be the wrong page or another family with the same name, and we left those off.</p>
    <p>A computer typed out the text beside the scans. It gets old handwriting wrong a lot, so go by the picture.</p>
    <p>The ink drawings were made for this site to go with the stories. They don’t show what anyone really looked like. Photographs and maps say where they’re from.</p>
    <p>On the map, a dot is a place that a record names. When a record only gives a state or a country, the whole area is shaded.</p>`;
}

function living() {
  return html`<p>For anyone who’s alive, or might be, the site shows a name and how you’re related. Social Security numbers are taken out everywhere, including the files you can download.</p>
    <p>Search engines are asked to leave this site out. Anyone with the link can open it, so please only share it with family.</p>`;
}

function help() {
  return html`<p>Old photos with names on the back, a family Bible, funeral cards, letters and stories your grandparents told would all help. So would a name for a face, or the date of a wedding.</p>
    <p>If something here is wrong, send the page to whoever gave you this link, and tell them what you know and how you know it. Every page has a Share button.</p>`;
}

export default {
  layout: "page",
  title: () => "How we did this",
  async open(root, args) {
    const waits = !research.ready;
    if (waits) {
      const wait = el(html`<div class="page howpage" aria-busy="true"><h1 class="title" tabindex="-1">How we did this</h1><p class="vh" role="status">Loading the page</p></div>`);
      root.append(wait);
      await loadResearch().catch(() => {});
      if (!wait.isConnected) return;
      wait.remove();
    }
    const parts = PARTS.map(([id, title, draw]) => [id, title, draw()]).filter(([, , body]) => body);
    const page = el(html`<article class="page howpage">
      <header class="head">${backLink("Records", "#records")}<h1 class="title" tabindex="-1">How we did this</h1><p class="lead">Which records the tree comes from, and how sure we are of it.</p></header>
      <div class="acts buttons noprint"><button type="button" class="btn" data-share>${icon("share")}Share</button><button type="button" class="btn" data-print>${icon("printer")}Print</button></div>
      <div class="body reading">${parts.map((x) => part(...x))}</div>
      <aside class="noprint"><nav aria-label="On this page"><h2 class="label">On this page</h2><ul>${parts.map(([id, title]) => html`<li><a href="#how/${id}">${title}</a></li>`)}</ul></nav></aside></article>`);
    root.append(page);
    $("[data-share]", page).onclick = async () => (await import("./share.js")).share({ title: "How we did this" });
    $("[data-print]", page).onclick = printPage;
    show(args);
  },
  update(args) {
    return show(args);
  },
  again: () => scrollTo({ top: 0, behavior: "instant" }),
};
// The router puts a new page at its top right after it is drawn, so a part is brought up in the next frame.
function show([id]) {
  const at = id && $("#how-" + CSS.escape(id));
  if (at)
    requestAnimationFrame(() => {
      at.scrollIntoView({ block: "start", behavior: "instant" });
      $("h2", at).focus({ preventScroll: true });
    });
}
