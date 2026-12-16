"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import {
  approveReview,
  getModelVersion,
  isNotServed,
  listJobs,
  rejectReview,
  type DeployEngineResult,
  type JobListItem,
  type ModelVersionStatus,
  type ReviewDecisionBody,
} from "@/lib/deploy-engine/client"
import { reviewSnapshotFinal, reviewVersionOf, type ReviewSnapshot } from "@/lib/jobs/engine-jobs"
import { pendingReviews, type PendingReview } from "@/lib/review/review-text"

const REFRESH_MS = 5000
// 확인 필요로 끝난 올리기 잡을 찾는 읽기의 길이. 진행 중 · 다른 실패에 밀리지 않게 「실패한 올리기 잡」 만 따로 읽는다.
const REVIEW_LIST_LIMIT = 100

// 관리 화면 작업 큐의 「확인 필요」 자리. 확인 필요로 끝난 올리기 잡 가운데 관리자가 정할 차례인 판을 모은다.
// 정할 수 있는지는 그 판의 모델 판 GET 으로 안다(마지막 올리기 잡이 이 잡이고 review 가 아직 없음) — 읽기 전에는 단추를 보이지 않는다.
// onDecided: 이 탭에서 승인 · 거절이 성공한 판의 그 잡 줄과 결정 뒤의 모델 판(판정 포함)을 알린다 — 알림 종 · 토스트가 다음 엔진 읽기를 기다리지 않고 같은 줄을 바로 결정 상태로 올리게.
export function useReviewQueue(onDecided?: (row: JobListItem, snapshot: ReviewSnapshot) => void) {
  const [rows, setRows] = useState<JobListItem[]>([])
  const [versions, setVersions] = useState<Record<number, ModelVersionStatus>>({})
  const [loaded, setLoaded] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const versionsRef = useRef(versions)
  versionsRef.current = versions
  const seq = useRef(0)
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const onDecidedRef = useRef(onDecided)
  onDecidedRef.current = onDecided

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
  const settle = useCallback((versionId: number, res: DeployEngineResult<ReviewDecisionBody>) => {
    if (res.kind === "ok") {
      setVersions((cur) => (cur[versionId] ? { ...cur, [versionId]: { ...cur[versionId], review: res.data.review } } : cur))
      // 결정 뒤 판정(readiness)을 다시 읽어 그 잡 줄을 알린다(승인 응답에는 판정이 없다). 못 읽으면 다음 엔진 읽기가 한다. 단추를 막지 않으려 기다리지 않는다.
      void getModelVersion(versionId).then((fresh) => {
        if (fresh.kind !== "ok" || !fresh.data.review) return
        setVersions((cur) => ({ ...cur, [versionId]: fresh.data }))
        const row = rowsRef.current.find((j) => j.ai_model_version_id === versionId && j.job_id === fresh.data.prepare?.job_id)
        if (row) onDecidedRef.current?.(row, fresh.data)
      })
    }
    return res
  }, [])
  const approve = useCallback(async (versionId: number) => settle(versionId, await approveReview(versionId)), [settle])
  const reject = useCallback(async (versionId: number, reason: string) => settle(versionId, await rejectReview(versionId, reason)), [settle])

  const pending: PendingReview[] = useMemo(() => pendingReviews(rows, versions), [rows, versions])
  return { pending, versions, loaded, problem, approve, reject, refresh }
}
