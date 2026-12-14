'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const serverFile = path.resolve(__dirname, '../server.js');
const endpoint = '/api/reservations';
const date = '2028-02-29';
const valid = { date, start: '15:00', end: '18:00', lanes: [1, 2, 3] };

// Port 0 lets the OS allocate a free port; expose it without changing the server.
const bootstrap = `
  const http = require('node:http');
  const createServer = http.createServer;
  http.createServer = (...args) => {
    const server = createServer(...args);
    const listen = server.listen;
    server.listen = (port, callback) => listen.call(server, port, '127.0.0.1', callback);
    server.once('listening', () => console.log('TEST_PORT=' + server.address().port));
    return server;
  };
  require(process.argv[1]);
`;

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bowling-api-test-'));
  const children = [];
  t.after(async () => {
    try {
      await Promise.all(children.map(stop));
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  async function start() {
    const child = spawn(process.execPath, ['-e', bootstrap, serverFile], {
      env: { ...process.env, PORT: '0', RESERVATIONS_DB_PATH: path.join(dir, 'reservations.sqlite') },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const processInfo = { child, exited: false };
    children.push(processInfo);
    processInfo.exit = new Promise(resolve => {
      child.once('exit', (code, signal) => {
        processInfo.exited = true;
        resolve({ code, signal });
      });
      child.once('error', () => { processInfo.exited = true; resolve(); });
    });
    let output = '';
    let errors = '';
    child.stderr.on('data', chunk => { errors += chunk; });
    processInfo.port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Server startup timed out: ${errors}`)), 10000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', (code, signal) => {
        clearTimeout(timer);
        reject(new Error(`Server exited during startup (${code}, ${signal}): ${errors}`));
      });
      child.stdout.on('data', chunk => {
        output += chunk;
        const match = /TEST_PORT=(\d+)/.exec(output);
        if (match) {
          clearTimeout(timer);
          resolve(Number(match[1]));
        }
      });
    });
    return processInfo;
  }
  return { start };
}

async function waitForExit(processInfo, timeoutMs) {
  let timer;
  const timedOut = await Promise.race([
    processInfo.exit.then(() => false),
    new Promise(resolve => { timer = setTimeout(() => resolve(true), timeoutMs); })
  ]);
  clearTimeout(timer);
  return !timedOut;
}

async function stop(processInfo) {
  if (processInfo.exited) return;
  processInfo.child.kill('SIGTERM');
  if (await waitForExit(processInfo, 5000)) return;
  processInfo.child.kill('SIGKILL');
  if (!(await waitForExit(processInfo, 5000))) {
    throw new Error(`Server process ${processInfo.child.pid} did not exit after SIGKILL`);
  }
}

function request(server, method, url, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: url }, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(text) });
        } catch (error) {
          reject(error);
        }
      });
      res.on('error', reject);
    });
    req.setTimeout(10000, () => req.destroy(new Error('Request timed out')));
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

function post(server, input) {
  return request(server, 'POST', endpoint, JSON.stringify(input));
}

function get(server, value = date) {
  return request(server, 'GET', `${endpoint}?date=${encodeURIComponent(value)}`);
}

function assertReservation(actual, expected) {
  assert.deepEqual(Object.keys(actual).sort(), ['date', 'end', 'id', 'lanes', 'start']);
  assert.match(actual.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.deepEqual({ ...actual, id: undefined }, { ...expected, id: undefined });
}

test('GET and POST return the documented JSON shape and filter by date', async t => {
  const server = await (await fixture(t)).start();
  const empty = await get(server);
  assert.equal(empty.status, 200);
  assert.match(empty.headers['content-type'], /^application\/json/);
  assert.deepEqual(empty.body, []);

  const created = await post(server, { ...valid, lanes: [3, 1, 2] });
  assert.equal(created.status, 201);
  assert.match(created.headers['content-type'], /^application\/json/);
  assertReservation(created.body, valid);
  assert.deepEqual((await get(server)).body, [created.body]);
  assert.deepEqual((await get(server, '2028-03-01')).body, []);
  assert.deepEqual(await request(server, 'GET', endpoint).then(r => [r.status, r.body]), [400, { error: 'Invalid date' }]);
  assert.equal((await request(server, 'GET', `${endpoint}?date=${date}&date=${date}`)).status, 400);
  assert.equal((await request(server, 'GET', '/missing')).status, 404);
  assert.equal((await request(server, 'PUT', endpoint)).status, 405);
});

test('rejects invalid dates, times, durations, lanes and JSON', async t => {
  const server = await (await fixture(t)).start();
  const invalidDates = ['', '2027-02-29', '1900-02-29', '2028-02-30', '2028-04-31', '0000-01-01', '2028-13-01', '2028-00-01', '2028-01-00', '2028-2-29', 20280229, null];
  for (const bad of invalidDates) {
    assert.equal((await post(server, { ...valid, date: bad })).status, 400, `POST date ${bad}`);
    assert.equal((await get(server, String(bad))).status, 400, `GET date ${bad}`);
  }
  const invalidInputs = [
    null, [], {},
    ...[
      { start: '12:30' }, { start: '12:59' }, { start: '13:01' },
      { start: '13:15' }, { start: '13:60' }, { start: '13:00:00' },
      { start: '9:00' }, { start: 1300 }, { start: '24:00' },
      { end: '22:30' }, { end: '23:00' }, { end: '24:00' },
      { end: '17:59' }, { end: '15:00' }, { end: '14:30' },
      { start: '22:00', end: '22:00' },
      { lanes: [] }, { lanes: [0] }, { lanes: [5] }, { lanes: [-1] },
      { lanes: [1, 1] }, { lanes: [1, 5] }, { lanes: [1.5] },
      { lanes: ['1'] }, { lanes: null }, { lanes: 1 }
    ].map(fields => ({ ...valid, ...fields }))
  ];
  for (const input of invalidInputs) {
    const response = await post(server, input);
    assert.equal(response.status, 400, JSON.stringify(input));
    assert.deepEqual(response.body, { error: 'Invalid reservation' });
  }
  for (const body of ['{', '', ' '.repeat(65537)]) {
    const response = await request(server, 'POST', endpoint, body);
    assert.equal(response.status, 400);
    assert.deepEqual(response.body, { error: 'Invalid JSON body' });
  }
  assert.deepEqual((await get(server)).body, []);
});

test('accepts each half-hour slot from 13:00 through 22:00 and lanes 1–4', async t => {
  const server = await (await fixture(t)).start();
  const created = [];
  const time = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  for (let start = 13 * 60; start < 22 * 60; start += 30) {
    const input = { date, start: time(start), end: time(start + 30), lanes: [((start - 13 * 60) / 30) % 4 + 1] };
    const response = await post(server, input);
    assert.equal(response.status, 201, JSON.stringify(input));
    assertReservation(response.body, input);
    created.push(response.body);
  }
  assert.deepEqual((await get(server)).body, created);
  const adjacent = await post(server, { date, start: '13:30', end: '14:00', lanes: [1] });
  assert.equal(adjacent.status, 201);
  for (const [reservationDate, end] of [['2028-03-01', '14:00'], ['2028-03-02', '14:30'], ['2028-03-03', '22:00']]) {
    const input = { date: reservationDate, start: '13:00', end, lanes: [4] };
    const response = await post(server, input);
    assert.equal(response.status, 201);
    assertReservation(response.body, input);
  }
});

test('multiple lanes conflict on any shared lane but not on other dates or adjacent intervals', async t => {
  const server = await (await fixture(t)).start();
  assert.equal((await post(server, valid)).status, 201);
  const conflict = await post(server, { ...valid, start: '17:30', end: '18:30', lanes: [3, 4] });
  assert.equal(conflict.status, 409);
  assert.deepEqual(conflict.body, { error: 'Reservation conflicts with an existing reservation' });
  assert.equal((await post(server, { ...valid, lanes: [4] })).status, 201);
  assert.equal((await post(server, { ...valid, date: '2028-03-01' })).status, 201);
  assert.equal((await post(server, { ...valid, start: '18:00', end: '18:30' })).status, 201);
  assert.equal((await get(server)).body.length, 3);
});

test('reservations persist after the server process restarts', async t => {
  const env = await fixture(t);
  const first = await env.start();
  const created = await post(first, valid);
  assert.equal(created.status, 201);
  await stop(first);
  const restarted = await env.start();
  assert.deepEqual((await get(restarted)).body, [created.body]);
  assert.equal((await post(restarted, valid)).status, 409);
});

test('concurrent requests across server processes are atomic', async t => {
  const env = await fixture(t);
  const first = await env.start();
  const second = await env.start();
  const conflicting = await Promise.all([
    post(first, valid),
    post(second, { ...valid, lanes: [3, 4] })
  ]);
  assert.deepEqual(conflicting.map(r => r.status).sort(), [201, 409]);
  const winner = conflicting.find(r => r.status === 201).body;
  assert.deepEqual((await get(first)).body, [winner]);
  assert.deepEqual((await get(second)).body, [winner]);

  const nonconflicting = await Promise.all([
    post(first, { ...valid, start: '18:00', end: '18:30', lanes: [1, 2] }),
    post(second, { ...valid, start: '18:00', end: '18:30', lanes: [3, 4] })
  ]);
  assert.deepEqual(nonconflicting.map(r => r.status), [201, 201]);
  const saved = (await get(first)).body;
  assert.equal(saved.length, 3);
  for (const result of nonconflicting) assert.ok(saved.some(item => item.id === result.body.id));
});
