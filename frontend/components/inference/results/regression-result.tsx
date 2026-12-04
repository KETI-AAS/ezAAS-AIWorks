"use client"

import { InputValuesBox } from "@/components/inference/result-sheet"
import type { SentInput } from "@/components/inference/result-step"
import { RoundingNote } from "@/components/inference/results/rounding-note"
import { TableResult } from "@/components/inference/results/table-result"
import type { InferenceContract, OutputField } from "@/lib/inference/contract"
import { errorStats, histogram, significant, summarize, type ErrorStats, type Summary } from "@/lib/inference/regression-summary"
import { formatOutput } from "@/lib/inference/result-registry"
import { sheetOf } from "@/lib/inference/result-sheet"
import { metricName } from "@/lib/training/korean-names"

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

const ROUNDING_TEXT = "요약과 오차 지표는 유효 숫자 여섯 자리로 줄여 보입니다. 원값은 숫자에 마우스를 올리면 보입니다."

// 회귀 결과. 줄이 하나면 숫자 하나, 여러 줄이면 요약 넷 + 표(정답 열이 있으면 오차 지표 · 정답 · 오차 칸).
// 분류 판정 · 확률 막대는 그리지 않는다. 정답 열이 없으면 오차 쪽은 아무것도 그리지 않는다.
export function RegressionResult({
  contract,
  records,
  sent,
}: {
  contract: InferenceContract
  // 엔진 낱값에서 recordsOf 로 만든 줄 목록
  records: unknown[]
  sent: SentInput | null
}) {
  const outputs = contract.outputs
  // 요약 · 오차에 쓰는 출력 칸: 학습 때 정답이던 칸이 있으면 그것, 없으면 첫 칸.
  const primary: OutputField | undefined = outputs.find((o) => o.isTarget) ?? outputs[0]
  const valueOf = (r: unknown) => (isRecord(r) && primary ? r[primary.name] : r)
  const values = records.map(valueOf)
  const inputColumns = contract.inputs.map((i) => i.name)
  const answers = sent?.answers && sent.answers.values.length === records.length ? sent.answers.values : undefined

  if (records.length === 1) {
    return <SingleValue contract={contract} records={records} primary={primary} value={values[0]} sent={sent} />
  }

  const sum = summarize(values)
  const stats = answers ? errorStats(values.map((predicted, i) => ({ predicted, actual: answers[i] }))) : null
  const nums = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v))
  const bins = histogram(nums, 10)
  const unit = primary?.unit

  return (
    <div className="flex flex-col gap-3">
      <SummaryBlocks sum={sum} stats={stats} unit={unit} />
      <TableResult
        outputs={outputs}
        predictions={records}
        inputRows={sent?.rows}
        inputColumns={sent ? inputColumns : undefined}
        outOfRangeRows={sent?.outOfRange}
        answers={answers}
        answerOutput={primary?.name}
      />
      {bins.length > 0 ? <Distribution bins={bins} /> : null}
    </div>
  )
}

// 요약 넷 · 숫자가 아닌 답 줄 수 · (정답이 있으면) 오차 지표 · 줄여 보인다는 말.
function SummaryBlocks({ sum, stats, unit }: { sum: Summary; stats: ErrorStats | null; unit: string | undefined }) {
  return (
    <>
      <div className="flex flex-wrap items-end gap-2" data-testid="regression-summary">
        <Stat label="개수" value={String(sum.count)} />
        <Stat label="평균" value={sum.mean} />
        <Stat label="최소" value={sum.min} />
        <Stat label="최대" value={sum.max} />
        {unit ? <span className="pb-2 text-sm text-muted-foreground">단위 {unit}</span> : null}
      </div>
      {sum.nonNumeric > 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="regression-non-numeric">
          숫자가 아닌 답 {sum.nonNumeric}줄 — 요약에서 뺌
        </p>
      ) : null}
      {stats ? (
        <div className="flex flex-wrap items-end gap-2" data-testid="regression-errors">
          <Stat label="정답 있는 줄" value={String(stats.withAnswer)} />
          <Stat label={metricName("mae").label} value={stats.mae} />
          <Stat label={metricName("rmse").label} value={stats.rmse} />
          <Stat label="가장 큰 오차" value={stats.maxAbs} />
        </div>
      ) : null}
      {sum.count > 0 || stats ? <RoundingNote>{ROUNDING_TEXT}</RoundingNote> : null}
    </>
  )
}

