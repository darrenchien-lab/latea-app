-- Makanan (perlu_dapur = true) ditampilin duluan, baru minuman (perlu_dapur =
-- false) — sesuai flag yang sama yang dipakai buat nentuin kategori itu wajib
-- lewat dapur apa kasir langsung, biar gak perlu kolom urutan terpisah.
-- Alfabetis di dalam masing-masing grup.
SELECT * FROM categories ORDER BY perlu_dapur DESC, nama ASC
