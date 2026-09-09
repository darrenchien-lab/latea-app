'use client';

import { useState, useEffect, useRef } from 'react';

const KATALOG_API_URL = process.env.NEXT_PUBLIC_KATALOG_API_URL || 'http://localhost:57';
const ORDERS_POLL_INTERVAL_MS = 8000;
const DAPUR_POLL_INTERVAL_MS = 8000;

type Role = 'produk' | 'pesanan' | 'dapur';

interface Category {
  id: number;
  nama: string;
  perlu_dapur: boolean;
}

interface OrderItem {
  id: number;
  nama_produk: string;
  harga_satuan: number;
  qty: number;
  catatan: string | null;
}

interface Order {
  id: number;
  nama_customer: string;
  no_whatsapp: string;
  status: string;
  created_at: string;
  paid_at: string | null;
  bukti_bayar_path: string | null;
  bukti_bayar_duplicate_ids: number[] | null;
  perlu_dapur: boolean;
  rejection_reason: string | null;
  items: OrderItem[];
}

interface DapurItem {
  id: number;
  nama_produk: string;
  qty: number;
  catatan: string | null;
}

interface DapurOrder {
  id: number;
  created_at: string;
  items: DapurItem[];
}

const ORDER_STATUS_STYLE: Record<string, string> = {
  Menunggu: 'bg-amber-100 text-amber-700',
  Diproses: 'bg-sky-100 text-sky-700',
  Disiapkan: 'bg-violet-100 text-violet-700',
  Selesai: 'bg-green-100 text-green-700',
  Ditolak: 'bg-red-100 text-red-700',
};

// Bunyi notifikasi pesanan baru — dibikin langsung pakai Web Audio API (beep
// pendek), gak perlu file audio eksternal yang harus di-host
function playOrderNotifSound() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.type = 'sine';
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.35);
  } catch {
    // browser gak dukung/blokir audio — gak fatal, badge visual tetap jalan
  }
}

interface Product {
  id: number;
  nama: string;
  harga: number;
  stok: string;
  deskripsi: string;
  kategori_id: number | null;
  kategori_nama: string | null;
}

const emptyForm = {
  nama: '',
  harga: '',
  stok: 'Tersedia',
  deskripsi: '',
  kategori_id: '',
};

// Palet warna badge kategori — dipilih berdasarkan nama kategori (hash
// sederhana) biar tiap kategori konsisten dapet warna yang sama tiap render,
// tanpa perlu nyimpen warna di database.
const BADGE_COLORS = [
  'bg-emerald-100 text-emerald-700',
  'bg-orange-100 text-orange-700',
  'bg-violet-100 text-violet-700',
  'bg-sky-100 text-sky-700',
  'bg-pink-100 text-pink-700',
  'bg-amber-100 text-amber-700',
  'bg-teal-100 text-teal-700',
  'bg-rose-100 text-rose-700',
];

// Hex yang senada sama BADGE_COLORS (index-nya harus sejajar 1:1) — dipakai
// buat chart widget, biar 1 kategori dapet warna yang SAMA baik di badge
// tabel maupun di bar chart, bukan 2 skema warna independen yang beda-beda.
const CHART_HEX = ['#059669', '#ea580c', '#7c3aed', '#0284c7', '#db2777', '#d97706', '#0d9488', '#e11d48'];
const STATUS_GOOD = '#0ca30c';
const STATUS_CRITICAL = '#d03b3b';


function PencilIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
      <path d="M13.586 3.586a2 2 0 1 1 2.828 2.828l-.793.793-2.828-2.828.793-.793ZM11.379 5.793 3 14.172V17h2.828l8.38-8.379-2.83-2.828Z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
      <path fillRule="evenodd" d="M8.75 1A2.75 2.75 0 0 0 6 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 1 0 .23 1.482l.149-.022.841 10.518A2.75 2.75 0 0 0 7.596 19h4.807a2.75 2.75 0 0 0 2.742-2.53l.841-10.52.149.023a.75.75 0 0 0 .23-1.482 41.03 41.03 0 0 0-2.365-.298V3.75A2.75 2.75 0 0 0 11.25 1h-2.5ZM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4ZM8.05 6.75a.75.75 0 0 1 .787.712l.28 6a.75.75 0 0 1-1.498.07l-.28-6a.75.75 0 0 1 .711-.782Zm3.9 0a.75.75 0 0 1 .711.782l-.28 6a.75.75 0 1 1-1.498-.07l.28-6a.75.75 0 0 1 .787-.712Z" clipRule="evenodd" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-gray-400">
      <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z" clipRule="evenodd" />
    </svg>
  );
}

const ROLE_LABEL: Record<Role, string> = {
  produk: 'Produk',
  pesanan: 'Pesanan Masuk',
  dapur: 'Dapur',
};

// Versi ringkas Order buat riwayat dapur — sengaja gak nurunin dari Order
// (yang punya nama_customer/no_whatsapp/bukti_bayar) biar TypeScript nolak
// kalau suatu saat ada yang gak sengaja nyoba nampilin data customer di
// layar dapur, konsisten sama prinsip data minimization di get_dapur_queue
interface DapurHistoryOrder {
  id: number;
  created_at: string;
  status: string;
  items: DapurItem[];
}

function tabButtonClass(active: boolean) {
  return `px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
    active ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-200' : 'bg-white text-gray-500 border border-gray-200 hover:bg-gray-50'
  }`;
}

