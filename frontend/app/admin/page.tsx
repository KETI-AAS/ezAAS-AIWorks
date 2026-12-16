import type { Metadata } from "next"

import { AdminDashboard } from "@/components/admin/admin-dashboard"
import { NotYet } from "@/components/works/not-yet"
import { dataSource } from "@/lib/data-source"

export const metadata: Metadata = {
  title: "Admin — AI Capability Registry",
  description: "AI Capability Registry 관리자 대시보드 및 AAS 관리.",
}

export default async function AdminPage() {
  const admin = await (await dataSource()).admin()
  if (admin.state !== "ok") return <NotYet />
  return <AdminDashboard rows={admin.data} />
}
