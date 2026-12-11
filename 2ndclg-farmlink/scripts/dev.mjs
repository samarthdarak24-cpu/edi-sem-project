// Start the complete KisanNexus local stack with one command.
//
//   npm run dev:all        (or: npm start)
//
// No extra package is needed: this spawns the Express/Prisma API and the Vite
// dev server as child processes, prefixes their output, and shuts both down
// cleanly on Ctrl+C. Both processes inherit the repo-root .env, which Vite
// reads for the proxy target (API_PROXY_TARGET / VITE_API_ORIGIN).
//
// Prerequisites: npm run setup  (installs both packages + generates Prisma client)

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = path.join(root, 'server');
const children = [];
let shuttingDown = false;

function checkPrerequisites() {
  const missing = [];
  if (!fs.existsSync(path.join(root, 'node_modules'))) missing.push('root node_modules');
  if (!fs.existsSync(path.join(apiDir, 'node_modules'))) missing.push('server/node_modules');
  if (!fs.existsSync(path.join(root, '.env'))) missing.push('.env');
  if (!fs.existsSync(path.join(apiDir, '.env'))) missing.push('server/.env');
  if (missing.length) {
    console.error('Missing setup:', missing.join(', '));
    console.error('Run: npm run setup');
    process.exit(1);
  }
}

function run(label, command, args, cwd) {
  const child = spawn(command, args, {
    cwd,
    env: process.env,
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(child);

  const prefix = `[${label}] `;
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => {
      const text = String(chunk).replace(/\r/g, '');
      for (const line of text.split('\n')) {
        if (line.trim()) process.stdout.write(prefix + line + '\n');
      }
    });
  }

  child.on('exit', (code) => {
    if (shuttingDown) return;
    console.error(`${prefix}exited with code ${code}. Stopping the other process.`);
    shutdown(code ?? 1);
  });
  return child;
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
  setTimeout(() => process.exit(code), 400);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

checkPrerequisites();

console.log('Starting KisanNexus…');
console.log('  API   http://localhost:3011  (/api/health)');
console.log('  Web   http://localhost:5173');
console.log('  Demo logins: farmer@demo.com / buyer@demo.com / fpo@demo.com / admin@demo.com  (password123)');
console.log('Press Ctrl+C to stop both.\n');

run('api', process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'dev'], apiDir);
run('web', process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'dev'], root);
