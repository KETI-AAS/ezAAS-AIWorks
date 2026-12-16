"use client"

import { createContext, useContext, type ReactNode } from "react"

import { ReviewPanel } from "@/components/admin/review-panel"
import { useBackgroundJobs } from "@/components/deploy-engine/jobs/background-job-provider"
import { useReviewQueue } from "@/hooks/use-review-queue"

// 「확인 필요」 읽기 · 결정은 한 곳에서 하고, 맨 위 띠(AdminReviewPanel)와 아래 작업 큐(표의 줄 상태)가 같이 쓴다.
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
