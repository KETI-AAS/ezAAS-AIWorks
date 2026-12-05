import type { Metadata } from "next"

import { AdminDashboard } from "@/components/admin/admin-dashboard"
import { AdminReviewsProvider } from "@/components/admin/admin-reviews"
import { ADMIN_LIST_LIMIT, type AdminCatalog } from "@/lib/admin/admin-rows"
import { listCatalogDatasets, listCatalogModels, listCatalogPairs, type CatalogResult } from "@/lib/registry/catalog"
import { versionNames } from "@/lib/registry/later-version"
import { listRegistrations } from "@/lib/registry/registrations"

export const metadata: Metadata = {
  title: "관리 — AAS AIWorks",
  description: "AAS AIWorks 관리자 대시보드 및 AAS 관리.",
}

// 요청 때 읽는다: 작업 큐의 「확인 필요」 줄이 모델 이름을 보이려면 등록 서비스의 지금 목록이 필요하다.
export const dynamic = "force-dynamic"

// 못 읽은 목록은 null — 0 건으로 보이지 않는다.
const itemsOf = <T,>(r: CatalogResult<T[]>): T[] | null => (r.kind === "ok" ? r.data : null)

export default async function AdminPage() {
  // 등록 서비스에 못 닿으면 이름만 비운다(줄은 그대로 — 이름 칸에 「이름을 읽지 못함」).
  const [r, models, datasets, pairs] = await Promise.all([
    listRegistrations(ADMIN_LIST_LIMIT),
    listCatalogModels(),
    listCatalogDatasets(),
    listCatalogPairs(),
  ])
  const catalog: AdminCatalog = { models: itemsOf(models), datasets: itemsOf(datasets), pairs: itemsOf(pairs) }
  // 학습으로 생긴 뒤 판의 작업도 그 모델 이름으로 읽힌다(뒤 판 번호는 첫 판 행이 알려 준다).
  const modelNames: Record<number, string> = r.kind === "ok" ? versionNames(r.items) : {}
  // 검토 대기 읽기는 한 곳(Provider) — 「확인 필요」 탭의 칸과 아래 작업 큐가 같이 쓴다.
  return (
    <AdminReviewsProvider>
      <AdminDashboard modelNames={modelNames} catalog={catalog} />
    </AdminReviewsProvider>
  )
}
