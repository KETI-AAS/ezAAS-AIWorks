import { GitBranch } from "lucide-react"
import Link from "next/link"

import type { CatalogLineage } from "@/lib/registry/catalog-types"
import { modelHref } from "@/lib/registry/model-links"

// 학습이 만든 모델 판의 계보 한 줄(0233): 원래 모델 · 학습 데이터셋 · 학습 작업(다시 보기). 학습에서 나오지 않은 판에는 그리지 않는다.
// AI 엔진은 학습 기록을 넣은 사람에게만 열어 준다(남의 것은 없는 작업과 같은 404) — 못 여는 학습에는 링크 대신 그 말을 적는다.
const LINK = "font-medium text-primary underline-offset-4 hover:underline"

/** viewerId: 엔진에 요청하는 사용자 번호(웹 서버 설정). 없으면 어느 학습도 열 수 없다. */
export function LineageLine({ lineage, viewerId }: { lineage: CatalogLineage; viewerId: number | null }) {
  const { base, dataset_name, ai_ready_dataset_id, train_run_id, trained_by } = lineage
  const canOpen = viewerId !== null && trained_by === viewerId
  const dataset = dataset_name ?? (ai_ready_dataset_id === null ? null : `번호 ${ai_ready_dataset_id}`)
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="lineage-line">
      <GitBranch className="size-4 shrink-0 text-primary" />
      <span>학습에서 나온 모델 —</span>
      {base === null ? (
        <span>원래 모델 없이 처음부터 학습</span>
      ) : (
        <span>
          원래 모델{" "}
          {base.model_name ? (
            <Link href={modelHref(base.ai_model_version_id)} className={LINK}>
              {base.model_name}
            </Link>
          ) : null}
          (버전 {base.ai_model_version_id})
        </span>
      )}
      {dataset && <span>· 학습 데이터셋 {dataset}</span>}
      <span>
        · 학습 작업 {train_run_id}{" "}
        {canOpen ? (
          <Link href={`/training/runs/${train_run_id}`} className={LINK}>
            다시 보기
          </Link>
        ) : (
          "(학습한 사람만 열 수 있음)"
        )}
      </span>
    </p>
  )
}
