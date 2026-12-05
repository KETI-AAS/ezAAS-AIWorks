"use client"

import { createContext, useContext, type ReactNode } from "react"

import { ReviewPanel } from "@/components/admin/review-panel"
import { useBackgroundJobs } from "@/components/jobs/background-job-provider"
import { useReviewQueue } from "@/hooks/use-review-queue"

// 검토 대기 읽기 · 결정은 한 곳에서 하고, AAS 표 「확인 필요」 탭의 칸(AdminReviewPanel)과 작업 큐(표의 줄 상태)가 같이 쓴다.
export type ReviewQueue = ReturnType<typeof useReviewQueue>
const Reviews = createContext<ReviewQueue | null>(null)

export function AdminReviewsProvider({ children }: { children: ReactNode }) {
  const { settleEngineJob } = useBackgroundJobs()
  const reviews = useReviewQueue(settleEngineJob)
  return <Reviews.Provider value={reviews}>{children}</Reviews.Provider>
}

export function useAdminReviews(): ReviewQueue {
  const v = useContext(Reviews)
  if (!v) throw new Error("useAdminReviews must be used within an AdminReviewsProvider")
  return v
}

export function AdminReviewPanel({ modelNames = {} }: { modelNames?: Record<number, string> }) {
  const reviews = useAdminReviews()
  return <ReviewPanel pending={reviews.pending} loaded={reviews.loaded} names={modelNames} decide={reviews} />
}
