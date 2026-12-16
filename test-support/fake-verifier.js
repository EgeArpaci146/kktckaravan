// Denetlenebilir parola doğrulayıcı: çağrı sayısı, eşzamanlılık ve şerit bazında tutma (hold).
export function fakeVerifier({ correct = [] } = {}) {
  const f = {
    correct: new Set(correct),
    verifyCalls: [],
    dummyCalls: 0,
    active: 0,
    max: 0,
    activePublic: 0,
    maxPublic: 0,
    holdAll: false,
    holdPublic: false,
    waiters: [],
  };
  const enter = async (lane, fn) => {
    f.active += 1;
    f.max = Math.max(f.max, f.active);
    if (lane === 'public') {
      f.activePublic += 1;
      f.maxPublic = Math.max(f.maxPublic, f.activePublic);
    }
    try {
      if (f.holdAll || (f.holdPublic && lane === 'public')) await new Promise((r) => f.waiters.push(r));
      return fn();
    } finally {
      f.active -= 1;
      if (lane === 'public') f.activePublic -= 1;
    }
  };
  f.verify = (password, _hash, { lane } = {}) => {
    f.verifyCalls.push({ password, lane });
    return enter(lane, () => f.correct.has(password));
  };
  f.dummy = (_password, { lane } = {}) => {
    f.dummyCalls += 1;
    return enter(lane, () => false);
  };
  f.invocations = () => f.verifyCalls.length + f.dummyCalls;
  f.release = () => {
    f.holdAll = false;
    f.holdPublic = false;
    f.waiters.splice(0).forEach((r) => r());
  };
  return f;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, { ms = 5000, step = 10 } = {}) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await fn()) return true;
    await sleep(step);
  }
  throw new Error(`koşul sağlanmadı (${ms} ms): ${fn}`);
}
