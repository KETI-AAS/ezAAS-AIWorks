import Link from "next/link"
import { GraduationCap, Upload } from "lucide-react"

import { originDetailText, originLineText, originSentence, ORIGIN_LABEL } from "@/lib/registry/dataset-origin"
import type { DatasetOrigin } from "@/lib/registry-data"
import { cn } from "@/lib/utils"

// 데이터셋 줄의 출처 한 줄(0297 · a8 12-10): 학습 데이터는 눈에 띄게 「학습 데이터 (Trained) · 학습 N · 모델 이름」,
// 올린 데이터는 작고 옅게 「올린 데이터 (Uploaded)」. 모든 줄에 단다(같은 이름인지는 셈하지 않는다). 글은 lib/registry/dataset-origin 한 곳에서.
// 한 줄 자리라 truncate · min-w-0 으로 자르고 title 로 전체를 보인다(오류 패턴 3). 출처가 없으면(예시 데이터 · 옛 서비스) 그리지 않는다.
export function DatasetOriginTag({ origin, className }: { origin?: DatasetOrigin; className?: string }) {
  if (!origin) return null
  const line = originLineText(origin)
  if (origin.kind === "uploaded") {
    return (
      <span
        className={cn("inline-flex min-w-0 max-w-full items-center gap-1 text-[11px] text-muted-foreground/80", className)}
        title={line}
        data-testid="dataset-origin"
        data-origin="uploaded"
      >
        <Upload className="size-3 shrink-0" aria-hidden />
        <span className="truncate">{ORIGIN_LABEL.uploaded}</span>
      </span>
    )
  }
  return (
    <span
      className={cn(
        "inline-flex min-w-0 max-w-full items-center gap-1 rounded-md border border-chart-4/40 bg-chart-4/10 px-1.5 py-0.5 text-xs font-medium text-foreground",
        className,
      )}
      title={line}
      data-testid="dataset-origin"
      data-origin="trained"
    >
      <GraduationCap className="size-3.5 shrink-0 text-chart-4" aria-hidden />
      <span className="shrink-0">{ORIGIN_LABEL.trained}</span>
      <span className="min-w-0 truncate font-normal text-muted-foreground">· {originDetailText(origin)}</span>
    </span>
  )
}

/** 데이터셋 상세의 「출처」 칸: 설명 한 줄 + 학습 결과 모델 바로가기 + 원본 데이터셋 바로가기(있을 때만). */
export function DatasetOriginInfo({ origin }: { origin?: DatasetOrigin }) {
  if (!origin) return null
  return (
    <span className="flex min-w-0 flex-col items-end gap-1 text-right" data-testid="dataset-origin-info">
      <DatasetOriginTag origin={origin} />
      <span className="text-xs text-muted-foreground">{originSentence(origin)}</span>
      {origin.kind === "trained" && (
        <span className="flex flex-wrap justify-end gap-x-3 gap-y-1 text-xs">
          {origin.runs.map((r) =>
            r.modelEntryId && r.modelName ? (
              <Link key={`${r.runId}-${r.modelEntryId}`} href={`/models/${r.modelEntryId}`} className="text-primary hover:underline">
                학습 {r.runId} 모델 · {r.modelName}
              </Link>
            ) : null,
          )}
          {origin.sourceDatasetId && (
            <Link href={`/datasets/${origin.sourceDatasetId}`} className="text-primary hover:underline">
              원본 데이터셋 보기
            </Link>
          )}
        </span>
      )}
    </span>
  )
}
