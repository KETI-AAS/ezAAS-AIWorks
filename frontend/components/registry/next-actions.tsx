import { ArrowRight, Brain } from "lucide-react"
import Link from "next/link"

import { buttonVariants } from "@/components/ui/button"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"
import { deployEntryHref, trainHref } from "@/lib/registry/model-links"
import { cn } from "@/lib/utils"

// 상세 머리의 「이 모델로 학습」 과 그 주소 규칙. 추론으로 가는 단추는 상세 머리(DetailHeader)의 주 단추가 맡는다.
//   학습 → /training/start · 「이 모델로 학습」 은 그 모델 버전을 고른 채로 연다(학습 시작 주소의 model 인자는 model-links 의 trainHref).
//   견본 모델 · 데이터셋은 인자 없이.
export const TRAIN_HREF = "/training/start"
export const deployHref = (modelId: string) => deployEntryHref(modelId)
/** 학습 단추의 주소. 진짜 모델 줄(reg-N)이면 그 버전을 고른 채로, 아니면 인자 없이. */
export const trainLinkFor = (trainModelId?: string): string => {
  const v = trainModelId === undefined ? null : catalogModelVersion(trainModelId)
  return v === null ? TRAIN_HREF : trainHref(v)
}

export function TrainLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} data-testid="train-link" className={cn(buttonVariants({ variant: "outline" }), "h-9 w-full sm:w-auto")}>
      <Brain className="size-4" />
      {label}
      <ArrowRight className="size-4" />
    </Link>
  )
}
