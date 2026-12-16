// Küçük yönlendirici ve yanıt yardımcıları.
export class HttpError extends Error {
  constructor(status, opts = {}) {
    super(opts.message ?? `HTTP ${status}`);
    this.status = status;
    this.allow = opts.allow;
    this.retryAfter = opts.retryAfter;
    this.closeConnection = opts.closeConnection === true;
    this.errors = opts.errors;
  }
}

// Yanıt nesneleri: { status, type, body, headers }
export const htmlResponse = (safe, status = 200) => ({
  status,
  type: 'text/html; charset=utf-8',
  body: safe.toString(),
});

export const redirect = (location, status = 303) => ({ status, headers: { Location: location }, body: '' });

export const jsonResponse = (obj, status = 200) => ({
  status,
  type: 'application/json; charset=utf-8',
  body: JSON.stringify(obj),
});

export const textResponse = (text, type = 'text/plain; charset=utf-8', status = 200) => ({ status, type, body: text });

const PARAM_PATTERNS = {
  slug: '([a-z0-9-]{1,80})',
  id: '(\\d{1,9})',
};

export function createRouter() {
  const routes = [];
  return {
    add(method, pattern, handler, opts = {}) {
      const names = [];
      const src = pattern
        .split('/')
        .map((seg) => {
          if (!seg.startsWith(':')) return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const name = seg.slice(1);
          names.push(name);
          return PARAM_PATTERNS[name];
        })
        .join('/');
      routes.push({ method, regex: new RegExp(`^${src}$`), names, handler, opts, pattern });
    },
    match(method, path) {
      for (const r of routes) {
        if (r.method !== method) continue;
        const m = r.regex.exec(path);
        if (!m) continue;
        const params = {};
        r.names.forEach((n, i) => {
          params[n] = m[i + 1];
        });
        return { route: r, params };
      }
      return null;
    },
    allowed(path) {
      const methods = new Set();
      for (const r of routes) {
        if (r.regex.test(path)) {
          methods.add(r.method);
          if (r.method === 'GET') methods.add('HEAD');
        }
      }
      return [...methods];
    },
  };
}
