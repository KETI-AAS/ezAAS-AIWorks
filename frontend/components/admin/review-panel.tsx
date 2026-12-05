"use client"

import Link from "next/link"
import { useState } from "react"

import { Button, buttonVariants } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import type { DeResult, ReviewDecisionBody } from "@/lib/de/client"
import { formatQueueTime } from "@/lib/jobs/queue-view"
import { modelHref } from "@/lib/registry/model-links"
import { reviewBandMode, reviewBandSummary } from "@/lib/review/review-band"
import { REJECT_REASON_MAX, REJECT_WARNING, rejectReasonProblem, reviewFailText, type PendingReview } from "@/lib/review/review-text"

// 권한 확인 자리(한 곳): 지금은 흉내 로그인이라 관리 화면에 들어온 사람이 곧 관리자다 — 이 값을 거치는 단추만 보인다.
// 로그인이 붙으면 여기서(그리고 엔진 쪽 check_may_review · /api/de 중계) 관리자만 true 가 되게 한다. 다른 곳에서 따로 검사하지 않는다.
export const mayReview = (): boolean => true

export type ReviewDecide = {
  approve: (versionId: number) => Promise<DeResult<ReviewDecisionBody>>
  reject: (versionId: number, reason: string) => Promise<DeResult<ReviewDecisionBody>>
  refresh: () => Promise<void>
}

const failText = (r: Exclude<DeResult<unknown>, { kind: "ok" }>): string => (r.kind === "wait" ? r.message : reviewFailText(r))

