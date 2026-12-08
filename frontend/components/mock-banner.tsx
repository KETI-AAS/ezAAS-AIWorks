import { Badge } from "@/components/ui/badge"

// 화면에서 예시(견본 · 소개) 값인 부분을 알린다. 문구는 그 범위만 말한다 — 실제로 엔진 · DB 를 읽는 부분까지
// 시안처럼 읽히게 쓰지 않는다(11-11 사람이 /training 의 옛 문구를 보고 「실제 학습이 개발 안 됐나」 물음).
export function MockBanner({ children, label = "예시" }: { children: React.ReactNode; label?: string }) {
  return (
    <div
      data-testid="mock-banner"
      role="note"
      className="flex items-start gap-2 border-b border-border bg-amber-50 px-4 py-2.5 text-sm text-amber-950 md:px-8 dark:bg-amber-950/30 dark:text-amber-100"
    >
      <Badge variant="outline" className="shrink-0 border-current">
        {label}
      </Badge>
      <p>{children}</p>
    </div>
  )
}

// 예시(개발 시드) 모델 — /models 의 예시 칸과 /models/[id] 상세. 등록한 모델(DB 행)은 /models 목록과 그 아래 접힌 칸이다.
export const MODEL_SAMPLE_TEXT =
  "아래 항목은 예시 자료입니다. 설명 · 프레임워크 · 버전 · 성능 수치가 실제와 다를 수 있습니다. 직접 등록한 모델은 아래 「등록한 모델」에 표시됩니다."

export const DATASET_SAMPLE_TEXT =
  "아래 항목은 예시 자료입니다. 설명 · 건수 · 분포가 실제와 다를 수 있습니다. 직접 등록한 데이터셋은 아래 「등록한 데이터셋」에 표시됩니다."

export const PAIR_SAMPLE_TEXT =
  "아래 항목은 예시 자료입니다. 이름 · 성능 · 검증 표시가 실제와 다를 수 있습니다. 직접 등록한 AI 페어는 아래 「등록한 AI 페어」에 표시됩니다."

// /training 소개 화면. 학습 넣기(/training/start) · 학습 결과(/training/runs/N)는 실제 엔진이다.
export const TRAINING_INTRO_TEXT =
  "이 소개 화면의 숫자 · 그림은 샘플입니다. 「내 데이터로 학습시켜보기」부터는 실제 AI 엔진에서 학습이 돌고, 진행률과 결과도 AI 엔진 기록입니다."
