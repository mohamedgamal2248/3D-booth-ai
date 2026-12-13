/** أيقونات خطية بسيطة (24×24، stroke) */
const PATHS: Record<string, string> = {
  walk: "M13 4a2 2 0 1 0 0-.01M10 21l2-6 2 2v4M8 12l2-4h4l2 4 3 1M9 15l1-5",
  video: "M3 6h12v12H3zM15 10l6-3v10l-6-3",
  ar: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M12 7l5 3v5l-5 3-5-3v-5zM7 10l5 3 5-3M12 13v5",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  comment: "M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.5A8 8 0 1 1 21 12z",
  template: "M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z",
  compare: "M3 4h7v16H3zM14 4h7v16h-7zM6.5 8v8M17.5 11v5",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
  elevation: "M3 21h18M5 21V9h6v12M13 21V4h6v17M7 13h2M15 8h2M15 12h2",
  presentation: "M3 4h18v12H3zM12 16v4M8 20h8M7 12l3-3 2 2 4-4",
  ruler: "M3 17 17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2",
  person: "M12 7a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM7 22v-7l-2-1 2-5h10l2 5-2 1v7",
  rotate: "M21 12a9 9 0 1 1-3-6.7M21 3v6h-6",
  moon: "M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  send: "M22 2 11 13M22 2l-7 20-4-9-9-4z",
  image: "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5a1.5 1.5 0 1 0 0-.01",
  sparkles: "M12 3l1.8 4.7L18.5 9.5 13.8 11.3 12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
  download: "M12 3v12M7 10l5 5 5-5M4 21h16",
  share: "M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4",
  undo: "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3",
  redo: "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3",
  trash: "M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  x: "M18 6 6 18M6 6l12 12",
  refresh: "M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12A9 9 0 0 1 18.5 5.8L21 8M21 3v5h-5M3 21v-5h5",
  check: "M20 6 9 17l-5-5",
  chat: "M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z",
  cube: "M12 2 21 7v10l-9 5-9-5V7zM12 22V12M21 7l-9 5-9-5",
  plan: "M3 3h18v18H3zM3 12h8V3M11 21v-5h10",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 3",
  plus: "M12 5v14M5 12h14",
  coins: "M8 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM18.1 10.4A6 6 0 1 1 10.3 18.1M7 6h1v4",
  file: "M14 2H6v20h12V6zM14 2v4h4M9 13h6M9 17h6",
  layers: "M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5",
  key: "M15 7a4 4 0 1 0-3.9 5L4 19v3h3v-2h2v-2h2l2.1-2.1A4 4 0 0 0 15 7zM16 6h.01",
  clip: "M21 11.5 12.5 20a5 5 0 0 1-7-7L14 4.5a3.5 3.5 0 0 1 5 5L10.5 18a2 2 0 0 1-3-3L15 7.5",
  move: "M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  menu: "M3 6h18M3 12h18M3 18h18",
  qr: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM6 6h1v1H6zM17 6h1v1h-1zM6 17h1v1H6zM14 14h3v3h-3zM18 18h3v3h-3zM14 20h1M20 14h1",
  leaf: "M5 21c0-9 5-15 16-16-1 11-7 16-16 16zM5 21l8-8",
  calendar: "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4M7 14h2M11 14h2M15 14h2M7 17h2M11 17h2",
  pen: "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3M4 20h16",
  tag: "M3 12V3h9l9 9-9 9zM7.5 7.5h.01",
  event: "M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6",
};

export function Icon({ name, size = 16, className }: { name: keyof typeof PATHS | string; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}
