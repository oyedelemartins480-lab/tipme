// Shared by the Worker and the browser. Money is always handled in kobo (1 naira = 100 kobo).
export const MIN_NAIRA = 200;
export const MAX_NAIRA = 500000;
export const MAX_PLATFORM_TIP_NAIRA = 2000;
export const PLATFORM_TIP_CHOICES = [0, 50, 100, 200];
export const DEFAULT_AMOUNTS = [500, 1000, 2000, 5000];
export const ACCENTS = ['#C2410C', '#0F766E', '#4338CA', '#BE185D', '#15803D', '#1D4ED8', '#1C1917'];
export const RESERVED = ['app', 'admin', 'api', 'assets', 'auth', 'b', 'embed', 'embed.js', 'terms', 'privacy', 'login', 'logout', 'signup', 'help', 'support', 'about', 'pricing', 'tip', 'tips', 'tipme', 'demo', 'docs', 'status', 'pay', 'payment', 'payments', 'webhook', 'settings', 'dashboard', 'static', 'public', 'favicon', 'robots', 'sitemap', 'www', 'mail', 'root', 'null', 'undefined', 'wmars'];

export function checkHandle(h) {
  h = String(h || '').toLowerCase();
  if (h.length < 3) return 'Use at least 3 characters';
  if (h.length > 30) return 'Use 30 characters or fewer';
  if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(h)) return 'Use letters, numbers, - or _ (not at the start or end)';
  if (RESERVED.includes(h)) return 'That name is reserved';
  return '';
}

// Paystack Nigeria pricing (verify on paystack.com/pricing before launch):
// local cards and transfers 1.5% (+ N100 from N2,500), international cards 3.9% + N100, capped at N2,000.
export function paystackFee(totalKobo, intl = false) {
  let fee = totalKobo * (intl ? 0.039 : 0.015);
  if (intl || totalKobo >= 250000) fee += 10000;
  return Math.min(Math.round(fee), 200000);
}
// The total a supporter pays so that, after the Paystack fee, the creator still receives `netKobo`.
export function grossUp(netKobo, intl = false) {
  let t = netKobo;
  for (let i = 0; i < 8; i++) t = netKobo + paystackFee(t, intl);
  return t;
}
export const naira = (kobo) => '\u20A6' + (kobo / 100).toLocaleString('en-NG', { minimumFractionDigits: kobo % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
export const emailOk = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e) && e.length <= 120;
