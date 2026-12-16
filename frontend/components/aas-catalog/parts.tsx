import { AlertCircle } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import type { AasCatalog } from "@/lib/aas-catalog/types"

// AAS 카탈로그 · 관계 보기가 같이 쓰는 작은 부품.

/** 읽지 못한 서비스가 있으면 알린다. 둘 다 설정이 없으면(예시 모드) 한 번만 알린다. */
export function SourceAlerts({ sources }: { sources: AasCatalog["sources"] }) {
  const { registry, dataset } = sources
  if (registry.kind === "off" && dataset.kind === "off") {
    return (
      <Alert>
        <AlertCircle />
        <AlertTitle>서비스에 연결되어 있지 않습니다</AlertTitle>
        <AlertDescription>
          RegistryEngine · DatasetEngine 주소가 설정되지 않아 보여 줄 AAS 가 없습니다. 저장소 루트 .env 를 확인해
          주세요.
        </AlertDescription>
      </Alert>
    )
  }
  const notes = [
    registry.kind === "error" ? `등록 모델 · 학습 조합: ${registry.message}` : null,
    registry.kind === "off" ? "등록 모델 · 학습 조합: RegistryEngine 주소가 설정되지 않았습니다." : null,
    dataset.kind === "error" ? `데이터셋 AAS: ${dataset.message}` : null,
    dataset.kind === "off" ? "데이터셋 AAS: DatasetEngine 주소가 설정되지 않았습니다." : null,
  ].filter(Boolean)
  if (notes.length === 0) return null
  return (
    <Alert variant="destructive">
      <AlertCircle />
      <AlertTitle>일부를 읽지 못했습니다</AlertTitle>
      <AlertDescription>
        <ul className="list-disc pl-4">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        읽은 것만 보여 드립니다.
      </AlertDescription>
    </Alert>
  )
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString("ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function formatBytes(n: number | null): string {
  if (n === null) return "—"
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}
