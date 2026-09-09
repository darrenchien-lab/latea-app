'use strict'

const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const path = require('path');
require('dotenv').config();

const app = express();

// origin wajib eksplisit (bukan "*") biar cookie sesi bisa ikut kekirim
// cross-origin (frontend port default 3000 manggil backend port 57) — kalau
// port 3000 kepake proses lain, `next dev` auto-loncat ke port berikutnya,
// jadi FRONTEND_ORIGIN wajib disamain manual di .env pas itu kejadian
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || 'http://localhost:3000';
app.use(cors({ origin: FRONTEND_ORIGIN, credentials: true }));
app.use(express.json());
app.use(cookieParser());
app.use('/uploads', express.static(path.resolve(__dirname, 'uploads')));

const katalogRouter = require('./routes/katalog');
app.use('/katalog', katalogRouter);

const authRouter = require('./routes/auth');
app.use('/auth', authRouter);

app.get('/healthz', (_req, res) => res.status(200).json({ ok: true }));

// Tangkep error dari multer (misal file bukan gambar, atau kelewat 5MB) biar
// balikin JSON yang jelas ke client, bukan malah nge-crash/hang
app.use((err, _req, res, _next) => {
  res.status(400).json({ success: false, message: err.message || 'Upload gagal' });
});

module.exports = app;
