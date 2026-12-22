const ex = { script: '<script async src="https://YOUR-SITE/embed.js"\n        data-handle="ada"></script>', md: '[![Tip me](https://YOUR-SITE/b/ada.svg)](https://YOUR-SITE/ada)', link: 'https://YOUR-SITE/ada' };
const host = location.host; const pre = document.getElementById('ex');
const show = (k) => { pre.textContent = ex[k].replaceAll('YOUR-SITE', host); document.querySelectorAll('[data-ex]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ex === k))); };
document.querySelectorAll('[data-ex]').forEach((b) => b.onclick = () => show(b.dataset.ex)); show('script');
