INSERT INTO products (nama, harga, stok, deskripsi, kategori_id)
VALUES ($1, $2, $3, $4, $5)
RETURNING *
