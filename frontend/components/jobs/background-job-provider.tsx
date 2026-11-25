"use client"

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
  type JobStatus,
  type JobType,
  describeJob,
  stampOf,
} from "@/lib/background-jobs"
import { useEngineJobs } from "@/components/jobs/use-engine-jobs"
import { useInferenceTracker, type TrackedInference } from "@/components/jobs/use-inference-tracker"

type JobInput = {
  id: string
  type: JobType
  status: JobStatus
  title: string
  href?: string
  /** 엔진이 준 잡 시각(epoch ms). 없으면 받은 때를 쓴다. */
  at?: number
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
  markAllRead: () => void
  clearJobs: () => void
}

const BackgroundJobContext = createContext<BackgroundJobContextValue | null>(null)

export function BackgroundJobProvider({ children }: { children: React.ReactNode }) {
  const [jobs, setJobs] = useState<BackgroundJob[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  // Remembers the last status seen per job so we only react to real transitions.
  const prevStatus = useRef<Map<string, JobStatus>>(new Map())
  // 엔진 잡 목록이 처음 올린 항목. 다른 곳(큰 추론 추적)이 같은 열쇠로 올리면 그쪽 제목 · 링크가 이긴다.
  const engineOwned = useRef<Set<string>>(new Set())
  const jobsRef = useRef<BackgroundJob[]>([])
  useEffect(() => {
    jobsRef.current = jobs
  }, [jobs])

  const put = useCallback((input: JobInput) => {
    const now = Date.now()
    const previous = prevStatus.current.get(input.id)
    const settledNow = previous === "running" && input.status !== "running"

    const { at, ...rest } = input
    setJobs((current) => {
      const next = current.filter((job) => job.id !== input.id)
      next.unshift({ ...rest, updatedAt: stampOf(at, now) })
      return next
    })

    if (settledNow) {
      setUnreadCount((count) => count + 1)
      const message = describeJob(input)
      if (input.status === "completed") toast.success(message)
      else if (input.status === "canceled") toast.info(message)
      else toast.error(message)
    }

    prevStatus.current.set(input.id, input.status)
  }, [])

  const upsertJob = useCallback(
    (input: JobInput) => {
      engineOwned.current.delete(input.id)
      put(input)
    },
    [put],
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
      if (existing.status !== input.status) {
        // 상태가 바뀜(알림 · 토스트는 put 이 한 번만). 다른 곳이 올린 제목 · 링크는 그대로 둔다.
        put(engineOwned.current.has(input.id) ? input : { ...input, title: existing.title, href: existing.href ?? input.href })
        return
      }
      if (engineOwned.current.has(input.id) && existing.title !== input.title) {
        // 같은 상태에서 진행 값(대기 순번 · 처리한 줄)만 바뀜: 제목만 고친다.
        setJobs((current) => current.map((job) => (job.id === input.id ? { ...job, title: input.title } : job)))
      }
    },
    [put],
  )

  const known = useCallback((id: string) => jobsRef.current.some((job) => job.id === id), [])
  const { error: engineError } = useEngineJobs(syncEngineJob, known)

  const markAllRead = useCallback(() => setUnreadCount(0), [])

  const clearJobs = useCallback(() => {
    setJobs([])
    setUnreadCount(0)
    prevStatus.current.clear()
    engineOwned.current.clear()
  }, [])

  // 큰 추론: 시작하면 여기서 SSE 를 직접 따라가 다른 쪽으로 옮겨도 이어진다.
  const trackInferenceJob = useInferenceTracker(upsertJob)

  const value = useMemo<BackgroundJobContextValue>(
    () => ({ jobs, unreadCount, engineError, upsertJob, trackInferenceJob, markAllRead, clearJobs }),
    [jobs, unreadCount, engineError, upsertJob, trackInferenceJob, markAllRead, clearJobs],
  )

  return (
    <BackgroundJobContext.Provider value={value}>{children}</BackgroundJobContext.Provider>
  )
}

export function useBackgroundJobs() {
  const ctx = useContext(BackgroundJobContext)
  if (!ctx) {
    throw new Error("useBackgroundJobs must be used within a BackgroundJobProvider")
  }
  return ctx
}
