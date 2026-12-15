"use client"

import { CircleCheck, CircleHelp, FlaskConical, TriangleAlert } from "lucide-react"
import { useState } from "react"

import { JobProgress } from "@/components/deploy-engine/inference/job-progress"
import { RunHistory, type PickedRow } from "@/components/deploy-engine/inference/run-history"
import { recordsOf } from "@/lib/inference/answer-shape"
import { DeployEngineError, PreparingNotice } from "@/components/deploy-engine/inference/run-status"
import { ResultSheet } from "@/components/deploy-engine/inference/result-sheet"
import { FileResult } from "@/components/deploy-engine/inference/results/file-result"
import { JsonResult } from "@/components/deploy-engine/inference/results/json-result"
import { PredictionCards } from "@/components/deploy-engine/inference/results/prediction-cards"
import { TableResult } from "@/components/deploy-engine/inference/results/table-result"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { useInferenceRun } from "@/hooks/use-inference-run"
import { getInferenceResult, isNotServed } from "@/lib/deploy-engine/client"
import { isTableContract, type InferenceContract } from "@/lib/inference/contract"
import { provenanceView } from "@/lib/inference/provenance"
import type { ResultKind } from "@/lib/inference/run-machine"
import { EmptyState, ErrorState, LoadingState } from "@/components/states"

type Run = ReturnType<typeof useInferenceRun>

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

type Shown = {
  resultId: number
  kind: ResultKind
  predictions: unknown[]
  storageObjectId: number | null
  json: unknown
  ms: number | null
  fromHistory: boolean
  // DeployEngine 이 준 출처. 없으면 모르는 것으로 본다.
  provenance: unknown
  // ms 가 DeployEngine 이 준 실행 시간이면 참. 이 화면에서 처음부터 잰 시간이 아니다.
  msFromDe?: boolean
}
type Picked = { resultId: number; forStart: number | null; loading: boolean; message: string | null; shown: Shown | null }

