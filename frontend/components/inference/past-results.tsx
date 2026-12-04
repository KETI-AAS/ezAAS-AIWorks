"use client"

import { useState } from "react"

import { ProvenanceBadges, RawJson, ResultBody, SummaryLine, type Shown } from "@/components/inference/result-body"
import { RunHistory, type PickedRow } from "@/components/inference/run-history"
import { Button } from "@/components/ui/button"
import type { useInferenceRun } from "@/hooks/use-inference-run"
import { getInferenceResult, isNotServed } from "@/lib/de/client"
import type { InferenceContract } from "@/lib/inference/contract"

type Run = ReturnType<typeof useInferenceRun>
type Picked = { resultId: number; forStart: number | null; loading: boolean; message: string | null; shown: Shown | null }

// 이력 한 줄을 눌러 그 결과를 읽는다. 이 탭에서 끝낸 것(local)은 이미 있는 값을 쓰고, 아니면 엔진에서 읽는다.
async function loadPicked(row: PickedRow, forStart: number | null): Promise<Picked> {
  if (row.local) {
    const s = row.local
    const shown: Shown = {
      resultId: s.resultId,
      kind: s.kind,
      predictions: s.predictions,
      storageObjectId: s.storageObjectId,
      json: { result_id: s.resultId, predictions: s.kind === "rows" ? s.predictions : null, storage_object_id: s.storageObjectId },
      ms: s.executionMs,
      fromHistory: true,
      provenance: s.provenance,
    }
    return { resultId: s.resultId, forStart, loading: false, message: null, shown }
  }
  const r = await getInferenceResult(row.resultId)
  if (r.kind !== "ok") {
    const note = isNotServed(r) ? "AI 엔진이 아직 결과 본문을 주지 않습니다." : r.message
    return { resultId: row.resultId, forStart, loading: false, message: note, shown: null }
  }
  const p = r.data.predictions
  const shown: Shown = {
    resultId: row.resultId,
    kind: Array.isArray(p) ? "rows" : "file",
    predictions: Array.isArray(p) ? p : [],
    storageObjectId: r.data.storage_object_id ?? null,
    json: r.data,
    ms: r.data.execution_ms,
    fromHistory: true,
    provenance: r.data.provenance,
  }
  return { resultId: row.resultId, forStart, loading: false, message: null, shown }
}

// 「지난 결과」: 이력에서 결과 하나를 골라 그 결과를 아래에 그린다. 고른 결과에는 보낸 입력 줄 · 정답이 붙지 않는다.
// 걸음 ③ 접힘과 걸음 ① 아래 접힘이 같이 쓴다. 접힘(details) 자체는 부르는 쪽이 둔다.
export function PastResults({ run, contract, versionId }: { run: Run; contract: InferenceContract; versionId: number | null }) {
  const [picked, setPicked] = useState<Picked | null>(null)
  // 새 실행이 시작되면 이전에 고른 이력은 더 이상 보이지 않는다.
  const active = picked && picked.forStart === run.startedAt ? picked : null
  const refreshKey = run.phase === "done" ? String(run.startedAt) : ""

  const pick = async (row: PickedRow) => {
    const forStart = run.startedAt
    if (!row.local) setPicked({ resultId: row.resultId, forStart, loading: true, message: null, shown: null })
    setPicked(await loadPicked(row, forStart))
  }

  return (
    <div className="flex flex-col gap-3" data-testid="past-results">
      <RunHistory versionId={versionId} refreshKey={refreshKey} session={run.session} selectedId={active?.resultId ?? null} onSelect={(row) => void pick(row)} />
      {active ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm" data-testid="picked-note">
          <span>
            이력의 결과 번호 <span className="font-mono font-semibold">{active.resultId}</span> 를 보고 있습니다.
          </span>
          <Button variant="outline" size="sm" onClick={() => setPicked(null)}>
            현재 실행 보기
          </Button>
        </div>
      ) : null}
      {active?.loading ? <p className="text-sm text-muted-foreground">결과를 읽는 중입니다.</p> : null}
      {active?.message ? (
        <p className="text-sm text-destructive" role="alert">
          {active.message}
        </p>
      ) : null}
      {active?.shown ? (
        <div className="flex flex-col gap-3" data-testid="picked-result">
          <ProvenanceBadges shown={active.shown} />
          <SummaryLine shown={active.shown} />
          <ResultBody shown={active.shown} contract={contract} sent={null} />
          <RawJson value={active.shown.json} testId="picked-raw-json" />
        </div>
      ) : null}
    </div>
  )
}
