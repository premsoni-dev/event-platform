const router = require('express').Router();
const db = require('../config/db');

router.get('/events/:slug', async (req, res, next) => {
  try {
    const [rows] = await db.execute(
      `SELECT e.id,e.title,e.slug,e.description,e.venue,e.starts_at,e.ends_at,e.capacity,
              u.organization_name FROM events e JOIN users u ON u.id=e.user_id
       WHERE e.slug=? AND e.status='published'`, [req.params.slug]);
    if (!rows.length) return res.status(404).json({ message: 'Event not found.' });
    const [counts] = await db.execute('SELECT COUNT(*) AS total FROM registrations WHERE event_id=?', [rows[0].id]);
    res.json({ ...rows[0], registrationCount: counts[0].total });
  } catch (error) { next(error); }
});

router.post('/events/:slug/register', async (req, res, next) => {
  try {
    const { name, email, phone = '' } = req.body;
    if (![name,email].every(v => typeof v === 'string' && v.trim()))
      return res.status(400).json({ message: 'Name and email are required.' });
    const [events] = await db.execute("SELECT id,capacity FROM events WHERE slug=? AND status='published'", [req.params.slug]);
    if (!events.length) return res.status(404).json({ message: 'Event not found.' });
    const event = events[0];
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [existing] = await connection.execute('SELECT id FROM registrations WHERE event_id=? AND email=? FOR UPDATE', [event.id, email.toLowerCase().trim()]);
      if (existing.length) { await connection.rollback(); return res.status(409).json({ message: 'This email is already registered for the event.' }); }
      const [count] = await connection.execute('SELECT COUNT(*) AS total FROM registrations WHERE event_id=? FOR UPDATE', [event.id]);
      if (event.capacity && count[0].total >= event.capacity) { await connection.rollback(); return res.status(409).json({ message: 'Sorry, this event is full.' }); }
      await connection.execute('INSERT INTO registrations (event_id,name,email,phone) VALUES (?,?,?,?)', [event.id,name.trim(),email.toLowerCase().trim(),phone.trim()]);
      await connection.commit();
      res.status(201).json({ message: 'Registration successful. See you at the event!' });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  } catch (error) { next(error); }
});
module.exports = router;
