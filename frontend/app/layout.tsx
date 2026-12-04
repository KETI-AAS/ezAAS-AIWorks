import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'

import { AppShell } from '@/components/app-shell'
import { AstryxProvider } from '@/components/astryx-provider'
import { AuthProvider } from '@/components/auth/auth-provider'
import { BackgroundJobProvider } from '@/components/jobs/background-job-provider'
import { RefreshLoadingOverlay } from '@/components/refresh-loading-overlay'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'

// 본문 글꼴 — v1(c50eac5)과 같은 Geist · Geist Mono. 글꼴 파일을 리포(app/fonts)에 두어 빌드가 바깥 망(Google Fonts)에 닿지 않는다.
// 둘 다 가변(굵기 100–900). Geist 에는 한글 글리프가 없어 한글은 v1 처럼 시스템 글꼴로 그려진다. 라이선스는 app/fonts/OFL-*.txt.
const geistSans = localFont({
  variable: '--font-geist-sans',
  src: [{ path: './fonts/Geist-Variable.woff2', weight: '100 900', style: 'normal' }],
  display: 'swap',
  adjustFontFallback: 'Arial',
})
// 고정폭이라 Arial 맞춤 대체 글꼴은 쓰지 않는다.
const geistMono = localFont({
  variable: '--font-geist-mono',
  src: [{ path: './fonts/GeistMono-latin-wght-normal.woff2', weight: '100 900', style: 'normal' }],
  display: 'swap',
  adjustFontFallback: false,
})

export const metadata: Metadata = {
  title: 'AAS AIWorks — 제조 현장을 위한 AI 모델 탐색 플랫폼',
  description:
    '제조 현장 엔지니어가 AI 모델을 쉽게 탐색하고 활용할 수 있는 AAS AIWorks. 모델의 목적, 학습 데이터, 결과, 활용처를 직관적으로 이해하세요.',
  generator: 'v0.app',
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: 'white' },
    { media: '(prefers-color-scheme: dark)', color: '#1a1d24' },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} bg-background`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(() => {
              const navigation = performance.getEntriesByType('navigation')[0];
              const isReload = navigation?.type === 'reload' || performance.navigation?.type === 1;
              if (!isReload) return;
              const root = document.documentElement;
              root.dataset.refreshing = 'true';
              root.dataset.refreshStartedAt = String(performance.now());
              window.setTimeout(() => {
                delete root.dataset.refreshing;
                delete root.dataset.refreshStartedAt;
              }, 5000);
            })();`,
          }}
        />
      </head>
      <body className="font-sans antialiased">
        <RefreshLoadingOverlay />
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <AstryxProvider>
            <AuthProvider>
              <BackgroundJobProvider>
                <AppShell>{children}</AppShell>
              </BackgroundJobProvider>
            </AuthProvider>
          </AstryxProvider>
          <Toaster />
        </ThemeProvider>
        {/* Vercel 위에서만 켠다. 다른 곳의 운영 빌드에는 /_vercel/insights 가 없어 페이지마다 404 가 난다 */}
        {process.env.VERCEL === '1' && <Analytics />}
      </body>
    </html>
  )
}
