"use client"

import { InputValuesBox } from "@/components/inference/result-sheet"
import type { SentInput } from "@/components/inference/result-step"
import { RoundingNote } from "@/components/inference/results/rounding-note"
import { TableResult } from "@/components/inference/results/table-result"
import type { InferenceContract } from "@/lib/inference/contract"
import { labelCounts, probabilityBarsOf, verdictOf, type LabelCount, type ProbabilityBar, type Verdict as VerdictItem } from "@/lib/inference/class-view"
import { sheetOf } from "@/lib/inference/result-sheet"

type Row = Record<string, unknown>
const isRecord = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v)

const PERCENT_TEXT = "확률은 소수 한 자리로 줄여 보입니다. 원값은 숫자에 마우스를 올리면 보입니다."

// 분류 결과. 한 줄이면 판정(라벨 이름 표가 있으면 「정상 (0)」) + 확률 칸이 있을 때 클래스별 막대 + 입력한 값,
// 여러 줄이면 라벨별 개수 + 표. 이상 점수 · 잔여 수명 같은 값은 엔진이 주지 않아 두지 않는다.
export function ClassResult({ contract, records, sent }: { contract: InferenceContract; records: unknown[]; sent: SentInput | null }) {
  const outputs = contract.outputs
  const table = (
    <TableResult
      outputs={outputs}
      predictions={records}
      inputRows={sent?.rows}
      inputColumns={sent ? contract.inputs.map((i) => i.name) : undefined}
      outOfRangeRows={sent?.outOfRange}
    />
  )
  const first = records[0]
  if (!isRecord(first)) return table
  if (records.length > 1) {
    const counts = records.every(isRecord) ? labelCounts(records, outputs) : []
    return (
      <div className="flex flex-col gap-3">
        {counts.length > 0 ? <ClassCounts counts={counts} /> : null}
        {table}
      </div>
    )
  }
  const verdict = verdictOf(first, outputs)
  const bars = probabilityBarsOf(first, outputs)
  if (verdict.length === 0 && bars.length === 0) return table
  const units = Object.fromEntries(contract.inputs.map((i) => [i.name, i.unit]))
  return (
    <div className="flex flex-col gap-4" data-testid="class-single">
      {verdict.length > 0 ? <Verdict items={verdict} /> : null}
      {bars.length > 0 ? <Probabilities bars={bars} /> : null}
      <InputValuesBox items={sheetOf(records, outputs, sent?.rows[0], units).inputs} />
    </div>
  )
}

function ClassCounts({ counts }: { counts: LabelCount[] }) {
  return (
    <dl className="flex flex-wrap gap-2" data-testid="class-counts">
      {counts.map((c) => (
        <div key={c.text} className="min-w-28 rounded-lg border border-border bg-muted/30 px-3 py-2">
          <dt className="text-xs text-muted-foreground">{c.text}</dt>
          <dd className="font-mono text-base font-semibold">{c.count}줄</dd>
        </div>
      ))}
    </dl>
  )
}

function Verdict({ items }: { items: VerdictItem[] }) {
  return (
    <div className="rounded-xl border border-border bg-muted/30 p-4" data-testid="result-sheet-verdict">
      <p className="text-xs font-semibold tracking-wider text-muted-foreground">최종 판정</p>
      <dl className="mt-2 flex flex-col gap-2">
        {items.map((v) => (
          <div key={v.name} className="flex flex-wrap items-baseline justify-between gap-x-4">
            <dt className="font-mono text-xs text-muted-foreground">{v.name}</dt>
            <dd className="break-all font-mono text-2xl font-bold" data-testid="class-verdict">
              {v.text}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function Probabilities({ bars }: { bars: ProbabilityBar[] }) {
  return (
    <div className="rounded-xl border border-border p-4" data-testid="class-probabilities">
      <p className="mb-3 text-sm font-semibold">클래스별 예측 확률</p>
      <div className="flex flex-col gap-3">
        {bars.map((b) => (
          <div key={b.name}>
            <div className="mb-1 flex items-center justify-between gap-3 text-sm">
              <span>{b.subject}</span>
              <span className="font-mono font-semibold" title={String(b.value)}>
                {(b.value * 100).toFixed(1)}%
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="presentation">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${b.value * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3">
        <RoundingNote>{PERCENT_TEXT}</RoundingNote>
      </div>
    </div>
  )
}
