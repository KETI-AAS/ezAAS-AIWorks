"use client"

import { AlertTriangle, Boxes, Clock, Database, Link2, ShieldCheck } from "lucide-react"
import { useMemo } from "react"

import { AasTable } from "@/components/admin/aas-table"
import { AdminReviewPanel, useAdminReviews } from "@/components/admin/admin-reviews"
import { JobQueue } from "@/components/admin/job-queue"
import { useAdminVersions } from "@/hooks/use-admin-versions"
import { buildRows, countText, failedCount, modelRowsOf, UNREAD_CATALOG, type AdminCatalog } from "@/lib/admin/admin-rows"
import { cn } from "@/lib/utils"

// 숫자 카드 다섯과 AAS 표는 실제 줄만 쓴다(0191): 목록은 등록 서비스(서버가 읽어 catalog 로 준다), 상태는 엔진의 모델 판 GET.
// 예시 자료는 여기 넣지 않는다. 눌러도 아무 일 없는 필터 · 편집 · 삭제는 SHOW_INACTIVE_ACTIONS 가 켜질 때까지 숨긴다(aas-table).

function SummaryCard({
  testId,
  icon: Icon,
  title,
  count,
  description,
  accent,
}: {
  testId: string
  icon: typeof Database
  title: string
  count: string
  description: string
  accent?: "warning" | "danger"
}) {
  return (
    <div data-testid={testId} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-muted-foreground">{title}</span>
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-lg",
            accent === "warning"
              ? "bg-warning/18 text-warning-foreground dark:text-warning"
              : accent === "danger"
                ? "bg-destructive/10 text-destructive"
                : "bg-primary/10 text-primary",
          )}
        >
          <Icon className="size-4.5" />
        </span>
      </div>
      <span data-testid="tile-count" className="text-3xl font-semibold tabular-nums tracking-tight">
        {count}
      </span>
      <span className="text-xs leading-relaxed text-muted-foreground">{description}</span>
    </div>
  )
}

export function AdminDashboard({ modelNames = {}, catalog = UNREAD_CATALOG }: { modelNames?: Record<number, string>; catalog?: AdminCatalog }) {
  const reviews = useAdminReviews()
  const rows = useMemo(() => buildRows(catalog), [catalog])
  const modelIds = useMemo(() => modelRowsOf(rows).map((r) => r.id), [rows])
  const { reads, reread } = useAdminVersions(modelIds, reviews.versions)
  const failed = failedCount(rows, reads, catalog.models !== null)
  const pending = reviews.loaded && !reviews.problem ? String(reviews.pending.length) : "—"
  const partial = catalog.models === null || catalog.datasets === null || catalog.pairs === null

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8 md:py-10">
      {/* 확인 필요 — 관리 화면 첫 블록: 승인 기다리는 판이 있으면 노랑 띠 · 없으면 한 줄로 접힘 */}
      <AdminReviewPanel modelNames={modelNames} />

      {/* Header */}
      <div className="flex flex-col gap-1.5 pb-8">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <ShieldCheck className="size-4.5" />
          </span>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">관리</h1>
        </div>
        <p className="text-muted-foreground text-pretty">
          AAS AIWorks 관리
        </p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <SummaryCard testId="tile-datasets" icon={Database} title="AI 데이터셋" count={countText(catalog.datasets)} description="등록된 데이터셋 AAS" />
        <SummaryCard testId="tile-models" icon={Boxes} title="AI 모델" count={countText(catalog.models)} description="등록된 모델 AAS" />
        <SummaryCard testId="tile-pairs" icon={Link2} title="AI 짝" count={countText(catalog.pairs)} description="데이터셋-모델 연계 자산" />
        <SummaryCard testId="tile-pending" icon={Clock} title="검토 대기" count={pending} description="검토가 필요한 항목" accent="warning" />
        <SummaryCard
          testId="tile-failed"
          icon={AlertTriangle}
          title="검증 실패"
          count={failed === null ? "—" : String(failed)}
          description="검증에 실패한 항목"
          accent="danger"
        />
      </div>

      {/* AAS Management */}
      <AasTable
        rows={rows}
        reads={reads}
        partial={partial}
        pending={reviews.pending}
        modelNames={modelNames}
        approve={reviews.approve}
        reread={reread}
      />

      <JobQueue />
    </div>
  )
}
