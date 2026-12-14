import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Reservation, ReservationWorkflow } from './reservation-workflow';

const date = '2028-02-29';
const booking = { date, start: '15:00', end: '18:00', lanes: [1, 2, 3] };
const saved: Reservation = { ...booking, id: 'reservation-1' };

test('creates a multi-lane booking using the agreed POST shape and confirms it', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const workflow = new ReservationWorkflow(async (url, init) => {
    calls.push({ url, init });
    return init?.method === 'POST' ? Response.json(saved, { status: 201 }) : Response.json([]);
  });
  await workflow.refresh(date);
  assert.equal(await workflow.reserve(booking), true);
  assert.equal(calls[1].url, '/api/reservations');
  assert.equal(calls[1].init?.method, 'POST');
  assert.deepEqual(JSON.parse(String(calls[1].init?.body)), booking);
  assert.deepEqual(workflow.reservations, [saved]);
  assert.match(workflow.confirmation, /dráha 1, dráha 2, dráha 3, 15:00–18:00/);
});

test('409 reloads availability and shows a conflict instead of a confirmation', async () => {
  const updated: Reservation = { ...saved, start: '15:00', end: '16:00', lanes: [1] };
  const calls: string[] = [];
  let gets = 0;
  const workflow = new ReservationWorkflow(async (url, init) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    if (init?.method === 'POST') return Response.json({ error: 'conflict' }, { status: 409 });
    return Response.json(++gets === 1 ? [] : [updated]);
  });
  await workflow.refresh(date);
  assert.equal(await workflow.reserve(booking), false);
  assert.deepEqual(calls, [`GET /api/reservations?date=${date}`, 'POST /api/reservations', `GET /api/reservations?date=${date}`]);
  assert.deepEqual(workflow.reservations, [updated]);
  assert.match(workflow.error, /obsadil/);
  assert.equal(workflow.confirmation, '');
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test('a slower response for an old date cannot replace the current date availability', async () => {
  const oldResponse = deferred<Response>();
  const workflow = new ReservationWorkflow(url => url.includes(date) ? oldResponse.promise : Promise.resolve(Response.json([{ ...saved, date: '2028-03-01', id: 'new-day' }])));
  const oldRequest = workflow.refresh(date);
  const currentRequest = workflow.refresh('2028-03-01');
  await currentRequest;
  assert.equal(workflow.loading, false);
  assert.equal(workflow.availabilityKnown, true);
  assert.deepEqual(workflow.reservations.map(item => item.id), ['new-day']);

  oldResponse.resolve(Response.json([saved]));
  await oldRequest;
  assert.deepEqual(workflow.reservations.map(item => item.id), ['new-day']);
  assert.equal(workflow.error, '');
});

test('pending POST blocks a duplicate submission until the request settles', async () => {
  const post = deferred<Response>();
  let postCalls = 0;
  const workflow = new ReservationWorkflow((_url, init) => {
    if (init?.method === 'POST') { postCalls++; return post.promise; }
    return Promise.resolve(Response.json([]));
  });
  await workflow.refresh(date);
  const first = workflow.reserve(booking);
  assert.equal(workflow.submitting, true);
  assert.equal(await workflow.reserve(booking), false);
  assert.equal(postCalls, 1);
  post.resolve(Response.json(saved, { status: 201 }));
  assert.equal(await first, true);
  assert.equal(workflow.submitting, false);
  assert.equal(postCalls, 1);
});

test('failed availability GET remains unknown and cannot authorize a reservation', async () => {
  let postCalls = 0;
  const workflow = new ReservationWorkflow(async (_url, init) => {
    if (init?.method === 'POST') { postCalls++; return Response.json(saved, { status: 201 }); }
    return new Response('unavailable', { status: 503 });
  });
  await workflow.refresh(date);
  assert.equal(workflow.availabilityKnown, false);
  assert.equal(workflow.loading, false);
  assert.match(workflow.error, /Dostupnost se nepodařilo načíst/);
  assert.deepEqual(workflow.reservations, []);
  assert.equal(await workflow.reserve(booking), false);
  assert.equal(postCalls, 0);
});
