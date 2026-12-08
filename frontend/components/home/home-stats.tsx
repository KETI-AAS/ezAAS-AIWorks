import { Boxes, Cpu, Database } from "lucide-react"

import type { CatalogCounts } from "@/lib/registry/catalog-types"

// 홈 숫자 타일 — 등록 DB 의 실제 줄 수만(GET /catalog/counts). 셀 칸이 없는 9월 타일(내려받기 가능 · 제공 기관)은 두지 않는다.
const TILES = [
  { key: "datasets", label: "AI 데이터셋", icon: Database },
  { key: "models", label: "AI 모델", icon: Cpu },
  { key: "pairs", label: "AI 페어", icon: Boxes },
] as const

export function HomeStats({ counts }: { counts: CatalogCounts }) {
  return (
    <div className="grid w-full grid-cols-3 gap-3 pt-4" data-testid="home-stats">
      {TILES.map(({ key, label, icon: Icon }) => (
        <div
          key={key}
          data-testid={`home-stat-${key}`}
          className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-card px-2 py-4 ring-1 ring-foreground/5 sm:p-5"
        >
          <Icon className="size-5 text-primary" />
          <span className="text-2xl font-semibold tabular-nums md:text-3xl" data-testid="home-stat-value">
            {counts[key].toLocaleString("ko-KR")}
          </span>
          <span className="whitespace-nowrap text-sm text-muted-foreground">{label}</span>
        </div>
      ))}
    </div>
  )
}
