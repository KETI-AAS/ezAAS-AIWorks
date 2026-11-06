import { parseRankedLabels } from "@/lib/inference/box-format"
import { compactJson, formatOutput } from "@/lib/inference/result-registry"

import { PERCENT_NOTE_NO_CSV, RoundingNote } from "./rounding-note"
import type { ResultPartProps } from "./types"

const labelName = (labels: string[] | undefined, v: unknown) =>
  labels && typeof v === "number" && Number.isInteger(v) && v >= 0 && v < labels.length ? `${labels[v]} (${v})` : null

export function LabelResult({ output, value }: ResultPartProps) {
  // 모델이 순위 목록을 내면 받은 순서 그대로 이름과 확률을 보인다.
  const ranked = parseRankedLabels(value)
  if (ranked) {
    return (
      <div className="flex flex-col gap-2">
        <ol className="flex flex-col gap-2" data-testid="result-ranked-labels">
          {ranked.map((r, i) => (
            <li key={i} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className={i === 0 ? "font-semibold" : undefined}>{r.label}</span>
                {r.probability !== null ? (
                  <span className="shrink-0 font-mono text-xs" title={compactJson(r.probability)}>
                    {(r.probability * 100).toFixed(1)}%
                  </span>
                ) : null}
              </div>
              {r.probability !== null && r.probability >= 0 && r.probability <= 1 ? (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="presentation">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${r.probability * 100}%` }} />
                </div>
              ) : null}
            </li>
          ))}
        </ol>
        {ranked.some((r) => r.probability !== null) ? <RoundingNote>{PERCENT_NOTE_NO_CSV}</RoundingNote> : null}
      </div>
    )
  }
  return (
    <p className="font-mono text-lg font-semibold" data-testid="result-label">
      {labelName(output.labels, value) ?? formatOutput(output, value)}
    </p>
  )
}

export function ProbabilityResult({ output, value }: ResultPartProps) {
  const ok = typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1
  return (
    <div className="flex flex-col gap-1" data-testid="result-probability">
      <p className="font-mono text-sm" title={ok ? compactJson(value) : undefined}>
        {formatOutput(output, value)}
      </p>
      {typeof value === "number" && Number.isFinite(value) ? <RoundingNote>{PERCENT_NOTE_NO_CSV}</RoundingNote> : null}
      {ok ? (
        <div className="h-2 w-full max-w-xs overflow-hidden rounded-full bg-muted" role="presentation">
          <div className="h-full rounded-full bg-primary" style={{ width: `${value * 100}%` }} />
        </div>
      ) : null}
    </div>
  )
}
