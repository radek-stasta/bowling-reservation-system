'use strict';

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const databasePath = path.resolve(process.env.RESERVATIONS_DB_PATH || path.join(__dirname, 'data', 'reservations.sqlite'));
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
const db = new DatabaseSync(databasePath);
// Allow another server process to finish its transaction before attempting a write.
db.exec('PRAGMA busy_timeout = 5000');
db.exec(`
  CREATE TABLE IF NOT EXISTS reservations (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    start TEXT NOT NULL,
    end TEXT NOT NULL,
    lanes TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS reservations_date ON reservations(date);
`);
const findByDate = db.prepare('SELECT id, date, start, end, lanes FROM reservations WHERE date = ? ORDER BY start, id');
const insert = db.prepare('INSERT INTO reservations (id, date, start, end, lanes) VALUES (?, ?, ?, ?, ?)');

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1];
}

function minutes(value) {
  if (typeof value !== 'string' || !/^\d{2}:(00|30)$/.test(value)) return null;
  const [hours, mins] = value.split(':').map(Number);
  if (hours > 23) return null;
  return hours * 60 + mins;
}

function validReservation(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !validDate(value.date)) return false;
  const start = minutes(value.start);
  const end = minutes(value.end);
  return start !== null && end !== null && start >= 13 * 60 && end <= 22 * 60 && end - start >= 30 &&
    Array.isArray(value.lanes) && value.lanes.length > 0 &&
    value.lanes.every(lane => Number.isInteger(lane) && lane >= 1 && lane <= 4) &&
    new Set(value.lanes).size === value.lanes.length;
}

function reservationsForDate(date) {
  return findByDate.all(date).map(row => ({ ...row, lanes: JSON.parse(row.lanes) }));
}

function createReservation(input) {
  // The write lock covers both the conflict check and insertion, even across processes.
  db.exec('BEGIN IMMEDIATE');
  try {
    const conflict = reservationsForDate(input.date).some(existing =>
      existing.start < input.end && input.start < existing.end &&
      existing.lanes.some(lane => input.lanes.includes(lane))
    );
    if (conflict) {
      db.exec('ROLLBACK');
      return null;
    }
    const reservation = {
      id: randomUUID(), date: input.date, start: input.start, end: input.end,
      lanes: [...input.lanes].sort((a, b) => a - b)
    };
    insert.run(reservation.id, reservation.date, reservation.start, reservation.end, JSON.stringify(reservation.lanes));
    db.exec('COMMIT');
    return reservation;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function respond(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= 65536) chunks.push(chunk);
  }
  if (size > 65536) throw new Error('Request body is too large');
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/api/reservations') return respond(res, 404, { error: 'Not found' });
    if (req.method === 'OPTIONS') return respond(res, 200, {});
    if (req.method === 'GET') {
      const dates = url.searchParams.getAll('date');
      if (dates.length !== 1 || !validDate(dates[0])) return respond(res, 400, { error: 'Invalid date' });
      return respond(res, 200, reservationsForDate(dates[0]));
    }
    if (req.method === 'POST') {
      let input;
      try {
        input = await readJson(req);
      } catch {
        return respond(res, 400, { error: 'Invalid JSON body' });
      }
      if (!validReservation(input)) return respond(res, 400, { error: 'Invalid reservation' });
      const reservation = createReservation(input);
      if (!reservation) return respond(res, 409, { error: 'Reservation conflicts with an existing reservation' });
      return respond(res, 201, reservation);
    }
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return respond(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    console.error('Request failed:', error);
    if (!res.headersSent) respond(res, 500, { error: 'Internal server error' });
    else res.end();
  }
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Reservation server listening on port ${port}`));
