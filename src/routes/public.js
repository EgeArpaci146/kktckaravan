import { HttpError, htmlResponse, jsonResponse, textResponse } from '../router.js';
import { BED_FILTERS, getBySlug, homePartGroups, listCaravans, listParts, PART_CATEGORIES } from '../services/catalog.js';
import { render as renderHome } from '../views/home.js';
import { render as renderCaravans } from '../views/caravans-list.js';
import { render as renderCaravan } from '../views/caravan.js';
import { render as renderParts } from '../views/parts-list.js';
import { render as renderPart } from '../views/part.js';
import { render as renderVisit } from '../views/visit.js';
import { PAYMENT_LABELS } from '../services/orders.js';
import { renderPrivacy, renderTerms, renderPhotoCredits } from '../views/legal.js';

const q = (ctx, key) => (ctx.query.get(key) ?? '').normalize('NFC').trim();

export function registerPublicRoutes(router) {
  router.add('GET', '/', (ctx) => {
    const caravans = listCaravans(ctx.db, {}).slice(0, 3);
    return htmlResponse(renderHome(ctx.view(), { caravans, partGroups: homePartGroups(ctx.db) }));
  });

  router.add('GET', '/karavanlar', (ctx) => {
    const yatakRaw = q(ctx, 'yatak');
    const yatak = /^\d$/.test(yatakRaw) && BED_FILTERS.includes(Number(yatakRaw)) ? Number(yatakRaw) : undefined;
    const siralama = q(ctx, 'siralama');
    const caravans = listCaravans(ctx.db, { yatak, siralama });
    return htmlResponse(renderCaravans(ctx.view(), { caravans, yatak, siralama, bedFilters: BED_FILTERS }));
  });

  router.add('GET', '/karavanlar/:slug', (ctx) => {
    const caravan = getBySlug(ctx.db, 'caravan', ctx.params.slug);
    if (!caravan) throw new HttpError(404);
    return htmlResponse(renderCaravan(ctx.view(), { caravan, form: { values: {}, errors: {} } }));
  });

  router.add('GET', '/parcalar', (ctx) => {
    const kategoriRaw = q(ctx, 'kategori');
    const kategori = PART_CATEGORIES.some((c) => c.slug === kategoriRaw) ? kategoriRaw : '';
    const sayfaRaw = q(ctx, 'sayfa');
    const result = listParts(ctx.db, {
      kategori,
      q: q(ctx, 'q').slice(0, 60),
      sayfa: /^\d{1,4}$/.test(sayfaRaw) ? Number(sayfaRaw) : 1,
    });
    return htmlResponse(renderParts(ctx.view(), { result, kategori }));
  });

  router.add('GET', '/parcalar/:slug', (ctx) => {
    const part = getBySlug(ctx.db, 'part', ctx.params.slug);
    if (!part) throw new HttpError(404);
    return htmlResponse(renderPart(ctx.view(), { part, form: { values: {}, errors: {} } }));
  });

  router.add('GET', '/ziyaret', (ctx) => {
    const { hours, delivery } = ctx.config.site;
    return htmlResponse(
      renderVisit(ctx.view(), {
        hours: { assumed: hours.assumed === true, rows: hours.rows },
        delivery: {
          assumed: delivery.assumed === true,
          pickupMinor: delivery.pickup_minor,
          towns: Object.entries(delivery.fees_minor).map(([name, feeMinor]) => ({ name, feeMinor })),
        },
        payments: Object.entries(PAYMENT_LABELS).map(([value, label]) => ({ value, label })),
      }),
    );
  });

  router.add('GET', '/gizlilik', (ctx) => htmlResponse(renderPrivacy(ctx.view())));
  router.add('GET', '/kosullar', (ctx) => htmlResponse(renderTerms(ctx.view())));
  router.add('GET', '/foto-kaynaklari', (ctx) => htmlResponse(renderPhotoCredits(ctx.view())));

  router.add(
    'GET',
    '/healthz',
    (ctx) => {
      ctx.db.prepare('SELECT 1 AS ok').get();
      return jsonResponse({ ok: true });
    },
    { visitor: false },
  );

  router.add(
    'GET',
    '/robots.txt',
    () => textResponse('User-agent: *\nDisallow: /yonetim\nDisallow: /sepet\nDisallow: /siparis\n'),
    { visitor: false },
  );
}
