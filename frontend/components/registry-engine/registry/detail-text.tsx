import { cn } from "@/lib/utils"

/**
 * 상세 화면(모델 · 데이터셋 · 학습 조합)의 글씨 기준. 키-값 · 설명 글 · 안내 글은 이 네 가지만 쓴다.
 * - KEY: 항목 이름(「언어」 · 「목표 변수」)
 * - VALUE: 항목 값(「Python 3.12」 · 「A1523」)
 * - BODY: 설명 글(모델 설명 · 버전 변경 내용)
 * - NOTE: 안내 · 빈 상태 글(「등록된 … 가 없습니다」)
 */
export const TEXT = {
  // 키(이름)는 값보다 작게(12px) · 진한 회색. 두께는 키 · 값 모두 중간(medium). 값은 14px · 검정
  key: "text-xs leading-5 font-medium text-foreground/70",
  value: "text-sm font-medium text-foreground",
  body: "text-sm leading-6 text-foreground",
  note: "text-sm leading-6 text-muted-foreground",
} as const

/** 카드 안 구역 제목(왼쪽 파란 줄). */
export function SectionTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={cn("border-s-2 border-primary ps-3 text-base font-semibold text-primary", className)}>{children}</h3>
}

/** 키-값 한 줄(왼쪽 이름 · 오른쪽 값, 아래 줄 구분). */
export function KeyValueRow({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-4 border-b border-border py-3 last:border-b-0">
      <dt className={cn("shrink-0 whitespace-nowrap", TEXT.key)}>{label}</dt>
      <dd className={cn("min-w-0 text-right break-words", TEXT.value)}>{value}</dd>
    </div>
  )
}
