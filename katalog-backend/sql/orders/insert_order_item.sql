INSERT INTO order_items (order_id, nama_produk, harga_satuan, qty, catatan, perlu_dapur)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING *
