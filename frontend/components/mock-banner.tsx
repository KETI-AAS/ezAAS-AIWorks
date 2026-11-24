import { Badge } from "@/components/ui/badge"

// 화면에서 샘플(견본 · 소개) 값인 부분을 알린다. 문구는 그 범위만 말한다 — 실제로 엔진 · DB 를 읽는 부분까지
// 시안처럼 읽히게 쓰지 않는다(11-11 사람이 /training 의 옛 문구를 보고 「실제 학습이 개발 안 됐나」 물음).
export function MockBanner({ children, label = "대역" }: { children: React.ReactNode; label?: string }) {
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

// /register(옛 세 단계 흐름). 허브 목록은 등록 서비스가 서버2 에 동기화된 Hub 표를 읽기만 해서 준 진짜 목록이다. 등록은 그 목록에서 고른 인스턴스로만 하고, 서비스가 같은 동기화 자료(셸 · 서브모델 · 개념 설명)로 AASX 를 만들어 등록한다. 파일 올리기는 없고 File 요소의 첨부 파일 내용은 가져오지 않는다.
export const REGISTER_HUB_TEXT =
  "등록은 Hub 목록에서 고른 AAS 로만 합니다. 목록과 AAS 자료는 서버2 에 동기화된 Hub 자료에서 읽고(읽기만), 「등록」을 누르면 등록 서비스가 그 자료로 AASX 를 만들어 등록합니다. 파일 올리기는 없고, AAS 의 File 요소가 가리키는 첨부 파일 내용은 가져오지 않습니다."

// 견본(개발 시드) 모델 — /models 의 견본 칸과 /models/[id] 상세. 올린 모델(DB 행)은 /models 위 칸이다.
export const MODEL_SAMPLE_TEXT =
  "견본(개발 시드) 모델의 설명 · 프레임워크 · 판 · 성능 수치는 샘플 값이고 실제 모델과 다를 수 있습니다. 실제인 것은 추론 가능 표시와 추론 결과뿐입니다. 올린 모델은 모델 목록의 「올린 모델 — Registry DB」에 있고, 「DB」 표시가 붙은 카드는 등록 DB 의 진짜 줄입니다(DB 에 없는 칸은 「—」 · 「수치 없음」)."

export const DATASET_SAMPLE_TEXT =
  "견본(개발 시드) 데이터셋의 설명 · 건수 · 분포는 샘플 값이고 실제와 다를 수 있습니다. 올린 데이터셋은 위 「올린 데이터셋 — Registry DB」에 있고, 「DB」 표시가 붙은 카드는 등록 DB 의 진짜 줄입니다(DB 에 없는 칸은 「—」 · 「수치 없음」)."

export const PAIR_SAMPLE_TEXT =
  "견본(개발 시드) 페어의 이름 · 성능 · 검증 표시는 샘플 값이고 실제와 다를 수 있습니다. 올린 짝은 위 「올린 짝 — Registry DB」에 있고, 「DB」 표시가 붙은 카드는 등록 DB 의 진짜 줄입니다(DB 에 없는 칸은 「—」 · 「수치 없음」)."

// /training 소개 화면. 학습 넣기(/training/start) · 학습 결과(/training/runs/N)는 실제 엔진이다.
export const TRAINING_INTRO_TEXT =
  "이 소개 화면의 숫자 · 그림은 샘플입니다. 「내 데이터로 학습시켜보기」부터는 실제 엔진에서 학습이 돌고, 진행률과 결과도 엔진 기록입니다."
