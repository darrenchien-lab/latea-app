'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:57';

type Product = {
  id: number;
  nama: string;
  harga: number;
  stok: string;
  deskripsi: string | null;
  kategori_id: number | null;
  kategori_nama: string | null;
};

type Category = { id: number; nama: string };

type CartItem = {
  key: string;
  nama_produk: string;
  harga_satuan: number;
  qty: number;
  catatan: string;
};

function formatRupiah(value: number) {
  return `Rp ${value.toLocaleString('id-ID')}`;
}

// Getar HP pas momen "berhasil" (pesanan terkirim / bukti transfer terkirim)
// biar kerasa bukan cuma tampilan doang — pola dobel-getar (bukan 1x polos)
// biar beda kerasa sama getaran notifikasi biasa. navigator.vibrate gak
// didukung di semua browser (contoh: Safari iOS), jadi dicek dulu sebelum
// dipanggil — kalau gak ada, ya sudah, animasi visualnya tetap jalan
function triggerSuccessHaptic() {
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate([80, 40, 80]);
  }
}

// Ikon representatif per kategori, dicocokin dari nama kategori (data-driven
// dari DB, jadi dicocokin lewat keyword bukan hardcode id) — dekorasi doang,
// gak dipakai buat logic apapun. Fallback ke piring generik kalau gak cocok.
function categoryIcon(nama: string) {
  const n = nama.toLowerCase();
  if (/kopi|coffee/.test(n)) return '☕';
  if (/teh|tea|milktea|fruity|yakult|fizzy|minuman/.test(n)) return '🧋';
  if (/nasi|rice/.test(n)) return '🍚';
  if (/mie|noodle/.test(n)) return '🍜';
  if (/snack|keripik|cemilan/.test(n)) return '🍟';
  return '🍽️';
}

// Nama cuma huruf, spasi, dan tanda baca umum dalam nama orang (titik buat
// inisial, apostrof/strip buat nama majemuk) — nolak kalau isinya angka/simbol
// aneh, minimal 3 karakter biar gak asal ketik 1 huruf doang
const NAMA_REGEX = /^[A-Za-z\s.'-]{3,50}$/;

// Format nomor HP Indonesia: boleh diawali 08, +62, atau 62, diikuti 8 lagi
// (semua nomor seluler Indonesia diawali 08xx), lalu 7-11 digit lagi
const WHATSAPP_REGEX = /^(\+62|62|0)8[1-9][0-9]{6,10}$/;

function normalizeWhatsapp(raw: string) {
  return raw.replace(/[\s-]/g, '');
}

// Variasi teks sambutan (dipilih random tiap buka halaman) — nuansanya
// sengaja tetap sama (ramah, ngundang, nyebut ragam menu) biar brand voice-nya
// konsisten, cuma kata-katanya yang beda-beda biar gak monoton diliat berulang
const INTRO_VARIANTS = [
  {
    headline: 'Selamat Datang di LaTea!',
    subtext: 'Laper, haus, atau pengen ngemil? Nasi, mie, snack, sampe minuman kekinian kayak milktea & kopi — semua ada di sini. Pesan sekarang, tinggal ambil pas udah siap!',
  },
  {
    headline: 'Haii, Udah Laper Belum?',
    subtext: 'Dari nasi anget, mie kuah, cemilan renyah, sampe milktea & kopi kekinian — semua bisa kamu pesan dari sini, tinggal ambil pas udah siap!',
  },
  {
    headline: 'Yuk, Manjain Perut Kamu!',
    subtext: 'Mau makan berat, ngemil, atau seger-seger minum? LaTea punya semuanya. Pesan sekarang, ambil sendiri tanpa ribet!',
  },
  {
    headline: 'Lagi Pengen Ngemil atau Ngeteh?',
    subtext: 'LaTea siap temenin harimu — nasi, mie, snack, milktea, kopi, semua lengkap. Pesan gampang, ambil kapan aja udah siap!',
  },
  {
    headline: 'Selamat Datang, Sobat LaTea!',
    subtext: 'Menu lengkap dari makanan berat sampe minuman kekinian nunggu kamu. Yuk pesan sekarang, dijamin bikin nagih!',
  },
];

// Posisi bulatan dekoratif ("boba") — dihardcode (bukan Math.random() pas
// render) biar gak beda antara render server & client, sama kayak alasan
// randomisasi teks di bawah ditunda ke useLayoutEffect
const BOBA_DOTS = [
  { top: '8%', left: '12%', size: 14 },
  { top: '18%', left: '78%', size: 20 },
  { top: '32%', left: '25%', size: 10 },
  { top: '55%', left: '85%', size: 16 },
  { top: '70%', left: '10%', size: 22 },
  { top: '85%', left: '60%', size: 12 },
  { top: '15%', left: '48%', size: 8 },
  { top: '92%', left: '30%', size: 18 },
];

const CART_STORAGE_KEY = 'latea_katalog_cart';

function loadCartFromStorage(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    // Cart lama (sebelum ada field `key`) dikasih key baru biar tetap kebaca benar
    return parsed.map((item: CartItem, i: number) => ({ ...item, key: item.key || `${item.nama_produk}-legacy-${i}` }));
  } catch {
    return [];
  }
}

