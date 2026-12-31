"use client"

import Image from "next/image"
import Link from "next/link"
import { useMemo, useState } from "react"
import {
  AlertTriangle,
  Boxes,
  Clock,
  Database,
  Eye,
  Link2,
  Plus,
  Search,
} from "lucide-react"

import { PageContainer, PageHeader } from "@/components/layout/page"
import { AdminReviewPanel } from "@/components/admin/admin-reviews"
import { JobQueue } from "@/components/admin/job-queue"
import { StorageBrowser } from "@/components/registry-engine/storage/storage-browser"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getTaskThumbnail, type TaskType } from "@/lib/registry-data"
import { StatusTag } from "@/components/works/primitives"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/components/states"

export type AasType = "AI Dataset" | "AI Model" | "AI Asset Pair"
export type AasStatus = "Approved" | "Pending" | "Validation Failed"

export interface AasRow {
  id: string
  name: string
  type: AasType
  task: TaskType
  version: string
  author: string
  registeredAt: string
  status: AasStatus
  /** 라이브(DB) 줄: 상세 화면 주소. 있으면 보기 단추가 그리로 간다. */
  href?: string
}

/** 라이브(DB 연결) 관리 화면 자료. 페이지(서버)가 RegistryEngine 에서 읽어 넘긴다. */
export type AdminLive = {
  rows: AasRow[]
  counts: { datasets: number; models: number; pairs: number }
  error?: string
  modelNames: Record<number, string>
}

const typeBadgeVariant: Record<AasType, string> = {
  "AI Dataset": "bg-chart-2/10 text-chart-2",
  "AI Model": "bg-primary/10 text-primary",
  "AI Asset Pair": "bg-chart-4/15 text-chart-4",
}

// 화면에 보이는 이름(값은 등록 데이터 그대로 둔다)
const typeLabel: Record<AasType, string> = { "AI Dataset": "데이터셋", "AI Model": "모델", "AI Asset Pair": "학습 조합" }

function StatusBadge({ status }: { status: AasStatus }) {
  if (status === "Approved") return <StatusTag tone="success">승인 완료</StatusTag>
  if (status === "Pending") return <StatusTag tone="warning">검토 대기</StatusTag>
  return <StatusTag tone="danger">검증 실패</StatusTag>
}

function SummaryCard({
  icon: Icon,
  title,
  count,
  description,
  accent,
}: {
  icon: typeof Database
  title: string
  count: number
  description: string
  accent?: "warning" | "danger"
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-muted-foreground">{title}</span>
        <span
          className={cn(
            "flex size-9 items-center justify-center rounded-lg",
            accent === "warning"
              ? "bg-warning/12 text-warning-strong"
              : accent === "danger"
                ? "bg-destructive/10 text-destructive"
                : "bg-primary/10 text-primary",
          )}
        >
          <Icon className="size-4.5" />
        </span>
      </div>
      <span className="text-3xl font-semibold tabular-nums tracking-tight">{count}</span>
      <span className="text-xs leading-relaxed text-muted-foreground">{description}</span>
    </div>
  )
}

const typeTabs: { label: string; value: AasType | "All" }[] = [
  { label: "전체", value: "All" },
  { label: "데이터셋", value: "AI Dataset" },
  { label: "모델", value: "AI Model" },
  { label: "학습 조합", value: "AI Asset Pair" },
]

