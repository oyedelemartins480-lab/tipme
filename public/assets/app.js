import { esc, api, toast, copy, logo, when } from './common.js';
import { naira, checkHandle, initials, ACCENTS, MIN_NAIRA, MAX_NAIRA, DEFAULT_AMOUNTS } from './shared.js';

const app = document.getElementById('app');
const origin = location.origin;
const ico = {
  tips: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-4.4-9.3-9A5.2 5.2 0 0 1 12 6.6 5.2 5.2 0 0 1 21.3 12C19 16.6 12 21 12 21z"/></svg>',
  site: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg>',
  cog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
};
const S = { user: null, profile: null, tab: 'tips', tips: null, totals: null, banks: null, gen: { mode: 'button', text: 'Tip me', color: null, kind: 'script' }, fresh: false, meta: {} };

async function boot() {
  try { const r = await api('/api/profile'); S.user = r.user; S.profile = r.profile; }
  catch { return signIn(); }
  S.profile ? dash() : onboard();
}
async function signIn() {
  let me = {}; try { me = await (await fetch('/api/me')).json(); } catch {}
  app.innerHTML = `<div class="vis"><main class="card stack gap-4" style="max-width:420px;width:100%;text-align:center;align-items:center">
    <a href="/" class="brandmark" style="font-size:1.2rem">${logo(36)} Tip Me</a>
    <h1 style="font-size:1.6rem">Create your tip page</h1><p class="muted">Sign in to set up your page. It takes about 3 minutes and it is free.</p>
    ${me.google ? '<a class="btn btn--block" style="--accent:#1C1917" href="/auth/google">Continue with Google</a>' : ''}
    ${me.devLogin ? '<button class="btn btn--line btn--block" id="dev">Dev sign-in (local only)</button>' : ''}
    ${!me.google && !me.devLogin ? '<div class="notice warn">Sign-in is not configured yet.</div>' : ''}
    <p class="small muted">By continuing you agree to the <a href="/terms/">Terms</a> and <a href="/privacy/">Privacy policy</a>.</p><p class="small muted">Built by <a href="https://wmars.live" target="_blank" rel="noopener">Martins Oyedele</a></p></main></div>`;
  const d = document.getElementById('dev'); if (d) d.onclick = async () => { await api('/api/dev-login', { method: 'POST' }); boot(); };
}

/* ---------- bank picker (used when creating and when changing the account) ---------- */
async function loadBanks() { if (S.banks) return S.banks; try { S.banks = (await api('/api/banks')).banks; } catch (e) { S.banks = []; S.meta.bankErr = e.message; } return S.banks; }
function bankForm(prefix) {
  const banks = S.banks || [];
  return `<div class="stack gap-3" id="${prefix}">
    <label class="field"><span class="lbl">Bank</span><select id="${prefix}-bank"><option value="">Choose your bank</option>${banks.map((b) => `<option value="${esc(b.code)}">${esc(b.name)}</option>`).join('')}</select>${S.meta.bankErr ? `<span class="err">${esc(S.meta.bankErr)}</span>` : ''}</label>
    <label class="field"><span class="lbl">Account number</span><input id="${prefix}-acct" inputmode="numeric" maxlength="10" autocomplete="off" placeholder="10 digits"><span class="hint" id="${prefix}-st"></span></label>
    <label class="check" id="${prefix}-conf" hidden><input type="checkbox" id="${prefix}-ok"><span id="${prefix}-name"></span></label></div>`;
}
function bindBank(prefix, onChange) {
  const g = (s) => document.getElementById(prefix + '-' + s); const st = { resolved: '' };
  const check = async () => {
    st.resolved = ''; g('conf').hidden = true; g('ok').checked = false; onChange && onChange();
    const code = g('bank').value, no = g('acct').value;
    if (!code || no.length !== 10) { g('st').textContent = no.length && no.length < 10 ? `${10 - no.length} more digits` : ''; g('st').className = 'hint'; return; }
    g('st').textContent = 'Checking account\u2026'; g('st').className = 'hint';
    try { const r = await api('/api/resolve', { method: 'POST', body: { bank_code: code, account_number: no } }); st.resolved = r.account_name; g('st').textContent = ''; g('name').innerHTML = `This is my account: <strong>${esc(r.account_name)}</strong>`; g('conf').hidden = false; }
    catch (e) { g('st').textContent = e.message; g('st').className = 'err'; }
  };
  g('bank').onchange = check; g('acct').oninput = (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10); check(); }; g('ok').onchange = () => onChange && onChange();
  st.value = () => { const o = g('bank'); return g('ok').checked && st.resolved ? { bank_code: o.value, bank_name: o.options[o.selectedIndex].text, account_number: g('acct').value, confirm_name: st.resolved } : null; };
  return st;
}

