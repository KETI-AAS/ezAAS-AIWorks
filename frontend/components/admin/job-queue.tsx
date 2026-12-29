"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import Link from "next/link"
import { toast } from "sonner"

import { useAdminReviews } from "@/components/admin/admin-reviews"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { ChoiceSelect } from "@/components/choice-select"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useRegisteredVersions } from "@/components/deploy-engine/jobs/use-registered-versions"
import {
  cancelInferenceJob,
  cancelTrainRun,
  isNotServed,
  listJobs,
  type DeployEngineResult,
  type JobListItem,
} from "@/lib/deploy-engine/client"
import { successSuffix } from "@/lib/inference/provenance"
import { isUnregisteredJob, UNREGISTERED_JOB_TEXT } from "@/lib/jobs/engine-jobs"
import { formatQueueTime, isReviewRow, rowStatusLabel, showsUnderStatusFilter, statusLabel } from "@/lib/jobs/queue-view"
import { cn } from "@/lib/utils"
import { EmptyState, ErrorState, LoadingState } from "@/components/states"

const PAGE = 50
const REFRESH_MS = 5000

const KIND_LABEL: Record<string, string> = { prep: "모델 등록 검사", inference: "대량 추론", train: "학습" }
// 계약 9장의 잡 상태 값. starting 은 큰 추론에만 있고 취소할 수 없다(409).
const STATUS_FILTER = ["queued", "starting", "running", "succeeded", "failed", "canceled"]

const kindLabel = (k: string) => KIND_LABEL[k] ?? k

const fmt = formatQueueTime

// 잡 번호는 표마다 1부터라 종류가 다르면 겹친다. 줄을 가리킬 때는 항상 이 열쇠를 쓴다.
const keyOf = (j: JobListItem) => `${j.kind}-${j.job_id}`

const canCancel = (j: JobListItem) =>
  (j.kind === "inference" || j.kind === "train") &&
  (j.status === "queued" || j.status === "running") &&
  !j.cancel_requested

function failText(r: Exclude<DeployEngineResult<unknown>, { kind: "ok" }>): string {
  return r.kind === "wait" ? r.message : (r.deMessage ?? r.message)
}

type Problem = { kind: "missing" } | { kind: "refresh" | "load"; text: string }

