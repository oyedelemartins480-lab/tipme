import { MIN_NAIRA, MAX_NAIRA, MAX_PLATFORM_TIP_NAIRA, DEFAULT_AMOUNTS, ACCENTS, checkHandle, paystackFee, grossUp, naira, emailOk } from '../public/assets/shared.js';

interface Env {
  DB: D1Database; ASSETS?: Fetcher; STATIC_BASE?: string; APP_NAME: string; SESSION_SECRET: string;
  GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string; DEV_LOGIN?: string; ADMIN_EMAILS?: string;
  PAYSTACK_SECRET_KEY?: string; PAYSTACK_BASE?: string; RESEND_API_KEY?: string; MAIL_FROM?: string;
}

const enc = new TextEncoder();
const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const err = (status: number, message: string) => json({ error: message }, status);
const DAY = 86400;
const nowSec = () => Math.floor(Date.now() / 1000);
const rid = (n = 16) => { const b = crypto.getRandomValues(new Uint8Array(n)); return Array.from(b, (x) => (x % 36).toString(36)).join(''); };
const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const clip = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u200e\u200f\u202a-\u202e]/g, '').trim().slice(0, n);

/* ---------- Crypto: HMAC-signed session cookie ---------- */
async function hmacBytes(secret: string, data: string, hash: 'SHA-256' | 'SHA-512') {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
const b64u = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (u: Uint8Array) => Array.from(u, (x) => x.toString(16).padStart(2, '0')).join('');
const hmac = async (secret: string, data: string) => b64u(await hmacBytes(secret, data, 'SHA-256'));
const safeEq = (a: string, b: string) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const cookies = (req: Request) => Object.fromEntries((req.headers.get('cookie') || '').split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))]; }));
const isLocal = (url: URL) => url.hostname === 'localhost' || url.hostname === '127.0.0.1';
const setCookie = (url: URL, name: string, value: string, maxAge: number) => `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isLocal(url) ? '' : '; Secure'}`;
const sign = async (env: Env, payload: string) => `${payload}.${await hmac(env.SESSION_SECRET, payload)}`;
async function unsign(env: Env, token: string | undefined) {
  if (!token) return null; const i = token.lastIndexOf('.'); if (i < 0) return null;
  const payload = token.slice(0, i); return safeEq(await hmac(env.SESSION_SECRET, payload), token.slice(i + 1)) ? payload : null;
}
type User = { id: string; email: string; name: string };
async function getUser(req: Request, env: Env) {
  const p = await unsign(env, cookies(req).tm_session); if (!p) return null;
  const [uid, exp] = p.split('.'); if (!uid || +exp < nowSec()) return null;
  return env.DB.prepare('SELECT id, email, name FROM users WHERE id = ?').bind(uid).first<User>();
}
const startSession = async (env: Env, url: URL, uid: string) => setCookie(url, 'tm_session', await sign(env, `${uid}.${nowSec() + 30 * DAY}`), 30 * DAY);

/* ---------- Rate limit (per isolate, best effort) ---------- */
const hits = new Map<string, { n: number; t: number }>();
function limited(key: string, max: number, windowSec = 60) {
  const now = Date.now(); const h = hits.get(key);
  if (!h || now - h.t > windowSec * 1000) { hits.set(key, { n: 1, t: now }); if (hits.size > 5000) hits.clear(); return false; }
  return ++h.n > max;
}
const ip = (req: Request) => req.headers.get('cf-connecting-ip') || 'local';

