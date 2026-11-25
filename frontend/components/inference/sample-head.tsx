"use client"

import { FlaskConical } from "lucide-react"
import { Suspense, use } from "react"

import { Button } from "@/components/ui/button"
import type { InputField } from "@/lib/inference/contract"
import { emptyRow, type TextRow } from "@/lib/inference/row-text"
import type { SampleRows } from "@/lib/inference/sample-notes"

type SlotProps = {
  sampleRows: Promise<SampleRows | null>
  inputs: InputField[]
  disabled?: boolean
  onRowsChange: (rows: TextRow[]) => void
}

// 엇갈림 글의 낱말. 예시 자료 CSV 는 열, 모델에 딸린 예시 입력은 칸.
const WORDS = {
  sample: { missing: "예시 자료의 열이 모델이 받는 입력과 다릅니다 — 없는 열", wrongType: "예시 자료의 값 형식이 모델이 받는 입력과 다릅니다 — 칸" },
  reference: { missing: "예시 입력의 칸이 모델이 받는 입력과 다릅니다 — 없는 칸", wrongType: "예시 입력의 값 형식이 모델이 받는 입력과 다릅니다 — 칸" },
} as const

const loadLabel = (
  <>
    <FlaskConical />
    예시 자료 불러오기(실제 아님)
  </>
)

// 견본을 기다리는 동안: 꺼진 단추와 읽는 중 글. load-sample 표지는 달지 않는다(다 읽은 뒤의 단추만 센다).
function SampleLoading() {
  return (
    <>
      <Button variant="outline" size="sm" disabled>
        {loadLabel}
      </Button>
      <span className="text-xs text-muted-foreground" data-testid="sample-loading">
        예시 자료를 읽는 중
      </span>
    </>
  )
}

// 테스트 데이터 불러오기 단추 자리. 견본이 없거나 명세와 다르면 단추 대신 까닭을 보인다.
function SampleHead({ sampleRows, inputs, disabled, onRowsChange }: Omit<SlotProps, "sampleRows"> & { sampleRows: SampleRows }) {
  const words = WORDS[sampleRows.origin]
  const load = (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled || sampleRows.unavailable !== undefined}
      data-testid="load-sample"
      onClick={() => onRowsChange(sampleRows.rows.map((r) => ({ ...emptyRow(inputs), ...r })))}
    >
      {loadLabel}
    </Button>
  )
  if (sampleRows.unavailable !== undefined) {
    return (
      <>
        {load}
        <span className="text-xs text-muted-foreground" data-testid="sample-unavailable">
          이 모델에는 예시 자료가 없습니다 — {sampleRows.unavailable}
        </span>
      </>
    )
  }
  const mismatch = sampleRows.missing
    ? `${words.missing}: ${sampleRows.missing.join(", ")}`
    : sampleRows.wrongType
      ? `${words.wrongType}: ${sampleRows.wrongType.join(", ")}`
      : null
  if (mismatch) {
    return (
      <span className="text-xs text-destructive" data-testid="sample-mismatch">
        {mismatch}
      </span>
    )
  }
  return (
    <>
      {load}
      {sampleRows.note ? <span className="text-xs text-muted-foreground">{sampleRows.note}</span> : null}
    </>
  )
}

function SampleResolved({ sampleRows, ...rest }: SlotProps) {
  const rows = use(sampleRows)
  return rows ? <SampleHead sampleRows={rows} {...rest} /> : null
}

export function SampleSlot(props: SlotProps) {
  return (
    <Suspense fallback={<SampleLoading />}>
      <SampleResolved {...props} />
    </Suspense>
  )
}
