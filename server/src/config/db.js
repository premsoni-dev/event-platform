const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'event_platform',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
  // Managed cloud MySQL (TiDB Cloud, PlanetScale, Aiven...) requires TLS. Set DB_SSL=true there.
  ...(process.env.DB_SSL === 'true' ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {})
});

module.exports = pool;
