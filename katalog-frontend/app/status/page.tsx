'use client';

import { useState } from 'react';
import Link from 'next/link';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:57';

type StatusItem = {
  nama_produk: string;
  harga_satuan: number;
  qty: number;
  catatan: string | null;
};

type OrderStatus = {
  id: number;
  status: string;
  created_at: string;
  paid_at: string | null;
  rejection_reason: string | null;
  perlu_dapur: boolean;
  bukti_bayar_uploaded: boolean;
  items: StatusItem[];
};

function formatRupiah(value: number) {
  return `Rp ${value.toLocaleString('id-ID')}`;
}

// Langkah alur pesanan buat stepper visual — kalau pesanannya gak ada item
// yang perlu dapur (minuman doang), "Disiapkan" dilewatin sama kayak alur
// asli di admin (kasir boleh langsung Diproses->Selesai)
const STEP_LABELS: Record<string, string> = {
  Menunggu: 'Menunggu konfirmasi pembayaran',
  Diproses: 'Pembayaran dikonfirmasi',
  Disiapkan: 'Lagi disiapkan',
  Selesai: 'Selesai — udah bisa diambil',
};

function OrderStepper({ order }: { order: OrderStatus }) {
  const steps = order.perlu_dapur ? ['Menunggu', 'Diproses', 'Disiapkan', 'Selesai'] : ['Menunggu', 'Diproses', 'Selesai'];
  const currentIndex = steps.indexOf(order.status);

  return (
    <div className="flex flex-col">
      {steps.map((step, i) => {
        const done = i < currentIndex;
        const active = i === currentIndex;
        return (
          <div key={step} className="flex gap-3">
            <div className="flex flex-col items-center">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                  done
                    ? 'bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white'
                    : active
                    ? 'success-ring bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white'
                    : 'bg-neutral-100 text-neutral-400 border border-neutral-200'
                }`}
              >
                {done ? '✓' : i + 1}
              </div>
              {i < steps.length - 1 && (
                <div className={`w-0.5 flex-1 min-h-[28px] ${done ? 'bg-violet-400' : 'bg-neutral-200'}`} />
              )}
            </div>
            <div className={`pb-7 ${active ? 'font-semibold text-neutral-900' : done ? 'text-neutral-600' : 'text-neutral-400'}`}>
              <p className="text-sm">{STEP_LABELS[step]}</p>
              {active && <p className="text-xs text-violet-600 mt-0.5">Status sekarang</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function StatusPage() {
  const [orderId, setOrderId] = useState('');
  const [noWhatsapp, setNoWhatsapp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState<OrderStatus | null>(null);

  const checkStatus = async () => {
    if (loading) return;
    if (!orderId.trim() || !noWhatsapp.trim()) {
      setError('Nomor pesanan & nomor WhatsApp wajib diisi');
      return;
    }
    setLoading(true);
    setError('');
    setOrder(null);
    try {
      const res = await fetch(`${API_URL}/katalog/get_order_status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: orderId.trim(), no_whatsapp: noWhatsapp.trim() }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.message || 'Pesanan gak ditemukan');
        return;
      }
      setOrder(data.data);
    } catch {
      setError('Gagal terhubung ke server, coba lagi ya.');
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setOrder(null);
    setOrderId('');
    setNoWhatsapp('');
    setError('');
  };

  const total = order ? order.items.reduce((sum, item) => sum + item.qty * item.harga_satuan, 0) : 0;

  return (
    <div className="boba-bg-pattern flex-1 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <Link href="/" className="font-baloo text-xl font-extrabold inline-flex items-center gap-1.5">
            <span className="text-2xl">🧋</span>
            <span className="bg-gradient-to-r from-violet-600 to-fuchsia-600 bg-clip-text text-transparent">LaTea</span>
          </Link>
          <h1 className="font-baloo text-lg font-bold text-neutral-900 mt-3">Cek Status Pesanan</h1>
          <p className="text-sm text-neutral-500 mt-1">Masukkan nomor pesanan & nomor WhatsApp yang kamu pakai pas checkout.</p>
        </div>

        {!order ? (
          <div className="bg-white rounded-2xl border border-violet-100 shadow-sm p-5 flex flex-col gap-4">
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1">Nomor Pesanan</label>
              <input
                type="text"
                inputMode="numeric"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value.replace(/[^0-9]/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && checkStatus()}
                placeholder="Contoh: 42"
                className="w-full border border-neutral-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1">Nomor WhatsApp</label>
              <input
                type="tel"
                value={noWhatsapp}
                onChange={(e) => setNoWhatsapp(e.target.value.replace(/[^0-9+\s-]/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && checkStatus()}
                placeholder="08xxxxxxxxxx"
                className="w-full border border-neutral-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <button
              onClick={checkStatus}
              disabled={loading}
              className="w-full py-3 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-medium shadow-md shadow-violet-200 hover:shadow-lg disabled:opacity-50 transition"
            >
              {loading ? 'Mencari...' : 'Cek Status'}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="bg-white rounded-2xl border border-violet-100 shadow-sm p-5">
              <div className="flex items-start justify-between gap-3 mb-1">
                <h2 className="font-baloo font-bold text-neutral-900">Pesanan #{order.id}</h2>
                <span className="text-xs text-neutral-400">{new Date(order.created_at).toLocaleString('id-ID')}</span>
              </div>

              {order.status === 'Ditolak' ? (
                <div className="mt-4 bg-red-50 border border-red-200 rounded-xl p-4 text-center">
                  <div className="text-3xl mb-2">🙁</div>
                  <p className="font-semibold text-red-700 mb-1">Pesanan ini ditolak</p>
                  {order.rejection_reason && <p className="text-sm text-red-600">{order.rejection_reason}</p>}
                  <p className="text-xs text-red-400 mt-2">Ada pertanyaan? Hubungi kami lewat WhatsApp ya.</p>
                </div>
              ) : (
                <div className="mt-4">
                  <OrderStepper order={order} />
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-violet-100 shadow-sm p-5">
              <p className="text-sm font-semibold text-neutral-700 mb-3">Ringkasan pesanan</p>
              <div className="flex flex-col gap-1.5">
                {order.items.map((item, i) => (
                  <div key={i} className="flex justify-between text-sm text-neutral-600">
                    <span>
                      {item.qty}x {item.nama_produk}
                      {item.catatan ? <span className="text-neutral-400"> ({item.catatan})</span> : null}
                    </span>
                    <span>{formatRupiah(item.qty * item.harga_satuan)}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-violet-100 mt-3 pt-3 flex justify-between font-semibold text-neutral-900">
                <span>Total</span>
                <span className="text-fuchsia-600">{formatRupiah(total)}</span>
              </div>
              {order.status !== 'Ditolak' && (
                <p className="text-xs text-neutral-400 mt-2">
                  {order.bukti_bayar_uploaded ? '✓ Bukti transfer udah diterima' : 'Belum ada bukti transfer yang diupload'}
                </p>
              )}
            </div>

            <button
              onClick={reset}
              className="w-full py-2.5 rounded-full border border-violet-200 text-violet-700 font-medium hover:bg-violet-50 transition"
            >
              Cek pesanan lain
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
