SELECT
  o.*,
  COALESCE(bool_or(oi.perlu_dapur), false) AS perlu_dapur,
  (
    SELECT array_agg(dup.id ORDER BY dup.id)
    FROM orders dup
    WHERE dup.bukti_bayar_hash = o.bukti_bayar_hash
      AND o.bukti_bayar_hash IS NOT NULL
      AND dup.id != o.id
  ) AS bukti_bayar_duplicate_ids,
  COALESCE(
    json_agg(
      json_build_object(
        'id', oi.id,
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
GROUP BY o.id
ORDER BY o.created_at DESC
