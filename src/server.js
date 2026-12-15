import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool, query } from './config/database.js';
await query('SELECT 1');
const app = createApp();
const server = app.listen(env.port, '127.0.0.1', () => console.log(`${env.appName} is running at http://127.0.0.1:${env.port}`));
const cleanup = setInterval(() => query('DELETE FROM sessions WHERE expires_at<?', [Date.now()]).catch(() => {}), 30 * 60 * 1000); cleanup.unref();
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { server.close(async () => { await pool.end(); process.exit(0); }); });
