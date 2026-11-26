import type { Metadata } from "next"

import { AdminDashboard } from "@/components/admin/admin-dashboard"
import { listRegistrations } from "@/lib/registry/registrations"

export const metadata: Metadata = {
  title: "관리 — AAS AIWorks",
  description: "AAS AIWorks 관리자 대시보드 및 AAS 관리.",
}

// 요청 때 읽는다: 작업 큐의 「확인 필요」 줄이 모델 이름을 보이려면 등록 서비스의 지금 목록이 필요하다.
export const dynamic = "force-dynamic"

export default async function AdminPage() {
  // 등록 서비스에 못 닿으면 이름만 비운다(줄은 그대로 — 이름 칸에 「이름을 읽지 못함」).
  const r = await listRegistrations()
  const modelNames: Record<number, string> = r.kind === "ok" ? Object.fromEntries(r.items.map((m) => [m.ai_model_version_id, m.name])) : {}
  return <AdminDashboard modelNames={modelNames} />
}
