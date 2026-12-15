import { spawn } from 'node:child_process';
await import('./build.mjs');
const child = spawn(process.execPath, ['--watch', 'src/server.js'], { stdio: 'inherit', windowsHide: true });
child.on('exit', code => process.exit(code || 0));
