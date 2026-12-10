"use client"

import { useRef } from "react"
import { Copy } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { copyText, selectTextOf } from "@/lib/copy-text"

import { JsonResult } from "./json-result"
import type { ResultPartProps } from "./types"

export function TranscriptResult({ value }: ResultPartProps) {
  const textRef = useRef<HTMLParagraphElement>(null)
  if (typeof value !== "string") {
    return (
      <div className="flex flex-col gap-2">
        <p data-testid="output-shape-note" className="text-xs text-muted-foreground">
          결과 모양이 모델의 출력 정보와 달라 받은 그대로 보입니다.
        </p>
        <JsonResult value={value} />
      </div>
    )
  }
  const copy = async () => {
    // registry 0295: http 서버 화면(보안 문맥 아님)에서도 복사되게 lib/copy-text 를 거친다.
    if ((await copyText(value)) !== "failed") {
      toast.success("복사했습니다")
      return
    }
    if (selectTextOf(textRef.current)) toast.error("복사하지 못했습니다 — 글을 골라 두었습니다. Ctrl+C 로 복사하세요")
    else toast.error("복사하지 못했습니다")
  }
  return (
    <div className="flex flex-col gap-2" data-testid="result-transcript">
      <p ref={textRef} className="whitespace-pre-wrap rounded-lg border border-border bg-muted/30 p-3 text-sm leading-6">
        {value}
      </p>
      <div>
        <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
          <Copy />
          글 복사
        </Button>
      </div>
    </div>
  )
}
