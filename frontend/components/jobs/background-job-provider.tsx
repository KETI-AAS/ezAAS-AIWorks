"use client"

import {
  createContext,
  useCallback,
  useContext,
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
} from "@/lib/background-jobs"
import { useInferenceTracker, type TrackedInference } from "@/components/jobs/use-inference-tracker"

type JobInput = {
  id: string
  type: JobType
  status: JobStatus
  title: string
  href?: string
}

type BackgroundJobContextValue = {
  jobs: BackgroundJob[]
  unreadCount: number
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

  const upsertJob = useCallback((input: JobInput) => {
    const now = Date.now()
    const previous = prevStatus.current.get(input.id)
    const settledNow = previous === "running" && input.status !== "running"

    setJobs((current) => {
      const next = current.filter((job) => job.id !== input.id)
      next.unshift({ ...input, updatedAt: now })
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

  const markAllRead = useCallback(() => setUnreadCount(0), [])

  const clearJobs = useCallback(() => {
    setJobs([])
    setUnreadCount(0)
    prevStatus.current.clear()
  }, [])

  // 큰 추론: 시작하면 여기서 SSE 를 직접 따라가 다른 쪽으로 옮겨도 이어진다.
  const trackInferenceJob = useInferenceTracker(upsertJob)

  const value = useMemo<BackgroundJobContextValue>(
    () => ({ jobs, unreadCount, upsertJob, trackInferenceJob, markAllRead, clearJobs }),
    [jobs, unreadCount, upsertJob, trackInferenceJob, markAllRead, clearJobs],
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
