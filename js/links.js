// Links that are made to be sent. A person and a story have a small page of their own, with a name, a line of text and a
// picture, because a message app only sees the part of an address before “#”. tools/share.mjs writes those pages when the site
// is published; until then the plain address is used. The living have none, and neither has a story that is called after them.
import { everyone } from "./model.js";
import { plain } from "./names.js";

export const slug = (text) => plain(text).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const personPage = (p) => (p.living ? "" : `p/${slug(p.short)}-${p.person.id}/`);
// The first names of the living people in a story: it often calls them by nothing else.
export const livingIn = (s) => everyone.filter((p) => p.living && p.person.ids.some((id) => (s.people || []).includes(id))).map((p) => p.short.split(" ")[0]);
const says = (text, name) => plain(text).split(/[^\p{L}]+/u).includes(plain(name));
export const storyPage = (s) => (livingIn(s).some((name) => says(s.title, name)) ? "" : `s/${slug(s.title).split("-").slice(0, 6).join("-")}-${s.n}/`);

// Without anything a message app or an earlier visit has added after "?".
const root = () => location.href.split(/[?#]/)[0].replace(/index\.html$/, "");
const published = () => !!document.querySelector('meta[name="share-pages"]');
export const siteLink = () => root();
export const pageLink = (hash) => root() + hash;
export const personLinkOut = (p) => root() + ((published() && personPage(p)) || `#person/${p.person.id}`);
export const storyLinkOut = (s) => root() + ((published() && storyPage(s)) || `#stories/${s.n}`);
