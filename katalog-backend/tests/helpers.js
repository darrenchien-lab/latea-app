'use strict'
// NODE_ENV=test HARUS di-set sebelum request pertama ke /auth/login —
// dibaca oleh loginLimiter (routes/auth.js) buat skip rate-limit pas testing.
process.env.NODE_ENV = 'test';

const request = require('supertest');
const app = require('../app');

const PIN_ENV_KEY = { produk: 'PIN_PRODUK', pesanan: 'PIN_PESANAN', dapur: 'PIN_DAPUR' };

// Login sekali, balikin supertest agent yang otomatis nyimpen & ngirim ulang
// cookie sesi di tiap request berikutnya — persis kayak browser beneran.
async function loginAs(role) {
  const pin = process.env[PIN_ENV_KEY[role]];
  if (!pin) throw new Error(`PIN untuk role "${role}" gak ketemu di .env (cek ${PIN_ENV_KEY[role]})`);
  const agent = request.agent(app);
  const res = await agent.post('/auth/login').send({ pin });
  if (!res.body.success) throw new Error(`Gagal login sebagai ${role}: ${JSON.stringify(res.body)}`);
  return agent;
}

module.exports = { app, request, loginAs };
