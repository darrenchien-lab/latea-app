SELECT p.*, c.nama AS kategori_nama, COALESCE(c.perlu_dapur, true) AS kategori_perlu_dapur
FROM products p
LEFT JOIN categories c ON c.id = p.kategori_id
WHERE
  ($1::text IS NULL OR p.nama ILIKE '%' || $1 || '%')
  AND ($2::int IS NULL OR p.kategori_id = $2)
ORDER BY p.nama ASC
