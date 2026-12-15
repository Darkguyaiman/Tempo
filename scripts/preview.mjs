// Isolated demonstration: a private MySQL in .local/mysql on port 3341, seeded with the August 2025 loading workbook.
import { startLocalMysql } from './local-mysql.mjs';
import { runDatabase } from './database-runner.mjs';
const local = await startLocalMysql();
Object.assign(process.env, { DB_HOST: '127.0.0.1', DB_PORT: String(local.port), DB_USER: 'root', DB_PASSWORD: '', DB_NAME: 'loadledger_demo', DEMO_MODE: '1', NODE_ENV: 'development', PORT: process.env.PREVIEW_PORT || '3020', SESSION_SECRET: 'loadledger-isolated-demo-session-secret-2026-only' });
const { databaseOptions } = await import('../src/config/env.js');
await runDatabase(databaseOptions, { schema: true });
const { seedDemo } = await import('./seed-demo.mjs');
await seedDemo();
await import('./build.mjs');
console.log('Demo sign-in: management@loadledger.test / LoadLedger-Demo-2026!');
await import('../src/server.js');
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => local.stop());
