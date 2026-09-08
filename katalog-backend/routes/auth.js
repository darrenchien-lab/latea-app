'use strict'
const router = require('express').Router();
const { roleForPin, issueToken, verifyToken, setSessionCookie, clearSessionCookie, SESSION_COOKIE } = require('../auth');

router.route('/login').post((req, res) => {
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
