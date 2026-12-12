import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import "./globals.css";

const plex = IBM_Plex_Sans_Arabic({ subsets: ["arabic", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-plex", display: "swap" });

export const metadata: Metadata = {
  title: "Booth AI — استوديو تصميم بوثات المعارض",
  description: "صمّم بوث شركتك للمعارض بالذكاء الاصطناعي: شات يملا البيانات، تصميم ثلاثي الأبعاد قابل للتعديل، تكلفة تقديرية، وملفات تصنيع وطباعة.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={plex.variable}>
      <body>{children}</body>
    </html>
  );
}
