import { Info } from "lucide-react"
import Link from "next/link"

import { Alert, AlertTitle } from "@/components/ui/alert"

// 진짜 줄(DB) 상세 화면의 안내 둘. 견본 줄의 「대역」 배너(MockBanner)와 다르다 — 이쪽은 DB 의 값이다.
export function RealRowNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="border-b border-border px-4 py-2.5 md:px-8" data-testid="real-row-note">
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  )
}

// 등록 서비스에 닿지 못했거나 응답 꼴이 틀릴 때 — 없는 번호(404)와 다르게 말한다.
export function CatalogDetailNotice({ what, listHref, code }: { what: string; listHref: string; code?: string }) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8" data-testid="catalog-detail-notice">
      <Alert role="note" className="border-primary/20 bg-accent text-accent-foreground">
        <Info />
        <AlertTitle>
          등록 서비스에 닿지 못해 {what}을 읽지 못했다{code ? ` (${code})` : ""} — <Link href={listHref} className="underline">목록으로</Link>
        </AlertTitle>
      </Alert>
    </div>
  )
}
