"use client"

import { ArrowLeft, CircleOff, Download, RotateCcw } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import {
  NO_DOWNLOAD,
  RESULT_BANNER_NOTE,
  RESULT_BANNER_TITLE,
  RESULT_EMPTY,
  noEngineResultView,
} from "@/lib/training/no-engine-run"
import type { Model } from "@/lib/registry-data"

// 견본 길 7단계(등록 서버에 연결되지 않은 화면 · 카드 0305). 학습이 없으므로 성능 · 새 판 · 완료 시간은 「아직 없음」 이다.
// 요소(성능 비교 · 모델 정보 · 띠 · 단추)는 두고 값만 사실로.

export function ResultStep({
  model,
  datasetFileName,
  onBack,
  onRestart,
}: {
  model: Model
  datasetFileName: string | null
  onBack: () => void
  onRestart: () => void
}) {
  const view = noEngineResultView(model, datasetFileName)

  return (
    <Card>
      <CardContent className="flex flex-col gap-6 py-2">
        <div className="flex items-start gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
            7
          </span>
          <div>
            <h2 className="text-lg font-semibold">결과 확인</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              학습이 끝나면 결과와 새 모델을 여기에서 확인합니다.
            </p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
          {/* Performance comparison */}
          <div className="flex flex-col gap-4 rounded-xl border border-border p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">성능 비교</h3>
              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-muted-foreground/40" />
                  기존 모델 ({view.baseVersion})
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-primary" />
                  새 모델 ({view.newVersion})
                </span>
              </div>
            </div>
            <p className="text-sm text-muted-foreground" data-testid="train-result-no-engine">
              {RESULT_EMPTY}
            </p>
          </div>

          {/* Model info */}
          <aside className="flex flex-col gap-4 rounded-xl border border-border p-5">
            <h3 className="text-sm font-semibold">모델 정보</h3>
            <InfoRow label="모델명" value={view.modelName} />
            <Separator />
            <InfoRow
              label="버전"
              value={
                <span className="flex items-center gap-1.5">
                  <span className="text-muted-foreground">{view.newVersion}</span>
                  <Badge variant="secondary">새 판 없음</Badge>
                </span>
              }
            />
            <Separator />
            <InfoRow label="학습 데이터" value={view.datasetFileName} mono />
            <Separator />
            <InfoRow label="학습 완료 시간" value={view.completedAt} />
          </aside>
        </div>

        {/* Success banner */}
        <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/30 p-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <CircleOff className="size-5" />
          </span>
          <div>
            <p className="text-sm font-semibold text-foreground">{RESULT_BANNER_TITLE}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">{RESULT_BANNER_NOTE}</p>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft />
            이전 단계
          </Button>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="outline" onClick={onRestart}>
              <RotateCcw />
              새 학습 시작
            </Button>
            <Button disabled title={NO_DOWNLOAD}>
              모델 다운로드
              <Download />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function InfoRow({
  label,
  value,
  mono,
}: {
  label: string
  value: React.ReactNode
  mono?: boolean
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span
        className={
          mono
            ? "break-all font-mono text-sm text-foreground"
            : "text-sm font-medium text-foreground"
        }
      >
        {value}
      </span>
    </div>
  )
}
