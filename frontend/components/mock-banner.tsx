import { Badge } from "@/components/ui/badge"

// 아직 서버에 붙지 않은 시안 화면임을 알린다. 붙이면 이 표시를 뺀다.
export function MockBanner({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-testid="mock-banner"
      role="note"
      className="flex items-start gap-2 border-b border-border bg-amber-50 px-4 py-2.5 text-sm text-amber-950 md:px-8 dark:bg-amber-950/30 dark:text-amber-100"
    >
      <Badge variant="outline" className="shrink-0 border-current">
        대역
      </Badge>
      <p>{children}</p>
    </div>
  )
}

export const REGISTER_MOCK_TEXT =
  "이 화면은 서버를 부르지 않는 시안입니다. 올린 파일은 저장되지 않고, 「등록 완료」와 그 뒤의 검증 표시는 실제 결과가 아닙니다."

export const MODEL_SAMPLE_TEXT =
  "모델의 설명 · 프레임워크 · 판 · 성능 수치는 샘플 값이고 실제 모델과 다를 수 있습니다. 실제인 것은 추론 가능 표시와 추론 결과뿐입니다."

export const TRAINING_MOCK_TEXT =
  "이 화면은 서버를 부르지 않는 시안입니다. 학습은 돌지 않고, 진행률과 결과는 미리 적어 둔 값입니다."
