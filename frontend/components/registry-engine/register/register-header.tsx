import { Check } from "lucide-react"

import { cn } from "@/lib/utils"

const STEPS = ["Instance 선택", "자산 정보 입력", "검토 및 등록", "자산 검증"]

/** 등록 1 ~ 4단계가 같이 쓰는 머리(제목 · 등록 순서). 4단계는 주소가 따로라(/register/result/번호) 이 부품으로 모양을 맞춘다. finished 면 마지막 단계도 끝난 것으로 보인다. */
export function RegisterHeader({ current, finished = false }: { current: number; finished?: boolean }) {
  return (
    <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-balance md:text-3xl">AI 자산 등록</h1>
        <p className="text-[15px] leading-relaxed text-muted-foreground text-pretty">ezAAS Model Hub에서 작성한 Instance를 가져와 AI 자산으로 등록해요.</p>
      </div>
      <ol aria-label="등록 순서" className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm">
        {STEPS.map((t, i) => {
          const done = i < current || (finished && i === current)
          const active = i === current && !finished
          return (
            <li key={t} className="flex items-center gap-1" aria-current={i === current ? "step" : undefined}>
              {i > 0 ? (
                <span aria-hidden className="px-1 text-muted-foreground">
                  →
                </span>
              ) : null}
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium",
                  active ? "bg-primary text-primary-foreground" : done ? "bg-success/10 text-success" : "bg-muted text-muted-foreground",
                )}
              >
                {done ? <Check aria-hidden className="size-3.5" /> : <span className="tabular-nums">{i + 1}</span>}
                {t}
              </span>
            </li>
          )
        })}
      </ol>
    </header>
  )
}
