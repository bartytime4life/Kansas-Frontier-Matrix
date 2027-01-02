// A trap trail, made by MEGALODON (docs/trap-trail.md). A link no visitor sees leads to a page that says "forbidden" and
// seems to give away a second address and a token. Going further is what raises an alert there.
// It only prints a record: it blocks nobody, slows nobody and sends nothing anywhere.
// This repository is public, so the whole trail comes from the KFM_TRAP_TRAIL secret. Without it, or with one that is
// broken, there is no link, no robots.txt line and no page. Never write a real trail into a file, a test or a log.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { isDeepStrictEqual } from 'node:util';
import { clientAddressHeader } from './client-address.mjs';

const SITE = 'kansasfrontiermatrix.com', MAX_SECRET = 8192, MAX_TOKEN = 4096, PER_MINUTE = 60;
const HASHES = { HS256: 'sha256', HS384: 'sha384', HS512: 'sha512' };
const PAGE = /^\/[a-z-]{2,24}-[a-z0-9]{10}\/$/;
const sign = (body, key, hash) => createHmac(hash, key).update(body).digest();
const same = (a, b) => a.length === b.length && timingSafeEqual(a, b);

function decode(part) {
  if (!/^[A-Za-z0-9_-]*$/.test(part) || part.length % 4 === 1) throw Error('not base64url');
  return Buffer.from(part, 'base64url');
}
/** 'replayed' (the token as the page gave it), 'forged' (changed, then signed with the weak key or not at all), or null for
 * anything else, such as another service's token. The same rules as MEGALODON's classify_token. */
export function classifyToken(sent, { token, key }) {
  if (typeof sent !== 'string' || !sent || sent.length > MAX_TOKEN) return null;
  if (same(Buffer.from(sent), Buffer.from(token))) return 'replayed';
  const parts = sent.split('.');
  if (parts.length !== 3) return null;
  let header, claims, signature, own;
  try {
    header = JSON.parse(decode(parts[0]));
    claims = JSON.parse(decode(parts[1]));
    signature = decode(parts[2]);
    own = JSON.parse(decode(token.split('.')[1]));
  } catch { return null; }
  if (!header || typeof header.alg !== 'string' || !claims || claims.jti !== own.jti) return null;
  if (header.alg.toLowerCase() === 'none') return signature.length ? null : 'forged';
  if (!Object.hasOwn(HASHES, header.alg)) return null;
  if (!same(sign(`${parts[0]}.${parts[1]}`, key, HASHES[header.alg]), signature)) return null;
  return isDeepStrictEqual(claims, own) ? 'replayed' : 'forged';
}

/** The trail in the secret, or null. The secret is MEGALODON's site.json as base64, on one line. Never throws. */
export function readTrail(env = process.env) {
  const secret = typeof env.KFM_TRAP_TRAIL === 'string' ? env.KFM_TRAP_TRAIL.trim() : '';
  if (!secret || secret.length > MAX_SECRET || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(secret)) return null;
  try {
    const { schema, site, trail, first, second, token, key } = JSON.parse(Buffer.from(secret, 'base64').toString('utf8'));
    // The name of the site is checked so that another site's trail is never used here.
    if (schema !== 'megalodon-trap-site-v1' || site !== SITE || typeof trail !== 'string' || !/^[a-z0-9]{20}$/.test(trail)) return null;
    if (![first, second].every(page => typeof page === 'string' && PAGE.test(page)) || first === second) return null;
    if (typeof key !== 'string' || !/^[\x21-\x7e]{1,64}$/.test(key)) return null;
    if (typeof token !== 'string' || token.length > 1024 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
    const [header, claims, signature] = token.split('.'), jti = JSON.parse(decode(claims)).jti;
    if (typeof jti !== 'string' || !jti || !same(sign(`${header}.${claims}`, key, 'sha256'), decode(signature))) return null;
    return { trail, first, second, token, key };
  } catch { return null; }
}
/** The one address that may be shown: in the hidden link and in robots.txt. Null while the trap is off. */
export const trapEntrance = (env = process.env) => readTrail(env)?.first ?? null;

const page = lines => Buffer.from(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>403 Forbidden</title>
</head>
<body>
<h1>403 Forbidden</h1>
${lines.map(line => `<p>${line}</p>`).join('\n')}
</body>
</html>
`);

// Only an address in the strict form of net.isIP is ever printed, so nothing a visitor sends can shape the line. The
// connecting address belongs to the host and is shared by many visitors, so without the edge's header none is named.
function addressOf(request, env) {
  const header = clientAddressHeader(env), value = header && request.headers?.[header];
  const address = typeof value === 'string' ? value.trim().replace(/^::ffff:(?=\d+\.)/i, '') : '';
  return isIP(address) && !address.includes('%') ? address : '0.0.0.0';
}

/** Answers the two trap addresses and returns true, or leaves the request alone. */
export function createTrap({ env = process.env, log = console.log, now = Date.now } = {}) {
  const trail = readTrail(env);
  if (!trail) {
    if (env.KFM_TRAP_TRAIL) log('KFM_TRAP_TRAIL is set but is not a whole trail for this site, so the trap is off.');
    return () => false;
  }
  const first = page(['This area is for staff.', `debug: moved to ${trail.second} (session accepted as Authorization: Bearer)`,
    `debug: session=${trail.token}`]);
  const second = page(['This session cannot open the console.', 'debug: role=viewer, need role=admin']);
  // A flood must not fill the log. Alerts have their own allowance, so opening the first page over and over cannot
  // crowd out the record of somebody who went on.
  let started = now();
  const written = { quiet: 0, alert: 0 };
  function record(request, stage) {
    const time = now();
    if (time - started >= 60_000 || time < started) { started = time; written.quiet = written.alert = 0; }
    const kind = stage === 'followed' || stage === 'forged' ? 'alert' : 'quiet';
    if (written[kind]++ >= PER_MINUTE) return;
    log('MEGALODON-TRAP ' + JSON.stringify({ v: 'megalodon-trap-v1', at: new Date(time).toISOString().slice(0, 19) + 'Z',
      ip: addressOf(request, env), trail: trail.trail, stage }));
  }
  return function trap(request, response) {
    const path = (request.url ?? '').split('?')[0], wanted = path.endsWith('/') ? path : path + '/';
    if (wanted !== trail.first && wanted !== trail.second) return false;
    record(request, wanted === trail.first ? 'opened' : 'followed');
    const sent = /^Bearer +(\S+)$/i.exec(String(request.headers?.authorization ?? '').slice(0, MAX_TOKEN + 64));
    const stage = sent && classifyToken(sent[1], trail);
    if (stage) record(request, stage);
    const body = wanted === trail.first ? first : second;
    response.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'Content-Length': body.length });
    response.end(request.method === 'HEAD' ? undefined : body);
    request.resume?.();
    return true;
  };
}
