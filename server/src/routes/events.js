const router = require('express').Router();
const db = require('../config/db');
const auth = require('../middleware/auth');

const slugify = value => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

router.use(auth);
router.get('/', async (req, res, next) => {
  try {
    const [rows] = await db.execute(
      `SELECT e.*, (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id) AS registration_count
       FROM events e WHERE e.user_id=? ORDER BY e.created_at DESC`, [req.user.id]);
    res.json(rows);
  } catch (error) { next(error); }
});

router.post('/', async (req, res, next) => {
  try {
    const { title, description = '', venue = '', startsAt, endsAt, capacity = null, status = 'draft' } = req.body;
    if (!title || !startsAt || !endsAt) return res.status(400).json({ message: 'Title, start date and end date are required.' });
    if (new Date(endsAt) <= new Date(startsAt)) return res.status(400).json({ message: 'End date must be after start date.' });
    const safeStatus = ['draft', 'published'].includes(status) ? status : 'draft';
    const base = slugify(title) || 'event';
    const slug = `${base}-${Date.now().toString(36)}`;
    const [result] = await db.execute(
      `INSERT INTO events (user_id,title,slug,description,venue,starts_at,ends_at,capacity,status)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [req.user.id, title.trim(), slug, description, venue, startsAt, endsAt, capacity || null, safeStatus]);
    const [rows] = await db.execute('SELECT * FROM events WHERE id=? AND user_id=?', [result.insertId, req.user.id]);
    res.status(201).json(rows[0]);
  } catch (error) { next(error); }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const allowed = ['title','description','venue','startsAt','endsAt','capacity','status'];
    const fields = Object.keys(req.body).filter(key => allowed.includes(key));
    if (!fields.length) return res.status(400).json({ message: 'No editable fields provided.' });
    const columns = { title:'title', description:'description', venue:'venue', startsAt:'starts_at', endsAt:'ends_at', capacity:'capacity', status:'status' };
    const values = fields.map(key => req.body[key]);
    if (fields.includes('status') && !['draft','published','cancelled'].includes(req.body.status))
      return res.status(400).json({ message: 'Invalid event status.' });
    const sql = fields.map(key => `${columns[key]}=?`).join(', ');
    const [result] = await db.execute(`UPDATE events SET ${sql} WHERE id=? AND user_id=?`, [...values, req.params.id, req.user.id]);
    if (!result.affectedRows) return res.status(404).json({ message: 'Event not found.' });
    const [rows] = await db.execute('SELECT * FROM events WHERE id=? AND user_id=?', [req.params.id, req.user.id]);
    res.json(rows[0]);
  } catch (error) { next(error); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const [result] = await db.execute('DELETE FROM events WHERE id=? AND user_id=?', [req.params.id, req.user.id]);
    if (!result.affectedRows) return res.status(404).json({ message: 'Event not found.' });
    res.json({ message: 'Event deleted.' });
  } catch (error) { next(error); }
});

router.get('/:id/registrations', async (req, res, next) => {
  try {
    const [rows] = await db.execute(
      `SELECT r.id,r.name,r.email,r.phone,r.created_at FROM registrations r
       JOIN events e ON e.id=r.event_id WHERE e.id=? AND e.user_id=? ORDER BY r.created_at DESC`,
      [req.params.id, req.user.id]);
    res.json(rows);
  } catch (error) { next(error); }
});
module.exports = router;
