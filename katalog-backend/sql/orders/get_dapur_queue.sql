-- Khusus buat layar dapur — CUMA kolom yang perlu buat masak (id pesanan,
-- waktu masuk, daftar item). Nama/no WA/bukti bayar customer SENGAJA gak
-- diikutkan sama sekali, dapur gak butuh & gak perlu liat data itu.
-- JOIN (bukan LEFT JOIN) + filter perlu_dapur = true dengan sengaja: item
-- minuman (yang dibikin langsung sama kasir) gak boleh nongol di sini, dan
-- pesanan yang isinya minuman doang otomatis gak pernah masuk antrian ini
-- sama sekali karena gak ada baris yang match.
SELECT
  o.id,
  o.created_at,
  json_agg(
    json_build_object(
      'id', oi.id,
      'nama_produk', oi.nama_produk,
      'qty', oi.qty,
      'catatan', oi.catatan
    )
  ) AS items
FROM orders o
JOIN order_items oi ON oi.order_id = o.id AND oi.perlu_dapur = true
WHERE o.status = 'Diproses'
GROUP BY o.id
ORDER BY o.created_at ASC
