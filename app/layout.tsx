import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "한끼의 여유 · 나를 위한 점심",
  description: "내 취향과 도보 시간에 맞는 점심을 찾고, 가능한 곳에서 한 명 예약을 준비하세요.",
  manifest: "/manifest.webmanifest", icons: { icon: "/icon.svg", apple: "/icon.svg" },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "한끼의 여유" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#087f73" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="ko"><body>{children}</body></html>; }