function OrderHistoryRow({ order, onView }: { order: Order; onView: (order: Order) => void }) {
  const total = order.items.reduce((sum, item) => sum + item.qty * item.harga_satuan, 0);
  return (
    <button
      onClick={() => onView(order)}
      className="w-full text-left bg-white rounded-2xl shadow-sm border border-gray-100 p-4 flex items-center justify-between gap-3 hover:border-emerald-200 hover:bg-emerald-50/30 transition-colors"
    >
      <div className="min-w-0">
        <p className="font-semibold text-gray-900 truncate">#{order.id} — {order.nama_customer}</p>
        <p className="text-xs text-gray-400">{new Date(order.created_at).toLocaleString('id-ID')}</p>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <span className="text-sm font-medium text-gray-700">Rp {total.toLocaleString()}</span>
        <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${ORDER_STATUS_STYLE[order.status] || 'bg-gray-100 text-gray-600'}`}>
          {order.status}
        </span>
      </div>
    </button>
  );
}

function OrderHistoryPanel({
  orders,
  loading,
  search,
  onSearchChange,
  onSelect,
  emptyLabel,
}: {
  orders: Order[];
  loading: boolean;
  search: string;
  onSearchChange: (v: string) => void;
  onSelect: (order: Order) => void;
  emptyLabel: string;
}) {
  const term = search.trim().toLowerCase();
  const filtered = orders.filter(
    (o) => !term || o.nama_customer.toLowerCase().includes(term) || String(o.id).includes(term)
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <span className="absolute left-3.5 top-1/2 -translate-y-1/2">
          <SearchIcon />
        </span>
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Cari nama customer atau nomor pesanan..."
          className="w-full border border-gray-200 rounded-xl pl-10 pr-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent"
        />
      </div>
      {loading && orders.length === 0 ? (
        <div className="flex flex-col gap-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-16 bg-white rounded-2xl border border-gray-100 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 text-center py-14 px-6">
          <div className="text-3xl mb-2">🗂️</div>
          <p className="text-gray-500 text-sm">{emptyLabel}</p>
        </div>
      ) : (
        filtered.map((order) => <OrderHistoryRow key={order.id} order={order} onView={onSelect} />)
      )}
    </div>
  );
}

function OrderDetailModal({
  order,
  onClose,
  onViewBukti,
}: {
  order: Order;
  onClose: () => void;
  onViewBukti: (url: string) => void;
}) {
  const total = order.items.reduce((sum, item) => sum + item.qty * item.harga_satuan, 0);
  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-1">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Pesanan #{order.id}</h2>
            <p className="text-sm text-gray-500">{order.nama_customer}</p>
          </div>
          <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-medium ${ORDER_STATUS_STYLE[order.status] || 'bg-gray-100 text-gray-600'}`}>
            {order.status}
          </span>
        </div>
        <a
          href={`https://wa.me/${order.no_whatsapp.replace(/[^0-9]/g, '')}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-emerald-600 hover:underline"
        >
          {order.no_whatsapp}
        </a>
        <p className="text-xs text-gray-400 mt-0.5 mb-4">{new Date(order.created_at).toLocaleString('id-ID')}</p>

        <div className="border-t border-gray-100 pt-3 flex flex-col gap-1.5">
          {order.items.map((item) => (
            <div key={item.id} className="flex justify-between text-sm text-gray-700">
              <span>
                {item.qty}x {item.nama_produk}
                {item.catatan ? <span className="text-gray-400"> ({item.catatan})</span> : null}
              </span>
              <span className="text-gray-500">Rp {(item.qty * item.harga_satuan).toLocaleString()}</span>
            </div>
          ))}
        </div>

        {order.bukti_bayar_duplicate_ids && order.bukti_bayar_duplicate_ids.length > 0 && (
          <div className="mt-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2">
            ⚠️ Gambar bukti transfer ini SAMA PERSIS dengan pesanan #{order.bukti_bayar_duplicate_ids.join(', #')}.
          </div>
        )}

        {order.status === 'Ditolak' && order.rejection_reason && (
          <div className="mt-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2">
            <span className="font-semibold">Alasan ditolak:</span> {order.rejection_reason}
          </div>
        )}

        <div className="border-t border-gray-100 mt-3 pt-3 flex items-center justify-between gap-3">
          <span className="font-semibold text-gray-900">Total: Rp {total.toLocaleString()}</span>
          {order.bukti_bayar_path ? (
            <button
              onClick={() => onViewBukti(`${KATALOG_API_URL}${order.bukti_bayar_path}`)}
              className="text-sm text-emerald-600 hover:underline font-medium"
            >
              Lihat Bukti Bayar
            </button>
          ) : (
            <span className="text-xs text-gray-400">Belum ada bukti bayar</span>
          )}
        </div>

        <button
          onClick={onClose}
          className="w-full mt-5 px-4 py-2.5 rounded-xl text-sm font-medium text-gray-600 border border-gray-200 hover:bg-gray-50 transition-colors"
        >
          Tutup
        </button>
      </div>
    </div>
  );
}

function DapurHistoryRow({ order, onView }: { order: DapurHistoryOrder; onView: (order: DapurHistoryOrder) => void }) {
  return (
    <button
      onClick={() => onView(order)}
      className="w-full text-left bg-white rounded-2xl shadow-sm border border-gray-100 p-4 flex items-center justify-between gap-3 hover:border-emerald-200 hover:bg-emerald-50/30 transition-colors"
    >
      <div>
        <p className="font-semibold text-gray-900">Pesanan #{order.id}</p>
        <p className="text-xs text-gray-400">{new Date(order.created_at).toLocaleString('id-ID')}</p>
      </div>
      <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${ORDER_STATUS_STYLE[order.status] || 'bg-gray-100 text-gray-600'}`}>
        {order.status}
      </span>
    </button>
  );
}

