"use client"

import { CheckCircle2, Rocket } from "lucide-react"
import Link from "next/link"

import { AasActions } from "@/components/registry/aas-actions"
import { DetailHeader } from "@/components/registry/detail-header"
import { SourceBadge } from "@/components/registry/source-badge"
import { DatasetName } from "@/components/registry/dataset-name"
import { InfoRow } from "@/components/registry/stat-tile"
import { TaskBadge } from "@/components/registry/task-badge"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useInferenceReadiness } from "@/hooks/use-inference-readiness"
import type { AasEnvironment } from "@/lib/aas/aas-types"
import { readinessLabel } from "@/lib/inference/readiness-label"
import { visibilityWord } from "@/lib/register/visibility-word"
import { datasetEntryId } from "@/lib/registry/catalog-ids"
import type { CatalogPairDetail } from "@/lib/registry/catalog-types"
import { deployEntryHref, modelHref, representativeVersionId } from "@/lib/registry/model-links"
import { datasetNameParts } from "@/lib/registry/dataset-name"
import { getTaskThumbnail, type AssetPair } from "@/lib/registry-data"

// 진짜 짝(DB)의 상세. 9월 짝 상세(pair-detail.tsx)의 몸통은 모델 이름 길이로 지어낸 학습 설정 · 혼동 행렬 · 설명문이라 진짜 줄에는 쓰지 않고,
// 머리(DetailHeader 짝 꼴)는 그대로 쓰고 몸통은 DB 에 있는 칸만 보인다. 없는 칸은 「—」 · 「수치 없음」.
export type CatalogPairView = {
  pair: AssetPair
  detail: CatalogPairDetail
  aas: { env: AasEnvironment; versionLabel: string | null } | null
}

const METRIC_NAMES: Record<string, string> = { accuracy: "Accuracy", precision: "Precision", recall: "Recall", f1: "F1", roc_auc: "ROC-AUC", r2: "R²", mae: "MAE", rmse: "RMSE" }

export function CatalogPairDetailView({ view }: { view: CatalogPairView }) {
  const { pair, detail, aas } = view
  const readiness = useInferenceReadiness()
  const real = readiness.readinessOf(pair.model.id)
  const label = readinessLabel({ loaded: readiness.loaded, ready: real.ready, storeStatus: null })
  const model = detail.model
  const dataset = detail.dataset
  const metrics = model ? Object.entries(model.metrics) : []

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 md:px-8 md:py-10">
      <DetailHeader
        layout="pair"
        title={pair.title}
        image={getTaskThumbnail(pair.task)}
        imageAlt={`${pair.title} 미리보기`}
        version={pair.version}
        breadcrumb={{ label: "AI Asset Pair", href: "/pairs" }}
        tags={pair.tags}
        badges={
          <>
            <TaskBadge task={pair.task} />
            <SourceBadge id={pair.id} />
            <Badge variant={label.kind === "ready" ? "default" : "secondary"} className="gap-1" data-testid="inference-badge" data-kind={label.kind} title={label.kind === "not_ready" ? real.reason ?? undefined : undefined}>
              <CheckCircle2 className="size-3.5" />
              {label.text}
            </Badge>
          </>
        }
        pairInfo={{
          dataset: { name: pair.dataset.name, totalSamples: pair.dataset.totalSamples, classCount: pair.dataset.classCount, fileType: pair.dataset.storage.fileType },
          model: { name: pair.model.name, framework: pair.model.framework, version: pair.model.version, task: pair.model.task },
        }}
        primaryAction={label.kind === "ready" ? { label: "추론해 보기", icon: Rocket, href: deployEntryHref(pair.model.id), newTab: true } : undefined}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>짝 정보</CardTitle>
          </CardHeader>
          <CardContent data-testid="pair-info">
            <InfoRow label="짝 번호" value={detail.aas_composition_id} />
            <InfoRow label="AAS 식별자" value={<span className="break-all font-mono text-xs">{detail.aas_identifier ?? "—"}</span>} />
            <InfoRow label="AAS 버전" value={detail.aas_version_label ?? "—"} />
            <InfoRow label="만든 때" value={detail.created_at ? detail.created_at.slice(0, 10) : "—"} />
            <InfoRow label="공개 범위" value={visibilityWord(pair.model.visibility)} />
            <InfoRow label="내려받기 · 즐겨찾기" value="—" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>AAS</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            {aas ? (
              <AasActions
                entityId={pair.id}
                entityKind="model"
                title={pair.title}
                versionMeta={[{ version: aas.versionLabel ?? "—", date: "—", author: "—", changes: "짝에 저장된 AAS" }]}
                env={aas.env}
                editable={false}
              />
            ) : (
              <p className="text-sm text-muted-foreground" data-testid="aas-missing">
                AAS 없음 — 이 짝에는 저장된 AAS 가 없습니다{detail.environment_omitted === "too_large" ? "(용량이 커서 표시하지 않습니다)" : ""}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>모델</CardTitle>
          </CardHeader>
          <CardContent data-testid="pair-model">
            <InfoRow label="이름" value={model ? <Link className="underline" href={modelHref(representativeVersionId(model))}>{model.name}</Link> : detail.model_name} />
            <InfoRow label="프레임워크" value={model?.framework ?? "—"} />
            <InfoRow label="알고리즘" value={<span className="break-all">{model?.algorithm ?? "—"}</span>} />
            <InfoRow label="버전" value={model ? `${model.version_count}개 · 마지막 ${model.latest_version?.version ?? "—"}` : "—"} />
            {metrics.length === 0 ? (
              <InfoRow label="성능" value="수치 없음" />
            ) : (
              metrics.map(([name, value]) => <InfoRow key={name} label={METRIC_NAMES[name] ?? name} value={value.toFixed(3)} />)
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>데이터셋</CardTitle>
          </CardHeader>
          <CardContent data-testid="pair-dataset">
            {/* 짝 단위라 이 짝 모델 판의 제목을 앞에, 저장된 이름은 작게 곁에(0296) */}
            <InfoRow
              label="이름"
              value={
                dataset ? (
                  <Link className="underline" href={`/datasets/${datasetEntryId(dataset.ai_dataset_id)}`}>
                    <DatasetName parts={datasetNameParts(dataset.name, detail.dataset_title)} className="items-end" />
                  </Link>
                ) : (
                  <DatasetName parts={datasetNameParts(detail.dataset_name, detail.dataset_title)} className="items-end" />
                )
              }
            />
            <InfoRow label="버전" value={dataset?.version?.version ?? "—"} />
            <InfoRow label="건수 · 열" value={dataset && dataset.records !== null ? `${dataset.records.toLocaleString("ko-KR")}건 · ${dataset.columns ?? "—"}열` : "—"} />
            <InfoRow label="정답 열" value={dataset?.target ?? "—"} />
            <InfoRow label="라벨" value={dataset && dataset.label_classes.length ? dataset.label_classes.join(", ") : "—"} />
            <InfoRow label="출처" value={<span className="break-all">{dataset?.source ?? "—"}</span>} />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
