import http from 'node:http';
import crypto from 'node:crypto';
import { HttpError, createRouter, redirect } from './router.js';
import { sha256 } from './lib/ids.js';
import { securityHeaders, newNonce } from './security/headers.js';
import { hostAllowed, originOk, clientIp, ipKey } from './security/origin.js';
import { readForm } from './security/body.js';
import { visitorCsrf, adminCsrf, csrfValid, formTimestamp, checkFormTimestamp } from './security/csrf.js';
import { createRateLimiter, LIMITS } from './security/ratelimit.js';
import { buildStaticMap, readStatic, createBodyCache } from './security/static.js';
import { audit } from './security/audit.js';
import {
  parseCookies,
  readVisitorId,
  newVisitorId,
  visitorSetCookie,
  validateAdminSession,
  adminClearCookie,
  purgeExpired,
} from './security/session.js';
import { hmac } from './lib/ids.js';
import { cartCount } from './services/cart.js';
import { getNav } from './services/catalog.js';
import { getState, addFlash, clearMessages, purgeExpiredCodes } from './services/visitor.js';
import { isBusyError } from './db.js';
import { render as renderError } from './views/error.js';
import { registerPublicRoutes } from './routes/public.js';
import { registerCartRoutes } from './routes/cart.js';
import { registerCheckoutRoutes } from './routes/checkout.js';
import { registerInquiryRoutes } from './routes/inquiry.js';
import { registerAdminRoutes } from './routes/admin.js';

const METHODS = new Set(['GET', 'HEAD', 'POST']);
const CONTROL = /[\u0000-\u001F\u007F]/;
const MAX_URL = 2048;

const FALLBACK_500 = '<!doctype html><html lang="tr"><meta charset="utf-8"><title>Hata</title><p>Bir şeyler ters gitti. Lütfen daha sonra tekrar deneyin.</p></html>';

