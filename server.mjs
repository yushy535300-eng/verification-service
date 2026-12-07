import { docsMarkdown } from './docs.mjs';
import { page } from './pages.mjs';
import { accountRoute, apiClient, completeVerification, defaultPrice, keyAllowsIp, markKeyUsed } from './accounts.mjs';
import { createServer } from 'node:http';
import { randomBytes, randomInt, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';

const ttl = Number(process.env.CHALLENGE_TTL_MS ?? 300000);
const port = Number(process.env.PORT ?? 3000);
const secret = process.env.TURNSTILE_SECRET;
const sitekey = process.env.TURNSTILE_SITEKEY;
const hostname = process.env.TURNSTILE_HOSTNAME;
if (!Number.isSafeInteger(ttl) || ttl < 1 || ttl > 300000) throw new Error('Invalid CHALLENGE_TTL_MS');
if ([secret, sitekey, hostname].some(Boolean) && ![secret, sitekey, hostname].every(Boolean)) {
  throw new Error('Configure all three TURNSTILE settings');
}

const files = new Map([
  ['/sdk/verify-embed.js', ['application/javascript; charset=utf-8', 'verify-embed.js']],
  ['/account.js', ['application/javascript; charset=utf-8', 'account.js']],
  ['/docs.js', ['application/javascript; charset=utf-8', 'docs.js']],
  ['/app.js', ['application/javascript; charset=utf-8', 'app.js']],
  ['/style.css', ['text/css; charset=utf-8', 'style.css']]
].map(([url, [mime, filename]]) => [url, [mime, readFileSync(new URL(filename, import.meta.url))]]));
const modes = new Set(['none', 'adaptive', 'turnstile', 'image']);
const sessions = new Map();
const attempts = new Map();
const integrationTickets = new Map();
const limits = new Map();
const partnerRisk = new Map();
const cutoff = 60000;
const rateLimit = 40;
const digest = value => createHash('sha256').update(value).digest();

function allowed(ip, now) {
  let window = limits.get(ip);
  if (!window || window.until <= now) {
    if (limits.size >= 10000 && !limits.has(ip)) return false;
    window = { until: now + cutoff, count: 0 };
    limits.set(ip, window);
  }
  return ++window.count <= rateLimit;
}

function captcha() {
  const digits = Array.from({ length: 6 }, () => randomInt(10));
  const patterns = ['012345','12','01643','01623','5612','05623','056432','012','0123456','015623'];
  const lines = ['0 0 18 0','18 0 18 14','18 14 18 28','0 28 18 28','0 14 0 28','0 0 0 14','0 14 18 14'];
  const strokes = digits.map((digit, i) => {
    const paths = [...patterns[digit]].map(segment => {
      const [x1,y1,x2,y2] = lines[segment].split(' ');
      return '<path d="M'+x1+' '+y1+'L'+x2+' '+y2+'"/>';
    }).join('');
    return '<g transform="translate('+(20+i*35)+' '+randomInt(16,23)+') rotate('+randomInt(-12,13)+' 9 14)">'+paths+'</g>';
  }).join('');
  const noise = Array.from({length:42}, () => '<circle cx="'+randomInt(240)+'" cy="'+randomInt(68)+'" r="1"/>').join('');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="68"><rect width="240" height="68" rx="8" fill="#eee9ff"/><g fill="#aa99ce">'+noise+'</g><g stroke="#30214b" stroke-width="4" stroke-linecap="round">'+strokes+'</g></svg>';
  return { svg, answer: digest(digits.join('')) };
}

async function verifyTurnstile(token) {
  if (typeof token !== 'string' || !token || token.length > 2048) return [422, 'invalid_token'];
  try {
    const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(5000)
    });
    if (!result.ok) return [503, 'provider_unavailable'];
    const data = await result.json();
    if (data['error-codes']?.some(code => ['internal-error', 'invalid-input-secret', 'missing-input-secret'].includes(code))) {
      return [503, 'provider_unavailable'];
    }
    return data.success && data.hostname === hostname && data.action === 'verify'
      ? [200, 'verified'] : [422, 'verification_failed'];
  } catch {
    return [503, 'provider_unavailable'];
  }
}

async function body(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 8192) return null;
    chunks.push(chunk);
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function partnerOrigin(raw) {
  if (typeof raw !== 'string' || raw.length > 256) return null;
  try {
    const url = new URL(raw);
    const local = url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname);
    return (url.protocol === 'https:' || local) && url.origin === raw ? url.origin : null;
  } catch { return null; }
}

