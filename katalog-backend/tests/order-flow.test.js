'use strict'
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, request, loginAs } = require('./helpers');
const { executeSQLPromise } = require('../DatabaseLibrary');

const TEST_PREFIX = 'AutoTest';
let drinkProduct;
let foodProduct;

// Pinjem 1 produk dari kategori perlu_dapur=false (minuman) dan 1 dari
// perlu_dapur=true (makanan) yang UDAH ada di database — gak bikin kategori
// baru sendiri, biar gak perlu logic cleanup kategori (gak ada delete_category).
before(async () => {
  const drinkCat = await executeSQLPromise('SELECT id FROM categories WHERE perlu_dapur = false LIMIT 1');
  const foodCat = await executeSQLPromise('SELECT id FROM categories WHERE perlu_dapur = true LIMIT 1');
  assert.ok(drinkCat.rows[0], 'Butuh minimal 1 kategori perlu_dapur=false di database buat jalanin test ini');
  assert.ok(foodCat.rows[0], 'Butuh minimal 1 kategori perlu_dapur=true di database buat jalanin test ini');

  const drinkProd = await executeSQLPromise(
    "SELECT nama, harga FROM products WHERE kategori_id = $1 AND stok != 'Habis' LIMIT 1",
    [drinkCat.rows[0].id]
  );
  const foodProd = await executeSQLPromise(
    "SELECT nama, harga FROM products WHERE kategori_id = $1 AND stok != 'Habis' LIMIT 1",
    [foodCat.rows[0].id]
  );
  assert.ok(drinkProd.rows[0], 'Butuh minimal 1 produk tersedia di kategori minuman');
  assert.ok(foodProd.rows[0], 'Butuh minimal 1 produk tersedia di kategori makanan');
  drinkProduct = drinkProd.rows[0];
  foodProduct = foodProd.rows[0];
});

// Beres-beres — semua pesanan yang dibikin test ini gampang dikenalin dari
// prefix nama customer-nya, dihapus lagi begitu semua test selesai
after(async () => {
  await executeSQLPromise('DELETE FROM orders WHERE nama_customer LIKE $1', [`${TEST_PREFIX}%`]);
});

async function createTestOrder(customerSuffix, product) {
  const res = await request(app)
    .post('/katalog/create_order')
    .send({
      nama_customer: `${TEST_PREFIX} ${customerSuffix}`,
      no_whatsapp: '081234567890',
      items: [{ nama_produk: product.nama, harga_satuan: product.harga, qty: 1 }],
    });
  assert.equal(res.body.success, true, `create_order gagal: ${JSON.stringify(res.body)}`);
  return res.body.data.id;
}

test('pesanan minuman-only: kasir boleh langsung Diproses->Selesai tanpa dapur', async () => {
  const orderId = await createTestOrder('Minuman', drinkProduct);
  const pesanan = await loginAs('pesanan');

  const toProses = await pesanan.post('/katalog/update_order_status').send({ id: orderId, status: 'Diproses' });
  assert.equal(toProses.body.success, true);

  const toSelesai = await pesanan.post('/katalog/update_order_status').send({ id: orderId, status: 'Selesai' });
  assert.equal(toSelesai.status, 200);
  assert.equal(toSelesai.body.success, true);
});

test('pesanan makanan: kasir TIDAK BOLEH skip dapur (Diproses->Selesai ditolak)', async () => {
  const orderId = await createTestOrder('Makanan', foodProduct);
  const pesanan = await loginAs('pesanan');
  await pesanan.post('/katalog/update_order_status').send({ id: orderId, status: 'Diproses' });

  const illegalSkip = await pesanan.post('/katalog/update_order_status').send({ id: orderId, status: 'Selesai' });
  assert.equal(illegalSkip.status, 403);
  assert.equal(illegalSkip.body.success, false);
});

test('dapur: cuma nampilin pesanan yang ada item perlu_dapur, TANPA data customer', async () => {
  const orderId = await createTestOrder('DapurCheck', foodProduct);
  const pesanan = await loginAs('pesanan');
  await pesanan.post('/katalog/update_order_status').send({ id: orderId, status: 'Diproses' });

  const dapur = await loginAs('dapur');
  const queueRes = await dapur.post('/katalog/get_dapur_queue').send();
  const found = queueRes.body.find((o) => o.id === orderId);
  assert.ok(found, 'pesanan makanan yang statusnya Diproses harus muncul di antrian dapur');
  assert.equal(Object.prototype.hasOwnProperty.call(found, 'nama_customer'), false, 'data customer gak boleh bocor ke tampilan dapur');
  assert.equal(Object.prototype.hasOwnProperty.call(found, 'no_whatsapp'), false, 'data customer gak boleh bocor ke tampilan dapur');

  const dapurDone = await dapur.post('/katalog/update_order_status').send({ id: orderId, status: 'Disiapkan' });
  assert.equal(dapurDone.body.success, true);
});