// 「확인 필요」 패널은 관리 화면 맨 위로 옮겼다(components/admin/admin-reviews.tsx). 여기서는 그 읽기를 받아 표 줄의 상태만 맞춘다.
export function JobQueue() {
  const reviews = useAdminReviews() // 「확인 필요」 읽기는 관리 화면 맨 위 띠와 같은 것(AdminReviewsProvider)
  const [kind, setKind] = useState("")
  const [status, setStatus] = useState("")
  const [items, setItems] = useState<JobListItem[]>([])
  const [next, setNext] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [lastGood, setLastGood] = useState<Date | null>(null)
  const [sent, setSent] = useState<Set<string>>(new Set())
  const [cancelError, setCancelError] = useState<Record<string, string>>({})
  const [moreBusy, setMoreBusy] = useState(false)
  // 등록 행 없는 판(엔진에만 있는 판)의 작업 줄은 갈 화면이 없다 — 등록 목록을 한 번 읽어(종과 같은 기억) 그 줄에 한 줄을 단다.
  const linkedVersions = useMemo(
    () => [...new Set(items.filter((j) => j.kind === "inference" || j.kind === "prep").flatMap((j) => (j.ai_model_version_id === null ? [] : [j.ai_model_version_id])))],
    [items],
  )
  const registered = useRegisteredVersions(linkedVersions)
  const count = useRef(0)
  count.current = items.length
  const seq = useRef(0)
  const filterRef = useRef("")
  filterRef.current = `${kind}|${status}`

  // 처음 쪽부터 다시 읽는다. 이미 더 불러온 만큼(최대 200)을 한 번에 읽어 쪽 사이에 구멍이 생기지 않게 한다.
  const refresh = useCallback(
    async (reset: boolean) => {
      const my = ++seq.current
      const limit = reset ? PAGE : Math.min(200, Math.max(PAGE, count.current))
      const r = await listJobs({ kinds: kind ? [kind] : [], statuses: status ? [status] : [], limit })
      if (my !== seq.current) return
      if (r.kind === "ok") {
        setItems(r.data.items)
        setNext(r.data.next_before)
        setProblem(null)
        setLastGood(new Date())
      } else if (isNotServed(r)) {
        setProblem({ kind: "missing" })
        if (reset) setItems([])
      } else if (reset) {
        setProblem({ kind: "load", text: failText(r) })
        setItems([])
      } else {
        // 새로 읽기만 실패하면 옛 줄을 그대로 두고 한 줄로 알린다.
        setProblem({ kind: "refresh", text: failText(r) })
      }
      setLoaded(true)
    },
    [kind, status],
  )

  useEffect(() => {
    setLoaded(false)
    setLastGood(null)
    void refresh(true)
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void refresh(false)
    }, REFRESH_MS)
    return () => {
      clearInterval(id)
      seq.current++
    }
  }, [refresh])

  async function more() {
    if (!next) return
    // 기다리는 동안 고르기가 바뀌면 옛 조건의 줄을 섞지 않는다. 주기적인 새로 읽기와는 따로 센다.
    const filterAtStart = `${kind}|${status}`
    setMoreBusy(true)
    const r = await listJobs({ kinds: kind ? [kind] : [], statuses: status ? [status] : [], limit: PAGE, before: next })
    setMoreBusy(false)
    if (filterAtStart !== filterRef.current) return
    if (r.kind === "ok") {
      setItems((cur) => {
        const seen = new Set(cur.map(keyOf))
        return [...cur, ...r.data.items.filter((j) => !seen.has(keyOf(j)))]
      })
      setNext(r.data.next_before)
    } else {
      setProblem({ kind: "refresh", text: failText(r) })
    }
  }

  async function cancel(j: JobListItem) {
    const key = keyOf(j)
    setCancelError((e) => ({ ...e, [key]: "" }))
    const r = await (j.kind === "train" ? cancelTrainRun(j.job_id) : cancelInferenceJob(j.job_id))
    const what = j.kind === "train" ? "학습" : "추론"
    if (r.kind === "ok") {
      setSent((s) => new Set(s).add(key))
      toast.success(`${what} 작업 ${j.job_id}번 취소를 요청했습니다`)
    } else {
      setCancelError((e) => ({ ...e, [key]: failText(r) }))
      toast.error(`${what} 작업 ${j.job_id}번을 취소하지 못했습니다`)
    }
  }

  // 확인 필요 줄은 관리자가 정했으면(그 판의 마지막 올리기 잡일 때만 그 결정이 이 줄의 것이다) 「승인됨」 · 「거절됨」.
  const reviewOf = (j: JobListItem) => {
    const v = j.ai_model_version_id === null ? undefined : reviews.versions[j.ai_model_version_id]
    return v?.prepare?.job_id === j.job_id ? (v.review ?? null) : null
  }
  const labelOf = (j: JobListItem) => rowStatusLabel(j, reviewOf(j))
  // 「실패」 거르기에는 결정 전 · 승인된 확인 필요 줄을 싣지 않는다(엔진은 확인 필요를 failed 로 둔다 · 거절됨만 남김).
  const shown = items.filter((j) => showsUnderStatusFilter(status, j, reviewOf(j)))
  const counts: Record<string, number> = {}
  for (const j of shown) counts[labelOf(j)] = (counts[labelOf(j)] ?? 0) + 1


  return (
    <section data-testid="job-queue" className="mt-10 rounded-xl border border-border bg-card">
      <div className="flex flex-col gap-3 border-b border-border p-5">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg font-semibold tracking-tight">작업 큐</h2>
          <p className="text-sm text-muted-foreground">AI 엔진이 알려 주는 작업을 5초마다 새로 읽습니다.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-sm">
            종류
            <ChoiceSelect
              className="h-8 w-32"
              value={kind}
              onChange={setKind}
              ariaLabel="작업 종류"
              choices={[{ value: "", label: "전체" }, ...Object.entries(KIND_LABEL).map(([v, l]) => ({ value: v, label: l }))]}
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            상태
            <ChoiceSelect
              className="h-8 w-32"
              value={status}
              onChange={setStatus}
              ariaLabel="작업 상태"
              choices={[{ value: "", label: "전체" }, ...STATUS_FILTER.map((v) => ({ value: v, label: statusLabel(v) }))]}
            />
          </label>
        </div>
        {shown.length > 0 && (
          <p data-testid="job-counts" className="text-xs text-muted-foreground">
            불러온 {shown.length}건 중: {Object.entries(counts).map(([label, n]) => `${label} ${n}`).join(" · ")}
            {next ? " (더 있음)" : ""}
          </p>
        )}
        {problem?.kind === "refresh" && (
          <ErrorState
            title="새로 불러오지 못했습니다"
            message={`${problem.text}${lastGood ? ` (마지막으로 읽은 시각 ${lastGood.toLocaleTimeString("ko-KR", { hour12: false })})` : ""}`}
            onRetry={() => void refresh(false)}
          />
        )}
      </div>

      <div className="overflow-x-auto p-5">
        {problem?.kind === "missing" ? (
          <p data-testid="job-queue-missing" className="text-sm text-muted-foreground">
            AI 엔진이 아직 작업 목록 경로를 주지 않습니다.
          </p>
        ) : problem?.kind === "load" ? (
          <ErrorState title="작업 목록을 불러오지 못했습니다" message={problem.text} onRetry={() => void refresh(true)} />
        ) : !loaded ? (
          <LoadingState label="작업 목록을 불러오는 중" rows={4} />
        ) : shown.length === 0 ? (
          <EmptyState title="조건에 맞는 작업이 없습니다" description="종류나 상태 거르기를 바꿔 보세요." />
        ) : (
          <Table className="w-full border-collapse text-sm">
            <TableHeader>
              <TableRow className="border-b border-border text-left text-xs text-muted-foreground">
                {["번호", "종류", "상태", "진행", "사용자", "모델 버전", "만든 때", "시작", "끝", "오류", ""].map((h, i) => (
                  <TableHead key={i} className="whitespace-nowrap px-3 py-2.5 font-medium">{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((j) => {
                const decided = isReviewRow(j) ? reviewOf(j) : null
                const review = isReviewRow(j) && !decided // 관리자가 아직 정하지 않은 확인 필요
                const failed = (j.status === "failed" && !isReviewRow(j)) || decided?.decision === "rejected"
                const key = keyOf(j)
                const requested = j.cancel_requested || sent.has(key)
                return (
                  <TableRow
                    key={key}
                    data-testid={`job-row-${key}`}
                    data-status={review ? "needs_review" : decided ? decided.decision : j.status}
                    className={cn(
                      "border-b border-border/60 align-top last:border-0",
                      failed && "bg-destructive/10",
                      review && "bg-[color:var(--reg-warn-bg)]",
                    )}
                  >
                    <TableCell className="px-3 py-2.5 font-mono whitespace-normal">
                      {j.kind === "train" ? (
                        <Link href={`/admin/jobs/train/${j.job_id}`} className="text-primary underline" aria-label={`학습 작업 ${j.job_id} 상세`} data-testid={`job-detail-${key}`}>
                          {j.job_id} 상세
                        </Link>
                      ) : (
                        j.job_id
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap px-3 py-2.5">{kindLabel(j.kind)}</TableCell>
                    <TableCell
                      className={cn(
                        "whitespace-nowrap px-3 py-2.5",
                        failed && "font-semibold text-destructive",
                        review && "font-semibold text-[color:var(--reg-warn-fg)]",
                      )}
                    >
                      {labelOf(j)}
                      {j.status === "succeeded" && successSuffix(j.provenance) ? ` · ${successSuffix(j.provenance)}` : null}
                      {j.queue_position != null && (
                        <div className="text-xs font-normal text-muted-foreground">대기 약 {j.queue_position}번째</div>
                      )}
                      {requested && <div className="text-xs font-normal text-muted-foreground">취소 요청됨</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                      {j.total != null && j.total > 0 ? `${j.processed ?? 0} / ${j.total}` : "-"}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 whitespace-normal">{j.user_id ?? "-"}</TableCell>
                    <TableCell className="px-3 py-2.5 whitespace-normal">
                      {j.ai_model_version_id ?? "-"}
                      {isUnregisteredJob(j, registered) && (
                        <div data-testid="job-unregistered" className="text-xs font-normal text-muted-foreground">{UNREGISTERED_JOB_TEXT}</div>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap px-3 py-2.5 tabular-nums">{fmt(j.created_at)}</TableCell>
                    <TableCell className="whitespace-nowrap px-3 py-2.5 tabular-nums">{fmt(j.started_at)}</TableCell>
                    <TableCell className="whitespace-nowrap px-3 py-2.5 tabular-nums">{fmt(j.finished_at)}</TableCell>
                    <TableCell className={cn(cn("max-w-64 px-3 py-2.5", review ? "text-[color:var(--reg-warn-fg)]" : decided?.decision === "approved" ? "text-muted-foreground" : "text-destructive"), "whitespace-normal")}>
                      {j.error ? (
                        <>
                          {j.error.message}
                        </>
                      ) : null}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 whitespace-normal">
                      {canCancel(j) && !sent.has(key) && (
                        <ConfirmDialog
                          trigger={<Button variant="outline" size="sm">취소</Button>}
                          title={`이 ${j.kind === "train" ? "학습" : "추론"} 작업(${j.job_id}번)을 취소할까요?`}
                          description="진행 중인 작업이 멈추고 되돌릴 수 없습니다. 같은 작업을 하려면 처음부터 다시 시작해야 합니다."
                          confirmLabel="작업 취소"
                          cancelLabel="계속 진행"
                          onConfirm={() => cancel(j)}
                        />
                      )}
                      {sent.has(key) && <span className="text-xs">취소 요청을 보냈습니다</span>}
                      {cancelError[key] && (
                        <div className="max-w-48 text-xs text-destructive">{cancelError[key]}</div>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
        {next && items.length > 0 && (
          <div className="pt-4">
            <Button variant="outline" size="sm" disabled={moreBusy} onClick={() => void more()}>
              더 보기
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}
