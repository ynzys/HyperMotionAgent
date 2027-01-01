import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function portAvailable(port) {
  const server = createServer();
  return new Promise(resolve => {
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}
async function choosePort(preferred, unavailable, allowFallback) {
  if (!Number.isInteger(preferred) || preferred < 1024 || preferred > 65535) throw new Error('Development ports must be valid local ports');
  const last = allowFallback ? Math.min(preferred + 20, 65535) : preferred;
  for (let port = preferred; port <= last; port++) {
    if (!unavailable.has(port) && await portAvailable(port)) return port;
  }
  throw new Error(`Development port ${preferred} is busy. Stop its existing service or choose another development port.`);
}
const studioPort = await choosePort(Number(process.env.MOTION_DEV_STUDIO_PORT || 4173), new Set(), !process.env.MOTION_DEV_STUDIO_PORT);
const backendPort = await choosePort(Number(process.env.MOTION_DEV_BACKEND_PORT || studioPort + 1), new Set([studioPort]), !process.env.MOTION_DEV_BACKEND_PORT);

const backend = spawn(process.execPath, [
  '--watch', '--watch-preserve-output', '--env-file=.env.development', '--experimental-strip-types', 'server.ts',
], {
  cwd: root,
  env: { ...process.env, PORT: String(backendPort) },
  stdio: 'inherit',
});
const vite = spawn(process.execPath, [
  path.join(root, 'node_modules/vite/bin/vite.js'), '--config', 'studio/vite.config.ts',
  '--host', '127.0.0.1', '--port', String(studioPort), '--strictPort',
], {
  cwd: root,
  env: { ...process.env, MOTION_DEV_BACKEND_URL: `http://127.0.0.1:${backendPort}`, MOTION_DEV_STUDIO_PORT: String(studioPort) },
  stdio: 'inherit',
});
const children = [backend, vite];
let stopping = false;

function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
}

for (const child of children) {
  child.once('error', error => {
    console.error(error.message);
    stop(1);
  });
  child.once('exit', code => {
    if (!stopping) stop(code ?? 1);
  });
}

process.once('SIGINT', () => stop(0));
process.once('SIGTERM', () => stop(0));
console.log(`OpenMotion Studio with HMR: http://127.0.0.1:${studioPort}`);
