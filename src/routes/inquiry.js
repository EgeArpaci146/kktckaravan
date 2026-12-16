import { HttpError, htmlResponse, redirect } from '../router.js';
import { isConstraintError } from '../db.js';
import { consent, email, phone, runSchema, text } from '../lib/validate.js';
import { getBySlug } from '../services/catalog.js';
import { createInquiry } from '../services/inquiries.js';
import { render as renderCaravan } from '../views/caravan.js';
import { render as renderContact } from '../views/contact.js';

const GENERIC_FORM_ERROR = 'Girdiğiniz bilgiler kaydedilemedi. Alanları kontrol edip yeniden deneyin.';

const baseSchema = {
  name: text({ label: 'Ad soyad', min: 2, max: 80, required: true }),
  phone: phone(),
  email: email(),
  consent: consent({ message: 'Devam etmek için gizlilik bildirimini kabul etmelisiniz.' }),
};

export function registerInquiryRoutes(router) {
  router.add('POST', '/karavanlar/:slug/talep', (ctx) => {
    const caravan = getBySlug(ctx.db, 'caravan', ctx.params.slug);
    if (!caravan) throw new HttpError(404);
    ctx.limit('inquiry');
    const spam = ctx.spamCheck();
    const r = runSchema(ctx.body, { ...baseSchema, message: text({ label: 'Mesaj', max: 1000, multiline: true }) });
    if (spam) r.errors._form = spam;
    if (Object.keys(r.errors).length) {
      ctx.fresh();
      return htmlResponse(renderCaravan(ctx.view(), { caravan, form: { values: { ...r.echo, consent: r.echo.consent }, errors: r.errors } }), 422);
    }
    try {
    createInquiry(ctx.db, {
      kind: 'karavan',
      productId: caravan.id,
      name: r.values.name,
      phone: r.values.phone,
      email: r.values.email,
      message: r.values.message,
      ipHash: ctx.ipHash,
      now: ctx.now(),
    });
    } catch (err) {
      if (!isConstraintError(err)) throw err;
      ctx.fresh();
      return htmlResponse(renderCaravan(ctx.view(), { caravan, form: { values: r.echo, errors: { _form: GENERIC_FORM_ERROR } } }), 422);
    }
    ctx.flash('ok', 'Talebiniz alındı. En kısa sürede sizi arayacağız.');
    return redirect(`/karavanlar/${caravan.slug}`);
  });

  router.add('GET', '/iletisim', (ctx) => htmlResponse(renderContact(ctx.view(), { form: { values: {}, errors: {} } })));

  router.add('POST', '/iletisim', (ctx) => {
    ctx.limit('inquiry');
    const spam = ctx.spamCheck();
    const r = runSchema(ctx.body, { ...baseSchema, message: text({ label: 'Mesaj', min: 10, max: 1000, required: true, multiline: true }) });
    if (spam) r.errors._form = spam;
    if (Object.keys(r.errors).length) {
      ctx.fresh();
      return htmlResponse(renderContact(ctx.view(), { form: { values: r.echo, errors: r.errors } }), 422);
    }
    try {
    createInquiry(ctx.db, {
      kind: 'iletisim',
      name: r.values.name,
      phone: r.values.phone,
      email: r.values.email,
      message: r.values.message,
      ipHash: ctx.ipHash,
      now: ctx.now(),
    });
    } catch (err) {
      if (!isConstraintError(err)) throw err;
      ctx.fresh();
      return htmlResponse(renderContact(ctx.view(), { form: { values: r.echo, errors: { _form: GENERIC_FORM_ERROR } } }), 422);
    }
    ctx.flash('ok', 'Mesajınız alındı. En kısa sürede size dönüş yapacağız.');
    return redirect('/iletisim');
  });
}
