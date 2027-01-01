// Rule: after a build, the pages named here really render and the admin area stays closed to visitors.
// Run after npm run build: node scripts/check-pages.mjs / /privacy
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

const HOST = '127.0.0.1';
const pages = process.argv.slice(2);
if (!pages.length) throw new Error('Name the pages to check, for example: / /privacy');

const probe = createServer().listen(0, HOST);
await once(probe, 'listening');
const { port } = probe.address();
probe.close();
await once(probe, 'close');

const next = ['node_modules/next/dist/bin/next', 'start', '-H', HOST, '-p', String(port)];
const site = spawn(process.execPath, next, { stdio: 'inherit' });
const stopped = once(site, 'exit');
const running = () => site.exitCode === null && site.signalCode === null;
const get = (path) =>
  fetch(`http://${HOST}:${port}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
const text = (html, tag) =>
  html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1].replace(/<[^>]*>/g, '').trim();

async function ready() {
  for (const end = Date.now() + 60_000; Date.now() < end; await sleep(200)) {
    if (!running()) throw new Error('The built site stopped while starting');
    try {
      return await get('/robots.txt');
    } catch (error) {
      if (error.cause?.code !== 'ECONNREFUSED') throw error;
    }
  }
  throw new Error('The built site did not start within a minute');
}

const problems = [];
try {
  await ready();
  for (const path of pages) {
    const response = await get(path);
    const html = await response.text();
    if (response.status !== 200) problems.push(`${path} answered ${response.status}, expected 200`);
    else if (!text(html, 'title')) problems.push(`${path} has no title`);
    else if (!text(html, 'h1')) problems.push(`${path} has no main heading`);
    else console.log(`ok ${path}: ${text(html, 'h1')}`);
  }
  const admin = await get('/admin');
  const target = admin.headers.get('location') ?? 'nowhere';
  if (admin.status === 307 && new URL(target, `http://${HOST}`).pathname === '/admin/login') {
    console.log('ok /admin: visitors are sent to the login page');
  } else {
    problems.push(`/admin answered ${admin.status} to ${target}, expected the login page`);
  }
  // Every admin API, with a dot in the parts that are filled in (it must not pass for a file) and with a letter
  // written another way.
  const open = ['/api/admin/login', '/api/admin/auth/logout'];
  const apis = readdirSync('src/app/api/admin', { recursive: true })
    .map((name) => `/api/admin/${name.replaceAll('\\', '/')}`)
    .filter((name) => name.endsWith('/route.ts'))
    .map((name) => name.slice(0, -'/route.ts'.length).replace(/\[+[^\]]*\]+/g, 'some.page'))
    .filter((path) => !open.includes(path));
  const before = problems.length;
  if (!apis.some((path) => path.includes('.'))) problems.push('No admin API with a filled-in part was found');
  for (const path of apis.flatMap((path) => [path, path.replace('admin', '%61dmin')])) {
    const { status } = await get(path);
    if (status !== 401) problems.push(`${path} answered ${status}, expected 401`);
  }
  if (problems.length === before) console.log(`ok /api/admin: nothing for visitors at ${apis.length} addresses`);
  if (!running()) problems.push('The built site stopped during the check');
} finally {
  if (running()) site.kill();
  await Promise.race([stopped, sleep(10_000, null, { ref: false })]);
  if (running()) site.kill('SIGKILL');
}

for (const problem of problems) console.error(`FAIL ${problem}`);
process.exitCode = problems.length ? 1 : 0;
