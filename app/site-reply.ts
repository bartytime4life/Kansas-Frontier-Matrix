// One set of answers for Search and the chat: what this website's own records say to a question, without the AI.
//
// 1. A question that the county tables settle is answered from them (server/kansas-county-chat.mjs). For a town they are asked
//    about its county, when that is all that the site has figures for.
// 2. Then the same answer that Search puts first, when it is to what was asked (app/site-question.ts).
// 3. Otherwise the AI is asked, and the closest pages are shown while it works.
import { countyReply } from "../server/kansas-county-chat.mjs";
import { MOST_TYPED, readSearch, siteSearch, type SearchAnswer, type SiteSearch } from "./site-search";

export type ReplyLink = { label: string; url: string; role: "SITE_PAGE" | "OFFICE_PAGE" };
export type SiteReply = { answer: { /** True when the county tables have no such list and this answer names the county that leads. */ leads: boolean; text: string; label: string; references: ReplyLink[] } | null; pages: { label: string; url: string }[] };

const MOST_LINKS = 4;
const QUESTION = /^(?:how|what|which|who|when|where|is|are|was|were|does|do|did|has|have|rank|compare)\b|\?\s*$/i;
/** These ask for an explanation, an opinion or something written. No record holds one. */
const FOR_THE_AI = /\b(?:why|how come|how (?:do|does|did|can|could|should|would) (?:i|we|you|a|an|the|people|farmers|it)|explain|describe|tell me (?:about|more)|difference|compare|cause[sd]?|because|think|opinion|favou?rite|important|interesting|write|poem|summari[sz]e|imagine|pretend|if)\b/i;
/** Advice and forecasts, unless the answer is that this website does not have them. */
const ADVICE = /\b(?:should|could|would|best|better|predict|will(?! my well\b))\b/i;
/** "And in 2012?" and "what about that one?" lean on the question before, which Search does not know. */
const LEANS = /^(?:and|also|but|so|then|ok|okay|yes|no|what about|how about)\b|\b(?:it|its|that|those|these|they|them|their|there|this (?!county\b|week\b|year\b)\w+|same|instead)\b/i;
/** "Is there" and, at the start of a talk, "how smoky is it" lean on nothing. */
const plain = (question: string, follows: boolean) => question.replace(/\b(?:is|are|was|were|has|have|had) there\b|\bthere (?:is|are|was|were|been)\b/gi, "").replace(follows ? /^$/ : /\b(?:is|was|does|did) it\b/gi, "").trim();
const HERE = /\b(?:(in|of|near|around|for) )?(?:this county|here)\b/gi;

const outside = (href: string) => href.startsWith("https://");
const link = (href: string, label: string): ReplyLink => ({ label, url: href, role: outside(href) ? "OFFICE_PAGE" : "SITE_PAGE" });
const sentence = (text: string) => /[.!?]$/.test(text) ? text : `${text}.`;
/** The words of an answer in the order of the card on the Search page: what it is, the figure with its date, more, the source. */
export const inWords = ({ title, lead, unit, text, source }: SearchAnswer) =>
  [`### ${title}`, lead && unit && /^[a-z]/.test(unit) ? sentence(`${lead} ${unit}`) : [lead, unit].filter((part): part is string => Boolean(part)).map(sentence).join(" "), text, source ? sentence(`Source: ${source}`) : ""].filter(Boolean).join("\n\n");

/** "Read the story" says too little away from its card: "The Dust Bowl: read the story". */
const named = (title: string, label: string) => label.toLowerCase().includes(title.toLowerCase().replace(/^(?:the|open) /, "")) || /^(?:Open|How) /.test(label) ? label : `${title}: ${label[0].toLowerCase()}${label.slice(1)}`;

type TableReply = { reason: string; text: string; context: { label: string; references?: readonly { label: string; url: string }[] } } | null;
/** "Who has the most cattle" and "who leads in wheat" ask which county does. */
const WHO = /^who(?= (?:(?:has|have|had|gets?|got|grows?|grew|raises?|raised|harvests?|harvested|produces?|produced) the (?:most|least|fewest)|leads?|led) )/i;
/** What the county tables say to a question that names no county: "who has the most cattle", and "how much rain does Hays get", which is looked up for
 *  Ellis County. Not for people in a town, which has a count of its own, and not when the whole question was read. */