// 요약 칸 하나. 수는 유효 숫자 여섯으로 줄여 보이고 원값은 title 에 둔다. 없으면 「—」.
function Stat({ label, value }: { label: string; value: number | string | null }) {
  const text = typeof value === "number" ? significant(value) : (value ?? "—")
  return (
    <div className="min-w-24 rounded-lg border border-border bg-muted/30 px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-mono text-base font-semibold" title={typeof value === "number" ? String(value) : undefined}>
        {text}
      </p>
    </div>
  )
}

// 한 줄을 보냈을 때: 큰 숫자 하나 + 출력 칸 이름 · 설명 + 입력한 값.
function SingleValue({
  contract,
  records,
  primary,
  value,
  sent,
}: {
  contract: InferenceContract
  records: unknown[]
  primary: OutputField | undefined
  value: unknown
  sent: SentInput | null
}) {
  const others = contract.outputs.filter((o) => o !== primary)
  const first = records[0]
  const units = Object.fromEntries(contract.inputs.map((i) => [i.name, i.unit]))
  const inputs = sheetOf(records, contract.outputs, sent?.rows[0], units).inputs
  return (
    <div className="flex flex-col gap-4" data-testid="regression-single">
      <div>
        <p className="text-sm text-muted-foreground">예측값</p>
        <p className="mt-1 flex flex-wrap items-baseline gap-2">
          <span className="break-all font-mono text-5xl font-bold tabular-nums" data-testid="regression-value">
            {formatOutput({ kind: "value" }, value)}
          </span>
          {primary?.unit ? <span className="text-lg text-muted-foreground">{primary.unit}</span> : null}
        </p>
        {primary ? (
          <p className="mt-2 text-sm text-muted-foreground">
            출력 칸 <span className="font-mono text-foreground">{primary.name}</span>
            {primary.description ? (
              <>
                {" · "}
                <span className="font-mono">{primary.description}</span>
              </>
            ) : null}
          </p>
        ) : null}
      </div>
      {others.length > 0 && isRecord(first) ? (
        <dl className="flex flex-col gap-1 text-sm">
          {others
            .filter((o) => o.name in first)
            .map((o) => (
              <div key={o.name} className="flex flex-wrap items-baseline gap-x-3">
                <dt className="font-mono text-xs text-muted-foreground">{o.name}</dt>
                <dd className="break-all font-mono font-semibold">{formatOutput(o, first[o.name])}</dd>
              </div>
            ))}
        </dl>
      ) : null}
      <InputValuesBox items={inputs} />
    </div>
  )
}

// 값 분포: 같은 폭 10칸으로 나눠 센 줄 수. 거의 한 값만 내는 모델이 한눈에 보인다. 기본은 접어 둔다.
function Distribution({ bins }: { bins: ReturnType<typeof histogram> }) {
  const top = Math.max(...bins.map((b) => b.count))
  return (
    <details className="rounded-md border border-border bg-card px-3 py-2" data-testid="value-histogram">
      <summary className="cursor-pointer text-sm font-medium">값 분포 보기</summary>
      <div className="mt-2 flex flex-col gap-1">
        <p className="text-xs text-muted-foreground">예측값의 가장 작은 값부터 가장 큰 값까지를 같은 폭 {bins.length}칸으로 나눠 센 줄 수입니다.</p>
        {bins.map((b, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,14rem)_minmax(0,1fr)_3rem] items-center gap-2 text-xs" data-testid="histogram-bin">
            <span className="truncate font-mono text-muted-foreground" title={`${b.from} ~ ${b.to}`}>
              {significant(b.from)} ~ {significant(b.to)}
            </span>
            <span className="h-2 overflow-hidden rounded-full bg-muted" role="presentation">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${top > 0 ? (b.count / top) * 100 : 0}%` }} />
            </span>
            <span className="text-right font-mono">{b.count}</span>
          </div>
        ))}
      </div>
    </details>
  )
}