export function ResultPanel({
  run,
  contract,
  versionId,
  sent,
}: {
  run: Run
  contract: InferenceContract
  versionId: number | null
  sent: { rows: Record<string, unknown>[]; outOfRange?: number[]; file?: File | null } | null
}) {
  const [tab, setTab] = useState("preview")
  const [picked, setPicked] = useState<Picked | null>(null)
  // 새 실행이 시작되면 이전에 고른 이력은 더 이상 보이지 않는다.
  const active = picked && picked.forStart === run.startedAt ? picked : null

  const fromRun: Shown | null =
    run.phase === "done" && run.resultId !== null && run.resultKind
      ? {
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
      : null
  const shown = active ? active.shown : fromRun

  const pick = async (row: PickedRow) => {
    const forStart = run.startedAt
    setTab("preview")
    if (row.local) {
      const s = row.local
      setPicked({
        resultId: s.resultId,
        forStart,
        loading: false,
        message: null,
        shown: {
          resultId: s.resultId,
          kind: s.kind,
          predictions: s.predictions,
          storageObjectId: s.storageObjectId,
          json: { result_id: s.resultId, predictions: s.kind === "rows" ? s.predictions : null, storage_object_id: s.storageObjectId },
          ms: s.executionMs,
          fromHistory: true,
          provenance: s.provenance,
        },
      })
      return
    }
    setPicked({ resultId: row.resultId, forStart, loading: true, message: null, shown: null })
    const r = await getInferenceResult(row.resultId)
    if (r.kind === "ok") {
      const p = r.data.predictions
      setPicked({
        resultId: row.resultId,
        forStart,
        loading: false,
        message: null,
        shown: {
          resultId: row.resultId,
          kind: Array.isArray(p) ? "rows" : "file",
          predictions: Array.isArray(p) ? p : [],
          storageObjectId: r.data.storage_object_id ?? null,
          json: r.data,
          ms: r.data.execution_ms,
          fromHistory: true,
          provenance: r.data.provenance,
        },
      })
    } else {
      const note = isNotServed(r) ? "AI 엔진이 아직 결과 본문을 주지 않습니다." : r.message
      setPicked({ resultId: row.resultId, forStart, loading: false, message: note, shown: null })
    }
  }

  const view = provenanceView(shown?.provenance)
  const isFake = !!shown && shown.predictions.some((p) => isRecord(p) && p.fake === true)
  const refreshKey = run.phase === "done" ? String(run.startedAt) : ""

  return (
    <Tabs value={tab} onValueChange={setTab} className="gap-3">
      <TabsList>
        <TabsTrigger value="preview">미리보기</TabsTrigger>
        <TabsTrigger value="json">JSON</TabsTrigger>
        <TabsTrigger value="history">이력</TabsTrigger>
      </TabsList>

      <TabsContent value="preview" className="flex flex-col gap-3">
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
        {active?.loading ? <LoadingState label="결과를 읽는 중" rows={2} /> : null}
        {active?.message ? <ErrorState title="결과를 읽지 못했습니다" message={active.message} /> : null}

        {!active ? <Current run={run} /> : null}

        {shown ? (
          <div className="flex flex-col gap-3" data-testid="prediction-result">
            <div className="flex flex-wrap items-center gap-2">
              {view.kind === "real" ? (
                <Badge
                  data-testid="provenance-badge"
                  data-provenance={view.kind}
                  className="gap-1 border-success/30 bg-success/15 text-success"
                >
                  <CircleCheck className="size-3.5" />
                  {shown.fromHistory ? "이력의 결과" : view.title}
                </Badge>
              ) : view.kind === "simulated" ? (
                <Badge
                  data-testid="provenance-badge"
                  data-provenance={view.kind}
                  className="gap-1 border-transparent bg-warning text-warning-foreground"
                >
                  <TriangleAlert className="size-3.5" />
                  {view.title}
                </Badge>
              ) : (
                // 출처 모름은 대역과 다르게: 빨간 점선 테두리와 물음표
                <Badge
                  data-testid="provenance-badge"
                  data-provenance={view.kind}
                  className="gap-1 border-dashed border-destructive/60 bg-destructive/5 text-destructive"
                >
                  <CircleHelp className="size-3.5" />
                  {view.title}
                </Badge>
              )}
              {isFake ? (
                <Badge className="gap-1 border-warning/60 bg-warning/15 text-warning-strong">
                  <FlaskConical className="size-3.5" />
                  예시 자료(실제 아님)
                </Badge>
              ) : null}
            </div>
            {view.note ? (
              <p className="text-sm font-medium text-warning-strong" data-testid="provenance-note" data-provenance={view.kind} role="status">
                {view.note}
              </p>
            ) : null}
            <p className="text-sm text-muted-foreground" data-testid="result-summary">
              결과 번호 <span className="font-mono font-semibold text-foreground">{shown.resultId}</span>
              {shown.kind === "rows" || shown.predictions.length > 0 ? ` · ${shown.predictions.length}줄` : ""}
              {shown.ms !== null ? (
                shown.fromHistory || shown.msFromDe ? (
                  <>
                    {" · "}실행 <span className="font-mono text-foreground">{shown.ms}</span> ms
                  </>
                ) : (
                  <>
                    {" · "}걸린 시간 <span className="font-mono text-foreground">{(shown.ms / 1000).toFixed(1)}</span>초
                  </>
                )
              ) : null}
            </p>
            {shown.predictions.length > 0 ? (
              <ResultSheet
                predictions={recordsOf(shown.predictions, contract.outputs, contract.answerShape)}
                outputs={contract.outputs}
                inputRow={shown.fromHistory ? undefined : sent?.rows[0]}
                inputUnits={Object.fromEntries(contract.inputs.map((i) => [i.name, i.unit]))}
              />
            ) : null}
            {shown.kind === "file" && isTableContract(contract) ? (
              <FileResult
                key={shown.resultId}
                resultId={shown.resultId}
                outputs={contract.outputs}
                answerShape={contract.answerShape}
                inputRows={shown.fromHistory ? undefined : sent?.rows}
                inputColumns={shown.fromHistory ? undefined : contract.inputs.map((i) => i.name)}
                outOfRangeRows={shown.fromHistory ? undefined : sent?.outOfRange}
              />
            ) : null}
            {shown.kind === "file" && !isTableContract(contract) ? (
              <p className="text-sm" data-testid="result-file-notice">
                결과가 파일로 저장돼 이 화면에서는 보이지 않습니다. 저장 객체 번호 <span className="font-mono">{shown.storageObjectId ?? "-"}</span>
              </p>
            ) : null}
            {shown.kind === "missing" ? (
              <p className="text-sm" data-testid="result-missing">
                AI 엔진이 아직 결과 본문을 주지 않습니다. 결과 번호 {shown.resultId} 는 AI 엔진에 저장되어 있습니다.
              </p>
            ) : null}
            {shown.predictions.length > 0 && !isTableContract(contract) ? (
              <PredictionCards
                outputs={contract.outputs}
                predictions={recordsOf(shown.predictions, contract.outputs, contract.answerShape)}
                inputFile={shown.fromHistory ? null : (sent?.file ?? null)}
              />
            ) : null}
            {shown.predictions.length > 0 && isTableContract(contract) ? (
              <TableResult
                outputs={contract.outputs}
                predictions={recordsOf(shown.predictions, contract.outputs, contract.answerShape)}
                inputRows={shown.fromHistory ? undefined : sent?.rows}
                inputColumns={shown.fromHistory ? undefined : contract.inputs.map((i) => i.name)}
                outOfRangeRows={shown.fromHistory ? undefined : sent?.outOfRange}
              />
            ) : null}
          </div>
        ) : null}
      </TabsContent>

      <TabsContent value="json">
        {shown ? (
          <JsonResult value={shown.json} />
        ) : (
          <p className="text-sm text-muted-foreground">아직 받은 응답이 없습니다.</p>
        )}
      </TabsContent>

      <TabsContent value="history">
        <RunHistory
          versionId={versionId}
          refreshKey={refreshKey}
          session={run.session}
          selectedId={active?.resultId ?? null}
          onSelect={(row) => void pick(row)}
        />
      </TabsContent>
    </Tabs>
  )
}

// 지금 실행의 진행 모습. 끝난 결과는 위쪽 shown 이 그린다.
function Current({ run }: { run: Run }) {
  if (run.phase === "idle") {
    return <p className="text-sm text-muted-foreground">입력 카드에 값을 넣고 「추론해 보기」 를 누르면 여기에 결과가 나옵니다.</p>
  }
  if (run.phase === "uploading" || run.phase === "sending" || run.phase === "waiting") {
    return <PreparingNotice wait={run.wait} startedAt={run.startedAt} uploading={run.phase === "uploading"} />
  }
  const known = run.job && run.job.status !== "unknown"
  return (
    <>
      {run.phase === "error" && run.error && run.job?.status !== "failed" ? <DeployEngineError error={run.error} /> : null}
      {run.job && (run.phase === "job" || known) ? <JobProgress state={run} onCancel={() => void run.cancel()} onRetry={run.retryRead} /> : null}
      {run.phase === "canceled" ? (
        <p className="text-sm text-muted-foreground" data-testid="canceled-note">
          작업이 취소되었습니다.
        </p>
      ) : null}
    </>
  )
}