const server = createServer(async (req, res) => {
  const start = Date.now();
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  const frameOrigin = path === '/embed' ? partnerOrigin(url.searchParams.get('parent')) : null;
  const framePolicy = frameOrigin ?? "'none'";
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; img-src 'self' data:; frame-ancestors "+framePolicy+"; base-uri 'none'");
  const send = (status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  };
  if (req.method === 'GET' && path === '/dashboard/admin') {
    res.writeHead(302,{Location:'/admin'});
    return res.end();
  }
  if (req.method === 'GET' && path === '/health') return send(200, { ok:true });
  if (req.method === 'GET' && path === '/embed' && !frameOrigin) return send(400,{reason:'invalid_parent_origin'});
  if (req.method === 'GET' && path === '/docs/download.md') {
    res.writeHead(200, {'Content-Type':'text/markdown; charset=utf-8','Content-Disposition':'attachment; filename="verification-integration.md"'});
    return res.end(docsMarkdown());
  }
  const html = req.method === 'GET' ? page(path, path === '/pricing' ? defaultPrice() : 0) : null;
  if (html) {
    if (path === '/demo') {
      const id = randomBytes(24).toString('hex');
      res.setHeader('Set-Cookie', 'verify_session='+id+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=1800'+(process.env.SECURE_COOKIE === '1' ? '; Secure' : ''));
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  if (req.method === 'GET' && files.has(path)) {
    const [mime, data] = files.get(path);
    res.writeHead(200, { 'Content-Type': mime });
    return res.end(data);
  }
  if (path === '/api/account' || path.startsWith('/api/account/')) {
    if (!allowed(req.socket.remoteAddress, start)) return send(429,{reason:'rate_limited'});
    try { return await accountRoute(req,res,path,send,body); }
    catch { return send(503,{reason:'account_service_unavailable'}); }
  }
  if (req.method === 'POST' && ['/v1/verify/session', '/v1/verify/result'].includes(path)) {
    if (!allowed(req.socket.remoteAddress, start)) return send(429, { reason: 'rate_limited' });
    const client = apiClient(req);
    if (!client) return send(401, { reason: 'invalid_api_key' });
    if (!client.active) return send(403,{reason:'account_not_enabled'});
    if (!keyAllowsIp(client.ips,req.socket.remoteAddress)) return send(403, { reason: 'source_not_allowed' });
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) return send(415, { reason: 'json_required' });
    let input;
    try { input = await body(req); } catch { return send(400, { reason: 'bad_request' }); }
    if (!input) return send(400, { reason: 'bad_request' });
    markKeyUsed(client.key_id);
    if (path.endsWith('/session')) {
      if (typeof input.player !== 'string' || !input.player.trim() || input.player.length > 128) return send(400, { reason: 'bad_request' });
      const origin = input.origin === undefined ? null : partnerOrigin(input.origin);
      if (input.origin !== undefined && !origin) return send(400,{reason:'invalid_parent_origin'});
      if (client.mode === 'turnstile' && !sitekey) return send(503, { reason: 'turnstile_not_configured' });
      if (integrationTickets.size >= 20000) return send(503, { reason: 'server_busy' });
      const ticket = randomBytes(32).toString('base64url');
      integrationTickets.set(digest(ticket).toString('hex'), { player:input.player, expires:start+ttl, mode:client.mode, origin, account:client.account, cents:client.mode === 'none' ? 0 : client.price });
      return send(201, { ok:true, session:ticket, expiresIn:Math.ceil(ttl/1000), scope:'verify', path:'/demo#session='+ticket });
    }
    const ticket = typeof input.session === 'string' && integrationTickets.get(digest(input.session).toString('hex'));
    if (!ticket || ticket.player !== input.player || ticket.account !== client.account) return send(404, { reason:'challenge_not_found' });
    if (ticket.expires+300000 <= start) return send(410, { reason:'challenge_expired' });
    if (!ticket.result) return send(ticket.expires <= start ? 410 : 202, { reason:ticket.expires <= start ? 'challenge_expired' : 'pending' });
    return send(200, { player:ticket.player, ...ticket.result });
  }
  const cookieId = req.headers.cookie?.match(/(?:^|;\s*)verify_session=([a-f0-9]{48})(?:;|$)/)?.[1];
  if (!allowed(req.socket.remoteAddress, start)) return send(429, { reason: 'rate_limited' });
  const historyRequest = req.method === 'GET' && path === '/api/history';
  const mutation = req.method === 'POST' && ['/api/challenges','/api/verify'].includes(path);
  if (!historyRequest && !mutation) return send(404,{reason:'not_found'});
  let input = {};
  if (mutation) {
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) return send(415,{reason:'json_required'});
    try { input = await body(req); } catch { return send(400,{reason:'bad_request'}); }
    if (!input) return send(400,{reason:'bad_request'});
  }
  let id = cookieId;
  if (input.embedOrigin !== undefined) {
    const embedOrigin = partnerOrigin(input.embedOrigin);
    const key = typeof input.ticket === 'string' && digest(input.ticket).toString('hex');
    const ticket = key && integrationTickets.get(key);
    if (!embedOrigin || !ticket || ticket.origin !== embedOrigin || ticket.expires <= start) {
      return send(403,{reason:'challenge_unavailable'});
    }
    id = 'embed:'+key;
  }
  if (!id) return send(401,{reason:'session_required'});
  let session = sessions.get(id);
  if (!session) {
    if (sessions.size >= 10000) return send(503,{reason:'server_busy'});
    session = { history:[], recent:[], expires:start+1800000 };
    sessions.set(id,session);
  }
  if (session.expires <= start) return send(401,{reason:'session_required'});
  if (historyRequest) return send(200,{history:session.history,turnstile:Boolean(sitekey)});

  if (path === '/api/challenges') {
    const key = typeof input.ticket === 'string' ? digest(input.ticket).toString('hex') : null;
    const ticket = key && integrationTickets.get(key);
    if (key && (!ticket || ticket.expires <= start || (ticket.owner && ticket.owner !== id) || ticket.started)) {
      return send(403, { reason:'challenge_unavailable' });
    }
    if (ticket?.origin && !input.embedOrigin) return send(403,{reason:'embed_required'});
    if (ticket) input.mode = ticket.mode;
    if (!modes.has(input.mode)) return send(400, { reason: 'unknown_mode' });
    if (input.mode === 'turnstile' && !sitekey) return send(503, { reason: 'turnstile_not_configured' });
    if (attempts.size >= 20000) return send(503, { reason: 'server_busy' });
    const requestId = randomUUID();
    const now = Date.now();
    session.recent = session.recent.filter(time => time > now-cutoff);
    session.recent.push(now);
    let needsChallenge = session.recent.length >= 3;
    if (ticket && input.mode === 'adaptive') {
      const riskKey = JSON.stringify([ticket.account,ticket.player]);
      let risk = partnerRisk.get(riskKey);
      if (!risk || risk.until <= now) {
        if (!risk && partnerRisk.size >= 20000) return send(503,{reason:'server_busy'});
        risk = { until:now+cutoff, count:0 };
        partnerRisk.set(riskKey,risk);
      }
      needsChallenge = ++risk.count >= 3;
    }
    const challenge = input.mode === 'image' || (input.mode === 'adaptive' && needsChallenge) ? captcha() : null;
    const type = challenge ? 'image' : input.mode === 'turnstile' ? 'turnstile' : 'none';
    if (session.current && attempts.get(session.current)?.state === 'open') attempts.get(session.current).state = 'replaced';
    session.current = requestId;
    const expires = ticket ? ticket.expires : now+ttl;
    if (ticket) ticket.owner = id;
    attempts.set(requestId, { owner:id, mode:input.mode, type, expires, state:'open', answer:challenge?.answer, ticket });
    return send(201, { requestId, type, expires, image:challenge?.svg ? 'data:image/svg+xml;base64,'+Buffer.from(challenge.svg).toString('base64') : undefined, sitekey:type === 'turnstile' ? sitekey : undefined });
  }

  const attempt = attempts.get(input.requestId);
  if (!attempt || attempt.owner !== id) return send(404, { reason: 'challenge_not_found' });
  if (attempt.state !== 'open') return send(409, { reason: 'challenge_already_used' });
  // Reserve synchronously before any provider call so concurrent requests cannot reuse it.
  attempt.state = 'used';
  if (attempt.ticket) attempt.ticket.started = true;
  const [status, reason] = attempt.expires <= Date.now() ? [410, 'challenge_expired']
    : attempt.type === 'image' ? (
      typeof input.answer === 'string' && timingSafeEqual(attempt.answer, digest(input.answer.trim()))
        ? [200, 'verified'] : [422, 'wrong_answer']
    ) : attempt.type === 'turnstile' ? await verifyTurnstile(input.token) : [200, 'allowed'];
  const record = { requestId:input.requestId, mode:attempt.mode, reason, status, ms:Date.now()-start, time:new Date().toISOString() };
  if (attempt.ticket) {
    try { completeVerification(attempt.ticket.account,attempt.ticket.cents,record); }
    catch {
      record.status = 503;
      record.reason = 'billing_unavailable';
    }
    attempt.ticket.result = { ok:record.status === 200, ...record };
  }
  session.history.unshift(record);
  session.history.length = Math.min(session.history.length, 30);
  return send(record.status, { ok:record.status === 200, ...record });
});
server.requestTimeout = 10000;
setInterval(() => {
  const now = Date.now();
  for (const [id, item] of sessions) if (item.expires <= now) sessions.delete(id);
  for (const [id, item] of integrationTickets) if (item.expires + 300000 <= now) integrationTickets.delete(id);
  for (const [id, item] of attempts) if (item.expires + 300000 <= now) attempts.delete(id);
  for (const [id, item] of partnerRisk) if (item.until <= now) partnerRisk.delete(id);
  for (const [id, item] of limits) if (item.until <= now) limits.delete(id);
}, 30000).unref();
server.listen(port, process.env.HOST ?? '127.0.0.1', () => console.log('Verification Studio listening on port', server.address().port));
