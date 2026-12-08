"use client"

import { ArrowRight, CheckCircle2, RotateCcw } from "lucide-react"
import Link from "next/link"
import { useState } from "react"

import { JobLog } from "@/components/inference/job-log"
import { PastResults } from "@/components/inference/past-results"
import { ProvenanceBadges, RawJson, ResultBody, SummaryLine, viewOfShown, type Shown } from "@/components/inference/result-body"
import { Button, buttonVariants } from "@/components/ui/button"
import type { useInferenceRun } from "@/hooks/use-inference-run"
import { rangeWord, type InferenceContract } from "@/lib/inference/contract"
import { hasTrainRange, type NextStep } from "@/lib/inference/next-steps"
import { referenceMatch } from "@/lib/inference/reference-match"
import type { SampleRows } from "@/lib/inference/sample-notes"
import { resultNumbers, resultTitle } from "@/lib/inference/result-numbers"
import { cn } from "@/lib/utils"

type Run = ReturnType<typeof useInferenceRun>

// 보낸 입력. 결과 카드가 입력한 값 · 범위 밖 줄 수 · 정답 오차를 이것으로 그린다.
export type SentInput = {
  rows: Record<string, unknown>[]
  outOfRange?: number[]
  file?: File | null
  // CSV 꼴에서 정답 열을 알아봤을 때만. values 는 rows 와 같은 순서 · 같은 길이.
  answers?: { column: string; values: unknown[] } | null
}

// 지금 실행이 끝났을 때의 결과 한 건. 끝나지 않았으면 null.
function shownOfRun(run: Run): Shown | null {
  if (run.phase !== "done" || run.resultId === null || !run.resultKind) return null
  return {
    resultId: run.resultId,
    kind: run.resultKind,
    predictions: run.predictions,
    storageObjectId: run.storageObjectId,
    json: {
      result_id: run.resultId,
      predictions: run.resultKind === "rows" ? run.predictions : null,
      ...(run.resultKind === "file" ? { storage_object_id: run.storageObjectId, done_predictions: run.donePredictions } : {}),
      ...(run.job ? { job_id: run.job.id, done_result_id: run.doneResultId } : {}),
      provenance: run.provenance,
    },
    ms: run.elapsedMs,
    fromHistory: false,
    provenance: run.provenance,
    msFromDe: run.elapsedFromDe,
  }
}

const SUBTITLE: Partial<Record<string, string>> = {
  regression: "입력한 값을 모델이 계산한 결과입니다.",
  classification: "입력한 값을 모델이 판정한 결과입니다.",
}

const detailsClass = "rounded-md border border-border bg-card px-3 py-2"

// 걸음 ③ 결과 확인. 모든 과제에 같은 바깥틀(출처 배지 · 제목 · 다시 실행 단추 · 숫자 칸 셋 · 요약 줄 · 접힘 셋)을 쓰고, 안쪽만 과제가 고른다.
// 진행 · 오류 · 취소는 걸음 ② 가 그린다. 끝난 결과가 없으면 아무것도 그리지 않는다.
export function ResultStep({
  run,
  contract,
  versionId,
  sent,
  onRerun,
  next = [],
  onNext,
  reference = null,
}: {
  run: Run
  contract: InferenceContract
  versionId: number | null
  sent: SentInput | null
  onRerun: () => void
  // 결과 아래 「다음에 할 일」(0255). 주소가 없는 걸음(CSV · 끄기)은 onNext 가 맡는다.
  next?: NextStep[]
  onNext?: (id: NextStep["id"]) => void
  // 묶음 기준 입력 · 답(origin reference). 같은 입력을 넣었을 때만 기준 답과 맞댄 한 줄을 보인다.
  reference?: SampleRows | null
}) {
  // 「지난 결과」 는 한 번 펼친 뒤에만 이력을 읽는다. 펼치지 않으면 읽지 않는다.
  const [pastSeen, setPastSeen] = useState(false)
  const shown = shownOfRun(run)
  if (!shown) return null

  const view = viewOfShown(shown, contract)
  const subtitle = shown.kind === "rows" ? SUBTITLE[view] : undefined

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5" data-testid="result-step">
      <div className="flex flex-col gap-3" data-testid="prediction-result">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-2">
            <ProvenanceBadges shown={shown} />
            <h2 className="text-2xl font-semibold">{resultTitle(view, shown.kind, shown.predictions.length)}</h2>
            {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
          </div>
          <Button onClick={onRerun} data-testid="result-rerun">
            <RotateCcw />
            다른 값으로 다시 실행
          </Button>
        </div>

        <NumbersRow run={run} sent={sent} ranged={hasTrainRange(contract)} inputs={contract.inputs} />

        <SummaryLine shown={shown} />
        <ReferenceLine
          match={
            shown.kind === "rows"
              ? referenceMatch({ sentRows: sent?.rows ?? null, predictions: shown.predictions, referenceRows: reference?.rows ?? null, expected: reference?.expected ?? null })
              : null
          }
        />
        <ResultBody shown={shown} contract={contract} sent={sent} />
      </div>

      {next.length > 0 ? <NextSteps steps={next} onNext={onNext} /> : null}

      <details className={detailsClass} data-testid="past-results-fold" onToggle={(e) => e.currentTarget.open && setPastSeen(true)}>
        <summary className="cursor-pointer text-sm font-medium">지난 결과</summary>
        {pastSeen ? (
          <div className="mt-2">
            <PastResults run={run} contract={contract} versionId={versionId} />
          </div>
        ) : null}
      </details>
      <RawJson value={shown.json} testId="raw-json" />
      <JobLog jobId={run.job?.id ?? null} />
    </section>
  )
}

