"use client"

import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { DataPreprocessingStep } from "@/components/dataset-engine/training-data/data-preprocessing-step"
import { SemanticMappingStep } from "@/components/dataset-engine/training-data/semantic-mapping-step"
import { UploadStep } from "@/components/dataset-engine/training-data/upload-step"
import { ValidationStep } from "@/components/dataset-engine/training-data/validation-step"
import { TRAINING_MAPPING_ROWS, UPLOAD_PREVIEW_ROWS } from "@/lib/training-data"

// 9월 학습 넣기의 2 ~ 5 단계(데이터 업로드 · Semantic Mapping · 데이터 검증 · 자동 전처리)를 되살린 자리.
// 학습용 데이터를 올리고 · 짝 짓고 · 검증하고 · 전처리하는 일은 AI-ready data 서비스(서버1)가 맡는다. 그 서비스는 아직 붙지 않았다.
// 그래서 9월 부품은 고치지 않고 보이기만 한다: inert 로 감싸 눌러도 아무 일도 하지 않게 하고(가짜 올리기 · 가짜 저장 없음),
// 위에 「AI-ready data 서비스 연결 전」 과 까닭을 붙인다. 이 단계들은 건너뛸 수 있다.
const NOOP = () => undefined

export function PendingFrame({
  step,
  reason,
  onPrev,
  onNext,
  children,
}: {
  step: number
  reason: string
  onPrev: () => void
  onNext: () => void
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-4" data-testid={`train-pending-${step}`}>
      <div className="flex flex-col gap-1 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning-strong" data-testid="train-pending-banner" role="status">
        <p className="font-semibold">AI-ready data 서비스 연결 전</p>
        <p>{reason}</p>
        <p>이 단계는 건너뛸 수 있습니다. 아래 화면은 서비스가 연결되면 사용할 수 있으며, 지금은 누를 수 없습니다.</p>
      </div>
      <div inert aria-hidden="true" className="pointer-events-none select-none opacity-60 [&_.animate-pulse]:animate-none [&_.animate-spin]:animate-none" data-testid={`train-pending-body-${step}`}>
        {children}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button variant="outline" data-testid="train-prev" onClick={onPrev}>
          이전 단계
        </Button>
        <Button data-testid="train-next" onClick={onNext}>
          건너뛰고 다음 단계
        </Button>
      </div>
    </section>
  )
}

type Nav = { onPrev: () => void; onNext: () => void }

export function PendingUploadBody({ onPrev, onNext }: Nav) {
  return (
    <PendingFrame
      step={2}
      reason="학습용 파일을 올려 열 · 행 수를 읽는 일은 AI-ready data 서비스가 합니다. 지금은 파일을 받지 않습니다. 이미 만들어 등록된 데이터셋은 위에서 고르세요."
      onPrev={onPrev}
      onNext={onNext}
    >
      <UploadStep file={null} onFileChange={NOOP} onBack={NOOP} onNext={NOOP} />
    </PendingFrame>
  )
}

export function PendingMappingStep({ onPrev, onNext }: Nav) {
  return (
    <PendingFrame
      step={3}
      reason="데이터 열을 모델 입력의 의미에 연결하는 일은 AI-ready data 서비스가 합니다. 아래 표의 값은 예시이며 이 데이터의 결과가 아닙니다."
      onPrev={onPrev}
      onNext={onNext}
    >
      <SemanticMappingStep mappingRows={TRAINING_MAPPING_ROWS} onMappingRowsChange={NOOP} onBack={NOOP} onNext={NOOP} />
    </PendingFrame>
  )
}

export function PendingValidationStep({ onPrev, onNext }: Nav) {
  return (
    <PendingFrame
      step={4}
      reason="결측 · 라벨 · 불균형을 검사하고 권장 조치를 내는 일은 AI-ready data 서비스가 합니다. 아래 검사 결과는 예시이며 이 데이터의 결과가 아닙니다."
      onPrev={onPrev}
      onNext={onNext}
    >
      <ValidationStep mappingRows={TRAINING_MAPPING_ROWS} onReupload={NOOP} onNext={NOOP} />
    </PendingFrame>
  )
}

export function PendingPreprocessStep({ onPrev, onNext }: Nav) {
  return (
    <PendingFrame
      step={5}
      reason="고른 조치로 데이터를 학습용으로 바꾸는 일은 AI-ready data 서비스가 합니다. 지금은 아무것도 처리하지 않으며 진행률도 오르지 않습니다."
      onPrev={onPrev}
      onNext={onNext}
    >
      <DataPreprocessingStep mappingRows={TRAINING_MAPPING_ROWS} sourceRowCount={UPLOAD_PREVIEW_ROWS.length} onBack={NOOP} onReupload={NOOP} onNext={NOOP} />
    </PendingFrame>
  )
}