/* ---------- Paystack ---------- */
async function paystack(env: Env, method: string, path: string, body?: unknown): Promise<any> {
  if (!env.PAYSTACK_SECRET_KEY) throw new PayErr('Payments are not set up yet', 503);
  const r = await fetch((env.PAYSTACK_BASE || 'https://api.paystack.co') + path, {
    method, headers: { authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const j: any = await r.json().catch(() => null);
  if (!r.ok || !j?.status) { console.error('paystack', method, path, r.status, j?.message); throw new PayErr(j?.message || 'Paystack request failed', r.status >= 500 ? 502 : 400); }
  return j.data;
}
class PayErr extends Error { constructor(m: string, public code: number) { super(m); } }

let bankCache: { at: number; banks: { name: string; code: string }[] } | null = null;
async function banks(env: Env) {
  if (bankCache && Date.now() - bankCache.at < 6 * 3600 * 1000) return bankCache.banks;
  const all: any[] = []; let next = '';
  for (let i = 0; i < 6; i++) {
    const r = await fetch((env.PAYSTACK_BASE || 'https://api.paystack.co') + `/bank?country=nigeria&perPage=100&use_cursor=true${next ? '&next=' + encodeURIComponent(next) : ''}`, { headers: { authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}` } });
    const j: any = await r.json().catch(() => null); if (!r.ok || !j?.status) throw new PayErr('Could not load banks', 502);
    all.push(...j.data); next = j.meta?.next || ''; if (!next) break;
  }
  const list = all.filter((b) => b.active !== false && !b.is_deleted && b.code && b.name).map((b) => ({ name: String(b.name), code: String(b.code) }));
  const seen = new Set<string>(); const out = list.filter((b) => !seen.has(b.code) && seen.add(b.code)).sort((a, b) => a.name.localeCompare(b.name));
  bankCache = { at: Date.now(), banks: out }; return out;
}

/* ---------- Email (optional, Resend) ---------- */
async function sendMail(env: Env, to: string, subject: string, html: string) {
  if (!env.RESEND_API_KEY || !to) return;
  try {
    await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM || 'Tip Me <onboarding@resend.dev>', to: [to], subject, html }) });
  } catch (e) { console.error('mail', e); }
}

/* ---------- Static files (ASSETS binding, or STATIC_BASE for GitHub-backed deploys) ---------- */
const MIME: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', json: 'application/json', png: 'image/png', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8', ico: 'image/x-icon' };
async function staticFile(req: Request, env: Env): Promise<Response> {
  if (env.ASSETS) return env.ASSETS.fetch(req);
  const url = new URL(req.url); let p = url.pathname;
  if (!env.STATIC_BASE || p.includes('..') || p.includes('//')) return notFound();
  if (p.endsWith('/')) p += 'index.html';
  else if (!/\.[a-z0-9]+$/i.test(p)) return Response.redirect(`${url.origin}${p}/${url.search}`, 301);
  const type = MIME[p.split('.').pop()!.toLowerCase()]; if (!type) return notFound();
  const r = await fetch(env.STATIC_BASE + p, { cf: { cacheTtl: 60, cacheEverything: true } } as RequestInit);
  if (!r.ok) return notFound();
  const h: Record<string, string> = { 'content-type': type, 'cache-control': 'public, max-age=60', 'x-content-type-options': 'nosniff' };
  if (p === '/embed.js') h['access-control-allow-origin'] = '*';
  return new Response(r.body, { headers: h });
}

/* ---------- Public tip page ---------- */
const BASE_CSP = (embed: boolean) => `default-src 'self'; script-src 'self' https://js.paystack.co; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self' https://*.paystack.co https://*.paystack.com; frame-src https://*.paystack.co https://*.paystack.com; base-uri 'none'; form-action 'self'; frame-ancestors ${embed ? '*' : "'none'"}`;
function tipPage(p: any, origin: string, embed: boolean) {
  const safe = JSON.stringify({ handle: p.handle, display_name: p.display_name, bio: p.bio, avatar_url: p.avatar_url, accent: p.accent, amounts: JSON.parse(p.amounts_json), status: p.status }).replace(/</g, '\\u003c');
  const title = esc(`Tip ${p.display_name}`); const desc = esc(p.bio || `Send ${p.display_name} a tip. Pay by bank transfer or card.`);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${title}</title><meta name="description" content="${desc}"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:type" content="website"><meta property="og:image" content="${origin}/og.png"><meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="${esc(p.accent)}"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="stylesheet" href="/assets/styles.css"></head><body class="${embed ? 'is-embed' : ''}"><div id="root"><div class="vis"><div class="spin" role="status" aria-label="Loading"></div></div></div><script type="application/json" id="cfg">${safe}</script><script type="module" src="/assets/tip.js"></script></body></html>`;
}
function notFound(msg = 'This page does not exist') {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not found</title><link rel="stylesheet" href="/assets/styles.css"></head><body><div class="vis"><div class="card stack"><h1>Page not found</h1><p class="muted">${esc(msg)}. Check the spelling, or ask the person who sent it.</p><a class="btn" href="/">Get my own Tip Me page</a></div></div></body></html>`, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
}
function badge(accent: string) {
  const a = esc(accent);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="112" height="32" viewBox="0 0 112 32" role="img" aria-label="Tip me"><rect width="112" height="32" rx="8" fill="${a}"/><g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 12h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M22 14h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M14 8v1.5M18 8v1.5"/></g><text x="34" y="21" fill="#fff" font-family="Verdana,Arial,sans-serif" font-size="13" font-weight="700">Tip me</text></svg>`;
}

/* ---------- Auth ---------- */
async function oauthStart(req: Request, env: Env, url: URL) {
  if (!env.GOOGLE_CLIENT_ID) return new Response('Google sign-in is not configured.', { status: 501 });
  const state = rid();
  const q = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: `${url.origin}/auth/callback`, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' });
  return new Response(null, { status: 302, headers: { location: `https://accounts.google.com/o/oauth2/v2/auth?${q}`, 'set-cookie': setCookie(url, 'tm_state', await sign(env, state), 600) } });
}
async function oauthCallback(req: Request, env: Env, url: URL) {
  const state = url.searchParams.get('state'); const code = url.searchParams.get('code');
  if (!state || !code || (await unsign(env, cookies(req).tm_state)) !== state) return new Response('Sign-in expired. Go back and try again.', { status: 400 });
  const tok = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, redirect_uri: `${url.origin}/auth/callback`, grant_type: 'authorization_code' }) });
  if (!tok.ok) return new Response('Google sign-in failed.', { status: 502 });
  const { id_token } = await tok.json<any>();
  // The id_token came straight from Google over TLS in the token exchange, so reading its claims is safe here.
  const claims = JSON.parse(atob(id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  const uid = await upsertUser(env, claims.sub, claims.email, claims.name || claims.email);
  return new Response(null, { status: 302, headers: { location: '/app/', 'set-cookie': await startSession(env, url, uid) } });
}
async function upsertUser(env: Env, sub: string, email: string, name: string) {
  const ex = await env.DB.prepare('SELECT id FROM users WHERE google_sub = ?').bind(sub).first<{ id: string }>();
  if (ex) return ex.id; const id = rid();
  await env.DB.prepare('INSERT INTO users (id, google_sub, email, name, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, sub, email, name, nowSec()).run(); return id;
}

/* ---------- Tips: settle (verify with Paystack, idempotent) ---------- */
async function settleTip(env: Env, ctx: ExecutionContext, reference: string) {
  const tip = await env.DB.prepare('SELECT t.*, p.subaccount_code, p.display_name, p.handle, u.email AS creator_email, p.notify_email FROM tips t JOIN profiles p ON p.user_id = t.creator_id JOIN users u ON u.id = t.creator_id WHERE t.reference = ?').bind(reference).first<any>();
  if (!tip) return null;
  if (tip.status !== 'pending') return tip;
  const d = await paystack(env, 'GET', `/transaction/verify/${encodeURIComponent(reference)}`);
  if (d.status === 'success') {
    // Paystack echoes the subaccount on split payments; if it is present it must be the creator's.
    const sameSub = !d.subaccount?.subaccount_code || d.subaccount.subaccount_code === tip.subaccount_code;
    if (d.amount !== tip.total_kobo || d.currency !== 'NGN' || !sameSub) {
      console.error('flagged tip', reference, d.amount, tip.total_kobo, d.currency);
      await env.DB.prepare("UPDATE tips SET status = 'flagged' WHERE id = ? AND status = 'pending'").bind(tip.id).run();
      return { ...tip, status: 'flagged' };
    }
    const r = await env.DB.prepare("UPDATE tips SET status = 'paid', paid_at = ?, fee_kobo = ?, channel = ? WHERE id = ? AND status = 'pending'").bind(nowSec(), Number(d.fees) || 0, clip(d.channel, 20), tip.id).run();
    if (r.meta.changes) {
      if (tip.notify_email) ctx.waitUntil(sendMail(env, tip.creator_email, `${tip.supporter_name || 'Someone'} tipped you ${naira(tip.amount_kobo)}`,
        `<p><strong>${esc(tip.supporter_name || 'Someone')}</strong> just tipped you <strong>${naira(tip.amount_kobo)}</strong> on Tip Me.</p>${tip.message ? `<blockquote>${esc(tip.message)}</blockquote>` : ''}<p>It will settle to your bank account by Paystack's usual schedule.</p>`));
      return { ...tip, status: 'paid' };
    }
    return { ...tip, status: 'paid' };
  }
  if (d.status === 'failed') { await env.DB.prepare("UPDATE tips SET status = 'failed' WHERE id = ? AND status = 'pending'").bind(tip.id).run(); return { ...tip, status: 'failed' }; }
  return tip;
}

/* ---------- Profile input ---------- */
const HANDLE_RE = /^[a-z0-9_-]{3,30}$/;
function cleanAmounts(a: unknown): number[] | null {
  if (!Array.isArray(a)) return null;
  const out = [...new Set(a.map((x) => Math.round(Number(x))).filter((x) => x >= MIN_NAIRA && x <= MAX_NAIRA))].sort((x, y) => x - y).slice(0, 4);
  return out.length ? out : null;
}
const cleanUrl = (u: unknown) => { const s = clip(u, 300); if (!s) return ''; try { const x = new URL(s); return x.protocol === 'https:' ? x.toString() : ''; } catch { return ''; } };
const publicProfile = (p: any) => ({ handle: p.handle, display_name: p.display_name, bio: p.bio, avatar_url: p.avatar_url, accent: p.accent, amounts: JSON.parse(p.amounts_json), status: p.status });
const ownProfile = (p: any) => ({ ...publicProfile(p), bank_name: p.bank_name, account_name: p.account_name, account_last4: p.account_last4, has_bank: !!p.subaccount_code, notify_email: !!p.notify_email });

/* ---------- API ---------- */
async function api(req: Request, env: Env, url: URL, ctx: ExecutionContext): Promise<Response> {
  const path = url.pathname; const m = req.method;

  if (path === '/api/paystack/webhook' && m === 'POST') {
    const raw = await req.text(); const sig = req.headers.get('x-paystack-signature') || '';
    if (!env.PAYSTACK_SECRET_KEY || !safeEq(hex(await hmacBytes(env.PAYSTACK_SECRET_KEY, raw, 'SHA-512')), sig)) return err(401, 'Bad signature');
    let ev: any; try { ev = JSON.parse(raw); } catch { return err(400, 'Bad body'); }
    const ref = clip(ev?.data?.reference, 80);
    if (ev?.event === 'charge.success' && ref) {
      await env.DB.prepare('INSERT OR IGNORE INTO webhook_events (id, reference, event, received_at) VALUES (?, ?, ?, ?)').bind(`${ev.event}:${ref}`, ref, ev.event, nowSec()).run();
      try { await settleTip(env, ctx, ref); } catch (e) { console.error('webhook settle', e); return err(500, 'Retry later'); }
    }
    return json({ ok: true });
  }

  if (m !== 'GET' && m !== 'HEAD' && req.headers.get('x-requested-with') !== 'tipme') return err(403, 'Missing header');

  /* ---- public ---- */
  const pm = path.match(/^\/api\/p\/([a-z0-9_-]{3,30})(?:\/(tip|supporters))?$/);
  if (pm) {
    const [, handle, sub] = pm;
    const p = await env.DB.prepare('SELECT * FROM profiles WHERE handle = ?').bind(handle).first<any>();
    if (!p || p.status === 'suspended') return err(404, 'Page not found');
    if (!sub && m === 'GET') return json({ profile: publicProfile(p), ready: !!p.subaccount_code && !!env.PAYSTACK_SECRET_KEY }, 200, { 'cache-control': 'public, max-age=30' });
    if (sub === 'supporters' && m === 'GET') {
      const rows = (await env.DB.prepare("SELECT supporter_name, message, amount_kobo, paid_at FROM tips WHERE creator_id = ? AND status = 'paid' AND hidden = 0 ORDER BY paid_at DESC LIMIT 8").bind(p.user_id).all()).results as any[];
      return json({ supporters: rows.map((r) => ({ name: r.supporter_name || 'Someone', message: r.message, amount_kobo: r.amount_kobo, at: r.paid_at })) }, 200, { 'cache-control': 'public, max-age=20' });
    }
    if (sub === 'tip' && m === 'POST') {
      if (limited('tip:' + ip(req), 8) || limited('tip-h:' + handle, 60, 600)) return err(429, 'Too many tries. Please wait a minute.');
      if (p.status !== 'active') return err(400, 'This page is not taking tips right now');
      if (!p.subaccount_code) return err(400, 'This creator has not finished setting up');
      const b = await req.json<any>().catch(() => null) || {};
      const naira0 = Math.round(Number(b.amount));
      if (!Number.isFinite(naira0) || naira0 < MIN_NAIRA || naira0 > MAX_NAIRA) return err(400, `Tips are between ${naira(MIN_NAIRA * 100)} and ${naira(MAX_NAIRA * 100)}`);
      const pt = Math.round(Number(b.platform_tip) || 0); if (pt < 0 || pt > MAX_PLATFORM_TIP_NAIRA) return err(400, 'Invalid extra tip');
      const email = clip(b.email, 120).toLowerCase(); if (email && !emailOk(email)) return err(400, 'That email does not look right');
      const amount = naira0 * 100, platform = pt * 100, cover = !!b.cover_fee;
      const total = cover ? grossUp(amount + platform) : amount + platform;
      const reference = 'tm_' + rid(20); const id = rid();
      await env.DB.prepare('INSERT INTO tips (id, reference, creator_id, amount_kobo, platform_tip_kobo, total_kobo, covered_fee, supporter_name, supporter_email, message, src, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, reference, p.user_id, amount, platform, total, cover ? 1 : 0, clip(b.name, 40), email, clip(b.message, 280), b.embed ? 'embed' : 'page', nowSec()).run();
      try {
        const d = await paystack(env, 'POST', '/transaction/initialize', {
          email: email || `anon.${reference}@example.com`, amount: total, currency: 'NGN', reference,
          subaccount: p.subaccount_code, bearer: 'subaccount', ...(platform > 0 ? { transaction_charge: platform } : {}),
          callback_url: `${url.origin}/${p.handle}?ref=${reference}`, metadata: { handle: p.handle, tip_id: id },
        });
        return json({ reference, access_code: d.access_code, authorization_url: d.authorization_url, total_kobo: total }, 201);
      } catch (e: any) {
        await env.DB.prepare("UPDATE tips SET status = 'failed' WHERE id = ?").bind(id).run();
        return err(e instanceof PayErr ? e.code : 502, 'We could not start the payment. Please try again in a moment.');
      }
    }
  }
  const tm = path.match(/^\/api\/tip\/(tm_[a-z0-9]{20})$/);
  if (tm && m === 'GET') {
    if (limited('verify:' + ip(req), 40)) return err(429, 'Too many requests');
    let tip: any;
    try { tip = await settleTip(env, ctx, tm[1]); } catch (e) { console.error('verify', e); tip = await env.DB.prepare('SELECT * FROM tips WHERE reference = ?').bind(tm[1]).first(); }
    if (!tip) return err(404, 'Not found');
    const p = await env.DB.prepare('SELECT display_name, handle FROM profiles WHERE user_id = ?').bind(tip.creator_id).first<any>();
    return json({ status: tip.status, amount_kobo: tip.amount_kobo, total_kobo: tip.total_kobo, name: tip.supporter_name, creator: p?.display_name, handle: p?.handle, paid_at: tip.paid_at });
  }
  if (path === '/api/report' && m === 'POST') {
    if (limited('report:' + ip(req), 5, 3600)) return err(429, 'Too many reports');
    const b = await req.json<any>().catch(() => null) || {};
    await env.DB.prepare('INSERT INTO reports (id, handle, reason, created_at) VALUES (?, ?, ?, ?)').bind(rid(), clip(b.handle, 30).toLowerCase(), clip(b.reason, 200), nowSec()).run();
    return json({ ok: true });
  }
  if (path === '/api/handle-check' && m === 'GET') {
    const h = (url.searchParams.get('h') || '').toLowerCase(); const prob = checkHandle(h);
    if (prob) return json({ ok: false, error: prob });
    const taken = await env.DB.prepare('SELECT user_id FROM profiles WHERE handle = ?').bind(h).first<{ user_id: string }>();
    const u = await getUser(req, env);
    return json({ ok: !taken || taken.user_id === u?.id, error: taken && taken.user_id !== u?.id ? 'That name is taken' : '' });
  }
  if (path === '/api/banks' && m === 'GET') {
    if (!env.PAYSTACK_SECRET_KEY) return err(503, 'Payments are not set up yet');
    try { return json({ banks: await banks(env) }, 200, { 'cache-control': 'public, max-age=3600' }); } catch { return err(502, 'Could not load banks. Try again.'); }
  }
  if (path === '/api/me') { const u = await getUser(req, env); return u ? json({ user: u, devLogin: env.DEV_LOGIN === '1' && isLocal(url) }) : json({ user: null, devLogin: env.DEV_LOGIN === '1' && isLocal(url), google: !!env.GOOGLE_CLIENT_ID }, 401); }
  if (path === '/api/logout' && m === 'POST') return json({ ok: true }, 200, { 'set-cookie': setCookie(url, 'tm_session', '', 0) });
  if (path === '/api/dev-login' && m === 'POST') {
    if (env.DEV_LOGIN !== '1' || !isLocal(url)) return err(404, 'Not found');
    const uid = await upsertUser(env, 'dev', 'dev@localhost', 'Dev User'); return json({ ok: true }, 200, { 'set-cookie': await startSession(env, url, uid) });
  }

  /* ---- signed in ---- */
  const user = await getUser(req, env); if (!user) return err(401, 'Sign in to continue');

  if (path === '/api/resolve' && m === 'POST') {
    if (limited('resolve:' + user.id, 10)) return err(429, 'Too many tries. Wait a minute.');
    const b = await req.json<any>().catch(() => null) || {};
    const acct = String(b.account_number || ''), code = String(b.bank_code || '');
    if (!/^\d{10}$/.test(acct) || !/^[0-9a-z-]{2,10}$/i.test(code)) return err(400, 'Enter a 10-digit account number and pick a bank');
    try { const d = await paystack(env, 'GET', `/bank/resolve?account_number=${acct}&bank_code=${encodeURIComponent(code)}`); return json({ account_name: String(d.account_name) }); }
    catch (e: any) { return err(400, e instanceof PayErr && e.code === 503 ? e.message : 'We could not find that account. Check the number and bank.'); }
  }

  if (path === '/api/profile' && m === 'GET') {
    const p = await env.DB.prepare('SELECT * FROM profiles WHERE user_id = ?').bind(user.id).first<any>();
    return json({ user, profile: p ? ownProfile(p) : null });
  }
  if (path === '/api/profile' && m === 'PUT') {
    const b = await req.json<any>().catch(() => null) || {};
    const existing = await env.DB.prepare('SELECT * FROM profiles WHERE user_id = ?').bind(user.id).first<any>();
    const display = clip(b.display_name, 50); if (!display) return err(400, 'Add the name people will see');
    const handle = existing ? existing.handle : String(b.handle || '').toLowerCase();
    if (!existing) { const hp = checkHandle(handle); if (hp) return err(400, hp); if (!HANDLE_RE.test(handle)) return err(400, 'Invalid page name'); }
    const accent = ACCENTS.includes(b.accent) ? b.accent : (existing?.accent || ACCENTS[0]);
    const amounts = cleanAmounts(b.amounts) || (existing ? JSON.parse(existing.amounts_json) : DEFAULT_AMOUNTS);
    const status = b.status === 'paused' ? 'paused' : (existing?.status === 'suspended' ? 'suspended' : 'active');
    let bank = { code: existing?.bank_code || '', name: existing?.bank_name || '', acct: existing?.account_name || '', last4: existing?.account_last4 || '', sub: existing?.subaccount_code || '' };
    const bk = b.bank;
    if (bk && bk.account_number) {
      if (limited('bank:' + user.id, 6, 600)) return err(429, 'Too many bank changes. Try again later.');
      const acctNo = String(bk.account_number), code = String(bk.bank_code || '');
      if (!/^\d{10}$/.test(acctNo) || !code) return err(400, 'Check the account number and bank');
      let resolved: string;
      try { resolved = String((await paystack(env, 'GET', `/bank/resolve?account_number=${acctNo}&bank_code=${encodeURIComponent(code)}`)).account_name); } catch { return err(400, 'We could not verify that bank account'); }
      if (clip(bk.confirm_name, 100).toUpperCase() !== resolved.toUpperCase()) return err(400, 'Confirm the account name before saving');
      try {
        if (bank.sub) await paystack(env, 'PUT', `/subaccount/${encodeURIComponent(bank.sub)}`, { business_name: display, settlement_bank: code, account_number: acctNo });
        else bank.sub = String((await paystack(env, 'POST', '/subaccount', { business_name: display, settlement_bank: code, account_number: acctNo, percentage_charge: 0 })).subaccount_code);
      } catch (e: any) { return err(400, e instanceof PayErr && e.code === 503 ? e.message : 'Paystack could not save that account. Check the details and try again.'); }
      const changed = bank.last4 && bank.last4 !== acctNo.slice(-4);
      bank = { ...bank, code, name: clip(bk.bank_name, 80), acct: resolved, last4: acctNo.slice(-4) };
      if (changed) ctx.waitUntil(sendMail(env, user.email, 'Your Tip Me payout account changed', `<p>The bank account that receives your tips was changed to one ending in <strong>${esc(bank.last4)}</strong>. If this was not you, sign in and fix it right away.</p>`));
    }
    if (!existing && !bank.sub) return err(400, 'Add your bank account so tips can reach you');
    try {
      if (existing) await env.DB.prepare('UPDATE profiles SET display_name = ?, bio = ?, avatar_url = ?, accent = ?, amounts_json = ?, bank_code = ?, bank_name = ?, account_name = ?, account_last4 = ?, subaccount_code = ?, status = ?, notify_email = ?, updated_at = ? WHERE user_id = ?')
        .bind(display, clip(b.bio, 200), cleanUrl(b.avatar_url), accent, JSON.stringify(amounts), bank.code, bank.name, bank.acct, bank.last4, bank.sub, status, b.notify_email === false ? 0 : 1, nowSec(), user.id).run();
      else await env.DB.prepare('INSERT INTO profiles (user_id, handle, display_name, bio, avatar_url, accent, amounts_json, bank_code, bank_name, account_name, account_last4, subaccount_code, status, notify_email, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(user.id, handle, display, clip(b.bio, 200), cleanUrl(b.avatar_url), accent, JSON.stringify(amounts), bank.code, bank.name, bank.acct, bank.last4, bank.sub, status, b.notify_email === false ? 0 : 1, nowSec(), nowSec()).run();
    } catch (e: any) { if (String(e?.message).includes('UNIQUE')) return err(400, 'That name is taken'); throw e; }
    const p = await env.DB.prepare('SELECT * FROM profiles WHERE user_id = ?').bind(user.id).first<any>();
    return json({ profile: ownProfile(p) }, existing ? 200 : 201);
  }

  if (path === '/api/tips' && m === 'GET') {
    const before = Math.max(0, Number(url.searchParams.get('before')) || 0) || nowSec() + 10;
    const rows = (await env.DB.prepare("SELECT id, amount_kobo, platform_tip_kobo, fee_kobo, supporter_name, supporter_email, message, hidden, channel, status, created_at, paid_at FROM tips WHERE creator_id = ? AND status IN ('paid','flagged') AND COALESCE(paid_at, created_at) < ? ORDER BY COALESCE(paid_at, created_at) DESC LIMIT 30").bind(user.id, before).all()).results;
    const t = await env.DB.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount_kobo),0) sum, COALESCE(SUM(CASE WHEN paid_at >= ? THEN amount_kobo END),0) sum30, COALESCE(SUM(CASE WHEN paid_at >= ? THEN 1 END),0) n30 FROM tips WHERE creator_id = ? AND status = 'paid'").bind(nowSec() - 30 * DAY, nowSec() - 30 * DAY, user.id).first();
    return json({ tips: rows, totals: t });
  }
  const hm = path.match(/^\/api\/tips\/([a-z0-9]+)\/hide$/);
  if (hm && m === 'POST') {
    const b = await req.json<any>().catch(() => null) || {};
    const r = await env.DB.prepare('UPDATE tips SET hidden = ? WHERE id = ? AND creator_id = ?').bind(b.hidden ? 1 : 0, hm[1], user.id).run();
    return r.meta.changes ? json({ ok: true }) : err(404, 'Tip not found');
  }
  if (path === '/api/tips.csv' && m === 'GET') {
    const rs = (await env.DB.prepare("SELECT paid_at, amount_kobo, fee_kobo, supporter_name, supporter_email, message, channel FROM tips WHERE creator_id = ? AND status = 'paid' ORDER BY paid_at DESC").bind(user.id).all()).results as any[];
    const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const lines = [['Date', 'Tip (NGN)', 'Paystack fee (NGN)', 'Name', 'Email', 'Message', 'Paid with'].map(cell).join(','), ...rs.map((r) => [new Date(r.paid_at * 1000).toISOString(), r.amount_kobo / 100, r.fee_kobo / 100, r.supporter_name, r.supporter_email, r.message, r.channel].map(cell).join(','))];
    return new Response('\ufeff' + lines.join('\r\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="tipme-tips.csv"' } });
  }

  if (path === '/api/admin/stats' && m === 'GET') {
    const admins = (env.ADMIN_EMAILS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
    if (!user.email || !admins.includes(user.email.toLowerCase())) return err(403, 'This page is private');
    const q = (sql: string, ...b: unknown[]) => env.DB.prepare(sql).bind(...b);
    const [c, t, recent, reps] = await env.DB.batch([
      q("SELECT COUNT(*) users, (SELECT COUNT(*) FROM profiles) creators, (SELECT COUNT(*) FROM profiles WHERE subaccount_code != '') ready FROM users"),
      q("SELECT COUNT(*) n, COALESCE(SUM(amount_kobo),0) sum, COALESCE(SUM(platform_tip_kobo),0) platform, COALESCE(SUM(CASE WHEN paid_at >= ? THEN amount_kobo END),0) sum30 FROM tips WHERE status = 'paid'", nowSec() - 30 * DAY),
      q("SELECT handle, display_name, status, created_at FROM profiles ORDER BY created_at DESC LIMIT 10"),
      q('SELECT handle, reason, created_at FROM reports ORDER BY created_at DESC LIMIT 10'),
    ]);
    return json({ counts: c.results[0], tips: t.results[0], recent: recent.results, reports: reps.results });
  }
  return err(404, 'Not found');
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url); const path = url.pathname;
    try {
      if (path === '/auth/google') return oauthStart(req, env, url);
      if (path === '/auth/callback') return oauthCallback(req, env, url);
      if (path.startsWith('/api/')) return await api(req, env, url, ctx);
      const bm = path.match(/^\/b\/([a-z0-9_-]{3,30})\.svg$/i);
      if (bm) {
        const p = await env.DB.prepare('SELECT accent FROM profiles WHERE handle = ?').bind(bm[1].toLowerCase()).first<{ accent: string }>();
        return new Response(badge(p?.accent || ACCENTS[0]), { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
      }
      const handle = decodeURIComponent(path.slice(1)).toLowerCase();
      if (!handle || handle.includes('/') || handle.includes('.') || checkHandle(handle) === 'That name is reserved') return staticFile(req, env);
      if (checkHandle(handle)) return notFound();
      const p = await env.DB.prepare('SELECT * FROM profiles WHERE handle = ?').bind(handle).first<any>();
      if (!p || p.status === 'suspended') return notFound();
      const embed = url.searchParams.get('embed') === '1';
      return new Response(tipPage(p, url.origin, embed), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'content-security-policy': BASE_CSP(embed) } });
    } catch (e) {
      console.error(e); return err(500, 'Something went wrong on our side. Please try again.');
    }
  },
  async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(env.DB.prepare("UPDATE tips SET status = 'failed' WHERE status = 'pending' AND created_at < ?").bind(nowSec() - DAY).run());
    ctx.waitUntil(env.DB.prepare("DELETE FROM tips WHERE status IN ('failed') AND created_at < ?").bind(nowSec() - 30 * DAY).run());
  },
};
