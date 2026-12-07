"use client"

import { fromHandles, toHandles } from "@/lib/training/split-percent"
import { validMissing } from "@/lib/training/run-summary"

import { SectionHead, type RunFormProps } from "./run-field"

const RATIO_KEYS = ["ratio_train", "ratio_valid", "ratio_test", "ratio_sum"] as const

function RatioCell({ label, value, testid }: { label: string; value: number; testid: string }) {
  return (
    <div>
      <p className="mb-1.5 whitespace-nowrap text-xs text-muted-foreground">{label}</p>
      <div className="flex h-10 items-center overflow-hidden rounded-lg border border-border bg-background">
        <input readOnly tabIndex={-1} aria-label={`${label} 비율`} data-testid={testid} value={value} className="w-full min-w-0 flex-1 bg-transparent px-3 font-mono text-sm font-semibold tabular-nums outline-none" />
        <span className="border-l border-border px-3 text-sm text-muted-foreground">%</span>
      </div>
    </div>
  )
}

// ② 데이터 분할: 학습 | 검증 | 테스트 막대. 손잡이 둘이 경계 둘이다(셋의 합은 늘 100 %).
export function RunSplit({ form, set, errors, disabled }: RunFormProps) {
  const [a, b] = toHandles(form)
  const move = (na: number, nb: number) => set(fromHandles(na, nb))
  const missing = validMissing(form)
  return (
    <div className="border-b border-border px-5 py-5" data-testid="train-split">
      <SectionHead num="2" title="데이터 분할 (Split)" hint="학습 · 검증 · 테스트에 쓸 비율을 나눕니다. 손잡이 둘을 끌어 맞춥니다." />
      <div className="grid grid-cols-3 gap-3">
        <RatioCell label="학습 (Train)" value={a} testid="train-ratio-train" />
        <RatioCell label="검증 (Validation)" value={b - a} testid="train-ratio-valid" />
        <RatioCell label="테스트 (Test)" value={100 - b} testid="train-ratio-test" />
      </div>
      <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className="bg-primary transition-[width]" style={{ width: `${a}%` }} />
        <div className="bg-primary/50 transition-[width]" style={{ width: `${b - a}%` }} />
        <div className="bg-primary/20 transition-[width]" style={{ width: `${100 - b}%` }} />
      </div>
      <div className="mt-3 grid gap-2">
        <label className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="w-28 shrink-0">학습 | 검증 경계</span>
          <input type="range" min={5} max={95} step={5} value={a} disabled={disabled} aria-label="학습과 검증 사이 손잡이" onChange={(e) => move(Number(e.target.value), Math.max(b, Number(e.target.value)))} className="h-2 w-full cursor-pointer accent-primary disabled:cursor-not-allowed" data-testid="train-handle-a" />
        </label>
        <label className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="w-28 shrink-0">검증 | 테스트 경계</span>
          <input type="range" min={5} max={95} step={5} value={b} disabled={disabled} aria-label="검증과 테스트 사이 손잡이" onChange={(e) => move(a, Number(e.target.value))} className="h-2 w-full cursor-pointer accent-primary disabled:cursor-not-allowed" data-testid="train-handle-b" />
        </label>
      </div>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">학습 행은 모델이 배우는 데 쓰고, 검증 행은 합격 임계값을 재며, 테스트 행은 7단계 결과 숫자가 됩니다.</p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground" data-testid="train-split-default">기본 학습 70 · 검증 10 · 테스트 20 · 무작위 — 고르지 않아도 됩니다.</p>
      {missing && (
        <p className="mt-2 text-xs text-destructive" role="alert" data-testid="train-valid-missing">
          합격 임계값을 적으면 검증 비율이 0 보다 커야 합니다.
        </p>
      )}
      {RATIO_KEYS.map((k) =>
        errors[k] ? (
          <p key={k} className="mt-1 text-xs text-destructive" data-testid={`train-error-${k}`}>
            {errors[k]}
          </p>
        ) : null,
      )}
    </div>
  )
}