function tableToo(typed: string, { whole }: SiteSearch): NonNullable<TableReply> | null {
  const { places: [place, ...others], subject } = readSearch(typed); if (whole) return null;
  if (!place && WHO.test(typed)) { const found = countyReply(typed.replace(WHO, "Which county")) as TableReply; return found?.reason === "CHECKED_LIST_ONLY" ? found : null; }
  if (place?.kind !== "town" || others.some(({ county }) => county !== place.county) || !subject || subject.section === "county-population") return null;
  const name = new RegExp(`\\b${place.name.split(/[^A-Za-z0-9]+/).filter(Boolean).map(word => /^(?:St|Saint)$/.test(word) ? "(?:St|Saint)" : word).join("[^A-Za-z0-9]+")}\\b(?! county)`, "i"), { county } = place;
  const found = name.test(typed) ? countyReply(typed.replace(name, county.name)) as TableReply : null; if (found?.reason !== "CHECKED_LIST_ONLY") return null;
  // "The nearest answer" is for the whole state, which a question about one town did not ask for.
  const parts = found.text.split("\n\n"), at = parts.findIndex(part => part.includes(county.name)); if (at < 0 || found.text.includes("it will not guess")) return null;
  return { ...found, text: [...parts.slice(0, at + 1), `${place.name} is in ${county.name}, and this is for the whole county.`, ...parts.slice(at + 1)].join("\n\n") };
}

/** What the chat says from this website's own records, and the pages to show while the AI works on anything else. */
export function siteReply(question: string, { county = null, follows = false }: { county?: string | null; follows?: boolean } = {}): SiteReply {
  const asked = county ? question.replace(HERE, (_, before) => `${before ?? "in"} ${county} County`) : question, typed = asked.trim(), leans = LEANS.test(plain(typed, follows));
  if (typed.length > MOST_TYPED) return { answer: null, pages: [] };
  const search = siteSearch(typed), { answer, sure, pages } = search, links = answer ? answer.links.map(({ href, label }) => link(href, label)) : [];
  const table = leans || FOR_THE_AI.test(typed) || ADVICE.test(typed) ? null : tableToo(typed, search); if (table) return { answer: { leads: false, text: table.text, label: table.context.label, references: (table.context.references ?? []).map(({ url, label }) => link(url, label)).slice(0, MOST_LINKS) }, pages: [] };
  // A record that shares a word with the question is no page about it, and neither is a town that an everyday word may have named.
  const near = answer?.kind === "record" && !sure && !typed.toLowerCase().includes(answer.title.toLowerCase().split(" ").slice(0, 2).join(" ")) || answer?.kind === "place" && !readSearch(typed).places.length ? [] : links;
  const closest = [...near.filter(({ role }) => role === "SITE_PAGE").map(row => ({ ...row, label: named(answer!.title, row.label) })), ...pages.map(page => link(page.href, page.title))].filter((row, at, all) => all.findIndex(other => other.url === row.url) === at).slice(0, MOST_LINKS).map(({ label, url }) => ({ label, url }));
  // "Why are the wells dropping?" still has the map of the wells.
  if (!closest.length && !leans) {
    const { subject, places: [place] } = readSearch(typed), about = subject ? siteSearch(`${subject.words.split(" ")[0]} ${place?.name ?? ""}`).answer : null;
    closest.push(...(about?.links ?? []).filter(({ href }) => !outside(href)).slice(0, MOST_LINKS).map(({ href, label }) => ({ label: named(about!.title, label), url: href })));
  }
  if (!answer || !sure || FOR_THE_AI.test(typed) || ADVICE.test(typed) && answer.kind !== "elsewhere" || leans || follows && answer.kind === "place") return { answer: null, pages: leans ? [] : closest };
  return { answer: { leads: answer.kind === "figure" && /\bmost\b/i.test(typed) && (/ (?:has|had) the most\b/.test(answer.text) || answer.title.startsWith("The county with the most ")), text: inWords(answer), label: answer.title, references: links.slice(0, MOST_LINKS) }, pages: [] };
}

/** The answer that the chat would give from the county tables, as a card for the Search page, or null. */
export function tableAnswer(typed: string, search?: SiteSearch): SearchAnswer | null {
  if (!QUESTION.test(typed.trim())) return null;
  const reply = countyReply(typed) as TableReply, found = reply?.reason === "CHECKED_LIST_ONLY" ? reply : reply ? null : tableToo(typed, search ?? siteSearch(typed));
  if (!found) return null;
  const [first, ...rest] = found.text.split("\n").map(line => line.replace(/^- /, "").trim()).filter(Boolean), short = first.length <= 170;
  return { kind: "figure", title: short ? first : found.context.label, lead: null, unit: null, text: (short ? rest : [first, ...rest]).join("\n"), source: null, links: (found.context.references ?? []).map(({ url, label }) => ({ href: url, label })) };
}
