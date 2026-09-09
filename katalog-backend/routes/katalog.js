'use strict'
const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const {
  getAllProducts,
  addProduct,
  updateProduct,
  deleteProduct,
  getAllCategories,
  addCategory,
  updateCategoryPerluDapur,
  createOrder,
  getAllOrders,
  getOrderById,
  getOrderStatusForCustomer,
  getDapurQueue,
  getDapurHistory,
  updateOrderStatus,
  updateBuktiBayar,
  getSetting,
  setSetting,
} = require('../modules/katalog_modules');
const { requireRole } = require('../auth');

const uploadDir = path.resolve(__dirname, '../uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

function imageFileFilter(req, file, cb) {
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.mimetype)) return cb(new Error('Cuma boleh upload gambar (JPG/PNG/WEBP)'));
  cb(null, true);
}

// Filename QRIS pakai timestamp (bukan nama tetap) biar browser gak nampilin
// versi lama dari cache pas admin ganti gambar QRIS-nya
const uploadQris = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => cb(null, `qris-${Date.now()}${path.extname(file.originalname) || '.png'}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: imageFileFilter,
});

// Filename bukti transfer TIDAK bergantung ke req.body.order_id (field teks
// itu belum tentu udah keparsing pas callback ini jalan, tergantung urutan
// field di FormData) — order_id dipakai belakangan pas update DB aja, bukan
// buat nama file, biar gak ada race condition
const uploadBukti = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => cb(null, `bukti-${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname) || '.jpg'}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: imageFileFilter,
});