/* ---------- onboarding ---------- */
async function onboard(step = 1) {
  await loadBanks(); const d = S.draft || (S.draft = { handle: '', display_name: S.user.name || '', bio: '' });
  const pill = `<div class="steps" aria-label="Step ${step} of 2"><i class="on"></i><i class="${step > 1 ? 'on' : ''}"></i></div>`;
  app.innerHTML = `<div class="vis" style="align-items:start"><main class="stack gap-4" style="max-width:480px;width:100%;margin:auto">
    <a href="/" class="brandmark">${logo()} Tip Me</a><div class="card stack gap-4">${pill}
    ${step === 1 ? `<div><h1 style="font-size:1.5rem">Your page</h1><p class="muted small">This is what supporters see.</p></div>
      <label class="field"><span class="lbl">Page name</span><div class="prefix"><span>${esc(location.host)}/</span><input id="h" value="${esc(d.handle)}" maxlength="30" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="yourname"></div><span class="hint" id="h-st">Letters, numbers, - and _. You cannot change this later because your embeds use it.</span></label>
      <label class="field"><span class="lbl">Your name</span><input id="n" value="${esc(d.display_name)}" maxlength="50" autocomplete="name"></label>
      <label class="field"><span class="lbl">One line about you <span class="muted" style="font-weight:500">(optional)</span></span><input id="b" value="${esc(d.bio)}" maxlength="200" placeholder="I write free tutorials on Python and Django"></label>
      <button class="btn btn--block" id="next">Continue</button>`
    : `<div><h1 style="font-size:1.5rem">Where should tips go?</h1><p class="muted small">Tips are paid by Paystack straight into this account. Tip Me never holds your money.</p></div>
      ${bankForm('bk')}<div class="notice small">We only keep the last 4 digits. Paystack stores the rest.</div>
      <div class="row"><button class="btn btn--line" id="back">Back</button><button class="btn grow" id="done" disabled>Create my page</button></div>`}
    </div></main></div>`;
  const g = (id) => document.getElementById(id);
  if (step === 1) {
    let t; const chk = () => { clearTimeout(t); const h = g('h').value.toLowerCase(); d.handle = h; const p = checkHandle(h); const st = g('h-st'); if (p) { st.textContent = p; st.className = h ? 'err' : 'hint'; return; } st.textContent = 'Checking\u2026'; st.className = 'hint';
      t = setTimeout(async () => { try { const r = await api('/api/handle-check?h=' + encodeURIComponent(h)); if (g('h').value.toLowerCase() !== h) return; st.textContent = r.ok ? `${location.host}/${h} is available` : r.error; st.className = r.ok ? 'ok' : 'err'; S.meta.handleOk = r.ok ? h : ''; } catch {} }, 300); };
    g('h').oninput = chk; chk();
    g('next').onclick = () => { d.handle = g('h').value.toLowerCase(); d.display_name = g('n').value.trim(); d.bio = g('b').value.trim();
      if (checkHandle(d.handle) || S.meta.handleOk !== d.handle) return toast('Pick an available page name'); if (!d.display_name) return toast('Add your name'); onboard(2); };
  } else {
    const upd = () => { g('done').disabled = !bk.value(); }; const bk = bindBank('bk', upd);
    g('back').onclick = () => onboard(1);
    g('done').onclick = async (e) => { const b = e.currentTarget; b.classList.add('is-loading'); try { const r = await api('/api/profile', { method: 'PUT', body: { ...d, bank: bk.value() } }); S.profile = r.profile; S.fresh = true; S.tab = 'site'; dash(); } catch (er) { toast(er.message); b.classList.remove('is-loading'); } };
  }
}

