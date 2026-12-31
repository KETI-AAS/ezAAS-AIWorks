"use client"

// 4단계 「자산 검증」 의 검사 줄 아래에 붙는 것(카드 0360): 실패 까닭과 할 일 · 준비 단계 · 준비 로그 · AAS 와 다른 값.
// 잡은 결과 화면(registration-result)이 이미 따라가고 있다 — 여기서 다시 묻지 않고 그 값을 받는다. 로그만 읽는다.
import { useMemo } from "react"

import { Fold } from "@/components/registry-engine/register/auto-check"
import { EngineLogFold } from "@/components/works/engine-log"
import { PrepFailureCard, type ReprepareState } from "@/components/works/register-review/prep-failure-card"
import { PrepStrip } from "@/components/works/register-review/prep-strip"
import { Conflicts } from "@/components/works/register-review/result-panel"
import { usePrepLogs } from "@/hooks/use-prep-logs"
import type { ModelVersionStatus, PrepJobBody } from "@/lib/deploy-engine/client"
import type { Registered } from "@/lib/register/client"
import { isSettled, lastOriginOf, logSummaryOf, phaseOf, withLive, type LiveInfo } from "@/lib/register/prep-watch"
import { resultView } from "@/lib/register/result-view"
import { countOf } from "@/lib/training/engine-log"

type Props = {
  result: Registered
  modelTitle: string
  jobId: number | null
  job: PrepJobBody | null
  version: ModelVersionStatus | null
  finished: boolean
  onReprepare: () => void
  reprepare: ReprepareState
}

/** 줄 이름 → 그 줄 아래에 붙일 것. 붙일 것이 없으면 빈칸이다. */
export function usePrepExtras({ result, modelTitle, jobId, job, version, finished, onReprepare, reprepare }: Props): { job: React.ReactNode; plate: React.ReactNode } {
  const { logs, loaded } = usePrepLogs(jobId, finished)
  const settled = job !== null && isSettled(phaseOf(job))
  const view = useMemo(() => {
    const live: LiveInfo = { job, version, lastOrigin: lastOriginOf(logs.lines), log: logSummaryOf(logs.lines, loaded, settled, logs.expired) }
    const base = { registered: result, modelName: modelTitle, readiness: null, visibility: null, supersedes: null, supersededBy: null, trainingDataset: null, note: null }
    return resultView(withLive(base, live), live)
  }, [result, modelTitle, job, version, logs, loaded, settled])
  if (jobId === null) return { job: null, plate: null }
  const empty = loaded && countOf(logs) === 0
  // 실패하면 단계와 로그를 저절로 펼친다. Fold 는 처음 값만 보므로 실패로 바뀔 때 새로 그린다(key). 다시 준비하면 접힌 것으로 돌아간다.
  const failed = phaseOf(job) === "failed"
  const foldKey = failed ? `failed-${jobId}` : "folded"
  return {
    job: (
      <div className="flex min-w-0 flex-col gap-2" data-testid="prep-extras">
        {job && view.failure ? <PrepFailureCard failure={view.failure} engineDetail={view.engineDetail} onReprepare={onReprepare} reprepare={reprepare} finishedAt={job.finished_at} /> : null}
        {view.strip ? (
          <Fold key={`stages-${foldKey}`} label="준비 단계 보기" testId="prep-stages" defaultOpen={failed}>
            {/* 카드가 반 폭이라 다섯 칸을 옆으로 놓으면 글자가 꺾인다 — 아래로 쌓는다 */}
            <div className="[&_ol]:!grid-cols-1">
              <PrepStrip strip={view.strip} queue={view.queue} running={view.phase === "running"} />
            </div>
          </Fold>
        ) : null}
        <Fold key={`logs-${foldKey}`} label="준비 로그 보기" testId="prep-logs" defaultOpen={failed}>
          {!loaded ? (
            <p role="status" className="text-sm text-muted-foreground">로그를 읽고 있어요.</p>
          ) : empty && !settled ? (
            <p role="status" className="text-sm text-muted-foreground">아직 로그가 없어요.</p>
          ) : (
            <EngineLogFold logs={logs} kind="prep" live={!settled} defaultOpen />
          )}
        </Fold>
      </div>
    ),
    plate: view.conflicts.length > 0 ? <Conflicts rows={view.conflicts} defaultOpen={false} /> : null,
  }
}
