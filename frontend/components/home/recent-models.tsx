"use client"

import Link from "next/link"

import { ModelCard } from "@/components/registry/model-card"
import { buttonVariants } from "@/components/ui/button"
import type { HomeModelLine } from "@/lib/registry/home-models"

// 홈 「최근 등록한 모델」 — 등록한 모델 최신순 앞 여섯(고르기는 lib/registry/home-models.ts). 예시 줄은 없다.
export function RecentModels({ lines }: { lines: HomeModelLine[] }) {
  return (
    <div className="flex flex-col gap-4" data-testid="home-recent-models">
      {/* grid-cols-1(= minmax(0,1fr)) 이 없으면 좁은 폭에서 칸이 카드의 긴 한 줄 글만큼 넓어진다 */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {lines.map(({ model, datasetName }, i) => (
          <ModelCard key={model.id} model={model} index={i} datasetName={datasetName} />
        ))}
      </div>
      <div className="flex justify-center">
        <Link href="/models" className={buttonVariants({ variant: "outline" })}>
          등록한 모델 전체 보기
        </Link>
      </div>
    </div>
  )
}
