UPDATE products
SET nama=$1, harga=$2, stok=$3, deskripsi=$4, kategori_id=$5, updated_at=CURRENT_TIMESTAMP
WHERE id=$6
RETURNING *
