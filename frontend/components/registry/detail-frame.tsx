import Link from "next/link"

import { NextActions, type InferView } from "@/components/registry/next-actions"

// 상세(모델 · 데이터셋 · 짝) 위의 「지금 살펴보는 AI」 띠와 아래의 「다음 할 일」 단추를 얹는 틀(0143).
// 상세 부품 속은 안 바꾼다 — 페이지가 이 틀로 감싼다. 띠는 어느 목록(탭)에서 왔는지 돌아가는 링크도 둔다.

export type DetailFrameProps = {
  /** 무엇을 보고 있나 */
  kind: "모델" | "데이터셋" | "짝"
  /** 이름(모델 · 데이터셋 · 짝의 제목) */
  name: string
  /** 같이 보이는 짝 이름(예: 모델 상세의 학습 데이터셋) */
  withName?: string
  /** 돌아갈 찾아보기 탭 */
  listHref: "/models" | "/datasets" | "/pairs"
  /** 다음 할 일 */
  next: { title: string; description?: string; modelId?: string; trainModelId?: string; inference?: InferView; trainLabel: string }
  children: React.ReactNode
}

export function CurrentAiBand({ kind, name, withName, listHref }: Pick<DetailFrameProps, "kind" | "name" | "withName" | "listHref">) {
  return (
    <div className="border-b border-border bg-secondary/60" data-testid="current-ai-band">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 md:px-8">
        <span className="text-sm text-muted-foreground">지금 살펴보는 AI</span>
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="rounded-md bg-card px-1.5 py-0.5 text-xs font-medium text-muted-foreground">{kind}</span>
          <span className="truncate text-[15px] font-semibold" data-testid="current-ai-name">{name}</span>
          {withName ? <span className="hidden truncate text-sm text-muted-foreground sm:inline">+ {withName}</span> : null}
        </span>
        <Link href={listHref} className="text-sm font-medium text-primary hover:underline md:ml-auto">
          찾아보기로 돌아가기
        </Link>
      </div>
    </div>
  )
}

export function DetailFrame({ kind, name, withName, listHref, next, children }: DetailFrameProps) {
  return (
    <>
      <CurrentAiBand kind={kind} name={name} withName={withName} listHref={listHref} />
      {children}
      <div className="mx-auto w-full max-w-6xl px-4 pb-10 md:px-8">
        <NextActions {...next} />
      </div>
    </>
  )
}
