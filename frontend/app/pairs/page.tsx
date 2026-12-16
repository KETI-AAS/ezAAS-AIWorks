import type { Metadata } from "next"

import { Explore } from "@/components/works/explore"
import { NotYet } from "@/components/works/not-yet"
import { dataSource } from "@/lib/data-source"
import { parseTask } from "@/lib/works/parse-task"

export const metadata: Metadata = {
  title: "AI Asset Pair · AI Works",
  description: "각 AI 모델과 학습 데이터의 연결을 Asset Pair로 확인하세요.",
}

export default async function PairsPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const { task } = await searchParams
  const catalog = await (await dataSource()).catalog()
  if (catalog.state !== "ok") return <NotYet />
  return <Explore mode="pairs" initialTask={parseTask(task)} {...catalog.data} />
}
