import { HttpError, htmlResponse, jsonResponse, redirect } from '../router.js';
import { intRange, runSchema } from '../lib/validate.js';
import { addToCart, cartCount, getCart, removeFromCart, setQty } from '../services/cart.js';
import { getById } from '../services/catalog.js';
import { render as renderCart } from '../views/cart.js';
import { render as renderPart } from '../views/part.js';

const wantsJson = (ctx) => String(ctx.req.headers.accept ?? '').includes('application/json');
const idField = intRange({ label: 'Ürün', min: 1, max: 999_999_999 });

function cartPage(ctx, status, errors) {
  ctx.fresh();
  return htmlResponse(renderCart(ctx.view(), { cart: getCart(ctx.db, ctx.visitorHash, ctx.now()), errors }), status);
}

export function registerCartRoutes(router) {
  router.add('GET', '/sepet', (ctx) => cartPage(ctx, 200, {}));

  router.add('POST', '/sepet/ekle', (ctx) => {
    ctx.limit('cart');
    const input = { product_id: ctx.body.product_id, qty: ctx.body.qty ?? '1' };
    const r = runSchema(input, { product_id: idField, qty: intRange({ label: 'Adet', min: 1, max: 20 }) });
    let failure = r.ok ? null : { errors: r.errors };
    if (r.ok) {
      const res = addToCart(ctx.db, ctx.visitorHash, r.values.product_id, r.values.qty, ctx.now());
      if (res.error) failure = { errors: { [res.field]: res.error } };
    }
    const count = () => cartCount(ctx.db, ctx.visitorHash, ctx.now());

    if (failure) {
      const message = Object.values(failure.errors)[0];
      if (wantsJson(ctx)) return jsonResponse({ ok: false, cartCount: count(), message }, 422);
      const product = r.values.product_id ? getById(ctx.db, r.values.product_id) : null;
      if (product && product.kind === 'part' && product.active === 1) {
        ctx.fresh();
        return htmlResponse(renderPart(ctx.view(), { part: product, form: { values: { qty: r.echo.qty }, errors: failure.errors } }), 422);
      }
      return cartPage(ctx, 422, { _form: message });
    }

    const product = getById(ctx.db, r.values.product_id);
    const message = `${product.name} sepete eklendi.`;
    if (wantsJson(ctx)) return jsonResponse({ ok: true, cartCount: count(), message });
    ctx.flash('ok', message);
    return redirect('/sepet');
  });

  router.add('POST', '/sepet/guncelle', (ctx) => {
    ctx.limit('cart');
    const r = runSchema(ctx.body, { product_id: idField, qty: intRange({ label: 'Adet', min: 0, max: 20 }) });
    if (!r.ok) return cartPage(ctx, 422, { _form: Object.values(r.errors)[0] });
    const res = setQty(ctx.db, ctx.visitorHash, r.values.product_id, r.values.qty, ctx.now());
    if (res.error) return cartPage(ctx, 422, { [r.values.product_id]: res.error, _form: res.field === 'product_id' ? res.error : undefined });
    ctx.flash('ok', 'Sepet güncellendi.');
    return redirect('/sepet');
  });

  router.add('POST', '/sepet/sil', (ctx) => {
    ctx.limit('cart');
    const r = runSchema(ctx.body, { product_id: idField });
    if (!r.ok) throw new HttpError(422);
    removeFromCart(ctx.db, ctx.visitorHash, r.values.product_id);
    ctx.flash('ok', 'Ürün sepetten çıkarıldı.');
    return redirect('/sepet');
  });
}
