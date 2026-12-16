import { HttpError, htmlResponse, redirect } from '../router.js';
import { intRange, runSchema } from '../lib/validate.js';
import { minorToInput, parsePriceToMinor } from '../lib/money.js';
import { adminClearCookie, adminSetCookie, createAdminSession, destroyAdminSession, deviceSetCookie } from '../security/session.js';
import { audit } from '../security/audit.js';
import { attemptLogin, dashboard, listAllProducts, updateProduct } from '../services/admin.js';
import { changeOrderStatus, getOrder, listOrders } from '../services/orders.js';
import { changeInquiryStatus, listInquiries } from '../services/inquiries.js';
import { getById } from '../services/catalog.js';
import { render as renderLogin } from '../views/admin/login.js';
import { render as renderDashboard } from '../views/admin/dashboard.js';
import { render as renderOrders } from '../views/admin/orders.js';
import { render as renderOrder } from '../views/admin/order.js';
import { render as renderInquiries } from '../views/admin/inquiries.js';
import { render as renderProducts } from '../views/admin/products.js';
import { render as renderProduct } from '../views/admin/product.js';

const LOGIN_ERROR = 'Kullanıcı adı veya parola hatalı ya da hesap geçici olarak kilitli.';
const status = (ctx) => (ctx.query.get('durum') ?? '').trim();
const idParam = (ctx) => Number(ctx.params.id);
const actor = (ctx) => ctx.admin.username;

function orderPage(ctx, id, httpStatus = 200, error) {
  const found = getOrder(ctx.db, id);
  if (!found) throw new HttpError(404);
  ctx.fresh();
  return htmlResponse(renderOrder(ctx.view(), { ...found, error }), httpStatus);
}

// İstemci bağlantısı: kuyrukta beklerken kopan istekler doğrulamaya hiç girmeden kuyruktan çıkarılır
function clientOf(ctx) {
  return {
    gone: () => ctx.res.destroyed || ctx.req.socket?.destroyed === true,
    onGone: (cb) => {
      const h = () => {
        if (!ctx.res.writableFinished) cb();
      };
      ctx.res.once('close', h);
      return () => ctx.res.off('close', h);
    },
  };
}

function productForm(p, values, errors) {
  return {
    product: p,
    form: {
      values: values ?? { price: minorToInput(p.price_minor), stock: String(p.stock), active: p.active ? '1' : '', rev: String(p.rev) },
      errors: errors ?? {},
    },
  };
}

// Güncel değerlerle formu yeniden çizer; kullanıcı yeni sürümü görüp bilerek kaydeder.
function staleProductPage(ctx, id) {
  ctx.fresh();
  const current = getById(ctx.db, id);
  return htmlResponse(renderProduct(ctx.view(), productForm(current, undefined, { _form: 'Ürün bu arada değişti (sipariş, iptal ya da başka bir düzenleme) ya da form süresi doldu. Güncel değerler aşağıda; kontrol edip yeniden kaydedin.' })), 422);
}

