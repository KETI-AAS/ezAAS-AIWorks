import type { Dataset } from "@/lib/data-source/contract"
import { datasetSubLines } from "@/lib/works/dataset-name"

/** 데이터셋 이름 아래 작은 글씨(저장된 이름 · 출처). 둘 다 없으면 아무것도 그리지 않는다. */
export function DatasetNameSub({ dataset }: { dataset: Pick<Dataset, "aasName" | "origin"> }) {
  return (
    <>
      {datasetSubLines(dataset).map((line) => (
        <span key={line} className="block min-w-0 break-all text-xs font-normal tracking-normal text-muted-foreground">
          {line}
        </span>
      ))}
    </>
  )
}
