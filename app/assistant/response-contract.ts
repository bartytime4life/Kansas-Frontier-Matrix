import type { InvestigationJob, InvestigationResult } from '../assistant-investigation';

// Consumer guards for the existing public AI wire format, not a release or evidence schema.
export const AI_RESPONSE_BYTES = 128 * 1024;
export type ChatStatus = { configured: boolean; online: boolean; ready: boolean; evidenceSearchAvailable?: boolean;
  requiresLogin?: false; reasonCode?: string };
export type ChatJob = Omit<InvestigationJob, 'result'> & { mode?: 'explore' | 'evidence'; result: (InvestigationResult & { followUpQuestion?: string }) | null };
export type JobAdmission = { id: string; deadline?: number };
export type JobCancellation = { cancelled: boolean };
export type AIResponse<Path extends string> = Path extends 'status' ? ChatStatus : Path extends 'jobs' ? JobAdmission
  : Path extends `jobs/${string}/cancel` ? JobCancellation : ChatJob;

const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, bytes: number) => typeof value === 'string' && value.length <= bytes
  && new TextEncoder().encode(value).byteLength <= bytes && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);
const code = (value: unknown) => typeof value === 'string' && /^[A-Z][A-Z0-9_]{1,100}$/.test(value);
const id = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const deadline = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 8.64e15;
const digest = (value: unknown): value is string => typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value);
const timestamp = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 19) === value.slice(0, 19);
const PUBLIC_ORIGINS = ['https://kansasfrontiermatrix.com', 'https://www.kansasfrontiermatrix.com'];
// The one source outside the KGS that a reply may link: the map behind the server's county seat list.
const COUNTY_SEATS_MAP = 'https://ksdata.ku.edu/ksdata/ksah/rankings/cntyseat.pdf';
// The website's own pages that a looked-up answer or a card of checked facts links: the county pages and tables, and the
// other public pages that Search leads to. tests/site-reply.test.mjs checks that every link of Search is among them.
const COUNTY_PAGE = /^\/(?:(?:counties(?:\/[a-z]+)?|records|datasets)(?:\?(?:by|set)=[a-zA-Z-]+)?(?:#[a-z0-9-]+)?|today(?:\?county=[a-z]+)?)$/;
const PUBLIC_PAGE = /^\/(?:(?:about|acquisition|civic|compare|county-family-tree|county-poster|data-library|earth-engine|explore|farm-season|field-lab|field-notes|history|journey|kansas|kansas-guess|kansas-through-time|labs|latest|light-table|my-places|observatory|older-map|privacy|sanborn|satellites|science|terrain)(?:\/[a-z0-9-]+)*)?(?:\?[\w.,=&-]+)?(?:#[a-z0-9-]+)?$/;
const sitePage = (value: unknown) => typeof value === 'string' && value.length <= 200
  && (COUNTY_PAGE.test(value) || PUBLIC_PAGE.test(value));
// Offices that have what this website does not. tests/site-reply.test.mjs checks that the list is the one Search links.
const OFFICES = ['datacentral.ksde.gov', 'eupdate.agronomy.ksu.edu', 'geokansas.ku.edu', 'kansasvoterinfo.gov', 'kcc.ks.gov', 'kgs.ku.edu', 'ksrevenue.gov', 'maps.kgs.ku.edu', 'msc.fema.gov', 'portal.kansas.gov', 'sos.ks.gov', 'websoilsurvey.nrcs.usda.gov', 'www.bls.gov', 'www.glorecords.blm.gov', 'www.kansashistory.gov', 'www.kha-net.org', 'www.kslegislature.gov', 'www.ksrevenue.gov', 'www.nass.usda.gov', 'www.npms.phmsa.dot.gov', 'www.rma.usda.gov'];
const officePage = (value: unknown) => {
  if (typeof value !== 'string' || value.length > 300 || !/^https:\/\/[\w./?=&#%-]+$/.test(value)) return false;
  try { const url = new URL(value); return OFFICES.includes(url.host) && !url.username && !url.password; } catch { return false; }
};
const REFERENCE_ROLES = ['SOURCE_CONTEXT', 'RELEASED_RECORD', 'SITE_PAGE', 'OFFICE_PAGE'];
// Looked up or fixed by the server, never written by the model.
const SUMMARY_REASONS = ['SOURCE_CONTEXT_ONLY', 'CHECKED_LIST_ONLY', 'SITE_ANSWER', 'SITE_NOTE'];
// Checked facts stand under a reply from the model, and also where that reply was held back.
const factsBelong = (source: Record<string, unknown>) => source.outcome === 'ABSTAIN'
  && (source.reasonCode === 'UNVERIFIED_AI_DISCUSSION' || String(source.reasonCode).startsWith('MODEL_'));
const isCard = (card: unknown) => object(card) && Boolean(card.title) && text(card.title, 240) && Boolean(card.label) && text(card.label, 240) && sitePage(card.url)
  && Array.isArray(card.rows) && card.rows.length > 0 && card.rows.length <= 12
  && card.rows.every(row => Array.isArray(row) && row.length === 2 && row.every(cell => Boolean(cell) && text(cell, 480)));
function referenceUrl(value: unknown, released: boolean, limit: number, origin: string) {
  if (!text(value, limit) || typeof value !== 'string' || /[\x00-\x20\x7f\\]/.test(value) || value.startsWith('//')) return false;
  try {
    const url = new URL(value, PUBLIC_ORIGINS[0]);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    return released ? (PUBLIC_ORIGINS.includes(url.origin) || url.origin === origin) && url.pathname === '/knowledge/record'
      : url.hostname === 'kgs.ku.edu' || url.hostname.endsWith('.kgs.ku.edu') || value === COUNTY_SEATS_MAP;
  } catch { return false; }
}

export class AIResponseError extends Error {
  readonly admissionId?: string;
  constructor(admissionId?: string) { super('AI_RESPONSE_INVALID'); this.admissionId = admissionId; }
}

/** Validate every consumed field and project away unrecognized response properties. */
export function validateAIResponse<Path extends string>(path: Path, value: unknown, origin = PUBLIC_ORIGINS[0]): AIResponse<Path> {
  const fail = (): never => { throw new AIResponseError(path === 'jobs' && object(value) && id(value.id) ? value.id : undefined); };
  if (!object(value)) return fail();
  if (path === 'status') {
    if (typeof value.configured !== 'boolean' || typeof value.online !== 'boolean' || typeof value.ready !== 'boolean'
      || value.ready && (!value.configured || !value.online) || value.online && !value.configured
      || value.evidenceSearchAvailable !== undefined && typeof value.evidenceSearchAvailable !== 'boolean'
      || value.requiresLogin !== undefined && value.requiresLogin !== false
      || value.reasonCode !== undefined && !code(value.reasonCode)) return fail();
    // A model or provider name from any server is dropped here, so the page cannot show it.
    return project(value, ['configured', 'online', 'ready', 'evidenceSearchAvailable', 'requiresLogin', 'reasonCode']) as AIResponse<Path>;
  }
  if (path === 'jobs') {
    if (!id(value.id) || value.deadline !== undefined && !deadline(value.deadline)) return fail();
    return project(value, ['id', 'deadline']) as AIResponse<Path>;
  }
  const route = /^jobs\/([A-Za-z0-9_-]{1,128})(\/cancel)?$/.exec(path);
  if (!route) return fail();
  if (route[2]) {
    if (typeof value.cancelled !== 'boolean') return fail();
    return { cancelled: value.cancelled } as AIResponse<Path>;
  }
  if (value.id !== route[1] || !['preparing', 'queued', 'running', 'completed', 'cancelled', 'expired'].includes(String(value.state))
    || typeof value.state !== 'string' || !deadline(value.deadline)
    || value.mode !== undefined && (typeof value.mode !== 'string' || !['explore', 'evidence'].includes(value.mode))
    || value.checkedAt !== undefined && !timestamp(value.checkedAt)) return fail();
  for (const key of ['sourceRevision', 'releaseId', 'contextReleaseId', 'evidenceReleaseId']) {
    if (value[key] !== undefined && value[key] !== null && !digest(value[key])) return fail();
  }
  if (value.pages !== undefined && (!Array.isArray(value.pages) || value.pages.length > 4
    || value.pages.some(row => !object(row) || !row.label || !text(row.label, 240) || !sitePage(row.url)))) return fail();
  const completed = value.state === 'completed';
  if (completed ? !object(value.result) : value.result !== null) return fail();
  let result: ChatJob['result'] = null;
  if (object(value.result)) {
    const source = value.result;
    if (!['ABSTAIN', 'DENY', 'ERROR'].includes(String(source.outcome)) || typeof source.outcome !== 'string' || !code(source.reasonCode)
      || source.answer !== undefined && source.answer !== null) return fail();
    for (const key of ['contextLimited', 'outputLimited', 'truncated']) if (source[key] !== undefined && typeof source[key] !== 'boolean') return fail();
    for (const [key, max] of [['interpretation', 16384], ['sourceSummary', 4096], ['followUpQuestion', 512]] as const) {
      if (source[key] !== undefined && source[key] !== null && !text(source[key], max)) return fail();
    }
    if (source.interpretation && (source.outcome !== 'ABSTAIN' || source.reasonCode !== 'UNVERIFIED_AI_DISCUSSION')
      || source.sourceSummary && (source.outcome !== 'ABSTAIN' || !SUMMARY_REASONS.includes(String(source.reasonCode)))) return fail();
    if (source.checkedFacts !== undefined && (!factsBelong(source) || !Array.isArray(source.checkedFacts) || source.checkedFacts.length > 16
      || !source.checkedFacts.every(isCard))) return fail();
    if (source.citations !== undefined && (!Array.isArray(source.citations) || source.citations.length > 4 || source.citations.some(ref =>
      !object(ref) || !text(ref.evidenceRef, 240) || !text(ref.title, 200) || !referenceUrl(ref.url, true, 24000, origin)))) return fail();
    const evidenceRelease = value.evidenceReleaseId === undefined ? value.releaseId : value.evidenceReleaseId;
    if (Array.isArray(source.citations) && source.citations.length && (source.outcome !== 'ABSTAIN' || source.reasonCode !== 'EVIDENCE_MODEL_UNQUALIFIED' || !digest(evidenceRelease))) return fail();
    result = { ...project(source, ['outcome', 'reasonCode', 'contextLimited', 'outputLimited', 'truncated']),
      answer: null, interpretation: source.interpretation ?? null,
      ...(typeof source.followUpQuestion === 'string' ? { followUpQuestion: source.followUpQuestion } : {}),
      ...(typeof source.sourceSummary === 'string' ? { sourceSummary: source.sourceSummary } : {}),
      ...(Array.isArray(source.citations) ? { citations: source.citations.map(ref => project(ref, ['evidenceRef', 'title', 'url'])) } : {}),
      ...(Array.isArray(source.checkedFacts) ? { checkedFacts: source.checkedFacts.map(card => project(card, ['title', 'url', 'label', 'rows'])) } : {}),
    } as ChatJob['result'];
  }
  let context: ChatJob['context'] = value.context === null ? null : undefined;
  if (value.context !== undefined && value.context !== null) {
    const source = value.context;
    if (!object(source) || !text(source.label, 240) || !text(source.boundary, 240)
      || source.references !== undefined && (!Array.isArray(source.references) || source.references.length > 4 || source.references.some(ref =>
        !object(ref) || !text(ref.label, 240) || typeof ref.role !== 'string' || !REFERENCE_ROLES.includes(ref.role)
        || !(ref.role === 'SITE_PAGE' ? sitePage(ref.url) : ref.role === 'OFFICE_PAGE' ? officePage(ref.url) : referenceUrl(ref.url, ref.role === 'RELEASED_RECORD', 1500, origin))))) return fail();
    const contextRelease = value.contextReleaseId === undefined ? value.releaseId : value.contextReleaseId;
    if (completed && result?.outcome === 'ABSTAIN' && Array.isArray(source.references) && source.references.some(ref => ref.role === 'RELEASED_RECORD') && !digest(contextRelease)) return fail();
    context = { ...project(source, ['label', 'boundary']), ...(Array.isArray(source.references) ? { references: source.references.map(ref => project(ref, ['label', 'url', 'role'])) } : {}) } as ChatJob['context'];
  }
  return { ...project(value, ['id', 'state', 'mode', 'deadline', 'checkedAt', 'sourceRevision', 'releaseId', 'contextReleaseId', 'evidenceReleaseId']),
    result, ...(Array.isArray(value.pages) ? { pages: value.pages.map(row => project(row, ['label', 'url'])) } : {}), ...(context !== undefined ? { context } : {}) } as AIResponse<Path>;
}

function project(value: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  return Object.fromEntries(keys.filter(key => value[key] !== undefined).map(key => [key, value[key]]));
}
