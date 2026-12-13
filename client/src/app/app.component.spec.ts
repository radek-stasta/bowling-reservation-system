import '@angular/compiler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppComponent } from './app.component';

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
