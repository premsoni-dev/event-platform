const crypto = require('crypto');

const secret = process.env.JWT_SECRET || (globalThis.__gatherJwtSecret ??= crypto.randomBytes(32).toString('hex'));

module.exports = secret;
