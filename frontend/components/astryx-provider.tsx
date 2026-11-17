"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { useTheme } from "next-themes"
import { LinkProvider } from "@astryxdesign/core/Link"
import { Theme } from "@astryxdesign/core/theme"
import { registryChocTheme } from "@/src/themes/registry-choc/registry-choc"

// Astryx 컴포넌트가 테마 토큰과 앱 링크(next/link)를 쓰게 한다.
// 밝기 · 어둡기는 앱의 next-themes 가 주인이다 — 그 결과(resolvedTheme)를 넘겨 둘이 따로 놀지 않게 한다.
//
// 마운트 뒤에야 어둡기를 넘긴다: 서버가 그린 HTML 은 밝기("light")인데 브라우저 첫 그림에서 next-themes 는
// 이미 저장된 "dark" 를 알고 있어, 그대로 넘기면 React 가 하이드레이션 때 속성 차이를 고치지 않아
// Astryx 래퍼(data-theme)가 밝기로 굳는다(2026-11-17 실측: 앱은 어두운데 Astryx 카드만 흰색).
// 대가: 어두운 모드 사용자는 첫 그림에서 Astryx 부분이 한 번 밝게 보였다가 바뀐다.
export function AstryxProvider({ children }: { children: React.ReactNode }) {
  const { resolvedTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const mode = mounted && resolvedTheme === "dark" ? "dark" : "light"
  return (
    <Theme theme={registryChocTheme} mode={mode}>
      <LinkProvider component={Link}>{children}</LinkProvider>
    </Theme>
  )
}
