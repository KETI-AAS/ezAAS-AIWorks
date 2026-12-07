"use client"

import { Button } from "@/components/ui/button"
import { countLabel, countParam, countUnit, type Intensity } from "@/lib/training/intensity"
import { metricName, splitMethodName } from "@/lib/training/korean-names"
import type { TrainForm } from "@/lib/training/request-body"
import type { SubStep } from "@/lib/training/run-steps"
import { summaryLines, validMissing } from "@/lib/training/run-summary"

type Row = { sub: SubStep; label: string; value: string; warn?: string }

// 요약 차례: 고른 값을 한 줄씩 보이고 그 차례로 돌아가 고친다.
export function RunReview({
  form,
  mode,
  algorithm,
  datasetText,
  onPick,
}: {
  form: TrainForm
  mode: Intensity
  algorithm: string
  // 고른 데이터셋의 글. 안 골랐으면 null.
  datasetText: string | null
  onPick: (sub: SubStep) => void
}) {
  const count = countParam(algorithm)
  const [strength, split, gate] = summaryLines(form, mode, algorithm, count)
  const rows: Row[] = [
    { sub: "data", label: "데이터셋", value: datasetText ?? "고르지 않음", warn: datasetText === null ? "데이터셋을 골라야 시작할 수 있습니다." : undefined },
    {
      sub: "params",
      label: "하이퍼파라미터 (Hyperparameters)",
      value: mode === "quick" ? `${strength} · ${countLabel(algorithm)} ${form.params[count] ?? "?"} ${countUnit(algorithm)}` : strength,
    },
    {
      sub: "split",
      label: "데이터 분할 (Split)",
      value: `${split} · ${splitMethodName(form.splitMethod)} · 난수 시드 ${form.seed.trim() === "" ? "엔진이 정함" : form.seed.trim()}`,
      warn: validMissing(form) ? "합격 임계값을 적으면 검증 비율이 0 보다 커야 합니다." : undefined,
    },
    { sub: "criterion", label: "평가 지표 (Metric)", value: form.threshold.trim() === "" ? gate : `${metricName(form.metric).label} · ${gate}` },
  ]
  return (
    <dl className="flex flex-col gap-3 px-5 py-5" data-testid="train-review">
      {rows.map((r) => (
        <div key={r.sub} className="flex items-start justify-between gap-3 rounded-lg border border-border p-3">
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{r.label}</dt>
            <dd className="text-sm font-medium break-words" data-testid={`train-review-${r.sub}`}>
              {r.value}
            </dd>
            {r.warn && (
              <dd className="mt-1 text-xs text-destructive" role="alert">
                {r.warn}
              </dd>
            )}
          </div>
          <Button type="button" variant="outline" size="sm" data-testid={`train-review-edit-${r.sub}`} onClick={() => onPick(r.sub)}>
            고치기
          </Button>
        </div>
      ))}
    </dl>
  )
}
