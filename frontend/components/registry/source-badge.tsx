import { Badge } from "@/components/ui/badge"
import { isCatalogId } from "@/lib/registry/catalog-ids"

// 줄의 출처 표시: 예시(개발 시드) 줄에만 「예시」(data-testid sample-badge — 예시 표시 시험이 센다). 등록한 실제 줄에는 배지를 달지 않는다.
export function SourceBadge({ id, className }: { id: string; className?: string }) {
  return isCatalogId(id) ? null : (
    <Badge variant="outline" className={className} data-testid="sample-badge">
      예시
    </Badge>
  )
}
