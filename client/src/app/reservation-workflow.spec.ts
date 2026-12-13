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
    return Response.json(saved, { status: 201 });
  });
  assert.equal(await workflow.reserve(booking), true);
  assert.equal(calls[0].url, '/api/reservations');
  assert.equal(calls[0].init?.method, 'POST');
  assert.deepEqual(JSON.parse(String(calls[0].init?.body)), booking);
  assert.deepEqual(workflow.reservations, [saved]);
  assert.match(workflow.confirmation, /dráha 1, dráha 2, dráha 3, 15:00–18:00/);
});

test('409 reloads availability and shows a conflict instead of a confirmation', async () => {
  const updated: Reservation = { ...saved, start: '15:00', end: '16:00', lanes: [1] };
  const calls: string[] = [];
  const workflow = new ReservationWorkflow(async (url, init) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    if (init?.method === 'POST') return Response.json({ error: 'conflict' }, { status: 409 });
    return Response.json([updated]);
  });
  assert.equal(await workflow.reserve(booking), false);
  assert.deepEqual(calls, ['POST /api/reservations', `GET /api/reservations?date=${date}`]);
  assert.deepEqual(workflow.reservations, [updated]);
  assert.match(workflow.error, /obsadil/);
  assert.equal(workflow.confirmation, '');
});
