import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import localFont from 'next/font/local'
import './globals.css'

import { AppShell } from '@/components/works/ver2-shell'
import { AuthProvider } from '@/components/auth/auth-provider'
import { BackgroundJobProvider } from '@/components/deploy-engine/jobs/background-job-provider'
import { RefreshLoadingOverlay } from '@/components/refresh-loading-overlay'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { APP_NAME, APP_TAGLINE } from '@/lib/brand'

const ver2Font = localFont({
  src: [
    { path: './fonts/ibm-plex-sans-kr/IBMPlexSansKR-Regular.ttf', weight: '400' },
    { path: './fonts/ibm-plex-sans-kr/IBMPlexSansKR-Medium.ttf', weight: '500' },
    { path: './fonts/ibm-plex-sans-kr/IBMPlexSansKR-SemiBold.ttf', weight: '600' },
    { path: './fonts/ibm-plex-sans-kr/IBMPlexSansKR-Bold.ttf', weight: '700' },
  ],
  variable: '--font-plex',
  display: 'swap',
  preload: false,
})
const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] })
// 본문 글꼴은 ezmodel-view 와 같은 Pretendard(한글) — public/fonts/PretendardVariable.woff2
const pretendard = localFont({ src: '../public/fonts/PretendardVariable.woff2', display: 'swap', variable: '--font-pretendard' })
const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: { default: `${APP_NAME} — ${APP_TAGLINE}`, template: `%s · ${APP_NAME}` },
  description:
    `제조 현장 엔지니어가 AI 모델 · 데이터셋을 찾고, 등록하고, 학습 · 추론에 쓰는 ${APP_NAME}. 모델의 목적, 학습 데이터, 결과, 활용처를 한눈에 봅니다.`,
  generator: 'v0.app',
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f7fb' },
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
      className={`${ver2Font.variable} ${pretendard.variable} ${geistSans.variable} ${geistMono.variable} bg-background`}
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
          <AuthProvider>
            <BackgroundJobProvider>
              <TooltipProvider>
                <AppShell>{children}</AppShell>
              </TooltipProvider>
            </BackgroundJobProvider>
          </AuthProvider>
          <Toaster />
        </ThemeProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
