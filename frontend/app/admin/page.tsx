import type { Metadata } from "next"

import { AdminDashboard } from "@/components/admin/admin-dashboard"
import { AdminReviewsProvider } from "@/components/admin/admin-reviews"
import { loadAdminLive } from "@/lib/api/admin-rows"
import { isRegistryEngineLive } from "@/lib/config"

export const metadata: Metadata = {
  title: "Admin — AI Capability Registry",
  description: "AI Capability Registry 관리자 대시보드 및 AAS 관리.",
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
