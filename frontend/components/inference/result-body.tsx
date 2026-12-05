"use client"

import { CircleCheck, CircleHelp, FlaskConical, TriangleAlert } from "lucide-react"
import { useState } from "react"

import type { SentInput } from "@/components/inference/result-step"
import { ClassResult } from "@/components/inference/results/class-result"
import { FileResult } from "@/components/inference/results/file-result"
import { JsonResult } from "@/components/inference/results/json-result"
import { PredictionCards } from "@/components/inference/results/prediction-cards"
import { RegressionResult } from "@/components/inference/results/regression-result"
import { TableResult } from "@/components/inference/results/table-result"
import { Badge } from "@/components/ui/badge"
import { isTableContract, type InferenceContract } from "@/lib/inference/contract"
import { recordsOf } from "@/lib/inference/answer-shape"
import { provenanceView } from "@/lib/inference/provenance"
import { resultViewOf, type ResultView } from "@/lib/inference/result-view"
import type { ResultKind } from "@/lib/inference/run-machine"

// 결과 카드와 「지난 결과」 가 같이 그리는 결과 한 건. 지금 실행의 것이거나 이력에서 고른 것이다.
export type Shown = {
  resultId: number
  kind: ResultKind
  predictions: unknown[]
  storageObjectId: number | null
  json: unknown
  ms: number | null
  fromHistory: boolean
  // DE 가 준 출처. 없으면 모르는 것으로 본다.
  provenance: unknown
  // ms 가 DE 가 준 실행 시간이면 참. 이 화면에서 처음부터 잰 시간이 아니다.
  msFromDe?: boolean
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

// 어느 과제 화면으로 그릴지. 줄 본문이 아니거나(파일 · 없음) 파일 입력 모델이면 「file」 — 파일 모델은 칸마다 알맞은 부품(상자 · 라벨 · 전사)이 그린다.
export function viewOfShown(shown: Shown, contract: InferenceContract): ResultView {
  if (shown.kind !== "rows" || !isTableContract(contract)) return "file"
  return resultViewOf(contract, shown.predictions)
}

// 출처 배지 셋(실제 모델 · 예시 · 모름)과 가짜 줄 배지, 출처 알림.
export function ProvenanceBadges({ shown }: { shown: Shown }) {
  const view = provenanceView(shown.provenance)
  const isFake = shown.predictions.some((p) => isRecord(p) && p.fake === true)
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {view.kind === "real" ? (
          <Badge data-testid="provenance-badge" data-provenance={view.kind} className="gap-1 border-success/30 bg-success/15 text-success">
            <CircleCheck className="size-3.5" />
            {shown.fromHistory ? "이력의 결과" : view.title}
          </Badge>
        ) : view.kind === "simulated" ? (
          <Badge data-testid="provenance-badge" data-provenance={view.kind} className="gap-1 border-transparent bg-warning text-warning-foreground">
            <TriangleAlert className="size-3.5" />
            {view.title}
          </Badge>
        ) : (
          // 출처 모름은 대역과 다르게: 빨간 점선 테두리와 물음표
          <Badge data-testid="provenance-badge" data-provenance={view.kind} className="gap-1 border-dashed border-destructive/60 bg-destructive/5 text-destructive">
            <CircleHelp className="size-3.5" />
            {view.title}
          </Badge>
        )}
        {isFake ? (
          <Badge className="gap-1 border-amber-400 bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
            <FlaskConical className="size-3.5" />
            예시 자료(실제 아님)
          </Badge>
        ) : null}
      </div>
      {view.note ? (
        <p className="text-sm font-medium text-amber-900 dark:text-amber-200" data-testid="provenance-note" data-provenance={view.kind} role="status">
          {view.note}
        </p>
      ) : null}
    </>
  )
}

// 「받은 그대로 보기」 접힘. 큰 결과의 글자 만들기가 무거워 펼쳤을 때만 그린다.
export function RawJson({ value, testId }: { value: unknown; testId: string }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="rounded-md border border-border bg-card px-3 py-2" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-medium">받은 그대로 보기</summary>
      {open ? (
        <div className="mt-2" data-testid={testId}>
          <JsonResult value={value} />
        </div>
      ) : null}
    </details>
  )
}

// 결과 번호 · 줄 수 · 시간 한 줄.
export function SummaryLine({ shown }: { shown: Shown }) {
  return (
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
  )
}

// 결과 안쪽. 과제(회귀 · 분류 · 파일 · 표)와 결과 종류(줄 · 파일 · 본문 없음)로 고른다.
// sent 는 지금 실행에서 보낸 입력이고, 이력에서 연 결과에는 없다(null) — 이력 결과에는 입력 줄 · 정답이 붙지 않는다.
export function ResultBody({ shown, contract, sent }: { shown: Shown; contract: InferenceContract; sent: SentInput | null }) {
  const live = shown.fromHistory ? null : sent
  const table = isTableContract(contract)
  const inputColumns = contract.inputs.map((i) => i.name)

  if (shown.kind === "missing") {
    return (
      <p className="text-sm" data-testid="result-missing">
        AI 엔진이 아직 결과 본문을 주지 않습니다. 결과 번호 {shown.resultId} 는 AI 엔진에 저장되어 있습니다.
      </p>
    )
  }

  const records = recordsOf(shown.predictions, contract.outputs, contract.answerShape)
  const view = viewOfShown(shown, contract)

  // 파일로만 남은 큰 결과. 앞 조각(도중에 먼저 끝난 줄)이 있으면 그것도 아래에 둔다. 요약 · 판정은 전체를 다 받은 뒤가 아니면 그리지 않는다.
  if (shown.kind === "file") {
    return (
      <div className="flex flex-col gap-3">
        {table ? (
          <FileResult
            key={shown.resultId}
            resultId={shown.resultId}
            outputs={contract.outputs}
            answerShape={contract.answerShape}
            inputRows={live?.rows}
            inputColumns={live ? inputColumns : undefined}
            outOfRangeRows={live?.outOfRange}
          />
        ) : (
          <p className="text-sm" data-testid="result-file-notice">
            결과가 파일로 저장돼 이 화면에서는 보이지 않습니다. 저장 객체 번호 <span className="font-mono">{shown.storageObjectId ?? "-"}</span>
          </p>
        )}
        {records.length > 0 && !table ? <PredictionCards outputs={contract.outputs} source={contract.source} predictions={records} inputFile={live?.file ?? null} /> : null}
        {records.length > 0 && table ? (
          <TableResult outputs={contract.outputs} predictions={records} inputRows={live?.rows} inputColumns={live ? inputColumns : undefined} outOfRangeRows={live?.outOfRange} />
        ) : null}
      </div>
    )
  }

  if (records.length === 0) return null
  if (view === "regression") return <RegressionResult contract={contract} records={records} sent={live} />
  if (view === "classification") return <ClassResult contract={contract} records={records} sent={live} />
  if (view === "file") return <PredictionCards outputs={contract.outputs} source={contract.source} predictions={records} inputFile={live?.file ?? null} />
  return <TableResult outputs={contract.outputs} predictions={records} inputRows={live?.rows} inputColumns={live ? inputColumns : undefined} outOfRangeRows={live?.outOfRange} />
}
