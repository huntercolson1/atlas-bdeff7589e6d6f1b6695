// Births, marriages and deaths of this day, from dates the records give exactly. Nothing approximate, nobody living,
// and no death that the family may still be close to.
import { P, everyone, isStrong } from "./model.js";
import { curl } from "./names.js";

const MONTHS = "January February March April May June July August September October November December".split(" ");
const EXACT = /^(\d{1,2}) ([A-Z][a-z]{2})[a-z]* (\d{4})$/;
export function exactDay(text) {
  const [, day, month, year] = EXACT.exec(text || "") || [];
  const m = MONTHS.findIndex((x) => x.startsWith(month));
  return day && m >= 0 ? { day: +day, month: m, year: +year } : null;
}
// The nearest days ahead with something to remember: [{ person, text, year, away }], today first
export function daysAhead(now = new Date(), within = 0) {
  const start = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const found = [];
  for (const p of everyone) {
    if (p.living || p.id === 1 || !isStrong(p)) continue;
    for (const [word, e] of [["born", p.birth], ["died", p.death]]) {
      const d = exactDay(e.date);
      if (!d || (word === "died" && now.getFullYear() - d.year < 50)) continue;
      let next = Date.UTC(now.getFullYear(), d.month, d.day);
      if (next < start) next = Date.UTC(now.getFullYear() + 1, d.month, d.day);
      const away = Math.round((next - start) / 864e5);
      if (away <= within) found.push({ person: P[p.id], word, year: d.year, day: `${d.day} ${MONTHS[d.month]}`, away, text: `${curl(p.short)} was ${word} on this day in ${d.year}`.replace("was died", "died") });
    }
  }
  return found.sort((a, b) => a.away - b.away || a.person.id - b.person.id);
}
