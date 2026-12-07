"use client"

import { useRouter } from "next/navigation"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { toast } from "sonner"

import {
  type BackgroundJob,
  type JobNote,
  type JobStatus,
  type JobType,
  jobMessage,
  stampOf,
} from "@/lib/background-jobs"
import type { JobListItem } from "@/lib/de/client"
import { LeaveGuard } from "@/components/jobs/leave-guard"
import { useEngineJobs } from "@/components/jobs/use-engine-jobs"
import { useInferenceTracker, type TrackedInference } from "@/components/jobs/use-inference-tracker"
import { useServingWatch } from "@/components/jobs/use-serving-watch"
import { useSmallRuns } from "@/components/jobs/use-small-runs"
import type { SmallRuns } from "@/lib/inference/small-run"
import { servingTitle } from "@/lib/jobs/serving-watch"
import { keepsDecision, readSaved, shouldNotifySettle, vanishedEngineJobs, writeSaved } from "@/lib/jobs/activity-store"
import { toEngineJobInput, type ReviewSnapshot } from "@/lib/jobs/engine-jobs"
import { registeredReader } from "@/lib/jobs/registered-reader"
import { keepsFinishedTrain } from "@/lib/jobs/settle-train"
import { interruptedOf, isRequestType, trackRequest as runTracked, type TrackSpec } from "@/lib/jobs/request-activity"

type JobInput = {
  id: string
  type: JobType
  status: JobStatus
  title: string
  /** 있으면 종 · 토스트가 상태 글 대신 이 글을 보인다(확인 필요 판의 결정 글). */
  note?: JobNote
  href?: string
  /** true 면 등록 행 없는 판의 작업이라 링크가 없다(줄이 「등록되지 않은 모델의 작업」 을 보인다). */
  unregistered?: true
  /** 엔진이 준 잡 시각(epoch ms). 없으면 받은 때를 쓴다. */
  at?: number
  /** 일이 시작한 때. 없으면 이미 아는 값, 그것도 없으면 처음 본 때. */
  startedAt?: number
  /** true 면 새로고침 · 탭 닫기가 이 일을 끊는다(올리는 중). */
  breaksOnLeave?: boolean
  /** true 면 앱 안 이동이 다음 걸음을 멈춘다(입력 파일 올리기). */
  stopsOnNavigate?: boolean
  /** true 면 끝 알림(토스트) · 읽지 않음 수를 올리지 않는다(화면이 이미 결과를 보이는 걸음). */
  silent?: boolean
}

type BackgroundJobContextValue = {
  jobs: BackgroundJob[]
  unreadCount: number
  /** 엔진 잡 목록을 읽지 못했을 때의 한 줄 까닭. 읽고 있으면 null. */
  engineError: string | null
  /** Create or update a job. Emits a toast only on a running -> settled transition. */
  upsertJob: (input: JobInput) => void
  /** Follows a large inference job in the background, across pages. */
  trackInferenceJob: (job: TrackedInference) => void
  /** 모델 깨우기를 화면이 아니라 여기서 지켜본다: 칩에 「추론 준비 중」 · on 이 되면 끝 알림. 같은 판은 한 번만 건다. */
  watchServing: (w: { versionId: number; modelId: string | number; title: string; startedAt?: number }) => void
  /** 작은 추론 보내기 · 다시 보내기 고리. 화면은 시작하고 구독해 결과를 받아 본다(화면을 떠나도 이어진다). */
  smallRuns: SmallRuns
  /** 긴 요청(등록 · 학습 결과 등록 · 파일 올리기)을 공급자가 쥐고 부른다: 칩에 오르고, 화면을 떠나도 이어지며, 끝나면 끝 알림. 응답은 그대로 돌려준다. */
  trackRequest: <T,>(spec: TrackSpec<T>) => Promise<T>
  /** 이 탭에서 확인 필요 판의 승인 · 거절이 끝났을 때: 같은 줄(prep-<잡 번호>)을 곧바로 결정 상태로 올린다(끝 알림은 한 번 — 다음 엔진 읽기가 같은 상태면 다시 안 뜬다). */
  settleEngineJob: (item: JobListItem, snapshot: ReviewSnapshot) => void
  markAllRead: () => void
  clearJobs: () => void
}

const BackgroundJobContext = createContext<BackgroundJobContextValue | null>(null)

