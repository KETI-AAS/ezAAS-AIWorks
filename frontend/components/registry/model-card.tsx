"use client"

import { motion } from "motion/react"
import Image from "next/image"
import Link from "next/link"
import { CircleCheck, Database, Target } from "lucide-react"
import { Badge } from "@astryxdesign/core/Badge"
import { Card } from "@astryxdesign/core/Card"
import { Heading } from "@astryxdesign/core/Heading"
import { HStack } from "@astryxdesign/core/HStack"
import { Text } from "@astryxdesign/core/Text"
import { VStack } from "@astryxdesign/core/VStack"

import { TaskBadge } from "@/components/registry/task-badge"
import { useInferenceReadiness } from "@/hooks/use-inference-readiness"
import { readinessLabel } from "@/lib/inference/readiness-label"
import { getDataset, getTaskThumbnail, metricText, type Model } from "@/lib/registry-data"

// 0078: 모델 카드를 Astryx Card · Badge · Heading · Text · Stack 으로. 시험이 잡는 것은 그대로:
// data-testid(sample-badge · inference-badge) · data-kind · title · 정확도 글 · 「학습 데이터 · 이름」 글 · /models/<id> 링크.
// 그대로 둔 것: 목록 등장 움직임 · next/link · TaskBadge · lucide 아이콘 · 썸네일.
export function ModelCard({ model, index = 0 }: { model: Model; index?: number }) {
  const dataset = getDataset(model.datasetId)
  const readiness = useInferenceReadiness()
  const real = readiness.readinessOf(model.id)
  // 「추론 가능」은 서버가 실제로 준비됐다고 한 모델에만 붙는다.
  const label = readinessLabel({ loaded: readiness.loaded, ready: real.ready, storeStatus: null })
  const isKnownValid = label.kind === "ready"

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.05, 0.4), ease: "easeOut" }}
    >
      <Link href={`/models/${model.id}`} className="block h-full">
        <Card padding={0} elevation="low" height="100%">
          <div className="relative aspect-[16/10] overflow-hidden">
            <Image
              src={getTaskThumbnail(model.task)}
              alt={`${model.name} 대표 이미지`}
              fill
              sizes="(max-width: 768px) 100vw, 33vw"
              className="object-cover"
            />
            <div className="absolute left-3 top-3 flex items-center gap-1.5">
              <TaskBadge task={model.task} className="bg-background/90 text-foreground backdrop-blur-sm" />
              <span className="inline-flex rounded-full bg-background/90 backdrop-blur-sm">
                <Badge variant="neutral" label="견본" data-testid="sample-badge" />
              </span>
            </div>
            {/* 준비 안 됨의 이유는 마우스를 올리면 뜬다(옛 Badge 의 title). Astryx Badge 는 title 을 받지 않아 감싸는 쪽에 둔다. */}
            <div
              className="absolute bottom-3 left-3"
              title={label.kind === "not_ready" ? real.reason ?? undefined : undefined}
            >
              <span className="inline-flex rounded-full bg-background/90 backdrop-blur-sm">
              <Badge
                variant={isKnownValid ? "success" : "neutral"}
                label={label.text}
                icon={isKnownValid ? <CircleCheck className="size-3.5" /> : undefined}
                data-testid="inference-badge"
                data-kind={label.kind}
              />
              </span>
            </div>
          </div>
          <VStack gap={3} padding={5} justify="between" height="100%">
            <VStack gap={2}>
              <HStack gap={2} justify="between" align="start">
                <div className="min-w-0">
                  <Heading level={3} maxLines={1}>
                    {model.name}
                  </Heading>
                </div>
                <div className="shrink-0">
                  <Badge variant="neutral" label={model.version} />
                </div>
              </HStack>
              <Text type="supporting" maxLines={2}>
                {model.description}
              </Text>
            </VStack>
            <HStack gap={3} justify="between">
              <HStack gap={1.5} align="center" wrap="nowrap">
                <Target className="size-4 shrink-0" />
                <Text type="supporting" textWrap="nowrap">
                  <Text weight="semibold" color="primary">
                    {metricText(model, model.accuracy)}
                  </Text>{" "}
                  정확도
                </Text>
              </HStack>
              <div className="min-w-0">
                <HStack gap={1.5} align="center">
                  <Database className="size-4 shrink-0" />
                  <Text type="supporting" maxLines={1}>
                    학습 데이터 · {dataset?.name ?? "—"}
                  </Text>
                </HStack>
              </div>
            </HStack>
          </VStack>
        </Card>
      </Link>
    </motion.div>
  )
}
