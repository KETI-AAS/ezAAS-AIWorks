"use client"

import { motion } from "motion/react"
import Image from "next/image"
import Link from "next/link"
import { ArrowUpRight, CircleCheck, Database, LoaderCircle, ShieldAlert, Target } from "lucide-react"

import { DatasetName } from "@/components/registry/dataset-name"
import { TaskBadge } from "@/components/registry/task-badge"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { useInferenceReadiness } from "@/hooks/use-inference-readiness"
import { useModelValidation } from "@/hooks/use-model-validation"
import { answerCheckWord } from "@/lib/register/code-words"
import { isCatalogId } from "@/lib/registry/catalog-ids"
import type { DatasetNameParts } from "@/lib/registry/dataset-name"
import { getDataset, getTaskThumbnail, NO_METRIC, type Model } from "@/lib/registry-data"
import { cn } from "@/lib/utils"

/** 정확도가 없는 모델(회귀 등 · DB 에서 읽은 모델)은 등록된 첫 지표를, 그것도 없으면 「수치 없음」을 보인다. */
function cardMetric(model: Model): { value: string; label: string } {
  if (Number.isFinite(model.accuracy)) return { value: `${model.accuracy}%`, label: "정확도" }
  const first = model.metrics.find((m) => Number.isFinite(m.value))
  return first ? { value: String(first.value), label: first.name } : { value: NO_METRIC, label: "" }
}

/** datasetName: DB 에서 읽은 모델의 학습 데이터 이름 두 줄(제목 앞 · 저장 이름 작게 — 0296. 예시 데이터에서 찾을 수 없으므로 페이지가 넘긴다). */
export function ModelCard({ model, index = 0, datasetName }: { model: Model; index?: number; datasetName?: DatasetNameParts }) {
  const dataset = getDataset(model.datasetId)
  const metric = cardMetric(model)
  const validation = useModelValidation(model.id)
  // 등록된 모델(DB)은 AI 엔진 판정(/api/inference-readiness)을 쓴다 — 예시 모델만 브라우저 기록을 쓴다.
  const registered = isCatalogId(model.id)
  const readiness = useInferenceReadiness()
  const engine = readiness.readinessOf(model.id)
  const isValidating = registered ? !readiness.loaded : validation?.status === "validating"
  const isInvalid = !registered && validation?.status === "invalid"
  // 등록된 모델이 아직 추론 준비 전(올리기 검사 전 등) — 실패가 아니라 대기라 붉게 칠하지 않는다
  const notReady = registered && readiness.loaded && !engine.ready
  // 기준 답 없이 준비한 판(0305 · 상세의 0299 배지와 같은 말). 추론 가능일 때만.
  const answerWord = registered && readiness.loaded && engine.ready && engine.answerCheck ? answerCheckWord(engine.answerCheck) : null

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.05, 0.4), ease: "easeOut" }}
    >
      <Link href={`/models/${model.id}`} className="group block h-full">
        <Card className={cn(
          "relative h-full gap-0 overflow-hidden border-primary/15 bg-gradient-to-b from-card via-card to-primary/[0.035] p-0 ring-1 ring-primary/5 transition-all duration-300 hover:-translate-y-1 hover:ring-primary/30 hover:shadow-lg hover:shadow-foreground/5",
          isValidating && !registered && "animate-pulse pointer-events-none opacity-60 ring-2 ring-primary/30",
          isInvalid && "ring-2 ring-destructive/30",
        )}>
          <div className="relative aspect-[16/10] overflow-hidden bg-muted">
            <Image
              src={getTaskThumbnail(model.task)}
              alt={`${model.name} 대표 이미지`}
              fill
              sizes="(max-width: 768px) 100vw, 33vw"
              className="object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute left-3 top-3">
              <TaskBadge task={model.task} className="bg-background/90 text-foreground backdrop-blur-sm" />
            </div>
            <Badge className={cn(
              "absolute bottom-3 left-3 gap-1.5 border-primary/20 bg-background/90 text-primary shadow-sm backdrop-blur-sm",
              isInvalid && "border-destructive/20 bg-destructive text-white",
              notReady && "border-border text-muted-foreground",
            )}>
              {isValidating ? <LoaderCircle className="size-3.5 animate-spin" /> : isInvalid || notReady ? <ShieldAlert className="size-3.5" /> : <CircleCheck className="size-3.5" />}
              {isValidating ? "추론 가능 여부 확인 중" : isInvalid ? "추론 준비 실패" : notReady ? "추론 준비 안 됨" : "추론 가능"}
            </Badge>
            {answerWord ? (
              <Badge
                variant="outline"
                title={answerWord.note}
                data-testid="answer-check-badge"
                className="absolute bottom-3 right-3 bg-background/90 text-foreground shadow-sm backdrop-blur-sm"
              >
                {answerWord.label}
              </Badge>
            ) : null}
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
                <span className="font-medium text-foreground">{metric.value}</span>
                {metric.label}
              </span>
              <span className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground">
                <Database className="size-4 shrink-0" />
                <DatasetName
                  parts={datasetName ?? { main: dataset?.name ?? "—" }}
                  prefix="학습 데이터 · "
                  mainClassName="truncate"
                  subClassName="truncate"
                />
              </span>
            </div>
          </CardContent>
        </Card>
      </Link>
    </motion.div>
  )
}