export function BackgroundJobProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [jobs, setJobs] = useState<BackgroundJob[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  // 새로고침 뒤 저장해 둔 활동을 되살린 다음에만 다시 저장한다(빈 목록이 저장본을 덮지 않게).
  const [hydrated, setHydrated] = useState(false)
  // Remembers the last status seen per job so we only react to real transitions.
  const prevStatus = useRef<Map<string, JobStatus>>(new Map())
  // 엔진 잡 목록이 처음 올린 항목. 다른 곳(큰 추론 추적)이 같은 열쇠로 올리면 그쪽 제목 · 링크가 이긴다.
  const engineOwned = useRef<Set<string>>(new Set())
  const jobsRef = useRef<BackgroundJob[]>([])
  // 새로고침이 끊은 요청 몫 줄. 되살린 뒤(토스트 자리가 생긴 다음) 「끊김」 으로 한 번 알린다.
  const cutByReload = useRef<BackgroundJob[]>([])
  useEffect(() => {
    jobsRef.current = jobs
  }, [jobs])

  // 새로고침 뒤: 저장해 둔 활동을 되살린다. 진행 중이던 일은 「진행 중」 으로 알던 것이 되어,
  // 새로고침 사이에 끝났다면 첫 읽기에서 끝 알림이 한 번 나간다. 이 효과가 다른 효과보다 먼저 돌도록 맨 위에 둔다.
  useEffect(() => {
    const saved = readSaved()
    if (saved) {
      for (const job of saved.jobs) {
        if (!prevStatus.current.has(job.id)) prevStatus.current.set(job.id, job.status)
        // 요청 몫 줄(등록 · 올리기)은 엔진이 알려 주지 않는다 — 엔진 몫으로 치면 목록에 없다고 조용히 지워진다.
        if (!isRequestType(job.type)) engineOwned.current.add(job.id)
      }
      cutByReload.current = interruptedOf(saved.jobs)
      setJobs((current) => {
        const have = new Set(current.map((j) => j.id))
        return [...current, ...saved.jobs.filter((j) => !have.has(j.id))]
      })
      setUnreadCount((count) => Math.max(count, saved.unread))
    }
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (hydrated) writeSaved({ jobs, unread: unreadCount })
  }, [hydrated, jobs, unreadCount])

  const put = useCallback(
    (input: JobInput) => {
      const now = Date.now()
      const previous = prevStatus.current.get(input.id)
      const notify = shouldNotifySettle(previous, input.status)

      const { at, startedAt, breaksOnLeave, stopsOnNavigate, silent, ...rest } = input
      const updatedAt = stampOf(at, now)
      setJobs((current) => {
        const old = current.find((job) => job.id === input.id)
        const started = startedAt ?? old?.startedAt ?? (input.status === "running" ? updatedAt : undefined)
        const breaks = breaksOnLeave ?? old?.breaksOnLeave
        const stops = stopsOnNavigate ?? old?.stopsOnNavigate
        const next = current.filter((job) => job.id !== input.id)
        next.unshift({
          ...rest,
          updatedAt,
          ...(started !== undefined ? { startedAt: started } : {}),
          ...(breaks ? { breaksOnLeave: true } : {}),
          ...(stops ? { stopsOnNavigate: true } : {}),
        })
        return next
      })

      if (notify && !silent) {
        setUnreadCount((count) => count + 1)
        const message = jobMessage(input)
        const options = {
          description: input.title,
          ...(input.href ? { action: { label: "결과 보기", onClick: () => router.push(input.href as string) } } : {}),
        }
        // 글 색은 줄이 자기 톤(note)을 가졌으면 그것을 따른다(승인했으나 아직 추론 못 함은 끝남이지만 주의다).
        if (input.note?.tone === "warn") toast.warning(message, options)
        else if (input.status === "completed") toast.success(message, options)
        else if (input.status === "canceled") toast.info(message, options)
        else if (input.status === "needs_review") toast.warning(message, options)
        else toast.error(message, options)
      }

      prevStatus.current.set(input.id, input.status)
    },
    [router],
  )

  const upsertJob = useCallback(
    (input: JobInput) => {
      engineOwned.current.delete(input.id)
      put(input)
    },
    [put],
  )

  // 새로고침 · 탭 닫기가 끊은 요청: 결과를 모르니 끝났다고도 실패라고도 하지 않고 「끊김」 으로 한 번 알린다.
  useEffect(() => {
    if (!hydrated) return
    const cut = cutByReload.current
    cutByReload.current = []
    for (const job of cut) {
      upsertJob({ id: job.id, type: job.type, status: "interrupted", title: job.title, ...(job.href ? { href: job.href } : {}), ...(job.startedAt !== undefined ? { startedAt: job.startedAt } : {}), breaksOnLeave: false, stopsOnNavigate: false })
    }
  }, [hydrated, upsertJob])

  const trackRequest = useCallback(
    <T,>(spec: TrackSpec<T>) => runTracked({ upsert: upsertJob, now: Date.now }, spec),
    [upsertJob],
  )

  // 엔진 잡 목록에서 온 줄. 주기마다 같은 줄이 오므로 바뀐 것만 반영한다 — 순서 · 「방금 전」 이 매번 흔들리지 않게.
  const syncEngineJob = useCallback(
    (input: JobInput) => {
      const existing = jobsRef.current.find((job) => job.id === input.id)
      if (!existing) {
        engineOwned.current.add(input.id)
        put(input)
        return
      }
      if (keepsDecision(existing, input) || keepsFinishedTrain(existing, input)) return
      if (existing.status !== input.status) {
        // 상태가 바뀜(알림 · 토스트는 put 이 한 번만). 다른 곳이 올린 제목 · 링크는 그대로 둔다.
        put(engineOwned.current.has(input.id) ? input : { ...input, title: existing.title, href: existing.href ?? input.href })
        return
      }
      // 링크도 같은 상태에서 바뀔 수 있다 — 등록 목록을 늦게 읽었거나(모름 → 있음 · 없음) 막 등록해 행이 생겼을 때.
      const linkChanged = existing.href !== input.href || !!existing.unregistered !== !!input.unregistered
      if (engineOwned.current.has(input.id) && (existing.title !== input.title || existing.note?.text !== input.note?.text || linkChanged)) {
        // 같은 상태에서 진행 값(대기 순번 · 처리한 줄)이나 줄 글(확인 필요 의심 항목 이름) · 링크만 바뀜: 제목 · 글 · 링크만 고친다.
        setJobs((current) =>
          current.map((job) => {
            if (job.id !== input.id) return job
            const { note: _old, href: _href, unregistered: _unregistered, ...rest } = job
            return {
              ...rest,
              title: input.title,
              ...(input.note ? { note: input.note } : {}),
              ...(input.href ? { href: input.href } : {}),
              ...(input.unregistered ? { unregistered: true as const } : {}),
            }
          }),
        )
      }
    },
    [put],
  )

  const known = useCallback((id: string) => jobsRef.current.some((job) => job.id === id), [])
  const hasActive = useMemo(() => jobs.some((job) => job.status === "running"), [jobs])
  // 엔진이 더 알리지 않는 「진행 중」 일은 목록에서 벗긴다(토스트 · 읽지 않음 수 없음 — 끝 상태를 모른다).
  const reconcileEngine = useCallback((active: JobListItem[] | null, recent: JobListItem[] | null) => {
    const gone = vanishedEngineJobs(jobsRef.current, engineOwned.current, active, recent)
    if (gone.length === 0) return
    const drop = new Set(gone)
    for (const id of gone) {
      prevStatus.current.delete(id)
      engineOwned.current.delete(id)
    }
    setJobs((current) => current.filter((job) => !drop.has(job.id)))
  }, [])
  const { error: engineError } = useEngineJobs(syncEngineJob, known, hasActive, reconcileEngine)

  const settleEngineJob = useCallback(
    (item: JobListItem, snapshot: ReviewSnapshot) => {
      const input = toEngineJobInput(item, true, Date.now(), snapshot, registeredReader.peek())
      if (input) syncEngineJob(input)
    },
    [syncEngineJob],
  )

  const markAllRead = useCallback(() => setUnreadCount(0), [])

  const clearJobs = useCallback(() => {
    setJobs([])
    setUnreadCount(0)
    prevStatus.current.clear()
    engineOwned.current.clear()
  }, [])

  // 큰 추론: 시작하면 여기서 SSE 를 직접 따라가 다른 쪽으로 옮겨도 이어진다.
  const trackInferenceJob = useInferenceTracker(upsertJob)

  // 모델 깨우기: 작은 추론 고리(smallRuns)와 서로 부른다 — 읽은 서빙 상태를 고리에 알리고, 고리가 나가는 중이면 서빙 활동을 끝내지 않는다.
  const smallRef = useRef<SmallRuns | null>(null)
  const { watchServing, poke } = useServingWatch(upsertJob, {
    onState: (versionId, state) => smallRef.current?.notifyServing(versionId, state),
    hold: (versionId) => smallRef.current?.holdOf(versionId) ?? { pending: false, failed: null },
    outcome: (versionId, since) => smallRef.current?.outcomeOf(versionId, since) ?? null,
  })
  const smallRuns = useSmallRuns({
    onWaiting: (run) =>
      watchServing({
        versionId: run.request.versionId,
        modelId: run.request.modelId,
        title: servingTitle(run.request.title, run.request.versionId),
        startedAt: run.request.startedAt,
      }),
    onSettled: (run, seen) => {
      // 받아 볼 화면이 없을 때 큰 추론으로 넘어간 일은 여기서 따라간다(화면이 있으면 화면이 건다).
      if (!seen && run.state.kind === "accepted") {
        const done = run.state.data.done_result_id
        trackInferenceJob({
          jobId: run.state.jobId,
          doneResultId: typeof done === "number" ? done : null,
          modelId: run.request.modelId,
          versionId: run.request.versionId,
          title: run.request.title,
        })
      }
      poke()
    },
  })
  useEffect(() => {
    smallRef.current = smallRuns
  }, [smallRuns])

  const value = useMemo<BackgroundJobContextValue>(
    () => ({ jobs, unreadCount, engineError, upsertJob, trackInferenceJob, watchServing, smallRuns, trackRequest, settleEngineJob, markAllRead, clearJobs }),
    [jobs, unreadCount, engineError, upsertJob, trackInferenceJob, watchServing, smallRuns, trackRequest, settleEngineJob, markAllRead, clearJobs],
  )

  return (
    <BackgroundJobContext.Provider value={value}>
      {children}
      <LeaveGuard />
    </BackgroundJobContext.Provider>
  )
}

export function useBackgroundJobs() {
  const ctx = useContext(BackgroundJobContext)
  if (!ctx) {
    throw new Error("useBackgroundJobs must be used within a BackgroundJobProvider")
  }
  return ctx
}
