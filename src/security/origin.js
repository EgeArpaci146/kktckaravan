// Host izin listesi, Origin / Sec-Fetch-Site denetimi, istemci IP'si.
import net from 'node:net';

export function hostAllowed(config, hostHeader) {
  if (typeof hostHeader !== 'string' || hostHeader.length === 0 || hostHeader.length > 255) return false;
  return config.allowedHosts.has(hostHeader.toLowerCase());
}

export function allowedOrigins(config) {
  const set = new Set();
  if (config.publicOrigin) set.add(config.publicOrigin);
  if (!config.production) {
    for (const h of config.allowedHosts) set.add(`http://${h}`);
  }
  return set;
}

// POST için kurallar:
//  1. Origin yoksa: Sec-Fetch-Site (varsa) same-origin ya da none olmalı.
//  2. Origin gerçek bir köken ise izin listesinde olmalı (yoksa ret).
//  3. Origin tam olarak "null" ise YALNIZCA Sec-Fetch-Site mevcut ve "same-origin" iken kabul edilir. Tarayıcılar,
//     Referrer-Policy: no-referrer olan bir belgeden yapılan gezinme POST'una "Origin: null" ekler; Sec-Fetch-Site
//     başlığı tarayıcıdır ve sahte olamaz, bu yüzden eksik/cross-site/same-site ile gelen "null" reddedilir.
//  4. Her durumda Sec-Fetch-Site mevcutsa same-origin ya da none dışındaki değerler (cross-site, same-site, …) reddedilir.
export function originOk(config, headers) {
  const origin = headers.origin;
  const site = headers['sec-fetch-site'];
  if (origin !== undefined) {
    if (origin === 'null') {
      if (site !== 'same-origin') return false;
    } else if (!allowedOrigins(config).has(String(origin).toLowerCase())) {
      return false;
    }
  }
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return false;
  return true;
}

function normalizeIp(ip) {
  if (typeof ip !== 'string') return 'unknown';
  let v = ip.trim().toLowerCase();
  if (v.startsWith('::ffff:') && net.isIPv4(v.slice(7))) v = v.slice(7);
  return v;
}

// IPv6 için /64 önekini anahtar yapar (tek istemci çok adres alabilir).
export function ipKey(ip) {
  if (net.isIPv6(ip)) {
    const [head, tail = ''] = ip.split('::');
    const left = head ? head.split(':') : [];
    const right = tail ? tail.split(':') : [];
    const missing = ip.includes('::') ? 8 - left.length - right.length : 0;
    const groups = [...left, ...Array(Math.max(missing, 0)).fill('0'), ...right].map((g) => g.padStart(4, '0'));
    return `v6:${groups.slice(0, 4).join(':')}`;
  }
  return ip;
}

export function clientIp(req, config) {
  const remote = normalizeIp(req.socket?.remoteAddress);
  if (!config.trustProxy) return remote;
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff !== 'string') return remote;
  const last = normalizeIp(xff.split(',').pop());
  return net.isIP(last) ? last : remote;
}
