const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const jwtSecret = require('../config/jwt');

router.post('/register', async (req, res, next) => {
  try {
    const { organizationName, name, email, password } = req.body;
    if (![organizationName, name, email, password].every(v => typeof v === 'string' && v.trim()))
      return res.status(400).json({ message: 'Organization, name, email and password are required.' });
    if (password.length < 8) return res.status(400).json({ message: 'Password must contain at least 8 characters.' });
    const [existing] = await db.execute('SELECT id FROM users WHERE email = ?', [email.toLowerCase().trim()]);
    if (existing.length) return res.status(409).json({ message: 'An account with this email already exists.' });
    const passwordHash = await bcrypt.hash(password, 12);
    const [result] = await db.execute(
      'INSERT INTO users (organization_name, name, email, password_hash) VALUES (?, ?, ?, ?)',
      [organizationName.trim(), name.trim(), email.toLowerCase().trim(), passwordHash]
    );
    const user = { id: result.insertId, organizationName: organizationName.trim(), name: name.trim(), email: email.toLowerCase().trim() };
    const token = jwt.sign({ id: user.id, email: user.email }, jwtSecret, { expiresIn: '7d' });
    res.status(201).json({ token, user });
  } catch (error) { next(error); }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const [rows] = await db.execute('SELECT * FROM users WHERE email = ?', [String(email || '').toLowerCase().trim()]);
    if (!rows.length || !(await bcrypt.compare(password || '', rows[0].password_hash)))
      return res.status(401).json({ message: 'Invalid email or password.' });
    const row = rows[0];
    const token = jwt.sign({ id: row.id, email: row.email }, jwtSecret, { expiresIn: '7d' });
    res.json({ token, user: { id: row.id, organizationName: row.organization_name, name: row.name, email: row.email } });
  } catch (error) { next(error); }
});
module.exports = router;