/* ---------- dashboard shell ---------- */
function dash() {
  const p = S.profile; S.gen.color = S.gen.color || p.accent;
  const tabs = [['tips', 'Tips', ico.tips], ['site', 'Add to your site', ico.site], ['settings', 'Settings', ico.cog]];
  app.innerHTML = `<div class="shell"><header class="topbar"><a href="/" class="brandmark">${logo()} Tip Me</a>
    <div class="row"><a class="btn btn--line btn--sm" href="/${esc(p.handle)}" target="_blank" rel="noopener">View my page</a></div></header>
    <nav class="tabs" aria-label="Sections">${tabs.map(([k, l, i]) => `<button data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ''}>${i}<span>${k === 'site' ? '<span class="sr">Add to your site</span><span aria-hidden="true">Your site</span>' : l}</span></button>`).join('')}</nav>
    <main id="view" class="stack gap-4"></main><p class="small muted" style="text-align:center;margin-top:24px">Built by <a href="https://wmars.live" target="_blank" rel="noopener">Martins Oyedele</a></p></div>`;
  document.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { S.tab = b.dataset.tab; S.fresh = false; dash(); });
  ({ tips: tipsView, site: siteView, settings: settingsView })[S.tab]();
}

/* ---------- tips ---------- */
async function tipsView() {
  const v = document.getElementById('view'); const p = S.profile; const link = `${origin}/${p.handle}`;
  v.innerHTML = '<div class="row" style="justify-content:center;padding:32px"><div class="spin"></div></div>';
  try { const r = await api('/api/tips'); S.tips = r.tips; S.totals = r.totals; } catch (e) { v.innerHTML = `<div class="notice bad">${esc(e.message)}</div>`; return; }
  const t = S.totals;
  const row = (x) => `<div class="tiprow ${x.hidden ? 'is-hidden' : ''}"><div class="avatar" style="width:40px;height:40px;font-size:.9rem;--accent:${esc(p.accent)}">${esc(initials(x.supporter_name || '?'))}</div>
    <div class="grow"><div class="row between"><strong>${esc(x.supporter_name || 'Someone')}</strong><span class="amt">${naira(x.amount_kobo)}</span></div>${x.message ? `<p class="muted small" style="margin-top:2px">${esc(x.message)}</p>` : ''}
    <div class="row wrap small muted" style="margin-top:6px;gap:8px"><span>${when(x.paid_at || x.created_at)}</span>${x.status === 'flagged' ? '<span class="pill warn">Under review</span>' : ''}${x.hidden ? '<span class="pill">Hidden from your page</span>' : ''}<button class="btn btn--text" style="min-height:32px;padding:0 6px;font-size:.8rem" data-hide="${esc(x.id)}" data-to="${x.hidden ? 0 : 1}">${x.hidden ? 'Show on page' : 'Hide from page'}</button></div></div></div>`;
  v.innerHTML = `${p.has_bank ? '' : '<div class="notice warn">Add your bank account in Settings so tips can reach you.</div>'}
    <div class="stats"><div class="stat"><div class="v">${naira(t.sum30)}</div><div class="k">Last 30 days</div></div><div class="stat"><div class="v">${t.n30}</div><div class="k">Tips, 30 days</div></div><div class="stat"><div class="v">${naira(t.sum)}</div><div class="k">All time</div></div></div>
    <div class="card stack gap-3"><div class="row between"><h2>Recent tips</h2>${S.tips.length ? '<a class="btn btn--text btn--sm" href="/api/tips.csv">Export CSV</a>' : ''}</div>
    ${S.tips.length ? S.tips.map(row).join('') : `<div class="empty"><h3>No tips yet</h3><p class="muted">Share your page and your first tip will show up here.</p></div>`}</div>
    <div class="card stack gap-3"><h3>Share your page</h3><div class="row"><input readonly value="${esc(link)}" aria-label="Your page link" id="lnk"><button class="btn btn--line" id="cp">Copy</button></div>
    <p class="small muted">Tips are paid by Paystack. Their fee (about 1.5% for Nigerian payments) comes out of each tip and the rest settles to your bank.</p></div>`;
  document.getElementById('cp').onclick = () => copy(link, 'Link copied');
  v.querySelectorAll('[data-hide]').forEach((b) => b.onclick = async () => { try { await api(`/api/tips/${b.dataset.hide}/hide`, { method: 'POST', body: { hidden: b.dataset.to === '1' } }); tipsView(); } catch (e) { toast(e.message); } });
}

