import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import "./globals.css";
import { LangProvider } from "@/components/LangProvider";

const plex = IBM_Plex_Sans_Arabic({ subsets: ["arabic", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-plex", display: "swap" });

export const metadata: Metadata = {
  title: "Booth AI — استوديو تصميم بوثات المعارض",
  description: "صمّم بوث شركتك للمعارض بالذكاء الاصطناعي: شات يملا البيانات، تصميم ثلاثي الأبعاد قابل للتعديل، تكلفة تقديرية، وملفات تصنيع وطباعة.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${plex.variable} lang-pending`} suppressHydrationWarning>
      <head>
        {/* نطبّق لغة المستخدم قبل أول رسم عشان مايحصلش وميض عربي لمستخدم إنجليزي */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var s=localStorage.getItem("${"booth-ai:lang"}");var l=s==="ar"||s==="en"?s:((navigator.languages||[navigator.language]).some(function(x){return /^ar\\b/i.test(x||"")})?"ar":"en");var h=document.documentElement;h.lang=l;h.dir=l==="ar"?"rtl":"ltr";if(l==="ar")h.classList.remove("lang-pending");}catch(e){document.documentElement.classList.remove("lang-pending")}})();`,
          }}
        />
      </head>
      <body>
        <LangProvider>{children}</LangProvider>
      </body>
    </html>
  );
}
