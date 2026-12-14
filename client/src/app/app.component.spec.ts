import '@angular/compiler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppComponent } from './app.component';
import { ReservationWorkflow } from './reservation-workflow';

test('booking controls expose half-hour starts and durations that always end by 22:00', () => {
  const app = new AppComponent();
  assert.equal(app.startTimes.length, 18);
  assert.equal(app.startTimes[0], '13:00');
  assert.equal(app.startTimes.at(-1), '21:30');
  app.start = '15:00';
  app.adjustDuration();
  assert.deepEqual(app.durations.slice(0, 3), [30, 60, 90]);
  assert.equal(app.durations.at(-1), 420);
  app.start = '21:30';
  app.adjustDuration();
  assert.deepEqual(app.durations, [30]);
});

test('lane selection and availability account for overlaps but allow adjacent times', () => {
  const app = new AppComponent();
  app.start = '15:00';
  app.duration = 210;
  app.workflow.reservations = [{ id: 'existing', date: app.date, start: '18:00', end: '19:00', lanes: [3] }];
  app.selectedLanes = [1, 2];
  assert.equal(app.selectedIsBusy, false);
  app.toggleLane(3);
  assert.deepEqual(app.selectedLanes, [1, 2, 3]);
  assert.equal(app.selectedIsBusy, true);
  app.start = '19:00';
  assert.equal(app.selectedIsBusy, false);
});


test('unknown availability blocks reservation; an in-flight submit locks form state and rejects repeats', async () => {
  const app = new AppComponent();
  assert.equal(app.canSubmit, false);
  assert.match(app.availabilityText, /Dostupnost není ověřená/);
  assert.equal(app.laneState(1), 'Neověřeno');
  let finish!: (response: Response) => void;
  let posts = 0;
  app.workflow = new ReservationWorkflow((_url, init) => {
    if (init?.method === 'POST') { posts++; return new Promise(resolve => { finish = resolve; }); }
    return Promise.resolve(Response.json([]));
  });
  await app.workflow.refresh(app.date);
  assert.equal(app.canSubmit, true);
  const first = app.submit();
  assert.equal(app.formLocked, true);
  assert.equal(app.canSubmit, false);
  await app.submit();
  assert.equal(posts, 1);
  finish(Response.json({ id: 'app-created', date: app.date, start: app.start, end: '16:00', lanes: [1] }, { status: 201 }));
  await first;
  assert.equal(app.formLocked, false);
});
