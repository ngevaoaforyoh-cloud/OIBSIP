const { spawn, execFile } = require('node:child_process');
const path = require('node:path');

const root = __dirname;
const isWindows = process.platform === 'win32';
const children = [
  ['API', path.join(root, 'server')],
  ['Vite client', path.join(root, 'client')],
].map(([label, cwd]) => {
  const command = isWindows ? (process.env.ComSpec || 'cmd.exe') : 'npm';
  const args = isWindows ? ['/d', '/s', '/c', 'npm run dev'] : ['run', 'dev'];
  const child = spawn(command, args, { cwd, stdio: 'inherit', windowsHide: true });
  child.once('error', (error) => { console.error(`[${label}] failed to start: ${error.message}`); shutdown(1); });
  child.once('exit', (code) => {
    if (!stopping) {
      console.error(`[${label}] exited (${code ?? 'signal'}); stopping the other service.`);
      shutdown(code || 1);
    }
  });
  return child;
});

let stopping = false;
let exitCode = 0;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  exitCode = code;
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue;
    if (isWindows) execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
    else child.kill('SIGTERM');
  }
  const timer = setTimeout(() => process.exit(exitCode), 3000);
  timer.unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
console.log('Starting API and Vite. Press Ctrl+C to stop both.');