function saveCartToStorage(cart: CartItem[]) {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  } catch {
    // localStorage gak tersedia (private mode dll) — cart tetap jalan di
    // memori aja, cuma gak persist antar refresh, gak fatal
  }
}

export default function Home() {
  const [showIntro, setShowIntro] = useState(true);
  const [introContent, setIntroContent] = useState(INTRO_VARIANTS[0]);

  // Acak teks sambutan SETELAH mount (bukan pas render awal) biar gak beda
  // antara render server & client — sama persis pola yang dipakai di opening
  // message chatbot
  useLayoutEffect(() => {
    setIntroContent(INTRO_VARIANTS[Math.floor(Math.random() * INTRO_VARIANTS.length)]);
  }, []);

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<number | null>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  // Klik chip kategori bikin observer sempet "ngedip" ke section yang dilewatin
  // pas smooth-scroll jalan — flag ini nge-skip update observer sesaat biar
  // chip yang diklik tetep nyala sampe scroll-nya beneran selesai
  const isProgrammaticScroll = useRef(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [step, setStep] = useState<'cart' | 'checkout' | 'success' | 'thankyou'>('cart');

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [modalQty, setModalQty] = useState(1);
  const [modalCatatan, setModalCatatan] = useState('');

  const [namaCustomer, setNamaCustomer] = useState('');
  const [noWhatsapp, setNoWhatsapp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [lastOrderId, setLastOrderId] = useState<number | null>(null);
  const [lastOrderTotal, setLastOrderTotal] = useState(0);

  const [qrisPath, setQrisPath] = useState<string | null>(null);
  const [buktiFile, setBuktiFile] = useState<File | null>(null);
  const [uploadingBukti, setUploadingBukti] = useState(false);
  const [buktiUploaded, setBuktiUploaded] = useState(false);
  const [buktiError, setBuktiError] = useState('');

  useEffect(() => {
    setCart(loadCartFromStorage());
    fetchData();
    fetchQris();
  }, []);

  const fetchQris = async () => {
    try {
      const res = await fetch(`${API_URL}/katalog/get_qris`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      setQrisPath(data.path);
    } catch {
      // gak fatal — kalau gagal, bagian QRIS di layar sukses cukup disembunyikan
    }
  };

  useEffect(() => {
    saveCartToStorage(cart);
  }, [cart]);

  const fetchData = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [prodRes, catRes] = await Promise.all([
        fetch(`${API_URL}/katalog/get_products`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ search: null, kategori_id: null }),
        }),
        fetch(`${API_URL}/katalog/get_categories`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }),
      ]);
      if (!prodRes.ok || !catRes.ok) throw new Error('Gagal ambil data');
      setProducts(await prodRes.json());
      setCategories(await catRes.json());
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  // Kategori sekarang murni buat NAVIGASI (klik = scroll ke section), bukan
  // filter — jadi di sini cuma nyaring berdasarkan pencarian teks
  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((p) => !term || p.nama.toLowerCase().includes(term));
  }, [products, search]);

  // Urutan section HARUS sejalan sama urutan chip kategori di header, biar
  // klik chip ke-N itu emang scroll ke section ke-N (bukan section acak)
  const groupedProducts = useMemo(() => {
    const groups = new Map<string, Product[]>();
    for (const p of filteredProducts) {
      const kategori = p.kategori_nama || 'Lainnya';
      if (!groups.has(kategori)) groups.set(kategori, []);
      groups.get(kategori)!.push(p);
    }
    const orderedNames = categories.map((c) => c.nama).filter((name) => groups.has(name));
    const extraNames = Array.from(groups.keys()).filter((name) => !orderedNames.includes(name));
    return [...orderedNames, ...extraNames].map((name) => [name, groups.get(name)!] as [string, Product[]]);
  }, [filteredProducts, categories]);

  // Scroll-spy: pantau section mana yang lagi kelihatan di viewport (dalam
  // "zona pemicu" tepat di bawah header sticky), lalu nyalain chip kategori
  // yang sesuai secara otomatis — biar chip selalu ngikutin posisi scroll
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (isProgrammaticScroll.current) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length === 0) return;
        const kategoriNama = visible[0].target.getAttribute('data-kategori');
        const cat = categories.find((c) => c.nama === kategoriNama);
        setActiveCategory(cat ? cat.id : null);
      },
      { rootMargin: '-120px 0px -70% 0px', threshold: 0 }
    );
    Object.values(sectionRefs.current).forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [groupedProducts, categories]);

  // Geser strip chip kategori (horizontal) biar chip yang lagi aktif selalu
  // kelihatan — baik pas diklik manual MAUPUN pas scroll-spy di atas ganti
  // activeCategory sendiri gara-gara user scroll manual tanpa klik chip
  const chipRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  useEffect(() => {
    const key = activeCategory === null ? 'all' : String(activeCategory);
    chipRefs.current[key]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [activeCategory]);

  const scrollToCategory = (categoryId: number | null) => {
    setActiveCategory(categoryId);
    const kategoriNama = categoryId === null ? groupedProducts[0]?.[0] : categories.find((c) => c.id === categoryId)?.nama;
    const el = kategoriNama ? sectionRefs.current[kategoriNama] : null;
    if (!el) return;
    isProgrammaticScroll.current = true;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // Kunci sebentar biar observer gak nimpa chip yang baru diklik pas
    // scroll animation masih jalan ngelewatin section lain
    window.setTimeout(() => {
      isProgrammaticScroll.current = false;
    }, 700);
  };

  // Produk + catatan yang SAMA digabung jadi 1 baris (quantity dijumlah);
  // produk sama tapi catatan BEDA jadi baris terpisah (misal "extra pedas" vs
  // "less sugar" buat produk yang sama gak boleh ketuker jadi 1 baris)
  const addToCart = (product: Product, qty: number, catatan: string) => {
    const catatanTrimmed = catatan.trim();
    setCart((prev) => {
      const existingIndex = prev.findIndex((item) => item.nama_produk === product.nama && item.catatan === catatanTrimmed);
      if (existingIndex >= 0) {
        return prev.map((item, i) => (i === existingIndex ? { ...item, qty: item.qty + qty } : item));
      }
      return [...prev, { key: `${product.nama}-${Date.now()}-${Math.random()}`, nama_produk: product.nama, harga_satuan: product.harga, qty, catatan: catatanTrimmed }];
    });
  };

  const updateQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => (item.key === key ? { ...item, qty: item.qty + delta } : item))
        .filter((item) => item.qty > 0)
    );
  };

  const updateCatatan = (key: string, catatan: string) => {
    setCart((prev) => prev.map((item) => (item.key === key ? { ...item, catatan } : item)));
  };

  const removeItem = (key: string) => {
    setCart((prev) => prev.filter((item) => item.key !== key));
  };

  const openAddToCartModal = (product: Product) => {
    setSelectedProduct(product);
    setModalQty(1);
    setModalCatatan('');
  };

  const confirmAddToCart = () => {
    if (!selectedProduct) return;
    addToCart(selectedProduct, modalQty, modalCatatan);
    setSelectedProduct(null);
  };

  const cartCount = cart.reduce((sum, item) => sum + item.qty, 0);
  const cartTotal = cart.reduce((sum, item) => sum + item.qty * item.harga_satuan, 0);

  const openCart = () => {
    setStep('cart');
    setSubmitError('');
    setCartOpen(true);
  };

  const submitOrder = async () => {
    if (submitting) return;
    if (!namaCustomer.trim()) {
      setSubmitError('Nama wajib diisi');
      return;
    }
    if (!NAMA_REGEX.test(namaCustomer.trim())) {
      setSubmitError('Nama cuma boleh huruf & spasi, minimal 3 karakter (gak boleh angka/simbol)');
      return;
    }
    if (!noWhatsapp.trim()) {
      setSubmitError('Nomor WhatsApp wajib diisi');
      return;
    }
    if (!WHATSAPP_REGEX.test(normalizeWhatsapp(noWhatsapp))) {
      setSubmitError('Nomor WhatsApp gak valid. Contoh format: 081234567890 atau +6281234567890');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await fetch(`${API_URL}/katalog/create_order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama_customer: namaCustomer.trim(),
          no_whatsapp: normalizeWhatsapp(noWhatsapp),
          items: cart,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setSubmitError(data.message || 'Gagal membuat pesanan');
        return;
      }
      setLastOrderId(data.data.id);
      setLastOrderTotal(cartTotal);
      setCart([]);
      setNamaCustomer('');
      setNoWhatsapp('');
      setBuktiFile(null);
      setBuktiUploaded(false);
      setBuktiError('');
      setStep('success');
      triggerSuccessHaptic();
    } catch {
      setSubmitError('Gagal terhubung ke server, coba lagi ya.');
    } finally {
      setSubmitting(false);
    }
  };

  // Klik "Selesai" -> tampilin ucapan terima kasih sebentar, terus otomatis
  // balik ke halaman utama (nutup drawer + munculin lagi layar sambutan),
  // biar transaksi berikutnya mulai dari awal yang bersih
  useEffect(() => {
    if (step !== 'thankyou') return;
    const timeout = setTimeout(() => {
      setCartOpen(false);
      setShowIntro(true);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }, 2200);
    return () => clearTimeout(timeout);
  }, [step]);

  const uploadBuktiBayar = async () => {
    if (!buktiFile || !lastOrderId || uploadingBukti) return;
    setUploadingBukti(true);
    setBuktiError('');
    try {
      const formData = new FormData();
      formData.append('order_id', String(lastOrderId));
      formData.append('bukti', buktiFile);
      const res = await fetch(`${API_URL}/katalog/upload_bukti_bayar`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!data.success) {
        setBuktiError(data.message || 'Gagal mengupload bukti transfer');
        return;
      }
      setBuktiUploaded(true);
      triggerSuccessHaptic();
    } catch {
      setBuktiError('Gagal terhubung ke server, coba lagi ya.');
    } finally {
      setUploadingBukti(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      {/* Layar sambutan — tampil duluan tiap buka halaman, sengaja gak
          di-skip pakai localStorage karena tujuannya emang bikin kesan
          pertama yang menarik tiap kali customer masuk, bukan cuma onboarding
          sekali doang. Data produk tetap di-fetch di background (lihat
          useEffect di atas) biar pas customer klik lanjut, katalognya udah
          siap tanpa jeda loading. */}
      {showIntro && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-purple-600 via-violet-700 to-fuchsia-900 text-white text-center px-6">
          {/* Blob warna dekoratif, blur gede biar berkesan "aurora" — bukan cuma gradient polos */}
          <div className="absolute -top-20 -left-20 w-72 h-72 rounded-full bg-pink-400 opacity-30 blur-3xl" />
          <div className="absolute -bottom-24 -right-16 w-80 h-80 rounded-full bg-fuchsia-400 opacity-25 blur-3xl" />
          <div className="absolute top-1/3 -right-10 w-56 h-56 rounded-full bg-white opacity-20 blur-3xl" />

          {/* Bulatan kecil bertebaran, kayak butiran boba, buat tekstur latar */}
          <div className="absolute inset-0 pointer-events-none">
            {BOBA_DOTS.map((dot, i) => (
              <span
                key={i}
                className="absolute rounded-full bg-white/10"
                style={{ top: dot.top, left: dot.left, width: dot.size, height: dot.size }}
              />
            ))}
          </div>

          <div className="relative intro-fade-in flex flex-col items-center">
            <div className="text-7xl mb-4 drop-shadow-lg">🧋</div>
            <h1 className="font-baloo text-3xl sm:text-4xl font-extrabold mb-3 drop-shadow-sm">{introContent.headline}</h1>
            <p className="text-fuchsia-50 text-base max-w-sm mb-10 leading-relaxed">
              {introContent.subtext}
            </p>
            <button
              onClick={() => setShowIntro(false)}
              className="cta-pulse font-baloo bg-white text-violet-700 font-bold px-8 py-4 rounded-full shadow-lg text-lg hover:scale-105 active:scale-95 transition"
            >
              Klik untuk Memesan
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="sticky top-0 z-20 bg-white/85 backdrop-blur-md border-b border-violet-100 shadow-sm shadow-violet-100/50">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-3">
          <div className="font-baloo text-xl font-extrabold flex items-center gap-1.5 shrink-0">
            <span className="text-2xl">🧋</span>
            <span className="bg-gradient-to-r from-violet-600 to-fuchsia-600 bg-clip-text text-transparent">LaTea</span>
          </div>
          <div className="relative flex-1 min-w-0">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 text-sm">🔍</span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari menu..."
              className="w-full border border-violet-200 bg-violet-50/40 rounded-full pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400 focus:bg-white transition"
            />
          </div>
          <Link
            href="/status"
            className="shrink-0 w-10 h-10 rounded-full border border-violet-200 text-violet-600 flex items-center justify-center hover:bg-violet-50 transition"
            aria-label="Cek status pesanan"
            title="Cek status pesanan"
          >
            📦
          </Link>
          <button
            onClick={openCart}
            className="relative shrink-0 w-10 h-10 rounded-full bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white flex items-center justify-center shadow-md shadow-violet-300/50 hover:shadow-lg hover:scale-105 active:scale-95 transition"
            aria-label="Buka keranjang"
          >
            🛒
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-[11px] leading-none rounded-full w-5 h-5 flex items-center justify-center font-semibold ring-2 ring-white">
                {cartCount}
              </span>
            )}
          </button>
        </div>
        {/* Category chips */}
        <div className="max-w-5xl mx-auto px-4 pb-3 flex gap-2 overflow-x-auto">
          <button
            ref={(el) => { chipRefs.current['all'] = el; }}
            onClick={() => scrollToCategory(null)}
            className={`shrink-0 px-4 py-1.5 rounded-full text-sm font-medium border transition ${
              activeCategory === null
                ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white border-transparent shadow-md shadow-violet-200'
                : 'bg-white/70 text-neutral-600 border-violet-200 hover:border-violet-400 hover:bg-violet-50'
            }`}
          >
            ✨ Semua
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              ref={(el) => { chipRefs.current[String(c.id)] = el; }}
              onClick={() => scrollToCategory(c.id)}
              className={`shrink-0 px-4 py-1.5 rounded-full text-sm font-medium border transition ${
                activeCategory === c.id
                  ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white border-transparent shadow-md shadow-violet-200'
                  : 'bg-white/70 text-neutral-600 border-violet-200 hover:border-violet-400 hover:bg-violet-50'
              }`}
            >
              {categoryIcon(c.nama)} {c.nama}
            </button>
          ))}
        </div>
      </header>

      {/* Body */}
      <main className="boba-bg-pattern flex-1 max-w-5xl mx-auto w-full px-4 py-6">
        {loading && (
          <div className="flex flex-col items-center justify-center gap-3 py-20">
            <div className="text-4xl animate-bounce">🧋</div>
            <p className="text-neutral-500 text-sm">Memuat menu...</p>
          </div>
        )}
        {loadError && (
          <div className="text-center py-16 flex flex-col items-center gap-3">
            <div className="text-4xl">😵</div>
            <p className="text-neutral-600 mb-1">Gagal memuat menu. Coba lagi ya.</p>
            <button
              onClick={fetchData}
              className="px-5 py-2 bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white rounded-full text-sm font-medium shadow-md shadow-violet-200 hover:shadow-lg hover:scale-105 active:scale-95 transition"
            >
              Muat Ulang
            </button>
          </div>
        )}
        {!loading && !loadError && filteredProducts.length === 0 && (
          <div className="text-center py-16 flex flex-col items-center gap-2">
            <div className="text-4xl">🔎</div>
            <p className="text-neutral-500">Gak ada menu yang cocok.</p>
          </div>
        )}

        {!loading &&
          !loadError &&
          groupedProducts.map(([kategori, items]) => (
            <section
              key={kategori}
              ref={(el) => { sectionRefs.current[kategori] = el; }}
              data-kategori={kategori}
              className="mb-9 scroll-mt-[120px]"
            >
              <h2 className="font-baloo text-lg font-bold text-neutral-800 mb-3 flex items-center gap-2">
                <span className="inline-block w-1.5 h-5 rounded-full bg-gradient-to-b from-violet-500 to-fuchsia-500" />
                <span>{categoryIcon(kategori)} {kategori}</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {items.map((p) => {
                  const habis = p.stok === 'Habis';
                  const totalQtyInCart = cart
                    .filter((item) => item.nama_produk === p.nama)
                    .reduce((sum, item) => sum + item.qty, 0);
                  return (
                    <div
                      key={p.id}
                      className={`group border border-violet-100 rounded-2xl p-4 bg-white flex flex-col gap-2 shadow-sm transition-all duration-200 ${
                        habis ? 'opacity-50' : 'hover:shadow-lg hover:shadow-violet-100 hover:-translate-y-0.5 hover:border-violet-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="shrink-0 w-10 h-10 rounded-xl bg-gradient-to-br from-violet-100 to-fuchsia-100 flex items-center justify-center text-lg">
                            {categoryIcon(p.kategori_nama || '')}
                          </div>
                          <h3 className="font-semibold text-neutral-900 leading-tight pt-1.5">{p.nama}</h3>
                        </div>
                        {habis && (
                          <span className="shrink-0 text-[11px] font-semibold bg-rose-100 text-rose-500 px-2 py-0.5 rounded-full">
                            Habis
                          </span>
                        )}
                      </div>
                      {p.deskripsi && <p className="text-sm text-neutral-500 line-clamp-2">{p.deskripsi}</p>}
                      <div className="mt-auto flex items-center justify-between pt-2">
                        <span className="font-baloo font-bold text-fuchsia-600">{formatRupiah(p.harga)}</span>
                        <button
                          onClick={() => openAddToCartModal(p)}
                          disabled={habis}
                          className="px-3.5 py-1.5 rounded-full text-sm font-medium bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-sm hover:shadow-md hover:scale-105 active:scale-95 disabled:bg-neutral-300 disabled:from-neutral-300 disabled:to-neutral-300 disabled:shadow-none disabled:scale-100 disabled:cursor-not-allowed transition"
                        >
                          {totalQtyInCart > 0 ? `+ (${totalQtyInCart})` : '+ Keranjang'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
      </main>

      {/* Floating checkout bar (mobile-friendly) */}
      {cartCount > 0 && !cartOpen && (
        <button
          onClick={openCart}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white px-6 py-3 rounded-full shadow-xl shadow-violet-300/50 font-medium flex items-center gap-3 hover:scale-105 active:scale-95 transition"
        >
          <span>🛒 {cartCount} item di keranjang</span>
          <span className="font-baloo font-bold">{formatRupiah(cartTotal)}</span>
        </button>
      )}

      {/* Cart / Checkout drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-30 flex justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setCartOpen(false)} />
          <div className="relative w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white">
              <h2 className="font-baloo font-bold text-lg">
                {step === 'cart' && '🛒 Keranjang'}
                {step === 'checkout' && '📝 Checkout'}
                {step === 'success' && '✅ Pesanan Terkirim'}
                {step === 'thankyou' && '🙏 Terima Kasih'}
              </h2>
              <button
                onClick={() => setCartOpen(false)}
                className="w-8 h-8 flex items-center justify-center text-white/90 hover:bg-white/20 rounded-full transition"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {step === 'cart' && (
                <>
                  {cart.length === 0 ? (
                    <div className="text-center py-12 flex flex-col items-center gap-2">
                      <div className="text-4xl">🧋</div>
                      <p className="text-neutral-500">Keranjang masih kosong</p>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-4">
                      {cart.map((item) => (
                        <div key={item.key} className="border-b border-violet-100 pb-4">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-medium text-neutral-900">{item.nama_produk}</p>
                              <p className="text-sm text-neutral-500">{formatRupiah(item.harga_satuan)}</p>
                            </div>
                            <button
                              onClick={() => removeItem(item.key)}
                              className="text-neutral-400 hover:text-rose-600 text-sm"
                            >
                              Hapus
                            </button>
                          </div>
                          <div className="flex items-center gap-3 mt-2">
                            <button
                              onClick={() => updateQty(item.key, -1)}
                              className="w-7 h-7 rounded-full border border-violet-200 flex items-center justify-center hover:bg-violet-50 hover:border-violet-400 transition"
                            >
                              −
                            </button>
                            <span className="w-6 text-center font-medium">{item.qty}</span>
                            <button
                              onClick={() => updateQty(item.key, 1)}
                              className="w-7 h-7 rounded-full border border-violet-200 flex items-center justify-center hover:bg-violet-50 hover:border-violet-400 transition"
                            >
                              +
                            </button>
                          </div>
                          <input
                            type="text"
                            value={item.catatan}
                            onChange={(e) => updateCatatan(item.key, e.target.value)}
                            placeholder="Notes: "
                            className="mt-2 w-full border border-neutral-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {step === 'checkout' && (
                <div className="flex flex-col gap-4">
                  <div>
                    <label className="block text-sm font-medium text-neutral-700 mb-1">Nama</label>
                    <input
                      type="text"
                      value={namaCustomer}
                      onChange={(e) => setNamaCustomer(e.target.value.replace(/[^A-Za-z\s.'-]/g, ''))}
                      placeholder="Nama kamu"
                      maxLength={50}
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-neutral-700 mb-1">Nomor WhatsApp</label>
                    <input
                      type="tel"
                      value={noWhatsapp}
                      onChange={(e) => setNoWhatsapp(e.target.value.replace(/[^0-9+\s-]/g, ''))}
                      placeholder="08xxxxxxxxxx"
                      maxLength={17}
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                  <div className="border border-violet-100 rounded-xl p-3 bg-violet-50/50">
                    <p className="text-sm font-medium text-neutral-700 mb-2">Ringkasan pesanan</p>
                    {cart.map((item) => (
                      <div key={item.key} className="flex justify-between text-sm text-neutral-600 py-0.5">
                        <span>
                          {item.qty}x {item.nama_produk}
                          {item.catatan ? ` (${item.catatan})` : ''}
                        </span>
                        <span>{formatRupiah(item.qty * item.harga_satuan)}</span>
                      </div>
                    ))}
                  </div>
                  {submitError && <p className="text-sm text-rose-600">{submitError}</p>}
                  <p className="text-xs text-neutral-400">
                    Ini estimasi total — admin kami akan konfirmasi ulang sebelum kamu bayar & ambil pesanan.
                  </p>
                </div>
              )}

              {step === 'success' && (
                <div className="flex flex-col gap-5">
                  <div className="text-center py-2 flex flex-col items-center gap-3">
                    <div className="success-ring rounded-full">
                      <div className="success-pop text-5xl">✅</div>
                    </div>
                    <p className="font-baloo font-bold text-neutral-900">Pesanan #{lastOrderId} berhasil dikirim!</p>
                    <p className="text-sm text-neutral-500">
                      Total pesanan: <span className="font-semibold text-fuchsia-600">{formatRupiah(lastOrderTotal)}</span>
                    </p>
                  </div>

                  {qrisPath ? (
                    <div className="border border-violet-100 rounded-2xl p-4 flex flex-col items-center gap-3 bg-gradient-to-b from-violet-50/60 to-transparent">
                      <p className="text-sm font-medium text-neutral-700 text-center">
                        Scan QRIS di bawah ini buat bayar, lalu ketik sendiri nominal <strong>{formatRupiah(lastOrderTotal)}</strong>
                      </p>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`${API_URL}${qrisPath}`} alt="QRIS LaTea" className="w-56 h-56 object-contain rounded-lg shadow-sm bg-white p-2" />

                      {buktiUploaded ? (
                        <div className="success-pop w-full text-center bg-green-50 text-green-700 text-sm rounded-xl py-3 px-3">
                          ✅ Bukti transfer berhasil dikirim! Admin kami akan konfirmasi pembayaran kamu.
                        </div>
                      ) : (
                        <div className="w-full flex flex-col gap-2">
                          <label className="block text-sm font-medium text-neutral-700">Upload bukti transfer</label>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => {
                              setBuktiFile(e.target.files?.[0] || null);
                              setBuktiError('');
                            }}
                            className="w-full text-sm border border-neutral-300 rounded-lg px-3 py-2 file:mr-3 file:py-1 file:px-3 file:rounded-md file:border-0 file:bg-violet-50 file:text-violet-700 file:text-sm"
                          />
                          {buktiError && <p className="text-sm text-rose-600">{buktiError}</p>}
                          <button
                            onClick={uploadBuktiBayar}
                            disabled={!buktiFile || uploadingBukti}
                            className="w-full py-2.5 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-medium shadow-sm hover:shadow-md hover:scale-[1.02] active:scale-95 disabled:bg-neutral-300 disabled:from-neutral-300 disabled:to-neutral-300 disabled:shadow-none disabled:scale-100 transition"
                          >
                            {uploadingBukti ? 'Mengupload...' : 'Kirim Bukti Transfer'}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-neutral-500 text-center">
                      Admin kami akan hubungi kamu lewat WhatsApp buat konfirmasi pembayaran & waktu pengambilan.
                    </p>
                  )}
                </div>
              )}

              {step === 'thankyou' && (
                <div className="text-center py-16 flex flex-col items-center gap-4">
                  <div className="text-6xl">🙏</div>
                  <p className="font-baloo text-xl font-bold bg-gradient-to-r from-violet-600 to-fuchsia-600 bg-clip-text text-transparent">Terima kasih sudah pesan di LaTea!</p>
                  <p className="text-sm text-neutral-500">Sampai jumpa lagi ya~</p>
                </div>
              )}
            </div>

            {step === 'cart' && cart.length > 0 && (
              <div className="border-t border-violet-100 px-5 py-4">
                <div className="flex justify-between font-baloo font-bold text-neutral-900 mb-3">
                  <span>Total</span>
                  <span className="text-fuchsia-600">{formatRupiah(cartTotal)}</span>
                </div>
                <button
                  onClick={() => setStep('checkout')}
                  className="w-full py-3 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-medium shadow-md shadow-violet-200 hover:shadow-lg hover:scale-[1.01] active:scale-95 transition"
                >
                  Lanjut ke Checkout
                </button>
              </div>
            )}

            {step === 'checkout' && (
              <div className="border-t border-violet-100 px-5 py-4 flex gap-3">
                <button
                  onClick={() => setStep('cart')}
                  className="px-4 py-3 rounded-full border border-neutral-300 text-neutral-700 font-medium hover:bg-neutral-50 transition"
                >
                  Kembali
                </button>
                <button
                  onClick={submitOrder}
                  disabled={submitting}
                  className="flex-1 py-3 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-medium shadow-md shadow-violet-200 hover:shadow-lg hover:scale-[1.01] active:scale-95 disabled:bg-neutral-300 disabled:from-neutral-300 disabled:to-neutral-300 disabled:shadow-none disabled:scale-100 transition"
                >
                  {submitting ? 'Mengirim...' : 'Kirim Pesanan'}
                </button>
              </div>
            )}

            {step === 'success' && (
              <div className="border-t border-violet-100 px-5 py-4">
                {buktiUploaded ? (
                  <div className="flex gap-3">
                    <button
                      onClick={() => setCartOpen(false)}
                      className="flex-1 py-3 rounded-full border border-neutral-300 text-neutral-700 font-medium hover:bg-neutral-50 transition"
                    >
                      Pesan Lagi
                    </button>
                    <button
                      onClick={() => setStep('thankyou')}
                      className="flex-1 py-3 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-medium shadow-md shadow-violet-200 hover:shadow-lg hover:scale-[1.01] active:scale-95 transition"
                    >
                      Selesai
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setCartOpen(false)}
                    className="w-full py-3 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-medium shadow-md shadow-violet-200 hover:shadow-lg hover:scale-[1.01] active:scale-95 transition"
                  >
                    Pesan Lagi
                  </button>
                )}
              </div>
            )}

            {step === 'thankyou' && (
              <div className="border-t border-neutral-200 px-5 py-4">
                <p className="text-center text-sm text-neutral-400">Mengarahkan ke halaman utama...</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal pilih jumlah & catatan sebelum masuk keranjang */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setSelectedProduct(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-sm p-5 shadow-2xl border border-violet-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3 mb-1">
              <div className="shrink-0 w-11 h-11 rounded-xl bg-gradient-to-br from-violet-100 to-fuchsia-100 flex items-center justify-center text-xl">
                {categoryIcon(selectedProduct.kategori_nama || '')}
              </div>
              <div>
                <h3 className="font-baloo font-bold text-lg text-neutral-900 leading-tight">{selectedProduct.nama}</h3>
                <p className="text-fuchsia-600 font-semibold">{formatRupiah(selectedProduct.harga)}</p>
              </div>
            </div>

            <label className="block text-sm font-medium text-neutral-700 mb-1 mt-4">Jumlah</label>
            <div className="flex items-center gap-3 mb-4">
              <button
                onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                className="w-9 h-9 rounded-full border border-violet-200 flex items-center justify-center hover:bg-violet-50 hover:border-violet-400 transition"
              >
                −
              </button>
              <span className="w-8 text-center font-semibold">{modalQty}</span>
              <button
                onClick={() => setModalQty((q) => q + 1)}
                className="w-9 h-9 rounded-full border border-violet-200 flex items-center justify-center hover:bg-violet-50 hover:border-violet-400 transition"
              >
                +
              </button>
            </div>

            <label className="block text-sm font-medium text-neutral-700 mb-1">Catatan (opsional)</label>
            <input
              type="text"
              value={modalCatatan}
              onChange={(e) => setModalCatatan(e.target.value)}
              placeholder="Notes: "
              className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm mb-5 focus:outline-none focus:ring-2 focus:ring-violet-500"
            />

            <div className="flex gap-3">
              <button
                onClick={() => setSelectedProduct(null)}
                className="flex-1 py-2.5 rounded-full border border-neutral-300 text-neutral-700 font-medium hover:bg-neutral-50 transition"
              >
                Batal
              </button>
              <button
                onClick={confirmAddToCart}
                className="flex-1 py-2.5 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-medium shadow-sm hover:shadow-md hover:scale-[1.02] active:scale-95 transition"
              >
                Tambah ke Keranjang
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
