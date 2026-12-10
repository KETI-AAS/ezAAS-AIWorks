"use client"

import { FlaskConical, RotateCcw } from "lucide-react"
import { Suspense, use } from "react"

import { BaselineTable } from "@/components/inference/baseline-table"
import { Button } from "@/components/ui/button"
import { baselineCaption, baselineFill } from "@/lib/inference/baseline-fill"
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

// 견본을 기다리는 동안: 읽는 중 글만. 등록 묶음의 기준 입력인지 개발 견본인지 아직 모르므로 「예시 자료(실제 아님)」 단추를 그리지 않는다(0299).
function SampleLoading() {
  return (
    <span className="text-xs text-muted-foreground" data-testid="sample-loading">
      입력에 채울 값을 읽는 중
    </span>
  )
}

// 등록 묶음의 기준 입력(origin reference) 자리(0299). 값은 화면이 열릴 때 입력 표에 이미 채워졌다(inference-workbench).
// 여기는 채운 값을 작은 표로 보이고, 고친 뒤 되돌리는 단추를 둔다. 손으로 치는 새 길은 없다.
function BaselineHead({ sampleRows, inputs, disabled, onRowsChange }: Omit<SlotProps, "sampleRows"> & { sampleRows: SampleRows }) {
  if (sampleRows.unavailable !== undefined) {
    return (
      <span className="text-xs text-muted-foreground" data-testid="baseline-unavailable">
        기준 입력을 채우지 못했습니다 — {sampleRows.unavailable}
      </span>
    )
  }
  const mismatch = sampleMismatchText(sampleRows, SHOW_SAMPLE_DATA)
  if (mismatch) {
    return (
      <span className="text-xs text-destructive" data-testid="sample-mismatch">
        {mismatch}
      </span>
    )
  }
  const fill = baselineFill(inputs, sampleRows)
  if (!fill) {
    return (
      <span className="text-xs text-muted-foreground" data-testid="baseline-unavailable">
        기준 입력을 채우지 못했습니다 — 기준 입력에 줄이 없습니다
      </span>
    )
  }
  return (
    <>
      <Button variant="outline" size="sm" disabled={disabled} data-testid="baseline-refill" onClick={() => onRowsChange(fill)}>
        <RotateCcw />
        기준 입력으로 다시 채우기
      </Button>
      <BaselineTable inputs={inputs} row={fill[0]} caption={baselineCaption(sampleRows)} />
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
  if (!rows) return null
  return rows.origin === "reference" ? <BaselineHead sampleRows={rows} {...rest} /> : <SampleHead sampleRows={rows} {...rest} />
}

export function SampleSlot(props: SlotProps) {
  return (
    <Suspense fallback={<SampleLoading />}>
      <SampleResolved {...props} />
    </Suspense>
  )
}
