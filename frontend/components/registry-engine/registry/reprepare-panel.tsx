"use client"

import { RefreshCw } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

import { useBackgroundJobs } from "@/components/deploy-engine/jobs/background-job-provider"
import { Button } from "@/components/ui/button"
import { StatusTag } from "@/components/works/primitives"
import { getModelVersion, type ModelVersionStatus } from "@/lib/deploy-engine/client"
import { retryPrepare } from "@/lib/register/client"
import { failureView } from "@/lib/register/prep-failure"
import { canReprepare, REPREPARE_LABEL, reprepareActivity } from "@/lib/register/reprepare"
import { koreanOr, RETRY_LINE } from "@/lib/text/plain-issue"

const POLL_MS = 3000
const POLL_MAX = 100 // 약 5분

type Phase = "idle" | "starting" | "preparing" | "failed"

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// 모델 상세의 「다시 준비」 자리. 고른 판의 올리기 검사가 실패로 끝났을 때만 보인다(확인 필요 · 검사 거절 판은 그리지 않는다 — 판정은 canReprepare 한 곳).
// 추론 준비가 끝난 판(ready · readiness)에는 「검사 시작」을 두지 않는다 — 학습으로 생긴 모델은 준비 기록 없이 준비돼 있다.
// 누르면 등록 때와 같은 길(POST /model-registrations/{판}/prepare)로 엔진에 다시 준비를 시킨다. 활동 띠 · 종 · 끝 알림은 등록 때의 올리기 검사 줄과 같은 줄이다.
// 등록한 사람만 되는지는 화면이 아니라 서비스와 엔진이 가린다 — 거절되면 받은 글이 우리말일 때만 그대로 보인다. 엔진 코드는 화면에 내지 않는다.
export function ReprepareButton({ versionId, ready = false }: { versionId: number; ready?: boolean }) {
  const router = useRouter()
  const { upsertJob } = useBackgroundJobs()
  const alive = useRef(true)
  const [view, setView] = useState<ModelVersionStatus | null>(null)
  const [phase, setPhase] = useState<Phase>("idle")
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback(async () => {
    const r = await getModelVersion(versionId)
    if (!alive.current) return
    if (r.kind === "ok") setView(r.data)
  }, [versionId])

  useEffect(() => {
    alive.current = true
    void load()
    return () => {
      alive.current = false
    }
  }, [load])

  async function run() {
    setMessage(null)
    setPhase("starting")
    const p = await retryPrepare(versionId)
    if (!alive.current) return
    if (!p.ok) {
      setPhase("failed")
      return setMessage(`다시 준비를 시작하지 못했습니다 — ${koreanOr(p.error.message, RETRY_LINE)}`)
    }
    const jobId = p.data.job_id
    upsertJob(reprepareActivity(versionId, jobId))
    setPhase("preparing")
    for (let i = 0; i < POLL_MAX && alive.current; i++) {
      await sleep(POLL_MS)
      const r = await getModelVersion(versionId)
      const prep = r.kind === "ok" ? r.data.prepare : null
      if (prep && prep.job_id === jobId && (prep.status === "succeeded" || prep.status === "failed")) break
    }
    if (!alive.current) return
    setPhase("idle")
    await load()
    router.refresh() // 서버가 읽은 추론 가능 배지를 새로 읽는다
  }

  const busy = phase === "starting" || phase === "preparing"
  // 공통 front 덧붙임: 등록 때 AI 엔진에 닿지 못해 올리기 검사를 한 번도 하지 않은 판(prepare 없음)도 여기서 시작한다.
  const never = view !== null && !view.prepare && !view.review && !ready && view.readiness?.state !== "ready"
  if (!busy && !never && !canReprepare(view)) return null
  const error = view?.prepare?.error as { code?: string; detail?: unknown } | null | undefined

  return (
    <section
      data-testid="reprepare-panel"
      aria-label="추론 준비 검사 다시 하기"
      className="flex flex-wrap items-center gap-3 rounded-3xl border border-border bg-card px-6 py-4"
    >
      <p className="min-w-0 flex-1 text-sm leading-6 text-muted-foreground" data-testid="reprepare-reason">
        {busy
          ? "추론 준비 검사를 하고 있습니다. 끝나면 알려 드립니다."
          : never
            ? "이 버전은 아직 추론 준비 검사를 하지 않았습니다. 등록 때 AI 엔진에 연결하지 못했다면 여기서 시작합니다."
            : `추론 준비 검사가 실패했습니다. ${failureView(error?.code, error?.detail).problem}`}
      </p>
      {busy ? (
        <span data-testid="reprepare-progress" role="status">
          <StatusTag tone="progress">다시 준비하는 중</StatusTag>
        </span>
      ) : (
        <Button type="button" variant="outline" size="sm" data-testid="reprepare-button" onClick={() => void run()}>
          <RefreshCw /> {never ? "추론 준비 검사 시작" : REPREPARE_LABEL}
        </Button>
      )}
      {message && (
        <p role="alert" data-testid="reprepare-error" className="basis-full text-sm text-destructive">
          {message}
        </p>
      )}
    </section>
  )
}
