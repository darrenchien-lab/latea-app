-- Dipakai halaman "Cek Status Pesanan" customer (public, gak butuh login
-- staf) — WAJIB dicocokin no_whatsapp SEKALIGUS id, bukan id doang (id itu
-- integer sequential gampang ditebak, no_whatsapp jadi "kunci" ringan biar
-- orang lain gak bisa asal intip pesanan siapa aja cuma modal nomor urut).
-- Kolom yang diikutkan SENGAJA dibatasi (gak ada bukti_bayar_hash,
-- bukti_bayar_duplicate_ids dll — itu detail internal admin doang).
SELECT
  o.id,
  o.status,
  o.created_at,
  o.paid_at,
  o.rejection_reason,
  COALESCE(bool_or(oi.perlu_dapur), false) AS perlu_dapur,
  (o.bukti_bayar_path IS NOT NULL) AS bukti_bayar_uploaded,
  COALESCE(
    json_agg(
      json_build_object(
        'nama_produk', oi.nama_produk,
        'harga_satuan', oi.harga_satuan,
        'qty', oi.qty,
        'catatan', oi.catatan
      )
    ) FILTER (WHERE oi.id IS NOT NULL),
    '[]'
  ) AS items
FROM orders o
LEFT JOIN order_items oi ON oi.order_id = o.id
WHERE o.id = $1 AND o.no_whatsapp = $2
GROUP BY o.id
