-- paid_at dicatat pas pesanan pindah ke "Diproses" (itu titik pembayaran
-- udah dikonfirmasi admin), BUKAN pas "Selesai" — soalnya sekarang "Selesai"
-- cuma serah-terima ke customer, dapur udah mulai masak sejak "Diproses"
UPDATE orders
SET status = $2::text,
    paid_at = CASE WHEN $2::text = 'Diproses' THEN NOW() ELSE paid_at END,
    rejection_reason = CASE WHEN $2::text = 'Ditolak' THEN $3::text ELSE rejection_reason END
WHERE id = $1
RETURNING *
