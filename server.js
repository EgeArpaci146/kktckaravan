import { loadConfig, loadDotEnv } from './src/config.js';
import { openDb } from './src/db.js';
import { createApp, createHttpServer } from './src/app.js';

loadDotEnv();

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
for (const w of config.warnings) config.logger({ level: 'warn', message: w });

const db = openDb(config.dbPath);
const app = createApp({ db, config });
app.cleanup();
app.startMaintenance();

const server = createHttpServer(app);
server.listen(config.port, config.host, () => {
  config.logger({ level: 'info', message: 'dinleniyor', host: config.host, port: server.address().port, production: config.production });
});

let closing = false;
function shutdown(reason, code = 0) {
  if (closing) return;
  closing = true;
  config.logger({ level: 'info', message: 'kapanıyor', reason });
  const force = setTimeout(() => process.exit(code || 1), 10_000);
  force.unref();
  server.close(() => {
    try {
      app.close();
      db.close();
    } catch {
      // kapanışta kaynak zaten serbest kalmış olabilir
    }
    process.exit(code);
  });
  server.closeIdleConnections();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('uncaughtException', (err) => {
  config.logger({ level: 'fatal', message: String(err?.message), stack: String(err?.stack ?? '').slice(0, 2000) });
  shutdown('uncaughtException', 1);
});
process.on('unhandledRejection', (err) => {
  config.logger({ level: 'fatal', message: String(err?.message ?? err), stack: String(err?.stack ?? '').slice(0, 2000) });
  shutdown('unhandledRejection', 1);
});
