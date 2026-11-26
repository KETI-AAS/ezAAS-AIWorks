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

// 본문 글꼴 — ver2 와 같은 IBM Plex Sans KR(400–700). 글꼴 파일을 리포(app/fonts)에 두어 빌드가 바깥 망(Google Fonts)에 닿지 않는다.
// 한글 글리프가 커서 preload 하지 않는다(ver2 와 같음). 라이선스는 app/fonts/OFL-*.txt.
// 글꼴이 오기 전 보이는 대체 글꼴은 Arial 크기 맞춤(next/font/google 이 만들던 것과 같은 방식)이다.
const plexSans = localFont({
  variable: '--font-plex',
  src: [
    { path: './fonts/IBMPlexSansKR-Regular.woff2', weight: '400', style: 'normal' },
    { path: './fonts/IBMPlexSansKR-Medium.woff2', weight: '500', style: 'normal' },
    { path: './fonts/IBMPlexSansKR-SemiBold.woff2', weight: '600', style: 'normal' },
    { path: './fonts/IBMPlexSansKR-Bold.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  adjustFontFallback: 'Arial',
  preload: false,
})
// Geist Mono — 가변(굵기 100–900), 라틴 범위. 고정폭이라 Arial 맞춤 대체 글꼴은 쓰지 않는다.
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
    { media: '(prefers-color-scheme: light)', color: '#f6f6f3' },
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
      className={`${plexSans.variable} ${geistMono.variable} bg-background`}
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
