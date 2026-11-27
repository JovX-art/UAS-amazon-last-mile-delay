import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Amazon Last-Mile: Prediksi keterlambatan & keputusan operasional",
  description:
    "Sistem klasifikasi Random Forest dan mesin rekomendasi mitigasi keterlambatan pengiriman last-mile Amazon.",
  other: {
    "page-type": "software",
    "site-kind": "software",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" data-type="software" data-radius="soft" data-motion="on">
      <body className="min-h-screen bg-[#f5f4f0] font-sans text-[#161a20] antialiased">
        {children}
      </body>
    </html>
  );
}
