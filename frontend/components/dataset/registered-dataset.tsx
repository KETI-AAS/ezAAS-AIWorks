"use client"

// 등록된 데이터셋(regd-…) 상세의 개요 · 출처 탭(0234). 줄은 lib/registry/dataset-facts 가 만든다 — 값이 없는 줄은 오지 않는다.
import { Building2, Database, HardDrive, ScrollText, Tags } from "lucide-react"

import { AnnotationFileRow } from "@/components/dataset/annotation-file"
import { DatasetSummaryBlock } from "@/components/register/step2/dataset-summary-block"
import { RegisteredCard } from "@/components/registry/detail-values"
import { DistributionChart } from "@/components/registry/distribution-chart"
import { InfoRow, StatTile } from "@/components/registry/stat-tile"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useLongList } from "@/components/ui/long-list"
import { Separator } from "@/components/ui/separator"
import { hasExtras, type DatasetSummary } from "@/lib/register/dataset-summary"
import { SOURCE_WORDS } from "@/lib/register/field-names"
import type { Visibility } from "@/lib/register/model-card"
import type { CatalogDatasetDetail } from "@/lib/registry/catalog-types"
import { basicFacts, datasetTiles, sourceGroups, storageFacts, type Fact } from "@/lib/registry/dataset-facts"

function Facts({ title, icon: Icon, facts, children }: { title: string; icon: typeof Database; facts: Fact[]; children?: React.ReactNode }) {
  const { shown, toggle } = useLongList(facts)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className="size-4 text-primary" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col">
        {shown.map((f) => (
          <InfoRow key={f.label} label={f.label} value={<span className="[overflow-wrap:anywhere]">{f.value}</span>} />
        ))}
        {toggle}
        {children}
      </CardContent>
    </Card>
  )
}

/** 올린 파일의 타깃 열을 센 분포. */
function LabelCounts({ labels }: { labels: NonNullable<DatasetSummary["labels"]> }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Tags className="size-4 text-primary" />
          라벨별 분포 (Label)
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3" data-testid="label-counts">
        <DistributionChart data={labels.counts} collapsibleLegend collapsedLegendRows={5} collapsedLegendHeight={200} />
        <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
          타깃 열 {labels.column} · {SOURCE_WORDS.datasetFile} 센 줄 수
        </p>
      </CardContent>
    </Card>
  )
}

function Labels({ names }: { names: string[] }) {
  const { shown, toggle } = useLongList(names)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Tags className="size-4 text-primary" />
          라벨 (Label)
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {shown.map((name) => (
            <Badge key={name} variant="secondary" className="max-w-full [overflow-wrap:anywhere]">
              {name}
            </Badge>
          ))}
        </div>
        {toggle}
        <p className="text-xs text-muted-foreground" data-testid="no-distribution">
          라벨 {names.length}개({SOURCE_WORDS.aas}) · 분포 수치 없음
        </p>
      </CardContent>
    </Card>
  )
}

export function RegisteredOverview({ record, name, visibility }: { record: CatalogDatasetDetail; name: string; visibility: Visibility | null }) {
  const description = record.description ?? record.source ?? ""
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="dataset-tiles">
        {datasetTiles(record).map((t) => (
          <StatTile key={t.label} label={t.label} value={t.value} hint={t.hint} />
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ScrollText className="size-4 text-primary" />
              기본 정보
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {visibility ? (
              <RegisteredCard summary={description} keywords={record.tags} visibility={visibility} />
            ) : (
              description && <p className="leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{description}</p>
            )}
            {(visibility || description) && <Separator />}
            <div>
              {basicFacts(record, name).map((f) => (
                <InfoRow key={f.label} label={f.label} value={<span className="[overflow-wrap:anywhere]">{f.value}</span>} />
              ))}
            </div>
          </CardContent>
        </Card>
        <div className="flex flex-col gap-6">
          {(storageFacts(record).length > 0 || record.annotation_file) && (
            <Facts title="저장 정보" icon={HardDrive} facts={storageFacts(record)}>
              {record.annotation_file && <AnnotationFileRow file={record.annotation_file} />}
            </Facts>
          )}
          {record.file_summary?.labels ? (
            <LabelCounts labels={record.file_summary.labels} />
          ) : (
            record.label_classes.length > 0 && <Labels names={record.label_classes} />
          )}
        </div>
      </div>

      {(!record.file_summary || hasExtras(record.file_summary)) && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="size-4 text-primary" />
            데이터셋 요약
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          {record.file_summary ? (
            <>
              <span className="text-xs font-medium text-muted-foreground">{SOURCE_WORDS.datasetFile}</span>
              <DatasetSummaryBlock summary={record.file_summary} extrasOnly />
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="no-file-summary">
              {record.stored_file ? "이 파일의 안을 읽은 요약이 없습니다." : "올라온 데이터셋 파일이 없습니다."}
            </p>
          )}
        </CardContent>
      </Card>
      )}
    </>
  )
}

export function RegisteredSource({ record }: { record: CatalogDatasetDetail }) {
  const groups = sourceGroups(record)
  if (!groups.length) return <p className="text-sm text-muted-foreground">출처로 남은 값이 없습니다.</p>
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
      {groups.map((g) => (
        <Facts key={g.title} title={g.title} icon={Building2} facts={g.facts} />
      ))}
    </div>
  )
}