test('dapur TIDAK BOLEH lompat langsung ke Selesai', async () => {
  const orderId = await createTestOrder('DapurLompat', foodProduct);
  const pesanan = await loginAs('pesanan');
  await pesanan.post('/katalog/update_order_status').send({ id: orderId, status: 'Diproses' });

  const dapur = await loginAs('dapur');
  const illegalJump = await dapur.post('/katalog/update_order_status').send({ id: orderId, status: 'Selesai' });
  assert.equal(illegalJump.status, 403);
});

test('pesanan minuman-only TIDAK PERNAH muncul di antrian dapur', async () => {
  const orderId = await createTestOrder('NoDapur', drinkProduct);
  const pesanan = await loginAs('pesanan');
  await pesanan.post('/katalog/update_order_status').send({ id: orderId, status: 'Diproses' });

  const dapur = await loginAs('dapur');
  const queueRes = await dapur.post('/katalog/get_dapur_queue').send();
  const found = queueRes.body.find((o) => o.id === orderId);
  assert.equal(found, undefined, 'pesanan minuman-only gak boleh nongol di antrian dapur sama sekali');
});

test('status gak valid ditolak 400', async () => {
  const orderId = await createTestOrder('StatusInvalid', drinkProduct);
  const pesanan = await loginAs('pesanan');
  const res = await pesanan.post('/katalog/update_order_status').send({ id: orderId, status: 'StatusNgarang' });
  assert.equal(res.status, 400);
});

test('pesanan: kasir boleh nolak dari Menunggu, alasan tersimpan', async () => {
  const orderId = await createTestOrder('Reject', drinkProduct);
  const pesanan = await loginAs('pesanan');

  const reject = await pesanan
    .post('/katalog/update_order_status')
    .send({ id: orderId, status: 'Ditolak', reason: 'Bukti transfer gak valid' });
  assert.equal(reject.body.success, true);
  assert.equal(reject.body.data.status, 'Ditolak');
  assert.equal(reject.body.data.rejection_reason, 'Bukti transfer gak valid');

  const ordersRes = await pesanan.post('/katalog/get_orders').send();
  const found = ordersRes.body.find((o) => o.id === orderId);
  assert.equal(found.rejection_reason, 'Bukti transfer gak valid', 'alasan penolakan harus ikut kebawa di get_orders');
});

test('pesanan: nolak TANPA alasan ditolak 400', async () => {
  const orderId = await createTestOrder('RejectNoReason', drinkProduct);
  const pesanan = await loginAs('pesanan');
  const res = await pesanan.post('/katalog/update_order_status').send({ id: orderId, status: 'Ditolak' });
  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
});

test('pesanan: TIDAK BOLEH nolak pesanan yang udah Diproses', async () => {
  const orderId = await createTestOrder('RejectTooLate', drinkProduct);
  const pesanan = await loginAs('pesanan');
  await pesanan.post('/katalog/update_order_status').send({ id: orderId, status: 'Diproses' });

  const lateReject = await pesanan
    .post('/katalog/update_order_status')
    .send({ id: orderId, status: 'Ditolak', reason: 'Coba nolak setelah diproses' });
  assert.equal(lateReject.status, 403, 'pesanan yang udah Diproses dianggap pembayarannya valid, gak boleh ditolak lagi');
});

test('dapur TIDAK BOLEH nolak pesanan (bukan wewenangnya)', async () => {
  const orderId = await createTestOrder('RejectByDapur', drinkProduct);
  const dapur = await loginAs('dapur');
  const res = await dapur
    .post('/katalog/update_order_status')
    .send({ id: orderId, status: 'Ditolak', reason: 'Dapur nyoba nolak' });
  assert.equal(res.status, 403);
});

test('get_order_status: publik, gak perlu login, cocokin id + no_whatsapp', async () => {
  const orderId = await createTestOrder('StatusCheck', drinkProduct);

  const ok = await request(app).post('/katalog/get_order_status').send({ id: orderId, no_whatsapp: '081234567890' });
  assert.equal(ok.body.success, true);
  assert.equal(ok.body.data.status, 'Menunggu');
  assert.equal(ok.body.data.id, orderId);

  // Data customer (nama) SENGAJA gak diikutkan — endpoint publik cuma balikin
  // status & item, bukan identitas
  assert.equal(Object.prototype.hasOwnProperty.call(ok.body.data, 'nama_customer'), false);
});

test('get_order_status: nomor WA gak cocok ditolak, pesan error digeneralisir', async () => {
  const orderId = await createTestOrder('StatusWrongWa', drinkProduct);
  const res = await request(app).post('/katalog/get_order_status').send({ id: orderId, no_whatsapp: '089999999999' });
  assert.equal(res.body.success, false);
});

test('get_order_status: id gak valid ditolak 400', async () => {
  const res = await request(app).post('/katalog/get_order_status').send({ id: 'bukan-angka', no_whatsapp: '081234567890' });
  assert.equal(res.status, 400);
});
