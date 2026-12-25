// How we did this: for a relative who wants to know what counted as proof, and where the tree could still be wrong.
/* #how            the whole page
   #how/ratings    the same page, opened at one part
   The words that differ between the families are under "how" in _data/display.json. Every number is counted here. */
import { $, el, html, icon } from "./dom.js";
import { slug } from "./links.js";
import { P, childOf, everyone, isMale, levels, levelText, lineStyle, loadResearch, research } from "./model.js";
import { curl, plural } from "./names.js";
import { backLink } from "./router.js";
import { SITE } from "./site.js";
import { personLink, printPage, sourceFold } from "./ui.js";

const words = () => SITE.display.how || {};
const part = (id, title, body) => html`<section id="how-${id}"><h2 class="heading" tabindex="-1">${title}</h2>${body}</section>`;
const paras = (list) => (list || []).map((t) => html`<p>${curl(t)}</p>`);

const PARTS = [
  ["proof", "What counts as a link", proof],
  ["ratings", "How sure we are", ratings],
  ["examples", "Two examples", examples],
  ["records", "Where we looked", records],
  ["conflicts", "When records disagree", conflicts],
  ["pictures", "Pictures and drawings", pictures],
  ["living", "People who are alive", living],
  ["who", "Who did the work", who],
  ["help", "How you can help", help],
];

function proof() {
  return html`<p>Everyone here is joined to the tree by one step at a time, from a child to a parent. Each step needs a record. It can be a census that lists the family together, a birth, marriage or death record that names the parents, a church book, a will, an obituary or a pension file.</p>
    <ul>
      <li><b>The same name isn’t enough.</b> Neither is the same county or about the same age. There were a lot of people called ${words().common || "John"}.</li>
      <li><b>Other people’s online trees are only hints.</b> If ten trees say the same thing, they may all have copied it from one person. We used them to find out where to look.</li>
      <li><b>Every step is judged by itself.</b> A line is only as good as its weakest step, so each person’s page shows all the steps back down to ${P[1].first}.</li>
      <li><b>Finding nothing counts too.</b> If someone should be on a page and isn’t, we wrote that down.</li>
    </ul>
    <p>Genealogists have a name for working this way, the Genealogical Proof Standard. It asks you to look everywhere that makes sense, say where each fact comes from, compare the records, explain the ones that don’t agree, and write down why you believe what you believe.</p>`;
}

function ratings() {
  const all = everyone.filter((p) => p.id > 1);
  return html`<p>Each step has a rating. We don’t use percentages, because nobody could say honestly what 83% means here.</p>
    <table class="how-levels"><thead><tr><th scope="col">Rating</th><th scope="col">What it means</th><th scope="col" class="n">People</th></tr></thead><tbody>${levels().map((l) => {
      const here = all.filter((p) => p.status === l);
      return html`<tr><th scope="row"><a class="link" href="#people?sure=${slug(l)}">${l}</a><span class="rec-line ${lineStyle(here[0])}" aria-hidden="true"></span></th><td>${MEANS[l] || levelText(l)}</td><td class="n">${here.length.toLocaleString("en-US")}</td></tr>`;
    })}</tbody></table>
    <p>In the tree, a solid line is confirmed or highly probable. A thin line is probable, and a dashed one is a guess we’re still working on. We leave the guesses in so that nobody has to start over, and because one of you may know the answer.</p>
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

function records() {
  const searches = research.log.length;
  return html`${paras(words().looked)}
    <p>There are <a class="link" href="#records/sources">${plural(research.sources.length, "source")}</a> behind the tree, and every one says what it is and where to find it.${searches > 0 && html` The <a class="link" href="#records/log">research log</a> has ${plural(searches, "search", "searches")}, with the ones that found nothing.`} We didn’t pay for any records, use anybody’s account or contact anyone, so some records that exist haven’t been seen yet.</p>`;
}

function conflicts() {
  const open = research.questions.length;
  return html`<p>They disagree all the time. People gave the census taker a rounded age, clerks spelled names the way they heard them, and a gravestone may have been ordered years later by a grandchild.</p>
    <p>A record made at the time by someone who was there counts for more than one written later from memory. When we still can’t tell, both dates stay on the page. “c. 1840” means about 1840, and “bef. 1840” means some time before it.</p>
    ${open > 0 && html`<p>What we couldn’t work out is in the <a class="link" href="#records/questions">${plural(open, "question")}</a> under Records.</p>`}`;
}

function pictures() {
  return html`<p>Before a scan goes on someone’s profile, we look at it to check that the person is really on it. Some turned out to be another page, or another family with the same name, and we left those off.</p>
    <p>The typed-out text beside a scan was read by a computer and can be wrong, above all with old handwriting. Trust the picture more than the typing.</p>
    <p>The ink drawings with the stories are illustrations. Nobody knows what these people’s houses looked like. Photographs and maps always say where they’re from.</p>
    <p>On the map, a dot is a place a record names. If the record only gives a state or a country, the whole area is shaded, because we don’t know where in it they lived.</p>`;
}

function living() {
  return html`<p>For someone who’s alive, or may be, the site shows a name and how you’re related and nothing else. Social Security numbers are left out for everyone, also in the files you can download.</p>
    <p>Search engines are asked not to list this site. Anyone who has the link can open it, so share it with family.</p>`;
}

function who() {
  return html`${paras(words().who)}
    <p>AI tools make mistakes, and they can sound very sure of themselves. That’s why every step has to point to a record you can look up yourself. No professional genealogist has gone over this tree.</p>`;
}

function help() {
  return html`<p>You may have something no archive has. Old photos with names on the back, a family Bible, funeral cards, letters, or a story your grandmother told would all help. So would a name for a face, or a date for a wedding.</p>
    <p>If something here is wrong, please say so. Send the page to whoever gave you this link and tell them what you know and how you know it. Every page has a Share button.</p>`;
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
    const facts = [
      [everyone.length - 1, "ancestor", "#people"],
      [research.sources.length, "source", "#records/sources"],
      [research.images.length, "picture", "#records/pictures"],
      [research.questions.length, "open question", "#records/questions"],
    ].filter(([n]) => n > 0);
    const page = el(html`<article class="page howpage">
      <header class="head">${backLink("Records", "#records")}<h1 class="title" tabindex="-1">How we did this</h1><p class="lead">What we counted as proof, how we looked, and where the tree could still be wrong.</p></header>
      <div class="acts buttons noprint"><button type="button" class="btn" data-share>${icon("share")}Share</button><button type="button" class="btn" data-print>${icon("printer")}Print</button></div>
      <div class="body reading">${parts.map((x) => part(...x))}</div>
      <aside class="noprint"><nav aria-label="On this page"><h2 class="label">On this page</h2><ul>${parts.map(([id, title]) => html`<li><a href="#how/${id}">${title}</a></li>`)}</ul></nav>
      <section><h2 class="label">So far</h2><ul>${facts.map(([n, word, to]) => html`<li><a href="${to}">${plural(n, word)}</a></li>`)}</ul></section></aside></article>`);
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
