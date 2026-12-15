import { GitBranch } from "lucide-react"
import Link from "next/link"
import { Fragment } from "react"

import { trainLineageSegments, trainLineageText, type TrainLineage } from "@/lib/registry/train-lineage"

// 모델 상세의 계보 한 줄(registry 0272). 고른 버전이 학습으로 생긴 것일 때만 페이지(서버)가 값을 넘긴다.
// 글은 lib/registry/train-lineage 한 곳에서 — 여기서는 그리기만.
export function TrainLineageLine({ lineage }: { lineage: TrainLineage }) {
  return (
    <p
      className="flex flex-wrap items-center gap-x-1 gap-y-0.5 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-sm"
      data-testid="train-lineage-line"
      data-train-run-id={lineage.trainRunId}
      data-base-version-id={lineage.base?.versionId ?? ""}
      title={trainLineageText(lineage)}
    >
      <GitBranch className="mr-1 size-4 shrink-0 text-muted-foreground" aria-hidden />
      {trainLineageSegments(lineage).map((seg, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="text-muted-foreground"> · </span>}
          <span>
            {seg.map((p, j) =>
              p.href ? (
                <Link key={j} href={p.href} className="font-medium text-primary underline-offset-4 hover:underline">
                  {p.text}
                </Link>
              ) : (
                <Fragment key={j}>{p.text}</Fragment>
              ),
            )}
          </span>
        </Fragment>
      ))}
    </p>
  )
}
