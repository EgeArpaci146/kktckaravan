import { htmlResponse, redirect } from '../router.js';
import { consent, email, oneOf, phone, runSchema, text } from '../lib/validate.js';
import { formatCode, normalizeCode, normalizeOrderNo } from '../lib/ids.js';
import { newOrderKey, orderKeyValid } from '../security/csrf.js';
import { getCart } from '../services/cart.js';
import { getState } from '../services/visitor.js';
import { isConstraintError } from '../db.js';
import {
  DELIVERY_METHODS,
  PAYMENT_DELIVERY,
  PAYMENT_METHODS,
  getOrder,
  lookupOrder,
  placeOrder,
  townList,
} from '../services/orders.js';
import { render as renderCheckout } from '../views/checkout.js';
import { render as renderDone } from '../views/order-done.js';
import { render as renderTrack } from '../views/track.js';

const GENERIC_FORM_ERROR = 'Girdiğiniz bilgiler kaydedilemedi. Alanları kontrol edip yeniden deneyin.';

function checkoutPage(ctx, { form, orderKey, status = 200, stockProblems = [] }) {
  ctx.fresh();
  const cart = getCart(ctx.db, ctx.visitorHash, ctx.now());
  return htmlResponse(renderCheckout(ctx.view(), { cart, form, orderKey, stockProblems }), status);
}

export function registerCheckoutRoutes(router) {
  router.add('GET', '/siparis', (ctx) => {
    const cart = getCart(ctx.db, ctx.visitorHash, ctx.now());
    if (cart.lines.length === 0) return redirect('/sepet');
    return checkoutPage(ctx, { form: { values: {}, errors: {} }, orderKey: newOrderKey(ctx.config.secret, ctx.visitorId) });
  });

  router.add('POST', '/siparis', (ctx) => {
    ctx.limit('order');
    const spam = ctx.spamCheck();
    const { site, secret } = ctx.config;
    const towns = townList(site);
    const r = runSchema(ctx.body, {
      order_key: (raw) =>
        orderKeyValid(secret, ctx.visitorId, raw) ? { value: raw } : { error: 'Form süresi doldu. Bilgilerinizi kontrol edip yeniden gönderin.' },
      name: text({ label: 'Ad soyad', min: 2, max: 80, required: true }),
      phone: phone(),
      email: email(),
      delivery: oneOf(DELIVERY_METHODS, { label: 'Teslimat biçimi' }),
      address: text({ label: 'Adres', max: 200, multiline: true }),
      town: text({ label: 'İlçe', max: 40 }),
      payment: oneOf(PAYMENT_METHODS, { label: 'Ödeme biçimi' }),
      notes: text({ label: 'Not', max: 500, multiline: true }),
      consent: consent({ message: 'Siparişi vermek için gizlilik ve koşulları kabul etmelisiniz.' }),
    });
    const { values, errors } = r;
    if (spam) errors._form = spam;
    if (!errors.delivery && !errors.payment && !PAYMENT_DELIVERY[values.payment].includes(values.delivery)) {
      errors.payment = 'Bu ödeme biçimi seçtiğiniz teslimat biçimiyle kullanılamaz.';
    }
    if (!errors.delivery && values.delivery === 'adrese') {
      if (!errors.address && values.address.length < 5) errors.address = 'Adrese teslimat için adres gerekli.';
      if (!errors.town && !towns.includes(values.town)) errors.town = 'Teslimat için listeden bir ilçe seçin.';
    }

    const echo = { ...r.echo };
    const keyOk = !errors.order_key;
    const orderKey = keyOk ? values.order_key : newOrderKey(secret, ctx.visitorId);
    delete echo.order_key;

    if (Object.keys(errors).length) {
      return checkoutPage(ctx, { form: { values: echo, errors: keyOk ? errors : { ...errors, order_key: undefined, _form: errors.order_key } }, orderKey, status: 422 });
    }

    let result;
    try {
      result = placeOrder(ctx.db, {
      now: ctx.now(),
      visitorHash: ctx.visitorHash,
      ipHash: ctx.ipHash,
      orderKey: values.order_key,
      input: values,
      site,
      });
    } catch (err) {
      // Doğrulamadan geçip DB kısıtına takılan girdi 500 değil 422 olmalı
      if (!isConstraintError(err)) throw err;
      return checkoutPage(ctx, { form: { values: echo, errors: { _form: GENERIC_FORM_ERROR } }, orderKey, status: 422 });
    }
    if (result.error === 'cart_empty') {
      ctx.flash('error', 'Sepetiniz boş olduğu için sipariş verilemedi.');
      return redirect('/sepet');
    }
    if (result.error === 'stock') {
      return checkoutPage(ctx, { form: { values: echo, errors: {} }, orderKey, status: 422, stockProblems: result.problems });
    }
    return redirect('/siparis/tamam');
  });

  router.add('GET', '/siparis/tamam', (ctx) => {
    // Salt okunur: HEAD/GET yan etki üretmez. Takip kodu sipariş sonrası 15 dk boyunca her GET'te görünür, sonra yok olur.
    const state = getState(ctx.db, ctx.visitorHash, ctx.now());
    const found = state.lastOrderId ? getOrder(ctx.db, state.lastOrderId) : null;
    if (!found) return redirect('/parcalar');
    const codeOf = (orderId) => state.codes.find((c) => c.orderId === orderId)?.value;
    const code = codeOf(found.order.id) ? formatCode(codeOf(found.order.id)) : null;
    const others = state.codes
      .filter((c) => c.orderId !== found.order.id)
      .map((c) => ({ found: getOrder(ctx.db, c.orderId), code: formatCode(c.value) }))
      .filter((o) => o.found)
      .map((o) => ({ order: o.found.order, code: o.code }));
    return htmlResponse(renderDone(ctx.view(), { order: found.order, items: found.items, code, others }));
  });

  router.add('GET', '/siparis-takip', (ctx) => htmlResponse(renderTrack(ctx.view(), { form: { values: {}, errors: {} }, result: null })));

  router.add('POST', '/siparis-takip', (ctx) => {
    ctx.limit('track');
    const no = normalizeOrderNo(ctx.body.order_no);
    const code = normalizeCode(ctx.body.code);
    // Biçim hatası, bilinmeyen numara ve yanlış kod aynı yanıtı verir (numara sayımı yok).
    const result = no && code ? lookupOrder(ctx.db, no, code) : null;
    if (!result) {
      ctx.fresh();
      return htmlResponse(
        renderTrack(ctx.view(), {
          form: { values: { order_no: String(ctx.body.order_no ?? '').slice(0, 20) }, errors: { _form: 'Sipariş numarası ya da takip kodu hatalı.' } },
          result: null,
        }),
        422,
      );
    }
    return htmlResponse(renderTrack(ctx.view(), { form: null, result }));
  });
}
