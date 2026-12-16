import crypto from 'node:crypto';

export const newNonce = () => crypto.randomBytes(16).toString('base64');

export function buildCsp(nonce, production) {
  const parts = [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}'`,
    `style-src 'self' 'nonce-${nonce}' https://fonts.googleapis.com`,
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "manifest-src 'self'",
  ];
  if (production) parts.push('upgrade-insecure-requests');
  return parts.join('; ');
}

const NO_REFERRER_PREFIXES = ['/siparis', '/yonetim', '/sepet'];

export function securityHeaders({ nonce, production, path }) {
  const noReferrer = typeof path === 'string' && NO_REFERRER_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}-`));
  const headers = {
    'Content-Security-Policy': buildCsp(nonce, production),
    'X-Content-Type-Options': 'nosniff',
    // same-origin: başka sitelere hiç referrer gitmez (gizlilik); same-origin form POST'larında tarayıcı gerçek Origin'i gönderir
    // (no-referrer olsaydı gezinme POST'larına "Origin: null" eklenirdi).
    'Referrer-Policy': noReferrer ? 'same-origin' : 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
  };
  if (production) headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  return headers;
}
