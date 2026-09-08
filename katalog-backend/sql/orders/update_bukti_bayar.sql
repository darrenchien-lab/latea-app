UPDATE orders SET bukti_bayar_path = $2, bukti_bayar_hash = $3 WHERE id = $1 RETURNING *
