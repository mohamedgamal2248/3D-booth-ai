import type { Metadata } from "next";
import { ExhibitionGame } from "@/components/ExhibitionGame";

export const metadata: Metadata = {
  title: "سباق الشارات — لعبة المعرض",
  description: "لعبة ثلاثية الأبعاد بـ Three.js: اجمع شارات الزوار داخل صالة المعرض قبل انتهاء الوقت.",
};

export default function GamePage() {
  return <ExhibitionGame />;
}
