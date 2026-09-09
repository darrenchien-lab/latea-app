-- Riwayat dapur — pesanan yang item-nya udah PERNAH masuk antrian dapur dan
-- sekarang statusnya udah lewat "Diproses" (Disiapkan/Selesai). Sama kayak
-- antrian aktif (get_dapur_queue.sql), data customer (nama/WA/bukti bayar)
-- SENGAJA gak diikutkan sama sekali — dapur gak pernah butuh liat itu,
-- baik pas ngantri maupun pas udah kelar.
SELECT
  o.id,
  o.created_at,
  o.status,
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
WHERE o.status IN ('Disiapkan', 'Selesai')
GROUP BY o.id
ORDER BY o.created_at DESC
LIMIT 100
