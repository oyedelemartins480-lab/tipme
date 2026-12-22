// End-to-end API test. Needs the mock Paystack (npm run mock) and `wrangler dev` (npm run dev) with
// PAYSTACK_BASE=http://localhost:8788 and PAYSTACK_SECRET_KEY=sk_test_xxxxxxxx in .dev.vars. Run: npm test
import { createHmac } from 'node:crypto';
const B = process.env.BASE || 'http://localhost:8787', M = process.env.MOCK || 'http://localhost:8788', KEY = process.env.KEY || 'sk_test_xxxxxxxx';
let jar = ''; let fails = 0;
const H = { 'content-type': 'application/json', 'x-requested-with': 'tipme' };
async function call(method, path, body, extra = {}, cookie = true) {
  const r = await fetch(B + path, { method, headers: { ...H, ...(cookie ? { cookie: jar } : {}), ...extra }, body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined, redirect: 'manual' });
  const sc = r.headers.get('set-cookie'); if (sc && cookie) jar = sc.split(';')[0];
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, headers: r.headers };
}
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + info}`); if (!cond) fails++; };
const handle = 't' + Math.random().toString(36).slice(2, 8);

ok('unauthenticated profile is 401', (await call('GET', '/api/profile')).status === 401);
ok('mutating call without header is 403', (await call('PUT', '/api/profile', {}, { 'x-requested-with': '' })).status === 403);
ok('dev login', (await call('POST', '/api/dev-login')).status === 200);
const banks = await call('GET', '/api/banks'); ok('banks list (inactive hidden)', banks.status === 200 && banks.data.banks.length === 3, JSON.stringify(banks.data));
ok('bad account rejected', (await call('POST', '/api/resolve', { bank_code: '044', account_number: '0000000000' })).status === 400);
const rs = await call('POST', '/api/resolve', { bank_code: '044', account_number: '0123456789' }); ok('account resolves', rs.data.account_name === 'OYEDELE MARTINS SAMUEL', JSON.stringify(rs.data));
ok('handle check: reserved', (await call('GET', '/api/handle-check?h=admin')).data.ok === false);
ok('handle check: free', (await call('GET', '/api/handle-check?h=' + handle)).data.ok === true);
const base = { handle, display_name: 'Test Creator', bio: 'hi <b>', accent: '#0F766E', amounts: [500, 1000, 50, 99999999] };
ok('no bank => cannot create', (await call('PUT', '/api/profile', base)).status === 400);
ok('bank without confirmation rejected', (await call('PUT', '/api/profile', { ...base, bank: { bank_code: '044', bank_name: 'Access Bank', account_number: '0123456789', confirm_name: 'WRONG NAME' } })).status === 400);
const bank = { bank_code: '044', bank_name: 'Access Bank', account_number: '0123456789', confirm_name: 'OYEDELE MARTINS SAMUEL' };
const cr = await call('PUT', '/api/profile', { ...base, bank }); ok('create profile', cr.status === 201 && cr.data.profile.has_bank, JSON.stringify(cr.data));
ok('amounts sanitised', JSON.stringify(cr.data.profile.amounts) === '[500,1000]', JSON.stringify(cr.data.profile.amounts));
ok('only last4 exposed', cr.data.profile.account_last4 === '6789' && !JSON.stringify(cr.data).includes('0123456789'));
const pub = await call('GET', '/' + handle, null, {}, false); ok('public page renders w/ CSP', pub.status === 200 && pub.data.includes('Test Creator') && /script-src 'self' https:\/\/js\.paystack\.co/.test(pub.headers.get('content-security-policy')));
ok('xss escaped in page', !pub.data.includes('<b>') || pub.data.includes('\\u003cb>'));
ok('page not frameable by default', pub.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
const emb = await call('GET', '/' + handle + '?embed=1', null, {}, false); ok('embed page frameable', emb.headers.get('content-security-policy').includes('frame-ancestors *'));
ok('badge svg', (await call('GET', '/b/' + handle + '.svg', null, {}, false)).data.includes('<svg'));
ok('unknown handle 404', (await call('GET', '/nosuchperson1', null, {}, false)).status === 404);

// ---- tips ----
const tipUrl = `/api/p/${handle}/tip`;
ok('amount below minimum rejected', (await call('POST', tipUrl, { amount: 50 }, {}, false)).status === 400);
ok('amount above max rejected', (await call('POST', tipUrl, { amount: 9999999 }, {}, false)).status === 400);
ok('bad email rejected', (await call('POST', tipUrl, { amount: 500, email: 'nope' }, {}, false)).status === 400);
ok('bad platform tip rejected', (await call('POST', tipUrl, { amount: 500, platform_tip: 99999 }, {}, false)).status === 400);
const t1 = await call('POST', tipUrl, { amount: 1000, name: 'Ada', message: '<script>x</script>thanks', platform_tip: 50 }, {}, false); ok('tip initialised', t1.status === 201 && /^tm_[a-z0-9]{20}$/.test(t1.data.reference) && t1.data.total_kobo === 105000, JSON.stringify(t1.data));
const mt = await (await fetch(`${M}/__tx/${t1.data.reference}`)).json();
ok('split sent to Paystack (subaccount, fee bearer, platform share)', mt.subaccount?.startsWith('ACCT_') && mt.bearer === 'subaccount' && mt.transaction_charge === 5000 && mt.amount === 105000, JSON.stringify(mt));
ok('pending tip not shown yet', (await call('GET', `/api/tip/${t1.data.reference}`, null, {}, false)).data.status === 'pending');
ok('webhook with bad signature rejected', (await call('POST', '/api/paystack/webhook', '{"event":"charge.success","data":{"reference":"x"}}', { 'x-paystack-signature': 'bad' }, false)).status === 401);
await fetch(`${M}/__pay/${t1.data.reference}?status=success`, { method: 'POST' });
const ev = JSON.stringify({ event: 'charge.success', data: { reference: t1.data.reference } }); const sig = createHmac('sha512', KEY).update(ev).digest('hex');
ok('signed webhook accepted', (await call('POST', '/api/paystack/webhook', ev, { 'x-paystack-signature': sig }, false)).status === 200);
ok('webhook replay is idempotent', (await call('POST', '/api/paystack/webhook', ev, { 'x-paystack-signature': sig }, false)).status === 200);
ok('tip now paid', (await call('GET', `/api/tip/${t1.data.reference}`, null, {}, false)).data.status === 'paid');
const tl = await call('GET', '/api/tips'); ok('creator sees 1 paid tip, counted once', tl.data.tips.length === 1 && tl.data.totals.n === 1 && tl.data.totals.sum === 100000, JSON.stringify(tl.data.totals));
const wall = await call('GET', `/api/p/${handle}/supporters`, null, {}, false); ok('supporter wall lists it, message stored as text', wall.data.supporters.length === 1 && wall.data.supporters[0].message.includes('<script>'));
ok('hide tip', (await call('POST', `/api/tips/${tl.data.tips[0].id}/hide`, { hidden: true })).status === 200 && (await call('GET', `/api/p/${handle}/supporters`, null, {}, false)).data.supporters.length === 0);
// amount tampering: Paystack says paid but for a different amount => flagged, never paid
const t2 = await call('POST', tipUrl, { amount: 5000 }, {}, false); await fetch(`${M}/__pay/${t2.data.reference}?status=success&amount=100`, { method: 'POST' });
ok('amount mismatch is flagged, not paid', (await call('GET', `/api/tip/${t2.data.reference}`, null, {}, false)).data.status === 'flagged');
const t3 = await call('POST', tipUrl, { amount: 2000, cover_fee: true }, {}, false); ok('cover-fee grosses up the total', t3.data.total_kobo > 200000 && t3.data.total_kobo < 206000, String(t3.data.total_kobo));
await fetch(`${M}/__pay/${t3.data.reference}?status=failed`, { method: 'POST' }); ok('failed payment recorded', (await call('GET', `/api/tip/${t3.data.reference}`, null, {}, false)).data.status === 'failed');
ok('csv export', (await call('GET', '/api/tips.csv')).data.includes('Tip (NGN)'));
// ---- ownership & pausing ----
const other = await fetch(B + '/api/profile', { headers: { ...H } }); ok('other session sees nothing', other.status === 401);
const up = await call('PUT', '/api/profile', { ...base, status: 'paused', handle: 'changed-handle' }); ok('handle is immutable; pause works', up.data.profile.handle === handle && up.data.profile.status === 'paused', JSON.stringify(up.data));
ok('paused page refuses tips', (await call('POST', tipUrl, { amount: 500 }, {}, false)).status === 400);
ok('report endpoint', (await call('POST', '/api/report', { handle, reason: 'spam' }, {}, false)).status === 200);
ok('admin stats allowed only for admins', (await call('GET', '/api/admin/stats')).status === 403);
ok('landing page', (await call('GET', '/', null, {}, false)).data.includes('Tip Me'));
ok('embed.js served', (await call('GET', '/embed.js', null, {}, false)).data.includes('data-handle'));
console.log(fails ? `\n${fails} FAILED` : '\nAll passed'); process.exit(fails ? 1 : 0);
