"use client"

import { motion } from "motion/react"
import Image from "next/image"
import Link from "next/link"
import { ArrowUpRight, Boxes, Images } from "lucide-react"

import { DatasetName } from "@/components/registry/dataset-name"
import { DatasetOriginTag } from "@/components/registry/dataset-origin-tag"
import { TaskBadge } from "@/components/registry/task-badge"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { datasetParts } from "@/lib/registry/dataset-name"
import { getModelsByDataset, getTaskThumbnail, type Dataset } from "@/lib/registry-data"

/** usedBy: DB 에서 읽은 데이터셋의 연계 모델 수(예시 데이터에서 셀 수 없으므로 페이지가 넘긴다). */
export function DatasetCard({ dataset, index = 0, usedBy: usedByProp }: { dataset: Dataset; index?: number; usedBy?: number }) {
  const usedBy = usedByProp ?? getModelsByDataset(dataset.id).length

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.05, 0.4), ease: "easeOut" }}
    >
      <Link href={`/datasets/${dataset.id}`} className="group block h-full">
        <Card className="h-full gap-0 p-0 transition-all duration-300 hover:-translate-y-1 hover:ring-primary/30 hover:shadow-lg hover:shadow-foreground/5">
          <div className="relative aspect-[16/10] overflow-hidden bg-muted">
            <Image
              src={getTaskThumbnail(dataset.task)}
              alt={`${dataset.name} 미리보기`}
              fill
              sizes="(max-width: 768px) 100vw, 33vw"
              className="object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute left-3 top-3">
              <TaskBadge task={dataset.task} className="bg-background/90 text-foreground backdrop-blur-sm" />
            </div>
            <span className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-full bg-background/90 text-foreground opacity-0 backdrop-blur-sm transition-opacity duration-300 group-hover:opacity-100">
              <ArrowUpRight className="size-4" />
            </span>
          </div>
          <CardContent className="flex flex-1 flex-col gap-3 p-5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="min-w-0 font-heading text-base font-semibold leading-snug" title={dataset.name}>
                <DatasetName parts={datasetParts(dataset)} className="max-w-full" mainClassName="block truncate whitespace-nowrap" subClassName="truncate" />
              </h3>
              <Badge variant="outline" className="shrink-0 font-mono">
                {dataset.version}
              </Badge>
            </div>
            {/* 줄의 출처(0297) — 같은 이름의 올린 데이터 · 학습 데이터를 가른다 */}
            <DatasetOriginTag origin={dataset.origin} />
            <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
              {dataset.description}
            </p>
            <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-3 text-sm text-muted-foreground">
              <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                <Images className="size-4 text-primary" />
                {dataset.totalSamples} 샘플
              </span>
              <span className="inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap">
                <Boxes className="size-4" />
                {usedBy}개 모델 연계
              </span>
            </div>
          </CardContent>
        </Card>
      </Link>
    </motion.div>
  )
}
