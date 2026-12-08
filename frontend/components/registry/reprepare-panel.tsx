"use client"

import { RefreshCw } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

import { useBackgroundJobs } from "@/components/jobs/background-job-provider"
import { Button } from "@/components/ui/button"
import { StatusTag } from "@/components/works/primitives"
import { getModelVersion, type ModelVersionStatus } from "@/lib/de/client"
import { retryPrepare } from "@/lib/register/client"
import { canReprepare, prepareFailureText, prepareStartFailText, REPREPARE_LABEL, reprepareActivity } from "@/lib/register/reprepare"

const POLL_MS = 3000
const POLL_MAX = 100 // 약 5분

type Phase = "idle" | "starting" | "preparing" | "failed"

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// 모델 상세의 「다시 준비」 자리. 고른 판의 올리기 검사가 실패로 끝났을 때만 보인다(확인 필요 · 검사 거절 판은 그리지 않는다 — 판정은 canReprepare 한 곳).
// 누르면 등록 때와 같은 길(POST /model-registrations/{판}/prepare)로 엔진에 다시 준비를 시킨다. 활동 띠 · 종 · 끝 알림은 등록 때의 올리기 검사 줄과 같은 줄이다.
// 등록한 사람만 되는지는 화면이 아니라 서비스와 엔진이 가린다 — 거절되면 받은 코드 · 글을 그대로 보인다.
export function ReprepareButton({ versionId }: { versionId: number }) {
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
      return setMessage(`다시 준비를 시작하지 못했습니다 — ${prepareStartFailText(p.error, `「${REPREPARE_LABEL}」 를`)}`)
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
  if (!busy && !canReprepare(view)) return null

  return (
    <section
      data-testid="reprepare-panel"
      aria-label="업로드 검사 다시 준비"
      className="flex flex-wrap items-center gap-3 rounded-3xl border border-border bg-card px-6 py-4"
    >
      <p className="min-w-0 flex-1 text-sm leading-6 text-muted-foreground" data-testid="reprepare-reason">
        {busy ? "업로드 검사를 다시 하고 있습니다. 끝나면 알려 드립니다." : prepareFailureText(view)}
      </p>
      {busy ? (
        <span data-testid="reprepare-progress" role="status">
          <StatusTag tone="progress">다시 준비하는 중</StatusTag>
        </span>
      ) : (
        <Button type="button" variant="outline" size="sm" data-testid="reprepare-button" onClick={() => void run()}>
          <RefreshCw /> {REPREPARE_LABEL}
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
