"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import {
  approveReview,
  getModelVersion,
  isNotServed,
  listJobs,
  rejectReview,
  type DeResult,
  type JobListItem,
  type ModelVersionStatus,
  type ReviewDecisionBody,
} from "@/lib/de/client"
import { reviewSnapshotFinal, reviewVersionOf } from "@/lib/jobs/engine-jobs"
import { pendingReviews, type PendingReview } from "@/lib/review/review-text"

const REFRESH_MS = 5000
// 확인 필요로 끝난 올리기 잡을 찾는 읽기의 길이. 진행 중 · 다른 실패에 밀리지 않게 「실패한 올리기 잡」 만 따로 읽는다.
const REVIEW_LIST_LIMIT = 100

// 관리 화면 작업 큐의 「확인 필요」 자리. 확인 필요로 끝난 올리기 잡 가운데 관리자가 정할 차례인 판을 모은다.
// 정할 수 있는지는 그 판의 모델 판 GET 으로 안다(마지막 올리기 잡이 이 잡이고 review 가 아직 없음) — 읽기 전에는 단추를 보이지 않는다.
export function useReviewQueue() {
  const [rows, setRows] = useState<JobListItem[]>([])
  const [versions, setVersions] = useState<Record<number, ModelVersionStatus>>({})
  const [loaded, setLoaded] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const versionsRef = useRef(versions)
  versionsRef.current = versions
  const seq = useRef(0)

  const refresh = useCallback(async () => {
    const my = ++seq.current
    const r = await listJobs({ kinds: ["prep"], statuses: ["failed"], limit: REVIEW_LIST_LIMIT })
    if (my !== seq.current) return
    if (r.kind !== "ok") {
      // 경로가 아직 없으면(옛 엔진) 조용히 비워 둔다. 읽기만 실패하면 지난 줄을 그대로 둔다.
      if (isNotServed(r)) setRows([])
      else setProblem(r.kind === "wait" ? r.message : (r.deMessage ?? r.message))
      setLoaded(true)
      return
    }
    const reviewRows = r.data.items.filter((j) => reviewVersionOf(j) !== null)
    const need = new Map<number, JobListItem[]>()
    for (const row of reviewRows) {
      const version = reviewVersionOf(row)
      if (version === null) continue
      if (reviewSnapshotFinal(row, versionsRef.current[version])) continue
      need.set(version, [...(need.get(version) ?? []), row])
    }
    const read = await Promise.all([...need.keys()].map(async (v) => [v, await getModelVersion(v)] as const))
    if (my !== seq.current) return
    const fresh: Record<number, ModelVersionStatus> = {}
    for (const [v, res] of read) if (res.kind === "ok") fresh[v] = res.data
    setVersions((cur) => ({ ...cur, ...fresh }))
    versionsRef.current = { ...versionsRef.current, ...fresh }
    setRows(reviewRows)
    setProblem(null)
    setLoaded(true)
  }, [])

  useEffect(() => {
    void refresh()
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void refresh()
    }, REFRESH_MS)
    return () => {
      clearInterval(id)
      seq.current++
    }
  }, [refresh])

  // 정한 판은 응답의 review 를 그 자리에 적어 줄이 바로 사라지게 한다(다음 읽기를 기다리지 않는다).
  const settle = useCallback((versionId: number, res: DeResult<ReviewDecisionBody>) => {
    if (res.kind === "ok") {
      setVersions((cur) => (cur[versionId] ? { ...cur, [versionId]: { ...cur[versionId], review: res.data.review } } : cur))
    }
    return res
  }, [])
  const approve = useCallback(async (versionId: number) => settle(versionId, await approveReview(versionId)), [settle])
  const reject = useCallback(async (versionId: number, reason: string) => settle(versionId, await rejectReview(versionId, reason)), [settle])

  const pending: PendingReview[] = useMemo(() => pendingReviews(rows, versions), [rows, versions])
  return { pending, versions, loaded, problem, approve, reject, refresh }
}
