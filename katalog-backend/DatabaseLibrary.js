const { Pool } = require('pg');
require('dotenv').config();

// Railway (dan kebanyakan host Postgres managed lain) kasih satu connection
// string DATABASE_URL, beda sama setup lokal yang pisah per variabel
// (DB_HOST/DB_USER/dll). ssl:{rejectUnauthorized:false} dipasang pas pakai
// DATABASE_URL karena Postgres Railway pakai cert self-signed — aman dipasang
// selalu di kondisi itu (baik dari luar Railway pas migrasi data, maupun dari
// service lain DALAM Railway yang juga nerima koneksi TLS).
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } })
  : new Pool({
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
