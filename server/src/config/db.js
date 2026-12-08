const mysql = require('mysql2/promise');
require('dotenv').config();

function createMockDb() {
  console.warn('[AI Studio] Using in-memory database mock');

  let nextUserId = 1;
  let nextEventId = 1;
  let nextRegId = 1;

  const users = [];
  const events = [];
  const registrations = [];

  const nowSql = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

  async function execute(sql, params = []) {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (/^SELECT 1$/i.test(normalized)) {
      return [[{ 1: 1 }]];
    }

    // Users
    if (/^SELECT id FROM users WHERE email = \?$/i.test(normalized)) {
      const email = String(params[0] || '').toLowerCase();
      const rows = users.filter(u => u.email === email).map(u => ({ id: u.id }));
      return [rows];
    }

    if (/^SELECT \* FROM users WHERE email = \?$/i.test(normalized)) {
      const email = String(params[0] || '').toLowerCase();
      const rows = users.filter(u => u.email === email).map(u => ({ ...u }));
      return [rows];
    }

    if (/^INSERT INTO users/i.test(normalized)) {
      const [organization_name, name, email, password_hash] = params;
      if (users.some(u => u.email === email)) {
        const err = new Error('Duplicate entry');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }
      const id = nextUserId++;
      users.push({
        id,
        organization_name,
        name,
        email,
        password_hash,
        created_at: nowSql(),
      });
      return [{ insertId: id, affectedRows: 1 }];
    }

    // Events (organizer)
    if (/FROM events e WHERE e\.user_id=\?/i.test(normalized)) {
      const userId = Number(params[0]);
      const rows = events
        .filter(e => e.user_id === userId)
        .sort((a, b) => b.id - a.id)
        .map(e => ({
          ...e,
          registration_count: registrations.filter(r => r.event_id === e.id).length,
        }));
      return [rows];
    }

    if (/^INSERT INTO events/i.test(normalized)) {
      const [user_id, title, slug, description, venue, starts_at, ends_at, capacity, status] = params;
      const id = nextEventId++;
      const ts = nowSql();
      events.push({
        id,
        user_id: Number(user_id),
        title,
        slug,
        description,
        venue,
        starts_at,
        ends_at,
        capacity: capacity !== null && capacity !== undefined ? Number(capacity) : null,
        status,
        created_at: ts,
        updated_at: ts,
      });
      return [{ insertId: id, affectedRows: 1 }];
    }

    if (/^SELECT \* FROM events WHERE id=\? AND user_id=\?$/i.test(normalized)) {
      const id = Number(params[0]);
      const userId = Number(params[1]);
      const rows = events.filter(e => e.id === id && e.user_id === userId).map(e => ({ ...e }));
      return [rows];
    }

    if (/^UPDATE events SET /i.test(normalized)) {
      const id = Number(params[params.length - 2]);
      const userId = Number(params[params.length - 1]);
      const event = events.find(e => e.id === id && e.user_id === userId);
      if (!event) return [{ affectedRows: 0 }];

      const setMatch = normalized.match(/^UPDATE events SET (.+) WHERE id=\? AND user_id=\?$/i);
      if (setMatch) {
        const cols = setMatch[1].split(',').map(s => s.split('=')[0].trim());
        cols.forEach((col, idx) => {
          event[col] = params[idx];
        });
        event.updated_at = nowSql();
      }
      return [{ affectedRows: 1 }];
    }

    if (/^DELETE FROM events WHERE id=\? AND user_id=\?$/i.test(normalized)) {
      const id = Number(params[0]);
      const userId = Number(params[1]);
      const idx = events.findIndex(e => e.id === id && e.user_id === userId);
      if (idx === -1) return [{ affectedRows: 0 }];
      events.splice(idx, 1);
      for (let i = registrations.length - 1; i >= 0; i--) {
        if (registrations[i].event_id === id) registrations.splice(i, 1);
      }
      return [{ affectedRows: 1 }];
    }

    if (/FROM registrations r JOIN events e ON e\.id=r\.event_id/i.test(normalized)) {
      const eventId = Number(params[0]);
      const userId = Number(params[1]);
      const event = events.find(e => e.id === eventId && e.user_id === userId);
      if (!event) return [[]];
      const rows = registrations
        .filter(r => r.event_id === eventId)
        .sort((a, b) => b.id - a.id)
        .map(({ id, name, email, phone, created_at }) => ({ id, name, email, phone, created_at }));
      return [rows];
    }

    // Public routes
    if (/JOIN users u ON u\.id=e\.user_id WHERE e\.slug=\? AND e\.status='published'/i.test(normalized)) {
      const slug = String(params[0] || '');
      const event = events.find(e => e.slug === slug && e.status === 'published');
      if (!event) return [[]];
      const user = users.find(u => u.id === event.user_id);
      return [[{
        id: event.id,
        title: event.title,
        slug: event.slug,
        description: event.description,
        venue: event.venue,
        starts_at: event.starts_at,
        ends_at: event.ends_at,
        capacity: event.capacity,
        organization_name: user ? user.organization_name : 'Organization',
      }]];
    }

    if (/^SELECT id,capacity FROM events WHERE slug=\? AND status='published'$/i.test(normalized)) {
      const slug = String(params[0] || '');
      const event = events.find(e => e.slug === slug && e.status === 'published');
      if (!event) return [[]];
      return [[{ id: event.id, capacity: event.capacity }]];
    }

    if (/^SELECT COUNT\(\*\) AS total FROM registrations WHERE event_id=\?/i.test(normalized)) {
      const eventId = Number(params[0]);
      const total = registrations.filter(r => r.event_id === eventId).length;
      return [[{ total }]];
    }

    if (/^SELECT id FROM registrations WHERE event_id=\? AND email=\?/i.test(normalized)) {
      const eventId = Number(params[0]);
      const email = String(params[1] || '').toLowerCase();
      const rows = registrations
        .filter(r => r.event_id === eventId && r.email === email)
        .map(r => ({ id: r.id }));
      return [rows];
    }

    if (/^INSERT INTO registrations/i.test(normalized)) {
      const [event_id, name, email, phone] = params;
      const eventId = Number(event_id);
      if (registrations.some(r => r.event_id === eventId && r.email === email)) {
        const err = new Error('Duplicate entry');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }
      const id = nextRegId++;
      registrations.push({
        id,
        event_id: eventId,
        name,
        email,
        phone: phone || '',
        created_at: nowSql(),
      });
      return [{ insertId: id, affectedRows: 1 }];
    }

    return [[]];
  }

  return {
    query: execute,
    execute,
    getConnection: async () => ({
      beginTransaction: async () => {},
      execute,
      query: execute,
      commit: async () => {},
      rollback: async () => {},
      release: () => {},
    }),
  };
}

const mockDb = createMockDb();
let activeDb = null;

async function resolveDb() {
  if (activeDb) return activeDb;

  const host = (process.env.DB_HOST || '').trim();
  if (!host) {
    activeDb = mockDb;
    return activeDb;
  }

  try {
    const pool = mysql.createPool({
      host,
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'event_platform',
      waitForConnections: true,
      connectionLimit: 10,
      connectTimeout: 2000,
      dateStrings: true,
      ...(process.env.DB_SSL === 'true' ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {}),
    });
    await pool.query('SELECT 1');
    activeDb = pool;
  } catch (err) {
    console.warn('[AI Studio] MySQL unavailable — falling back to in-memory database mock:', err.message);
    activeDb = mockDb;
  }
  return activeDb;
}

module.exports = {
  query: async (...args) => (await resolveDb()).query(...args),
  execute: async (...args) => (await resolveDb()).execute(...args),
  getConnection: async () => (await resolveDb()).getConnection(),
};
