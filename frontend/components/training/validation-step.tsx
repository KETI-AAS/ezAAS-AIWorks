"use client"

import { ArrowRight, Check, ChevronDown, Upload } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { NO_REVIEW_RESULT, NOT_YET } from "@/lib/training/mapping-view"

// 카드 0301: 결측 · 라벨 · 불균형 검사와 권장 조치는 AI-ready data 서비스가 낸다. 이 길은 검사하지 않으므로
// 검토 항목 · 정상 · 제외 열과 그 셈은 「아직 없음」 이다(꾸민 경고 상수 TRAINING_VALIDATION_RESULTS 는 지움). 화면 요소는 둔다.
export function ValidationStep({
  onReupload,
  onNext,
}: {
  onReupload: () => void
  onNext: () => void
}) {
  return (
    <Card className="overflow-hidden py-0">
      <CardContent className="p-0">
        <div className="flex flex-col gap-4 border-b border-border px-6 py-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
              4
            </span>
            <div>
              <h2 className="text-xl font-semibold">데이터 검증</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                결측 · 라벨 · 불균형 검토와 권장 조치는 AI-ready data 서비스가 냅니다. 지금은 검토 결과가 아직 없습니다.
              </p>
            </div>
          </div>
          <Badge variant="outline" className="self-start rounded-full border-orange-200 bg-orange-50 px-3 py-1 text-orange-600">
            검토 필요 {NOT_YET}
          </Badge>
        </div>

        <div className="px-5 py-5">
          <div className="overflow-hidden rounded-xl border border-border">
            <div className="hidden grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_220px] gap-5 border-b border-border bg-muted/30 px-5 py-3 text-sm font-medium text-muted-foreground lg:grid">
              <span>검토 항목</span>
              <span>권장 조치</span>
              <span>적용 여부</span>
            </div>

            <div className="px-5 py-10 text-center text-sm text-muted-foreground" data-testid="validation-no-result">
              {NO_REVIEW_RESULT}
            </div>
          </div>

          <details className="group mt-4 rounded-xl border border-border">
            <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4">
              <span className="flex items-center gap-3">
                <span className="flex size-6 items-center justify-center rounded-full bg-emerald-500 text-white">
                  <Check className="size-3.5" />
                </span>
                <span>
                  <span className="font-semibold">정상 컬럼 ({NOT_YET})</span>
                  <span className="ml-2 text-sm text-muted-foreground">자동 매핑이 완료된 컬럼</span>
                </span>
              </span>
              <ChevronDown className="size-5 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <div className="flex flex-wrap gap-2 border-t border-border px-5 py-4 text-xs text-muted-foreground">
              {NOT_YET}
            </div>
          </details>

          <details className="group mt-4 rounded-xl border border-border">
            <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4">
              <span className="flex items-center gap-3">
                <span className="flex size-6 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  −
                </span>
                <span>
                  <span className="font-semibold">제외 컬럼 ({NOT_YET})</span>
                  <span className="ml-2 text-sm text-muted-foreground">학습 데이터에서 사용하지 않는 컬럼</span>
                </span>
              </span>
              <ChevronDown className="size-5 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <div className="flex flex-wrap gap-2 border-t border-border px-5 py-4 text-xs text-muted-foreground">
              {NOT_YET}
            </div>
          </details>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-border px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="outline" onClick={onReupload} className="border-orange-300 bg-orange-50 text-orange-700 hover:bg-orange-100 sm:min-w-56">
            <Upload className="size-4" />
            데이터 재업로드
          </Button>
          <Button onClick={onNext} className="sm:min-w-56">
            다음: 자동 전처리 실행
            <ArrowRight />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
