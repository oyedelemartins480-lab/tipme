/*! Tip Me embed. Usage:
 *  <script async src="https://YOUR-HOST/embed.js" data-handle="you"></script>
 * Options (all optional): data-mode="button|inline|floating"  data-text="Tip me"  data-color="#C2410C"
 *                         data-target="#css-selector" (where to put the button/inline card)
 */
(function () {
  var s = document.currentScript || document.querySelector('script[src*="embed.js"][data-handle]');
  if (!s) return;
  var handle = (s.getAttribute('data-handle') || '').toLowerCase();
  if (!/^[a-z0-9_-]{3,30}$/.test(handle)) { console.warn('Tip Me: add data-handle="yourname" to the script tag.'); return; }
  var origin = new URL(s.src, location.href).origin;
  var mode = s.getAttribute('data-mode') || 'button';
  var text = (s.getAttribute('data-text') || 'Tip me').slice(0, 30);
  var color = /^#[0-9a-f]{6}$/i.test(s.getAttribute('data-color') || '') ? s.getAttribute('data-color') : '#C2410C';
  var url = origin + '/' + handle + '?embed=1';
  var target = s.getAttribute('data-target') && document.querySelector(s.getAttribute('data-target'));
  var base = 'font:600 15px/1 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#fff;background:' + color + ';border:0;border-radius:12px;padding:14px 22px;min-height:48px;cursor:pointer;display:inline-flex;align-items:center;gap:8px;box-shadow:0 2px 8px rgba(0,0,0,.18);';
  var cup = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h10v4a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M14 10h1.5a2.5 2.5 0 0 1 0 5H14"/><path d="M7 3v2M11 3v2"/></svg>';
  var frame, overlay, last;

  function place(el) {
    if (target) target.appendChild(el);
    else if (s.parentNode && mode !== 'floating') s.parentNode.insertBefore(el, s);
    else document.body.appendChild(el);
  }
  function close() { if (overlay) { overlay.remove(); overlay = null; frame = null; if (last) last.focus(); document.removeEventListener('keydown', onKey); } }
  function onKey(e) { if (e.key === 'Escape') close(); }
  function open(opener) {
    last = opener; overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', 'Send a tip');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(20,18,16,.55);display:flex;align-items:center;justify-content:center;padding:12px;';
    var box = document.createElement('div');
    box.style.cssText = 'position:relative;width:100%;max-width:480px;max-height:96vh;border-radius:18px;background:#FAF8F5;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.35);';
    var x = document.createElement('button'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.innerHTML = '&times;';
    x.style.cssText = 'position:absolute;top:6px;right:8px;z-index:2;width:44px;height:44px;border:0;border-radius:50%;background:rgba(255,255,255,.9);font-size:26px;line-height:1;cursor:pointer;color:#1C1917;';
    x.onclick = close;
    frame = document.createElement('iframe'); frame.src = url; frame.title = 'Tip me'; frame.allow = 'payment';
    frame.style.cssText = 'width:100%;height:min(700px,92vh);border:0;display:block;background:#FAF8F5;';
    box.appendChild(x); box.appendChild(frame); overlay.appendChild(box);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    document.body.appendChild(overlay); document.addEventListener('keydown', onKey); x.focus();
  }
  function btn() {
    var b = document.createElement('button'); b.type = 'button'; b.innerHTML = cup + '<span></span>'; b.lastChild.textContent = text;
    b.style.cssText = base; b.onclick = function () { open(b); };
    return b;
  }
  if (mode === 'inline') {
    var f = document.createElement('iframe'); f.src = url; f.title = 'Tip me'; f.allow = 'payment'; f.loading = 'lazy';
    f.style.cssText = 'width:100%;max-width:480px;height:640px;border:0;display:block;'; frame = null; place(f);
    window.addEventListener('message', function (e) { if (e.origin === origin && e.source === f.contentWindow && e.data && e.data.tipme === 'height') f.style.height = Math.min(Math.max(e.data.h + 8, 300), 1400) + 'px'; });
  } else if (mode === 'floating') {
    var fb = btn(); fb.style.cssText = base + 'position:fixed;right:18px;bottom:18px;z-index:2147482000;'; document.body.appendChild(fb);
  } else {
    place(btn());
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== origin || !frame || e.source !== frame.contentWindow || !e.data) return;
    if (e.data.tipme === 'height') frame.style.height = 'min(' + Math.max(e.data.h + 8, 320) + 'px,92vh)';
  });
})();
