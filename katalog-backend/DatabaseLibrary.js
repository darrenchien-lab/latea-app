const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

const executeSQLPromise = async (sql, parameter) => {
  const client = await pool.connect();
  try {
    const result = await client.query(sql, parameter);
    return result;
  } finally {
    client.release();
  }
};

// Dipakai buat create_order — insert order + banyak order_items harus
// atomik (semua berhasil atau semua batal), gak boleh ada kondisi order
// kesimpen tapi sebagian item-nya gagal gara-gara error di tengah jalan
const executeTransaction = async (callback) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

module.exports = { executeSQLPromise, executeTransaction };
