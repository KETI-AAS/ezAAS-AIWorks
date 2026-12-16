"use client"

import { Download, ImageIcon, TableProperties } from "lucide-react"

import { Button } from "@/components/ui/button"
import { csvTemplateFileName, csvTemplateText, type InputLook } from "@/lib/inference/input-look"
import type { InferenceContract } from "@/lib/inference/contract"
import { downloadCsv } from "@/components/deploy-engine/inference/results/download-csv"

const BLURB: Record<InputLook, (n: number) => string> = {
  image: () => "이미지 한 장을 끌어 놓거나 골라 주세요.",
  table: (n) => `칸 ${n}개를 채워 주세요. 줄마다 결과가 한 줄씩 나옵니다.`,
  stack: (n) => `칸 ${n}개를 채워 주세요.`,
}

// 입력 카드 윗줄. 입력 꼴(이미지 · 표 · 시계열)에 따라 아이콘과 안내만 바뀐다. 값을 받는 칸은 건드리지 않는다.
export function InputCardHead({ look, contract, modelId }: { look: InputLook; contract: InferenceContract; modelId: string }) {
  const Icon = look === "image" ? ImageIcon : TableProperties
  return (
    <div className="flex flex-wrap items-start justify-between gap-3" data-testid="input-card-head">
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold">입력</h2>
          <p className="text-sm text-muted-foreground">{BLURB[look](contract.inputs.length)}</p>
        </div>
      </div>
      {look === "table" ? (
        <Button
          variant="outline"
          size="sm"
          data-testid="csv-template-download"
          onClick={() => downloadCsv(csvTemplateText(contract.inputs), csvTemplateFileName(modelId))}
        >
          <Download />
          CSV 양식 받기
        </Button>
      ) : null}
    </div>
  )
}