export function ReviewPanel({
  pending,
  loaded,
  names,
  decide,
}: {
  pending: PendingReview[]
  loaded: boolean
  names: Record<number, string>
  decide: ReviewDecide
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<Record<string, string>>({})
  const [rejecting, setRejecting] = useState<PendingReview | null>(null)

  if (!mayReview()) return null

  async function approve(p: PendingReview) {
    setBusy(p.key)
    setError((e) => ({ ...e, [p.key]: "" }))
    const r = await decide.approve(p.versionId)
    setBusy(null)
    if (r.kind === "ok") return
    setError((e) => ({ ...e, [p.key]: failText(r) }))
    // 이미 정해졌거나 상태가 바뀐 판일 수 있다 — 다시 읽어 줄을 맞춘다.
    if (r.kind === "error" && r.status === 409) void decide.refresh()
  }

  const mode = reviewBandMode(loaded, pending.length)
  const title = `검토 대기 ${loaded ? `(${pending.length})` : ""}`
  const intro = "검사가 의심으로 남긴 모델 버전입니다. 승인하면 추론 준비로 올라가고, 거절하면 추론할 수 없는 채로 남습니다."

  return (
    <>
      {mode === "alert" ? (
        // 승인 기다리는 판이 1 이상: 노랑 띠(기존 경고 색 토큰). 접을 수 없다 — 정할 일이 남아 있다.
        <section
          data-testid="review-panel"
          data-mode="alert"
          className="mb-4 rounded-xl border border-[color:var(--reg-warn-bd)] bg-[color:var(--reg-warn-bg)] p-5"
          aria-labelledby="review-panel-title"
        >
          <div className="flex flex-col gap-0.5">
            <h3 id="review-panel-title" className="text-base font-semibold tracking-tight text-[color:var(--reg-warn-fg)]">
              {title}
            </h3>
            <p className="text-sm text-muted-foreground">{intro}</p>
          </div>
          <ul className="mt-3 flex flex-col gap-2.5">
            {pending.map((p) => (
              <ReviewRow key={p.key} p={p} name={names[p.versionId]} busy={busy === p.key} error={error[p.key]} onApprove={() => void approve(p)} onReject={() => setRejecting(p)} />
            ))}
          </ul>
        </section>
      ) : (
        // 0 이거나 아직 못 읽음: 한 줄로 접힘. 열면 설명이 보인다.
        <details data-testid="review-panel" data-mode={mode} className="mb-4 rounded-xl border border-border bg-card px-5 py-3">
          <summary className="cursor-pointer text-sm">
            <span className="font-semibold">{title}</span>
            <span data-testid={mode === "quiet" ? "review-empty" : "review-loading"} className="ml-2 text-muted-foreground">
              {reviewBandSummary(mode)}
            </span>
          </summary>
          <p className="mt-2 text-sm text-muted-foreground">{intro}</p>
        </details>
      )}
      <RejectDialog target={rejecting} onClose={() => setRejecting(null)} reject={decide.reject} refresh={decide.refresh} />
    </>
  )
}

function ReviewRow({
  p,
  name,
  busy,
  error,
  onApprove,
  onReject,
}: {
  p: PendingReview
  name: string | undefined
  busy: boolean
  error: string | undefined
  onApprove: () => void
  onReject: () => void
}) {
  return (
    <li
      data-testid={`review-row-${p.key}`}
      className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-[color:var(--reg-warn-bd)] bg-card px-4 py-3"
    >
      <dl className="grid min-w-0 flex-1 basis-64 grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-sm">
        <dt className="text-muted-foreground">모델</dt>
        <dd className="font-semibold" data-testid="review-model">
          {name ?? "이름을 읽지 못함"}
        </dd>
        <dt className="text-muted-foreground">버전</dt>
        <dd>{p.versionId}</dd>
        <dt className="text-muted-foreground">등록한 사람</dt>
        <dd>{p.userId === null ? "알 수 없음" : `사용자 ${p.userId}`}</dd>
        <dt className="text-muted-foreground">때</dt>
        <dd className="tabular-nums">{formatQueueTime(p.at)}</dd>
        <dt className="text-muted-foreground">의심 항목</dt>
        <dd className="break-all font-mono text-[13px]" data-testid="review-suspect">
          {p.suspect}
        </dd>
      </dl>
      <div className="ml-auto flex flex-col items-end gap-1.5">
        <div className="flex gap-2">
          {name && (
            <Link href={modelHref(p.versionId)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
              보기
            </Link>
          )}
          <Button size="sm" disabled={busy} onClick={onApprove}>
            승인
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={onReject}>
            거절
          </Button>
        </div>
        {error && (
          <p role="alert" data-testid="review-error" className="max-w-80 text-right text-xs font-medium text-[color:var(--reg-err-fg)]">
            {error}
          </p>
        )}
      </div>
    </li>
  )
}

function RejectDialog({
  target,
  onClose,
  reject,
  refresh,
}: {
  target: PendingReview | null
  onClose: () => void
  reject: ReviewDecide["reject"]
  refresh: ReviewDecide["refresh"]
}) {
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const problem = rejectReasonProblem(reason)

  function close() {
    setReason("")
    setError(null)
    onClose()
  }

  async function submit() {
    if (!target || problem) return
    setBusy(true)
    setError(null)
    const r = await reject(target.versionId, reason.trim())
    setBusy(false)
    if (r.kind === "ok") return close()
    setError(failText(r))
    if (r.kind === "error" && r.status === 409) void refresh()
  }

  return (
    <Dialog open={target !== null} onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent showCloseButton={false} data-testid="reject-dialog">
        <DialogHeader>
          <DialogTitle>거절{target ? ` — ${target.versionId}번 버전` : ""}</DialogTitle>
          <DialogDescription>거절하면 이 버전은 추론에 쓸 수 없는 채로 남습니다. 등록한 사람에게 이 까닭이 보입니다.</DialogDescription>
        </DialogHeader>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          거절 까닭 (한 줄)
          <Textarea
            data-testid="reject-reason"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-invalid={reason.length > 0 && problem !== null}
          />
        </label>
        <p className="text-sm font-semibold text-[color:var(--reg-err-fg)]" data-testid="reject-warning">
          {REJECT_WARNING}
        </p>
        {reason.length > 0 && problem && (
          <p className="text-xs text-[color:var(--reg-err-fg)]">
            {problem} (최대 {REJECT_REASON_MAX}자)
          </p>
        )}
        {reason.length === 0 && (
          // 빈 칸이면 「거절」 이 꺼진 까닭을 안내 글로(빨강 아님 — 아직 틀린 것이 아니다 · 0171 걷기 ⑤-11)
          <p className="text-xs text-muted-foreground" data-testid="reject-reason-hint">
            {problem} 까닭을 적으면 「거절」 을 누를 수 있습니다.
          </p>
        )}
        {error && (
          <p role="alert" data-testid="reject-error" className="text-sm font-medium text-[color:var(--reg-err-fg)]">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={busy}>
            취소
          </Button>
          <Button variant="destructive" data-testid="reject-submit" disabled={problem !== null || busy} onClick={() => void submit()}>
            거절하기
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