export function registerAdminRoutes(router) {
  router.add('GET', '/yonetim/giris', (ctx) => {
    if (ctx.admin) return redirect('/yonetim');
    return htmlResponse(renderLogin(ctx.view(), {}));
  });

  router.add('POST', '/yonetim/giris', async (ctx) => {
    ctx.limit('login');
    const username = String(ctx.body.username ?? '').slice(0, 40);
    const password = String(ctx.body.password ?? '');
    const tooLong = password.length > 200;
    const res = await attemptLogin(ctx.db, { username, password: tooLong ? '' : password, ipHash: ctx.ipHash, secret: ctx.config.secret, now: ctx.now, deviceCookie: ctx.cookies.get(ctx.config.cookies.device), verifier: ctx.config.passwordVerifier, client: clientOf(ctx) });
    if (!res.ok || tooLong) {
      ctx.fresh();
      // Aynı hesaba yığılan denemeler kuyruğa sığmazsa aynı tekdüze iletiyle 429
      const out = htmlResponse(renderLogin(ctx.view(), { error: LOGIN_ERROR, username }), res.busy ? 429 : 401);
      if (res.busy) out.headers = { 'Retry-After': String(res.retryAfter ?? 5) };
      return out;
    }
    // Oturum sabitlemeye karşı: önceki oturum silinir, her girişte yeni belirteç üretilir.
    const old = ctx.cookies.get(ctx.config.cookies.admin);
    if (old) destroyAdminSession(ctx.db, old);
    const token = createAdminSession(ctx.db, {
      adminId: res.admin.id,
      userAgent: ctx.req.headers['user-agent'],
      ipHash: ctx.ipHash,
      now: ctx.now(),
    });
    ctx.setCookies.push(adminSetCookie(ctx.config, token));
    ctx.setCookies.push(deviceSetCookie(ctx.config, res.deviceValue)); // bilinen cihaz şeridi (180 gün)
    return redirect('/yonetim');
  });

  router.add('POST', '/yonetim/cikis', (ctx) => {
    destroyAdminSession(ctx.db, ctx.admin.token);
    audit(ctx.db, ctx.now(), { actor: actor(ctx), action: 'logout', ipHash: ctx.ipHash });
    ctx.setCookies.push(adminClearCookie(ctx.config));
    return redirect('/yonetim/giris');
  });

  router.add('GET', '/yonetim', (ctx) => htmlResponse(renderDashboard(ctx.view(), { stats: dashboard(ctx.db) })));

  router.add('GET', '/yonetim/siparisler', (ctx) => {
    const st = status(ctx);
    return htmlResponse(renderOrders(ctx.view(), { orders: listOrders(ctx.db, { status: st }), status: st }));
  });

  router.add('GET', '/yonetim/siparisler/:id', (ctx) => orderPage(ctx, idParam(ctx)));

  router.add('POST', '/yonetim/siparisler/:id/durum', (ctx) => {
    const id = idParam(ctx);
    const res = changeOrderStatus(ctx.db, { id, to: String(ctx.body.status ?? ''), actor: actor(ctx), ipHash: ctx.ipHash, now: ctx.now() });
    if (res.notFound) throw new HttpError(404);
    if (res.error) return orderPage(ctx, id, 422, res.error);
    ctx.flash('ok', 'Sipariş durumu güncellendi.');
    return redirect(`/yonetim/siparisler/${id}`);
  });

  router.add('GET', '/yonetim/talepler', (ctx) => {
    const st = status(ctx);
    return htmlResponse(renderInquiries(ctx.view(), { inquiries: listInquiries(ctx.db, { status: st }), status: st }));
  });

  router.add('POST', '/yonetim/talepler/:id/durum', (ctx) => {
    const res = changeInquiryStatus(ctx.db, { id: idParam(ctx), to: String(ctx.body.status ?? ''), actor: actor(ctx), ipHash: ctx.ipHash, now: ctx.now() });
    if (res.notFound) throw new HttpError(404);
    if (res.error) {
      ctx.fresh();
      return htmlResponse(renderInquiries(ctx.view(), { inquiries: listInquiries(ctx.db, {}), status: '', error: res.error }), 422);
    }
    ctx.flash('ok', 'Talep durumu güncellendi.');
    return redirect('/yonetim/talepler');
  });

  router.add('GET', '/yonetim/urunler', (ctx) => htmlResponse(renderProducts(ctx.view(), { products: listAllProducts(ctx.db) })));

  router.add('GET', '/yonetim/urunler/:id', (ctx) => {
    const p = getById(ctx.db, idParam(ctx));
    if (!p) throw new HttpError(404);
    return htmlResponse(renderProduct(ctx.view(), productForm(p)));
  });

  router.add('POST', '/yonetim/urunler/:id', (ctx) => {
    const p = getById(ctx.db, idParam(ctx));
    if (!p) throw new HttpError(404);
    // Önce sürüm: eksik, tamsayı olmayan ya da güncel olmayan sürümde diğer alan hatalarından bağımsız olarak
    // yalnızca güncel DB değerleri gösterilir (gönderilen eski değerler atılır; eski stok yeniden yazılamaz).
    const revNow = /^\d{1,9}$/.test(String(ctx.body.rev ?? '')) ? Number(ctx.body.rev) : null;
    if (revNow !== p.rev) return staleProductPage(ctx, p.id);
    const r = runSchema(ctx.body, {
      price: (raw) => {
        const minor = parsePriceToMinor(raw);
        return minor === null ? { error: 'Geçerli bir fiyat girin (örn. 1250 ya da 1.250,50).' } : { value: minor };
      },
      stock: intRange({ label: 'Stok', min: 0, max: 100_000 }),
      active: (raw) => ({ value: raw === '1' }),
    });
    if (!r.ok) {
      ctx.fresh();
      return htmlResponse(renderProduct(ctx.view(), productForm(p, { price: r.echo.price, stock: r.echo.stock, active: r.echo.active === '1' ? '1' : '', rev: String(p.rev) }, r.errors)), 422);
    }
    const upd = updateProduct(ctx.db, {
      id: p.id,
      rev: revNow,
      priceMinor: r.values.price,
      stock: r.values.stock,
      active: r.values.active,
      actor: actor(ctx),
      ipHash: ctx.ipHash,
      now: ctx.now(),
    });
    if (upd.stale) return staleProductPage(ctx, p.id);
    ctx.flash('ok', 'Ürün güncellendi.');
    return redirect('/yonetim/urunler');
  });
}