export function createApp({ db, config }) {
  const limiter = createRateLimiter({ now: config.now });
  const staticMap = buildStaticMap(config.publicDir);
  const bodyCache = createBodyCache(config.staticCacheBytes ?? 32 * 1024 * 1024);
  const compressedCache = createBodyCache(config.staticCompressedCacheBytes ?? 16 * 1024 * 1024);
  const router = createRouter();
  registerPublicRoutes(router);
  registerCartRoutes(router);
  registerCheckoutRoutes(router);
  registerInquiryRoutes(router);
  registerAdminRoutes(router);

  // 429 denetim kaydı: (sınırlayıcı, anahtar) başına pencere başına yalnızca ilk aşım yazılır
  const auditedUntil = new Map();
  const assets = { css: staticMap.has('/site.css'), js: staticMap.has('/site.js') };

  function parseUrl(ctx) {
    const raw = ctx.req.url;
    if (typeof raw !== 'string' || raw.length > MAX_URL || raw[0] !== '/' || raw.startsWith('//')) throw new HttpError(400);
    if (/[\u0000- \u007F\\]/.test(raw)) throw new HttpError(400);
    const q = raw.indexOf('?');
    const rawPath = q === -1 ? raw : raw.slice(0, q);
    const rawQuery = q === -1 ? '' : raw.slice(q + 1);
    let decoded;
    try {
      decoded = decodeURIComponent(rawPath); // yol yalnızca bir kez çözülür
    } catch {
      throw new HttpError(400);
    }
    if (CONTROL.test(decoded) || decoded.includes('\\')) throw new HttpError(400);
    if (/%[0-9a-fA-F]{2}/.test(decoded)) throw new HttpError(400); // çift kodlama
    if (decoded.split('/').some((s) => s === '..' || s === '.')) throw new HttpError(400);
    const query = new URLSearchParams(rawQuery);
    let n = 0;
    for (const [k, v] of query) {
      if (++n > 20 || CONTROL.test(k) || CONTROL.test(v)) throw new HttpError(400);
    }
    ctx.path = decoded;
    ctx.query = query;
  }

  function makeCtx(req, res) {
    const now = config.now();
    const ip = clientIp(req, config);
    const ctx = {
      req,
      res,
      config,
      db,
      now: config.now,
      started: now,
      requestId: crypto.randomBytes(8).toString('hex'),
      nonce: newNonce(),
      ip,
      ipHash: hmac(config.secret, `ip|${ipKey(ip)}`).slice(0, 32),
      method: req.method,
      path: undefined,
      query: new URLSearchParams(),
      params: {},
      body: null,
      cookies: parseCookies(req.headers.cookie),
      setCookies: [],
      visitorId: null,
      visitorHash: null,
      csrfToken: '',
      formTs: '',
      admin: null,
      _view: null,
      _flashShown: false,
    };
    ctx.limit = (name) => {
      const [limit, windowMs] = LIMITS[name];
      const r = limiter.hit(name, ipKey(ip), limit, windowMs);
      if (!r.ok) {
        const t = config.now();
        const id = `${name}|${ipKey(ip)}`;
        if ((auditedUntil.get(id) ?? 0) <= t) {
          if (auditedUntil.size >= 50_000) auditedUntil.clear();
          auditedUntil.set(id, t + windowMs);
          try {
            audit(db, t, { action: 'rate_limited', target: name, ipHash: ctx.ipHash });
          } catch {
            // denetim yazılamasa da sınır uygulanır
          }
        }
        throw new HttpError(429, { retryAfter: r.retryAfter });
      }
    };
    ctx.flash = (type, text) => addFlash(db, ctx.visitorHash, config.now(), type, text);
    // Herkese açık yazma formları: bal küpü + imzalı zaman damgası. Hata iletisi ya da null döner.
    ctx.spamCheck = () => {
      const body = ctx.body ?? {};
      if (body.website !== undefined && body.website !== '') throw new HttpError(400);
      const r = checkFormTimestamp(config.secret, ctx.visitorId, body._ts, config.now());
      if (r.ok) return null;
      if (r.reason === 'invalid') throw new HttpError(400);
      return r.reason === 'early'
        ? 'Form çok hızlı gönderildi. Lütfen birkaç saniye sonra tekrar deneyin.'
        : 'Form süresi doldu. Bilgilerinizi kontrol edip yeniden gönderin.';
    };
    ctx.view = () => {
      if (ctx._view) return ctx._view;
      let flash = [];
      let count = 0;
      if (ctx.visitorHash) {
        flash = getState(db, ctx.visitorHash, config.now()).messages;
        if (flash.length) ctx._flashShown = true;
        if (!ctx.admin) count = cartCount(db, ctx.visitorHash, config.now());
      }
      ctx._view = {
        nonce: ctx.nonce,
        csrfToken: ctx.csrfToken,
        formTs: ctx.formTs,
        cartCount: count,
        site: config.site,
        path: ctx.path ?? '/',
        flash,
        admin: ctx.admin ? { username: ctx.admin.username } : null,
        assets,
        // Yalnızca görünümlerin kullandığı salt-okunur bilgi
        towns: Object.keys(config.site.delivery.fees_minor),
        nav: getNav(db),
        // Yalnızca doğrulanmış yapılandırmadan (PUBLIC_ORIGIN); istekteki Host başlığından asla türetilmez
        publicOrigin: config.publicOrigin ?? '',
      };
      return ctx._view;
    };
    ctx.fresh = () => {
      // 422 gibi yanıtlarda yeni form damgası ver (kullanıcı beklemiş olabilir)
      if (ctx.visitorId) ctx.formTs = formTimestamp(config.secret, ctx.visitorId, config.now());
      ctx._view = null;
    };
    return ctx;
  }

  function log(ctx, status) {
    config.logger({
      aborted: ctx.sentStatus === undefined || undefined,
      t: new Date(config.now()).toISOString(),
      id: ctx.requestId,
      method: ctx.method,
      path: typeof ctx.path === 'string' ? ctx.path.slice(0, 200) : '-',
      status,
      ms: Math.max(0, config.now() - ctx.started),
      ip: ctx.ipHash,
    });
  }

  function send(ctx, out) {
    const { res, req } = ctx;
    const isAdminPath = typeof ctx.path === 'string' && (ctx.path === '/yonetim' || ctx.path.startsWith('/yonetim/'));
    const headers = {
      ...securityHeaders({ nonce: ctx.nonce, production: config.production, path: ctx.path }),
      'X-Request-Id': ctx.requestId,
    };
    if (out.type) headers['Content-Type'] = out.type;
    headers['Cache-Control'] = 'no-store'; // statik dosyalar out.headers ile kendi değerini verir
    if (isAdminPath) headers['X-Robots-Tag'] = 'noindex';
    Object.assign(headers, out.headers);
    if (ctx.setCookies.length) headers['Set-Cookie'] = ctx.setCookies;
    ctx.sentStatus = out.status;
    const body = out.body ?? '';
    const length = Buffer.byteLength(body);
    if (out.status !== 304 && out.status !== 204) headers['Content-Length'] = length;

    // HEAD yan etki üretmez (flash tüketimi dahil)
    if (ctx._flashShown && out.status === 200 && ctx.visitorHash && req.method === 'GET') clearMessages(db, ctx.visitorHash, config.now());

    res.writeHead(out.status, headers);
    if (req.method === 'HEAD' || out.status === 304 || out.status === 204) res.end();
    else res.end(body);
  }

  const safeNav = () => {
    try {
      return getNav(db);
    } catch {
      return { caravanCount: 0, partCount: 0, categories: [] };
    }
  };

  function errorOut(ctx, err) {
    const status = err instanceof HttpError ? err.status : 500;
    const headers = {};
    if (err.allow) headers.Allow = err.allow;
    if (err.retryAfter) headers['Retry-After'] = String(err.retryAfter);
    if (err.closeConnection) headers.Connection = 'close';
    let body;
    try {
      body = renderError(
        {
          nonce: ctx.nonce,
          csrfToken: '',
          formTs: '',
          cartCount: 0,
          site: config.site,
          path: ctx.path ?? '/',
          flash: [],
          admin: null,
          assets,
          towns: Object.keys(config.site.delivery.fees_minor), // ayardan: veritabanına dokunmaz
          nav: safeNav(),
          publicOrigin: config.publicOrigin ?? '',
        },
        { status, retryAfter: err.retryAfter },
      ).toString();
    } catch {
      body = FALLBACK_500;
    }
    return { status, type: 'text/html; charset=utf-8', body, headers };
  }

  async function fail(ctx, err) {
    // Veritabanı başka süreç tarafından kilitliyse 503 + Retry-After (olay döngüsü en çok busy_timeout kadar bekler)
    if (isBusyError(err)) err = new HttpError(503, { retryAfter: 2 });
    if (!(err instanceof HttpError)) {
      config.logger({
        level: 'error',
        id: ctx.requestId,
        method: ctx.method,
        path: typeof ctx.path === 'string' ? ctx.path.slice(0, 200) : '-',
        message: String(err?.message ?? err).slice(0, 500),
        stack: String(err?.stack ?? '').slice(0, 2000),
      });
    }
    // İç hata önce günlüğe yazıldı; istemci gittiyse yanıt yazılmaz (erişim günlüğü 'close' olayında status 0)
    if (ctx.res.destroyed) return;
    if (ctx.res.headersSent) {
      ctx.res.destroy();
      return;
    }
    send(ctx, errorOut(ctx, err));
    if (err instanceof HttpError && err.closeConnection) {
      ctx.res.once('finish', () => ctx.req.socket.destroySoon());
    }
  }

  function csrfFail(ctx, reason) {
    try {
      audit(db, config.now(), { action: 'csrf_fail', target: ctx.path, detail: { reason }, ipHash: ctx.ipHash });
    } catch {
      // denetim yazılamasa da istek reddedilir
    }
    throw new HttpError(403);
  }

  async function sendStatic(ctx, entry) {
    let file;
    try {
      file = await readStatic(entry, ctx.req.headers['if-none-match'], bodyCache, {
        acceptEncoding: ctx.req.headers['accept-encoding'],
        ranged: ctx.req.headers.range !== undefined,
        compressedCache,
        onError: (err) => config.logger({ level: 'warn', message: `statik sıkıştırma başarısız, kimlik sunuldu: ${String(err?.message).slice(0, 200)}` }),
      });
    } catch {
      throw new HttpError(404);
    }
    const headers = {
      ETag: file.etag,
      'Cache-Control': config.production ? 'public, max-age=3600' : 'no-cache',
    };
    if (file.vary) headers.Vary = 'Accept-Encoding';
    if (file.notModified) return send(ctx, { status: 304, headers });
    if (file.encoding) headers['Content-Encoding'] = file.encoding;
    return send(ctx, { status: 200, type: entry.type, body: file.body, headers });
  }

  async function dispatch(ctx) {
    const { req } = ctx;
    if (!METHODS.has(req.method)) throw new HttpError(405, { allow: 'GET, HEAD, POST' });
    if (!hostAllowed(config, req.headers.host)) throw new HttpError(400);
    parseUrl(ctx);
    const isRead = req.method === 'GET' || req.method === 'HEAD';
    const match = router.match(isRead ? 'GET' : 'POST', ctx.path);

    if (!match && isRead) {
      const entry = staticMap.get(ctx.path);
      if (entry) return sendStatic(ctx, entry);
    }

    ctx.limit('general');

    // Yönetim kapısı tüm /yonetim/ öneki için yönlendirmeden ÖNCE çalışır: bilinen/bilinmeyen rota ayırt edilemez.
    const isAdminArea = ctx.path === '/yonetim' || ctx.path.startsWith('/yonetim/');
    if (isAdminArea) {
      const token = ctx.cookies.get(config.cookies.admin);
      if (token) {
        ctx.admin = validateAdminSession(db, { token, userAgent: req.headers['user-agent'], now: config.now(), touch: req.method !== 'HEAD' });
        if (!ctx.admin) ctx.setCookies.push(adminClearCookie(config));
      }
      if (ctx.path !== '/yonetim/giris' && !ctx.admin) return send(ctx, redirect('/yonetim/giris'));
    }

    if (!match) {
      if (isRead && ctx.path === '/favicon.svg') {
        return send(ctx, {
          status: 200,
          type: 'image/svg+xml',
          headers: { 'Cache-Control': config.production ? 'public, max-age=3600' : 'no-cache' },
          body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#9a3c4c"/><path d="M6 20h20v-6a4 4 0 0 0-4-4H10a4 4 0 0 0-4 4z" fill="#f6f0eb"/></svg>',
        });
      }
      const allowed = router.allowed(ctx.path);
      if (allowed.length) throw new HttpError(405, { allow: allowed.join(', ') });
      throw new HttpError(404);
    }
    ctx.params = match.params;
    const { route } = match;

    // Kimlik: ziyaretçi çerezi (anonim gezinti DB'ye yazmaz)
    if (route.opts.visitor !== false) {
      let id = readVisitorId(config, ctx.cookies);
      if (!id) {
        id = newVisitorId();
        ctx.setCookies.push(visitorSetCookie(config, id));
      }
      ctx.visitorId = id;
      ctx.visitorHash = sha256(id);
      ctx.csrfToken = visitorCsrf(config.secret, id);
      ctx.formTs = formTimestamp(config.secret, id, config.now());
    }

    if (isAdminArea && ctx.path !== '/yonetim/giris') ctx.csrfToken = adminCsrf(config.secret, ctx.admin.token);

    if (req.method === 'POST') {
      if (!originOk(config, req.headers)) csrfFail(ctx, 'origin');
      ctx.body = await readForm(req);
      if (!csrfValid(ctx.csrfToken, ctx.body._csrf)) csrfFail(ctx, 'token');
    }

    const out = await route.handler(ctx);
    return send(ctx, out);
  }

  async function handle(req, res) {
    const ctx = makeCtx(req, res);
    // Erişim günlüğü en başta bağlanır: gövde okunurken kesilen istekler de kaydedilir (status 0)
    res.once('close', () => log(ctx, ctx.sentStatus ?? 0));
    try {
      await dispatch(ctx);
    } catch (err) {
      try {
        await fail(ctx, err);
      } catch {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
        }
        res.end(FALLBACK_500);
      }
    }
  }

  handle.purgeCodes = () => purgeExpiredCodes(db, config.now());
  // Bakım zamanlayıcıları: süresi dolan düz metin takip kodları 5 dk'da bir, diğer temizlik saatte bir
  handle.startMaintenance = ({ codesMs = 5 * 60_000, cleanupMs = 60 * 60_000 } = {}) => {
    const guard = (fn) => () => {
      try {
        fn();
      } catch (err) {
        config.logger({ level: 'error', message: `bakım başarısız: ${String(err?.message).slice(0, 200)}` });
      }
    };
    const timers = [setInterval(guard(handle.purgeCodes), codesMs), setInterval(guard(handle.cleanup), cleanupMs)];
    for (const t of timers) t.unref();
    return () => timers.forEach(clearInterval);
  };
  handle.cleanup = () => {
    const now = config.now();
    purgeExpired(db, now);
    purgeExpiredCodes(db, now);
  };
  handle.close = () => limiter.stop();
  handle.limiter = limiter;
  return handle;
}

// Slowloris ve bağlantı yığılmasına karşı zaman aşımları (PLAN §3.1.5).
export function createHttpServer(handler) {
  // connectionsCheckingInterval: headersTimeout/requestTimeout en geç 1 sn sapmayla uygulanır (varsayılan 30 sn)
  const server = http.createServer({ connectionsCheckingInterval: 1000 }, handler);
  // Node'un kendi 400/408 yanıtlarına da güvenlik başlıkları eklenir
  server.on('clientError', (err, socket) => {
    if (!socket.writable || socket.destroyed) {
      socket.destroy();
      return;
    }
    const code = err.code === 'ERR_HTTP_REQUEST_TIMEOUT' ? '408 Request Timeout' : '400 Bad Request';
    socket.end(`HTTP/1.1 ${code}\r\nContent-Length: 0\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n`);
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  server.maxRequestsPerSocket = 100;
  return server;
}