/* ---------- add to your site ---------- */
function snippets() {
  const p = S.profile, g = S.gen, pg = `${origin}/${p.handle}`;
  const attrs = [`data-handle="${p.handle}"`, g.mode !== 'button' ? `data-mode="${g.mode}"` : '', g.text !== 'Tip me' ? `data-text="${g.text.replace(/"/g, '')}"` : '', g.color !== '#C2410C' ? `data-color="${g.color}"` : ''].filter(Boolean).join(' ');
  return {
    script: `<script async src="${origin}/embed.js" ${attrs}></script>`,
    iframe: `<iframe src="${pg}?embed=1" title="Tip ${p.display_name.replace(/"/g, '')}" width="100%" height="640" style="border:0;max-width:480px" allow="payment" loading="lazy"></iframe>`,
    md: `[![Tip me](${origin}/b/${p.handle}.svg)](${pg})`,
    html: `<a href="${pg}"><img src="${origin}/b/${p.handle}.svg" alt="Tip me" height="32"></a>`,
    link: pg,
  };
}
function siteView() {
  const v = document.getElementById('view'); const p = S.profile; const g = S.gen; const pg = `${origin}/${p.handle}`;
  const hdr = S.fresh ? `<div class="notice good"><strong>Your page is live.</strong> Now add it to your website: pick a style, copy the code, and paste it into your site.</div>` : '';
  v.innerHTML = `${hdr}<div class="card stack gap-4"><div><h2>Add Tip Me to your website</h2><p class="muted small">Three steps: pick a style, copy the code, paste it into your site.</p></div>
    <div class="stack gap-2"><span class="lbl" style="font-weight:600;font-size:.9rem">1. Pick a style</span><div class="opts" role="group" aria-label="Style">
      ${[['button', 'Button', 'Opens a pop-up'], ['floating', 'Floating', 'Corner of every page'], ['inline', 'Card', 'Sits inside the page']].map(([k, l, s]) => `<button class="opt" data-mode="${k}" aria-pressed="${g.mode === k}">${l}<br><span class="small muted" style="font-weight:500">${s}</span></button>`).join('')}</div></div>
    <div class="row wrap" style="align-items:end"><label class="field grow" style="min-width:160px"><span class="lbl">Button text</span><input id="gt" value="${esc(g.text)}" maxlength="30" ${g.mode === 'inline' ? 'disabled' : ''}></label>
      <div class="field"><span class="lbl">Colour</span><div class="swatches">${ACCENTS.map((c) => `<button class="sw" data-c="${c}" style="background:${c}" aria-label="Colour ${c}" aria-pressed="${g.color === c}"></button>`).join('')}</div></div></div>
    <div><span class="lbl" style="font-weight:600;font-size:.9rem">Preview</span><div class="preview" id="pv" style="margin-top:6px"></div></div>
    <div class="stack gap-2"><span class="lbl" style="font-weight:600;font-size:.9rem">2. Copy the code</span>
      <div class="tabsm" role="group" aria-label="Code type">${[['script', 'Website'], ['iframe', 'iframe'], ['md', 'README'], ['link', 'Link']].map(([k, l]) => `<button data-kind="${k}" aria-pressed="${g.kind === k}">${l}</button>`).join('')}</div>
      <div class="copybox"><pre class="code" id="code"></pre><button class="btn btn--sm" style="--accent:#44403C" id="cc">Copy</button></div><p class="small muted" id="kh"></p></div>
    <div class="stack gap-2"><span class="lbl" style="font-weight:600;font-size:.9rem">3. Paste it into your site</span>
      <details><summary style="cursor:pointer;min-height:36px;font-weight:600">Plain HTML or any site builder</summary><p class="muted small">Paste the Website code just before the closing <code>&lt;/body&gt;</code> tag. In a site builder, add a "Custom HTML" or "Embed code" block and paste it there.</p></details>
      <details><summary style="cursor:pointer;min-height:36px;font-weight:600">WordPress, Wix, Squarespace, Webflow, Blogger</summary><p class="muted small"><strong>WordPress:</strong> add a Custom HTML block. <strong>Wix:</strong> Add &rarr; Embed code &rarr; Embed HTML. <strong>Squarespace:</strong> add a Code block. <strong>Webflow:</strong> add an Embed element. <strong>Blogger:</strong> use the HTML view of your post or layout. Paste the Website code (or the iframe if the builder blocks scripts).</p></details>
      <details><summary style="cursor:pointer;min-height:36px;font-weight:600">React, Next.js, Vue</summary><p class="muted small">Next.js: <code>&lt;Script src="${origin}/embed.js" data-handle="${esc(p.handle)}" strategy="afterInteractive" /&gt;</code> using <code>next/script</code>. In React or Vue, add the script tag to <code>index.html</code>, or use the iframe snippet in a component.</p></details>
      <details><summary style="cursor:pointer;min-height:36px;font-weight:600">GitHub README or social bio</summary><p class="muted small">Pick <strong>README</strong> above and paste the Markdown into your README. In a bio or post, just share your link: <code>${esc(pg)}</code>.</p></details></div></div>`;
  const draw = () => {
    const sn = snippets(); document.getElementById('code').textContent = sn[g.kind === 'script' ? 'script' : g.kind]; const hints = { script: g.mode === 'inline' ? 'Shows the tip card where you paste it.' : g.mode === 'floating' ? 'Adds a floating button to every page where you paste it.' : 'Adds a button that opens a pop-up with your tip form.', iframe: 'Use this if your site builder blocks scripts.', md: 'A Tip me badge for GitHub README files. Also available as HTML below.', link: 'A plain link you can put anywhere.' };
    document.getElementById('kh').textContent = hints[g.kind] + (g.kind === 'md' ? ' HTML version: ' + sn.html : '');
    const pv = document.getElementById('pv'); pv.innerHTML = '';
    if (g.mode === 'floating') { const b = document.createElement('div'); b.innerHTML = `<button class="btn" style="--accent:${esc(g.color)}">${esc(g.text)}</button><p class="small muted" style="margin-top:8px;text-align:center">On your site this floats in the bottom-right corner.</p>`; pv.append(b); }
    else { const sc = document.createElement('script'); sc.src = '/embed.js'; sc.setAttribute('data-handle', p.handle); sc.setAttribute('data-mode', g.mode); sc.setAttribute('data-text', g.text); sc.setAttribute('data-color', g.color); sc.setAttribute('data-target', '#pv'); pv.append(sc); }
    document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === g.mode)));
    document.querySelectorAll('[data-c]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.c === g.color)));
    document.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === g.kind)));
    document.getElementById('gt').disabled = g.mode === 'inline';
  };
  document.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => { g.mode = b.dataset.mode; draw(); });
  document.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => { g.color = b.dataset.c; draw(); });
  document.querySelectorAll('[data-kind]').forEach((b) => b.onclick = () => { g.kind = b.dataset.kind; draw(); });
  let t; document.getElementById('gt').oninput = (e) => { g.text = e.target.value.slice(0, 30) || 'Tip me'; clearTimeout(t); t = setTimeout(draw, 250); };
  document.getElementById('cc').onclick = () => copy(snippets()[g.kind], 'Code copied');
  draw();
}

