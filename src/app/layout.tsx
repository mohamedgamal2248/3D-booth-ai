import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Booth AI — مصمم بوثات المعارض ثلاثي الأبعاد",
  description: "صمّم بوث شركتك للمعارض بالذكاء الاصطناعي: عرض ثلاثي الأبعاد، تكلفة تقديرية، وملفات تصنيع وطباعة.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
