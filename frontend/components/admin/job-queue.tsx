"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import {
  cancelInferenceJob,
  cancelTrainRun,
  isNotServed,
  listJobs,
  type DeResult,
  type JobListItem,
} from "@/lib/de/client"
import { successSuffix } from "@/lib/inference/provenance"
import { cn } from "@/lib/utils"

const PAGE = 50
const REFRESH_MS = 5000

const KIND_LABEL: Record<string, string> = { prep: "모델 올리기", inference: "큰 추론", train: "학습" }
const STATUS_LABEL: Record<string, string> = {
  queued: "대기",
  starting: "모델 띄우는 중",
  running: "실행 중",
  succeeded: "성공",
  failed: "실패",
  canceled: "취소됨",
}
// 계약 9장의 잡 상태 값. starting 은 큰 추론에만 있고 취소할 수 없다(409).
const STATUS_FILTER = ["queued", "starting", "running", "succeeded", "failed", "canceled"]

const kindLabel = (k: string) => KIND_LABEL[k] ?? k
const statusLabel = (s: string) => STATUS_LABEL[s] ?? s

function fmt(t: string | null): string {
  if (!t) return "-"
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return t
  // 칸이 좁아야 오류 · 취소 칸이 한 화면에 들어온다. 연도는 뺀다.
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

// 잡 번호는 표마다 1부터라 종류가 다르면 겹친다. 줄을 가리킬 때는 항상 이 열쇠를 쓴다.
const keyOf = (j: JobListItem) => `${j.kind}-${j.job_id}`

const canCancel = (j: JobListItem) =>
  (j.kind === "inference" || j.kind === "train") &&
  (j.status === "queued" || j.status === "running") &&
  !j.cancel_requested

function failText(r: Exclude<DeResult<unknown>, { kind: "ok" }>): string {
  return r.kind === "wait" ? r.message : (r.deMessage ?? r.message)
}

type Problem = { kind: "missing" } | { kind: "refresh" | "load"; text: string }

export function JobQueue() {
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
    if (r.kind === "ok") setSent((s) => new Set(s).add(key))
    else setCancelError((e) => ({ ...e, [key]: failText(r) }))
  }

  const counts: Record<string, number> = {}
  for (const j of items) counts[j.status] = (counts[j.status] ?? 0) + 1

  const select = "h-8 rounded-md border border-input bg-background px-2 text-sm"

  return (
    <section data-testid="job-queue" className="mt-10 rounded-xl bg-card ring-1 ring-foreground/10">
      <div className="flex flex-col gap-3 border-b border-border p-5">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg font-semibold tracking-tight">작업 큐</h2>
          <p className="text-sm text-muted-foreground">DE 가 알려 주는 작업을 5초마다 새로 읽습니다.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-sm">
            종류
            <select className={select} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="작업 종류">
              <option value="">전체</option>
              {Object.entries(KIND_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            상태
            <select className={select} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="작업 상태">
              <option value="">전체</option>
              {STATUS_FILTER.map((v) => (
                <option key={v} value={v}>{statusLabel(v)}</option>
              ))}
            </select>
          </label>
        </div>
        {items.length > 0 && (
          <p data-testid="job-counts" className="text-xs text-muted-foreground">
            불러온 {items.length}건 기준: {Object.entries(counts).map(([s, n]) => `${statusLabel(s)} ${n}`).join(" · ")}
            {next ? " (더 있음, 전체 합계가 아님)" : ""}
          </p>
        )}
        {problem?.kind === "refresh" && (
          <p role="status" className="text-sm text-destructive">
            새로 읽지 못했습니다: {problem.text}
            {lastGood ? ` (마지막으로 읽은 시각 ${lastGood.toLocaleTimeString("ko-KR", { hour12: false })})` : ""}
          </p>
        )}
      </div>

      <div className="overflow-x-auto p-5">
        {problem?.kind === "missing" ? (
          <p data-testid="job-queue-missing" className="text-sm text-muted-foreground">
            DE 가 아직 작업 목록 경로를 주지 않습니다.
          </p>
        ) : problem?.kind === "load" ? (
          <p className="text-sm text-destructive">작업 목록을 읽지 못했습니다: {problem.text}</p>
        ) : !loaded ? (
          <p className="text-sm text-muted-foreground">불러오는 중입니다.</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">조건에 맞는 작업이 없습니다.</p>
        ) : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                {["번호", "종류", "상태", "진행", "사용자", "모델 버전", "만든 때", "시작", "끝", "오류", ""].map((h, i) => (
                  <th key={i} className="whitespace-nowrap px-3 py-2.5 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((j) => {
                const failed = j.status === "failed"
                const key = keyOf(j)
                const requested = j.cancel_requested || sent.has(key)
                return (
                  <tr
                    key={key}
                    data-testid={`job-row-${key}`}
                    data-status={j.status}
                    className={cn("border-b border-border/60 align-top last:border-0", failed && "bg-destructive/10")}
                  >
                    <td className="px-3 py-2.5 font-mono">{j.job_id}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{kindLabel(j.kind)}</td>
                    <td className={cn("whitespace-nowrap px-3 py-2.5", failed && "font-semibold text-destructive")}>
                      {statusLabel(j.status)}
                      {j.status === "succeeded" && successSuffix(j.provenance) ? ` · ${successSuffix(j.provenance)}` : null}
                      {j.queue_position != null && (
                        <div className="text-xs font-normal text-muted-foreground">대기 약 {j.queue_position}번째</div>
                      )}
                      {requested && <div className="text-xs font-normal text-muted-foreground">취소 요청됨</div>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                      {j.total != null && j.total > 0 ? `${j.processed ?? 0} / ${j.total}` : "-"}
                    </td>
                    <td className="px-3 py-2.5">{j.user_id ?? "-"}</td>
                    <td className="px-3 py-2.5">{j.ai_model_version_id ?? "-"}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{fmt(j.created_at)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{fmt(j.started_at)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{fmt(j.finished_at)}</td>
                    <td className="max-w-64 px-3 py-2.5 text-destructive">
                      {j.error ? (
                        <>
                          {j.error.message}
                          {j.error.code && <div className="font-mono text-xs">{j.error.code}</div>}
                        </>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5">
                      {canCancel(j) && !sent.has(key) && (
                        <Button variant="outline" size="sm" onClick={() => void cancel(j)}>
                          취소
                        </Button>
                      )}
                      {sent.has(key) && <span className="text-xs">취소 요청을 보냈습니다</span>}
                      {cancelError[key] && (
                        <div className="max-w-48 text-xs text-destructive">{cancelError[key]}</div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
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
