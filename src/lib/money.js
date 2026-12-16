export const MAX_MINOR = 100_000_000_000;

export function assertSafe(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Geçersiz tutar');
  return n;
}

export function addMinor(a, b) {
  return assertSafe(a + b);
}

export function mulMinor(a, b) {
  return assertSafe(a * b);
}

const LOCALE = 'tr-TR';
export function formatMoney(minor, currency) {
  const whole = minor % 100 === 0;
  return new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}

// Yönetimde "1.250,50", "1250,5", "1250.50" gibi TL girdileri → kuruş. Geçersizse null.
export function parsePriceToMinor(input) {
  const s = String(input ?? '').trim().replace(/\s+/g, '').replace(/(?:₺|TL|tl)$/, '');
  let normalized;
  if (s.includes(',')) {
    if (!/^\d{1,3}(\.\d{3})*,\d{1,2}$|^\d+,\d{1,2}$/.test(s)) return null;
    normalized = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    normalized = s.replace(/\./g, '');
  } else if (/^\d+(\.\d{1,2})?$/.test(s)) {
    normalized = s;
  } else {
    return null;
  }
  const [whole, frac = ''] = normalized.split('.');
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(minor) || minor < 0 || minor > MAX_MINOR) return null;
  return minor;
}

// Form alanında göstermek için: 125050 → "1250,50"
export function minorToInput(minor) {
  const whole = Math.floor(minor / 100);
  const frac = minor % 100;
  return frac === 0 ? String(whole) : `${whole},${String(frac).padStart(2, '0')}`;
}
