import assert from 'node:assert/strict';
import { spawn, ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { ReservationWorkflow } from '../src/app/reservation-workflow';

async function freePort(): Promise<number> {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate a local port');
  const port = address.port;
  await new Promise<void>((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()));
  return port;
}

async function waitFor(url: string): Promise<Response | undefined> {
  for (let attempt = 0; attempt < 100; attempt++) {
    try { const response = await fetch(url); if (response.ok) return response; }
    catch { /* local process is still starting */ }
    await new Promise(resolveWait => setTimeout(resolveWait, 100));
  }
  return undefined;
}

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise(resolveTimeout => { timer = setTimeout(resolveTimeout, 3000); timer.unref(); });
  child.kill('SIGTERM');
  await Promise.race([exited, timeout]);
  clearTimeout(timer!);
}

test('end-to-end: served Angular client uses its API proxy for booking, conflict and availability refresh', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'bowling-client-e2e-'));
  const apiPort = await freePort();
  const clientPort = await freePort();
  const children: ChildProcess[] = [];
  t.after(async () => {
    for (const child of children.reverse()) await stop(child);
    await rm(directory, { recursive: true, force: true });
  });

  const api = spawn(process.execPath, [resolve(process.cwd(), '..', 'server', 'server.js')], {
    cwd: process.cwd(), env: { ...process.env, PORT: String(apiPort), RESERVATIONS_DB_PATH: join(directory, 'reservations.sqlite') }, stdio: 'ignore'
  });
  children.push(api);
  assert.ok(await waitFor(`http://127.0.0.1:${apiPort}/api/reservations?date=2028-02-29`), 'local API server should start');

  const proxyFile = join(directory, 'proxy.json');
  await writeFile(proxyFile, JSON.stringify({ '/api': { target: `http://127.0.0.1:${apiPort}`, secure: false } }));
  const ng = spawn(process.execPath, [resolve('node_modules/@angular/cli/bin/ng.js'), 'serve', '--host', '127.0.0.1', '--port', String(clientPort), '--proxy-config', proxyFile], {
    cwd: process.cwd(), env: process.env, stdio: 'ignore'
  });
  children.push(ng);
  const clientOrigin = `http://127.0.0.1:${clientPort}`;
  const page = await waitFor(clientOrigin);
  assert.ok(page, 'Angular development server should serve the app');
  assert.match(await page!.text(), /<bowling-root>/);

  const clientApi = (url: string, init?: RequestInit) => fetch(new URL(url, clientOrigin), init);
  const workflow = new ReservationWorkflow(clientApi);
  await workflow.refresh('2028-02-29');
  assert.deepEqual(workflow.reservations, []);

  const groupBooking = { date: '2028-02-29', start: '15:00', end: '18:00', lanes: [1, 2, 3] };
  assert.equal(await workflow.reserve(groupBooking), true, workflow.error);
  assert.deepEqual(workflow.reservations[0].lanes, [1, 2, 3]);
  assert.match(workflow.confirmation, /15:00–18:00/);

  const secondScreen = new ReservationWorkflow(clientApi);
  await secondScreen.refresh('2028-02-29');
  assert.equal(await secondScreen.reserve({ ...groupBooking, lanes: [3, 4] }), false);
  assert.equal(secondScreen.reservations.length, 1, '409 must trigger GET and populate current availability');
  assert.deepEqual(secondScreen.reservations[0].lanes, [1, 2, 3]);
  assert.match(secondScreen.error, /obsadil/);

  assert.equal(await secondScreen.reserve({ ...groupBooking, lanes: [4] }), true);
  assert.equal(secondScreen.reservations.length, 2);
});
