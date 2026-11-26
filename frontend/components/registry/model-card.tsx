"use client"

import { motion } from "motion/react"
import Image from "next/image"
import Link from "next/link"
import { ArrowUpRight, CircleCheck, Database, Target } from "lucide-react"

import { SourceBadge } from "@/components/registry/source-badge"
import { TaskBadge } from "@/components/registry/task-badge"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { InferLink } from "@/components/registry/next-actions"
import { useInferenceReadiness } from "@/hooks/use-inference-readiness"
import { readinessLabel } from "@/lib/inference/readiness-label"
import { modelEntryHref } from "@/lib/registry/model-links"
import { getDataset, getTaskThumbnail, metricText, type Model } from "@/lib/registry-data"
import { cn } from "@/lib/utils"

// 9월 판(982659c)의 모양 · 부품(shadcn Card · Badge)으로 그린다. 9월 뒤에 실제로 동작하게 된 것은 그대로다:
// 추론 가능 표시는 서버가 준비됐다고 한 모델에만 붙고(data-testid inference-badge · data-kind · 이유는 title),
// 견본 표시(sample-badge) · 수치 없음 글(metricText) 도 이어 둔다. 시험이 잡는 것: 위 data-testid · 정확도 글 · 「학습 데이터 · 이름」 글 · /models/<id> 링크.
// datasetName: 진짜 줄은 데이터셋이 견본 목록에 없어 부르는 쪽이 이름을 준다(없으면 견본 목록에서 찾는다)
export function ModelCard({ model, index = 0, datasetName }: { model: Model; index?: number; datasetName?: string }) {
  const learnedFrom = datasetName ?? getDataset(model.datasetId)?.name
  const readiness = useInferenceReadiness()
  const real = readiness.readinessOf(model.id)
  // 「추론 가능」은 서버가 실제로 준비됐다고 한 모델에만 붙는다.
  const label = readinessLabel({ loaded: readiness.loaded, ready: real.ready, storeStatus: null })
  const isReady = label.kind === "ready"

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.05, 0.4), ease: "easeOut" }}
      className="flex h-full flex-col gap-2"
    >
      <Link href={modelEntryHref(model.id)} className="group block flex-1">
        <Card className="relative h-full gap-0 overflow-hidden border-primary/15 bg-gradient-to-b from-card via-card to-primary/[0.035] p-0 ring-1 ring-primary/5 transition-all duration-300 hover:-translate-y-1 hover:ring-primary/30 hover:shadow-lg hover:shadow-foreground/5">
          <div className="relative aspect-[16/10] overflow-hidden bg-muted">
            <Image
              src={getTaskThumbnail(model.task)}
              alt={`${model.name} 대표 이미지`}
              fill
              sizes="(max-width: 768px) 100vw, 33vw"
              className="object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute left-3 top-3 flex items-center gap-1.5">
              <TaskBadge task={model.task} className="bg-background/90 text-foreground backdrop-blur-sm" />
              <SourceBadge id={model.id} className="bg-background/90 text-foreground backdrop-blur-sm" />
            </div>
            <Badge
              data-testid="inference-badge"
              data-kind={label.kind}
              title={label.kind === "not_ready" ? real.reason ?? undefined : undefined}
              className={cn(
                "absolute bottom-3 left-3 gap-1.5 border-primary/20 bg-background/90 text-primary shadow-sm backdrop-blur-sm",
                !isReady && "text-muted-foreground",
              )}
            >
              {isReady && <CircleCheck className="size-3.5" />}
              {label.text}
            </Badge>
            <span className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-full bg-background/90 text-foreground opacity-0 backdrop-blur-sm transition-opacity duration-300 group-hover:opacity-100">
              <ArrowUpRight className="size-4" />
            </span>
          </div>
          <CardContent className="flex flex-1 flex-col gap-3 p-5">
            <div className="flex items-start justify-between gap-2">
              <h3
                className="min-w-0 truncate whitespace-nowrap font-heading text-base font-semibold leading-snug"
                title={model.name}
              >
                {model.name}
              </h3>
              <Badge variant="outline" className="shrink-0 font-mono">
                {model.version}
              </Badge>
            </div>
            <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
              {model.description}
            </p>
            <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-3 text-sm">
              <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-muted-foreground">
                <Target className="size-4 text-primary" />
                <span className="font-medium text-foreground">{metricText(model, model.accuracy)}</span>
                정확도
              </span>
              <span className="inline-flex items-center gap-1.5 truncate text-muted-foreground">
                <Database className="size-4" />
                <span className="truncate">학습 데이터 · {learnedFrom ?? "—"}</span>
              </span>
            </div>
          </CardContent>
        </Card>
      </Link>
      {/* 카드 전체가 링크라 안에 링크를 넣을 수 없다 — 카드 아래에 따로 둔다(0143). 준비 안 된 모델은 까닭과 함께 꺼진다. */}
      <InferLink modelId={model.id} />
    </motion.div>
  )
}
