// A tiny fake of the Paystack endpoints Tip Me uses, so you can develop and test with no internet or account.
// Run: npm run mock   (listens on :8788). Then put PAYSTACK_BASE=http://localhost:8788 in .dev.vars.
import http from 'node:http';
const subs = new Map(), tx = new Map(); let n = 0;
const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'); const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
  const ok = (data, extra = {}) => send(res, 200, { status: true, message: 'ok', data, ...extra });
  if (u.pathname === '/bank') return ok([{ name: 'Access Bank', code: '044', active: true }, { name: 'GTBank', code: '058', active: true }, { name: 'Kuda', code: '50211', active: true }, { name: 'Old Bank', code: '999', active: false }], { meta: { next: null } });
  if (u.pathname === '/bank/resolve') { const a = u.searchParams.get('account_number'); if (a === '0000000000') return send(res, 422, { status: false, message: 'Could not resolve account name' }); return ok({ account_number: a, account_name: 'OYEDELE MARTINS SAMUEL' }); }
  if (u.pathname === '/subaccount' && req.method === 'POST') { const code = 'ACCT_mock' + ++n; subs.set(code, body); return ok({ subaccount_code: code, ...body }); }
  if (u.pathname.startsWith('/subaccount/') && req.method === 'PUT') return ok({ subaccount_code: u.pathname.split('/')[2], ...body });
  if (u.pathname === '/transaction/initialize') { tx.set(body.reference, { ...body, status: 'abandoned' }); return ok({ authorization_url: 'http://localhost:8788/pay/' + body.reference, access_code: 'ac_' + body.reference, reference: body.reference }); }
  if (u.pathname.startsWith('/transaction/verify/')) { const r = decodeURIComponent(u.pathname.split('/')[3]); const t = tx.get(r); if (!t) return send(res, 404, { status: false, message: 'Transaction reference not found' });
    return ok({ status: t.status, reference: r, amount: t.amount, currency: 'NGN', fees: Math.round(t.amount * 0.015), channel: 'bank_transfer', subaccount: { subaccount_code: t.subaccount } }); }
  // test helper: pretend the customer paid. POST /__pay/<ref>?status=success|failed&amount=<kobo>
  if (u.pathname.startsWith('/__pay/')) { const r = u.pathname.split('/')[2]; const t = tx.get(r); if (!t) return send(res, 404, {}); t.status = u.searchParams.get('status') || 'success'; if (u.searchParams.get('amount')) t.amount = +u.searchParams.get('amount'); return send(res, 200, { ok: true, tx: t }); }
  if (u.pathname.startsWith('/__tx/')) return send(res, 200, tx.get(u.pathname.split('/')[2]) || {});
  send(res, 404, { status: false, message: 'not found' });
}).listen(8788, () => console.log('Mock Paystack on http://localhost:8788'));