// Sama persis kayak validasi di frontend — WAJIB ada di sini juga karena
// endpoint ini bisa dipanggil langsung (curl/Postman) tanpa lewat UI sama
// sekali, jadi validasi di frontend doang gampang dilewatin
const NAMA_REGEX = /^[A-Za-z\s.'-]{3,50}$/;
const WHATSAPP_REGEX = /^(\+62|62|0)8[1-9][0-9]{6,10}$/;
const normalizeWhatsapp = (raw) => String(raw).replace(/[\s-]/g, '');
const VALID_ORDER_STATUSES = ['Menunggu', 'Diproses', 'Disiapkan', 'Selesai', 'Ditolak'];
const isValidId = (val) => /^\d+$/.test(String(val));

// Siapa boleh gerakin status dari-ke mana. "pesanan" (kasir/admin depan)
// yang pegang konfirmasi bayar (Menunggu->Diproses), serah-terima akhir
// (Disiapkan->Selesai), dan nolak pesanan kalau bukti transfer gak valid
// (Menunggu->Ditolak — cuma boleh dari "Menunggu", karena begitu udah
// "Diproses" pembayarannya udah dianggap dikonfirmasi valid & dapur udah
// mulai masak, jadi gak masuk akal ditolak lagi setelah itu); "dapur" cuma
// boleh nandain udah kelar masak (Diproses->Disiapkan). Dicek DI SINI (bukan
// cuma disembunyiin di UI) biar dapur gak bisa "lompat" langsung nandain
// Selesai walau tau endpoint-nya.
const ALLOWED_TRANSITIONS = {
  pesanan: new Set(['Menunggu->Diproses', 'Disiapkan->Selesai', 'Menunggu->Ditolak']),
  dapur: new Set(['Diproses->Disiapkan']),
};

router.route('/get_products').post(async (req, res) => {
  const parameter = {
    search: req.body.search ? String(req.body.search).trim() : null,
    kategori_id: req.body.kategori_id || null
  }
  const data = await getAllProducts(parameter);
  res.status(200).json(data);
});

router.route('/get_categories').post(async (req, res) => {
  const data = await getAllCategories();
  res.status(200).json(data);
});

// Migrasi dari chatbot-umkm-backend — sebelumnya CRUD produk ada di backend
// terpisah, sekarang disatuin ke sini biar admin cuma butuh 1 backend aja
// buat semua fitur (produk, pesanan, dapur), gak perlu jalanin 2 server API
router.route('/add_category').post(requireRole('produk'), async (req, res) => {
  if (!req.body.nama || !String(req.body.nama).trim()) {
    return res.json({ success: false, message: 'Nama kategori wajib diisi' });
  }
  try {
    // Default true (perlu dapur) kalau gak dikirim eksplisit false — kategori
    // baru dianggap makanan yang perlu dimasak dapur sampai admin bilang lain
    const data = await addCategory({ nama: String(req.body.nama).trim(), perlu_dapur: req.body.perlu_dapur !== false });
    res.json({ success: true, data });
  } catch (err) {
    if (err.code === '23505') {
      return res.json({ success: false, message: 'Kategori tersebut sudah ada' });
    }
    throw err;
  }
});

// Toggle "perlu dapur" buat kategori yang UDAH ada (misal Minuman — dibikin
// langsung sama kasir, gak usah dikirim ke tampilan dapur sama sekali)
router.route('/update_category').post(requireRole('produk'), async (req, res) => {
  if (!req.body.id || !isValidId(req.body.id)) {
    return res.status(400).json({ success: false, message: 'ID kategori tidak valid' });
  }
  if (typeof req.body.perlu_dapur !== 'boolean') {
    return res.status(400).json({ success: false, message: 'perlu_dapur wajib berupa boolean' });
  }
  const data = await updateCategoryPerluDapur({ id: req.body.id, perlu_dapur: req.body.perlu_dapur });
  if (!data) return res.status(404).json({ success: false, message: 'Kategori tidak ditemukan' });
  res.json({ success: true, data });
});

router.route('/add_product').post(requireRole('produk'), async (req, res) => {
  if (!req.body.nama) return res.json({ success: false, message: 'Nama produk wajib diisi' });
  if (!req.body.harga) return res.json({ success: false, message: 'Harga wajib diisi' });
  if (!req.body.stok) return res.json({ success: false, message: 'Stok wajib diisi' });

  const data = await addProduct({
    nama: req.body.nama,
    harga: req.body.harga,
    stok: req.body.stok,
    deskripsi: req.body.deskripsi || null,
    kategori_id: req.body.kategori_id || null,
  });
  res.json({ success: true, data });
});

router.route('/update_product').post(requireRole('produk'), async (req, res) => {
  if (!req.body.id) return res.status(400).json({ success: false, message: 'ID wajib diisi' });
  if (!req.body.nama) return res.json({ success: false, message: 'Nama produk wajib diisi' });
  if (!req.body.harga) return res.json({ success: false, message: 'Harga wajib diisi' });

  const data = await updateProduct({
    id: req.body.id,
    nama: req.body.nama,
    harga: req.body.harga,
    stok: req.body.stok,
    deskripsi: req.body.deskripsi || null,
    kategori_id: req.body.kategori_id || null,
  });
  if (!data) return res.status(404).json({ success: false, message: 'Produk tidak ditemukan' });
  res.json({ success: true, data });
});

router.route('/delete_product').post(requireRole('produk'), async (req, res) => {
  if (!req.body.id) return res.status(400).json({ success: false, message: 'ID wajib diisi' });
  const data = await deleteProduct({ id: req.body.id });
  if (!data) return res.status(404).json({ success: false, message: 'Produk tidak ditemukan' });
  res.json({ success: true, message: 'Produk berhasil dihapus' });
});

router.route('/create_order').post(async (req, res) => {
  const { nama_customer, no_whatsapp, items } = req.body;

  if (!nama_customer || !String(nama_customer).trim()) {
    return res.json({ success: false, message: 'Nama wajib diisi' });
  }
  if (!NAMA_REGEX.test(String(nama_customer).trim())) {
    return res.json({ success: false, message: 'Nama cuma boleh huruf & spasi, minimal 3 karakter' });
  }
  if (!no_whatsapp || !String(no_whatsapp).trim()) {
    return res.json({ success: false, message: 'Nomor WhatsApp wajib diisi' });
  }
  const normalizedWhatsapp = normalizeWhatsapp(no_whatsapp);
  if (!WHATSAPP_REGEX.test(normalizedWhatsapp)) {
    return res.json({ success: false, message: 'Nomor WhatsApp tidak valid. Contoh format: 081234567890' });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.json({ success: false, message: 'Keranjang masih kosong' });
  }

  // Jangan percaya harga/nama yang dikirim client mentah-mentah — cross-check
  // ke data produk asli di database dulu, biar gak ada yang bisa nitip harga
  // palsu lewat request yang diutak-atik
  const products = await getAllProducts({ search: null, kategori_id: null });
  const productByName = new Map(products.map((p) => [p.nama.toLowerCase(), p]));

  for (const item of items) {
    const product = productByName.get(String(item.nama_produk || '').toLowerCase());
    if (!product) {
      return res.json({ success: false, message: `Produk "${item.nama_produk}" tidak ditemukan` });
    }
    if (!Number.isInteger(item.qty) || item.qty < 1) {
      return res.json({ success: false, message: `Jumlah untuk "${item.nama_produk}" tidak valid` });
    }
    if (product.stok === 'Habis') {
      return res.json({ success: false, message: `"${product.nama}" sedang habis stoknya` });
    }
    // Paksa pakai harga dari database, abaikan harga yang dikirim client
    item.nama_produk = product.nama;
    item.harga_satuan = product.harga;
    // Snapshot dari kategori PAS pesanan dibuat — kalau admin ganti setting
    // kategori belakangan, pesanan lama gak ikut berubah retroaktif
    item.perlu_dapur = product.kategori_perlu_dapur !== false;
  }

  const order = await createOrder({ nama_customer: String(nama_customer).trim(), no_whatsapp: normalizedWhatsapp, items });
  res.json({ success: true, data: order });
});

// Publik (gak butuh login staf) — customer cek status pesanan sendiri kapan
// aja tanpa harus WhatsApp admin. no_whatsapp WAJIB cocok sama pesanannya,
// bukan cuma id (id gampang ditebak karena integer urut) — dan pesan error-nya
// digeneralisir (gak bilang "ID gak ketemu" vs "nomor WA gak cocok" secara
// terpisah) biar gak bisa dipakai buat nge-brute-force konfirmasi nomor WA
// customer laen valid/nggak.
router.route('/get_order_status').post(async (req, res) => {
  if (!req.body.id || !isValidId(req.body.id)) {
    return res.status(400).json({ success: false, message: 'Nomor pesanan gak valid' });
  }
  if (!req.body.no_whatsapp || !String(req.body.no_whatsapp).trim()) {
    return res.status(400).json({ success: false, message: 'Nomor WhatsApp wajib diisi' });
  }
  const normalizedWhatsapp = normalizeWhatsapp(req.body.no_whatsapp);
  if (!WHATSAPP_REGEX.test(normalizedWhatsapp)) {
    return res.status(400).json({ success: false, message: 'Nomor WhatsApp gak valid' });
  }

  const order = await getOrderStatusForCustomer({ id: req.body.id, no_whatsapp: normalizedWhatsapp });
  if (!order) {
    return res.json({ success: false, message: 'Pesanan gak ditemukan. Cek lagi nomor pesanan & nomor WhatsApp-nya.' });
  }
  res.json({ success: true, data: order });
});

// "produk" (admin) dikasih akses baca doang buat tab Riwayat Pesanan —
// gak ditambahin ke ALLOWED_TRANSITIONS/update_order_status, jadi admin bisa
// LIAT riwayat lengkap tapi tetap gak bisa ubah status pesanan sama sekali
router.route('/get_orders').post(requireRole('pesanan', 'produk'), async (req, res) => {
  const data = await getAllOrders();
  res.status(200).json(data);
});

// Layar dapur — cuma antrian "Diproses" + item yang perlu dimasak, TANPA
// data customer sama sekali (nama/WA/bukti bayar gak diikutkan dari SQL-nya)
router.route('/get_dapur_queue').post(requireRole('dapur'), async (req, res) => {
  const data = await getDapurQueue();
  res.status(200).json(data);
});

// Riwayat dapur (tab "Riwayat") — pesanan yang udah lewat "Diproses", data
// customer tetap gak diikutkan sama sekali, konsisten sama antrian aktif
router.route('/get_dapur_history').post(requireRole('dapur'), async (req, res) => {
  const data = await getDapurHistory();
  res.status(200).json(data);
});

router.route('/update_order_status').post(requireRole('pesanan', 'dapur'), async (req, res) => {
  if (!req.body.id) return res.status(400).json({ success: false, message: 'ID wajib diisi' });
  if (!isValidId(req.body.id)) return res.status(400).json({ success: false, message: 'ID pesanan tidak valid' });
  if (!req.body.status) return res.status(400).json({ success: false, message: 'Status wajib diisi' });
  // Cek terhadap daftar status yang valid — kalau nggak, status "nyasar" bisa
  // bikin pesanan itu STUCK selamanya (tombol "Tandai X" di admin panel gak
  // akan pernah muncul lagi buat status yang gak dikenali)
  if (!VALID_ORDER_STATUSES.includes(req.body.status)) {
    return res.status(400).json({ success: false, message: `Status harus salah satu dari: ${VALID_ORDER_STATUSES.join(', ')}` });
  }
  // Alasan penolakan wajib diisi — biar gak ada order yang ditolak tanpa
  // jejak alasan, dan admin punya konteks jelas pas ngehubungin customer
  // lewat WhatsApp buat kasih tau kenapa pesanannya ditolak
  if (req.body.status === 'Ditolak' && !String(req.body.reason || '').trim()) {
    return res.status(400).json({ success: false, message: 'Alasan penolakan wajib diisi' });
  }

  const currentOrder = await getOrderById(req.body.id);
  if (!currentOrder) return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan' });

  const transitionKey = `${currentOrder.status}->${req.body.status}`;
  // Pengecualian sempit: kasir boleh loncat langsung Diproses->Selesai HANYA
  // kalau pesanan itu gak punya item yang perlu dapur sama sekali (misal
  // isinya minuman doang, dibikin kasir sendiri) — dicek dari status ASLI di
  // DB (currentOrder.perlu_dapur), bukan dari klaim client, biar pesanan yang
  // masih ada item makanan TETAP wajib nunggu dapur nandain "Disiapkan" dulu.
  const isKasirSkipDapur = req.staffRole === 'pesanan' && transitionKey === 'Diproses->Selesai' && !currentOrder.perlu_dapur;
  if (!ALLOWED_TRANSITIONS[req.staffRole].has(transitionKey) && !isKasirSkipDapur) {
    return res.status(403).json({ success: false, message: `Peran kamu gak boleh mindahin status dari "${currentOrder.status}" ke "${req.body.status}"` });
  }

  const data = await updateOrderStatus({ id: req.body.id, status: req.body.status, reason: req.body.reason });
  res.json({ success: true, data });
});

router.route('/upload_qris').post(requireRole('pesanan'), uploadQris.single('qris'), async (req, res) => {
  if (!req.file) return res.json({ success: false, message: 'File QRIS wajib diupload' });
  await setSetting('qris_image_path', req.file.filename);
  res.json({ success: true, data: { path: `/uploads/${req.file.filename}` } });
});

router.route('/get_qris').post(async (req, res) => {
  const filename = await getSetting('qris_image_path');
  res.json({ path: filename ? `/uploads/${filename}` : null });
});

router.route('/upload_bukti_bayar').post(uploadBukti.single('bukti'), async (req, res) => {
  const orderId = req.body.order_id;
  if (!orderId) return res.json({ success: false, message: 'ID pesanan wajib diisi' });
  if (!isValidId(orderId)) return res.json({ success: false, message: 'ID pesanan tidak valid' });
  if (!req.file) return res.json({ success: false, message: 'File bukti transfer wajib diupload' });

  // Fingerprint isi file (bukan nama file) — dipakai admin buat deteksi kalau
  // ada customer nge-upload ULANG gambar yang PERSIS SAMA kayak yang pernah
  // dipakai di pesanan lain (misal struk lama dipakai buat pesanan baru).
  // Ini BUKAN verifikasi keaslian pembayaran — cuma nangkep 1 modus paling
  // umum. Verifikasi asli tetap harus admin cek mutasi bank/e-wallet sendiri.
  const fileBuffer = fs.readFileSync(req.file.path);
  const buktiHash = crypto.createHash('sha256').update(fileBuffer).digest('hex');

  const order = await updateBuktiBayar({ id: orderId, buktiPath: `/uploads/${req.file.filename}`, buktiHash });
  if (!order) return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan' });
  res.json({ success: true, data: order });
});

module.exports = router;