// 숫자 칸 셋: 모델 처리 시간(엔진 값) · 전체 걸린 시간(화면이 잰 값) · 학습 범위 밖 입력 줄 수. 값을 모르는 칸은 숨긴다.
// 같은 입력의 기준 답과 맞댄 한 줄. 맞댈 수 없으면(다른 입력 · 기준 답 없음) 그리지 않는다. 색만이 아니라 아이콘 + 글로 말한다.
function ReferenceLine({ match }: { match: "same" | "differs" | null }) {
  if (match === null) return null
  return match === "same" ? (
    <p className="flex items-center gap-1.5 text-sm text-success" data-testid="result-reference-match">
      <CheckCircle2 className="size-4" />
      등록 때 기준 답과 같음
    </p>
  ) : (
    <p className="text-sm text-muted-foreground" data-testid="result-reference-match">
      등록 때 기준 답과 다름 — 같은 입력의 기준 답과 값이 다릅니다
    </p>
  )
}

// 다음에 할 일 카드. 시나리오 순서 그대로, 주 걸음(학습) 하나만 채운 단추다.
function NextSteps({ steps, onNext }: { steps: NextStep[]; onNext?: (id: NextStep["id"]) => void }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-4" data-testid="result-next-steps">
      <p className="text-sm font-semibold">다음에 할 일</p>
      <ul className="flex flex-col gap-2">
        {steps.map((s) => (
          <li key={s.id} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3" data-testid={`result-next-${s.id}`}>
            {"href" in s ? (
              <Link href={s.href} className={cn(buttonVariants({ variant: s.primary ? "default" : "outline" }), "w-fit")}>
                {s.label}
                {s.primary ? <ArrowRight /> : null}
              </Link>
            ) : (
              <Button variant="outline" className="w-fit" onClick={() => onNext?.(s.id)}>
                {s.label}
              </Button>
            )}
            <span className="text-xs text-muted-foreground">{s.help}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function NumbersRow({ run, sent, ranged, inputs }: { run: Run; sent: SentInput | null; ranged: boolean; inputs: InferenceContract["inputs"] }) {
  const n = resultNumbers({
    executionMs: run.executionMs,
    elapsedFromDe: run.elapsedFromDe,
    elapsedMs: run.elapsedMs,
    reattached: run.reattached,
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    outOfRange: sent?.outOfRange,
  })
  return (
    <div className="flex flex-wrap gap-2" data-testid="result-numbers">
      {n.modelMs !== null ? <NumberChip label="모델 처리 시간" value={`${n.modelMs} ms`} /> : null}
      {n.totalSeconds !== null ? <NumberChip label="전체 걸린 시간" value={`${n.totalSeconds}초`} /> : null}
      {/* 입력 칸에 학습 범위가 하나도 없으면 범위 밖 줄은 늘 0 이라 뜻이 없다(0255) — 숨긴다 */}
      {ranged && n.outOfRange !== null ? <NumberChip label={`${rangeWord(inputs)} 밖`} value={`${n.outOfRange}줄`} /> : null}
    </div>
  )
}

function NumberChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-32 rounded-lg border border-border bg-muted/30 px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-mono text-base font-semibold">{value}</p>
    </div>
  )
}
