'use strict'
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app, request, loginAs } = require('./helpers');

test('PIN salah ditolak, gak dapet role', async () => {
  const res = await request(app).post('/auth/login').send({ pin: '0000' });
  assert.equal(res.body.success, false);
});

test('PIN produk yang bener -> role produk + cookie sesi', async () => {
  const res = await request(app).post('/auth/login').send({ pin: process.env.PIN_PRODUK });
  assert.equal(res.body.success, true);
  assert.equal(res.body.role, 'produk');
  assert.ok(res.headers['set-cookie'], 'harus ada cookie sesi yang di-set');
});

test('endpoint requireRole nolak request tanpa login sama sekali (401)', async () => {
  const res = await request(app).post('/katalog/add_category').send({ nama: 'ShouldNeverBeCreated' });
  assert.equal(res.status, 401);
});

test('endpoint requireRole("produk") nolak session role lain (pesanan)', async () => {
  const pesanan = await loginAs('pesanan');
  const res = await pesanan.post('/katalog/add_category').send({ nama: 'ShouldNeverBeCreatedEither' });
  assert.equal(res.status, 401);
});

test('/auth/me balikin role null kalau belum login', async () => {
  const res = await request(app).post('/auth/me').send();
  assert.equal(res.body.role, null);
});

test('/auth/me balikin role yang bener setelah login', async () => {
  const dapur = await loginAs('dapur');
  const res = await dapur.post('/auth/me').send();
  assert.equal(res.body.role, 'dapur');
});

test('/auth/logout ngilangin sesi — request berikutnya balik ke 401', async () => {
  const produk = await loginAs('produk');
  await produk.post('/auth/logout').send();
  const res = await produk.post('/katalog/add_category').send({ nama: 'ShouldFailAfterLogout' });
  assert.equal(res.status, 401);
});
