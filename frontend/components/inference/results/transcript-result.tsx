"use client"

import { Copy } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"

import { JsonResult } from "./json-result"
import type { ResultPartProps } from "./types"

export function TranscriptResult({ value }: ResultPartProps) {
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
    try {
      await navigator.clipboard.writeText(value)
      toast.success("복사했습니다")
    } catch {
      toast.error("복사하지 못했습니다")
    }
  }
  return (
    <div className="flex flex-col gap-2" data-testid="result-transcript">
      <p className="whitespace-pre-wrap rounded-lg border border-border bg-muted/30 p-3 text-sm leading-6">{value}</p>
      <div>
        <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
          <Copy />
          글 복사
        </Button>
      </div>
    </div>
  )
}
