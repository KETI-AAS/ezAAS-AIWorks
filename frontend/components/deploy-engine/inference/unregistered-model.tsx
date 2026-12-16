import { Ban } from "lucide-react"
import Link from "next/link"

import { UNREGISTERED_MODEL_HEADLINE, UNREGISTERED_MODEL_REASON } from "@/lib/registry/deploy-target"

// 추론 작업대 주소를 손으로 연 경우(링크가 없는 판) 등록 행이 없으면 404 대신 이 안내가 나온다. 돌아갈 길: 모델 찾아보기.
export function UnregisteredModel({ versionId }: { versionId: number }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-10 md:px-8" data-testid="unregistered-model">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <Ban className="size-4" aria-hidden />
        </span>
        <div>
          <h1 className="text-lg font-semibold">{UNREGISTERED_MODEL_HEADLINE}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            버전 {versionId} · {UNREGISTERED_MODEL_REASON}
          </p>
        </div>
      </div>
      <Link href="/models" className="w-fit text-sm font-medium text-primary underline-offset-4 hover:underline" data-testid="unregistered-model-back">
        모델 찾아보기로
      </Link>
    </div>
  )
}
