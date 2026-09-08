SELECT o.*, COALESCE(bool_or(oi.perlu_dapur), false) AS perlu_dapur
FROM orders o
LEFT JOIN order_items oi ON oi.order_id = o.id
WHERE o.id = $1
GROUP BY o.id
