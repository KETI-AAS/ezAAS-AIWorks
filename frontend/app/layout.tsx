import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono, Outfit } from 'next/font/google'
import './globals.css'

import { AppShell } from '@/components/app-shell'
import { AstryxProvider } from '@/components/astryx-provider'
import { AuthProvider } from '@/components/auth/auth-provider'
import { BackgroundJobProvider } from '@/components/jobs/background-job-provider'
import { RefreshLoadingOverlay } from '@/components/refresh-loading-overlay'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] })
// 0078: Astryx 테마(registry-choc)의 영문 · 숫자 글꼴. next/font 가 빌드 때 받아 자체 호스팅한다(실행 때 외부 요청 없음). 한글은 시스템 글꼴.
const outfit = Outfit({ variable: '--font-outfit', subsets: ['latin'] })
const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: 'AI Model Registry — 제조 현장을 위한 AI 모델 탐색 플랫폼',
  description:
    '제조 현장 엔지니어가 AI 모델을 쉽게 탐색하고 활용할 수 있는 AI Model Registry. 모델의 목적, 학습 데이터, 결과, 활용처를 직관적으로 이해하세요.',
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
      className={`${geistSans.variable} ${geistMono.variable} ${outfit.variable} bg-background`}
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
