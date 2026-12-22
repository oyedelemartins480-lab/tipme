import { esc, api, toast, logo, when } from './common.js';
import { naira, grossUp, initials, MIN_NAIRA, MAX_NAIRA, PLATFORM_TIP_CHOICES, emailOk } from './shared.js';

const cfg = JSON.parse(document.getElementById('cfg').textContent);
const params = new URLSearchParams(location.search);
const embed = params.get('embed') === '1';
const root = document.getElementById('root');
document.documentElement.style.setProperty('--accent', cfg.accent);
const S = { amount: cfg.amounts[1] || cfg.amounts[0] || 1000, custom: '', name: '', message: '', email: '', cover: false, platform: 0, busy: false };
const send = (h) => { if (embed && parent !== window) parent.postMessage({ tipme: 'height', h: Math.ceil(h) }, '*'); };
new ResizeObserver(() => send(document.documentElement.scrollHeight)).observe(document.body);

const avatar = () => `<div class="avatar" style="width:72px;height:72px">${cfg.avatar_url ? `<img src="${esc(cfg.avatar_url)}" alt="" referrerpolicy="no-referrer">` : esc(initials(cfg.display_name))}</div>`;
const head = () => `<div class="stack gap-2 who">${avatar()}<h1>${esc(cfg.display_name)}</h1>${cfg.bio ? `<p class="muted">${esc(cfg.bio)}</p>` : ''}</div>`;
const foot = () => `<p class="foot">Powered by <a href="/" ${embed ? 'target="_blank" rel="noopener"' : ''}>Tip Me</a> · Built by <a href="https://wmars.live" target="_blank" rel="noopener">Martins Oyedele</a> · <button class="btn btn--text" style="min-height:32px;padding:2px 6px;font-size:.8rem;color:inherit" id="rep">Report</button></p>`;
const shell = (inner) => { root.innerHTML = `<div class="vis"><main class="tip"><div class="card stack gap-4">${inner}</div>${foot()}</main></div>`; const r = document.getElementById('rep'); if (r) r.onclick = async () => { try { await api('/api/report', { method: 'POST', body: { handle: cfg.handle, reason: 'reported from page' } }); toast('Thanks, we will take a look'); } catch (e) { toast(e.message); } }; };

function total() { const base = (S.amount || 0) * 100 + S.platform * 100; return S.cover ? grossUp(base) : base; }
const feeExtra = () => (S.amount ? grossUp(S.amount * 100 + S.platform * 100) - (S.amount * 100 + S.platform * 100) : 0);

