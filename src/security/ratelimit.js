// Bellek içi kayan pencere hız sınırı. Anahtar sayısı sınırlı, süresi dolanlar temizlenir.
const MAX_KEYS = 50_000;
const MAX_WINDOW_MS = 24 * 60 * 60 * 1000;

export function createRateLimiter({ now = Date.now, maxKeys = MAX_KEYS } = {}) {
  const buckets = new Map(); // "ad|anahtar" → { hits: number[], windowMs }

  function prune(t) {
    for (const [k, b] of buckets) {
      const cutoff = t - b.windowMs;
      while (b.hits.length && b.hits[0] <= cutoff) b.hits.shift();
      if (b.hits.length === 0) buckets.delete(k);
    }
  }

  const timer = setInterval(() => prune(now()), 60_000);
  timer.unref();

  return {
    // → { ok, retryAfter (sn) }
    hit(name, key, limit, windowMs) {
      const t = now();
      const id = `${name}|${key}`;
      let b = buckets.get(id);
      if (!b) {
        if (buckets.size >= maxKeys) {
          prune(t);
          while (buckets.size >= maxKeys) buckets.delete(buckets.keys().next().value);
        }
        b = { hits: [], windowMs: Math.min(windowMs, MAX_WINDOW_MS) };
        buckets.set(id, b);
      }
      const cutoff = t - windowMs;
      while (b.hits.length && b.hits[0] <= cutoff) b.hits.shift();
      if (b.hits.length >= limit) {
        return { ok: false, retryAfter: Math.max(1, Math.ceil((b.hits[0] + windowMs - t) / 1000)) };
      }
      b.hits.push(t);
      return { ok: true, retryAfter: 0 };
    },
    size: () => buckets.size,
    stop: () => clearInterval(timer),
  };
}

export const LIMITS = {
  general: [300, 60_000],
  cart: [60, 60_000],
  order: [5, 10 * 60_000],
  inquiry: [5, 10 * 60_000],
  track: [10, 10 * 60_000],
  login: [10, 15 * 60_000],
};
