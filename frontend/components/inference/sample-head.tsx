"use client"

import { FlaskConical } from "lucide-react"
import { Suspense, use } from "react"

import { Button } from "@/components/ui/button"
import type { InputField } from "@/lib/inference/contract"
import { emptyRow, type TextRow } from "@/lib/inference/row-text"
import { sampleMismatchText, type SampleRows } from "@/lib/inference/sample-notes"
import { SHOW_SAMPLE_DATA } from "@/lib/visibility"

type SlotProps = {
  sampleRows: Promise<SampleRows | null>
  inputs: InputField[]
  disabled?: boolean
  onRowsChange: (rows: TextRow[]) => void
}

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
  const hasMismatch = sampleRows.missing !== undefined || sampleRows.wrongType !== undefined
  const mismatch = sampleMismatchText(sampleRows, SHOW_SAMPLE_DATA)
  // 어긋난 개발 견본은 단추도 알림도 없다(예시를 숨긴 판). 어긋나지 않았다면 늘 그렇듯 단추를 보인다.
  if (hasMismatch && !mismatch) return null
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
