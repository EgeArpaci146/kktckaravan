// Yönetici oluşturur. Varsayılan hesap/parola yoktur.
// Kullanım: node scripts/create-admin.js <kullanici-adi> [--update]
//   Terminalde parola ekranda görünmeden sorulur (iki kez). Stdin terminal değilse (otomasyon) parola
//   stdin'in ilk satırından okunur: node scripts/create-admin.js ad < parola-dosyasi
//   Parolayı komut satırı argümanı olarak ya da kabuk geçmişine yazılan komutlarla vermeyin.
import { pathToFileURL } from 'node:url';
import { loadConfig, loadDotEnv } from '../src/config.js';
import { iso, openDb } from '../src/db.js';
import { hashPassword, validateNewPassword } from '../src/security/password.js';

export const USERNAME_RE = /^[a-z0-9._-]{3,40}$/;

export async function createAdmin(db, { username, password, update = false, now = Date.now() }) {
  if (!USERNAME_RE.test(username)) throw new Error('Kullanıcı adı 3-40 karakter olmalı (küçük harf, rakam, . _ -).');
  const problem = validateNewPassword(username, password);
  if (problem) throw new Error(problem);
  const hash = await hashPassword(password);
  const existing = db.prepare('SELECT id FROM admins WHERE username = ?').get(username);
  if (existing && !update) throw new Error(`"${username}" zaten var. Parolayı değiştirmek için --update ekleyin.`);
  if (existing) {
    db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(hash, existing.id);
    db.prepare('DELETE FROM admin_login_locks WHERE admin_id = ?').run(existing.id); // kurtarma yolu: kilitler de temizlenir
    db.prepare('DELETE FROM admin_sessions WHERE admin_id = ?').run(existing.id);
    return 'updated';
  }
  db.prepare('INSERT INTO admins (username, password_hash, created_at) VALUES (?,?,?)').run(username, hash, iso(now));
  return 'created';
}

async function readPipedLine() {
  let data = '';
  for await (const chunk of process.stdin) data += chunk;
  return data.split(/\r?\n/)[0] ?? '';
}

function readHidden(prompt) {
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    let value = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const onData = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n' || c === '\u0004') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.removeListener('data', onData);
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (c === '\u0003') process.exit(130);
        if (c === '\u007f' || c === '\b') value = value.slice(0, -1);
        else value += c;
      }
    };
    process.stdin.on('data', onData);
  });
}

async function main() {
  const args = process.argv.slice(2);
  const update = args.includes('--update');
  const username = args.find((a) => !a.startsWith('--'));
  if (!username) {
    console.error('Kullanım: node scripts/create-admin.js <kullanici-adi> [--update]');
    process.exit(2);
  }
  const password = process.stdin.isTTY ? await readHidden('Parola (en az 12 karakter): ') : await readPipedLine();
  if (process.stdin.isTTY) {
    const again = await readHidden('Parola (tekrar): ');
    if (again !== password) {
      console.error('Parolalar eşleşmiyor.');
      process.exit(1);
    }
  }
  loadDotEnv();
  const config = loadConfig();
  const db = openDb(config.dbPath);
  try {
    const result = await createAdmin(db, { username, password, update });
    console.log(result === 'created' ? `Yönetici oluşturuldu: ${username}` : `Parola güncellendi: ${username}`);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
