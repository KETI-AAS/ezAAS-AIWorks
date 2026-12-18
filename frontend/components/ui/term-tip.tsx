"use client"

import { Info } from "lucide-react"
import { useId } from "react"

import { GLOSSARY, type GlossaryKey, type Term } from "@/lib/register/glossary"

import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip"

/**
 * 칸 이름 바로 뒤의 ⓘ. 마우스를 올리거나 키보드로 초점을 두면 정식 용어(굵게)와 풀이가 뜨고, Esc 로 닫는다.
 * 풀이는 숨겨 둔 글에도 한 번 두고 버튼의 aria-describedby 로 이어, 말풍선이 닫혀 있어도 화면 읽기 도구가 읽는다.
 */
export function TermTip({ k }: { k: GlossaryKey }) {
  return <TermBubble {...GLOSSARY[k]} />
}

/** 풀이 글이 다른 용어집(예: 학습 화면)에 있을 때 같은 ⓘ 를 쓰도록 글만 받는 몸통. */
export function TermBubble({ term, body }: Term) {
  const descId = useId()
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          type="button"
          delay={150}
          aria-label={`${term} 설명`}
          aria-describedby={descId}
          className="inline-flex shrink-0 cursor-help items-center justify-center rounded-full p-0.5 text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Info aria-hidden className="size-4" />
        </TooltipTrigger>
        <TooltipContent side="top" className="flex-col items-start gap-1 text-left leading-relaxed">
          <strong className="font-bold">{term}</strong>
          <span>{body}</span>
        </TooltipContent>
      </Tooltip>
      <span id={descId} hidden>
        {body}
      </span>
    </>
  )
}
