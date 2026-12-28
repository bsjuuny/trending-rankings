import type { Metadata } from "next";
import "./globals.css";
import ThemeToggle from "@/components/ThemeToggle";


export const metadata: Metadata = {
  title: "Trending Rankings | Real-time Dashboard",
  description: "Real-time search rankings from Google, Signal.bz, Zum, and Nate.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Outfit:wght@500;600;700;800&display=swap" rel="stylesheet" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  const savedTheme = localStorage.getItem('theme');
                  if (savedTheme === 'light') {
                    document.documentElement.classList.add('light');
                  } else if (!savedTheme && window.matchMedia('(prefers-color-scheme: light)').matches) {
                    document.documentElement.classList.add('light');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body suppressHydrationWarning>
        <ThemeToggle />
        {children}
        <footer className="py-6 text-center text-xs text-slate-500">
          <p>공개된 순위·게시글 제목을 모아 보여줍니다. 이름이 실린 항목의 삭제 요청은 처리방침의 문의처로 보내 주세요.</p>
          <a href="/privacy.html" className="underline">개인정보 처리방침 · 삭제 요청</a>
        </footer>
      </body>
    </html>
  );
}
