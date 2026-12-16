import type { Metadata } from "next"
import { revalidatePath } from "next/cache"

import { AdminDashboard } from "@/components/admin/admin-dashboard"
import { NotYet } from "@/components/works/not-yet"
import { dataSource } from "@/lib/data-source"
import type { ReviewDecision, ReviewResult } from "@/lib/data-source/contract"

export const metadata: Metadata = {
  title: "관리 · AI Works",
  description: "AI Capability Registry 관리자 대시보드 및 AAS 관리.",
}

// 실제 출처에 reviewModel 을 붙일 때는 여기서 관리자 권한을 먼저 확인해야 한다. server action 은 누구나 부를 수 있다.
async function review(rowId: string, decision: ReviewDecision): Promise<ReviewResult> {
  "use server"
  const source = await dataSource()
  if (!source.reviewModel) return { ok: false, message: "승인 · 거절을 저장할 곳이 아직 없어요." }
  const result = await source.reviewModel(rowId, decision)
  if (result.ok) revalidatePath("/admin")
  return result
}

export default async function AdminPage() {
  const source = await dataSource()
  const admin = await source.admin()
  if (admin.state !== "ok") return <NotYet />
  return <AdminDashboard {...admin.data} review={source.reviewModel ? review : null} />
}