function form(ready) {
  const chips = cfg.amounts.map((a) => `<button type="button" class="chip" data-amt="${a}" aria-pressed="${S.amount === a && !S.custom}">${naira(a * 100)}</button>`).join('');
  const plat = PLATFORM_TIP_CHOICES.map((p) => `<button type="button" class="chip" data-plat="${p}" aria-pressed="${S.platform === p}">${p ? '+' + naira(p * 100) : 'No thanks'}</button>`).join('');
  shell(`${head()}
    <div class="stack gap-3">
      <div class="field"><span class="lbl" id="amt-l">Choose an amount</span><div class="chips" role="group" aria-labelledby="amt-l">${chips}</div></div>
      <label class="field"><span class="lbl">Or type your own</span><div class="prefix"><span>\u20A6</span><input id="custom" class="amt-input num" inputmode="numeric" autocomplete="off" placeholder="${MIN_NAIRA} or more" value="${esc(S.custom)}"></div><span class="err" id="amt-err" hidden></span></label>
      <label class="field"><span class="lbl">Your name <span class="muted" style="font-weight:500">(optional)</span></span><input id="name" maxlength="40" autocomplete="name" placeholder="Ada" value="${esc(S.name)}"></label>
      <label class="field"><span class="lbl">Leave a message <span class="muted" style="font-weight:500">(optional)</span></span><textarea id="msg" maxlength="280" placeholder="Thanks for the tutorial!">${esc(S.message)}</textarea></label>
      <details><summary class="small muted" style="cursor:pointer;min-height:32px">More options</summary><div class="stack gap-3" style="margin-top:12px">
        <label class="field"><span class="lbl">Email for a receipt <span class="muted" style="font-weight:500">(optional)</span></span><input id="email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" value="${esc(S.email)}"><span class="err" id="em-err" hidden></span></label>
        <label class="check"><input type="checkbox" id="cover" ${S.cover ? 'checked' : ''}><span>Cover the payment fee <span class="muted" id="cover-amt"></span><br><span class="small muted">So ${esc(cfg.display_name)} receives the full amount.</span></span></label>
        <div class="field"><span class="lbl">Add a little for Tip Me <span class="muted" style="font-weight:500">(optional)</span></span><div class="chips">${plat}</div></div>
      </div></details>
    </div>
    <div class="total"><span>You pay</span><span class="num" id="total"></span></div>
    <button class="btn btn--block" id="pay" ${ready ? '' : 'disabled'}><span id="pay-t">Send tip</span></button>
    ${ready ? '<p class="small muted" style="text-align:center">Pay by bank transfer, card or USSD. Secured by Paystack. Your card details never touch this site.</p>' : '<div class="notice warn">This page is not ready to take tips yet.</div>'}
    <div class="wall" id="wall" hidden></div>`);
  refresh(); bind(); wall();
}
function refresh() {
  const el = (id) => document.getElementById(id); if (!el('total')) return;
  const ok = S.amount >= MIN_NAIRA && S.amount <= MAX_NAIRA;
  el('total').textContent = ok ? naira(total()) : '\u2014'; el('cover-amt').textContent = ok ? `(+${naira(feeExtra())})` : '';
  el('pay-t').textContent = ok ? `Send ${naira(total())}` : 'Choose an amount';
  const p = el('pay'); if (p && !p.dataset.locked) p.disabled = !ok || S.busy;
  document.querySelectorAll('[data-amt]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.amt === S.amount && !S.custom)));
  document.querySelectorAll('[data-plat]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.plat === S.platform)));
}
function bind() {
  const $ = (id) => document.getElementById(id);
  document.querySelectorAll('[data-amt]').forEach((b) => b.onclick = () => { S.amount = +b.dataset.amt; S.custom = ''; $('custom').value = ''; $('amt-err').hidden = true; refresh(); });
  document.querySelectorAll('[data-plat]').forEach((b) => b.onclick = () => { S.platform = +b.dataset.plat; refresh(); });
  $('custom').oninput = (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); e.target.value = v; S.custom = v; S.amount = v ? +v : 0; const bad = v && (S.amount < MIN_NAIRA || S.amount > MAX_NAIRA); $('amt-err').hidden = !bad; $('amt-err').textContent = bad ? `Tips are between ${naira(MIN_NAIRA * 100)} and ${naira(MAX_NAIRA * 100)}` : ''; refresh(); };
  $('name').oninput = (e) => { S.name = e.target.value; }; $('msg').oninput = (e) => { S.message = e.target.value; };
  $('email').oninput = (e) => { S.email = e.target.value.trim(); $('em-err').hidden = true; };
  $('email').onblur = () => { if (S.email && !emailOk(S.email)) { $('em-err').hidden = false; $('em-err').textContent = 'That email does not look right'; } };
  $('cover').onchange = (e) => { S.cover = e.target.checked; refresh(); };
  $('pay').onclick = pay;
}
function loadPaystack() {
  return new Promise((res, rej) => { if (window.PaystackPop) return res(); const s = document.createElement('script'); s.src = 'https://js.paystack.co/v2/inline.js'; s.onload = res; s.onerror = () => rej(new Error('load')); document.head.append(s); });
}
async function pay() {
  if (S.busy) return; if (S.email && !emailOk(S.email)) return toast('Check your email address');
  S.busy = true; const btn = document.getElementById('pay'); btn.classList.add('is-loading'); document.getElementById('pay-t').innerHTML = '<span class="dot"></span> Starting payment\u2026';
  const reset = () => { S.busy = false; btn.classList.remove('is-loading'); refresh(); };
  let t;
  try { t = await api(`/api/p/${cfg.handle}/tip`, { method: 'POST', body: { amount: S.amount, name: S.name, message: S.message, email: S.email, cover_fee: S.cover, platform_tip: S.platform, embed } }); }
  catch (e) { toast(e.message); return reset(); }
  try {
    await loadPaystack();
    new window.PaystackPop().resumeTransaction(t.access_code, { onSuccess: () => { reset(); finish(t.reference); }, onCancel: () => { toast('Payment cancelled. You were not charged.'); reset(); }, onError: () => { toast('The payment could not be completed.'); reset(); } });
    btn.classList.remove('is-loading'); document.getElementById('pay-t').textContent = 'Waiting for payment\u2026';
  } catch {
    // Paystack's script was blocked: fall back to their hosted page in a new tab, then check the result.
    window.open(t.authorization_url, '_blank', 'noopener'); reset(); finish(t.reference, true);
  }
}
async function finish(ref, waiting = false) {
  shell(`${head()}<div class="stack gap-3 done"><div class="spin" role="status" aria-label="Checking payment"></div><p class="muted">${waiting ? 'Finish paying in the other tab. We will update here\u2026' : 'Confirming your payment\u2026'}</p></div>`);
  for (let i = 0; i < 40; i++) {
    let r; try { r = await api(`/api/tip/${ref}`); } catch { r = null; }
    if (r && r.status === 'paid') return thanks(r);
    if (r && (r.status === 'failed' || r.status === 'flagged')) return problem(r);
    await new Promise((x) => setTimeout(x, waiting ? 3000 : 1500));
  }
  shell(`${head()}<div class="stack gap-3 done"><h2>Still processing</h2><p class="muted">Your bank is taking a little longer. If you were charged, ${esc(cfg.display_name)} will receive the tip. You do not need to pay again.</p><button class="btn btn--line" id="chk">Check again</button></div>`);
  document.getElementById('chk').onclick = () => finish(ref);
}
function thanks(r) {
  shell(`<div class="stack gap-3 done"><div class="tick"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
    <h1>Thank you${r.name ? ', ' + esc(r.name) : ''}!</h1><p class="muted">Your ${naira(r.amount_kobo)} tip is on its way to ${esc(cfg.display_name)}.</p><p class="small muted mono">Ref: ${esc(params.get('ref') || '')}</p>
    <button class="btn btn--line" id="again">Send another tip</button></div>`);
  history.replaceState(null, '', location.pathname + (embed ? '?embed=1' : ''));
  document.getElementById('again').onclick = () => { S.message = ''; form(true); };
}
function problem(r) {
  shell(`${head()}<div class="stack gap-3 done"><h2>${r.status === 'flagged' ? 'We are checking this payment' : 'The payment did not go through'}</h2><p class="muted">${r.status === 'flagged' ? 'The amount did not match, so we are reviewing it. If you were charged, you will be refunded.' : 'You were not charged. Please try again, or try another payment method.'}</p><button class="btn" id="retry">Try again</button></div>`);
  document.getElementById('retry').onclick = () => form(true);
}
async function wall() {
  try {
    const { supporters } = await api(`/api/p/${cfg.handle}/supporters`); const w = document.getElementById('wall'); if (!w || !supporters.length) return;
    w.hidden = false; w.innerHTML = `<h3 class="small muted" style="font-weight:700">Recent supporters</h3>` + supporters.slice(0, 5).map((s) => `<div class="item"><b>${esc(s.name)}</b> tipped ${naira(s.amount_kobo)} <span class="muted">· ${when(s.at)}</span>${s.message ? `<div class="muted" style="margin-top:2px">${esc(s.message)}</div>` : ''}</div>`).join('');
  } catch {}
}

(async () => {
  if (cfg.status === 'paused') return shell(`${head()}<div class="notice">${esc(cfg.display_name)} is not taking tips right now. Please check back later.</div>`);
  let ready = true; try { ready = (await api(`/api/p/${cfg.handle}`)).ready; } catch {}
  const ref = params.get('ref');
  if (ref && /^tm_[a-z0-9]{20}$/.test(ref)) return finish(ref);
  form(ready);
})();
