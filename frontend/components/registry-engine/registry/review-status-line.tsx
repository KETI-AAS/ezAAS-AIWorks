"use client"

import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react"
import { useEffect, useState } from "react"

import { getModelVersion } from "@/lib/deploy-engine/client"
import { reviewNoticeOfVersion, type ReviewNotice } from "@/lib/review/review-text"
import { cn } from "@/lib/utils"

const POLL_MS = 5000

// 모델 상세의 「관리자 확인」 한 줄. 마지막 올리기가 확인 필요로 끝난 판에서만 보인다(그 밖은 아무것도 그리지 않는다).
// 등록 결과 · 토스트 · 종과 같은 글(reviewNoticeOfVersion 한 곳). 결정 전이면 관리자가 정할 때까지 5초마다 다시 읽고, 정하면 멈춘다.
export function ReviewStatusLine({ versionId }: { versionId: number }) {
  const [notice, setNotice] = useState<ReviewNotice | null>(null)

  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | null = null
    const read = async () => {
      const r = await getModelVersion(versionId)
      if (!alive) return
      const next = r.kind === "ok" ? reviewNoticeOfVersion(r.data) : null
      if (r.kind === "ok") setNotice(next)
      // 결정 전이면 계속 지켜본다. 결정이 났거나 확인 필요가 아니거나 못 읽었으면 멈춘다.
      if (r.kind === "ok" && next?.phase === "pending") timer = setTimeout(() => void read(), POLL_MS)
    }
    void read()
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
    }
  }, [versionId])

  if (!notice) return null
  const Icon = notice.tone === "ok" ? CheckCircle2 : notice.tone === "err" ? XCircle : AlertTriangle
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-medium",
        notice.tone === "warn" && "border-[color:var(--reg-warn-bd)] bg-[color:var(--reg-warn-bg)] text-[color:var(--reg-warn-fg)]",
        notice.tone === "ok" && "border-[color:var(--reg-ok-bd)] bg-[color:var(--reg-ok-bg)] text-[color:var(--reg-ok-fg)]",
        notice.tone === "err" && "border-[color:var(--reg-err-bd)] bg-[color:var(--reg-err-bg)] text-[color:var(--reg-err-fg)]",
      )}
      data-testid="review-status-line"
      data-phase={notice.phase}
      role="status"
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      {notice.text}
    </p>
  )
}
