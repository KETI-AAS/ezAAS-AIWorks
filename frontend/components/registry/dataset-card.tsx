"use client"

import { motion } from "motion/react"
import Image from "next/image"
import Link from "next/link"
import { Boxes, Images } from "lucide-react"
import { Badge } from "@astryxdesign/core/Badge"
import { Card } from "@astryxdesign/core/Card"
import { Heading } from "@astryxdesign/core/Heading"
import { HStack } from "@astryxdesign/core/HStack"
import { Text } from "@astryxdesign/core/Text"
import { VStack } from "@astryxdesign/core/VStack"

import { TaskBadge } from "@/components/registry/task-badge"
import { getModelsByDataset, getTaskThumbnail, type Dataset } from "@/lib/registry-data"

// 0078 시범: 데이터셋 카드를 Astryx Card · Badge · Heading · Text · HStack · VStack 으로.
// 그대로 둔 것: 목록 등장 움직임(motion) · next/link · 작업 종류 배지(TaskBadge) · lucide 아이콘 · 썸네일 이미지.
export function DatasetCard({ dataset, index = 0 }: { dataset: Dataset; index?: number }) {
  const usedBy = getModelsByDataset(dataset.id).length

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.05, 0.4), ease: "easeOut" }}
    >
      <Link href={`/datasets/${dataset.id}`} className="block h-full">
        <Card padding={0} elevation="low" height="100%">
          <div className="relative aspect-[16/10] overflow-hidden">
            <Image
              src={getTaskThumbnail(dataset.task)}
              alt={`${dataset.name} 미리보기`}
              fill
              sizes="(max-width: 768px) 100vw, 33vw"
              className="object-cover"
            />
            <div className="absolute left-3 top-3">
              <TaskBadge task={dataset.task} className="bg-background/90 text-foreground backdrop-blur-sm" />
            </div>
          </div>
          <VStack gap={3} padding={5} justify="between" height="100%">
            <VStack gap={2}>
              <HStack gap={2} justify="between" align="start">
                <div className="min-w-0">
                  <Heading level={3} maxLines={1}>
                    {dataset.name}
                  </Heading>
                </div>
                <div className="shrink-0">
                  <Badge variant="neutral" label={dataset.version} />
                </div>
              </HStack>
              <Text type="supporting" maxLines={2}>
                {dataset.description}
              </Text>
            </VStack>
            <HStack gap={3} justify="between">
              <HStack gap={1.5} align="center">
                <Images className="size-4" />
                <Text type="supporting">{dataset.totalSamples} 샘플</Text>
              </HStack>
              <HStack gap={1.5} align="center">
                <Boxes className="size-4" />
                <Text type="supporting">{usedBy}개 모델 연계</Text>
              </HStack>
            </HStack>
          </VStack>
        </Card>
      </Link>
    </motion.div>
  )
}
