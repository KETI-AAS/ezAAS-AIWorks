"use client"

// 등록 결과를 계속 지켜본다. 등록 직후(4단계)와 결과 주소(/register/result/번호)가 같이 쓴다.
// 준비 잡을 따라가고(SSE · 끊기면 3초 GET) 끝나면 모델 판 판정을 다시 읽어, 순수 부품(ResultPanel)에 지금 값을 넘긴다.
// 견본 출처의 번호는 가짜라 엔진을 부르지 않는다 — 그때는 순수 부품 그대로다.
import { CheckCircle2, Info, TriangleAlert } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

import { usePrepJob } from "@/hooks/use-prep-job"
import { usePrepLogs } from "@/hooks/use-prep-logs"
import { EngineLogFold } from "@/components/works/engine-log"
import { ResultPanel } from "@/components/works/register-review/result-panel"
import type { RegistrationView } from "@/lib/data-source/contract"
import type { SourceKind } from "@/lib/data-source/fields"
import { getModelVersion } from "@/lib/deploy-engine/client"
import { retryPrepare } from "@/lib/register/client"
import type { MissingKey } from "@/lib/register/draft"
import { isSettled, lastOriginOf, logSummaryOf, paceGoal, phaseOf, settleNotice, stageStrip, withLive, type LiveInfo, type SettleNotice, type WatchPhase } from "@/lib/register/prep-watch"
import { PACE_MS } from "@/components/works/register-review/prep-strip"
import { countOf } from "@/lib/training/engine-log"
import { cn } from "@/lib/utils"

type Props = {
  view: RegistrationView
  /** real 일 때만 엔진을 지켜본다. */
  mode: SourceKind
  onReplace?: () => void
  onAgain?: () => void
  address?: string
  onFix?: (field: MissingKey) => void
}

const REPREPARE_FAILED = "다시 준비를 시작하지 못했어요. 잠시 뒤 다시 눌러 주세요."

export function LiveResult({ view, mode, ...rest }: Props) {
  if (mode !== "real") return <ResultPanelOnly view={view} {...rest} />
  return <Watching view={view} {...rest} />
}

function ResultPanelOnly({ view, onReplace, onAgain, address, onFix }: Omit<Props, "mode">) {
  return <ResultPanel view={view} onReplace={onReplace} onAgain={onAgain} address={address} onFix={onFix} />
}

