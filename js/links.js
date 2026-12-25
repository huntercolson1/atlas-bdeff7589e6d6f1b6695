// Links that are made to be sent. A message app only sees the part of an address before “#”, so every person, story, place, record
// and section has a small address of its own: story-the-nun-with-the-million-dollar-4#stories/4. The part before “#” brings the right
// name and picture, the part after it is what the site itself reads. tools/share.mjs writes those pages when the site is published;
// until then the plain address is used. The living have none, and neither has a story that is called after them.
import { P, everyone, stories } from "./model.js";
import { plain } from "./names.js";

export const slug = (text) => plain(text).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const personPage = (p) => (p.living ? "" : `p/${slug(p.short)}-${p.person.id}/`);
// The first names of the living people in a story: it often calls them by nothing else.
export const livingIn = (s) => everyone.filter((p) => p.living && p.person.ids.some((id) => (s.people || []).includes(id))).map((p) => p.short.split(" ")[0]);
const says = (text, name) => plain(text).split(/[^\p{L}]+/u).includes(plain(name));
export const storyPage = (s) => (livingIn(s).some((name) => says(s.title, name)) ? "" : `s/${slug(s.title).split("-").slice(0, 6).join("-")}-${s.n}/`);


/* The page that stands for a view: [its name, the view it opens without a “#”]. A view with nothing of its own has the page of its
   section, and one of the living has none. js/router.js keeps the address on it, tools/share.mjs makes a page for each. */
const SECTIONS = { places: "places", people: "people", stories: "stories", records: "records", how: "how-we-did-this" };
const PEOPLE = { names: "surnames", glance: "at-a-glance", relative: "relatives", kin: "relatives" };
const LISTS = { sources: "sources", questions: "questions" };
const ONE = { image: "picture", source: "source", question: "question", document: "document", item: "item", log: "entry", notes: "note" };
const words = (x) => {
  try {
    return decodeURIComponent(x);
  } catch {
    return x;
  }
};
const personView = (p) => (p && !p.living ? [personPage(p).replace("p/", "person-").replace("/", ""), `#person/${p.person.id}`] : null);
export function viewPage(hash) {
  const [page = "", part, ...rest] = hash.replace(/^#/, "").split("?")[0].split("/").map(words);
  if (page === "person" || page === "line") return personView(P[+part]);
  if (["", "family", "branch"].includes(page)) return personView(P[+(rest[0] || part)]);
  if (page === "stories" && part) {
    const s = stories.find((x) => x.n === +part);
    return s && storyPage(s) ? [storyPage(s).replace("s/", "story-").replace("/", ""), `#stories/${s.n}`] : ["stories", "#stories"];
  }
  if (page === "places" && part === "in" && rest[0] && !/\+| \(state only\)$/.test(rest[0]) && slug(rest[0])) return [`place-${slug(rest[0])}`, `#places/in/${encodeURIComponent(rest[0])}`];
  if (page === "people" && PEOPLE[part]) return [PEOPLE[part], `#people/${part === "kin" ? "relative" : part}`];
  if (page === "records" && ONE[part] && rest.length) return [`${ONE[part]}-${slug(rest.join("/"))}`, `#records/${part}/${rest.map(encodeURIComponent).join("/")}`];
  if (page === "records" && LISTS[part]) return [LISTS[part], `#records/${part}`];
  return SECTIONS[page] ? [SECTIONS[page], `#${page}`] : null;
}

// Without anything a message app or an earlier visit has added after "?", and without the page the address stands on now.
const root = () => location.href.split(/[?#]/)[0].replace(/[^/]*$/, "");
const published = () => !!document.querySelector('meta[name="share-pages"]');
export const siteLink = () => root();
// The address of a view, as short as it can be: what the page opens by itself needs no “#”.
export const pageLink = (hash) => {
  const [name, own] = (published() && viewPage(hash)) || ["", ""];
  return root() + name + (hash === own ? "" : hash);
};
export const personLinkOut = (p) => pageLink(`#person/${p.person.id}`);
export const storyLinkOut = (s) => pageLink(`#stories/${s.n}`);
// The address bar holds what people copy, so it always stands on the page of what is on the screen.
export const heard = { hash: location.hash, page: location.pathname }; // what the page has been told about, for js/router.js
export function settleAddress() {
  const name = published() && (viewPage(location.hash)?.[0] || "");
  if (name !== false && location.pathname.split("/").at(-1) !== name) history.replaceState(history.state, "", (name || "./") + location.hash);
  Object.assign(heard, { hash: location.hash, page: location.pathname });
}
// A link inside the site is only “#stories/4”. While a finger rests on it or its menu is open, it is the whole address, for “Copy link”.
let whole = null;
const again = () => {
  whole?.link.setAttribute("href", whole.hash);
  whole = null;
};
const stretch = (e) => {
  again();
  const link = published() && (e.type === "contextmenu" || e.pointerType === "touch" || e.button === 2) && e.target.closest?.('a[href^="#"]');
  if (!link || link.closest("svg")) return;
  whole = { link, hash: link.getAttribute("href") };
  link.setAttribute("href", pageLink(whole.hash));
};
addEventListener("pointerdown", stretch);
addEventListener("contextmenu", stretch);
for (const type of ["pointerup", "click", "keydown"]) addEventListener(type, again, true);
addEventListener("pointercancel", () => setTimeout(again, 1000));
