"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { getModelVersion, isNotServed, listJobs, type JobListItem } from "@/lib/deploy-engine/client"
import {
  ENGINE_JOBS_LIMIT,
  reviewSnapshotFinal,
  reviewVersionOf,
  toEngineJobInput,
  type EngineJobInput,
  type ReviewSnapshot,
} from "@/lib/jobs/engine-jobs"
import { registeredReader } from "@/lib/jobs/registered-reader"
import { ACTIVE_ENGINE_STATUSES, ACTIVE_JOBS_LIMIT, DEFAULT_POLL, mergeEngineItems, pollDelay, type PollIntervals } from "@/lib/jobs/activity-store"

// 엔진 잡 목록(중계 /api/admin/jobs)을 읽어 올리기 검사 · 학습 · 추론 잡을 함께 올린다. 읽기는 둘이다:
// 「진행 중 전부」 와 「최근 끝난 20」. 새 잡이 많이 생겨도 오래 도는 일이 목록에서 밀려나지 않는다.
// 간격은 진행 중인 일이 있으면 짧게, 없으면 길게(시험은 짧은 값을 넘긴다).
// known(id) 는 종이 이미 알고 있는 잡인지 — 알던 잡은 끝난 지 오래돼도 남긴다.
// 확인 필요 판은 관리자가 정해도 잡 상태가 그대로라(failed · prep.needs_review), 그 판의 모델 판 GET 에서 결정(review)을 읽어 글을 정한다.
// 결정이 났거나 이 잡이 그 판의 마지막 올리기 잡이 아니면 더 읽지 않는다(되돌릴 수 없다). 읽지 못하면 확인 필요 그대로다.
// 읽는 것은 탭이 보일 때만이다. 탭으로 돌아오면 바로 한 번 읽는다.
// 읽지 못하면 error 에 한 줄 까닭을 두고(종이 보인다), 옛 항목은 그대로 둔다. 목록 경로가 아직 없으면 조용히 쉰다.
export function useEngineJobs(
  upsert: (input: EngineJobInput) => void,
  known: (id: string) => boolean,
  hasActive: boolean,
  // 두 읽기가 모두 성공했을 때만 그 목록을 넘긴다(하나라도 실패면 null — 엔진 몫 일을 정리하지 않는다).
  reconcile: (active: JobListItem[] | null, recent: JobListItem[] | null) => void,
  intervals: PollIntervals = DEFAULT_POLL,
) {
  const [error, setError] = useState<string | null>(null)
  const upsertRef = useRef(upsert)
  const knownRef = useRef(known)
  const reconcileRef = useRef(reconcile)
  const reading = useRef(false)
  // 확인 필요 줄마다 마지막으로 읽은 모델 판(열쇠: 올리기 잡). 결정이 난 것은 다시 읽지 않는다.
  const snapshots = useRef(new Map<string, ReviewSnapshot>())
  useEffect(() => {
    upsertRef.current = upsert
    knownRef.current = known
    reconcileRef.current = reconcile
  })

  const read = useCallback(async () => {
    if (reading.current) return
    reading.current = true
    try {
      const results = await Promise.all([
        listJobs({ statuses: ACTIVE_ENGINE_STATUSES, limit: ACTIVE_JOBS_LIMIT }),
        listJobs({ limit: ENGINE_JOBS_LIMIT }),
      ])
      const lists: JobListItem[][] = []
      let problem: string | null = null
      for (const r of results) {
        if (r.kind === "ok") lists.push(r.data.items)
        else if (!isNotServed(r) && problem === null) problem = r.kind === "wait" ? r.message : (r.deMessage ?? r.message)
      }
      if (lists.length > 0) {
        const now = Date.now()
        const merged = mergeEngineItems(...lists)
        await readReviewSnapshots(merged, snapshots.current)
        // 추론 화면 · 등록 결과 화면으로 갈 줄이 있으면 등록 목록을 묶어서 한 번 읽는다(줄마다 읽지 않는다). 못 읽으면 지금처럼 링크한다.
        const reg = await registeredReader.ensure(linkedVersionsOf(merged))
        // 오래된 것부터 올려 가장 새 잡이 종 맨 위에 놓이게 한다(upsert 는 앞에 끼운다).
        for (const item of merged.reverse()) {
          const input = toEngineJobInput(item, knownRef.current(`${item.kind}-${item.job_id}`), now, snapshots.current.get(`${item.kind}-${item.job_id}`), reg)
          if (input) upsertRef.current(input)
        }
      }
      // 올린 뒤에 정리한다 — 방금 끝난 일은 위에서 끝 알림이 나간 뒤라 사라진 일로 보이지 않는다.
      const [a, b] = results
      reconcileRef.current(a.kind === "ok" ? a.data.items : null, b.kind === "ok" ? b.data.items : null)
      setError(problem)
    } finally {
      reading.current = false
    }
  }, [])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    let stopped = false
    const stop = () => {
      if (timer) clearTimeout(timer)
      timer = null
    }
    const schedule = () => {
      stop()
      if (stopped || document.visibilityState !== "visible") return
      timer = setTimeout(() => {
        void read().finally(schedule)
      }, pollDelay(hasActive, intervals))
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void read()
        schedule()
      } else {
        stop()
      }
    }
    document.addEventListener("visibilitychange", onVisibility)
    if (document.visibilityState === "visible") void read()
    schedule()
    return () => {
      stopped = true
      document.removeEventListener("visibilitychange", onVisibility)
      stop()
    }
  }, [read, hasActive, intervals])

  return { error }
}

// 확인 필요 줄의 모델 판을 읽어 둔다. 판 하나에 읽기 하나(같은 판의 잡이 둘이면 합친다). 못 읽은 줄은 지난 값을 그대로 둔다.
async function readReviewSnapshots(items: readonly JobListItem[], store: Map<string, ReviewSnapshot>): Promise<void> {
  const need = new Map<number, JobListItem[]>()
  for (const item of items) {
    const version = reviewVersionOf(item)
    if (version === null || reviewSnapshotFinal(item, store.get(`${item.kind}-${item.job_id}`))) continue
    need.set(version, [...(need.get(version) ?? []), item])
  }
  await Promise.all(
    [...need].map(async ([version, rows]) => {
      const r = await getModelVersion(version)
      if (r.kind !== "ok") return
      for (const row of rows) store.set(`${row.kind}-${row.job_id}`, r.data)
    }),
  )
}

// 링크가 등록 행에 달린 줄(추론 · 올리기 검사)의 판 번호들. 겹침 없이.
function linkedVersionsOf(items: readonly JobListItem[]): number[] {
  const out = new Set<number>()
  for (const item of items) {
    const v = item.ai_model_version_id
    if ((item.kind === "inference" || item.kind === "prep") && typeof v === "number" && Number.isInteger(v) && v > 0) out.add(v)
  }
  return [...out]
}