export function AdminDashboard({ live }: { live: AdminLive }) {
  const { rows, counts } = live
  const [tab, setTab] = useState<AasType | "All">("All")
  const [query, setQuery] = useState("")

  const filtered = useMemo(() => {
    return rows.filter((row) => {
      const matchesTab = tab === "All" || row.type === tab
      const matchesQuery =
        !query.trim() ||
        row.name.toLowerCase().includes(query.trim().toLowerCase()) ||
        row.author.toLowerCase().includes(query.trim().toLowerCase())
      return matchesTab && matchesQuery
    })
  }, [rows, tab, query])

  const pending = rows.filter((r) => r.status === "Pending").length
  const failed = rows.filter((r) => r.status === "Validation Failed").length

  return (
    <>
      <PageHeader
        eyebrow="ADMIN"
        title="관리"
        description="등록된 자산 현황과 추론 준비 검사 결과, 학습 · 추론 작업 대기열을 한곳에서 봅니다."
      />
      <PageContainer className="gap-0">

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <SummaryCard
          icon={Database}
          title="데이터셋"
          count={counts.datasets}
          description="등록된 데이터셋 AAS"
        />
        <SummaryCard
          icon={Boxes}
          title="모델"
          count={counts.models}
          description="등록된 모델 AAS"
        />
        <SummaryCard
          icon={Link2}
          title="학습 조합"
          count={counts.pairs}
          description="데이터셋-모델 연계 자산"
        />
        <SummaryCard
          icon={Clock}
          title="검토 대기"
          count={pending}
          description="추론 준비가 끝나지 않은 항목"
          accent="warning"
        />
        <SummaryCard
          icon={AlertTriangle}
          title="검증 실패"
          count={failed}
          description="추론 준비에 실패한 항목"
          accent="danger"
        />
      </div>

      {live.error && (
        <Alert variant="destructive" className="mt-6">
          <AlertTriangle />
          <AlertTitle>DB 목록을 읽지 못했습니다</AlertTitle>
          <AlertDescription>{live.error}</AlertDescription>
        </Alert>
      )}

      {/* 확인 필요 판(AI 엔진 올리기 검사) — 없으면 아무것도 그리지 않는다 */}
      <div className="mt-6">
        <AdminReviewPanel modelNames={live.modelNames} />
      </div>

      {/* AAS Management */}
      <section className="mt-10 rounded-xl bg-card ring-1 ring-foreground/10">
        <div className="flex flex-col gap-4 border-b border-border p-5 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-lg font-semibold tracking-tight">AAS 관리</h2>
            <p className="text-sm text-muted-foreground">
              등록된 모든 AAS를 검토하고 관리합니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative flex-1 md:w-64 md:flex-none">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="이름 또는 작성자 검색"
                className="pl-9"
                aria-label="AAS 검색"
              />
            </div>
            <Link href="/register" className={buttonVariants()}>
              <Plus data-icon="inline-start" />
              AAS 등록
            </Link>
          </div>
        </div>

        {/* Filter tabs */}
        <div className="px-5 pt-4">
          <Tabs value={tab} onValueChange={(v) => v && setTab(v as AasType | "All")}>
            <TabsList>
              {typeTabs.map((t) => (
                <TabsTrigger key={t.value} value={t.value}>
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>

        {/* Table */}
        <div className="overflow-x-auto p-5">
          <Table className="w-full border-collapse text-sm">
            <TableHeader>
              <TableRow className="border-b border-border text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <TableHead className="px-3 py-2.5 font-medium whitespace-normal">이름</TableHead>
                <TableHead className="px-3 py-2.5 font-medium whitespace-normal">종류</TableHead>
                <TableHead className="px-3 py-2.5 font-medium whitespace-normal">버전</TableHead>
                <TableHead className="px-3 py-2.5 font-medium whitespace-normal">작성자</TableHead>
                <TableHead className="px-3 py-2.5 font-medium whitespace-normal">등록일</TableHead>
                <TableHead className="px-3 py-2.5 font-medium whitespace-normal">상태</TableHead>
                <TableHead className="px-3 py-2.5 text-right font-medium whitespace-normal">작업</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow
                  key={row.id}
                  className="border-b border-border/60 transition-colors last:border-0 hover:bg-muted/40"
                >
                  <TableCell className="px-3 py-3 whitespace-normal">
                    <div className="flex items-center gap-3">
                      <span className="relative size-10 shrink-0 overflow-hidden rounded-lg bg-muted ring-1 ring-foreground/10">
                        <Image
                          src={getTaskThumbnail(row.task) || "/placeholder.svg"}
                          alt=""
                          fill
                          sizes="40px"
                          className="object-cover"
                        />
                      </span>
                      <span className="font-medium text-foreground">{row.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="px-3 py-3 whitespace-normal">
                    <Badge className={cn("font-normal", typeBadgeVariant[row.type])}>
                      {typeLabel[row.type]}
                    </Badge>
                  </TableCell>
                  <TableCell className="px-3 py-3 font-mono text-muted-foreground whitespace-normal">{row.version}</TableCell>
                  <TableCell className="px-3 py-3 text-muted-foreground whitespace-normal">{row.author}</TableCell>
                  <TableCell className="px-3 py-3 tabular-nums text-muted-foreground whitespace-normal">
                    {row.registeredAt}
                  </TableCell>
                  <TableCell className="px-3 py-3 whitespace-normal">
                    <StatusBadge status={row.status} />
                  </TableCell>
                  <TableCell className="px-3 py-3 whitespace-normal">
                    <div className="flex items-center justify-end gap-1">
                      {row.href && (
                        <Link href={row.href} className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="보기">
                          <Eye data-icon="inline-start" />
                        </Link>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {filtered.length === 0 && (
            <EmptyState
              className="m-4 border-0"
              title={rows.length === 0 ? "등록된 AAS 가 없습니다" : "검색 결과가 없습니다"}
              description={rows.length === 0 ? "AI 자산 등록에서 모델을 등록하면 여기에 표시됩니다." : "다른 검색어나 필터를 시도해 보세요."}
            />
          )}
        </div>
      </section>

      {/* AI 엔진 작업 큐(추론 · 학습 · 올리기 검사)와 저장소 */}
      <section className="mt-10">
        <JobQueue />
      </section>
      <StorageBrowser />
      </PageContainer>
    </>
  )
}
