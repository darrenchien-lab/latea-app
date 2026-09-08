INSERT INTO orders (nama_customer, no_whatsapp)
VALUES ($1, $2)
RETURNING *
