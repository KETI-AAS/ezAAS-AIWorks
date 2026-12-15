import type { Metadata } from "next"

import { AdminDashboard } from "@/components/admin/admin-dashboard"
import { AdminReviewsProvider } from "@/components/admin/admin-reviews"
import { loadAdminLive } from "@/lib/api/admin-rows"
import { isRegistryEngineLive } from "@/lib/config"

export const metadata: Metadata = {
  title: "관리",
  description: "등록 자산 현황 · 추론 준비 검사 · 작업 대기열을 관리합니다.",
}

// 라이브(capability-discovery 연결)면 요청 때 DB 를 읽는다.
export const dynamic = "force-dynamic"

export default async function AdminPage() {
  if (!isRegistryEngineLive()) return <AdminDashboard />
  const live = await loadAdminLive()
  // 「확인 필요」 읽기는 한 곳(Provider) — 위 띠와 아래 작업 큐가 같이 쓴다.
  return (
    <AdminReviewsProvider>
      <AdminDashboard live={live} />
    </AdminReviewsProvider>
  )
}
