INSERT INTO categories (nama, perlu_dapur)
VALUES ($1, $2)
RETURNING *
