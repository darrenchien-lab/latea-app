'use strict'
const jwt = require('jsonwebtoken');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET;
const SESSION_COOKIE = 'staff_session';
const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000; // 12 jam

const PINS = {
  produk: process.env.PIN_PRODUK,
  pesanan: process.env.PIN_PESANAN,
  dapur: process.env.PIN_DAPUR,
};

// Cocokin PIN yang diketik ke salah satu dari 3 peran — PIN-nya sengaja
// dibedain per peran (bukan 1 PIN + pilih peran sendiri) biar orang yang
// cuma tau 1 PIN gak bisa "milih" masuk ke peran lain yang dia gak berhak
function roleForPin(pin) {
  return Object.keys(PINS).find((role) => PINS[role] && PINS[role] === String(pin)) || null;
}

function issueToken(role) {
  return jwt.sign({ role }, JWT_SECRET, { expiresIn: '12h' });
}

function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

// Default "lax" cukup & lebih aman (browser otomatis nolak kirim cookie di
// request cross-site, proteksi CSRF gratis) buat kondisi normal — frontend &
// backend di domain/subdomain yang SAMA. Tapi kalau frontend & backend
// ke-deploy di domain BEDA (misal Vercel + Railway, atau demo lewat 2 tunnel
// terpisah), browser nolak kirim cookie "Lax" ke request cross-site sama
// sekali, staff jadi gak bisa login. COOKIE_SAME_SITE=none (WAJIB dibarengin
// secure:true — syarat spec browser, kalau enggak cookie-nya ditolak) buka
// itu SECARA SADAR, jadi cuma di-set eksplisit pas kondisinya emang butuh.
const COOKIE_SAME_SITE = process.env.COOKIE_SAME_SITE || 'lax';

function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: COOKIE_SAME_SITE,
    secure: COOKIE_SAME_SITE === 'none',
    maxAge: SESSION_MAX_AGE_MS,
  });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE);
}

// Middleware: WAJIB sesi valid dengan salah satu peran yang diizinkan.
// Dipakai di endpoint yang ubah data / nampilin data sensitif — endpoint
// baca data menu (get_products dll) SENGAJA gak dikunci karena itu emang
// udah publik lewat katalog customer juga.
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const token = req.cookies?.[SESSION_COOKIE];
    const payload = token && verifyToken(token);
    if (!payload || !allowedRoles.includes(payload.role)) {
      return res.status(401).json({ success: false, message: 'Sesi habis atau gak punya akses, silakan login ulang' });
    }
    req.staffRole = payload.role;
    next();
  };
}

module.exports = {
  SESSION_COOKIE,
  roleForPin,
  issueToken,
  verifyToken,
  setSessionCookie,
  clearSessionCookie,
  requireRole,
};
