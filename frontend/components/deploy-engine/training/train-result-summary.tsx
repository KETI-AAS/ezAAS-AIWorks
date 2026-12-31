import type { TrainRunReport } from "@/lib/deploy-engine/client"
import { resultSummary } from "@/lib/training/result-summary"

export function TrainResultSummary({ report }: { report: TrainRunReport }) {
  const rows = resultSummary(report)
  if (rows.length === 0) return null
  return (
    <dl className="grid gap-x-6 gap-y-4 rounded-2xl bg-muted/40 p-5 sm:grid-cols-3" data-testid="train-result-summary">
      {rows.map((r) => (
        <div key={r.key} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">{r.label}</dt>
          <dd className="text-lg font-semibold tabular-nums" title={r.full} data-testid={`train-summary-${r.key}`}>
            {r.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
