'use strict'
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { roleForPin, issueToken, verifyToken, setSessionCookie, clearSessionCookie, SESSION_COOKIE } = require('../auth');

// PIN cuma 4 digit — tanpa pembatas, script bisa nyoba ribuan kombinasi
// dalam hitungan detik. 5x percobaan / 15 menit per IP bikin brute-force
// penuh (10.000 kombinasi) makan waktu berhari-hari, gak worth diusahain.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  // Test suite manggil /login puluhan kali dari "IP" yang sama (in-process
  // supertest) — kalau limiter tetep aktif, test-nya sendiri yang bakal
  // kena 429. Gak ngurangin proteksi production, cuma nonaktif pas NODE_ENV=test.
  skip: () => process.env.NODE_ENV === 'test',
  message: { success: false, message: 'Kebanyakan percobaan login gagal. Coba lagi dalam 15 menit.' },
});

router.route('/login').post(loginLimiter, (req, res) => {
  const { pin } = req.body;
  if (!pin) return res.json({ success: false, message: 'PIN wajib diisi' });

  const role = roleForPin(pin);
  if (!role) return res.json({ success: false, message: 'PIN salah' });

  setSessionCookie(res, issueToken(role));
  res.json({ success: true, role });
});

router.route('/logout').post((req, res) => {
  clearSessionCookie(res);
  res.json({ success: true });
});

router.route('/me').post((req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  const payload = token && verifyToken(token);
  res.json({ role: payload?.role || null });
});

module.exports = router;
