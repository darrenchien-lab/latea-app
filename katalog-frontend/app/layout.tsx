import type { Metadata } from "next";
import { Geist, Geist_Mono, Baloo_2 } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Font bulat & playful buat brand/heading — kontras sama Geist yang dipakai
// buat body text, ngasih kesan "hangat & menyenangkan" khas brand boba tea
const baloo = Baloo_2({
  variable: "--font-baloo",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

export const metadata: Metadata = {
  title: "LaTea - Katalog",
  description: "Pesan menu LaTea, ambil sendiri di toko",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} ${baloo.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-white relative">
        {/* Latar putih tetap dominan (bukan diwarnain penuh) — cuma dikasih
            blob warna blur gede di pojok-pojok, samar-samar kayak "aurora",
            biar putihnya kerasa hidup tapi tetap clean & terang buat baca menu */}
        <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none">
          <div className="absolute -top-32 -left-24 w-96 h-96 rounded-full bg-violet-200/50 blur-3xl" />
          <div className="absolute top-1/4 -right-32 w-[28rem] h-[28rem] rounded-full bg-fuchsia-200/40 blur-3xl" />
          <div className="absolute bottom-0 left-1/4 w-80 h-80 rounded-full bg-amber-100/40 blur-3xl" />
          <div className="absolute bottom-1/4 -right-16 w-72 h-72 rounded-full bg-violet-100/50 blur-3xl" />
        </div>
        {children}
      </body>
    </html>
  );
}
