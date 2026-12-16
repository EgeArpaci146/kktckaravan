// Merkezî girdi doğrulama. İşleyiciler yalnızca şemada adı geçen alanları okur (toplu atama yok).

const ok = (value) => ({ value });
const bad = (error) => ({ error });

export function text({ label, min = 0, max, required = false, multiline = false }) {
  return (raw) => {
    let v = String(raw ?? '');
    if (multiline) v = v.replace(/\r\n?/g, '\n');
    else if (/[\r\n\t]/.test(v)) v = v.replace(/[\r\n\t]+/g, ' ');
    v = v.trim();
    if (!v) return required ? bad(`${label} gerekli.`) : ok('');
    const len = [...v].length; // DB CHECK kod noktası sayar (UTF-16 birimi değil)
    if (len < min) return bad(`${label} en az ${min} karakter olmalı.`);
    if (len > max) return bad(`${label} en çok ${max} karakter olabilir.`);
    return ok(v);
  };
}

// +90 533 123 45 67 · 0533 123 45 67 · 0392 123 45 67 → boşluksuz, isteğe bağlı baştaki +
export function phone({ label = 'Telefon' } = {}) {
  return (raw) => {
    const v = String(raw ?? '').trim();
    if (!v) return bad(`${label} gerekli.`);
    if (!/^\+?[\d\s().-]+$/.test(v)) return bad(`${label} yalnızca rakam, boşluk ve + içerebilir.`);
    const cleaned = v.replace(/[\s().-]/g, '');
    if (!/^\+?\d{10,15}$/.test(cleaned) || cleaned.indexOf('+') > 0) {
      return bad(`${label} 10 ile 15 rakam arasında olmalı.`);
    }
    return ok(cleaned);
  };
}

export function email({ label = 'E-posta' } = {}) {
  return (raw) => {
    const v = String(raw ?? '').trim();
    if (!v) return ok('');
    if ([...v].length > 120) return bad(`${label} en çok 120 karakter olabilir.`);
    if (!/^[^\s@<>"',;:\\()[\]]+@[^\s@<>"',;:\\()[\]]+\.[^\s@<>"',;:\\()[\]]{2,}$/.test(v) || /\.\./.test(v) || v.startsWith('.')) {
      return bad(`${label} geçerli bir adres olmalı.`);
    }
    return ok(v);
  };
}

export function consent({ message = 'Devam etmek için onay vermelisiniz.' } = {}) {
  return (raw) => (raw === '1' || raw === 'on' ? ok(true) : bad(message));
}

export function oneOf(list, { label, required = true } = {}) {
  return (raw) => {
    const v = String(raw ?? '');
    if (!v && !required) return ok('');
    return list.includes(v) ? ok(v) : bad(`${label} için geçerli bir seçim yapın.`);
  };
}

// Katı tamsayı: yalnızca ondalıksız rakamlar ("1.5", "1e9", "abc", "" reddedilir).
export function intRange({ label, min, max }) {
  return (raw) => {
    const v = String(raw ?? '').trim();
    if (!/^-?\d{1,9}$/.test(v)) return bad(`${label} bir tam sayı olmalı.`);
    const n = Number(v);
    if (n < min || n > max) return bad(`${label} ${min} ile ${max} arasında olmalı.`);
    return ok(n);
  };
}

export function runSchema(input, schema) {
  const values = {};
  const errors = {};
  const echo = {};
  for (const [key, fn] of Object.entries(schema)) {
    const raw = input[key] ?? '';
    echo[key] = raw;
    const r = fn(raw, input);
    if (r.error) errors[key] = r.error;
    else values[key] = r.value;
  }
  return { values, errors, echo, ok: Object.keys(errors).length === 0 };
}

const SLUG_RE = /^[a-z0-9-]{1,80}$/;
export const isSlug = (s) => typeof s === 'string' && SLUG_RE.test(s);

export function pick(map, key, fallback) {
  return typeof key === 'string' && Object.hasOwn(map, key) ? map[key] : fallback;
}
