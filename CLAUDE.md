# LaTea — Katalog & Ordering System

Sistem pemesanan digital untuk UMKM bubble tea/makanan "LaTea". Dua sub-project di repo ini:

- `katalog-backend/` — Express API (port 57), PostgreSQL (`chatbot_umkm` database)
- `katalog-frontend/` — Next.js (port default `next dev`, biasanya 3000), catalog + cart + checkout + admin panel

## Menjalankan lokal
- Backend: `cd katalog-backend && npm run dev` (butuh `.env` — lihat `.env` yang sudah ada, isinya `DB_*`, `JWT_SECRET`, `PIN_PRODUK`/`PIN_PESANAN`/`PIN_DAPUR`)
- Frontend: `cd katalog-frontend && npm run dev` (port gak di-fix lagi di `package.json`, ngikut default `next dev` — biasanya 3000, tapi auto-loncat ke port berikutnya kalau 3000 lagi kepake)
- **Penting**: CORS di backend (`app.js`, `FRONTEND_ORIGIN`) wajib origin EKSPLISIT (bukan `*`) karena butuh `credentials: true` buat cookie sesi staf — default-nya `http://localhost:3000`. Kalau frontend kebetulan start di port lain (karena 3000 kepake), set `FRONTEND_ORIGIN` di `katalog-backend/.env` biar match, atau login/API call bakal gagal kena CORS.

## Arsitektur penting
- **Auth staf**: 1 PIN → 1 role (`produk`/`pesanan`/`dapur`), gak ada tab-switcher — PIN yang dimasukkan langsung nentuin tampilan mana yang muncul di `/admin`. Session pakai JWT di httpOnly cookie, di-enforce di backend lewat `requireRole(...)` (`katalog-backend/auth.js`) — bukan cuma disembunyiin di UI.
- **Alur status pesanan**: `Menunggu → Diproses → Disiapkan → Selesai`. Role `pesanan` (kasir) pegang konfirmasi bayar (`Menunggu→Diproses`) dan serah-terima (`Disiapkan→Selesai`); role `dapur` cuma boleh `Diproses→Disiapkan`. Dicek server-side di `routes/katalog.js` (`ALLOWED_TRANSITIONS`), gak bisa dilompatin.
- **Split dapur vs kasir-langsung**: tiap kategori produk punya flag `perlu_dapur` (toggle di tab Produk → "Kelola Kategori"). Kategori minuman (Teh/Milktea/Kopi/Fruity) di-set `false` — pesanan yang isinya minuman doang boleh langsung `Diproses→Selesai` tanpa nunggu dapur. Kategori makanan (Snack/Nasi/Mie) tetap wajib lewat dapur.
- **Data minimization**: layar dapur (`get_dapur_queue.sql`) sengaja gak pernah nampilin nama/WA/bukti bayar customer — cuma id pesanan + item yang perlu dimasak.
- **QRIS pembayaran**: statis (bukan dynamic/amount-embedded — butuh partnership PJSP yang gak tersedia). Customer upload bukti transfer, admin (`pesanan`) verifikasi manual sebelum konfirmasi. Deteksi upload gambar duplikat pakai SHA-256 hash (`bukti_bayar_hash`).

## Testing
- `cd katalog-backend && npm test` — jalanin `node --test`, otomatis nemuin semua file di `tests/`.
- Test level API (`supertest` + `node:test` bawaan, gak butuh browser), nembak `app.js` langsung (bukan lewat port 57 — `app.js` dipisah dari `server.js` justru buat ini).
- Pakai database dev yang sama (bukan DB terpisah), tapi tiap test bikin order dengan prefix nama customer `AutoTest ...` dan otomatis DIHAPUS lagi di `after()` hook — gak numpuk. Kalau nambah test baru yang bikin data, ikutin pola ini.
- `NODE_ENV=test` di-set otomatis dari `tests/helpers.js`, dipakai buat skip rate-limiter login (`routes/auth.js`) biar test gak kena 429 kena limit sendiri.
- Cakupan sekarang: auth/PIN/role-gating (`tests/auth.test.js`), transisi status pesanan + split dapur/kasir + data minimization dapur (`tests/order-flow.test.js`).

## Yang PERLU diganti sebelum production
- PIN & `JWT_SECRET` di `.env` — sudah diganti dari default placeholder sekali (2026-09-08), tapi tetap ganti lagi kalau ada indikasi bocor.
- Rate limiting login sudah aktif (5x/15 menit per IP di `/auth/login`), belum ada rate limit di endpoint lain.

## Belum dikerjakan / known gaps
- `chatbot-umkm` dan `chatbot-umkm-backend` — project chatbot yang lebih lama, sengaja **TIDAK** ada di repo ini (ada di folder sibling `../chatbot-umkm*` di luar repo git ini, masih dipertahankan tapi terpisah). CRUD produk/kategori sudah dimigrasikan penuh ke `katalog-backend`, jadi `chatbot-umkm-backend` sudah gak wajib jalan untuk fitur admin.
- Test suite baru nutupin backend (`katalog-backend`), belum ada test buat `katalog-frontend`.

## Repo
GitHub: `https://github.com/darrenchien-lab/latea-app` (private). `.git` root ada persis di folder `latea-app/` ini (bukan di `ai-agent-belajar/` parent) — sengaja dipisah biar folder lain (chatbot-umkm dkk) gak mungkin ke-track gak sengaja.