function DapurDetailModal({ order, onClose }: { order: DapurHistoryOrder; onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 mb-1">
          <h2 className="text-lg font-semibold text-gray-900">Pesanan #{order.id}</h2>
          <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-medium ${ORDER_STATUS_STYLE[order.status] || 'bg-gray-100 text-gray-600'}`}>
            {order.status}
          </span>
        </div>
        <p className="text-xs text-gray-400 mb-4">{new Date(order.created_at).toLocaleString('id-ID')}</p>
        <div className="border-t border-gray-100 pt-3 flex flex-col gap-1.5">
          {order.items.map((item) => (
            <div key={item.id} className="text-sm text-gray-800">
              <span className="font-medium">{item.qty}x {item.nama_produk}</span>
              {item.catatan ? <span className="text-gray-400"> ({item.catatan})</span> : null}
            </div>
          ))}
        </div>
        <button
          onClick={onClose}
          className="w-full mt-5 px-4 py-2.5 rounded-xl text-sm font-medium text-gray-600 border border-gray-200 hover:bg-gray-50 transition-colors"
        >
          Tutup
        </button>
      </div>
    </div>
  );
}

export default function AdminPage() {
  // ------- AUTH -------
  const [role, setRole] = useState<Role | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [pin, setPin] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${KATALOG_API_URL}/auth/me`, { method: 'POST', credentials: 'include' });
        const data = await res.json();
        setRole(data.role || null);
      } catch {
        setRole(null);
      } finally {
        setAuthChecked(true);
      }
    })();
  }, []);

  const login = async () => {
    if (loggingIn || !pin.trim()) return;
    setLoggingIn(true);
    setLoginError('');
    try {
      const res = await fetch(`${KATALOG_API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ pin: pin.trim() }),
      });
      const data = await res.json();
      if (!data.success) {
        setLoginError(data.message || 'PIN salah');
        return;
      }
      setRole(data.role);
      setPin('');
    } catch {
      setLoginError('Gagal terhubung ke server.');
    } finally {
      setLoggingIn(false);
    }
  };

  const logout = async () => {
    try {
      await fetch(`${KATALOG_API_URL}/auth/logout`, { method: 'POST', credentials: 'include' });
    } catch {
      // gak masalah kalau request gagal — tetep bersihin sesi di sisi client
    }
    setRole(null);
  };

  // ------- PESANAN (role: pesanan) -------
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);
  const pendingCountRef = useRef<number | null>(null);
  const [confirmingOrder, setConfirmingOrder] = useState<Order | null>(null);
  // Pesanan yang lagi mau ditolak (bukti transfer gak valid dll) — alasan
  // wajib diisi dulu (dicek juga di backend), biar ada jejak jelas buat
  // referensi admin pas ngehubungin customer lewat WhatsApp
  const [rejectingOrder, setRejectingOrder] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [pesananTab, setPesananTab] = useState<'aktif' | 'riwayat'>('aktif');
  const [orderHistorySearch, setOrderHistorySearch] = useState('');
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);

  const [qrisPath, setQrisPath] = useState<string | null>(null);
  const [qrisFile, setQrisFile] = useState<File | null>(null);
  const [uploadingQris, setUploadingQris] = useState(false);
  const [viewingBuktiUrl, setViewingBuktiUrl] = useState<string | null>(null);

  // Reset pencarian riwayat pas ganti role (misal logout dari pesanan ->
  // login lagi sebagai produk) biar gak kebawa istilah pencarian yang gak
  // relevan ke konteks baru
  useEffect(() => {
    setOrderHistorySearch('');
  }, [role]);

  const fetchOrders = async () => {
    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/get_orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({}),
      });
      if (!res.ok) return;
      const data: Order[] = await res.json();

      // Bunyi notifikasi cuma kalau jumlah pesanan "Menunggu" NAIK dibanding
      // pengecekan sebelumnya — biar gak bunyi berulang tiap polling kalau
      // jumlahnya tetap sama, dan gak bunyi pas admin lagi ubah status sendiri
      // (yang bikin jumlah Menunggu turun, bukan naik)
      const pendingCount = data.filter((o) => o.status === 'Menunggu').length;
      if (pendingCountRef.current !== null && pendingCount > pendingCountRef.current) {
        playOrderNotifSound();
      }
      pendingCountRef.current = pendingCount;

      setOrders(data);
    } catch {
      // polling diem-diem gagal gak masalah, coba lagi di interval berikutnya
    }
  };

  const fetchQris = async () => {
    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/get_qris`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({}),
      });
      const data = await res.json();
      setQrisPath(data.path);
    } catch {
      // widget QRIS cukup nampilin kosong kalau gagal, gak perlu error banner utama
    }
  };

  const uploadQris = async () => {
    if (!qrisFile || uploadingQris) return;
    setUploadingQris(true);
    try {
      const formData = new FormData();
      formData.append('qris', qrisFile);
      const res = await fetch(`${KATALOG_API_URL}/katalog/upload_qris`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const data = await res.json();
      if (!data.success) {
        alert(data.message || 'Gagal mengupload QRIS');
        return;
      }
      setQrisPath(data.data.path);
      setQrisFile(null);
    } catch {
      alert('Gagal mengupload QRIS. Cek koneksi ke server.');
    } finally {
      setUploadingQris(false);
    }
  };

  const updateOrderStatus = async (id: number, status: string) => {
    if (updatingOrderId === id) return;
    setUpdatingOrderId(id);
    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/update_order_status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ id, status }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || 'Gagal mengubah status pesanan');
        return;
      }
      await fetchOrders();
    } catch {
      alert('Gagal mengubah status. Cek koneksi ke server.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const rejectOrder = async () => {
    if (!rejectingOrder || !rejectReason.trim() || rejecting) return;
    setRejecting(true);
    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/update_order_status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ id: rejectingOrder.id, status: 'Ditolak', reason: rejectReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || 'Gagal menolak pesanan');
        return;
      }
      await fetchOrders();
      setRejectingOrder(null);
      setRejectReason('');
    } catch {
      alert('Gagal terhubung ke server.');
    } finally {
      setRejecting(false);
    }
  };

  useEffect(() => {
    if (role !== 'pesanan') return;
    fetchOrders();
    fetchQris();
    const interval = setInterval(fetchOrders, ORDERS_POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [role]);

  // ------- DAPUR (role: dapur) -------
  const [dapurQueue, setDapurQueue] = useState<DapurOrder[]>([]);
  const [updatingDapurId, setUpdatingDapurId] = useState<number | null>(null);
  const dapurCountRef = useRef<number | null>(null);
  const [dapurTab, setDapurTab] = useState<'antrian' | 'riwayat'>('antrian');
  const [dapurHistory, setDapurHistory] = useState<DapurHistoryOrder[]>([]);
  const [dapurHistoryLoading, setDapurHistoryLoading] = useState(false);
  const [detailDapurOrder, setDetailDapurOrder] = useState<DapurHistoryOrder | null>(null);
  // "Tandai Siap" sengaja gak langsung eksekusi di klik pertama — begitu
  // ditandai siap, kasir langsung dikasih tau buat serah terima, jadi harus
  // yakin dulu semua item beneran udah kelar dimasak (sama kayak pola
  // confirmingOrder di role pesanan)
  const [confirmingDapurOrder, setConfirmingDapurOrder] = useState<DapurOrder | null>(null);

  const fetchDapurQueue = async () => {
    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/get_dapur_queue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({}),
      });
      if (!res.ok) return;
      const data: DapurOrder[] = await res.json();
      if (dapurCountRef.current !== null && data.length > dapurCountRef.current) {
        playOrderNotifSound();
      }
      dapurCountRef.current = data.length;
      setDapurQueue(data);
    } catch {
      // polling diem-diem gagal, coba lagi interval berikutnya
    }
  };

  const markDisiapkan = async (id: number) => {
    if (updatingDapurId === id) return;
    setUpdatingDapurId(id);
    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/update_order_status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ id, status: 'Disiapkan' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || 'Gagal update status');
        return;
      }
      await fetchDapurQueue();
    } catch {
      alert('Gagal terhubung ke server.');
    } finally {
      setUpdatingDapurId(null);
    }
  };

  useEffect(() => {
    if (role !== 'dapur') return;
    fetchDapurQueue();
    const interval = setInterval(fetchDapurQueue, DAPUR_POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [role]);

  const fetchDapurHistory = async () => {
    setDapurHistoryLoading(true);
    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/get_dapur_history`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({}),
      });
      if (!res.ok) return;
      setDapurHistory(await res.json());
    } catch {
      // riwayat gagal dimuat gak fatal — tab antrian tetap jalan normal
    } finally {
      setDapurHistoryLoading(false);
    }
  };

  // Riwayat dimuat sekali pas tab dibuka (bukan polling terus-terusan kayak
  // antrian aktif) — data yang udah "Disiapkan"/"Selesai" gak butuh update
  // real-time, tinggal refresh manual dengan buka-tutup tab kalau perlu
  useEffect(() => {
    if (role !== 'dapur' || dapurTab !== 'riwayat') return;
    fetchDapurHistory();
  }, [role, dapurTab]);

  // ------- PRODUK (role: produk) -------
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [produkTab, setProdukTab] = useState<'kelola' | 'riwayat'>('kelola');

  const [search, setSearch] = useState('');
  const [filterKategoriId, setFilterKategoriId] = useState('');

  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const [newCategoryOpen, setNewCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryPerluDapur, setNewCategoryPerluDapur] = useState(true);
  const [addingCategory, setAddingCategory] = useState(false);
  const [updatingCategoryId, setUpdatingCategoryId] = useState<number | null>(null);

  // Produk lengkap (gak kena filter/search tabel) — dipakai khusus buat
  // widget ringkasan, biar statistiknya selalu nunjukin gambaran keseluruhan
  const [allProducts, setAllProducts] = useState<Product[]>([]);

  const fetchAllProducts = async () => {
    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/get_products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ search: null, kategori_id: null }),
      });
      if (!res.ok) return;
      setAllProducts(await res.json());
    } catch {
      // widget cukup diem aja kalau gagal, gak perlu ganggu error banner utama
    }
  };

  const fetchProducts = async (search: string, kategoriId: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/get_products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          search: search.trim() || null,
          kategori_id: kategoriId || null,
        }),
      });
      if (!res.ok) throw new Error('Gagal memuat produk');
      const data = await res.json();
      setProducts(data);
    } catch {
      setError('Gagal memuat produk. Cek koneksi ke server.');
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/get_categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error('Gagal memuat kategori');
      const data = await res.json();
      setCategories(data);
    } catch {
      setError('Gagal memuat kategori. Cek koneksi ke server.');
    }
  };

  useEffect(() => {
    if (role !== 'produk') return;
    fetchCategories();
    fetchAllProducts();
  }, [role]);

  useEffect(() => {
    if (role !== 'produk') return;
    const timeout = setTimeout(() => {
      fetchProducts(search, filterKategoriId);
    }, 300);
    return () => clearTimeout(timeout);
  }, [role, search, filterKategoriId]);

  // Balik ke halaman 1 tiap kali hasil pencarian/filter berubah, biar gak
  // nyangkut di halaman kosong kalau hasil barunya lebih sedikit
  useEffect(() => {
    setCurrentPage(1);
  }, [search, filterKategoriId]);

  // Tab "Riwayat Pesanan" buat role produk (admin) numpang pake state
  // `orders`/`fetchOrders` yang sama kayak role pesanan — backend udah
  // dibuka aksesnya buat produk (baca doang, gak bisa ubah status pesanan)
  useEffect(() => {
    if (role !== 'produk' || produkTab !== 'riwayat') return;
    fetchOrders();
  }, [role, produkTab]);

  const openAddModal = () => {
    setEditingId(null);
    setForm(emptyForm);
    setNewCategoryOpen(false);
    setNewCategoryName('');
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingId(product.id);
    setForm({
      nama: product.nama,
      harga: String(product.harga),
      stok: product.stok,
      deskripsi: product.deskripsi || '',
      kategori_id: product.kategori_id ? String(product.kategori_id) : '',
    });
    setNewCategoryOpen(false);
    setNewCategoryName('');
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setForm(emptyForm);
    setNewCategoryOpen(false);
    setNewCategoryName('');
  };

  const submitNewCategory = async () => {
    if (!newCategoryName.trim() || addingCategory) return;
    setAddingCategory(true);
    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/add_category`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ nama: newCategoryName.trim(), perlu_dapur: newCategoryPerluDapur }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || 'Gagal menambah kategori');
        return;
      }
      setCategories((prev) => [...prev, data.data].sort((a, b) => a.nama.localeCompare(b.nama)));
      setForm((prev) => ({ ...prev, kategori_id: String(data.data.id) }));
      setNewCategoryOpen(false);
      setNewCategoryName('');
      setNewCategoryPerluDapur(true);
    } catch {
      alert('Gagal menambah kategori. Cek koneksi ke server.');
    } finally {
      setAddingCategory(false);
    }
  };

  const toggleCategoryPerluDapur = async (category: Category) => {
    setUpdatingCategoryId(category.id);
    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/update_category`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ id: category.id, perlu_dapur: !category.perlu_dapur }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || 'Gagal ubah kategori');
        return;
      }
      setCategories((prev) => prev.map((c) => (c.id === category.id ? data.data : c)));
    } catch {
      alert('Gagal ubah kategori. Cek koneksi ke server.');
    } finally {
      setUpdatingCategoryId(null);
    }
  };

  const submitForm = async () => {
    if (!form.nama.trim()) return alert('Nama produk wajib diisi!');
    if (!form.harga) return alert('Harga wajib diisi!');

    setSaving(true);
    const payload = {
      id: editingId ?? undefined,
      nama: form.nama.trim(),
      harga: Number(form.harga),
      stok: form.stok,
      deskripsi: form.deskripsi.trim() || null,
      kategori_id: form.kategori_id ? Number(form.kategori_id) : null,
    };

    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/${editingId ? 'update_product' : 'add_product'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || 'Gagal menyimpan produk');
        return;
      }
      closeModal();
      fetchProducts(search, filterKategoriId);
      fetchAllProducts();
    } catch {
      alert('Gagal menyimpan produk. Cek koneksi ke server.');
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async (id: number) => {
    if (!confirm('Yakin mau hapus produk ini?')) return;
    try {
      const res = await fetch(`${KATALOG_API_URL}/katalog/delete_product`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || 'Gagal menghapus produk');
        return;
      }
      fetchProducts(search, filterKategoriId);
      fetchAllProducts();
    } catch {
      alert('Gagal menghapus produk. Cek koneksi ke server.');
    }
  };

  const totalProduk = products.length;
  const totalHabis = products.filter((p) => p.stok !== 'Tersedia').length;

  // 1 sumber slot warna per kategori (berbasis POSISI di `categories`, bukan
  // hash nama, biar gak ada 2 kategori kebagian slot yang sama) — dipakai
  // bareng buat badge tabel (Tailwind class) & bar chart widget (hex), jadi
  // 1 kategori selalu tampil warna yang sama persis di seluruh halaman.
  const categorySlotById = new Map(categories.map((c, i) => [c.id, i % BADGE_COLORS.length]));
  const badgeColorById = (id: number | null) => BADGE_COLORS[categorySlotById.get(id ?? -1) ?? 0];
  const categoryColorMap = new Map(categories.map((c) => [c.id, CHART_HEX[categorySlotById.get(c.id)!]]));
  const categoryCounts = categories
    .map((c) => ({ ...c, count: allProducts.filter((p) => p.kategori_id === c.id).length }))
    .sort((a, b) => b.count - a.count);
  const maxCategoryCount = Math.max(1, ...categoryCounts.map((c) => c.count));

  const stokTersedia = allProducts.filter((p) => p.stok === 'Tersedia').length;
  const stokHabisTotal = allProducts.length - stokTersedia;
  const stokTotal = Math.max(1, allProducts.length);

  const totalPages = Math.max(1, Math.ceil(products.length / PAGE_SIZE));
  const pageSafe = Math.min(currentPage, totalPages);
  const paginatedProducts = products.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);

  const pendingOrderCount = orders.filter((o) => o.status === 'Menunggu').length;
  const sortedOrders = [...orders].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const orderTotal = (order: Order) => order.items.reduce((sum, item) => sum + item.qty * item.harga_satuan, 0);
  // "Aktif" = masih ada kerjaan buat kasir; "Selesai"/"Ditolak" (status
  // final, gak butuh aksi apa-apa lagi) pindah ke tab Riwayat biar daftar
  // utama gak numpuk sama pesanan yang udah kelar
  const activeOrders = sortedOrders.filter((o) => o.status !== 'Selesai' && o.status !== 'Ditolak');
  const finalOrders = sortedOrders.filter((o) => o.status === 'Selesai' || o.status === 'Ditolak');

  // Peran "pesanan" pegang: konfirmasi bayar (Menunggu->Diproses, ini yang micu
  // dapur mulai masak) dan serah-terima akhir (Disiapkan->Selesai). Kalau
  // pesanan gak punya item yang perlu dapur sama sekali (minuman doang, dibikin
  // kasir), "Diproses" itu JUGA jatah pesanan buat langsung serahkan ke customer
  // — gak usah nunggu dapur yang emang gak punya kerjaan buat pesanan itu.
  const nextStatusForPesanan = (order: Order) => {
    if (order.status === 'Menunggu') return 'Diproses';
    if (order.status === 'Diproses' && !order.perlu_dapur) return 'Selesai';
    if (order.status === 'Disiapkan') return 'Selesai';
    return null;
  };

  // --------- RENDER: gerbang login ---------
  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <p className="text-gray-400 text-sm">Memuat...</p>
      </div>
    );
  }

  if (!role) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-emerald-50/60 to-gray-50 p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8 w-full max-w-sm">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500 text-white flex items-center justify-center text-xl shadow-sm shadow-emerald-200 mb-4">
            🧋
          </div>
          <h1 className="text-lg font-bold text-gray-900 mb-1">Portal Staf LaTea</h1>
          <p className="text-sm text-gray-500 mb-5">Masukkan PIN sesuai peran kamu buat masuk.</p>
          <input
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && login()}
            placeholder="PIN"
            autoFocus
            className="w-full border border-gray-200 rounded-xl px-4 py-3 text-center text-lg tracking-[0.3em] mb-3 focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent"
          />
          {loginError && <p className="text-sm text-red-600 mb-3">{loginError}</p>}
          <button
            onClick={login}
            disabled={loggingIn || !pin.trim()}
            className="w-full bg-emerald-500 text-white py-3 rounded-xl text-sm font-medium hover:bg-emerald-600 disabled:opacity-50 transition-colors"
          >
            {loggingIn ? 'Memeriksa...' : 'Masuk'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50/60 to-gray-50 p-4 sm:p-8">
      <div className="max-w-6xl mx-auto">

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500 text-white flex items-center justify-center text-xl shadow-sm shadow-emerald-200">
              🧋
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900 leading-tight">
                {role === 'pesanan' ? 'Pesanan Masuk' : role === 'dapur' ? 'Dapur' : 'Kelola Produk'}
              </h1>
              <p className="text-sm text-gray-500">LaTea — masuk sebagai {ROLE_LABEL[role]}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {role === 'produk' && produkTab === 'kelola' && (
              <button
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 bg-emerald-500 text-white px-5 py-2.5 rounded-xl text-sm font-medium shadow-sm shadow-emerald-200 hover:bg-emerald-600 active:scale-[0.98] transition"
              >
                <span className="text-base leading-none">+</span> Tambah Produk
              </button>
            )}
            <button
              onClick={logout}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-gray-500 border border-gray-200 hover:bg-white transition-colors"
            >
              Keluar
            </button>
          </div>
        </div>

        {role === 'produk' && (
        <>
        {/* Tab: Kelola Produk vs Riwayat Pesanan (admin bisa liat riwayat
            lengkap buat oversight, tapi cuma baca — gak ada tombol ubah
            status, itu tetap jatah role pesanan/dapur doang) */}
        <div className="flex gap-2 mb-5">
          <button onClick={() => setProdukTab('kelola')} className={tabButtonClass(produkTab === 'kelola')}>
            Kelola Produk
          </button>
          <button onClick={() => setProdukTab('riwayat')} className={tabButtonClass(produkTab === 'riwayat')}>
            Riwayat Pesanan
          </button>
        </div>

        {produkTab === 'riwayat' ? (
          <OrderHistoryPanel
            orders={sortedOrders}
            loading={ordersLoading}
            search={orderHistorySearch}
            onSearchChange={setOrderHistorySearch}
            onSelect={setDetailOrder}
            emptyLabel="Belum ada pesanan sama sekali."
          />
        ) : (
        <>
        {/* Ringkasan */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
            <p className="text-xs text-gray-400 mb-1">Total Produk</p>
            <p className="text-2xl font-bold text-gray-900">{totalProduk}</p>
          </div>
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
            <p className="text-xs text-gray-400 mb-1">Kategori</p>
            <p className="text-2xl font-bold text-gray-900">{categories.length}</p>
          </div>
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 col-span-2 sm:col-span-1">
            <p className="text-xs text-gray-400 mb-1">Stok Habis</p>
            <p className={`text-2xl font-bold ${totalHabis > 0 ? 'text-red-500' : 'text-gray-900'}`}>{totalHabis}</p>
          </div>
        </div>

        {/* Widget: Produk per Kategori & Status Stok */}
        {allProducts.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-3 mb-5">
            <div className="lg:col-span-3 bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
              <h2 className="text-sm font-semibold text-gray-700 mb-4">Produk per Kategori</h2>
              <div className="flex flex-col gap-2.5">
                {categoryCounts.map((c) => (
                  <div key={c.id} className="flex items-center gap-3">
                    <span className="w-20 shrink-0 text-xs text-gray-500 truncate" title={c.nama}>{c.nama}</span>
                    <div className="flex-1 h-5 flex items-center">
                      <div
                        className="h-5 rounded-r-[4px] transition-all"
                        style={{
                          width: `${Math.max((c.count / maxCategoryCount) * 100, c.count > 0 ? 4 : 0)}%`,
                          backgroundColor: categoryColorMap.get(c.id),
                        }}
                      />
                    </div>
                    <span className="w-6 shrink-0 text-xs font-medium text-gray-700 text-right">{c.count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
              <h2 className="text-sm font-semibold text-gray-700 mb-4">Status Stok</h2>
              <div className="h-5 w-full flex rounded-[4px] overflow-hidden bg-gray-100">
                {stokTersedia > 0 && (
                  <div
                    style={{ width: `${(stokTersedia / stokTotal) * 100}%`, backgroundColor: STATUS_GOOD }}
                  />
                )}
                {stokTersedia > 0 && stokHabisTotal > 0 && <div className="w-[2px] bg-white" />}
                {stokHabisTotal > 0 && (
                  <div
                    style={{ width: `${(stokHabisTotal / stokTotal) * 100}%`, backgroundColor: STATUS_CRITICAL }}
                  />
                )}
              </div>
              <div className="flex items-center gap-4 mt-4">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: STATUS_GOOD }} />
                  <span className="text-xs text-gray-500">Tersedia</span>
                  <span className="text-xs font-semibold text-gray-800">{stokTersedia}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: STATUS_CRITICAL }} />
                  <span className="text-xs text-gray-500">Habis</span>
                  <span className="text-xs font-semibold text-gray-800">{stokHabisTotal}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Kelola Kategori: kategori mana yang perlu dikirim ke dapur */}
        {categories.length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 mb-5">
            <h2 className="text-sm font-semibold text-gray-700 mb-1">Kelola Kategori</h2>
            <p className="text-xs text-gray-400 mb-4">
              Kategori yang ditandai &quot;Kasir langsung&quot; gak akan dikirim ke tampilan dapur — cocok buat minuman yang dibikin di kasir. Klik buat toggle.
            </p>
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleCategoryPerluDapur(c)}
                  disabled={updatingCategoryId === c.id}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors disabled:opacity-50 ${
                    c.perlu_dapur
                      ? 'bg-violet-50 border-violet-200 text-violet-700'
                      : 'bg-pink-50 border-pink-200 text-pink-700'
                  }`}
                  title={c.perlu_dapur ? 'Perlu dapur — klik buat matikan' : 'Kasir langsung — klik buat kirim ke dapur'}
                >
                  {c.nama} · {c.perlu_dapur ? '👨‍🍳 Dapur' : '🧋 Kasir langsung'}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Toolbar */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-3 mb-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2">
              <SearchIcon />
            </span>
            <input
              type="text"
              placeholder="Cari nama produk..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full border border-gray-200 rounded-xl pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent"
            />
          </div>
          <select
            value={filterKategoriId}
            onChange={(e) => setFilterKategoriId(e.target.value)}
            className="border border-gray-200 rounded-xl px-4 py-2.5 text-sm sm:w-56 focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent"
          >
            <option value="">Semua kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.nama}</option>
            ))}
          </select>
        </div>

        {error && (
          <div className="bg-red-50 text-red-600 text-sm rounded-xl px-4 py-3 mb-4 border border-red-100">
            {error}
          </div>
        )}

        {/* Tabel Produk */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="h-10 bg-gray-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-14 px-6">
              <div className="text-3xl mb-2">🔍</div>
              <p className="text-gray-500 text-sm">Belum ada produk yang cocok.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 bg-gray-50/80 border-b border-gray-100">
                    <th className="px-5 py-3 font-medium">Nama</th>
                    <th className="px-5 py-3 font-medium">Kategori</th>
                    <th className="px-5 py-3 font-medium">Harga</th>
                    <th className="px-5 py-3 font-medium">Stok</th>
                    <th className="px-5 py-3 font-medium">Deskripsi</th>
                    <th className="px-5 py-3 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {paginatedProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-emerald-50/40 transition-colors">
                      <td className="px-5 py-3.5 font-medium text-gray-800 whitespace-nowrap">{p.nama}</td>
                      <td className="px-5 py-3.5">
                        {p.kategori_nama ? (
                          <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${badgeColorById(p.kategori_id)}`}>
                            {p.kategori_nama}
                          </span>
                        ) : (
                          <span className="text-gray-300 text-xs">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-gray-700 whitespace-nowrap">Rp {p.harga.toLocaleString()}</td>
                      <td className="px-5 py-3.5">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${p.stok === 'Tersedia' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                          {p.stok}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-gray-400 max-w-xs truncate">{p.deskripsi || '—'}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => openEditModal(p)}
                            title="Edit"
                            className="p-2 rounded-lg text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 transition-colors"
                          >
                            <PencilIcon />
                          </button>
                          <button
                            onClick={() => deleteProduct(p.id)}
                            title="Hapus"
                            className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                          >
                            <TrashIcon />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {!loading && products.length > 0 && (
          <div className="flex items-center justify-between mt-3 px-1">
            <p className="text-xs text-gray-400">
              Menampilkan {(pageSafe - 1) * PAGE_SIZE + 1}–{Math.min(pageSafe * PAGE_SIZE, products.length)} dari {products.length} produk
            </p>
            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={pageSafe === 1}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Sebelumnya
                </button>
                <span className="text-xs text-gray-500 px-2 tabular-nums">
                  {pageSafe} / {totalPages}
                </span>
                <button
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={pageSafe === totalPages}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Selanjutnya
                </button>
              </div>
            )}
          </div>
        )}
        </>
        )}
        </>
        )}

        {role === 'pesanan' && (
          <div className="flex flex-col gap-4">
            {/* Pengaturan QRIS — statis (nominal gak otomatis), customer scan
                terus ketik sendiri nominal sesuai total pesanan */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
              <h2 className="text-sm font-semibold text-gray-700 mb-3">QRIS Pembayaran</h2>
              <div className="flex flex-wrap items-center gap-4">
                {qrisPath ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`${KATALOG_API_URL}${qrisPath}`} alt="QRIS LaTea" className="w-28 h-28 object-contain border border-gray-100 rounded-lg" />
                ) : (
                  <div className="w-28 h-28 flex items-center justify-center border border-dashed border-gray-200 rounded-lg text-xs text-gray-400 text-center px-2">
                    Belum ada QRIS
                  </div>
                )}
                <div className="flex flex-col gap-2">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setQrisFile(e.target.files?.[0] || null)}
                    className="text-sm file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:text-emerald-700 file:text-sm"
                  />
                  <button
                    onClick={uploadQris}
                    disabled={!qrisFile || uploadingQris}
                    className="self-start bg-emerald-500 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-emerald-600 disabled:opacity-50 transition-colors"
                  >
                    {uploadingQris ? 'Mengupload...' : qrisPath ? 'Ganti QRIS' : 'Upload QRIS'}
                  </button>
                </div>
              </div>
            </div>

            {/* Tab: pesanan yang masih ada kerjaan buat kasir vs riwayat yang
                udah "Selesai" — biar daftar aktif gak numpuk pesanan lama */}
            <div className="flex gap-2">
              <button onClick={() => setPesananTab('aktif')} className={tabButtonClass(pesananTab === 'aktif')}>
                Pesanan Aktif{activeOrders.length > 0 ? ` (${activeOrders.length})` : ''}
              </button>
              <button onClick={() => setPesananTab('riwayat')} className={tabButtonClass(pesananTab === 'riwayat')}>
                Riwayat
              </button>
            </div>

            {pesananTab === 'riwayat' ? (
              <OrderHistoryPanel
                orders={finalOrders}
                loading={ordersLoading}
                search={orderHistorySearch}
                onSearchChange={setOrderHistorySearch}
                onSelect={setDetailOrder}
                emptyLabel="Belum ada pesanan yang selesai/ditolak."
              />
            ) : (
            <>
            {activeOrders.length === 0 && !ordersLoading && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 text-center py-14 px-6">
                <div className="text-3xl mb-2">📭</div>
                <p className="text-gray-500 text-sm">Belum ada pesanan masuk.</p>
              </div>
            )}
            {activeOrders.map((order) => {
              const status = order.status;
              const next = nextStatusForPesanan(order);
              return (
                <div key={order.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                    <div>
                      <p className="font-semibold text-gray-900">
                        #{order.id} — {order.nama_customer}
                      </p>
                      <a
                        href={`https://wa.me/${order.no_whatsapp.replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-emerald-600 hover:underline"
                      >
                        {order.no_whatsapp}
                      </a>
                      <p className="text-xs text-gray-400 mt-0.5">
                        {new Date(order.created_at).toLocaleString('id-ID')}
                      </p>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${ORDER_STATUS_STYLE[status] || 'bg-gray-100 text-gray-600'}`}>
                      {status}
                    </span>
                  </div>

                  <div className="border-t border-gray-100 pt-3 flex flex-col gap-1.5">
                    {order.items.map((item) => (
                      <div key={item.id} className="flex justify-between text-sm text-gray-700">
                        <span>
                          {item.qty}x {item.nama_produk}
                          {item.catatan ? <span className="text-gray-400"> ({item.catatan})</span> : null}
                        </span>
                        <span className="text-gray-500">Rp {(item.qty * item.harga_satuan).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>

                  {order.bukti_bayar_duplicate_ids && order.bukti_bayar_duplicate_ids.length > 0 && (
                    <div className="mt-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2">
                      ⚠️ Gambar bukti transfer ini SAMA PERSIS dengan yang dipakai di pesanan #{order.bukti_bayar_duplicate_ids.join(', #')} — kemungkinan struk lama dipakai ulang. Cek manual sebelum diproses.
                    </div>
                  )}

                  <div className="border-t border-gray-100 mt-3 pt-3 flex items-center justify-between gap-3">
                    <span className="font-semibold text-gray-900">Total: Rp {orderTotal(order).toLocaleString()}</span>
                    <div className="flex items-center gap-2">
                      {order.bukti_bayar_path ? (
                        <button
                          onClick={() => setViewingBuktiUrl(`${KATALOG_API_URL}${order.bukti_bayar_path}`)}
                          className="text-sm text-emerald-600 hover:underline font-medium"
                        >
                          Lihat Bukti Bayar
                        </button>
                      ) : (
                        <span className="text-xs text-gray-400">Belum ada bukti bayar</span>
                      )}
                      {status === 'Diproses' && order.perlu_dapur && (
                        <span className="text-xs text-gray-400 italic">Lagi disiapkan dapur...</span>
                      )}
                      {status === 'Diproses' && !order.perlu_dapur && (
                        <span className="text-xs text-violet-500 italic">Cuma minuman — gak perlu dapur</span>
                      )}
                      {status === 'Menunggu' && (
                        <button
                          onClick={() => { setRejectingOrder(order); setRejectReason(''); }}
                          disabled={updatingOrderId === order.id}
                          title="Bukti transfer gak valid / uang gak masuk setelah dicek mutasi bank"
                          className="px-4 py-2 rounded-xl text-sm font-medium text-red-600 border border-red-200 hover:bg-red-50 disabled:opacity-50 transition-colors"
                        >
                          Tolak
                        </button>
                      )}
                      {next === 'Diproses' && (
                        <button
                          onClick={() => setConfirmingOrder(order)}
                          disabled={updatingOrderId === order.id}
                          title="Pastikan udah cek mutasi bank/e-wallet dulu — sejak Diproses, dapur langsung mulai masak"
                          className="bg-emerald-500 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-emerald-600 disabled:opacity-50 transition-colors"
                        >
                          {updatingOrderId === order.id ? 'Menyimpan...' : 'Konfirmasi Bayar & Proses'}
                        </button>
                      )}
                      {next === 'Selesai' && (
                        <button
                          onClick={() => updateOrderStatus(order.id, 'Selesai')}
                          disabled={updatingOrderId === order.id}
                          className="bg-emerald-500 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-emerald-600 disabled:opacity-50 transition-colors"
                        >
                          {updatingOrderId === order.id ? 'Menyimpan...' : 'Serahkan ke Customer'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            </>
            )}
          </div>
        )}

        {role === 'dapur' && (
          <div className="flex flex-col gap-4">
            <div className="flex gap-2">
              <button onClick={() => setDapurTab('antrian')} className={tabButtonClass(dapurTab === 'antrian')}>
                Antrian{dapurQueue.length > 0 ? ` (${dapurQueue.length})` : ''}
              </button>
              <button onClick={() => setDapurTab('riwayat')} className={tabButtonClass(dapurTab === 'riwayat')}>
                Riwayat
              </button>
            </div>

            {dapurTab === 'riwayat' ? (
              <>
                {dapurHistoryLoading && dapurHistory.length === 0 ? (
                  <div className="flex flex-col gap-3">
                    {[...Array(3)].map((_, i) => (
                      <div key={i} className="h-16 bg-white rounded-2xl border border-gray-100 animate-pulse" />
                    ))}
                  </div>
                ) : dapurHistory.length === 0 ? (
                  <div className="bg-white rounded-2xl shadow-sm border border-gray-100 text-center py-14 px-6">
                    <div className="text-3xl mb-2">🗂️</div>
                    <p className="text-gray-500 text-sm">Belum ada pesanan yang udah disiapkan.</p>
                  </div>
                ) : (
                  dapurHistory.map((order) => (
                    <DapurHistoryRow key={order.id} order={order} onView={setDetailDapurOrder} />
                  ))
                )}
              </>
            ) : (
              <>
                {dapurQueue.length === 0 && (
                  <div className="bg-white rounded-2xl shadow-sm border border-gray-100 text-center py-14 px-6">
                    <div className="text-3xl mb-2">👨‍🍳</div>
                    <p className="text-gray-500 text-sm">Belum ada pesanan yang perlu disiapkan.</p>
                  </div>
                )}
                {dapurQueue.map((order) => (
                  <div key={order.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
                    <div className="flex items-center justify-between mb-3">
                      <p className="font-semibold text-gray-900">Pesanan #{order.id}</p>
                      <p className="text-xs text-gray-400">{new Date(order.created_at).toLocaleTimeString('id-ID')}</p>
                    </div>
                    <div className="border-t border-gray-100 pt-3 flex flex-col gap-1.5 mb-4">
                      {order.items.map((item) => (
                        <div key={item.id} className="text-sm text-gray-800">
                          <span className="font-medium">{item.qty}x {item.nama_produk}</span>
                          {item.catatan ? <span className="text-gray-400"> ({item.catatan})</span> : null}
                        </div>
                      ))}
                    </div>
                    <button
                      onClick={() => setConfirmingDapurOrder(order)}
                      disabled={updatingDapurId === order.id}
                      className="w-full bg-emerald-500 text-white py-2.5 rounded-xl text-sm font-medium hover:bg-emerald-600 disabled:opacity-50 transition-colors"
                    >
                      {updatingDapurId === order.id ? 'Menyimpan...' : 'Tandai Siap'}
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

      </div>

      {/* Modal Tambah/Edit Produk */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-semibold text-gray-900 mb-5">
              {editingId ? 'Edit Produk' : 'Tambah Produk Baru'}
            </h2>

            <div className="flex flex-col gap-4">
              <div>
                <label className="text-xs font-medium text-gray-500 mb-1.5 block">Nama produk</label>
                <input
                  type="text"
                  value={form.nama}
                  onChange={(e) => setForm({ ...form, nama: e.target.value })}
                  className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-gray-500">Kategori</label>
                  <button
                    type="button"
                    onClick={() => setNewCategoryOpen((v) => !v)}
                    className="text-xs text-emerald-600 hover:text-emerald-700 font-medium"
                  >
                    {newCategoryOpen ? 'Batal' : '+ Kategori baru'}
                  </button>
                </div>

                {newCategoryOpen ? (
                  <div className="flex flex-col gap-2">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        autoFocus
                        placeholder="Nama kategori baru"
                        value={newCategoryName}
                        onChange={(e) => setNewCategoryName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && submitNewCategory()}
                        className="flex-1 border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent"
                      />
                      <button
                        type="button"
                        onClick={submitNewCategory}
                        disabled={addingCategory}
                        className="bg-emerald-500 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-emerald-600 disabled:opacity-50"
                      >
                        Tambah
                      </button>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-gray-500">
                      <input
                        type="checkbox"
                        checked={newCategoryPerluDapur}
                        onChange={(e) => setNewCategoryPerluDapur(e.target.checked)}
                        className="rounded border-gray-300"
                      />
                      Perlu dikirim ke dapur (matikan kalau kategori ini minuman/dibikin kasir langsung)
                    </label>
                  </div>
                ) : (
                  <select
                    value={form.kategori_id}
                    onChange={(e) => setForm({ ...form, kategori_id: e.target.value })}
                    className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent"
                  >
                    <option value="">Tanpa kategori</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.nama}</option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1.5 block">Harga</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-gray-400">Rp</span>
                    <input
                      type="number"
                      value={form.harga}
                      onChange={(e) => setForm({ ...form, harga: e.target.value })}
                      className="w-full border border-gray-200 rounded-xl pl-9 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1.5 block">Stok</label>
                  <select
                    value={form.stok}
                    onChange={(e) => setForm({ ...form, stok: e.target.value })}
                    className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent"
                  >
                    <option value="Tersedia">Tersedia</option>
                    <option value="Habis">Habis</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-gray-500 mb-1.5 block">Deskripsi</label>
                <textarea
                  value={form.deskripsi}
                  onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
                  rows={3}
                  className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <button
                onClick={closeModal}
                disabled={saving}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-50 transition-colors"
              >
                Batal
              </button>
              <button
                onClick={submitForm}
                disabled={saving}
                className="bg-emerald-500 text-white px-5 py-2.5 rounded-xl text-sm font-medium shadow-sm shadow-emerald-200 hover:bg-emerald-600 disabled:opacity-50 transition-colors"
              >
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Konfirmasi "Konfirmasi Bayar & Proses" — sengaja dibikin 2 langkah
          (bukan langsung 1 klik) karena ini titik yang micu dapur mulai
          masak, jadi harus yakin dulu uangnya beneran udah masuk */}
      {confirmingOrder && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <div className="text-3xl mb-3">⚠️</div>
            <h2 className="text-lg font-semibold text-gray-900 mb-2">
              Proses pesanan #{confirmingOrder.id}?
            </h2>
            <p className="text-sm text-gray-500 mb-4">
              Sudah dicek mutasi bank/e-wallet-nya — transferan dari <strong>{confirmingOrder.nama_customer}</strong> sejumlah{' '}
              <strong>Rp {orderTotal(confirmingOrder).toLocaleString()}</strong> beneran udah masuk? Bukti transfer yang diupload
              customer BUKAN jaminan uangnya udah sampai. Begitu ditandai "Diproses", dapur bakal langsung mulai masak.
            </p>
            {confirmingOrder.bukti_bayar_duplicate_ids && confirmingOrder.bukti_bayar_duplicate_ids.length > 0 && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2 mb-4">
                ⚠️ Gambar bukti transfer pesanan ini sama persis dengan pesanan #{confirmingOrder.bukti_bayar_duplicate_ids.join(', #')} — ekstra hati-hati.
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmingOrder(null)}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-100 transition-colors"
              >
                Batal
              </button>
              <button
                onClick={() => {
                  updateOrderStatus(confirmingOrder.id, 'Diproses');
                  setConfirmingOrder(null);
                }}
                className="bg-emerald-500 text-white px-5 py-2.5 rounded-xl text-sm font-medium hover:bg-emerald-600 transition-colors"
              >
                Ya, Sudah Masuk — Proses
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tolak pesanan — buat kasus bukti transfer gak valid/uang gak masuk.
          Alasan WAJIB diisi (dicek juga di backend) biar ada jejak jelas buat
          referensi admin pas ngehubungin customer manual lewat WhatsApp,
          karena sistem ini gak punya halaman status buat customer cek sendiri */}
      {rejectingOrder && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <div className="text-3xl mb-3">🚫</div>
            <h2 className="text-lg font-semibold text-gray-900 mb-2">
              Tolak pesanan #{rejectingOrder.id}?
            </h2>
            <p className="text-sm text-gray-500 mb-4">
              Pesanan dari <strong>{rejectingOrder.nama_customer}</strong> bakal ditandai "Ditolak" dan gak bisa diproses lagi.
              Jangan lupa hubungi customer manual lewat WhatsApp buat kasih tau kenapa.
            </p>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Alasan penolakan (wajib)</label>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Alasan penolakan: "
              rows={3}
              autoFocus
              className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm resize-none mb-4 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => { setRejectingOrder(null); setRejectReason(''); }}
                disabled={rejecting}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-50 transition-colors"
              >
                Batal
              </button>
              <button
                onClick={rejectOrder}
                disabled={!rejectReason.trim() || rejecting}
                className="bg-red-600 text-white px-5 py-2.5 rounded-xl text-sm font-medium hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {rejecting ? 'Menyimpan...' : 'Ya, Tolak Pesanan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Konfirmasi "Tandai Siap" — sama kayak konfirmasi pesanan di atas,
          sengaja 2 langkah karena begitu ditandai siap, kasir langsung
          dikasih tau buat serah-terima ke customer */}
      {confirmingDapurOrder && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <div className="text-3xl mb-3">👨‍🍳</div>
            <h2 className="text-lg font-semibold text-gray-900 mb-2">
              Tandai pesanan #{confirmingDapurOrder.id} siap?
            </h2>
            <p className="text-sm text-gray-500 mb-4">
              Pastikan semua item di bawah ini udah beneran selesai dimasak. Begitu ditandai siap, kasir bakal langsung
              tau buat serah-terima ke customer.
            </p>
            <div className="bg-gray-50 rounded-xl px-3 py-2.5 mb-4 flex flex-col gap-1">
              {confirmingDapurOrder.items.map((item) => (
                <div key={item.id} className="text-sm text-gray-700">
                  <span className="font-medium">{item.qty}x {item.nama_produk}</span>
                  {item.catatan ? <span className="text-gray-400"> ({item.catatan})</span> : null}
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmingDapurOrder(null)}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-100 transition-colors"
              >
                Batal
              </button>
              <button
                onClick={() => {
                  markDisiapkan(confirmingDapurOrder.id);
                  setConfirmingDapurOrder(null);
                }}
                className="bg-emerald-500 text-white px-5 py-2.5 rounded-xl text-sm font-medium hover:bg-emerald-600 transition-colors"
              >
                Ya, Sudah Siap
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox bukti transfer */}
      {viewingBuktiUrl && (
        <div
          className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50"
          onClick={() => setViewingBuktiUrl(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={viewingBuktiUrl} alt="Bukti transfer" className="max-w-full max-h-full rounded-lg shadow-2xl" />
          <button
            onClick={() => setViewingBuktiUrl(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/90 text-gray-700 flex items-center justify-center text-xl hover:bg-white"
          >
            ✕
          </button>
        </div>
      )}

      {/* Detail riwayat pesanan (role pesanan & produk) */}
      {detailOrder && (
        <OrderDetailModal order={detailOrder} onClose={() => setDetailOrder(null)} onViewBukti={setViewingBuktiUrl} />
      )}

      {/* Detail riwayat dapur — tetap gak nampilin data customer sama sekali */}
      {detailDapurOrder && (
        <DapurDetailModal order={detailDapurOrder} onClose={() => setDetailDapurOrder(null)} />
      )}
    </div>
  );
}