function Watching({ view, onReplace, onAgain, address, onFix }: Omit<Props, "mode">) {
  const versionId = view.registered.ai_model_version_id
  const [jobId, setJobId] = useState<number | null>(view.registered.prepare?.job_id ?? null)
  const { job, version, finished, error } = usePrepJob(jobId, versionId)
  const phase: WatchPhase = phaseOf(job)
  const settled = job !== null && isSettled(phase)
  const { logs, loaded } = usePrepLogs(jobId, finished)
  const [retry, setRetry] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null })
  const [notice, setNotice] = useState<SettleNotice | null>(null)
  const notified = useRef<WatchPhase | null>(null)

  // 등록 답에 준비 잡이 없었던 판(준비를 맡기지 못했거나 결과 주소로 다시 연 판)은 엔진에 물어 잡 번호를 찾는다.
  useEffect(() => {
    if (jobId !== null) return
    let alive = true
    void getModelVersion(versionId).then((r) => {
      if (alive && r.kind === "ok" && r.data.prepare) setJobId(r.data.prepare.job_id)
    })
    return () => {
      alive = false
    }
  }, [jobId, versionId])

  // 도는 중에서 끝남으로 넘어가는 순간(또는 열었을 때 이미 끝나 있던 때)을 화면 안에 알린다.
  // 알림 종의 토스트는 따로 뜨므로 여기서는 토스트를 부르지 않고 화면 안의 줄 하나만 둔다.
  const failCode = job?.error?.code ?? null
  const hasJob = job !== null
  useEffect(() => {
    if (!hasJob) return
    if (!isSettled(phase)) {
      notified.current = null
      return setNotice(null)
    }
    if (notified.current === phase) return
    // 끝난 알림은 단계 띠가 멈춘 칸까지 따라 그려진 뒤에 띄운다(12-23 사람). 열었을 때 이미 끝나 있었어도 띠를 따라 그린 뒤에 알린다.
    // 알렸다는 표시는 실제로 띄울 때만 남긴다 — dev 의 효과 두 번 돌기 · 값 바뀜으로 타이머가 지워져도 다시 건다.
    const wait = paceGoal(stageStrip(phase, failCode ? { error: { code: failCode, message: "" } } : null, null).stages) * PACE_MS + 150
    const t = setTimeout(() => {
      notified.current = phase
      setNotice(settleNotice(phase))
    }, wait)
    return () => clearTimeout(t)
  }, [hasJob, phase, failCode])

  const live: LiveInfo = useMemo(() => ({ job, version, lastOrigin: lastOriginOf(logs.lines), log: logSummaryOf(logs.lines, loaded, settled, logs.expired) }), [job, version, logs.lines, loaded, settled, logs.expired])
  const merged = useMemo(() => withLive(view, live), [view, live])

  async function reprepare() {
    if (retry.busy) return
    setRetry({ busy: true, error: null })
    const r = await retryPrepare(versionId)
    if (!r.ok) return setRetry({ busy: false, error: REPREPARE_FAILED })
    notified.current = null
    setNotice(null)
    setRetry({ busy: false, error: null })
    setJobId(r.data.job_id)
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {notice ? <SettleBanner notice={notice} /> : null}
      {error && job === null ? (
        <p role="status" className="rounded-xl bg-warning/15 px-4 py-3 text-[15px]">
          AI 엔진에서 준비 상태를 아직 읽지 못했어요. 이어서 다시 읽어 볼게요.
        </p>
      ) : null}
      <ResultPanel
        view={merged}
        live={live}
        onReplace={onReplace}
        onAgain={onAgain}
        address={address}
        onFix={onFix}
        onReprepare={reprepare}
        reprepare={retry}
        pace
        logs={jobId !== null ? <PrepLogs key={jobId} logs={logs} loaded={loaded} settled={settled} failed={phase === "failed"} /> : null}
      />
    </div>
  )
}

function SettleBanner({ notice }: { notice: SettleNotice }) {
  const Icon = notice.tone === "ok" ? CheckCircle2 : notice.tone === "err" ? TriangleAlert : Info
  const tone = notice.tone === "ok" ? "bg-success/10 text-success" : notice.tone === "err" ? "bg-destructive/10 text-destructive" : "bg-warning/15"
  return (
    <p role="status" data-settle-notice={notice.tone} className={cn("flex items-center gap-2 rounded-xl px-4 py-3 text-[15px] font-semibold", tone)}>
      <Icon aria-hidden className="size-5 shrink-0" /> {notice.text}
    </p>
  )
}

type LogsProps = { logs: ReturnType<typeof usePrepLogs>["logs"]; loaded: boolean; settled: boolean; failed: boolean }

// 준비 로그 칸. 도는 동안 새 줄이 붙고, 실패했으면 펼쳐 둔다. 줄 본문은 엔진이 남긴 원문 그대로다(고치지 않는다).
function PrepLogs({ logs, loaded, settled, failed }: LogsProps) {
  const empty = loaded && countOf(logs) === 0
  return (
    <section aria-label="준비 로그" data-prep-logs className="flex flex-col gap-3">
      <h4 className="text-base font-semibold">준비 로그 (Logs)</h4>
      {!loaded ? (
        <p role="status" className="text-[15px] text-muted-foreground">로그를 읽고 있어요.</p>
      ) : empty && !settled ? (
        <p role="status" className="text-[15px] text-muted-foreground">아직 로그가 없어요. AI 엔진이 시작하면 여기에 이어서 붙어요.</p>
      ) : (
        <EngineLogFold logs={logs} kind="prep" live={!settled} defaultOpen={!settled || failed} />
      )}
      <p className="text-sm text-muted-foreground">줄은 AI 엔진이 남긴 원문 그대로예요.</p>
    </section>
  )
}
