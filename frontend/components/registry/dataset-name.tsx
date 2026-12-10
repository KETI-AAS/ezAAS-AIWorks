import { cn } from "@/lib/utils"
import type { DatasetNameParts } from "@/lib/registry/dataset-name"

// 데이터셋 이름 한 덩이(0296 · 사람 12-10 「2단계 제목 우선 · urn 은 작은 글자로 곁에」). 글은 lib/registry/dataset-name 의 datasetNameParts 한 곳에서.
// main 은 둘레 글꼴 그대로, sub(저장된 이름 · urn)는 작은 회색 글로 다음 줄에. 긴 urn 이 칸을 밀지 않게 min-w-0 · break-all(오류 패턴 3) —
// 한 줄 카드처럼 줄이 늘면 안 되는 자리는 subClassName="truncate" 로 자르고 title 로 전체를 보인다.
// prefix: main 앞에 붙는 글(「학습 데이터 · 」 등).
export function DatasetName({
  parts,
  prefix = "",
  className,
  mainClassName,
  subClassName,
}: {
  parts: DatasetNameParts
  prefix?: string
  className?: string
  mainClassName?: string
  subClassName?: string
}) {
  if (!parts.sub) return <span className={cn(className, mainClassName)}>{prefix}{parts.main}</span>
  return (
    <span className={cn("inline-flex min-w-0 flex-col", className)} data-testid="dataset-name">
      <span className={cn("min-w-0", mainClassName)}>{prefix}{parts.main}</span>
      <span
        className={cn("min-w-0 break-all text-xs font-normal text-muted-foreground", subClassName)}
        title={parts.sub}
        data-testid="dataset-name-sub"
      >
        {parts.sub}
      </span>
    </span>
  )
}
