import { iso } from '../db.js';

// detail PII (telefon, e-posta, ad, parola) içermez.
export function audit(db, now, { actor = 'anon', action, target = null, detail = null, ipHash = null }) {
  db.prepare('INSERT INTO audit_log (at, actor, action, target, detail_json, ip_hash) VALUES (?,?,?,?,?,?)').run(
    iso(now),
    actor,
    action,
    target === null ? null : String(target),
    detail === null ? null : JSON.stringify(detail),
    ipHash,
  );
}
