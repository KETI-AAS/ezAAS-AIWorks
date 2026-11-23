import { Badge } from "@/components/ui/badge"
import { isCatalogId } from "@/lib/registry/catalog-ids"

// 줄의 출처 표시: 진짜(DB) 줄은 「DB」, 견본(개발 시드) 줄은 「견본」(data-testid sample-badge — 견본 표시 시험이 센다).
export function SourceBadge({ id, className }: { id: string; className?: string }) {
  return isCatalogId(id) ? (
    <Badge variant="outline" className={className} data-testid="db-badge">
      DB
    </Badge>
  ) : (
    <Badge variant="outline" className={className} data-testid="sample-badge">
      견본
    </Badge>
  )
}