/* ---------- settings ---------- */
async function settingsView() {
  const v = document.getElementById('view'); const p = S.profile; await loadBanks();
  const am = [...p.amounts]; while (am.length < 4) am.push('');
  let accent = p.accent;
  v.innerHTML = `<div class="card stack gap-4"><h2>Your page</h2>
    <label class="field"><span class="lbl">Your name</span><input id="sn" value="${esc(p.display_name)}" maxlength="50"></label>
    <label class="field"><span class="lbl">One line about you</span><input id="sb" value="${esc(p.bio)}" maxlength="200"></label>
    <label class="field"><span class="lbl">Photo link <span class="muted" style="font-weight:500">(optional, https)</span></span><input id="sa" value="${esc(p.avatar_url)}" inputmode="url" placeholder="https://github.com/yourname.png"></label>
    <div class="field"><span class="lbl">Suggested amounts (\u20A6)</span><div class="opts" style="grid-template-columns:repeat(4,1fr)">${am.map((a, i) => `<input class="amt" inputmode="numeric" value="${a}" aria-label="Amount ${i + 1}" maxlength="6" style="padding:10px;text-align:center">`).join('')}</div><span class="hint">Between ${naira(MIN_NAIRA * 100)} and ${naira(MAX_NAIRA * 100)}. Leave blanks to show fewer.</span></div>
    <div class="field"><span class="lbl">Page colour</span><div class="swatches">${ACCENTS.map((c) => `<button class="sw" data-ac="${c}" style="background:${c}" aria-label="Colour ${c}" aria-pressed="${c === accent}"></button>`).join('')}</div></div>
    <label class="check"><input type="checkbox" id="sne" ${p.notify_email ? 'checked' : ''}><span>Email me when I get a tip <span class="small muted">(sent to ${esc(S.user.email)})</span></span></label>
    <label class="check"><input type="checkbox" id="sp" ${p.status === 'paused' ? 'checked' : ''}><span>Pause my page <span class="small muted">(supporters will see that you are not taking tips)</span></span></label>
    <button class="btn" id="save">Save changes</button></div>
    <div class="card stack gap-3"><h2>Payout account</h2>
    ${p.has_bank ? `<div class="notice good"><strong>${esc(p.bank_name)}</strong> \u00B7\u00B7\u00B7\u00B7${esc(p.account_last4)}<br><span class="small muted">${esc(p.account_name)}</span></div>` : '<div class="notice warn">No bank account yet.</div>'}
    <details id="chg"><summary style="cursor:pointer;min-height:40px;font-weight:600">${p.has_bank ? 'Change bank account' : 'Add bank account'}</summary><div class="stack gap-3" style="margin-top:12px">${bankForm('nb')}<button class="btn" id="sb2" disabled>Save bank account</button></div></details></div>
    <div class="card stack gap-3"><h2>Account</h2><p class="muted small">Signed in as ${esc(S.user.email)}</p><button class="btn btn--line" id="out">Sign out</button></div>`;
  document.querySelectorAll('[data-ac]').forEach((b) => b.onclick = () => { accent = b.dataset.ac; document.querySelectorAll('[data-ac]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.ac === accent))); });
  const body = () => ({ display_name: document.getElementById('sn').value.trim(), bio: document.getElementById('sb').value.trim(), avatar_url: document.getElementById('sa').value.trim(), accent, amounts: [...document.querySelectorAll('.amt')].map((i) => +i.value).filter(Boolean), notify_email: document.getElementById('sne').checked, status: document.getElementById('sp').checked ? 'paused' : 'active' });
  const put = async (extra, btn) => { btn.classList.add('is-loading'); try { const r = await api('/api/profile', { method: 'PUT', body: { ...body(), ...extra } }); S.profile = r.profile; toast('Saved'); settingsView(); } catch (e) { toast(e.message); btn.classList.remove('is-loading'); } };
  document.getElementById('save').onclick = (e) => put({}, e.currentTarget);
  const upd = () => { document.getElementById('sb2').disabled = !bk.value(); }; const bk = bindBank('nb', upd);
  document.getElementById('sb2').onclick = (e) => put({ bank: bk.value() }, e.currentTarget);
  document.getElementById('out').onclick = async () => { await api('/api/logout', { method: 'POST' }); location.href = '/'; };
}
boot();
