export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
  /** صور مرفقة كـ data URL (PNG/JPEG/WEBP/GIF) */
  images?: string[];
}
