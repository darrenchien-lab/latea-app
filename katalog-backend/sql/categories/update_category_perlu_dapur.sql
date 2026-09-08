UPDATE categories
SET perlu_dapur = $2
WHERE id = $1
RETURNING *
