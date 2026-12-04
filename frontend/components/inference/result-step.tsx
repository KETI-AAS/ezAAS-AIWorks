"use client"

import { RotateCcw } from "lucide-react"
import { useState } from "react"

import { JobLog } from "@/components/inference/job-log"
import { PastResults } from "@/components/inference/past-results"
import { ProvenanceBadges, RawJson, ResultBody, SummaryLine, viewOfShown, type Shown } from "@/components/inference/result-body"
import { Button } from "@/components/ui/button"
import type { useInferenceRun } from "@/hooks/use-inference-run"
import type { InferenceContract } from "@/lib/inference/contract"
import { resultNumbers, resultTitle } from "@/lib/inference/result-numbers"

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
}: {
  run: Run
  contract: InferenceContract
  versionId: number | null
  sent: SentInput | null
  onRerun: () => void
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

        <NumbersRow run={run} sent={sent} />

        <SummaryLine shown={shown} />
        <ResultBody shown={shown} contract={contract} sent={sent} />
      </div>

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
function NumbersRow({ run, sent }: { run: Run; sent: SentInput | null }) {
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
      {n.outOfRange !== null ? <NumberChip label="학습 범위 밖" value={`${n.outOfRange}줄`} /> : null}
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
